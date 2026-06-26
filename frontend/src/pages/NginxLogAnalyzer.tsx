import { useState, useMemo, useCallback, useRef } from 'react';
import {
  Upload,
  FileText,
  TrendingUp,
  Search,
  Download,
  RefreshCw,
  Eye,
  EyeOff,
  Server,
  Globe,
  Zap,
  Users,
  Clock,
  Hash,
  BarChart2,
  Loader2,
  FileDown,
  AlertCircle,
  CheckCircle,
  Wifi,
  ArrowLeft,
  Layers,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';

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
  _dt?: Date;
  _tz_offset?: number;
}

interface LogStats {
  total_requests: number;
  unique_ips: number;
  avg_response_time: number;
  error_rate: number;
  error_count: number;
  status_distribution: Record<string, number>;
  top_urls: Array<{ url: string; count: number; percentage: number }>;
  top_ips: Array<{ ip: string; count: number; percentage: number }>;
  top_methods: Array<{ method: string; count: number; percentage: number }>;
  response_time: {
    p50: number;
    p90: number;
    p99: number;
    histogram: Record<string, number>;
  };
  hourly_distribution: Record<string, number>;
  user_agent_stats: Array<{ browser: string; os: string; count: number; percentage: number }>;
  bandwidth_stats: Array<{ hour: string; bytes: number }>;
}

type LogFormat = 'auto' | 'common' | 'main' | 'json' | 'logfmt';

const LOG_FORMAT_LABELS: Record<LogFormat, string> = {
  auto: '自动检测',
  common: 'Nginx Combined',
  main: 'Nginx Main',
  json: 'JSON 格式',
  logfmt: 'logfmt 格式',
};

const BROWSER_PATTERNS: Record<string, { pattern: RegExp; label: string }> = {
  chrome: { pattern: /chrome/i, label: 'Chrome' },
  firefox: { pattern: /firefox/i, label: 'Firefox' },
  safari: { pattern: /safari/i, label: 'Safari' },
  edge: { pattern: /edge|edg\//i, label: 'Edge' },
  ie: { pattern: /msie|trident/i, label: 'IE' },
  curl: { pattern: /curl/i, label: 'curl' },
  wget: { pattern: /wget/i, label: 'Wget' },
  python: { pattern: /python/i, label: 'Python' },
  bot: { pattern: /bot|crawler|spider/i, label: 'Bot' },
};

const OS_PATTERNS: Record<string, { pattern: RegExp; label: string }> = {
  windows: { pattern: /windows/i, label: 'Windows' },
  mac: { pattern: /mac os|macos/i, label: 'macOS' },
  linux: { pattern: /linux/i, label: 'Linux' },
  android: { pattern: /android/i, label: 'Android' },
  ios: { pattern: /iphone|ipad|ipod/i, label: 'iOS' },
};

const NGINX_COMBINED_REGEX = /^(?<remote_addr>\S+)\s+\S+\s+\S+\s+\[(?<time_local>[^\]]+)\]\s+"(?<request>[^"]*)"\s+(?<status>\d+)\s+(?<body_bytes_sent>\d+)\s+"(?<http_referer>[^"]*)"\s+"(?<http_user_agent>[^"]*)"(?:\s+"?(?<upstream_addr>[^"\s]+)"?)?(?:\s+(?<upstream_response_time>\S+))?(?:\s+(?<request_time>\S+))?/;

const NGINX_MAIN_REGEX = /^(?<remote_addr>\S+)\s+\[(?<time_local>[^\]]+)\]\s+"(?<request>[^"]*)"\s+(?<status>\d+)\s+(?<body_bytes_sent>\d+)(?:\s+"(?<http_referer>[^"]*)"\s+"(?<http_user_agent>[^"]*)")?(?:\s+"?(?<upstream_addr>[^"\s]+)"?)?(?:\s+(?<upstream_response_time>\S+))?(?:\s+(?<request_time>\S+))?/;

const LOGFMT_REGEX = /(?<key>\w+)=(?<value>"[^"]*"|\S+)/g;

function parseTime(timeStr: string): { dt: Date | null; tzOffset: number | null } {
  try {
    const match = timeStr.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:([+-])(\d{2}):?(\d{2})|Z)?/);
    if (match) {
      const [, year, month, day, hour, minute, second, ms, tzSign, tzHour, tzMin] = match;
      let dt = new Date(Date.UTC(
        parseInt(year),
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute),
        parseInt(second),
        ms ? parseInt(ms) * 1000 : 0
      ));
      let tzOffset = 0;
      if (tzSign) {
        const offsetMinutes = (parseInt(tzHour) * 60) + (tzMin ? parseInt(tzMin) : 0);
        tzOffset = (tzSign === '+' ? 1 : -1) * offsetMinutes / 60;
        dt = new Date(dt.getTime() - tzOffset * 3600000);
      }
      return { dt, tzOffset };
    }
  } catch {
    // ignore
  }

  try {
    const cleaned = timeStr.replace('Z', '+00:00');
    const dt = new Date(cleaned);
    if (!isNaN(dt.getTime())) {
      const tzOffset = dt.getTimezoneOffset() / -60;
      return { dt: new Date(dt.getTime() - tzOffset * 3600000), tzOffset };
    }
  } catch {
    // ignore
  }

  return { dt: null, tzOffset: null };
}

