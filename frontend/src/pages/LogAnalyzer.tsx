import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import clsx from 'clsx';
import {
  Search,
  RefreshCw,
  Download,
  Brain,
  FileText,
  Clock,
  Server,
  AlertTriangle,
  ChevronDown,
  X,
  Copy,
  CheckCircle,
  Loader2,
  Calendar,
  Filter,
  FileDown,
  Sparkles,
  Bot,
} from 'lucide-react';

interface LogMessage {
  timestamp?: string;
  gl2_receive_timestamp?: string;
  source?: string;
  host?: string;
  gl2_source?: string;
  level?: number;
  severity?: number;
  message?: string;
  msg?: string;
  gl2_message_id?: string;
  _id?: string;
}

interface AnalysisResult {
  summary?: string;
  query?: string;
  [key: string]: unknown;
}

export default function LogAnalyzer() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  // 查询参数
  const [hostname, setHostname] = useState('');
  const [timeRange, setTimeRange] = useState('1h');
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilters, setLevelFilters] = useState<string[]>([]);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [searchLimit, setSearchLimit] = useState(100);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [selectedStreamId, setSelectedStreamId] = useState<string>('');

  // 结果状态
  const [selectedLogs, setSelectedLogs] = useState<LogMessage[]>([]);
  const [expandedLogIndex, setExpandedLogIndex] = useState(-1);
  const [aiAnalysisResult, setAiAnalysisResult] = useState<string | null>(null);
  const [isAiAnalyzing, setIsAiAnalyzing] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);

  // 从 URL 参数初始化（支持告警关联跳转）
  useEffect(() => {
    const urlAlertId = searchParams.get('alertId');
    const urlQuery = searchParams.get('query');

    if (urlQuery) {
      setSearchQuery(decodeURIComponent(urlQuery));
    }
  }, [searchParams]);

  // 获取 Graylog 配置状态
  const { data: graylogStatus } = useQuery({
    queryKey: ['graylog-status'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/status');
      return res.data.data;
    },
  });

  // 获取 Graylog 数据流列表
  const { data: streams = [] } = useQuery({
    queryKey: ['graylog-streams'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/streams');
      return res.data.data;
    },
    enabled: graylogStatus?.connected === true,
  });

  // 获取 Agent 列表
  const { data: agents = [] } = useQuery({
    queryKey: ['agents'],
    queryFn: async () => {
      const res = await api.get('/api/agents');
      return res.data.data as Array<{ id: string; name: string; enabled: number }>;
    },
  });

  // 过滤出已启用的 Agent
  const enabledAgents = agents.filter((a) => a.enabled === 1);

  // 日志查询
  const {
    data: logs = [],
    refetch: refetchLogs,
    isFetching: isFetchingLogs,
  } = useQuery({
    queryKey: ['log-analyzer-logs', hostname, timeRange, searchQuery, levelFilters.join(','), startTime, endTime, searchLimit, selectedStreamId],
    queryFn: async () => {
      const params: Record<string, string | number> = {
        query: searchQuery || '*',
        timerange: timeRange,
        limit: searchLimit,
      };

      if (hostname) {
        params.source = hostname;
      }

      if (levelFilters.length > 0) {
        params.level = levelFilters.join(',');
      }

      if (startTime) {
        params.startTime = startTime;
      }

      if (endTime) {
        params.endTime = endTime;
      }

      if (selectedStreamId) {
        params.streamId = selectedStreamId;
      }

      const res = await api.get('/api/monitoring/graylog/search', { params });
      return res.data.data as LogMessage[];
    },
    enabled: graylogStatus?.connected === true,
  });

  // 重置搜索
  const handleReset = () => {
    setHostname('');
    setSearchQuery('');
    setLevelFilters([]);
    setStartTime('');
    setEndTime('');
    setTimeRange('1h');
    setSearchLimit(100);
    setSelectedStreamId('');
    setSelectedLogs([]);
    setAiAnalysisResult(null);
  };

  // 全选/取消全选
  const handleSelectAll = () => {
    if (selectedLogs.length === logs.length) {
      setSelectedLogs([]);
    } else {
      setSelectedLogs([...logs]);
    }
  };

  // 选择单条日志
  const handleSelectLog = (log: LogMessage) => {
    const isSelected = selectedLogs.some(
      (l) => l.gl2_message_id === log.gl2_message_id || l._id === log._id
    );
    if (isSelected) {
      setSelectedLogs(selectedLogs.filter((l) => l !== log));
    } else {
      setSelectedLogs([...selectedLogs, log]);
    }
  };

  // AI 分析（调用系统平台的 Agent）
  const handleAiAnalyze = async () => {
    if (!isConnected) {
      alert('Graylog 未连接');
      return;
    }

    setIsAiAnalyzing(true);
    setAiAnalysisResult(null);

    try {
      const logsToAnalyze = selectedLogs.length > 0 ? selectedLogs : logs.slice(0, 50);
      
      const requestData: Record<string, unknown> = {
        logs: logsToAnalyze,
      };

      if (selectedAgentId) {
        requestData.agentId = selectedAgentId;
      }

      const res = await api.post('/api/monitoring/graylog/ai/summarize', requestData);

      if (res.data.success) {
        setAiAnalysisResult(res.data.data.summary);
      } else {
        setAiAnalysisResult('分析失败: ' + (res.data.error || '未知错误'));
      }
    } catch (error) {
      setAiAnalysisResult('AI 分析失败，请稍后重试');
    } finally {
      setIsAiAnalyzing(false);
    }
  };

  // 导出报告
  const handleExportReport = () => {
    const logsToExport = selectedLogs.length > 0 ? selectedLogs : logs;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

    const reportContent = {
      reportTitle: '日志分析报告',
      generatedAt: new Date().toLocaleString('zh-CN'),
      queryParams: {
        hostname,
        timeRange,
        searchQuery,
        levelFilters,
        startTime,
        endTime,
        resultCount: logsToExport.length,
      },
      aiAnalysis: aiAnalysisResult,
      logs: logsToExport.map((log, index) => ({
        index,
        timestamp: log.timestamp || log.gl2_receive_timestamp,
        source: log.source || log.host || log.gl2_source,
        level: log.level || log.severity,
        message: log.message || log.msg,
      })),
    };

    const blob = new Blob([JSON.stringify(reportContent, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `log-report-${timestamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 复制日志到剪贴板
  const handleCopyLogs = () => {
    const logsToCopy = selectedLogs.length > 0 ? selectedLogs : logs;
    const text = logsToCopy
      .map((l) => `[${l.timestamp || l.gl2_receive_timestamp}] [${l.source || l.host || l.gl2_source}] ${l.message || l.msg || JSON.stringify(l)}`)
      .join('\n');
    navigator.clipboard.writeText(text);
  };

  const isConnected = graylogStatus?.connected === true;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">日志分析</h1>
          <p className="text-gray-500 mt-1">查询分析 Graylog 日志，支持 AI 智能分析和报告导出</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={clsx(
            'flex items-center gap-2 px-4 py-2 rounded-full',
            isConnected ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
          )}>
            <div className={clsx('w-2 h-2 rounded-full', isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500')} />
            <span className="text-sm font-medium">
              {isConnected ? '已连接 Graylog' : '未连接'}
            </span>
          </div>
        </div>
      </div>

      {/* 状态指示器 */}
      {!isConnected && (
        <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
          <div className="flex items-center gap-2 text-yellow-800">
            <AlertTriangle className="w-5 h-5" />
            <span>Graylog 未连接，请在</span>
            <button
              onClick={() => navigate('/monitoring/graylog')}
              className="text-blue-600 hover:underline"
            >
              Graylog 配置页面
            </button>
            <span>进行配置</span>
          </div>
        </div>
      )}

      {/* 查询条件区域 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-4">
        <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
          <Search className="w-4 h-4" />
          查询条件
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Server className="w-4 h-4 inline mr-1" />
              主机名/IP
            </label>
            <input
              type="text"
              value={hostname}
              onChange={(e) => setHostname(e.target.value)}
              placeholder="输入主机名或 IP"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Bot className="w-4 h-4 inline mr-1" />
              选择Agent
            </label>
            <select
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            >
              <option value="">全部Agent</option>
              {enabledAgents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Filter className="w-4 h-4 inline mr-1" />
              数据流
            </label>
            <select
              value={selectedStreamId}
              onChange={(e) => setSelectedStreamId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            >
              <option value="">全部数据流</option>
              {streams.map((stream: { id: string; title: string }) => (
                <option key={stream.id} value={stream.id}>
                  {stream.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Clock className="w-4 h-4 inline mr-1" />
              时间范围
            </label>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            >
              <option value="5m">最近5分钟</option>
              <option value="15m">最近15分钟</option>
              <option value="30m">最近30分钟</option>
              <option value="1h">最近1小时</option>
              <option value="6h">最近6小时</option>
              <option value="12h">最近12小时</option>
              <option value="24h">最近24小时</option>
              <option value="7d">最近7天</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <AlertTriangle className="w-4 h-4 inline mr-1" />
              日志级别 (多选)
            </label>
            <div className="flex flex-wrap gap-1">
              {[
                { value: '0', label: 'EMERG' },
                { value: '1', label: 'ALERT' },
                { value: '2', label: 'CRIT' },
                { value: '3', label: 'ERROR' },
                { value: '4', label: 'WARN' },
                { value: '5', label: 'NOTICE' },
                { value: '6', label: 'INFO' },
                { value: '7', label: 'DEBUG' },
              ].map((level) => (
                <button
                  key={level.value}
                  onClick={() => {
                    if (levelFilters.includes(level.value)) {
                      setLevelFilters((prev) => prev.filter((l) => l !== level.value));
                    } else {
                      setLevelFilters((prev) => [...prev, level.value]);
                    }
                  }}
                  className={`px-2 py-1 text-xs rounded-full border transition-colors ${
                    levelFilters.includes(level.value)
                      ? 'bg-red-50 border-red-300 text-red-700'
                      : 'bg-gray-50 border-gray-300 text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {level.label}
                </button>
              ))}
            </div>
            {levelFilters.length > 0 && (
              <button
                onClick={() => setLevelFilters([])}
                className="mt-1 text-xs text-blue-600 hover:underline"
              >
                清除选择
              </button>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Download className="w-4 h-4 inline mr-1" />
              返回条数
            </label>
            <select
              value={searchLimit}
              onChange={(e) => setSearchLimit(Number(e.target.value))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            >
              <option value={50}>50条</option>
              <option value={100}>100条</option>
              <option value={200}>200条</option>
              <option value={500}>500条</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
          <div className="lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Search className="w-4 h-4 inline mr-1" />
              搜索关键词 (Lucene 语法)
            </label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="例如: source:web-* AND level:3"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Calendar className="w-4 h-4 inline mr-1" />
              开始时间
            </label>
            <input
              type="datetime-local"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => refetchLogs()}
            disabled={isFetchingLogs || !isConnected}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={clsx('w-4 h-4', isFetchingLogs ? 'animate-spin' : '')} />
            查询日志
          </button>
          <button
            onClick={handleReset}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
          >
            <X className="w-4 h-4" />
            重置
          </button>
          <button
            onClick={() => navigate('/monitoring/graylog')}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
          >
            <FileText className="w-4 h-4" />
            高级查询
          </button>
        </div>
      </div>

      {/* 操作按钮区域 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleAiAnalyze}
            disabled={isAiAnalyzing || !isConnected}
            className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50"
          >
            {isAiAnalyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Brain className="w-4 h-4" />
            )}
            AI 分析
          </button>

          <div className="flex-1" />

          <button
            onClick={handleCopyLogs}
            disabled={logs.length === 0}
            className="flex items-center gap-2 px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors disabled:opacity-50"
          >
            <Copy className="w-4 h-4" />
            复制
          </button>

          <button
            onClick={handleExportReport}
            disabled={logs.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" />
            导出报告
          </button>
        </div>
      </div>

      {/* AI 分析结果面板 */}
      {showAiPanel && (
        <div className="bg-white rounded-xl shadow-sm border border-purple-200 p-4 mb-4">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-purple-700 flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              AI 分析结果
            </h3>
            <button
              onClick={() => setShowAiPanel(false)}
              className="p-1 hover:bg-purple-100 rounded-lg transition-colors"
            >
              <X className="w-4 h-4 text-purple-600" />
            </button>
          </div>
          {isAiAnalyzing ? (
            <div className="flex items-center gap-2 text-purple-600">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>AI 正在分析日志，请稍候...</span>
            </div>
          ) : aiAnalysisResult ? (
            <div className="p-4 bg-purple-50 rounded-lg">
              <pre className="whitespace-pre-wrap text-sm text-purple-800 font-mono">
                {aiAnalysisResult}
              </pre>
            </div>
          ) : null}
        </div>
      )}

      {/* 日志结果区域 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-gray-700">
              共 {logs.length} 条日志
              {selectedLogs.length > 0 && ` (已选择 ${selectedLogs.length} 条)`}
            </span>
            <button
              onClick={handleSelectAll}
              className="text-sm text-blue-600 hover:text-blue-700"
            >
              {selectedLogs.length === logs.length ? '取消全选' : '全选'}
            </button>
          </div>
          <button
            onClick={() => navigate(`/monitoring/graylog?alertId=${searchParams.get('alertId') || ''}`)}
            className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1"
          >
            <FileText className="w-4 h-4" />
            查看原始数据
          </button>
        </div>

        <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
          <table className="w-full">
            <thead className="bg-gray-50 sticky top-0">
              <tr>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 w-10">选择</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">时间</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">来源</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">级别</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">消息内容</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {logs.map((log, index) => {
                const level = log.level || log.severity || 6;
                const levelColor =
                  level >= 5
                    ? 'bg-red-100 text-red-700'
                    : level >= 4
                    ? 'bg-yellow-100 text-yellow-700'
                    : 'bg-green-100 text-green-700';
                const levelText = level >= 5 ? '错误' : level >= 4 ? '警告' : '信息';

                const isSelected = selectedLogs.some(
                  (l) => l.gl2_message_id === log.gl2_message_id || l._id === log._id
                );
                const messageContent =
                  typeof log.message === 'string'
                    ? log.message
                    : typeof log.msg === 'string'
                    ? log.msg
                    : JSON.stringify(log.msg || log);
                const isExpanded = expandedLogIndex === index;

                return (
                  <tr key={index} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleSelectLog(log)}
                        className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>
                    <td
                      className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap cursor-pointer"
                      onClick={() => setExpandedLogIndex(isExpanded ? -1 : index)}
                    >
                      {(log.timestamp || log.gl2_receive_timestamp)
                        ? new Date(log.timestamp || log.gl2_receive_timestamp || '').toLocaleString('zh-CN')
                        : 'N/A'}
                    </td>
                    <td
                      className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap cursor-pointer"
                      onClick={() => setExpandedLogIndex(isExpanded ? -1 : index)}
                    >
                      {log.source || log.host || log.gl2_source || 'N/A'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={clsx(
                          'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                          levelColor
                        )}
                      >
                        {levelText}
                      </span>
                    </td>
                    <td
                      className="px-4 py-3 text-sm text-gray-700 cursor-pointer"
                      onClick={() => setExpandedLogIndex(isExpanded ? -1 : index)}
                    >
                      <div className="flex items-center gap-2">
                        <span className={messageContent.length > 80 ? 'truncate max-w-xl' : ''}>
                          {messageContent.substring(0, 80)}
                          {messageContent.length > 80 && '...'}
                        </span>
                        {messageContent.length > 80 && (
                          <ChevronDown
                            className={clsx(
                              'w-4 h-4 text-blue-500 flex-shrink-0 transition-transform',
                              isExpanded ? 'rotate-180' : ''
                            )}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {logs.length === 0 && !isFetchingLogs && (
            <div className="text-center py-12 text-gray-500">
              <Search className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p>暂无日志数据</p>
              <p className="text-sm text-gray-400 mt-1">请输入查询条件并点击"查询日志"</p>
            </div>
          )}

          {isFetchingLogs && (
            <div className="text-center py-12 text-gray-500">
              <Loader2 className="w-8 h-8 mx-auto mb-3 text-blue-500 animate-spin" />
              <p>正在查询日志...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
