import { scheduleJob, Job } from 'node-schedule';
import { randomUUID } from 'crypto';
import db from '../models/database';
import { logger } from '../utils/logger';
import { graylogService } from './graylogService';
import { generateCompletion } from './llmService';

export interface LogAnalysisTask {
  id: string;
  name: string;
  description?: string;
  stream_ids: string;
  stream_names: string;
  schedule: string;
  time_range: string;
  log_levels: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export interface LogAnalysisReport {
  id: string;
  task_id: string;
  task_name: string;
  devices: string;
  analysis_time: string;
  log_count: number;
  summary: string;
  findings: string;
  recommendations: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  created_at: string;
}

class LogAnalysisScheduler {
  private jobs: Map<string, Job> = new Map();

  init() {
    try {
      this.ensureTables();
      const tasks = db.prepare('SELECT * FROM log_analysis_tasks WHERE enabled = 1').all() as LogAnalysisTask[];
      tasks.forEach(task => {
        this.scheduleTask(task);
      });
      logger.info(`✅ LogAnalysisScheduler initialized with ${tasks.length} tasks`);
    } catch (e) {
      logger.warn("⚠️ Could not initialize LogAnalysisScheduler:", (e as Error).message);
    }
  }

  private ensureTables() {
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS log_analysis_tasks (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          stream_ids TEXT NOT NULL,
          stream_names TEXT NOT NULL,
          schedule TEXT NOT NULL,
          time_range TEXT DEFAULT '24h',
          log_levels TEXT DEFAULT '[]',
          enabled INTEGER DEFAULT 1,
          last_run TEXT,
          last_status TEXT,
          next_run TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);

      db.exec(`
        CREATE TABLE IF NOT EXISTS log_analysis_reports (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL,
          task_name TEXT NOT NULL,
          devices TEXT NOT NULL,
          analysis_time TEXT NOT NULL,
          log_count INTEGER NOT NULL,
          summary TEXT NOT NULL,
          findings TEXT NOT NULL,
          recommendations TEXT NOT NULL,
          severity TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (task_id) REFERENCES log_analysis_tasks(id) ON DELETE CASCADE
        )
      `);

      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_log_analysis_reports_task_id ON log_analysis_reports(task_id);
        CREATE INDEX IF NOT EXISTS idx_log_analysis_reports_created_at ON log_analysis_reports(created_at);
      `);
      logger.info("✅ Log analysis tables ensured");
    } catch (error) {
      logger.error("❌ Failed to ensure log analysis tables:", error);
    }
  }

  scheduleTask(task: LogAnalysisTask) {
    this.cancelTask(task.id);

    try {
      const job = scheduleJob(task.schedule, async () => {
        logger.info(`⏰ Executing scheduled log analysis task: ${task.name} (${task.id})`);
        await this.executeAnalysis(task);
      });

      this.jobs.set(task.id, job);

      const nextRun = job.nextInvocation();
      if (nextRun) {
        db.prepare(`UPDATE log_analysis_tasks SET next_run = ? WHERE id = ?`).run(nextRun.toISOString(), task.id);
      }

      logger.info(`✅ Log analysis task scheduled: ${task.name} at ${task.schedule}`);
    } catch (error) {
      logger.error(`❌ Failed to schedule log analysis task ${task.name}:`, error);
    }
  }

  cancelTask(taskId: string) {
    const job = this.jobs.get(taskId);
    if (job) {
      job.cancel();
      this.jobs.delete(taskId);
    }
  }

  async executeAnalysis(task: LogAnalysisTask) {
    try {
      const streamList = JSON.parse(task.stream_ids || '[]');
      const streamNames = JSON.parse(task.stream_names || '[]');
      const logLevels = JSON.parse(task.log_levels || '[]');

      let allLogs: any[] = [];

      for (const streamId of streamList) {
        try {
          let query = '*';
          
          if (logLevels.length > 0) {
            const levelConditions = logLevels.map((level: string) => `level:${level}`).join(' OR ');
            query = `(${levelConditions})`;
          }

          const logs = await graylogService.searchMessages(
            query,
            task.time_range || '24h',
            100,
            streamId
          );

          allLogs = [...allLogs, ...logs];
        } catch (error) {
          logger.warn(`⚠️ Failed to fetch logs for stream ${streamId}:`, error);
        }
      }

      if (allLogs.length === 0) {
        logger.info(`ℹ️ No logs found for task ${task.name}`);
        return;
      }

      const analysisResult = await this.analyzeLogs(allLogs, streamNames);

      await this.saveReport(task, allLogs.length, analysisResult);

      logger.info(`✅ Log analysis task completed: ${task.name}, analyzed ${allLogs.length} logs`);
    } catch (error) {
      logger.error(`❌ Log analysis task ${task.name} failed:`, error);
    }
  }

  async analyzeLogs(logs: any[], streamNames: string[]) {
    const formattedLogs = logs.slice(0, 50).map((log: any, index: number) => {
      const timestamp = log.timestamp || log.gl2_receive_timestamp || 'N/A';
      const source = log.source || log.host || log.gl2_source || 'N/A';
      const level = log.level || log.severity || 'INFO';
      const message = typeof log.message === 'string' ? log.message : typeof log.msg === 'string' ? log.msg : JSON.stringify(log.msg || log);
      return `[${index + 1}] [${timestamp}] [${source}] [${level}] ${message}`;
    }).join('\n');

    const systemPrompt = `你是一个日志分析专家。请对以下日志进行全面分析，输出格式如下：

## 分析摘要
[简要总结发现的问题]

## 关键发现
- [发现1]
- [发现2]
- [发现3]

## 严重程度评估
[low/medium/high/critical]

## 建议措施
- [建议1]
- [建议2]

请使用中文回答，保持专业但易懂。`;

    const userInput = `数据流列表: ${streamNames.join(', ')}

日志内容:
${formattedLogs}

请分析上述日志。`;

    const result = await generateCompletion(userInput, systemPrompt, 0.3);

    const summaryMatch = result.match(/## 分析摘要\n([\s\S]*?)(?=\n##)/);
    const findingsMatch = result.match(/## 关键发现\n([\s\S]*?)(?=\n##)/);
    const severityMatch = result.match(/## 严重程度评估\n(\w+)/);
    const recommendationsMatch = result.match(/## 建议措施\n([\s\S]*)/);

    return {
      summary: summaryMatch?.[1]?.trim() || '未生成摘要',
      findings: findingsMatch?.[1]?.trim() || '未发现问题',
      severity: (severityMatch?.[1]?.trim() as LogAnalysisReport['severity']) || 'low',
      recommendations: recommendationsMatch?.[1]?.trim() || '暂无建议'
    };
  }

  async saveReport(task: LogAnalysisTask, logCount: number, analysis: {
    summary: string;
    findings: string;
    severity: LogAnalysisReport['severity'];
    recommendations: string;
  }) {
    const reportId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO log_analysis_reports (
        id, task_id, task_name, devices, analysis_time, 
        log_count, summary, findings, recommendations, severity, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      reportId,
      task.id,
      task.name,
      task.stream_names,
      task.time_range,
      logCount,
      analysis.summary,
      analysis.findings,
      analysis.recommendations,
      analysis.severity,
      now
    );

    db.prepare(`
      UPDATE log_analysis_tasks 
      SET last_run = ?, last_status = 'success' 
      WHERE id = ?
    `).run(now, task.id);
  }

  async createTask(task: Omit<LogAnalysisTask, 'id' | 'created_at' | 'updated_at'>): Promise<string> {
    const id = randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO log_analysis_tasks (
        id, name, description, stream_ids, stream_names, 
        schedule, time_range, log_levels, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      task.name,
      task.description || null,
      task.stream_ids,
      task.stream_names,
      task.schedule,
      task.time_range || '24h',
      task.log_levels || '[]',
      task.enabled ? 1 : 0,
      now,
      now
    );

    if (task.enabled) {
      this.scheduleTask({
        ...task,
        id,
        created_at: now,
        updated_at: now
      });
    }

    return id;
  }

  async updateTask(taskId: string, updates: Partial<LogAnalysisTask>) {
    const now = new Date().toISOString();

    const setParts: string[] = [];
    const values: any[] = [];

    if (updates.name !== undefined) {
      setParts.push('name = ?');
      values.push(updates.name);
    }
    if (updates.description !== undefined) {
      setParts.push('description = ?');
      values.push(updates.description);
    }
    if (updates.stream_ids !== undefined) {
      setParts.push('stream_ids = ?');
      values.push(updates.stream_ids);
    }
    if (updates.stream_names !== undefined) {
      setParts.push('stream_names = ?');
      values.push(updates.stream_names);
    }
    if (updates.schedule !== undefined) {
      setParts.push('schedule = ?');
      values.push(updates.schedule);
    }
    if (updates.time_range !== undefined) {
      setParts.push('time_range = ?');
      values.push(updates.time_range);
    }
    if (updates.log_levels !== undefined) {
      setParts.push('log_levels = ?');
      values.push(updates.log_levels);
    }
    if (updates.enabled !== undefined) {
      setParts.push('enabled = ?');
      values.push(updates.enabled);
    }

    setParts.push('updated_at = ?');
    values.push(now);
    values.push(taskId);

    db.prepare(`UPDATE log_analysis_tasks SET ${setParts.join(', ')} WHERE id = ?`).run(...values);

    const task = db.prepare('SELECT * FROM log_analysis_tasks WHERE id = ?').get(taskId) as LogAnalysisTask;
    if (task && task.enabled) {
      this.scheduleTask(task);
    } else {
      this.cancelTask(taskId);
    }
  }

  async deleteTask(taskId: string) {
    this.cancelTask(taskId);
    db.prepare('DELETE FROM log_analysis_tasks WHERE id = ?').run(taskId);
    db.prepare('DELETE FROM log_analysis_reports WHERE task_id = ?').run(taskId);
  }

  getTasks(): LogAnalysisTask[] {
    return db.prepare('SELECT * FROM log_analysis_tasks ORDER BY created_at DESC').all() as LogAnalysisTask[];
  }

  getTask(taskId: string): LogAnalysisTask | undefined {
    return db.prepare('SELECT * FROM log_analysis_tasks WHERE id = ?').get(taskId) as LogAnalysisTask | undefined;
  }

  getReports(taskId?: string): LogAnalysisReport[] {
    if (taskId) {
      return db.prepare('SELECT * FROM log_analysis_reports WHERE task_id = ? ORDER BY created_at DESC').all(taskId) as LogAnalysisReport[];
    }
    return db.prepare('SELECT * FROM log_analysis_reports ORDER BY created_at DESC').all() as LogAnalysisReport[];
  }

  getReport(reportId: string): LogAnalysisReport | undefined {
    return db.prepare('SELECT * FROM log_analysis_reports WHERE id = ?').get(reportId) as LogAnalysisReport | undefined;
  }

  async exportReport(reportId: string): Promise<string | undefined> {
    const report = this.getReport(reportId);
    if (!report) return undefined;

    return `# 日志分析报告

## 任务信息
- 任务ID: ${report.task_id}
- 任务名称: ${report.task_name}
- 数据流: ${report.devices}
- 分析时间范围: ${report.analysis_time}
- 日志数量: ${report.log_count}
- 生成时间: ${new Date(report.created_at).toLocaleString('zh-CN')}

## 分析摘要
${report.summary}

## 关键发现
${report.findings}

## 严重程度评估
${report.severity.toUpperCase()}

## 建议措施
${report.recommendations}`;
  }
}

export const logAnalysisScheduler = new LogAnalysisScheduler();
