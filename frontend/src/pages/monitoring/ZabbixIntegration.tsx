import { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  Settings,
  RefreshCw,
  BarChart3,
  Server,
  Clock,
  Key,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  X,
  Save,
  Edit3,
} from 'lucide-react';

interface ZabbixHost {
  hostid: string;
  host: string;
  name: string;
  status: number;
  available: number;
  interfaces?: Array<{
    interfaceid: string;
    ip: string;
    dns: string;
    port: string;
    type: number;
  }>;
}

interface ZabbixItem {
  itemid: string;
  hostid: string;
  name: string;
  key_: string;
  value_type: number;
  lastvalue: string;
  lastclock: string;
}

interface ZabbixTrigger {
  triggerid: string;
  description: string;
  status: number;
  value: number;
  priority: number;
  lastchange: string;
  hosts?: Array<{
    hostid: string;
    host: string;
    name: string;
  }>;
}

export default function ZabbixIntegration() {
  const [zabbixUrl, setZabbixUrl] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [selectedHost, setSelectedHost] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'hosts' | 'alerts' | 'triggers' | 'items'>('hosts');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [configError, setConfigError] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<ZabbixTrigger | null>(null);
  const [alertHostFilter, setAlertHostFilter] = useState<string | null>(null);
  const [alertPriorityFilter, setAlertPriorityFilter] = useState<string>('all');
  const [alertSearchTerm, setAlertSearchTerm] = useState<string>('');
  const itemsPerPage = 10;
  const queryClient = useQueryClient();

  const { data: zabbixConfig } = useQuery({
    queryKey: ['zabbix-config'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/zabbix/config');
      return res.data.data;
    },
    enabled: true,
    staleTime: 5 * 60 * 1000,
  });

  const { data: zabbixStatus } = useQuery({
    queryKey: ['zabbix-status'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/zabbix/status');
      return res.data.data;
    },
    enabled: !!zabbixConfig?.url,
    refetchInterval: 30000,
  });

  const { data: hosts } = useQuery({
    queryKey: ['zabbix-hosts'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/zabbix/hosts');
      return res.data.data as ZabbixHost[];
    },
    enabled: zabbixStatus?.connected === true,
  });

  const { data: triggers } = useQuery({
    queryKey: ['zabbix-triggers'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/zabbix/triggers');
      return res.data.data as ZabbixTrigger[];
    },
    enabled: zabbixStatus?.connected === true,
  });

  const topAlerts = useMemo(() => {
    if (!triggers) return [];
    return triggers
      .filter(trigger => Number(trigger.value) === 1)
      .sort((a, b) => {
        const priorityCompare = Number(b.priority) - Number(a.priority);
        if (priorityCompare !== 0) return priorityCompare;
        return Number(b.lastchange) - Number(a.lastchange);
      });
  }, [triggers]);

  const getHostIp = (host: ZabbixHost): string => {
    if (!host.interfaces || host.interfaces.length === 0) {
      return host.host;
    }
    const interfaceWithIp = host.interfaces.find(iface => iface.ip && iface.ip !== '127.0.0.1');
    return interfaceWithIp?.ip || host.host;
  };

  const filteredAlerts = useMemo(() => {
    return topAlerts.filter(alert => {
      if (alertHostFilter) {
        const hasMatchingHost = alert.hosts?.some(host => host.hostid === alertHostFilter);
        if (!hasMatchingHost) return false;
      }
      if (alertPriorityFilter !== 'all') {
        if (Number(alert.priority) !== Number(alertPriorityFilter)) return false;
      }
      if (alertSearchTerm) {
        const searchLower = alertSearchTerm.toLowerCase();
        const matchesDescription = alert.description.toLowerCase().includes(searchLower);
        
        let matchesHost = false;
        if (alert.hosts && alert.hosts.length > 0) {
          matchesHost = alert.hosts.some(host => {
            if (host.name.toLowerCase().includes(searchLower) ||
                host.host.toLowerCase().includes(searchLower)) {
              return true;
            }
            
            const hostInfo = hosts?.find(h => h.hostid === host.hostid);
            if (hostInfo) {
              const hostIp = getHostIp(hostInfo);
              return hostIp.toLowerCase().includes(searchLower);
            }
            return false;
          });
        }
        
        if (!matchesDescription && !matchesHost) return false;
      }
      return true;
    });
  }, [topAlerts, alertHostFilter, alertPriorityFilter, alertSearchTerm, hosts]);

  const getAlertCountForHost = useMemo(() => {
    if (!triggers) return () => 0;
    
    const alertHostMap: Record<string, number> = {};
    triggers
      .filter(trigger => Number(trigger.value) === 1)
      .forEach(trigger => {
        trigger.hosts?.forEach(host => {
          if (host.hostid) {
            alertHostMap[host.hostid] = (alertHostMap[host.hostid] || 0) + 1;
          }
        });
      });
    
    return (hostid: string) => alertHostMap[hostid] || 0;
  }, [triggers]);

  const getAlertsForHost = (hostid: string) => {
    if (!triggers) return [];
    return triggers.filter(trigger => {
      if (Number(trigger.value) !== 1) return false;
      return trigger.hosts?.some(host => host.hostid === hostid);
    });
  };

  const { data: items } = useQuery({
    queryKey: ['zabbix-items', selectedHost],
    queryFn: async () => {
      const res = await api.get(`/api/monitoring/zabbix/hosts/${selectedHost}/items`);
      return res.data.data as ZabbixItem[];
    },
    enabled: zabbixStatus?.connected === true && !!selectedHost,
  });

  const [errorMessage, setErrorMessage] = useState('');

  const connectMutation = useMutation({
    mutationFn: async () => {
      setErrorMessage('');
      setConfigError('');
      const response = await api.post('/api/monitoring/zabbix/config', {
        url: zabbixUrl,
        token: apiToken,
      });
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['zabbix-config'] });
      queryClient.invalidateQueries({ queryKey: ['zabbix-status'] });
      setShowConfigModal(false);
      setEditMode(false);
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['zabbix-hosts'] });
        queryClient.invalidateQueries({ queryKey: ['zabbix-triggers'] });
      }, 1000);
    },
    onError: (error: unknown) => {
      console.error('ZABBIX connect error:', error);
      if (error instanceof Error) {
        setConfigError(error.message);
      } else if (typeof error === 'object' && error !== null && 'response' in error) {
        const responseError = error as { response?: { status?: number; data?: { error?: string } } };
        const status = responseError.response?.status;
        if (status === 403) {
          setConfigError('ZABBIX API Token 无效或已过期，请检查 Token');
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
    },
  });

  useEffect(() => {
    if (zabbixConfig?.url) {
      setZabbixUrl(zabbixConfig.url);
    }
    if (zabbixConfig?.token) {
      setApiToken(zabbixConfig.token);
    }
  }, [zabbixConfig]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  const priorityLabels = ['', '信息', '警告', '严重', '危急', '灾难'];
  const priorityColors = ['', 'bg-blue-100 text-blue-700', 'bg-yellow-100 text-yellow-700', 'bg-orange-100 text-orange-700', 'bg-red-100 text-red-700', 'bg-purple-100 text-purple-700'];

  const formatTime = (timestamp: string) => {
    if (!timestamp) return 'N/A';
    return new Date(parseInt(timestamp) * 1000).toLocaleString('zh-CN');
  };

  const filteredHosts = useMemo(() => {
    if (!hosts) return [];
    return hosts.filter((host) => {
      const hostIp = getHostIp(host);
      const matchesSearch = searchTerm === '' || 
        host.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        host.host.toLowerCase().includes(searchTerm.toLowerCase()) ||
        hostIp.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = statusFilter === 'all' ||
        (statusFilter === 'enabled' && host.status === 0) ||
        (statusFilter === 'disabled' && host.status === 1);
      
      return matchesSearch && matchesStatus;
    });
  }, [hosts, searchTerm, statusFilter]);

  const totalPages = Math.ceil(filteredHosts.length / itemsPerPage);
  const paginatedHosts = filteredHosts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const handlePreviousPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const hasConfig = !!zabbixConfig?.url;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">ZABBIX 监控集成</h1>
          <p className="text-gray-500 mt-1">通过 API Token 访问并获取 ZABBIX 监控数据</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={clsx(
            'flex items-center gap-2 px-4 py-2 rounded-full',
            zabbixStatus?.connected 
              ? 'bg-green-100 text-green-700' 
              : 'bg-yellow-100 text-yellow-700'
          )}>
            <Activity className={clsx(
              'w-4 h-4',
              zabbixStatus?.connected ? 'animate-pulse' : ''
            )} />
            <span className="text-sm font-medium">
              {zabbixStatus?.connected ? '已连接' : '未连接'}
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
            <span className="text-lg font-medium text-blue-700">配置 ZABBIX 连接</span>
          </button>
        </div>
      )}

      {zabbixStatus && zabbixStatus.connected && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">主机总数</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{zabbixStatus.hostCount || 0}</p>
              </div>
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                <Server className="w-6 h-6 text-blue-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">活跃主机</p>
                <p className="text-2xl font-bold text-green-600 mt-1">{zabbixStatus.activeHostCount || 0}</p>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <CheckCircle className="w-6 h-6 text-green-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">告警数</p>
                <p className="text-2xl font-bold text-red-600 mt-1">{zabbixStatus.alertCount || 0}</p>
              </div>
              <div className="w-12 h-12 bg-red-100 rounded-lg flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-red-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">最后同步</p>
                <p className="text-lg font-medium text-gray-700 mt-1">{zabbixStatus.lastSync || 'N/A'}</p>
              </div>
              <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center">
                <Clock className="w-6 h-6 text-gray-600" />
              </div>
            </div>
          </div>
        </div>
      )}

      {zabbixStatus?.connected === true ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-50">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab('hosts')}
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  activeTab === 'hosts'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <Server className="w-4 h-4 inline-block mr-1" />
                主机列表
              </button>
              <button
                onClick={() => setActiveTab('alerts')}
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  activeTab === 'alerts'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <AlertTriangle className="w-4 h-4 inline-block mr-1" />
                告警详细
              </button>
              <button
                onClick={() => setActiveTab('triggers')}
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  activeTab === 'triggers'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <AlertTriangle className="w-4 h-4 inline-block mr-1" />
                触发器
              </button>
              <button
                onClick={() => setActiveTab('items')}
                className={clsx(
                  'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  activeTab === 'items'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <Activity className="w-4 h-4 inline-block mr-1" />
                监控项
              </button>
            </div>
            {activeTab === 'hosts' && (
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="搜索主机名..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-48 text-sm"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-gray-400" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="all">全部状态</option>
                    <option value="enabled">已启用</option>
                    <option value="disabled">已禁用</option>
                  </select>
                </div>
              </div>
            )}
          </div>
          
          <div className="p-4">
            {activeTab === 'hosts' && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm text-gray-500">
                    共 {filteredHosts.length} 台主机
                  </div>
                </div>
                
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="bg-gray-50">
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 w-1/3">主机名</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 w-1/4">主机IP</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 w-1/4">状态</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 w-1/4">告警数量</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 w-1/4">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {paginatedHosts.map((host) => {
                        const alertCount = getAlertCountForHost(host.hostid);
                        const hostIp = getHostIp(host);
                        return (
                          <tr key={host.hostid} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className={clsx(
                                  'w-2 h-2 rounded-full',
                                  host.available === 1 ? 'bg-green-500' : 
                                  host.available === 0 ? 'bg-red-500' : 'bg-gray-400'
                                )}></div>
                                <div>
                                  <div className="font-medium text-gray-900 text-sm">{host.name || host.host}</div>
                                  <div className="text-xs text-gray-500">{host.host}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="text-sm text-gray-700 font-mono">{hostIp}</span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={clsx(
                                'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                                Number(host.status) === 0 ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'
                              )}>
                                {Number(host.status) === 0 ? '已启用' : '已禁用'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                onClick={() => {
                                  setAlertHostFilter(host.hostid);
                                  setActiveTab('alerts');
                                }}
                                className={clsx(
                                  'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                                  alertCount > 0 
                                    ? 'bg-red-100 text-red-700 hover:bg-red-200 cursor-pointer' 
                                    : 'bg-gray-100 text-gray-700 cursor-default'
                                )}
                                disabled={alertCount === 0}
                              >
                                <AlertTriangle className="w-3 h-3 mr-1" />
                                {alertCount}
                              </button>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                onClick={() => {
                                  setSelectedHost(host.hostid);
                                  setActiveTab('items');
                                }}
                                className="text-blue-600 hover:text-blue-800 text-sm font-medium hover:underline"
                              >
                                查看监控项
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!paginatedHosts.length && (
                    <div className="text-center py-12 text-gray-500">
                      {filteredHosts.length === 0 ? (
                        <div>
                          <Search className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                          <p>未找到匹配的主机</p>
                        </div>
                      ) : (
                        <div>
                          <Server className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                          <p>当前页面暂无数据</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                
                {totalPages > 1 && (
                  <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
                    <div className="text-sm text-gray-500">
                      显示 {(currentPage - 1) * itemsPerPage + 1} - {Math.min(currentPage * itemsPerPage, filteredHosts.length)} 条，共 {filteredHosts.length} 条
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handlePreviousPage}
                        disabled={currentPage === 1}
                        className={clsx(
                          'px-3 py-1.5 rounded-lg border text-sm font-medium transition-all',
                          currentPage === 1
                            ? 'border-gray-200 text-gray-400 cursor-not-allowed'
                            : 'border-gray-300 text-gray-600 hover:bg-gray-50'
                        )}
                      >
                        <ChevronLeft className="w-4 h-4 inline" />
                      </button>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                          <button
                            key={page}
                            onClick={() => setCurrentPage(page)}
                            className={clsx(
                              'w-8 h-8 rounded-lg text-sm font-medium transition-all',
                              currentPage === page
                                ? 'bg-blue-600 text-white'
                                : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
                            )}
                          >
                            {page}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={handleNextPage}
                        disabled={currentPage === totalPages}
                        className={clsx(
                          'px-3 py-1.5 rounded-lg border text-sm font-medium transition-all',
                          currentPage === totalPages
                            ? 'border-gray-200 text-gray-400 cursor-not-allowed'
                            : 'border-gray-300 text-gray-600 hover:bg-gray-50'
                        )}
                      >
                        <ChevronRight className="w-4 h-4 inline" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {activeTab === 'alerts' && (
              <div className="overflow-x-auto">
                <div className="mb-4 p-4 bg-gray-50 rounded-lg">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-sm font-medium text-gray-700 mb-1">搜索（主机名/IP/告警描述）</label>
                      <div className="relative">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={alertSearchTerm}
                          onChange={(e) => setAlertSearchTerm(e.target.value)}
                          placeholder="输入主机名、IP或告警描述关键词"
                          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                        />
                      </div>
                    </div>
                    <div className="w-48">
                      <label className="block text-sm font-medium text-gray-700 mb-1">主机筛选</label>
                      <select
                        value={alertHostFilter || ''}
                        onChange={(e) => setAlertHostFilter(e.target.value || null)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      >
                        <option value="">全部主机</option>
                        {hosts?.map((host) => (
                          <option key={host.hostid} value={host.hostid}>
                            {host.name || host.host}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="w-36">
                      <label className="block text-sm font-medium text-gray-700 mb-1">优先级筛选</label>
                      <select
                        value={alertPriorityFilter}
                        onChange={(e) => setAlertPriorityFilter(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      >
                        <option value="all">全部优先级</option>
                        <option value="5">紧急</option>
                        <option value="4">高</option>
                        <option value="3">警告</option>
                        <option value="2">信息</option>
                        <option value="1">低</option>
                        <option value="0">未分类</option>
                      </select>
                    </div>
                    {(alertHostFilter || alertPriorityFilter !== 'all' || alertSearchTerm) && (
                      <div className="flex items-end">
                        <button
                          onClick={() => {
                            setAlertHostFilter(null);
                            setAlertPriorityFilter('all');
                            setAlertSearchTerm('');
                          }}
                          className="flex items-center gap-2 px-3 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors text-sm"
                        >
                          <Filter className="w-4 h-4" />
                          重置筛选
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm text-gray-500">
                    全部告警（按优先级和时间排序）
                  </div>
                  <div className="text-sm text-gray-500">
                    共 {filteredAlerts.length} 条告警
                  </div>
                </div>
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 w-1/3">告警描述</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">优先级</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">触发时间</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {filteredAlerts.map((alert, index) => (
                      <tr 
                        key={alert.triggerid} 
                        className="hover:bg-gray-50 cursor-pointer transition-colors"
                        onClick={() => setSelectedAlert(alert)}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="flex-shrink-0 w-6 h-6 bg-red-100 text-red-600 rounded-full flex items-center justify-center text-xs font-bold">
                              {index + 1}
                            </span>
                            <span className="font-medium text-gray-900 text-sm">{alert.description}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={clsx(
                            'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                            priorityColors[Number(alert.priority)]
                          )}>
                            {priorityLabels[Number(alert.priority)]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-500">
                          {formatTime(alert.lastchange)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filteredAlerts.length && (
                  <div className="text-center py-8 text-gray-500">
                    <CheckCircle className="w-12 h-12 mx-auto mb-3 text-green-400" />
                    <p>暂无告警信息</p>
                  </div>
                )}
              </div>
            )}
            
            {activeTab === 'triggers' && (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">描述</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">优先级</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">状态</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">最后更新</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {triggers?.map((trigger) => (
                      <tr key={trigger.triggerid} className="hover:bg-gray-50">
                        <td className="px-4 py-3">
                          <div className="font-medium text-gray-900 text-sm">{trigger.description}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={clsx(
                            'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                            priorityColors[trigger.priority]
                          )}>
                            {priorityLabels[trigger.priority]}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={clsx(
                            'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                            trigger.value === 1 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                          )}>
                            {trigger.value === 1 ? '问题' : '正常'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-500">
                          {formatTime(trigger.lastchange)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!triggers?.length && (
                  <div className="text-center py-8 text-gray-500">
                    暂无触发器数据
                  </div>
                )}
              </div>
            )}
            
            {activeTab === 'items' && (
              <div>
                <div className="mb-4">
                  <select
                    value={selectedHost || ''}
                    onChange={(e) => setSelectedHost(e.target.value || null)}
                    className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 w-64"
                  >
                    <option value="">选择主机</option>
                    {hosts?.map((host) => (
                      <option key={host.hostid} value={host.hostid}>
                        {host.name || host.host}
                      </option>
                    ))}
                  </select>
                </div>
                
                {selectedHost && items && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {items.map((item) => (
                      <div key={item.itemid} className="bg-gray-50 rounded-lg p-4 hover:shadow-md transition-shadow">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-medium text-gray-900 text-sm">{item.name}</span>
                        </div>
                        <div className="text-2xl font-bold text-blue-600">
                          {item.lastvalue}
                        </div>
                        <div className="text-xs text-gray-500 mt-1 truncate">
                          {item.key_}
                        </div>
                        <div className="text-xs text-gray-400 mt-1">
                          更新于 {formatTime(item.lastclock)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                
                {!selectedHost && (
                  <div className="text-center py-8 text-gray-500">
                    请从上方选择一个主机查看监控项
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : zabbixConfig?.url ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
            <Activity className="w-10 h-10 text-gray-400" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">点击连接查看 ZABBIX 数据</h3>
          <p className="text-gray-500">
            配置 API Token 后可以获取 ZABBIX 监控数据
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
            <Settings className="w-10 h-10 text-gray-400" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">请配置 ZABBIX 服务器地址</h3>
          <p className="text-gray-500">
            点击上方"配置 ZABBIX 连接"按钮进行配置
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
                  {editMode ? '修改 ZABBIX 配置' : '配置 ZABBIX 连接'}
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
                  ZABBIX 服务器地址
                </label>
                <input
                  type="url"
                  value={zabbixUrl}
                  onChange={(e) => setZabbixUrl(e.target.value)}
                  placeholder="https://zabbix.example.com"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                />
                <p className="text-xs text-gray-500 mt-1">
                  ZABBIX 前端地址，如 http://192.168.1.100/zabbix
                </p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  API Token
                </label>
                <input
                  type={editMode ? 'password' : 'text'}
                  value={apiToken}
                  onChange={(e) => setApiToken(e.target.value)}
                  placeholder="输入 ZABBIX API Token"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                />
                <p className="text-xs text-gray-500 mt-1">
                  在 ZABBIX 用户设置中创建 API Token
                </p>
              </div>
              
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
                  onClick={() => connectMutation.mutate()}
                  disabled={connectMutation.isPending || !zabbixUrl || !apiToken}
                  className={clsx(
                    'flex-1 px-4 py-2 rounded-lg font-medium transition-all flex items-center justify-center gap-2',
                    connectMutation.isPending || !zabbixUrl || !apiToken
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  )}
                >
                  {connectMutation.isPending ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      连接中...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      {editMode ? '保存修改' : '连接 ZABBIX'}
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
                  <li>登录 ZABBIX 前端</li>
                  <li>进入 用户设置 → API tokens</li>
                  <li>点击"创建 API token"</li>
                  <li>设置名称和过期时间</li>
                  <li>复制生成的 Token</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {selectedAlert && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">告警详情</h3>
              <button
                onClick={() => setSelectedAlert(null)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto max-h-[calc(80vh-80px)]">
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-500">告警描述</label>
                  <p className="mt-1 text-gray-900 font-medium">{selectedAlert.description}</p>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-gray-500">优先级</label>
                    <p className="mt-1">
                      <span className={clsx(
                        'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium',
                        priorityColors[Number(selectedAlert.priority)]
                      )}>
                        {priorityLabels[Number(selectedAlert.priority)]}
                      </span>
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">触发时间</label>
                    <p className="mt-1 text-gray-900">{formatTime(selectedAlert.lastchange)}</p>
                  </div>
                </div>
                
                {selectedAlert.hosts && selectedAlert.hosts.length > 0 && (
                  <div>
                    <label className="text-sm font-medium text-gray-500">关联主机</label>
                    <div className="mt-2 space-y-2">
                      {selectedAlert.hosts.map((host) => (
                        <div key={host.hostid} className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg">
                          <Server className="w-4 h-4 text-gray-400" />
                          <div>
                            <p className="text-sm font-medium text-gray-900">{host.name}</p>
                            <p className="text-xs text-gray-500">{host.host}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                <div>
                  <label className="text-sm font-medium text-gray-500">触发器ID</label>
                  <p className="mt-1 text-gray-900 text-sm font-mono">{selectedAlert.triggerid}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}