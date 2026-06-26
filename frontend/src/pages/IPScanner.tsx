import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Search, Wifi, WifiOff, Server, Globe, Clock,
  AlertCircle, CheckCircle2, Loader2, ChevronDown,
  ChevronUp, Zap, Network, Target, Monitor
} from 'lucide-react';
import clsx from 'clsx';
import api from '../lib/api';
import { useToast } from '../contexts/ToastContext';

interface ScanResult {
  ip_address: string;
  status: 'online' | 'offline';
  hostname?: string;
  response_time_ms?: number;
  open_ports?: number[];
  mac_address?: string;
  vendor?: string;
}

export default function IPScanner() {
  const toast = useToast();
  const [scanType, setScanType] = useState<'single' | 'range'>('single');
  const [singleIp, setSingleIp] = useState('192.168.1.1');
  const [startIp, setStartIp] = useState('192.168.1.1');
  const [endIp, setEndIp] = useState('192.168.1.254');
  const [scanPorts, setScanPorts] = useState(false);
  const [selectedPorts, setSelectedPorts] = useState('80,443,22,3389');
  const [scanResults, setScanResults] = useState<ScanResult[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [expandedResult, setExpandedResult] = useState<string | null>(null);
  const [scanDuration, setScanDuration] = useState(0);

  const scanMutation = useMutation({
    mutationFn: async (params: {
      type: 'single' | 'range';
      ip?: string;
      startIp?: string;
      endIp?: string;
      scanPorts: boolean;
      ports?: string;
    }) => {
      return api.post('/api/tools/ip-scan', params);
    },
    onSuccess: (response) => {
      if (response.data.success) {
        setScanResults(response.data.data || []);
        setIsScanning(false);
        setProgress(100);
        toast.success('扫描完成');
      } else {
        toast.error(response.data.message || '扫描失败');
        setIsScanning(false);
      }
    },
    onError: () => {
      toast.error('扫描失败，请检查网络连接');
      setIsScanning(false);
    },
  });

  const handleScan = () => {
    if (scanType === 'single') {
      if (!validateIp(singleIp)) {
        toast.error('请输入有效的IP地址');
        return;
      }
    } else {
      if (!validateIp(startIp) || !validateIp(endIp)) {
        toast.error('请输入有效的IP地址范围');
        return;
      }
      if (!isValidRange(startIp, endIp)) {
        toast.error('结束IP必须大于起始IP');
        return;
      }
    }

    setIsScanning(true);
    setProgress(0);
    setScanResults([]);
    setScanDuration(0);

    scanMutation.mutate({
      type: scanType,
      ip: scanType === 'single' ? singleIp : undefined,
      startIp: scanType === 'range' ? startIp : undefined,
      endIp: scanType === 'range' ? endIp : undefined,
      scanPorts,
      ports: scanPorts ? selectedPorts : undefined,
    });
  };

  const validateIp = (ip: string): boolean => {
    const regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    return regex.test(ip);
  };

  const isValidRange = (start: string, end: string): boolean => {
    const startNum = ipToNumber(start);
    const endNum = ipToNumber(end);
    return startNum <= endNum;
  };

  const ipToNumber = (ip: string): number => {
    return ip.split('.').reduce((acc, octet) => (acc << 8) + parseInt(octet), 0);
  };

  const getOnlineCount = () => scanResults.filter(r => r.status === 'online').length;
  const getOfflineCount = () => scanResults.filter(r => r.status === 'offline').length;

  return (
    <div className="min-h-screen bg-[#f0f2f5] p-6">
      {/* 头部 */}
      <div className="bg-white rounded-lg shadow-sm p-4 mb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
              <Target className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">IP 地址扫描器</h1>
              <p className="text-xs text-gray-500">快速扫描网络主机状态和开放端口</p>
            </div>
          </div>
          
          {scanResults.length > 0 && (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 rounded-lg">
                <Globe className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-medium text-blue-700">{scanResults.length} 个地址</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50 rounded-lg">
                <Wifi className="w-4 h-4 text-green-600" />
                <span className="text-sm font-medium text-green-700">{getOnlineCount()} 在线</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-red-50 rounded-lg">
                <WifiOff className="w-4 h-4 text-red-600" />
                <span className="text-sm font-medium text-red-700">{getOfflineCount()} 离线</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 扫描配置 */}
      <div className="bg-white rounded-lg shadow-sm p-5 mb-4">
        <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Zap className="w-4 h-4 text-blue-600" />
          扫描配置
        </h2>

        {/* 扫描类型切换 */}
        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setScanType('single')}
            className={clsx(
              'flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all text-sm',
              scanType === 'single'
                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            )}
          >
            <Server className="w-4 h-4" />
            单IP扫描
          </button>
          <button
            onClick={() => setScanType('range')}
            className={clsx(
              'flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all text-sm',
              scanType === 'range'
                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            )}
          >
            <Network className="w-4 h-4" />
            IP范围扫描
          </button>
        </div>

        {/* IP输入 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          {scanType === 'single' ? (
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-gray-700 mb-1">目标IP地址</label>
              <div className="relative">
                <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={singleIp}
                  onChange={(e) => setSingleIp(e.target.value)}
                  placeholder="例如: 192.168.1.1"
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">起始IP</label>
                <div className="relative">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    value={startIp}
                    onChange={(e) => setStartIp(e.target.value)}
                    placeholder="例如: 192.168.1.1"
                    className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
              </div>
              <div className="flex items-center justify-center pt-5">
                <span className="text-gray-400 font-bold">→</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">结束IP</label>
                <div className="relative">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    value={endIp}
                    onChange={(e) => setEndIp(e.target.value)}
                    placeholder="例如: 192.168.1.254"
                    className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* 端口扫描选项 */}
        <div className="flex items-center gap-4 mb-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={scanPorts}
              onChange={(e) => setScanPorts(e.target.checked)}
              className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
            />
            <span className="text-sm font-medium text-gray-700">扫描端口</span>
          </label>
          {scanPorts && (
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={selectedPorts}
                onChange={(e) => setSelectedPorts(e.target.value)}
                placeholder="端口列表，用逗号分隔，如: 80,443,22"
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
              />
            </div>
          )}
        </div>

        {/* 扫描按钮 */}
        <div className="flex gap-3">
          <button
            onClick={handleScan}
            disabled={isScanning}
            className={clsx(
              'flex-1 py-2.5 rounded-lg font-semibold text-white transition-all flex items-center justify-center gap-2',
              isScanning
                ? 'bg-gray-400 cursor-not-allowed'
                : 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 shadow-lg shadow-blue-500/30'
            )}
          >
            {isScanning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                扫描中... {progress}%
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                开始扫描
              </>
            )}
          </button>
        </div>

        {/* 进度条 */}
        {isScanning && (
          <div className="mt-3">
            <div className="w-full bg-gray-200 rounded-full h-1.5">
              <div
                className="bg-gradient-to-r from-blue-600 to-purple-600 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 扫描结果 - 方块展示 */}
      {scanResults.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3">
          {scanResults.map((result) => (
            <div
              key={result.ip_address}
              className={clsx(
                'relative bg-white rounded-lg shadow-sm p-4 cursor-pointer transition-all hover:shadow-md',
                result.status === 'online'
                  ? 'border-l-4 border-green-500'
                  : 'border-l-4 border-gray-300 opacity-70'
              )}
              onClick={() => setExpandedResult(expandedResult === result.ip_address ? null : result.ip_address)}
            >
              {/* 状态指示器 */}
              <div className="flex items-center justify-between mb-2">
                <div className={clsx(
                  'w-8 h-8 rounded-lg flex items-center justify-center',
                  result.status === 'online' ? 'bg-green-100' : 'bg-gray-100'
                )}>
                  {result.status === 'online' ? (
                    <Wifi className="w-4 h-4 text-green-600" />
                  ) : (
                    <WifiOff className="w-4 h-4 text-gray-400" />
                  )}
                </div>
                <span className={clsx(
                  'px-1.5 py-0.5 rounded text-[10px] font-bold',
                  result.status === 'online'
                    ? 'bg-green-100 text-green-700'
                    : 'bg-gray-100 text-gray-500'
                )}>
                  {result.status === 'online' ? '在线' : '离线'}
                </span>
              </div>

              {/* IP地址 */}
              <div className="font-mono text-sm font-semibold text-gray-900 mb-1 truncate" title={result.ip_address}>
                {result.ip_address}
              </div>

              {/* 响应时间 */}
              {result.response_time_ms && result.status === 'online' && (
                <div className="flex items-center gap-1 text-xs text-gray-500">
                  <Clock className="w-3 h-3" />
                  {result.response_time_ms}ms
                </div>
              )}

              {/* 开放端口数 */}
              {result.open_ports && result.open_ports.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {result.open_ports.slice(0, 3).map((port) => (
                    <span
                      key={port}
                      className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-[10px] font-medium"
                    >
                      {port}
                    </span>
                  ))}
                  {result.open_ports.length > 3 && (
                    <span className="px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded text-[10px] font-medium">
                      +{result.open_ports.length - 3}
                    </span>
                  )}
                </div>
              )}

              {/* 展开详情 */}
              {expandedResult === result.ip_address && result.status === 'online' && (
                <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-lg shadow-xl border border-gray-200 p-3 z-10">
                  <div className="space-y-2">
                    {result.hostname && (
                      <div className="flex items-center gap-2">
                        <Monitor className="w-3 h-3 text-gray-400" />
                        <span className="text-xs text-gray-600">{result.hostname}</span>
                      </div>
                    )}
                    {result.mac_address && (
                      <div className="flex items-center gap-2">
                        <Server className="w-3 h-3 text-gray-400" />
                        <span className="text-xs text-gray-600 font-mono">{result.mac_address}</span>
                      </div>
                    )}
                    {result.vendor && (
                      <div className="text-xs text-gray-500">{result.vendor}</div>
                    )}
                    {result.open_ports && result.open_ports.length > 0 && (
                      <div className="pt-2 border-t border-gray-100">
                        <span className="text-xs text-gray-500 mb-1 block">开放端口:</span>
                        <div className="flex flex-wrap gap-1">
                          {result.open_ports.map((port) => (
                            <span
                              key={port}
                              className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs font-medium"
                            >
                              {port}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 空状态 */}
      {!isScanning && scanResults.length === 0 && (
        <div className="bg-white rounded-lg shadow-sm p-8 text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Target className="w-8 h-8 text-gray-400" />
          </div>
          <h3 className="text-base font-semibold text-gray-900 mb-2">开始扫描网络</h3>
          <p className="text-sm text-gray-500 mb-4">配置扫描参数，开始发现网络中的主机设备</p>
          <div className="flex flex-wrap justify-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              <span className="text-xs text-gray-700">支持单IP扫描</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-green-600" />
              <span className="text-xs text-gray-700">支持IP范围扫描</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 bg-purple-50 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-purple-600" />
              <span className="text-xs text-gray-700">端口扫描功能</span>
            </div>
          </div>
        </div>
      )}

      {/* 使用提示 */}
      <div className="mt-4 bg-blue-50 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-blue-900 mb-1 text-sm">使用提示</h4>
            <ul className="text-xs text-blue-700 space-y-0.5">
              <li>• 单IP扫描适合快速检测单个主机状态</li>
              <li>• IP范围扫描适合扫描整个网段，建议范围不要过大</li>
              <li>• 端口扫描会增加扫描时间，请谨慎使用</li>
              <li>• 扫描结果仅供参考，实际网络状态可能受防火墙影响</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
