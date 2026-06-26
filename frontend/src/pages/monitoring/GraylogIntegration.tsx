import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  Settings,
  RefreshCw,
  ExternalLink,
  Server,
  Clock,
  Grid3X3,
  Key,
  Edit3,
  X,
  Save,
  BookOpen,
  Search,
  Filter,
  FileText,
  ChevronDown,
  Brain,
  Sparkles,
  Copy,
  Play,
  Loader2,
} from 'lucide-react';

export default function GraylogIntegration() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [graylogUrl, setGraylogUrl] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authType, setAuthType] = useState<'token' | 'password'>('password');
  const [showIframe, setShowIframe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [configError, setConfigError] = useState('');
  const [activeTab, setActiveTab] = useState<'streams' | 'dashboards' | 'logs'>('streams');
  
  // 日志搜索相关状态
  const [searchQuery, setSearchQuery] = useState('');
  const [timeRange, setTimeRange] = useState('5m');
  const [searchLimit, setSearchLimit] = useState(100);
  const [selectedStream, setSelectedStream] = useState<{ id: string; title: string } | null>(null);
  const [expandedLogIndex, setExpandedLogIndex] = useState(-1);
  const [sourceFilter, setSourceFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [availableSources, setAvailableSources] = useState<string[]>([]);
  const [alertId, setAlertId] = useState<string | null>(null);
  const [showQueryBuilder, setShowQueryBuilder] = useState(false);
  const [showSyntaxHelp, setShowSyntaxHelp] = useState(false);
  const [savedQueries, setSavedQueries] = useState<{ name: string; query: string }[]>([]);
  const [queryHistory, setQueryHistory] = useState<string[]>([]);
  
  // AI 分析相关状态
  const [aiAnalyzeInput, setAiAnalyzeInput] = useState('');
  const [aiAnalyzeResult, setAiAnalyzeResult] = useState<string | null>(null);
  const [isAiAnalyzing, setIsAiAnalyzing] = useState(false);
  const [showAiAnalyze, setShowAiAnalyze] = useState(false);
  
  // AI 总结相关状态
  const [aiSummaryResult, setAiSummaryResult] = useState<string | null>(null);
  const [isAiSummarizing, setIsAiSummarizing] = useState(false);
  const [showAiSummary, setShowAiSummary] = useState(false);
  
  // 从URL参数初始化搜索
  useEffect(() => {
    const urlQuery = searchParams.get('query');
    const urlAlertId = searchParams.get('alertId');
    
    if (urlQuery) {
      setSearchQuery(decodeURIComponent(urlQuery));
      setActiveTab('logs');
      // 添加到查询历史
      setQueryHistory(prev => {
        const newHistory = [decodeURIComponent(urlQuery), ...prev.filter(q => q !== decodeURIComponent(urlQuery))].slice(0, 10);
        return newHistory;
      });
    }
    
    if (urlAlertId) {
      setAlertId(urlAlertId);
    }
    
    // 加载保存的查询
    const saved = localStorage.getItem('graylog_saved_queries');
    if (saved) {
      setSavedQueries(JSON.parse(saved));
    }
    
    // 加载查询历史
    const history = localStorage.getItem('graylog_query_history');
    if (history) {
      setQueryHistory(JSON.parse(history));
    }
  }, [searchParams]);
  
  // 保存查询历史到本地存储
  useEffect(() => {
    localStorage.setItem('graylog_query_history', JSON.stringify(queryHistory));
  }, [queryHistory]);
  
  // 保存查询
  const saveQuery = (name: string, query: string) => {
    const newSaved = [...savedQueries.filter(q => q.name !== name), { name, query }];
    setSavedQueries(newSaved);
    localStorage.setItem('graylog_saved_queries', JSON.stringify(newSaved));
  };
  
  // 删除保存的查询
  const deleteSavedQuery = (name: string) => {
    const newSaved = savedQueries.filter(q => q.name !== name);
    setSavedQueries(newSaved);
    localStorage.setItem('graylog_saved_queries', JSON.stringify(newSaved));
  };
  
  // 使用模板查询
  const useQueryTemplate = (query: string) => {
    setSearchQuery(query);
    setQueryHistory(prev => {
      const newHistory = [query, ...prev.filter(q => q !== query)].slice(0, 10);
      return newHistory;
    });
  };
  
  // 查询模板
  const queryTemplates = [
    { name: '所有错误日志', query: 'level:3 OR level:4' },
    { name: '最近错误', query: 'level:3 AND source:*' },
    { name: '特定IP', query: 'source:192.168.1.*' },
    { name: '数据库错误', query: 'message:*(ERROR|exception|failed)*' },
    { name: '超时错误', query: 'message:*(timeout|Timeout)*' },
    { name: '认证失败', query: 'message:*(authentication|auth|login)* AND message:*(failed|denied)*' },
  ];

  const { data: graylogConfig, refetch } = useQuery({
    queryKey: ['graylog-config'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/config');
      return res.data.data;
    },
    enabled: true,
    staleTime: 5 * 60 * 1000,
  });

  const { data: graylogStatus } = useQuery({
    queryKey: ['graylog-status'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/status');
      return res.data.data;
    },
    enabled: !!graylogConfig?.url,
    refetchInterval: 30000,
  });

  const { data: systemInfo } = useQuery({
    queryKey: ['graylog-system'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/system');
      return res.data.data;
    },
    enabled: graylogStatus?.connected === true,
  });

  const { data: streams } = useQuery({
    queryKey: ['graylog-streams'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/streams');
      return res.data.data;
    },
    enabled: graylogStatus?.connected === true,
  });

  const { data: dashboards } = useQuery({
    queryKey: ['graylog-dashboards'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/dashboards');
      return res.data.data;
    },
    enabled: graylogStatus?.connected === true,
  });

  const { data: logMessages = [], refetch: refetchLogs, isFetching: isFetchingLogs } = useQuery({
    queryKey: ['graylog-logs', searchQuery, timeRange, searchLimit, selectedStream?.id, sourceFilter, levelFilter, startTime, endTime],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/search', {
        params: {
          query: searchQuery || '*',
          timerange: timeRange,
          limit: searchLimit,
          streamId: selectedStream?.id,
          source: sourceFilter,
          level: levelFilter,
          startTime: startTime,
          endTime: endTime,
        },
      });
      const data = res.data.data as any[];
      const sources = [...new Set(data?.map((msg: any) => msg.source || msg.host || msg.gl2_source).filter(Boolean))];
      setAvailableSources(sources as string[]);
      return data;
    },
    enabled: graylogStatus?.connected === true,
  });

  // 获取告警详情
  const { data: alertInfo } = useQuery({
    queryKey: ['graylog-alert-info', alertId],
    queryFn: async () => {
      if (!alertId) return null;
      try {
        const res = await api.get(`/api/monitoring/alerts/${alertId}`);
        return res.data.data || res.data;
      } catch {
        return null;
      }
    },
    enabled: !!alertId,
    retry: false,
  });

  // 跳转到告警详情页面
  const handleViewAlertDetail = () => {
    if (alertId) {
      navigate(`/monitoring/alerts/${alertId}`);
    }
  };

  // 复制查询语句到剪贴板
  const handleCopyQuery = async (query: string) => {
    try {
      await navigator.clipboard.writeText(query);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = query;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  // AI 分析 - 调用后端接口获取查询建议
  const handleAiAnalyze = async () => {
    if (!aiAnalyzeInput.trim()) return;
    setIsAiAnalyzing(true);
    setAiAnalyzeResult(null);
    try {
      const payload: Record<string, any> = {
        description: aiAnalyzeInput,
        alertId: alertId || undefined,
      };
      if (alertInfo) {
        payload.alertContext = {
          title: alertInfo.title || alertInfo.name,
          severity: alertInfo.severity,
          hosts: alertInfo.hosts || alertInfo.affectedHosts,
        };
      }
      const res = await api.post('/api/monitoring/graylog/ai/analyze', payload);
      const data = res.data.data || res.data;
      const queryText = typeof data === 'string' ? data : (data?.query || data?.suggestedQuery || data?.result || JSON.stringify(data));
      setAiAnalyzeResult(queryText);
    } catch (error: any) {
      const errMsg = error?.response?.data?.error || error?.message || 'AI 分析请求失败';
      setAiAnalyzeResult(`错误: ${errMsg}`);
    } finally {
      setIsAiAnalyzing(false);
    }
  };

  // 一键执行 AI 生成的查询
  const handleRunAiQuery = (query: string) => {
    setSearchQuery(query);
    setQueryHistory(prev => {
      const newHistory = [query, ...prev.filter((q: string) => q !== query)].slice(0, 10);
      return newHistory;
    });
    setShowAiAnalyze(false);
    setActiveTab('logs');
    setTimeout(() => refetchLogs(), 100);
  };

  // AI 总结 - 对当前日志查询结果生成总结
  const handleAiSummarize = async () => {
    if (!logMessages || logMessages.length === 0) return;
    setIsAiSummarizing(true);
    setAiSummaryResult(null);
    setShowAiSummary(true);
    try {
      const payload = {
        query: searchQuery || '*',
        timeRange,
        logs: logMessages.slice(0, 50),
        alertId: alertId || undefined,
      };
      const res = await api.post('/api/monitoring/graylog/ai/summarize', payload);
      const data = res.data.data || res.data;
      const summary = typeof data === 'string' ? data : (data?.summary || data?.result || JSON.stringify(data));
      setAiSummaryResult(summary);
    } catch (error: any) {
      const errMsg = error?.response?.data?.error || error?.message || 'AI 总结请求失败';
      setAiSummaryResult(`错误: ${errMsg}`);
    } finally {
      setIsAiSummarizing(false);
    }
  };

  useEffect(() => {
    if (graylogConfig?.url) {
      setGraylogUrl(graylogConfig.url);
    }
    if (graylogConfig?.token) {
      setApiToken(graylogConfig.token);
    }
    if (graylogConfig?.username) {
      setUsername(graylogConfig.username);
    }
    if (graylogConfig?.password) {
      setPassword(graylogConfig.password);
    }
    if (graylogConfig?.authtype) {
      setAuthType(graylogConfig.authtype === 'password' ? 'password' : 'token');
    }
  }, [graylogConfig]);

  const handleConnect = async () => {
    if (!graylogUrl) {
      setConfigError('请输入 Graylog 服务器地址');
      return;
    }
    
    // 修复URL格式
    let fixedUrl = graylogUrl.trim();
    if (!fixedUrl.startsWith('http://') && !fixedUrl.startsWith('https://')) {
      fixedUrl = 'http://' + fixedUrl;
    }
    // 替换反斜杠为正斜杠
    fixedUrl = fixedUrl.replace(/\\/g, '/');
    
    // 验证URL格式
    try {
      new URL(fixedUrl);
    } catch {
      setConfigError('Graylog 服务器地址格式不正确，请检查输入');
      return;
    }
    
    if (authType === 'password' && (!username || !password)) {
      setConfigError('请输入用户名和密码');
      return;
    }
    
    if (authType === 'token' && !apiToken) {
      setConfigError('请输入 API Token');
      return;
    }
    
    setIsLoading(true);
    setConfigError('');
    try {
      const configData: Record<string, string> = { 
        url: fixedUrl,
        authType,
      };
      
      if (authType === 'password') {
        configData.username = username;
        configData.password = password;
      } else {
        configData.token = apiToken;
      }
      
      await api.post('/api/monitoring/graylog/config', configData);
      await refetch();
      setShowIframe(true);
      setShowConfigModal(false);
      setEditMode(false);
    } catch (error) {
      console.error('Failed to connect to Graylog:', error);
      if (error instanceof Error) {
        setConfigError(error.message);
      } else if (typeof error === 'object' && error !== null && 'response' in error) {
        const responseError = error as { response?: { status?: number; data?: { error?: string } } };
        const status = responseError.response?.status;
        if (status === 403) {
          setConfigError('Graylog API Token 无效或已过期，请检查 Token');
        } else if (status === 401) {
          setConfigError('登录状态已过期，请重新登录');
        } else if (status === 400) {
          setConfigError(responseError.response?.data?.error || '参数错误');
        } else if (status === 500) {
          setConfigError('服务器内部错误，请稍后重试');
        } else {
          setConfigError(responseError.response?.data?.error || '连接失败，请检查配置');
        }
      } else {
        setConfigError('连接失败，请检查配置');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const hasConfig = !!graylogConfig?.url;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Graylog 日志集成</h1>
          <p className="text-gray-500 mt-1">连接并查看 Graylog 日志和仪表板</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={clsx(
            'flex items-center gap-2 px-4 py-2 rounded-full',
            graylogStatus?.connected 
              ? 'bg-green-100 text-green-700' 
              : 'bg-yellow-100 text-yellow-700'
          )}>
            <Activity className={clsx(
              'w-4 h-4',
              graylogStatus?.connected ? 'animate-pulse' : ''
            )} />
            <span className="text-sm font-medium">
              {graylogStatus?.connected ? '已连接' : '未连接'}
            </span>
          </div>
          {hasConfig && (
            <button
              onClick={() => {
                setEditMode(true);
                setShowConfigModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
            >
              <Edit3 className="w-4 h-4" />
              修改配置
            </button>
          )}
        </div>
      </div>

      {!hasConfig && (
        <div className="mb-6">
          <button
            onClick={() => setShowConfigModal(true)}
            className="w-full p-6 bg-blue-50 border-2 border-dashed border-blue-300 rounded-xl text-center hover:bg-blue-100 transition-colors"
          >
            <Settings className="w-10 h-10 mx-auto mb-2 text-blue-600" />
            <span className="text-lg font-medium text-blue-700">配置 Graylog 连接</span>
          </button>
        </div>
      )}

      {graylogStatus && graylogStatus.connected && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">数据流数量</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{graylogStatus.streams || 0}</p>
              </div>
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                <Activity className="w-6 h-6 text-blue-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">仪表板数量</p>
                <p className="text-2xl font-bold text-purple-600 mt-1">{graylogStatus.dashboards || 0}</p>
              </div>
              <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center">
                <Grid3X3 className="w-6 h-6 text-purple-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">版本信息</p>
                <p className="text-lg font-medium text-gray-700 mt-1">{systemInfo?.version || 'N/A'}</p>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <CheckCircle className="w-6 h-6 text-green-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">最后同步</p>
                <p className="text-lg font-medium text-gray-700 mt-1">{graylogStatus.lastSync || 'N/A'}</p>
              </div>
              <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center">
                <Clock className="w-6 h-6 text-gray-600" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 告警关联信息展示区 */}
      {alertId && (
        <div className="mb-6 bg-gradient-to-r from-orange-50 to-yellow-50 rounded-xl border-2 border-orange-200 p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 rounded-lg bg-orange-100 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-orange-600" />
                </div>
                <h3 className="text-base font-semibold text-gray-900">告警关联信息</h3>
                <span className="px-2 py-0.5 text-xs rounded-full bg-orange-100 text-orange-700 font-medium">
                  Alert ID: {alertId}
                </span>
              </div>
              {alertInfo ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">告警标题</p>
                    <p className="text-sm font-medium text-gray-900">
                      {alertInfo.title || alertInfo.name || alertInfo.alertName || '未知告警'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">严重程度</p>
                    <span className={clsx(
                      'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                      (alertInfo.severity === 'critical' || alertInfo.severity === 'CRITICAL' || alertInfo.severity === 'high' || alertInfo.severity === 'error')
                        ? 'bg-red-100 text-red-700'
                        : (alertInfo.severity === 'warning' || alertInfo.severity === 'WARNING' || alertInfo.severity === 'medium' || alertInfo.severity === 'warn')
                          ? 'bg-yellow-100 text-yellow-700'
                          : 'bg-blue-100 text-blue-700'
                    )}>
                      {alertInfo.severity || '未知'}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">关联主机</p>
                    <div className="flex flex-wrap items-center gap-1">
                      {Array.isArray(alertInfo.hosts) && alertInfo.hosts.length > 0 ? (
                        alertInfo.hosts.map((host: string, idx: number) => (
                          <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-gray-200 text-xs">
                            <Server className="w-3 h-3 text-gray-500" />
                            {host}
                          </span>
                        ))
                      ) : Array.isArray(alertInfo.affectedHosts) && alertInfo.affectedHosts.length > 0 ? (
                        alertInfo.affectedHosts.map((host: string, idx: number) => (
                          <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-gray-200 text-xs">
                            <Server className="w-3 h-3 text-gray-500" />
                            {host}
                          </span>
                        ))
                      ) : (
                        <span className="text-sm text-gray-700">{alertInfo.host || '未指定'}</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">触发时间</p>
                    <p className="text-sm text-gray-700">
                      {alertInfo.triggeredAt || alertInfo.createdAt || alertInfo.startTime
                        ? new Date(alertInfo.triggeredAt || alertInfo.createdAt || alertInfo.startTime).toLocaleString('zh-CN')
                        : '未知'}
                    </p>
                  </div>
                  {alertInfo.description && (
                    <div className="md:col-span-2 lg:col-span-4">
                      <p className="text-xs text-gray-500 mb-1">告警描述</p>
                      <p className="text-sm text-gray-700">{alertInfo.description}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">告警标题</p>
                    <p className="text-sm font-medium text-gray-700">正在加载告警信息...</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">严重程度</p>
                    <p className="text-sm text-gray-700">-</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">关联主机</p>
                    <p className="text-sm text-gray-700">-</p>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 ml-4">
              <button
                onClick={handleViewAlertDetail}
                className="flex items-center gap-1 px-3 py-1.5 text-sm bg-white border border-orange-300 text-orange-700 rounded-lg hover:bg-orange-50 transition-colors"
                title="查看告警详情"
              >
                <ExternalLink className="w-4 h-4" />
                详情
              </button>
              <button
                onClick={() => {
                  setAlertId(null);
                  setSearchQuery('');
                }}
                className="p-1.5 hover:bg-orange-100 rounded-lg transition-colors"
                title="清除告警关联"
              >
                <X className="w-4 h-4 text-orange-600" />
              </button>
            </div>
          </div>
        </div>
      )}

      {hasConfig && graylogStatus?.connected === true ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-50">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab('streams')}
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  activeTab === 'streams'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <Activity className="w-4 h-4 inline-block mr-1" />
                数据流
              </button>
              <button
                onClick={() => setActiveTab('logs')}
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  activeTab === 'logs'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <FileText className="w-4 h-4 inline-block mr-1" />
                日志
              </button>
              <button
                onClick={() => setActiveTab('dashboards')}
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  activeTab === 'dashboards'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <Grid3X3 className="w-4 h-4 inline-block mr-1" />
                仪表板
              </button>
            </div>
            <button
              onClick={() => window.open(graylogUrl, '_blank')}
              className="flex items-center gap-1 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            >
              在新窗口打开 Graylog
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
          
          <div className="p-4">
            {activeTab === 'streams' && (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">数据流名称</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">描述</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">匹配类型</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {streams?.map((stream: any) => (
                      <tr key={stream.id} className="hover:bg-gray-50 transition-colors cursor-pointer" onClick={() => {
                        setSelectedStream({ id: stream.id, title: stream.title });
                        setActiveTab('logs');
                      }}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={clsx(
                              'w-2 h-2 rounded-full',
                              !stream.disabled ? 'bg-green-500' : 'bg-gray-400'
                            )}></div>
                            <div className="font-medium text-blue-600 hover:text-blue-800 flex items-center gap-1">
                              {stream.title}
                              <ExternalLink className="w-3 h-3" />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-500">
                          {stream.description || '无描述'}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-500">
                          {stream.matching_type === 'AND' ? 'AND (全部匹配)' : 'OR (任一匹配)'}
                        </td>
                        <td className="px-4 py-3">
                          <span className={clsx(
                            'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                            !stream.disabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'
                          )}>
                            {!stream.disabled ? '运行中' : '已停止'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!streams?.length && (
                  <div className="text-center py-8 text-gray-500">
                    <Activity className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                    <p>暂无数据流</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'logs' && (
              <div>
                {/* 告警关联提示 */}
                {alertId && (
                  <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-yellow-600" />
                    <span className="text-sm text-yellow-800">当前正在查看与告警相关的日志</span>
                    <button
                      onClick={() => {
                        setAlertId(null);
                        setSearchQuery('');
                      }}
                      className="ml-auto text-yellow-600 hover:text-yellow-700"
                      title="清除告警关联"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
                
                {/* 查询构建器切换 */}
                <div className="flex items-center gap-2 mb-4">
                  <button
                    onClick={() => setShowQueryBuilder(!showQueryBuilder)}
                    className={clsx(
                      'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors',
                      showQueryBuilder ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    )}
                  >
                    <Search className="w-4 h-4" />
                    {showQueryBuilder ? '隐藏查询构建器' : '显示查询构建器'}
                  </button>
                  <button
                    onClick={() => setShowSyntaxHelp(!showSyntaxHelp)}
                    className={clsx(
                      'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors',
                      showSyntaxHelp ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    )}
                  >
                    <BookOpen className="w-4 h-4" />
                    查询语法帮助
                  </button>
                </div>
                
                {/* 查询构建器 */}
                {showQueryBuilder && (
                  <div className="mb-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
                    <h4 className="text-sm font-medium text-gray-700 mb-3">查询构建器</h4>
                    
                    {/* 查询模板 */}
                    <div className="mb-4">
                      <label className="block text-xs font-medium text-gray-500 mb-2">快速模板</label>
                      <div className="flex flex-wrap gap-2">
                        {queryTemplates.map((template, index) => (
                          <button
                            key={index}
                            onClick={() => useQueryTemplate(template.query)}
                            className="px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-blue-50 hover:border-blue-300 transition-colors"
                          >
                            {template.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    
                    {/* 保存的查询 */}
                    <div className="mb-4">
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-xs font-medium text-gray-500">保存的查询</label>
                        {searchQuery && (
                          <button
                            onClick={() => {
                              const name = prompt('请输入查询名称:', '我的查询');
                              if (name) {
                                saveQuery(name, searchQuery);
                              }
                            }}
                            className="flex items-center gap-1 px-2 py-1 text-xs text-blue-600 hover:text-blue-700"
                          >
                            <Save className="w-3 h-3" />
                            保存当前
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {savedQueries.length > 0 ? (
                          savedQueries.map((saved, index) => (
                            <div key={index} className="flex items-center gap-1 px-3 py-1.5 bg-white border border-gray-300 rounded-lg">
                              <button
                                onClick={() => useQueryTemplate(saved.query)}
                                className="text-xs text-gray-700 hover:text-blue-600"
                              >
                                {saved.name}
                              </button>
                              <button
                                onClick={() => deleteSavedQuery(saved.name)}
                                className="text-xs text-gray-400 hover:text-red-500"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))
                        ) : (
                          <span className="text-xs text-gray-400">暂无保存的查询</span>
                        )}
                      </div>
                    </div>
                    
                    {/* 查询历史 */}
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-2">查询历史</label>
                      <div className="flex flex-wrap gap-2">
                        {queryHistory.length > 0 ? (
                          queryHistory.map((query, index) => (
                            <button
                              key={index}
                              onClick={() => useQueryTemplate(query)}
                              className="px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs text-gray-600 hover:bg-gray-50 transition-colors truncate max-w-[200px]"
                              title={query}
                            >
                              {query.length > 20 ? query.substring(0, 20) + '...' : query}
                            </button>
                          ))
                        ) : (
                          <span className="text-xs text-gray-400">暂无查询历史</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                
                {/* 语法帮助 */}
                {showSyntaxHelp && (
                  <div className="mb-4 p-4 bg-green-50 rounded-lg border border-green-200">
                    <h4 className="text-sm font-medium text-green-800 mb-3">Lucene 查询语法帮助</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-green-700">
                      <div>
                        <h5 className="font-medium mb-2">基础语法:</h5>
                        <ul className="space-y-1">
                          <li><code className="bg-green-100 px-1 rounded">field:value</code> - 字段精确匹配</li>
                          <li><code className="bg-green-100 px-1 rounded">field:value*</code> - 前缀匹配</li>
                          <li><code className="bg-green-100 px-1 rounded">field:*value*</code> - 包含匹配</li>
                          <li><code className="bg-green-100 px-1 rounded">field:(value1 OR value2)</code> - 或匹配</li>
                        </ul>
                      </div>
                      <div>
                        <h5 className="font-medium mb-2">逻辑运算符:</h5>
                        <ul className="space-y-1">
                          <li><code className="bg-green-100 px-1 rounded">AND</code> - 所有条件都满足</li>
                          <li><code className="bg-green-100 px-1 rounded">OR</code> - 任一条件满足</li>
                          <li><code className="bg-green-100 px-1 rounded">NOT</code> - 排除条件</li>
                          <li><code className="bg-green-100 px-1 rounded">(...) </code> - 分组</li>
                        </ul>
                      </div>
                      <div>
                        <h5 className="font-medium mb-2">常用字段:</h5>
                        <ul className="space-y-1">
                          <li><code className="bg-green-100 px-1 rounded">source</code> - 日志来源</li>
                          <li><code className="bg-green-100 px-1 rounded">level</code> - 日志级别(0-7)</li>
                          <li><code className="bg-green-100 px-1 rounded">message</code> - 消息内容</li>
                          <li><code className="bg-green-100 px-1 rounded">host</code> - 主机名</li>
                        </ul>
                      </div>
                      <div>
                        <h5 className="font-medium mb-2">示例:</h5>
                        <ul className="space-y-1">
                          <li><code className="bg-green-100 px-1 rounded">source:web* AND level:3</code></li>
                          <li><code className="bg-green-100 px-1 rounded">message:*(error|Exception)*</code></li>
                          <li><code className="bg-green-100 px-1 rounded">NOT level:6 AND NOT level:7</code></li>
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
                
                <div className="mb-4 p-4 bg-gray-50 rounded-lg">
                  {selectedStream && (
                    <div className="flex items-center gap-2 mb-3 px-3 py-2 bg-blue-50 rounded-lg">
                      <Filter className="w-4 h-4 text-blue-600" />
                      <span className="text-sm text-blue-800">已选择数据流:</span>
                      <span className="font-medium text-blue-900">{selectedStream.title}</span>
                      <button
                        onClick={() => setSelectedStream(null)}
                        className="ml-auto p-1 hover:bg-blue-100 rounded-full transition-colors"
                        title="清除筛选"
                      >
                        <X className="w-4 h-4 text-blue-600" />
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    {/* 数据流选择器 */}
                    <div className="w-56">
                      <label className="block text-sm font-medium text-gray-700 mb-1">数据流</label>
                      <select
                        value={selectedStream?.id || ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            const stream = streams?.find((s: { id: string }) => s.id === e.target.value);
                            if (stream) {
                              setSelectedStream({ id: stream.id, title: stream.title });
                            }
                          } else {
                            setSelectedStream(null);
                          }
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      >
                        <option value="">全部数据流</option>
                        {streams?.map((stream: { id: string; title: string }) => (
                          <option key={stream.id} value={stream.id}>
                            {stream.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-sm font-medium text-gray-700 mb-1">搜索关键词 (Lucene语法)</label>
                      <div className="relative">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            // 添加到查询历史
                            if (e.target.value) {
                              setQueryHistory(prev => {
                                const newHistory = [e.target.value, ...prev.filter(q => q !== e.target.value)].slice(0, 10);
                                return newHistory;
                              });
                            }
                          }}
                          placeholder="输入Lucene查询，如: source:web-* AND level:3"
                          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                        />
                      </div>
                    </div>
                    <div className="w-48">
                      <label className="block text-sm font-medium text-gray-700 mb-1">来源筛选</label>
                      <select
                        value={sourceFilter}
                        onChange={(e) => setSourceFilter(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      >
                        <option value="">全部来源</option>
                        {availableSources.map((source) => (
                          <option key={source} value={source}>{source}</option>
                        ))}
                      </select>
                    </div>
                    <div className="w-36">
                      <label className="block text-sm font-medium text-gray-700 mb-1">级别筛选</label>
                      <select
                        value={levelFilter}
                        onChange={(e) => setLevelFilter(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      >
                        <option value="">全部级别</option>
                        <option value="0">EMERGENCY</option>
                        <option value="1">ALERT</option>
                        <option value="2">CRITICAL</option>
                        <option value="3">ERROR</option>
                        <option value="4">WARNING</option>
                        <option value="5">NOTICE</option>
                        <option value="6">INFO</option>
                        <option value="7">DEBUG</option>
                      </select>
                    </div>
                    <div className="w-40">
                      <label className="block text-sm font-medium text-gray-700 mb-1">时间范围</label>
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
                    <div className="w-36">
                      <label className="block text-sm font-medium text-gray-700 mb-1">开始时间</label>
                      <input
                        type="datetime-local"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      />
                    </div>
                    <div className="w-36">
                      <label className="block text-sm font-medium text-gray-700 mb-1">结束时间</label>
                      <input
                        type="datetime-local"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      />
                    </div>
                    <div className="w-28">
                      <label className="block text-sm font-medium text-gray-700 mb-1">条数限制</label>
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
                    <div className="flex items-end gap-2">
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setSourceFilter('');
                          setLevelFilter('');
                          setStartTime('');
                          setEndTime('');
                          setTimeRange('5m');
                        }}
                        className="flex items-center gap-2 px-3 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors text-sm"
                      >
                        <Filter className="w-4 h-4" />
                        重置
                      </button>
                      <button
                        onClick={() => refetchLogs()}
                        disabled={isFetchingLogs}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className={clsx('w-4 h-4', isFetchingLogs ? 'animate-spin' : '')} />
                        搜索
                      </button>
                    </div>
                  </div>
                </div>

                {/* AI 分析功能区 */}
                <div className="mb-4">
                  <button
                    onClick={() => setShowAiAnalyze(!showAiAnalyze)}
                    className={clsx(
                      'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors',
                      showAiAnalyze ? 'bg-purple-600 text-white' : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
                    )}
                  >
                    <Brain className="w-4 h-4" />
                    {showAiAnalyze ? '隐藏 AI 分析' : 'AI 智能分析'}
                  </button>

                  {showAiAnalyze && (
                    <div className="mt-3 p-4 bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg border border-purple-200">
                      <div className="flex items-center gap-2 mb-3">
                        <Sparkles className="w-4 h-4 text-purple-600" />
                        <h4 className="text-sm font-semibold text-gray-800">AI 智能查询建议</h4>
                        {alertInfo && (
                          <span className="px-2 py-0.5 text-xs rounded-full bg-purple-100 text-purple-700">
                            已关联告警上下文
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={aiAnalyzeInput}
                          onChange={(e) => setAiAnalyzeInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleAiAnalyze();
                          }}
                          placeholder="描述你想查询的告警场景，例如：'查找过去1小时数据库连接错误'"
                          className="flex-1 px-3 py-2 border border-purple-200 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 text-sm bg-white"
                        />
                        <button
                          onClick={handleAiAnalyze}
                          disabled={isAiAnalyzing || !aiAnalyzeInput.trim()}
                          className="flex items-center gap-1 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                        >
                          {isAiAnalyzing ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              分析中
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4" />
                              AI 分析
                            </>
                          )}
                        </button>
                      </div>

                      {aiAnalyzeResult && (
                        <div className="mt-3 p-3 bg-white rounded-lg border border-purple-200">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-medium text-purple-700 flex items-center gap-1">
                              <Brain className="w-3 h-3" />
                              AI 生成的查询建议
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleCopyQuery(aiAnalyzeResult)}
                                className="flex items-center gap-1 px-2 py-1 text-xs text-gray-600 hover:text-purple-600 hover:bg-purple-50 rounded transition-colors"
                                title="复制查询"
                              >
                                <Copy className="w-3 h-3" />
                                复制
                              </button>
                              <button
                                onClick={() => handleRunAiQuery(aiAnalyzeResult)}
                                className="flex items-center gap-1 px-2 py-1 text-xs bg-purple-600 text-white hover:bg-purple-700 rounded transition-colors"
                                title="使用此查询执行搜索"
                              >
                                <Play className="w-3 h-3" />
                                一键执行
                              </button>
                            </div>
                          </div>
                          <pre className="text-sm text-gray-800 font-mono whitespace-pre-wrap break-all bg-purple-50 p-2 rounded">
                            {aiAnalyzeResult}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* AI 总结按钮和结果展示 */}
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-sm text-gray-500">
                    共找到 {logMessages?.length || 0} 条日志
                  </div>
                  <button
                    onClick={handleAiSummarize}
                    disabled={isAiSummarizing || !logMessages || logMessages.length === 0}
                    className="flex items-center gap-2 px-3 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                    title="对当前日志查询结果生成 AI 总结"
                  >
                    {isAiSummarizing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        AI 总结中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        AI 总结
                      </>
                    )}
                  </button>
                </div>

                {showAiSummary && (
                  <div className="mb-4 p-4 bg-gradient-to-r from-indigo-50 to-blue-50 rounded-lg border border-indigo-200">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-indigo-100 flex items-center justify-center">
                          <Sparkles className="w-4 h-4 text-indigo-600" />
                        </div>
                        <h4 className="text-sm font-semibold text-gray-800">AI 智能总结报告</h4>
                        {isAiSummarizing && (
                          <span className="text-xs text-indigo-600">生成中...</span>
                        )}
                      </div>
                      <button
                        onClick={() => setShowAiSummary(false)}
                        className="p-1 hover:bg-indigo-100 rounded-lg transition-colors"
                      >
                        <X className="w-4 h-4 text-indigo-600" />
                      </button>
                    </div>
                    {isAiSummarizing ? (
                      <div className="flex items-center justify-center py-6 text-indigo-500">
                        <Loader2 className="w-5 h-5 animate-spin mr-2" />
                        <span className="text-sm">正在分析 {logMessages?.length || 0} 条日志...</span>
                      </div>
                    ) : (
                      <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed bg-white p-3 rounded border border-indigo-100 max-h-[400px] overflow-y-auto">
                        {aiSummaryResult}
                      </div>
                    )}
                  </div>
                )}
                
                <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50 sticky top-0">
                      <tr>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">时间</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">来源</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">级别</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">消息内容</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {logMessages?.map((msg: any, index: number) => {
                        const level = msg.level || msg.severity || 'INFO';
                        const levelColor = level >= 4 ? (level >= 5 ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700') : 'bg-green-100 text-green-700';
                        const messageContent = typeof msg.message === 'string' ? msg.message : typeof msg.msg === 'string' ? msg.msg : JSON.stringify(msg.msg || msg, null, 2);
                        const isExpanded = expandedLogIndex === index;
                        
                        return (
                          <>
                            <tr key={index} className="hover:bg-gray-50 transition-colors cursor-pointer" onClick={() => setExpandedLogIndex(isExpanded ? -1 : index)}>
                              <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">
                                {msg.timestamp || msg.gl2_receive_timestamp ? new Date(msg.timestamp || msg.gl2_receive_timestamp).toLocaleString('zh-CN') : 'N/A'}
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                                {msg.source || msg.host || msg.gl2_source || 'N/A'}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className={clsx('inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium', levelColor)}>
                                  {level >= 4 ? (level >= 5 ? '错误' : '警告') : '信息'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-700">
                                <div className="flex items-center gap-2">
                                  <span className={`max-w-xl ${messageContent.length > 100 ? 'truncate' : ''}`} title={messageContent}>
                                    {messageContent.length > 100 ? messageContent.substring(0, 100) + '...' : messageContent}
                                  </span>
                                  {messageContent.length > 100 && (
                                    <ChevronDown className={`w-4 h-4 text-blue-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                  )}
                                </div>
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr key={`detail-${index}`}>
                                <td colSpan={4} className="px-4 py-4 bg-gray-50">
                                  <div className="bg-white rounded-lg border border-gray-200 p-4">
                                    <div className="flex items-center justify-between mb-3">
                                      <span className="text-sm font-medium text-gray-700">日志详情</span>
                                      <button 
                                        onClick={(e) => { e.stopPropagation(); setExpandedLogIndex(-1); }}
                                        className="text-gray-400 hover:text-gray-600"
                                      >
                                        <X className="w-5 h-5" />
                                      </button>
                                    </div>
                                    <pre className="whitespace-pre-wrap text-sm text-gray-600 max-h-[300px] overflow-y-auto p-3 bg-gray-50 rounded-lg">
                                      {messageContent}
                                    </pre>
                                    <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                                      <div className="flex items-center gap-2">
                                        <span className="text-gray-500">时间戳:</span>
                                        <span className="text-gray-700 font-mono">{msg.timestamp || msg.gl2_receive_timestamp || 'N/A'}</span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-gray-500">来源:</span>
                                        <span className="text-gray-700 font-mono">{msg.source || msg.host || msg.gl2_source || 'N/A'}</span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-gray-500">级别:</span>
                                        <span className={clsx('px-2 py-0.5 rounded text-xs font-medium', levelColor)}>
                                          {level >= 4 ? (level >= 5 ? '错误' : '警告') : '信息'}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-gray-500">消息ID:</span>
                                        <span className="text-gray-700 font-mono text-xs">{msg.gl2_message_id || msg._id || 'N/A'}</span>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </>
                        );
                      })}
                    </tbody>
                  </table>
                  {!logMessages?.length && !isFetchingLogs && (
                    <div className="text-center py-8 text-gray-500">
                      <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                      <p>暂无日志数据</p>
                      <p className="text-sm text-gray-400 mt-1">尝试调整搜索条件</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'dashboards' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {dashboards?.map((dashboard: any) => (
                  <div key={dashboard.id} className="bg-gray-50 rounded-lg p-4 hover:shadow-md transition-shadow">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Grid3X3 className="w-5 h-5 text-purple-600" />
                        <span className="font-medium text-gray-900">{dashboard.title}</span>
                      </div>
                    </div>
                    <p className="text-sm text-gray-500 mb-3 line-clamp-2">
                      {dashboard.description || '无描述'}
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-gray-400">
                        创建于 {new Date(dashboard.created_at).toLocaleDateString('zh-CN')}
                      </span>
                      <button
                        onClick={() => window.open(`${graylogUrl}/dashboard/${dashboard.id}`, '_blank')}
                        className="text-blue-600 hover:text-blue-800 text-sm font-medium hover:underline"
                      >
                        查看详情
                      </button>
                    </div>
                  </div>
                ))}
                {!dashboards?.length && (
                  <div className="col-span-full text-center py-8 text-gray-500">
                    <Grid3X3 className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                    <p>暂无仪表板</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : hasConfig && graylogStatus?.connected === false ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
            <Activity className="w-10 h-10 text-gray-400" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">Graylog 连接已断开</h3>
          <p className="text-gray-500 mb-4">
            请重新配置连接信息
          </p>
          <button
            onClick={() => {
              setEditMode(true);
              setShowConfigModal(true);
            }}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            重新连接
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
            <Settings className="w-10 h-10 text-gray-400" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">请配置 Graylog 服务器地址</h3>
          <p className="text-gray-500">
            点击上方"配置 Graylog 连接"按钮进行配置
          </p>
        </div>
      )}

      {showConfigModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-gray-600" />
                <h2 className="text-lg font-semibold text-gray-900">
                  {editMode ? '修改 Graylog 配置' : '配置 Graylog 连接'}
                </h2>
              </div>
              <button
                onClick={() => {
                  setShowConfigModal(false);
                  setEditMode(false);
                  setConfigError('');
                }}
                className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Graylog 服务器地址
                </label>
                <input
                  type="url"
                  value={graylogUrl}
                  onChange={(e) => setGraylogUrl(e.target.value)}
                  placeholder="http://192.168.1.100:9000"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Graylog Web 界面地址，例如 http://192.168.107.228:9000
                </p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  认证方式
                </label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setAuthType('password')}
                    className={clsx(
                      'flex-1 px-4 py-2 rounded-lg border-2 transition-all text-sm font-medium',
                      authType === 'password'
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    )}
                  >
                    <Key className="w-4 h-4 inline-block mr-1" />
                    用户名密码
                  </button>
                  <button
                    onClick={() => setAuthType('token')}
                    className={clsx(
                      'flex-1 px-4 py-2 rounded-lg border-2 transition-all text-sm font-medium',
                      authType === 'token'
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    )}
                  >
                    <Key className="w-4 h-4 inline-block mr-1" />
                    API Token
                  </button>
                </div>
              </div>
              
              {authType === 'password' && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      用户名
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      密码
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="输入 Graylog 密码"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                    />
                  </div>
                </>
              )}
              
              {authType === 'token' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    API Token
                  </label>
                  <input
                    type={editMode ? 'password' : 'text'}
                    value={apiToken}
                    onChange={(e) => setApiToken(e.target.value)}
                    placeholder="输入 Graylog API Token"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    在 Graylog 用户设置中创建 API Token
                  </p>
                </div>
              )}
              
              {configError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <div className="flex items-center gap-2 text-red-700">
                    <AlertTriangle className="w-4 h-4" />
                    <span className="text-sm">{configError}</span>
                  </div>
                </div>
              )}
              
              <div className="flex items-center gap-3 pt-4">
                <button
                  onClick={() => {
                    setShowConfigModal(false);
                    setEditMode(false);
                    setConfigError('');
                  }}
                  className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  取消
                </button>
                <button
                  onClick={handleConnect}
                  disabled={isLoading || !graylogUrl || !apiToken}
                  className={clsx(
                    'flex-1 px-4 py-2 rounded-lg font-medium transition-all flex items-center justify-center gap-2',
                    isLoading || !graylogUrl || !apiToken
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  )}
                >
                  {isLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      连接中...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      {editMode ? '保存修改' : '连接 Graylog'}
                    </>
                  )}
                </button>
              </div>
            </div>
            
            <div className="px-6 pb-6">
              <div className="p-3 bg-blue-50 rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <Key className="w-4 h-4 text-blue-600" />
                  <span className="text-sm font-medium text-blue-700">如何获取 API Token</span>
                </div>
                <ol className="text-xs text-blue-600 space-y-1 list-decimal list-inside">
                  <li>登录 Graylog Web 界面</li>
                  <li>进入 System → Users</li>
                  <li>选择用户并点击"Edit"</li>
                  <li>在"Tokens"部分生成新 Token</li>
                  <li>复制生成的 Token</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