function detectLogFormat(sampleLines: string[]): LogFormat {
  let jsonSuccess = 0;
  let commonSuccess = 0;
  let mainSuccess = 0;
  let logfmtSuccess = 0;

  for (const line of sampleLines.slice(0, 10)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    try {
      JSON.parse(trimmed);
      jsonSuccess++;
    } catch {
      // not json
    }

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

  const threshold = sampleLines.slice(0, 10).length * 0.7;
  
  if (jsonSuccess >= threshold) return 'json';
  if (commonSuccess >= threshold) return 'common';
  if (mainSuccess >= threshold) return 'main';
  if (logfmtSuccess >= threshold) return 'logfmt';
  if (jsonSuccess > 0) return 'json';
  if (logfmtSuccess > 0) return 'logfmt';

  return 'unknown' as LogFormat;
}

function parseLine(line: string, format: LogFormat): LogEntry | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const parseRequest = (request: string): { method: string; path: string; protocol: string } => {
    const parts = request.split(' ');
    if (parts.length >= 2) {
      return {
        method: parts[0],
        path: parts[1],
        protocol: parts[2] || '',
      };
    }
    return { method: '', path: request, protocol: '' };
  };

  if (format === 'json' || format === 'auto') {
    try {
      const data = JSON.parse(trimmed);
      if (typeof data !== 'object' || data === null) return null;

      const rawTime = data.time_local || data['@timestamp'] || data.timestamp || data.time || '';
      const { dt, tzOffset } = parseTime(rawTime);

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
        _dt: dt || undefined,
        _tz_offset: tzOffset || undefined,
      };
    } catch {
      // not json
    }
  }

  if (format === 'common' || format === 'auto') {
    const match = trimmed.match(NGINX_COMBINED_REGEX);
    if (match && match.groups) {
      const { dt, tzOffset } = parseTime(match.groups.time_local || '');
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
        _dt: dt || undefined,
        _tz_offset: tzOffset || undefined,
      };
    }
  }

  if (format === 'main' || format === 'auto') {
    const match = trimmed.match(NGINX_MAIN_REGEX);
    if (match && match.groups) {
      const { dt, tzOffset } = parseTime(match.groups.time_local || '');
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
        _dt: dt || undefined,
        _tz_offset: tzOffset || undefined,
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

      const { dt, tzOffset } = parseTime(data.time_local || data.timestamp || '');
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
        _dt: dt || undefined,
        _tz_offset: tzOffset || undefined,
      };
    }
  }

  return null;
}

function parseUA(ua: string): { browser: string; os: string } {
  if (!ua || ua === '-') {
    return { browser: 'Unknown', os: 'Unknown' };
  }

  const uaLower = ua.toLowerCase();
  let browser = 'Unknown';
  let os = 'Unknown';

  for (const [key, { pattern, label }] of Object.entries(BROWSER_PATTERNS)) {
    if (pattern.test(uaLower) && (key !== 'chrome' || !BROWSER_PATTERNS.edge.pattern.test(uaLower))) {
      browser = label;
      break;
    }
  }

  for (const [key, { pattern, label }] of Object.entries(OS_PATTERNS)) {
    if (pattern.test(uaLower)) {
      os = label;
      break;
    }
  }

  return { browser, os };
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const k = (p / 100.0) * (n - 1);
  const f = Math.floor(k);
  const c = k - f;
  if (f + 1 < n) {
    return sorted[f] + c * (sorted[f + 1] - sorted[f]);
  }
  return sorted[f];
}

