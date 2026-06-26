import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger';
import { authenticateToken } from '../middleware/auth';

const router = Router();

// 配置文件上传存储
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `nginx-log-${uniqueSuffix}-${file.originalname}`);
  }
});

const upload = multer({ 
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024 * 1024 // 5GB 限制
  },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = ['.log', '.txt', '.json', '.logfmt'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExtensions.includes(ext) || file.mimetype === 'text/plain') {
      cb(null, true);
    } else {
      cb(new Error('不支持的文件格式'));
    }
  }
});

interface LogEntry {
  remote_addr: string;
  time_local: string;
  request: string;
  request_method: string;
  request_path: string;
  request_protocol: string;
  status: number;
  body_bytes_sent: number;
  http_referer: string;
  http_user_agent: string;
  request_time: number;
  upstream_addr: string;
  upstream_response_time: number;
}

interface LogStats {
  total_lines: number;
  parsed_lines: number;
  failed_lines: number;
  total_requests: number;
  unique_ips: number;
  avg_response_time: number;
  error_rate: number;
  error_count: number;
  status_distribution: Record<string, number>;
  top_urls: Array<{ url: string; count: number }>;
  top_ips: Array<{ ip: string; count: number }>;
  top_methods: Array<{ method: string; count: number }>;
  hourly_distribution: Record<string, number>;
  format_detected: string;
}

