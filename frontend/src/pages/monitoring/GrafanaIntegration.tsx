import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import clsx from 'clsx';
import {
  BarChart3,
  AlertTriangle,
  CheckCircle,
  Settings,
  RefreshCw,
  ExternalLink,
  Server,
  Clock,
  TrendingUp,
  Edit3,
  X,
  Save,
} from 'lucide-react';

export default function GrafanaIntegration() {
  const [grafanaUrl, setGrafanaUrl] = useState('');
  const [dashboardPath, setDashboardPath] = useState('/d/home');
  const [showIframe, setShowIframe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [configError, setConfigError] = useState('');

  const { data: grafanaConfig, refetch } = useQuery({
    queryKey: ['grafana-config'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/grafana/config');
      return res.data.data;
    },
    enabled: true,
    staleTime: 5 * 60 * 1000,
  });

  const { data: grafanaStatus } = useQuery({
    queryKey: ['grafana-status'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/grafana/status');
      return res.data.data;
    },
    enabled: !!grafanaConfig?.url,
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (grafanaConfig?.url) {
      setGrafanaUrl(grafanaConfig.url);
    }
    if (grafanaConfig?.dashboardPath) {
      setDashboardPath(grafanaConfig.dashboardPath);
    }
  }, [grafanaConfig]);

  const handleConnect = async () => {
    if (!grafanaUrl) return;
    
    setIsLoading(true);
    setConfigError('');
    try {
      await api.post('/api/monitoring/grafana/config', { 
        url: grafanaUrl,
        dashboardPath: dashboardPath 
      });
      await refetch();
      setShowIframe(true);
      setShowConfigModal(false);
      setEditMode(false);
    } catch (error) {
      console.error('Failed to connect to Grafana:', error);
      setConfigError('连接失败，请检查配置');
    } finally {
      setIsLoading(false);
    }
  };

  const dashboardPaths = [
    { value: '/d/home', label: '首页看板' },
    { value: '/d/overview', label: '系统概览' },
    { value: '/d/servers', label: '服务器监控' },
    { value: '/d/network', label: '网络监控' },
    { value: '/d/custom', label: '自定义看板' },
  ];

  const hasConfig = !!grafanaConfig?.url;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Grafana 看板集成</h1>
          <p className="text-gray-500 mt-1">连接并查看 Grafana 可视化看板</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={clsx(
            'flex items-center gap-2 px-4 py-2 rounded-full',
            grafanaStatus?.connected 
              ? 'bg-green-100 text-green-700' 
              : 'bg-yellow-100 text-yellow-700'
          )}>
            <TrendingUp className={clsx(
              'w-4 h-4',
              grafanaStatus?.connected ? 'animate-pulse' : ''
            )} />
            <span className="text-sm font-medium">
              {grafanaStatus?.connected ? '已连接' : '未连接'}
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
            <span className="text-lg font-medium text-blue-700">配置 Grafana 连接</span>
          </button>
        </div>
      )}

      {grafanaStatus && grafanaStatus.connected && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">面板数量</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{grafanaStatus.panelCount || 0}</p>
              </div>
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                <BarChart3 className="w-6 h-6 text-blue-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">数据源数</p>
                <p className="text-2xl font-bold text-purple-600 mt-1">{grafanaStatus.datasourceCount || 0}</p>
              </div>
              <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center">
                <Server className="w-6 h-6 text-purple-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">连接状态</p>
                <div className="flex items-center gap-2 mt-1">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                  <span className="font-medium text-green-600">已连接</span>
                </div>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <TrendingUp className="w-6 h-6 text-green-600" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">最后同步</p>
                <p className="text-lg font-medium text-gray-700 mt-1">{grafanaStatus.lastSync || 'N/A'}</p>
              </div>
              <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center">
                <Clock className="w-6 h-6 text-gray-600" />
              </div>
            </div>
          </div>
        </div>
      )}

      {hasConfig && showIframe && grafanaUrl ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-50">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-purple-600" />
              <span className="font-medium text-gray-900">Grafana 看板</span>
            </div>
            <button
              onClick={() => window.open(grafanaUrl + dashboardPath, '_blank')}
              className="flex items-center gap-1 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            >
              在新窗口打开
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
          <iframe
            src={grafanaUrl + dashboardPath}
            className="w-full h-[600px] border-0"
            title="Grafana Dashboard"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        </div>
      ) : hasConfig && !showIframe ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
            <BarChart3 className="w-10 h-10 text-gray-400" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">点击连接查看 Grafana</h3>
          <p className="text-gray-500 mb-4">
            配置完成后可以直接在页面中查看 Grafana 可视化看板
          </p>
          <button
            onClick={() => setShowIframe(true)}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            打开 Grafana 看板
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
            <Settings className="w-10 h-10 text-gray-400" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">请配置 Grafana 服务器地址</h3>
          <p className="text-gray-500">
            点击上方"配置 Grafana 连接"按钮进行配置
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
                  {editMode ? '修改 Grafana 配置' : '配置 Grafana 连接'}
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
                  Grafana 服务器地址
                </label>
                <input
                  type="url"
                  value={grafanaUrl}
                  onChange={(e) => setGrafanaUrl(e.target.value)}
                  placeholder="https://grafana.example.com"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  默认看板路径
                </label>
                <select
                  value={dashboardPath}
                  onChange={(e) => setDashboardPath(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                >
                  {dashboardPaths.map((path) => (
                    <option key={path.value} value={path.value}>
                      {path.label}
                    </option>
                  ))}
                </select>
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
                  onClick={handleConnect}
                  disabled={isLoading || !grafanaUrl}
                  className={clsx(
                    'flex-1 px-4 py-2 rounded-lg font-medium transition-all flex items-center justify-center gap-2',
                    isLoading || !grafanaUrl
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
                      {editMode ? '保存修改' : '连接 Grafana'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}