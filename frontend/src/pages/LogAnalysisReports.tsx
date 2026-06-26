import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../lib/api';
import clsx from 'clsx';
import {
  FileText,
  Download,
  AlertTriangle,
  CheckCircle,
  Clock,
  Server,
  ChevronDown,
  ChevronUp,
  Filter,
} from 'lucide-react';

interface Report {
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

const SEVERITY_CONFIG = {
  low: { label: '低', color: 'bg-green-100 text-green-700', icon: CheckCircle },
  medium: { label: '中', color: 'bg-yellow-100 text-yellow-700', icon: AlertTriangle },
  high: { label: '高', color: 'bg-orange-100 text-orange-700', icon: AlertTriangle },
  critical: { label: '严重', color: 'bg-red-100 text-red-700', icon: AlertTriangle },
};

export default function LogAnalysisReports() {
  const [expandedReport, setExpandedReport] = useState<string | null>(null);
  const [filterSeverity, setFilterSeverity] = useState<string>('');
  const [selectedTask, setSelectedTask] = useState<string>('');

  const { data: reports = [] } = useQuery({
    queryKey: ['log-analysis-reports', filterSeverity, selectedTask],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (selectedTask) params.task_id = selectedTask;
      const res = await api.get('/api/log-analysis/reports', { params });
      return res.data.data as Report[];
    },
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ['log-analysis-tasks'],
    queryFn: async () => {
      const res = await api.get('/api/log-analysis/tasks');
      return res.data.data as { id: string; name: string }[];
    },
  });

  const handleExport = async (reportId: string) => {
    const res = await api.get(`/api/log-analysis/reports/${reportId}/export`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `log-analysis-report-${reportId}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const filteredReports = filterSeverity
    ? reports.filter(r => r.severity === filterSeverity)
    : reports;

  const getTimeRangeLabel = (range: string) => {
    const mapping: Record<string, string> = {
      '1h': '1小时',
      '6h': '6小时',
      '24h': '24小时',
      '7d': '7天',
      '30d': '30天',
    };
    return mapping[range] || range;
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">日志分析报告</h1>
          <p className="text-gray-500 mt-1">查看AI生成的日志分析报告</p>
        </div>
      </div>

      {/* 筛选区域 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-gray-500" />
            <span className="text-sm text-gray-500">筛选:</span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedTask}
              onChange={(e) => setSelectedTask(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            >
              <option value="">全部任务</option>
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">严重程度:</span>
            <div className="flex gap-1">
              {(['', 'low', 'medium', 'high', 'critical'] as const).map((severity) => (
                <button
                  key={severity}
                  onClick={() => setFilterSeverity(filterSeverity === severity ? '' : severity)}
                  className={clsx(
                    'px-3 py-1 rounded-full text-sm transition-colors',
                    filterSeverity === severity
                      ? severity === ''
                        ? 'bg-gray-700 text-white'
                        : SEVERITY_CONFIG[severity]?.color || 'bg-gray-100 text-gray-700'
                      : severity === ''
                        ? 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        : `${SEVERITY_CONFIG[severity]?.color} opacity-50 hover:opacity-100`
                  )}
                >
                  {severity === '' ? '全部' : SEVERITY_CONFIG[severity]?.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-700">
              报告列表 ({filteredReports.length})
            </h3>
          </div>
        </div>

        <div className="divide-y divide-gray-200">
          {filteredReports.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p>暂无分析报告</p>
              <p className="text-sm text-gray-400 mt-1">创建定时日志分析任务后会自动生成报告</p>
            </div>
          ) : (
            filteredReports.map((report) => {
              const SeverityIcon = SEVERITY_CONFIG[report.severity].icon;
              return (
                <div key={report.id}>
                  <div
                    className="p-4 hover:bg-gray-50 transition-colors cursor-pointer"
                    onClick={() => setExpandedReport(expandedReport === report.id ? null : report.id)}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className={clsx(
                          'w-10 h-10 rounded-lg flex items-center justify-center',
                          SEVERITY_CONFIG[report.severity].color
                        )}>
                          <SeverityIcon className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-medium text-gray-900">
                            {report.task_name}
                          </h4>
                          <div className="flex items-center gap-4 mt-1 text-sm text-gray-500">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {new Date(report.created_at).toLocaleString('zh-CN')}
                            </span>
                            <span className="flex items-center gap-1">
                              <Server className="w-3.5 h-3.5" />
                              {JSON.parse(report.devices).length} 个设备
                            </span>
                            <span>分析时间: {getTimeRangeLabel(report.analysis_time)}</span>
                            <span>日志数: {report.log_count}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={clsx(
                          'px-2 py-1 rounded-full text-xs font-medium',
                          SEVERITY_CONFIG[report.severity].color
                        )}>
                          {SEVERITY_CONFIG[report.severity].label} 风险
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleExport(report.id);
                          }}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="导出报告"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {expandedReport === report.id ? (
                          <ChevronUp className="w-4 h-4 text-gray-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-gray-400" />
                        )}
                      </div>
                    </div>
                  </div>

                  {expandedReport === report.id && (
                    <div className="px-4 pb-4">
                      <div className="p-4 bg-gray-50 rounded-lg">
                        <div className="mb-4">
                          <h5 className="text-sm font-medium text-gray-700 mb-2">分析摘要</h5>
                          <p className="text-sm text-gray-600 whitespace-pre-wrap">
                            {report.summary}
                          </p>
                        </div>

                        <div className="mb-4">
                          <h5 className="text-sm font-medium text-gray-700 mb-2">关键发现</h5>
                          <div className="text-sm text-gray-600 whitespace-pre-wrap">
                            {report.findings}
                          </div>
                        </div>

                        <div>
                          <h5 className="text-sm font-medium text-gray-700 mb-2">建议措施</h5>
                          <div className="text-sm text-gray-600 whitespace-pre-wrap">
                            {report.recommendations}
                          </div>
                        </div>

                        <div className="mt-4 pt-4 border-t border-gray-200">
                          <h5 className="text-sm font-medium text-gray-700 mb-2">分析设备</h5>
                          <div className="flex flex-wrap gap-2">
                            {JSON.parse(report.devices).map((name: string, index: number) => (
                              <span
                                key={index}
                                className="px-2 py-1 bg-blue-50 text-blue-700 rounded-lg text-sm"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