const NGINX_COMBINED_REGEX = /^(?<remote_addr>\S+)\s+\S+\s+\S+\s+\[(?<time_local>[^\]]+)\]\s+"(?<request>[^"]*)"\s+(?<status>\d+)\s+(?<body_bytes_sent>\d+)\s+"(?<http_referer>[^"]*)"\s+"(?<http_user_agent>[^"]*)"(?:\s+"?(?<upstream_addr>[^"\s]+)"?)?(?:\s+(?<upstream_response_time>\S+))?(?:\s+(?<request_time>\S+))?/;
const NGINX_MAIN_REGEX = /^(?<remote_addr>\S+)\s+\[(?<time_local>[^\]]+)\]\s+"(?<request>[^"]*)"\s+(?<status>\d+)\s+(?<body_bytes_sent>\d+)(?:\s+"(?<http_referer>[^"]*)"\s+"(?<http_user_agent>[^"]*)")?(?:\s+"?(?<upstream_addr>[^"\s]+)"?)?(?:\s+(?<upstream_response_time>\S+))?(?:\s+(?<request_time>\S+))?/;
const LOGFMT_REGEX = /(?<key>\w+)=(?<value>"[^"]*"|\S+)/g;

type LogFormat = 'combined' | 'main' | 'json' | 'logfmt' | 'auto';

function detectLogFormat(sampleLines: string[]): LogFormat {
  let jsonSuccess = 0;
  let commonSuccess = 0;
  let mainSuccess = 0;
  let logfmtSuccess = 0;

  for (const line of sampleLines.slice(0, 50)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    try {
      JSON.parse(trimmed);
      jsonSuccess++;
    } catch {}

    if (NGINX_COMBINED_REGEX.test(trimmed)) {
      commonSuccess++;
    }

    if (NGINX_MAIN_REGEX.test(trimmed)) {
      mainSuccess++;
    }

    const logfmtMatches = [...trimmed.matchAll(LOGFMT_REGEX)];
    if (logfmtMatches.length >= 3) {
      logfmtSuccess++;
    }
  }

  const threshold = sampleLines.slice(0, 50).length * 0.6;
  
  if (jsonSuccess >= threshold) return 'json';
  if (commonSuccess >= threshold) return 'combined';
  if (mainSuccess >= threshold) return 'main';
  if (logfmtSuccess >= threshold) return 'logfmt';
  
  if (commonSuccess > mainSuccess) return 'combined';
  return 'combined';
}

function parseRequest(request: string): { method: string; path: string; protocol: string } {
  const parts = request.split(' ');
  if (parts.length >= 2) {
    return {
      method: parts[0],
      path: parts[1],
      protocol: parts[2] || '',
    };
  }
  return { method: '', path: request, protocol: '' };
}

function parseLine(line: string, format: LogFormat): LogEntry | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  if (format === 'json' || format === 'auto') {
    try {
      const data = JSON.parse(trimmed);
      if (typeof data !== 'object' || data === null) return null;

      const rawTime = data.time_local || data['@timestamp'] || data.timestamp || data.time || '';
      const remote_addr = data.remote_addr || data.clientip || data.remote_ip || data.src_ip || data.client || '0.0.0.0';
      const upstream_addr = data.upstream_addr || data.upstreamhost || data.upstream_host || data.upstream || '-';
      const http_user_agent = data.http_user_agent || data.agent || data.user_agent || data.ua || '';
      const http_referer = data.http_referer || data.referer || '-';
      const request_time = parseFloat(data.responsetime || data.request_time || data.response_time || '0') || 0;
      const upstream_response_time = parseFloat(data.upstreamtime || data.upstream_response_time || '0') || 0;
      const body_bytes_sent = parseInt(data.body_bytes_sent || data.size || data.bytes || '0') || 0;
      const status = parseInt(data.status as string) || 0;

      const request_str = data.request || '';
      const { method, path, protocol } = request_str
        ? parseRequest(request_str)
        : {
            method: data.method || data.request_method || '-',
            path: data.url || data.request_path || data.path || data.request_uri || '-',
            protocol: data.protocol || data.request_protocol || '-',
          };

      return {
        remote_addr,
        time_local: rawTime,
        request: request_str || `${method} ${path} ${protocol}`.trim(),
        request_method: method,
        request_path: path,
        request_protocol: protocol,
        status,
        body_bytes_sent,
        http_referer,
        http_user_agent,
        request_time,
        upstream_addr,
        upstream_response_time,
      };
    } catch {}
  }

  if (format === 'combined' || format === 'auto') {
    const match = trimmed.match(NGINX_COMBINED_REGEX);
    if (match && match.groups) {
      const { method, path, protocol } = parseRequest(match.groups.request || '');
      const urt = parseFloat(match.groups.upstream_response_time || '') || null;
      const rt = parseFloat(match.groups.request_time || '') || null;

      return {
        remote_addr: match.groups.remote_addr || '',
        time_local: match.groups.time_local || '',
        request: match.groups.request || '',
        request_method: method,
        request_path: path,
        request_protocol: protocol,
        status: parseInt(match.groups.status || '0') || 0,
        body_bytes_sent: parseInt(match.groups.body_bytes_sent || '0') || 0,
        http_referer: match.groups.http_referer || '-',
        http_user_agent: match.groups.http_user_agent || '',
        request_time: urt !== null && rt === null ? urt : (rt || 0),
        upstream_addr: match.groups.upstream_addr || '-',
        upstream_response_time: urt !== null && rt !== null ? urt : 0,
      };
    }
  }

  if (format === 'main' || format === 'auto') {
    const match = trimmed.match(NGINX_MAIN_REGEX);
    if (match && match.groups) {
      const { method, path, protocol } = parseRequest(match.groups.request || '');
      const urt = parseFloat(match.groups.upstream_response_time || '') || null;
      const rt = parseFloat(match.groups.request_time || '') || null;

      return {
        remote_addr: match.groups.remote_addr || '',
        time_local: match.groups.time_local || '',
        request: match.groups.request || '',
        request_method: method,
        request_path: path,
        request_protocol: protocol,
        status: parseInt(match.groups.status || '0') || 0,
        body_bytes_sent: parseInt(match.groups.body_bytes_sent || '0') || 0,
        http_referer: match.groups.http_referer || '-',
        http_user_agent: match.groups.http_user_agent || '',
        request_time: urt !== null && rt === null ? urt : (rt || 0),
        upstream_addr: match.groups.upstream_addr || '-',
        upstream_response_time: urt !== null && rt !== null ? urt : 0,
      };
    }
  }

  if (format === 'logfmt' || format === 'auto') {
    const matches = [...trimmed.matchAll(LOGFMT_REGEX)];
    if (matches.length > 0) {
      const data: Record<string, string> = {};
      for (const m of matches) {
        let value = m.groups!.value;
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.slice(1, -1);
        }
        data[m.groups!.key] = value;
      }

      const { method, path, protocol } = parseRequest(data.request || '');

      return {
        remote_addr: data.remote_addr || data.host || '0.0.0.0',
        time_local: data.time_local || data.timestamp || '',
        request: data.request || '',
        request_method: method,
        request_path: path,
        request_protocol: protocol,
        status: parseInt(data.status || '0') || 0,
        body_bytes_sent: parseInt(data.body_bytes_sent || '0') || 0,
        http_referer: data.http_referer || '-',
        http_user_agent: data.http_user_agent || '',
        request_time: parseFloat(data.request_time || '0') || 0,
        upstream_addr: data.upstream_addr || data.upstream || '-',
        upstream_response_time: parseFloat(data.upstream_response_time || '0') || 0,
      };
    }
  }

  return null;
}

