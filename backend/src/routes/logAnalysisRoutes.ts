import { Router, Request, Response } from 'express';
import { logAnalysisScheduler, LogAnalysisTask } from '../services/logAnalysisScheduler';
import { requireRole } from '../middleware/auth';
import db from '../models/database';

const router = Router();

router.get('/tasks', (_req: Request, res: Response) => {
  try {
    const tasks = logAnalysisScheduler.getTasks();
    res.json({ success: true, data: tasks });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/tasks/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const task = logAnalysisScheduler.getTask(id);
    if (!task) {
      return res.status(404).json({ success: false, error: 'Task not found' });
    }
    res.json({ success: true, data: task });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/tasks', requireRole('admin', 'operator'), (req: Request, res: Response) => {
  try {
    const { name, description, stream_ids, stream_names, schedule, time_range, log_levels, enabled = true } = req.body;

    if (!name || !schedule || !stream_ids || !stream_names) {
      return res.status(400).json({ success: false, error: 'Name, schedule, stream_ids, and stream_names are required' });
    }

    const taskId = logAnalysisScheduler.createTask({
      name,
      description,
      stream_ids: typeof stream_ids === 'string' ? stream_ids : JSON.stringify(stream_ids),
      stream_names: typeof stream_names === 'string' ? stream_names : JSON.stringify(stream_names),
      schedule,
      time_range: time_range || '24h',
      log_levels: typeof log_levels === 'string' ? log_levels : JSON.stringify(log_levels || []),
      enabled: enabled ? 1 : 0,
    });

    res.status(201).json({ success: true, data: { id: taskId, name } });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.put('/tasks/:id', requireRole('admin', 'operator'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates: Partial<LogAnalysisTask> = req.body;

    if (updates.stream_ids && typeof updates.stream_ids !== 'string') {
      updates.stream_ids = JSON.stringify(updates.stream_ids);
    }
    if (updates.stream_names && typeof updates.stream_names !== 'string') {
      updates.stream_names = JSON.stringify(updates.stream_names);
    }
    if (updates.log_levels && typeof updates.log_levels !== 'string') {
      updates.log_levels = JSON.stringify(updates.log_levels);
    }

    logAnalysisScheduler.updateTask(id, updates);
    res.json({ success: true, data: { id } });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.delete('/tasks/:id', requireRole('admin', 'operator'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    logAnalysisScheduler.deleteTask(id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/tasks/:id/run', requireRole('admin', 'operator'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const task = logAnalysisScheduler.getTask(id);
    if (!task) {
      return res.status(404).json({ success: false, error: 'Task not found' });
    }
    await logAnalysisScheduler.executeAnalysis(task);
    res.json({ success: true, message: 'Task execution started' });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/reports', (req: Request, res: Response) => {
  try {
    const { task_id } = req.query;
    const reports = logAnalysisScheduler.getReports(task_id as string);
    res.json({ success: true, data: reports });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/reports/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const report = logAnalysisScheduler.getReport(id);
    if (!report) {
      return res.status(404).json({ success: false, error: 'Report not found' });
    }
    res.json({ success: true, data: report });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/reports/:id/export', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const content = await logAnalysisScheduler.exportReport(id);
    if (!content) {
      return res.status(404).json({ success: false, error: 'Report not found' });
    }
    res.setHeader('Content-Type', 'text/markdown');
    res.setHeader('Content-Disposition', `attachment; filename="log-analysis-report-${id}.md"`);
    res.send(content);
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/devices', (req: Request, res: Response) => {
  try {
    const servers = db.prepare('SELECT id, hostname as name, "server" as type FROM servers WHERE enabled = 1').all();
    const networkDevices = db.prepare('SELECT id, name, "network" as type FROM network_devices WHERE enabled = 1').all();
    const devices = [...servers, ...networkDevices];
    res.json({ success: true, data: devices });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

export default router;