export default function NginxLogAnalyzer() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterMethod, setFilterMethod] = useState<string>('all');
  const [showRawLogs, setShowRawLogs] = useState(true);
  const [selectedLogFormat, setSelectedLogFormat] = useState<LogFormat>('auto');
  const [detectedFormat, setDetectedFormat] = useState<string>('');
  const [pasteContent, setPasteContent] = useState('');
  const [uploadedFileContent, setUploadedFileContent] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [isUploading, setIsUploading] = useState(false);
  const [isContentReady, setIsContentReady] = useState(false);
  const [fileSize, setFileSize] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'stats' | 'details'>('stats');
  
  const uploadXhrRef = useRef<XMLHttpRequest | null>(null);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadProgress(0);
    setUploadStatus('正在上传文件...');
    setUploadedFileName(file.name);
    setFileSize(formatFileSize(file.size));
    setIsContentReady(false);

    const maxFrontendSize = 10 * 1024 * 1024;

    if (file.size <= maxFrontendSize) {
      const reader = new FileReader();
      reader.onprogress = (event) => {
        if (event.lengthComputable) {
          const percentComplete = Math.round((event.loaded / event.total) * 100);
          setUploadProgress(percentComplete);
          setUploadStatus(`正在读取文件... ${percentComplete}%`);
        }
      };
      reader.onload = (event) => {
        setUploadedFileContent(event.target?.result as string);
        setUploadProgress(100);
        setUploadStatus('文件读取完成');
        setIsContentReady(true);
        setIsUploading(false);
      };
      reader.onerror = () => {
        setUploadStatus('文件读取失败');
        setIsUploading(false);
      };
      reader.readAsText(file);
    } else {
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('format', selectedLogFormat);

        const xhr = new XMLHttpRequest();
        uploadXhrRef.current = xhr;
        xhr.open('POST', '/api/nginx-log-analysis/upload', true);

        xhr.upload.addEventListener('progress', (event) => {
          if (event.lengthComputable) {
            const percentComplete = Math.round((event.loaded / event.total) * 50);
            setUploadProgress(percentComplete);
            setUploadStatus(`正在上传文件... ${percentComplete}%`);
          }
        });

        xhr.addEventListener('load', () => {
          uploadXhrRef.current = null;
          try {
            const response = JSON.parse(xhr.responseText);
            if (response.success) {
              setUploadProgress(100);
              setUploadStatus('分析完成');
              setDetectedFormat(LOG_FORMAT_LABELS[response.data.stats.format_detected as LogFormat] || response.data.stats.format_detected);
              
              const backendStats: LogStats = {
                total_requests: response.data.stats.total_requests,
                unique_ips: response.data.stats.unique_ips,
                avg_response_time: response.data.stats.avg_response_time,
                error_rate: response.data.stats.error_rate,
                error_count: response.data.stats.error_count,
                status_distribution: response.data.stats.status_distribution,
                top_urls: response.data.stats.top_urls.map((item: {url: string, count: number}) => ({
                  ...item,
                  percentage: Math.round((item.count / response.data.stats.total_requests) * 10000) / 100
                })),
                top_ips: response.data.stats.top_ips.map((item: {ip: string, count: number}) => ({
                  ...item,
                  percentage: Math.round((item.count / response.data.stats.total_requests) * 10000) / 100
                })),
                top_methods: response.data.stats.top_methods.map((item: {method: string, count: number}) => ({
                  ...item,
                  percentage: Math.round((item.count / response.data.stats.total_requests) * 10000) / 100
                })),
                response_time: {
                  p50: 0,
                  p90: 0,
                  p99: 0,
                  histogram: {}
                },
                hourly_distribution: response.data.stats.hourly_distribution,
                user_agent_stats: [],
                bandwidth_stats: []
              };
              
              setLogs([]);
              window.logAnalysisStats = backendStats;
              
              setTimeout(() => {
                setUploadStatus('');
              }, 1500);
            } else {
              setUploadStatus('分析失败: ' + response.message);
              setTimeout(() => setUploadStatus(''), 3000);
            }
          } catch {
            setUploadStatus('服务器响应解析失败');
            setTimeout(() => setUploadStatus(''), 3000);
          }
          setIsUploading(false);
        });

        xhr.addEventListener('error', () => {
          uploadXhrRef.current = null;
          setUploadStatus('上传失败');
          setIsUploading(false);
        });

        xhr.addEventListener('abort', () => {
          uploadXhrRef.current = null;
          setUploadStatus('上传已取消');
          setIsUploading(false);
        });

        xhr.setRequestHeader('Authorization', `Bearer ${localStorage.getItem('token')}`);
        xhr.send(formData);
      } catch (error) {
        uploadXhrRef.current = null;
        setUploadStatus('上传失败');
        setIsUploading(false);
      }
    }
  }, [selectedLogFormat]);

  const handleStopUpload = useCallback(() => {
    if (uploadXhrRef.current) {
      uploadXhrRef.current.abort();
    }
    setUploadStatus('正在取消...');
  }, []);

  const handleAnalyze = useCallback(async (content: string) => {
    if (!content.trim()) return;

    setIsLoading(true);
    setUploadProgress(0);
    setUploadStatus('正在解析日志...');

    try {
      setUploadProgress(30);
      const lines = content.split('\n').filter(line => line.trim());
      setUploadProgress(50);

      const detected = selectedLogFormat === 'auto' ? detectLogFormat(lines) : selectedLogFormat;
      setDetectedFormat(LOG_FORMAT_LABELS[detected as LogFormat]);

      setUploadProgress(70);
      setUploadStatus('正在分析数据...');

      const parsedLogs: LogEntry[] = [];
      const totalLines = lines.length;
      
      for (let i = 0; i < totalLines; i++) {
        const parsed = parseLine(lines[i], selectedLogFormat);
        if (parsed) {
          parsedLogs.push(parsed);
        }
        if (i % Math.ceil(totalLines / 10) === 0) {
          setUploadProgress(70 + Math.round((i / totalLines) * 20));
        }
      }

      setUploadProgress(95);
      setUploadStatus('正在生成统计...');

      setTimeout(() => {
        setLogs(parsedLogs);
        setUploadProgress(100);
        setUploadStatus('分析完成');
        setTimeout(() => {
          setUploadStatus('');
        }, 1000);
        setIsLoading(false);
      }, 300);

    } catch (error) {
      console.error('Failed to parse log file:', error);
      setUploadStatus('解析失败');
      setTimeout(() => {
        setUploadStatus('');
      }, 2000);
      alert('解析日志文件失败，请确保文件格式正确');
      setIsLoading(false);
    }
  }, [selectedLogFormat]);

  const handleStartAnalysis = useCallback(() => {
    if (uploadedFileContent || pasteContent.trim()) {
      handleAnalyze(uploadedFileContent || pasteContent);
    }
  }, [uploadedFileContent, pasteContent, handleAnalyze]);

  const handleSampleData = useCallback(() => {
    const sampleLogs = `192.168.1.100 - - [22/Jun/2024:10:00:00 +0800] "GET /index.html HTTP/1.1" 200 1500 "https://example.com" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" 0.123
192.168.1.101 - - [22/Jun/2024:10:00:01 +0800] "POST /api/login HTTP/1.1" 200 500 "-" "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36" 0.456
192.168.1.100 - - [22/Jun/2024:10:00:02 +0800] "GET /about.html HTTP/1.1" 404 200 "-" "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" 0.089
192.168.1.102 - - [22/Jun/2024:10:00:03 +0800] "GET /api/users HTTP/1.1" 200 2000 "https://example.com" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" 0.789
192.168.1.100 - - [22/Jun/2024:10:00:04 +0800] "GET /static/css/main.css HTTP/1.1" 304 0 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" 0.012
192.168.1.103 - - [22/Jun/2024:10:00:05 +0800] "GET /api/status HTTP/1.1" 500 1000 "-" "curl/7.68.0" 2.345
192.168.1.104 - - [22/Jun/2024:10:00:08 +0800] "GET /search?q=nginx HTTP/1.1" 200 1500 "https://google.com" "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" 0.912
192.168.1.100 - - [22/Jun/2024:12:00:00 +0800] "GET /index.html HTTP/1.1" 200 1500 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" 0.145
192.168.1.105 - - [22/Jun/2024:12:00:01 +0800] "POST /api/data HTTP/1.1" 200 800 "-" "curl/7.68.0" 0.876
192.168.1.100 - - [22/Jun/2024:12:00:02 +0800] "GET /error.html HTTP/1.1" 404 200 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" 0.123`;

    setPasteContent(sampleLogs);
    setIsContentReady(true);
    handleAnalyze(sampleLogs);
  }, [handleAnalyze]);

  const handleReset = () => {
    setLogs([]);
    setDetectedFormat('');
    setSearchTerm('');
    setFilterStatus('all');
    setFilterMethod('all');
    setActiveTab('stats');
    setPasteContent('');
    setUploadedFileContent('');
    setUploadedFileName('');
    setIsUploading(false);
    setIsContentReady(false);
    setFileSize('');
  };

  const stats: LogStats = useMemo(() => {
    if (logs.length === 0) {
      return {
        total_requests: 0,
        unique_ips: 0,
        avg_response_time: 0,
        error_rate: 0,
        error_count: 0,
        status_distribution: {},
        top_urls: [],
        top_ips: [],
        top_methods: [],
        response_time: {
          p50: 0,
          p90: 0,
          p99: 0,
          histogram: { '0-0.1s': 0, '0.1-0.5s': 0, '0.5-1s': 0, '>1s': 0 },
        },
        hourly_distribution: {},
        user_agent_stats: [],
        bandwidth_stats: [],
      };
    }

    const statusCounter: Record<string, number> = {};
    const urlCounter: Record<string, number> = {};
    const ipCounter: Record<string, number> = {};
    const methodCounter: Record<string, number> = {};
    const hourlyCounter: Record<string, number> = {};
    const bandwidthHourly: Record<string, number> = {};
    const uaCounter: Record<string, number> = {};
    const responseTimes: number[] = [];
    const ipSet: Set<string> = new Set();
    let errorCount = 0;

    logs.forEach(log => {
      ipSet.add(log.remote_addr);
      ipCounter[log.remote_addr] = (ipCounter[log.remote_addr] || 0) + 1;

      const status = String(log.status);
      statusCounter[status] = (statusCounter[status] || 0) + 1;

      if (log.status >= 400 && log.status < 600) {
        errorCount++;
      }

      const path = log.request_path.split('?')[0].split('#')[0];
      if (path) {
        urlCounter[path] = (urlCounter[path] || 0) + 1;
      }

      const method = log.request_method || 'UNKNOWN';
      methodCounter[method] = (methodCounter[method] || 0) + 1;

      if (log.request_time > 0) {
        responseTimes.push(log.request_time);
      }

      const hour = log._dt ? `${log._dt.getHours().toString().padStart(2, '0')}` : '00';
      hourlyCounter[hour] = (hourlyCounter[hour] || 0) + 1;
      bandwidthHourly[hour] = (bandwidthHourly[hour] || 0) + log.body_bytes_sent;

      const { browser, os } = parseUA(log.http_user_agent);
      const uaKey = `${browser}|${os}`;
      uaCounter[uaKey] = (uaCounter[uaKey] || 0) + 1;
    });

    const sortedStatusKeys = Object.keys(statusCounter).sort((a, b) => parseInt(a) - parseInt(b));
    const sortedStatus: Record<string, number> = {};
    for (const key of sortedStatusKeys) {
      sortedStatus[key] = statusCounter[key];
    }

    const topUrls = Object.entries(urlCounter)
      .map(([url, count]) => ({ url, count, percentage: Math.round((count / logs.length) * 10000) / 100 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const topIps = Object.entries(ipCounter)
      .map(([ip, count]) => ({ ip, count, percentage: Math.round((count / logs.length) * 10000) / 100 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const topMethods = Object.entries(methodCounter)
      .map(([method, count]) => ({ method, count, percentage: Math.round((count / logs.length) * 10000) / 100 }))
      .sort((a, b) => b.count - a.count);

    const histogram: Record<string, number> = { '0-0.1s': 0, '0.1-0.5s': 0, '0.5-1s': 0, '>1s': 0 };
    for (const t of responseTimes) {
      if (t < 0.1) histogram['0-0.1s']++;
      else if (t < 0.5) histogram['0.1-0.5s']++;
      else if (t < 1) histogram['0.5-1s']++;
      else histogram['>1s']++;
    }

    const userAgentStats = Object.entries(uaCounter)
      .map(([key, count]) => {
        const [browser, os] = key.split('|');
        return { browser, os, count, percentage: Math.round((count / logs.length) * 10000) / 100 };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const bandwidthStats = Object.entries(bandwidthHourly)
      .map(([hour, bytes]) => ({ hour, bytes }))
      .sort((a, b) => a.hour.localeCompare(b.hour));

    const sortedHourly = Object.keys(hourlyCounter)
      .sort()
      .reduce((acc, hour) => {
        acc[hour] = hourlyCounter[hour];
        return acc;
      }, {} as Record<string, number>);

    return {
      total_requests: logs.length,
      unique_ips: ipSet.size,
      avg_response_time: responseTimes.length > 0 ? Math.round((responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length) * 1000) / 1000 : 0,
      error_rate: Math.round((errorCount / logs.length) * 10000) / 100,
      error_count: errorCount,
      status_distribution: sortedStatus,
      top_urls: topUrls,
      top_ips: topIps,
      top_methods: topMethods,
      response_time: {
        p50: Math.round(percentile(responseTimes, 50) * 1000),
        p90: Math.round(percentile(responseTimes, 90) * 1000),
        p99: Math.round(percentile(responseTimes, 99) * 1000),
        histogram,
      },
      hourly_distribution: sortedHourly,
      user_agent_stats: userAgentStats,
      bandwidth_stats: bandwidthStats,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    return logs.filter(log => {
      const matchesSearch = !searchTerm ||
        log.remote_addr.includes(searchTerm) ||
        log.request_path.toLowerCase().includes(searchTerm.toLowerCase()) ||
        log.http_user_agent.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = filterStatus === 'all' ||
        (filterStatus === '2xx' && log.status >= 200 && log.status < 300) ||
        (filterStatus === '3xx' && log.status >= 300 && log.status < 400) ||
        (filterStatus === '4xx' && log.status >= 400 && log.status < 500) ||
        (filterStatus === '5xx' && log.status >= 500);

      const matchesMethod = filterMethod === 'all' || log.request_method === filterMethod;

      return matchesSearch && matchesStatus && matchesMethod;
    });
  }, [logs, searchTerm, filterStatus, filterMethod]);

  const methods = useMemo(() => {
    const uniqueMethods = new Set(logs.map(log => log.request_method).filter(Boolean));
    return Array.from(uniqueMethods);
  }, [logs]);

  const formatSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatBandwidth = (bytes: number): string => {
    if (bytes === 0) return '0 B/h';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i] + '/h';
  };

  const getStatusColor = (status: number): string => {
    if (status >= 200 && status < 300) return 'bg-emerald-500';
    if (status >= 300 && status < 400) return 'bg-blue-500';
    if (status >= 400 && status < 500) return 'bg-amber-500';
    return 'bg-red-500';
  };

  const getStatusBadge = (status: number): string => {
    if (status >= 200 && status < 300) return 'bg-emerald-100 text-emerald-700';
    if (status >= 300 && status < 400) return 'bg-blue-100 text-blue-700';
    if (status >= 400 && status < 500) return 'bg-amber-100 text-amber-700';
    return 'bg-red-100 text-red-700';
  };

  const exportToCSV = () => {
    const headers = ['IP', '时间', '方法', 'URL', '状态码', '大小', '来源', 'User-Agent', '响应时间'];
    const rows = logs.map(log => [
      log.remote_addr,
      log.time_local,
      log.request_method,
      log.request_path,
      log.status,
      log.body_bytes_sent,
      log.http_referer,
      log.http_user_agent,
      log.request_time,
    ]);

    const csvContent = [headers.join(','), ...rows.map(row => `"${row.join('","')}"`)].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `nginx-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  const exportReport = () => {
    const report = `Nginx 日志分析报告
生成时间: ${new Date().toLocaleString()}
============================

概览统计
--------
总请求数: ${stats.total_requests.toLocaleString()}
独立IP数: ${stats.unique_ips}
平均响应时间: ${stats.avg_response_time.toFixed(3)}s
错误率: ${stats.error_rate}%
错误数量: ${stats.error_count}

状态码分布
----------
${Object.entries(stats.status_distribution).map(([code, count]) => `  ${code}: ${count}`).join('\n')}

请求方法分布
------------
${stats.top_methods.map(m => `  ${m.method}: ${m.count} (${m.percentage}%)`).join('\n')}

响应时间统计
------------
P50: ${stats.response_time.p50}ms
P90: ${stats.response_time.p90}ms
P99: ${stats.response_time.p99}ms
直方图:
  0-0.1s: ${stats.response_time.histogram['0-0.1s']}
  0.1-0.5s: ${stats.response_time.histogram['0.1-0.5s']}
  0.5-1s: ${stats.response_time.histogram['0.5-1s']}
  >1s: ${stats.response_time.histogram['>1s']}

访问量 TOP 10 IP
----------------
${stats.top_ips.map((ip, i) => `  ${i + 1}. ${ip.ip}: ${ip.count}次`).join('\n')}

访问量 TOP 10 URL
-----------------
${stats.top_urls.map((url, i) => `  ${i + 1}. ${url.url}: ${url.count}次`).join('\n')}`;

    const blob = new Blob([report], { type: 'text/plain;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `nginx-analysis-report-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
  };

  return (
    <div className="min-h-screen bg-[#f0f2f5] p-6">
      {/* 头部 */}
      <div className="bg-white rounded-lg shadow-sm p-4 mb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={handleReset}
              className="flex items-center gap-2 text-gray-500 hover:text-gray-700 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-sm">返回</span>
            </button>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-blue-500 rounded-lg flex items-center justify-center">
                <FileText className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-gray-900">Nginx 日志分析器</h1>
                <p className="text-xs text-gray-500">上传日志文件进行深度分析</p>
              </div>
            </div>
          </div>
          
          {logs.length > 0 && (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 rounded-lg">
                <Layers className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-medium text-blue-700">{logs.length.toLocaleString()} 条日志</span>
              </div>
              {detectedFormat && (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-purple-50 rounded-lg">
                  <CheckCircle className="w-4 h-4 text-purple-600" />
                  <span className="text-sm font-medium text-purple-700">{detectedFormat}</span>
                </div>
              )}
              <button
                onClick={exportToCSV}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <FileDown className="w-4 h-4" />
                导出CSV
              </button>
              <button
                onClick={exportReport}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <Download className="w-4 h-4" />
                导出报告
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 加载中 */}
      {(isLoading || isUploading) && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 shadow-xl w-full max-w-md mx-4">
            <div className="flex flex-col items-center">
              <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mb-4">
                <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                {isUploading ? '正在读取文件...' : '分析中...'}
              </h3>
              <p className="text-gray-500 mb-4">{uploadStatus}</p>
              <div className="w-full bg-gray-200 rounded-full h-2.5">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="text-sm text-gray-400 mt-2">{uploadProgress}%</p>
              {uploadedFileName && (
                <p className="text-xs text-gray-400 mt-2">
                  {uploadedFileName} {fileSize && `(${fileSize})`}
                </p>
              )}
              {isUploading && (
                <button
                  onClick={handleStopUpload}
                  className="mt-4 px-6 py-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-2"
                >
                  <XCircle className="w-4 h-4" />
                  停止上传
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 上传区域 */}
      {logs.length === 0 ? (
        <div className="bg-white rounded-lg shadow-sm p-8">
          <div className="flex flex-col items-center">
            <div className="w-20 h-20 bg-gradient-to-br from-purple-100 to-blue-100 rounded-2xl flex items-center justify-center mb-4">
              <Upload className="w-10 h-10 text-purple-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">上传日志文件分析</h3>
            <p className="text-gray-500 mb-6 text-center max-w-2xl">
              支持多种日志格式：.log、.txt、Nginx Combined、Nginx Main、JSON、logfmt 等
            </p>
            
            <div className="w-full max-w-2xl space-y-4">
              {/* 文件格式选择 */}
              <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-lg">
                <span className="text-sm font-medium text-gray-700">日志格式：</span>
                <select
                  value={selectedLogFormat}
                  onChange={(e) => setSelectedLogFormat(e.target.value as LogFormat)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm bg-white shadow-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-medium"
                >
                  {Object.entries(LOG_FORMAT_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
                <span className="text-xs text-gray-400">(可选择自动检测或手动指定)</span>
              </div>

              {/* 文件上传区域 */}
              <label className="flex flex-col items-center gap-3 px-6 py-8 border-2 border-dashed border-gray-300 rounded-xl hover:border-blue-500 hover:bg-blue-50 cursor-pointer transition-all group bg-gray-50">
                <div className="w-14 h-14 bg-white rounded-full flex items-center justify-center shadow-sm group-hover:bg-blue-100 transition-colors">
                  <FileText className="w-7 h-7 text-gray-400 group-hover:text-blue-600 transition-colors" />
                </div>
                <div className="text-center">
                  <span className="text-base font-medium text-gray-700 group-hover:text-blue-600 transition-colors">
                    点击或拖拽上传日志文件
                  </span>
                  <p className="text-sm text-gray-500 mt-1">
                    支持 .log, .txt, .json, .logfmt 等多种格式
                  </p>
                </div>
                <input
                  type="file"
                  accept=".log,.txt,.json,.logfmt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              {/* 上传进度条 */}
              {isUploading && (
                <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                      <span className="text-sm text-blue-700">正在读取文件...</span>
                    </div>
                    <span className="text-sm font-bold text-blue-700">{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-blue-100 rounded-full h-2">
                    <div
                      className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-sm text-blue-600 mt-2">
                    {uploadedFileName} {fileSize && `(${fileSize})`}
                  </p>
                </div>
              )}

              {/* 已上传文件信息 */}
              {uploadedFileName && !isUploading && (
                <div className="p-4 bg-emerald-50 rounded-lg border border-emerald-200">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <CheckCircle className="w-5 h-5 text-emerald-600" />
                      <div>
                        <span className="text-sm font-medium text-emerald-700">{uploadedFileName}</span>
                        {fileSize && (
                          <span className="text-xs text-emerald-600 ml-2">({fileSize})</span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setUploadedFileContent('');
                        setUploadedFileName('');
                        setIsContentReady(false);
                        setFileSize('');
                      }}
                      className="text-xs text-red-600 hover:text-red-800 font-medium"
                    >
                      移除
                    </button>
                  </div>
                </div>
              )}

              {/* 操作按钮 */}
              <div className="flex gap-3">
                <button
                  onClick={handleSampleData}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                >
                  <Zap className="w-4 h-4" />
                  加载示例数据
                </button>
              </div>

              {/* 手动开始分析按钮 */}
              {(isContentReady || pasteContent.trim()) && (
                <button
                  onClick={handleStartAnalysis}
                  disabled={isLoading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg hover:from-purple-700 hover:to-blue-700 transition-all shadow-lg shadow-purple-500/30 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      分析中...
                    </>
                  ) : (
                    <>
                      <TrendingUp className="w-5 h-5" />
                      开始分析
                    </>
                  )}
                </button>
              )}

              {/* 粘贴日志内容 */}
              <div className="pt-4 border-t border-gray-200">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  或粘贴日志内容
                </label>
                <textarea
                  value={pasteContent}
                  onChange={(e) => {
                    setPasteContent(e.target.value);
                    if (e.target.value.trim()) {
                      setIsContentReady(true);
                    }
                  }}
                  placeholder="粘贴日志内容到这里，支持多行..."
                  className="w-full h-32 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none text-sm font-mono bg-white"
                />
                {pasteContent.trim() && (
                  <p className="text-xs text-gray-500 mt-1">
                    已粘贴 {pasteContent.split('\n').filter(l => l.trim()).length} 行内容
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 统计概览 */}
          {activeTab === 'stats' && (
            <div className="space-y-4">
              {/* 统计卡片 */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <div className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                      <Server className="w-4 h-4 text-blue-600" />
                    </div>
                    <span className="text-xs text-gray-500">总请求数</span>
                  </div>
                  <p className="text-2xl font-bold text-gray-900">{stats.total_requests.toLocaleString()}</p>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
                      <Globe className="w-4 h-4 text-purple-600" />
                    </div>
                    <span className="text-xs text-gray-500">独立IP数</span>
                  </div>
                  <p className="text-2xl font-bold text-purple-600">{stats.unique_ips}</p>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 bg-emerald-100 rounded-lg flex items-center justify-center">
                      <CheckCircle className="w-4 h-4 text-emerald-600" />
                    </div>
                    <span className="text-xs text-gray-500">成功率</span>
                  </div>
                  <p className="text-2xl font-bold text-emerald-600">{((1 - stats.error_rate / 100) * 100).toFixed(1)}%</p>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 bg-amber-100 rounded-lg flex items-center justify-center">
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                    </div>
                    <span className="text-xs text-gray-500">错误率</span>
                  </div>
                  <p className="text-2xl font-bold text-amber-600">{stats.error_rate}%</p>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 bg-cyan-100 rounded-lg flex items-center justify-center">
                      <Clock className="w-4 h-4 text-cyan-600" />
                    </div>
                    <span className="text-xs text-gray-500">平均响应时间</span>
                  </div>
                  <p className="text-2xl font-bold text-cyan-600">{(stats.avg_response_time * 1000).toFixed(0)}ms</p>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center">
                      <AlertCircle className="w-4 h-4 text-red-600" />
                    </div>
                    <span className="text-xs text-gray-500">错误数量</span>
                  </div>
                  <p className="text-2xl font-bold text-red-600">{stats.error_count}</p>
                </div>
              </div>

              {/* 状态码和方法分布 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-lg shadow-sm p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-blue-600" />
                    状态码分布
                  </h3>
                  <div className="space-y-3">
                    {Object.entries(stats.status_distribution).map(([code, count]) => {
                      const percentage = (count / stats.total_requests) * 100;
                      const colors: Record<string, string> = {
                        '2': 'bg-emerald-500',
                        '3': 'bg-blue-500',
                        '4': 'bg-amber-500',
                        '5': 'bg-red-500',
                      };
                      const bgColor = colors[code.charAt(0)] || 'bg-gray-500';
                      return (
                        <div key={code} className="flex items-center gap-3">
                          <span className={clsx('px-2 py-1 rounded text-xs font-bold text-white min-w-[50px] text-center', bgColor)}>
                            {code}
                          </span>
                          <div className="flex-1">
                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                              <div className={clsx('h-full rounded-full transition-all duration-500', bgColor)} style={{ width: `${percentage}%` }} />
                            </div>
                          </div>
                          <span className="text-sm text-gray-600 min-w-[60px] text-right">{count} ({percentage.toFixed(1)}%)</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Zap className="w-4 h-4 text-purple-600" />
                    请求方法分布
                  </h3>
                  <div className="space-y-3">
                    {stats.top_methods.map((item, index) => {
                      const colors = ['bg-blue-500', 'bg-emerald-500', 'bg-purple-500', 'bg-amber-500', 'bg-pink-500'];
                      return (
                        <div key={index} className="flex items-center gap-3">
                          <span className="px-2 py-1 rounded text-xs font-bold text-white min-w-[50px] text-center bg-gray-600">
                            {item.method}
                          </span>
                          <div className="flex-1">
                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                              <div className={clsx('h-full rounded-full transition-all duration-500', colors[index % colors.length])} style={{ width: `${item.percentage}%` }} />
                            </div>
                          </div>
                          <span className="text-sm text-gray-600 min-w-[80px] text-right">{item.count} ({item.percentage}%)</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 响应时间和UA统计 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-lg shadow-sm p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-cyan-600" />
                    响应时间统计
                  </h3>
                  <div className="grid grid-cols-3 gap-3 mb-4">
                    <div className="text-center p-3 bg-blue-50 rounded-lg">
                      <p className="text-xs text-blue-600 mb-1">P50</p>
                      <p className="text-xl font-bold text-blue-700">{stats.response_time.p50}ms</p>
                    </div>
                    <div className="text-center p-3 bg-purple-50 rounded-lg">
                      <p className="text-xs text-purple-600 mb-1">P90</p>
                      <p className="text-xl font-bold text-purple-700">{stats.response_time.p90}ms</p>
                    </div>
                    <div className="text-center p-3 bg-amber-50 rounded-lg">
                      <p className="text-xs text-amber-600 mb-1">P99</p>
                      <p className="text-xl font-bold text-amber-700">{stats.response_time.p99}ms</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {Object.entries(stats.response_time.histogram).map(([range, count]) => (
                      <div key={range} className="flex items-center justify-between">
                        <span className="text-sm text-gray-600 w-16">{range}</span>
                        <div className="flex-1 mx-3 h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${(count / stats.total_requests) * 100}%` }} />
                        </div>
                        <span className="text-sm text-gray-500 w-12 text-right">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-600" />
                    User-Agent 统计
                  </h3>
                  <div className="space-y-2 max-h-[200px] overflow-auto">
                    {stats.user_agent_stats.map((item, index) => (
                      <div key={index} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                        <div>
                          <span className="text-sm font-medium text-gray-700">{item.browser}</span>
                          <span className="text-xs text-gray-400 ml-2">({item.os})</span>
                        </div>
                        <span className="text-sm text-gray-600">{item.count} ({item.percentage}%)</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* TOP URL 和 IP */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-lg shadow-sm p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Hash className="w-4 h-4 text-orange-600" />
                    访问量 TOP 10 URL
                  </h3>
                  <div className="space-y-2 max-h-[300px] overflow-auto">
                    {stats.top_urls.map((item, index) => (
                      <div key={index} className="flex items-center gap-3">
                        <span className="w-6 h-6 bg-gray-100 rounded-full flex items-center justify-center text-xs font-bold text-gray-600">
                          {index + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-sm text-gray-700 truncate" title={item.url}>{item.url}</span>
                            <span className="text-sm text-gray-500 ml-2">{item.count}</span>
                          </div>
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full bg-orange-500 rounded-full" style={{ width: `${item.percentage}%` }} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-indigo-600" />
                    访问量 TOP 10 IP
                  </h3>
                  <div className="space-y-2 max-h-[300px] overflow-auto">
                    {stats.top_ips.map((item, index) => (
                      <div key={index} className="flex items-center gap-3">
                        <span className="w-6 h-6 bg-gray-100 rounded-full flex items-center justify-center text-xs font-bold text-gray-600">
                          {index + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-sm text-gray-700 font-mono">{item.ip}</span>
                            <span className="text-sm text-gray-500 ml-2">{item.count}</span>
                          </div>
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${item.percentage}%` }} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 小时分布 */}
              <div className="bg-white rounded-lg shadow-sm p-5">
                <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-green-600" />
                  每小时请求量趋势
                </h3>
                <div className="flex items-end gap-1 h-40">
                  {Object.entries(stats.hourly_distribution).map(([hour, count]) => {
                    const maxCount = Math.max(...Object.values(stats.hourly_distribution));
                    const height = maxCount > 0 ? (count / maxCount) * 100 : 0;
                    return (
                      <div key={hour} className="flex-1 flex flex-col items-center group">
                        <div className="w-full flex flex-col items-center justify-end h-full">
                          <span className="text-xs text-gray-500 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">{count}</span>
                          <div
                            className="w-full bg-gradient-to-t from-green-500 to-green-300 rounded-t transition-all duration-500 hover:from-green-600 hover:to-green-400 min-h-[4px]"
                            style={{ height: `${Math.max(height, 2)}%` }}
                          />
                        </div>
                        <span className="text-xs text-gray-400 mt-2">{hour}:00</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 日志详情 */}
          {activeTab === 'details' && (
            <div className="bg-white rounded-lg shadow-sm">
              <div className="p-4 border-b border-gray-200">
                <div className="flex flex-wrap gap-3">
                  <div className="flex-1 min-w-[200px] relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="搜索 IP、URL 或 User-Agent..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                  >
                    <option value="all">全部状态码</option>
                    <option value="2xx">2xx 成功</option>
                    <option value="3xx">3xx 重定向</option>
                    <option value="4xx">4xx 客户端错误</option>
                    <option value="5xx">5xx 服务器错误</option>
                  </select>
                  <select
                    value={filterMethod}
                    onChange={(e) => setFilterMethod(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                  >
                    <option value="all">全部方法</option>
                    {methods.map((method) => (
                      <option key={method} value={method}>{method}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => setShowRawLogs(!showRawLogs)}
                    className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50 transition-colors"
                  >
                    {showRawLogs ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    {showRawLogs ? '原始格式' : '表格格式'}
                  </button>
                </div>
                <p className="text-sm text-gray-500 mt-2">共 {filteredLogs.length} 条记录</p>
              </div>

              <div className="max-h-[600px] overflow-auto">
                {showRawLogs ? (
                  <div className="space-y-1 p-4 font-mono text-xs">
                    {filteredLogs.map((log, index) => (
                      <div
                        key={index}
                        className="p-2 rounded hover:bg-gray-50 border-l-2 border-transparent hover:border-blue-500"
                      >
                        <code className="text-gray-800">{log.request}</code>
                        <span className={clsx('ml-2 px-1.5 py-0.5 rounded text-xs font-bold text-white', getStatusColor(log.status))}>
                          {log.status}
                        </span>
                        <span className="ml-2 text-gray-500">{log.remote_addr}</span>
                        <span className="ml-2 text-gray-400">{log.time_local}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-white border-b">
                      <tr>
                        <th className="text-left px-4 py-3 font-semibold text-gray-700">IP</th>
                        <th className="text-left px-4 py-3 font-semibold text-gray-700">时间</th>
                        <th className="text-left px-4 py-3 font-semibold text-gray-700">方法</th>
                        <th className="text-left px-4 py-3 font-semibold text-gray-700">URL</th>
                        <th className="text-left px-4 py-3 font-semibold text-gray-700">状态码</th>
                        <th className="text-left px-4 py-3 font-semibold text-gray-700">大小</th>
                        <th className="text-left px-4 py-3 font-semibold text-gray-700">响应时间</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLogs.map((log, index) => (
                        <tr key={index} className="border-b hover:bg-gray-50">
                          <td className="px-4 py-2 text-gray-700 font-mono">{log.remote_addr}</td>
                          <td className="px-4 py-2 text-gray-500 text-xs">{log.time_local}</td>
                          <td className="px-4 py-2">
                            <span className="px-2 py-0.5 bg-gray-100 rounded text-xs font-medium">{log.request_method}</span>
                          </td>
                          <td className="px-4 py-2 text-gray-700 truncate max-w-[200px]" title={log.request_path}>{log.request_path}</td>
                          <td className="px-4 py-2">
                            <span className={clsx('px-2 py-0.5 rounded text-xs font-bold text-white', getStatusColor(log.status))}>{log.status}</span>
                          </td>
                          <td className="px-4 py-2 text-gray-600">{formatSize(log.body_bytes_sent)}</td>
                          <td className="px-4 py-2 text-gray-600">{(log.request_time * 1000).toFixed(0)}ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 底部操作栏 */}
          <div className="mt-4 bg-white rounded-lg shadow-sm p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => setActiveTab('stats')}
                  className={clsx(
                    'flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium transition-all',
                    activeTab === 'stats' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:bg-gray-200'
                  )}
                >
                  <BarChart2 className="w-4 h-4" />
                  统计概览
                </button>
                <button
                  onClick={() => setActiveTab('details')}
                  className={clsx(
                    'flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium transition-all',
                    activeTab === 'details' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:bg-gray-200'
                  )}
                >
                  <Hash className="w-4 h-4" />
                  日志详情
                </button>
              </div>
              <button
                onClick={handleReset}
                className="flex items-center gap-1.5 px-4 py-2 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                重新上传
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