const BROWSER_PATTERNS: Record<string, RegExp> = {
  chrome: /chrome/i,
  firefox: /firefox/i,
  safari: /safari/i,
  edge: /edge|edg\//i,
  ie: /msie|trident/i,
  curl: /curl/i,
  wget: /wget/i,
  python: /python/i,
  bot: /bot|crawler|spider/i,
};

const OS_PATTERNS: Record<string, RegExp> = {
  windows: /windows/i,
  mac: /mac os|macos/i,
  linux: /linux/i,
  android: /android/i,
  ios: /iphone|ipad|ipod/i,
};

function parseUA(ua: string): { browser: string; os: string } {
  if (!ua || ua === '-') {
    return { browser: 'Unknown', os: 'Unknown' };
  }

  const uaLower = ua.toLowerCase();
  let browser = 'Unknown';
  let os = 'Unknown';

  for (const [key, pattern] of Object.entries(BROWSER_PATTERNS)) {
    if (pattern.test(uaLower) && (key !== 'chrome' || !BROWSER_PATTERNS.edge.test(uaLower))) {
      browser = key.charAt(0).toUpperCase() + key.slice(1);
      break;
    }
  }

  for (const [key, pattern] of Object.entries(OS_PATTERNS)) {
    if (pattern.test(uaLower)) {
      os = key.charAt(0).toUpperCase() + key.slice(1);
      break;
    }
  }

  return { browser, os };
}

const analysisCache = new Map<string, { stats: LogStats; entries: LogEntry[]; filePath: string }>();
const uploadTasks = new Map<string, { progress: number; status: string; startedAt: number }>();

router.post('/upload', authenticateToken, upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: '请选择要上传的文件' });
    }

    const taskId = req.file.filename.replace(/^nginx-log-/, '').replace(/-.*/, '');
    
    uploadTasks.set(taskId, {
      progress: 0,
      status: '文件上传完成，正在检测格式...',
      startedAt: Date.now()
    });

    const filePath = req.file.path;
    const fileSize = fs.statSync(filePath).size;
    
    const sampleLines: string[] = [];
    let sampleSize = 0;
    
    const sampleStream = fs.createReadStream(filePath, { encoding: 'utf-8' });
    for await (const chunk of sampleStream) {
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (sampleLines.length < 100) {
          sampleLines.push(line);
        }
      }
      sampleSize += chunk.length;
      if (sampleSize > 100 * 1024 || sampleLines.length >= 100) break;
    }

    const detectedFormat = detectLogFormat(sampleLines);
    uploadTasks.get(taskId)!.progress = 10;
    uploadTasks.get(taskId)!.status = `检测到格式: ${detectedFormat}`;

    const stats: LogStats = {
      total_lines: 0,
      parsed_lines: 0,
      failed_lines: 0,
      total_requests: 0,
      unique_ips: 0,
      avg_response_time: 0,
      error_rate: 0,
      error_count: 0,
      status_distribution: {},
      top_urls: [],
      top_ips: [],
      top_methods: [],
      hourly_distribution: {},
      format_detected: detectedFormat,
    };

    const entries: LogEntry[] = [];
    const urlCounts = new Map<string, number>();
    const ipCounts = new Map<string, number>();
    const methodCounts = new Map<string, number>();
    const hourCounts = new Map<string, number>();
    const responseTimes: number[] = [];

    let lineCount = 0;
    let parsedCount = 0;
    let errorCount = 0;

    const stream = fs.createReadStream(filePath, { encoding: 'utf-8' });
    let remaining = '';
    
    for await (const chunk of stream) {
      const allLines = (remaining + chunk).split('\n');
      remaining = allLines.pop() || '';

      for (const line of allLines) {
        lineCount++;
        const parsed = parseLine(line, detectedFormat);
        
        if (parsed) {
          parsedCount++;
          
          urlCounts.set(parsed.request_path, (urlCounts.get(parsed.request_path) || 0) + 1);
          ipCounts.set(parsed.remote_addr, (ipCounts.get(parsed.remote_addr) || 0) + 1);
          methodCounts.set(parsed.request_method, (methodCounts.get(parsed.request_method) || 0) + 1);
          
          const hour = parsed.time_local.match(/(\d{2}:\d{2}):\d{2}/)?.[1] || 'unknown';
          hourCounts.set(hour, (hourCounts.get(hour) || 0) + 1);
          
          if (parsed.status >= 400) errorCount++;
          
          if (parsed.request_time > 0) responseTimes.push(parsed.request_time);
          
          if (entries.length < 10000) {
            entries.push(parsed);
          }
        } else {
          errorCount++;
        }

        if (lineCount % 10000 === 0) {
          const progress = Math.min(90, 10 + (lineCount / (fileSize / 100)) * 80);
          uploadTasks.get(taskId)!.progress = Math.round(progress);
          uploadTasks.get(taskId)!.status = `正在解析第 ${lineCount.toLocaleString()} 行...`;
        }
      }
    }

    stats.total_lines = lineCount;
    stats.parsed_lines = parsedCount;
    stats.failed_lines = errorCount;
    stats.total_requests = parsedCount;
    stats.unique_ips = ipCounts.size;
    stats.error_count = errorCount;
    stats.error_rate = parsedCount > 0 ? Math.round((errorCount / parsedCount) * 10000) / 100 : 0;
    
    stats.avg_response_time = responseTimes.length > 0 
      ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length * 100) / 100 
      : 0;

    for (const [status, count] of [...ipCounts.entries()]) {
      stats.status_distribution[status] = count;
    }

    stats.top_urls = [...urlCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([url, count]) => ({ url, count }));

    stats.top_ips = [...ipCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([ip, count]) => ({ ip, count }));

    stats.top_methods = [...methodCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([method, count]) => ({ method, count }));

    for (const [hour, count] of hourCounts) {
      stats.hourly_distribution[hour] = count;
    }

    uploadTasks.get(taskId)!.progress = 100;
    uploadTasks.get(taskId)!.status = '分析完成';

    analysisCache.set(taskId, { stats, entries, filePath });

    setTimeout(() => {
      uploadTasks.delete(taskId);
    }, 300000);

    res.json({
      success: true,
      data: {
        task_id: taskId,
        file_name: req.file.originalname,
        file_size: fileSize,
        stats,
      },
    });
  } catch (error) {
    logger.error('Nginx log analysis failed:', error);
    res.status(500).json({ 
      success: false, 
      message: '分析失败: ' + (error instanceof Error ? error.message : '未知错误') 
    });
  }
});

router.get('/upload/progress/:taskId', authenticateToken, (req: Request, res: Response) => {
  const taskId = req.params.taskId;
  const task = uploadTasks.get(taskId);
  
  if (task) {
    res.json({ success: true, data: task });
  } else {
    res.json({ success: false, message: '任务不存在或已完成' });
  }
});

router.get('/result/:taskId', authenticateToken, (req: Request, res: Response) => {
  const taskId = req.params.taskId;
  const cached = analysisCache.get(taskId);
  
  if (cached) {
    res.json({ success: true, data: { stats: cached.stats } });
  } else {
    res.status(404).json({ success: false, message: '分析结果不存在' });
  }
});

router.get('/entries/:taskId', authenticateToken, (req: Request, res: Response) => {
  const taskId = req.params.taskId;
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 50;
  
  const cached = analysisCache.get(taskId);
  
  if (!cached) {
    return res.status(404).json({ success: false, message: '分析结果不存在' });
  }

  const start = (page - 1) * limit;
  const end = start + limit;
  const paginatedEntries = cached.entries.slice(start, end);

  res.json({
    success: true,
    data: {
      entries: paginatedEntries,
      total: cached.entries.length,
      page,
      limit,
      total_pages: Math.ceil(cached.entries.length / limit),
    },
  });
});

router.delete('/result/:taskId', authenticateToken, (req: Request, res: Response) => {
  const taskId = req.params.taskId;
  const cached = analysisCache.get(taskId);
  
  if (cached) {
    try {
      fs.unlinkSync(cached.filePath);
    } catch {}
    analysisCache.delete(taskId);
  }
  
  res.json({ success: true });
});

router.post('/analyze-text', authenticateToken, (req: Request, res: Response) => {
  try {
    const { content, format } = req.body;
    if (!content) {
      return res.status(400).json({ success: false, message: '请提供日志内容' });
    }

    const detectedFormat = format === 'auto' ? detectLogFormat(content.split('\n')) : (format as LogFormat);
    
    const lines = content.split('\n').filter(line => line.trim());
    const stats: LogStats = {
      total_lines: lines.length,
      parsed_lines: 0,
      failed_lines: 0,
      total_requests: 0,
      unique_ips: 0,
      avg_response_time: 0,
      error_rate: 0,
      error_count: 0,
      status_distribution: {},
      top_urls: [],
      top_ips: [],
      top_methods: [],
      hourly_distribution: {},
      format_detected: detectedFormat,
    };

    const entries: LogEntry[] = [];
    const urlCounts = new Map<string, number>();
    const ipCounts = new Map<string, number>();
    const methodCounts = new Map<string, number>();
    const hourCounts = new Map<string, number>();
    const responseTimes: number[] = [];

    for (const line of lines) {
      const parsed = parseLine(line, detectedFormat);
      if (parsed) {
        stats.parsed_lines++;
        entries.push(parsed);
        
        urlCounts.set(parsed.request_path, (urlCounts.get(parsed.request_path) || 0) + 1);
        ipCounts.set(parsed.remote_addr, (ipCounts.get(parsed.remote_addr) || 0) + 1);
        methodCounts.set(parsed.request_method, (methodCounts.get(parsed.request_method) || 0) + 1);
        
        const hour = parsed.time_local.match(/(\d{2}:\d{2}):\d{2}/)?.[1] || 'unknown';
        hourCounts.set(hour, (hourCounts.get(hour) || 0) + 1);
        
        if (parsed.status >= 400) stats.error_count++;
        if (parsed.request_time > 0) responseTimes.push(parsed.request_time);
      } else {
        stats.failed_lines++;
      }
    }

    stats.total_requests = stats.parsed_lines;
    stats.unique_ips = ipCounts.size;
    stats.error_rate = stats.parsed_lines > 0 ? Math.round((stats.error_count / stats.parsed_lines) * 10000) / 100 : 0;
    stats.avg_response_time = responseTimes.length > 0 
      ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length * 100) / 100 
      : 0;

    stats.top_urls = [...urlCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([url, count]) => ({ url, count }));

    stats.top_ips = [...ipCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([ip, count]) => ({ ip, count }));

    stats.top_methods = [...methodCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([method, count]) => ({ method, count }));

    for (const [hour, count] of hourCounts) {
      stats.hourly_distribution[hour] = count;
    }

    res.json({
      success: true,
      data: {
        stats,
        entries: entries.slice(0, 10000),
        total_entries: entries.length,
      },
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: '分析失败: ' + (error instanceof Error ? error.message : '未知错误') 
    });
  }
});

export default router;
