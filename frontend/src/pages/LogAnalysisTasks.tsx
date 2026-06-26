import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import clsx from 'clsx';
import {
  Plus,
  Edit,
  Trash2,
  Play,
  Clock,
  Server,
  AlertTriangle,
  CheckCircle,
  X,
  Save,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';

interface Stream {
  id: string;
  title: string;
}

interface Task {
  id: string;
  name: string;
  description?: string;
  stream_ids: string;
  stream_names: string;
  schedule: string;
  time_range: string;
  log_levels: string;
  enabled: number;
  last_run?: string;
  last_status?: string;
  next_run?: string;
  created_at: string;
  updated_at: string;
}

const TIME_RANGES = [
  { value: '1h', label: '最近1小时' },
  { value: '6h', label: '最近6小时' },
  { value: '24h', label: '最近24小时' },
  { value: '7d', label: '最近7天' },
  { value: '30d', label: '最近30天' },
];

const LOG_LEVELS = [
  { value: '', label: '全部级别' },
  { value: '0', label: 'EMERGENCY' },
  { value: '1', label: 'ALERT' },
  { value: '2', label: 'CRITICAL' },
  { value: '3', label: 'ERROR' },
  { value: '4', label: 'WARNING' },
  { value: '5', label: 'NOTICE' },
  { value: '6', label: 'INFO' },
  { value: '7', label: 'DEBUG' },
];

export default function LogAnalysisTasks() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [expandedTask, setExpandedTask] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    stream_ids: [] as string[],
    stream_names: [] as string[],
    schedule: '0 2 * * *',
    time_range: '24h',
    log_levels: [] as string[],
    enabled: true,
  });

  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);

  const { data: tasks = [] } = useQuery({
    queryKey: ['log-analysis-tasks'],
    queryFn: async () => {
      const res = await api.get('/api/log-analysis/tasks');
      return res.data.data as Task[];
    },
  });

  const { data: streams = [] } = useQuery({
    queryKey: ['graylog-streams'],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/graylog/streams');
      return res.data.data as Stream[];
    },
  });

  const createTask = useMutation({
    mutationFn: async (taskData: typeof formData) => {
      const res = await api.post('/api/log-analysis/tasks', {
        ...taskData,
        stream_ids: JSON.stringify(taskData.stream_ids),
        stream_names: JSON.stringify(taskData.stream_names),
        log_levels: JSON.stringify(taskData.log_levels),
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['log-analysis-tasks'] });
      setShowModal(false);
      resetForm();
    },
  });

  const updateTask = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Task> }) => {
      const res = await api.put(`/api/log-analysis/tasks/${id}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['log-analysis-tasks'] });
      setShowModal(false);
      setEditingTask(null);
      resetForm();
    },
  });

  const deleteTask = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/log-analysis/tasks/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['log-analysis-tasks'] });
    },
  });

  const runTaskNow = useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/api/log-analysis/tasks/${id}/run`);
    },
    onMutate: (id) => {
      setRunningTaskId(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['log-analysis-tasks'] });
      setRunningTaskId(null);
    },
    onError: () => {
      setRunningTaskId(null);
    },
    onSettled: () => {
      setRunningTaskId(null);
    },
  });

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      stream_ids: [],
      stream_names: [],
      schedule: '0 2 * * *',
      time_range: '24h',
      log_levels: [],
      enabled: true,
    });
  };

  const openCreateModal = () => {
    resetForm();
    setEditingTask(null);
    setShowModal(true);
  };

  const openEditModal = (task: Task) => {
    setEditingTask(task);
    setFormData({
      name: task.name,
      description: task.description || '',
      stream_ids: JSON.parse(task.stream_ids),
      stream_names: JSON.parse(task.stream_names),
      schedule: task.schedule,
      time_range: task.time_range,
      log_levels: JSON.parse(task.log_levels || '[]'),
      enabled: task.enabled === 1,
    });
    setShowModal(true);
  };

  const handleSubmit = () => {
    if (editingTask) {
      updateTask.mutate({
        id: editingTask.id,
        data: {
          ...formData,
          stream_ids: JSON.stringify(formData.stream_ids),
          stream_names: JSON.stringify(formData.stream_names),
          log_levels: JSON.stringify(formData.log_levels),
          enabled: formData.enabled ? 1 : 0,
        },
      });
    } else {
      createTask.mutate(formData);
    }
  };

  const handleStreamToggle = (stream: Stream) => {
    const isSelected = formData.stream_ids.includes(stream.id);
    if (isSelected) {
      setFormData(prev => ({
        ...prev,
        stream_ids: prev.stream_ids.filter(id => id !== stream.id),
        stream_names: prev.stream_names.filter(name => name !== stream.title),
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        stream_ids: [...prev.stream_ids, stream.id],
        stream_names: [...prev.stream_names, stream.title],
      }));
    }
  };

  const handleLogLevelToggle = (level: string) => {
    const isSelected = formData.log_levels.includes(level);
    if (isSelected) {
      setFormData(prev => ({
        ...prev,
        log_levels: prev.log_levels.filter(l => l !== level),
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        log_levels: [...prev.log_levels, level],
      }));
    }
  };

  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'success': return 'bg-green-100 text-green-700';
      case 'failed': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">定时日志分析</h1>
          <p className="text-gray-500 mt-1">管理定时日志分析任务，自动调用AI分析设备日志</p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Plus className="w-4 h-4" />
          新建任务
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
          <h3 className="text-sm font-medium text-gray-700">任务列表</h3>
        </div>

        <div className="divide-y divide-gray-200">
          {tasks.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Clock className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p>暂无定时日志分析任务</p>
              <button
                onClick={openCreateModal}
                className="mt-4 text-blue-600 hover:text-blue-700"
              >
                创建第一个任务
              </button>
            </div>
          ) : (
            tasks.map((task) => (
              <div key={task.id}>
                <div
                  className="p-4 hover:bg-gray-50 transition-colors cursor-pointer"
                  onClick={() => setExpandedTask(expandedTask === task.id ? null : task.id)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={clsx(
                        'w-2 h-2 rounded-full',
                        task.enabled === 1 ? 'bg-green-500' : 'bg-gray-400'
                      )}></div>
                      <div>
                        <h4 className="font-medium text-gray-900">{task.name}</h4>
                        <div className="flex items-center gap-4 mt-1 text-sm text-gray-500">
                          <span className="flex items-center gap-1">
                            <Server className="w-3.5 h-3.5" />
                            {JSON.parse(task.stream_names).length} 个数据流
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {task.schedule}
                          </span>
                          {task.last_run && (
                            <span>最后执行: {new Date(task.last_run).toLocaleString('zh-CN')}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {task.last_status && (
                        <span className={clsx(
                          'px-2 py-1 rounded-full text-xs font-medium',
                          getStatusColor(task.last_status)
                        )}>
                          {task.last_status === 'success' ? '成功' : '失败'}
                        </span>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          runTaskNow.mutate(task.id);
                        }}
                        disabled={runningTaskId === task.id}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                          runningTaskId === task.id
                            ? 'bg-blue-100 text-blue-600 cursor-not-allowed'
                            : 'text-green-600 hover:bg-green-50'
                        }`}
                        title="立即执行"
                      >
                        {runningTaskId === task.id ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span className="text-sm">执行中...</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" />
                            <span className="text-sm">立即执行</span>
                          </>
                        )}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(task);
                        }}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="编辑"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm('确定要删除此任务吗？')) {
                            deleteTask.mutate(task.id);
                          }
                        }}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="删除"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {expandedTask === task.id ? (
                        <ChevronUp className="w-4 h-4 text-gray-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      )}
                    </div>
                  </div>
                </div>

                {expandedTask === task.id && (
                  <div className="px-4 pb-4">
                    <div className="p-4 bg-gray-50 rounded-lg">
                      {task.description && (
                        <div className="mb-4">
                          <p className="text-sm text-gray-500">描述</p>
                          <p className="text-sm text-gray-700">{task.description}</p>
                        </div>
                      )}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <p className="text-sm text-gray-500">分析时间范围</p>
                          <p className="text-sm font-medium text-gray-700">{task.time_range}</p>
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">日志级别</p>
                          <p className="text-sm font-medium text-gray-700">
                            {(() => {
                              const levels = JSON.parse(task.log_levels || '[]');
                              return levels.length > 0 ? levels.join(', ') : '全部级别';
                            })()}
                          </p>
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">下次执行时间</p>
                          <p className="text-sm font-medium text-gray-700">
                            {task.next_run ? new Date(task.next_run).toLocaleString('zh-CN') : '未计划'}
                          </p>
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">状态</p>
                          <p className={clsx(
                            'text-sm font-medium',
                            task.enabled === 1 ? 'text-green-600' : 'text-gray-400'
                          )}>
                            {task.enabled === 1 ? '已启用' : '已禁用'}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4">
                        <p className="text-sm text-gray-500">关联数据流</p>
                        <div className="flex flex-wrap gap-2 mt-1">
                          {JSON.parse(task.stream_names).map((name: string, index: number) => (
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
            ))
          )}
        </div>
      </div>

      {/* 创建/编辑任务弹窗 */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">
                {editingTask ? '编辑任务' : '新建定时日志分析任务'}
              </h2>
              <button
                onClick={() => {
                  setShowModal(false);
                  setEditingTask(null);
                  resetForm();
                }}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">任务名称 *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="输入任务名称"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">任务描述</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="输入任务描述"
                  rows={2}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">选择数据流 *</label>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {streams.map((stream) => (
                    <button
                      key={stream.id}
                      onClick={() => handleStreamToggle(stream)}
                      className={clsx(
                        'px-3 py-2 text-sm rounded-lg border text-left transition-colors',
                        formData.stream_ids.includes(stream.id)
                          ? 'bg-blue-50 border-blue-300 text-blue-700'
                          : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span>{stream.title}</span>
                        {formData.stream_ids.includes(stream.id) && (
                          <CheckCircle className="w-4 h-4" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">执行计划 (Cron) *</label>
                  <input
                    type="text"
                    value={formData.schedule}
                    onChange={(e) => setFormData(prev => ({ ...prev, schedule: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="例如: 0 2 * * *"
                  />
                  <p className="text-xs text-gray-500 mt-1">格式: 分 时 日 月 周</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">日志时间范围 *</label>
                  <select
                    value={formData.time_range}
                    onChange={(e) => setFormData(prev => ({ ...prev, time_range: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    {TIME_RANGES.map((range) => (
                      <option key={range.value} value={range.value}>
                        {range.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">日志级别 (多选)</label>
                <div className="flex flex-wrap gap-2">
                  {LOG_LEVELS.slice(1).map((level) => (
                    <button
                      key={level.value}
                      onClick={() => handleLogLevelToggle(level.value)}
                      className={clsx(
                        'px-3 py-1.5 text-sm rounded-lg border transition-colors',
                        formData.log_levels.includes(level.value)
                          ? 'bg-purple-50 border-purple-300 text-purple-700'
                          : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                      )}
                    >
                      {level.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  {formData.log_levels.length > 0 
                    ? `已选择: ${formData.log_levels.map(l => LOG_LEVELS.find(ll => ll.value === l)?.label).join(', ')}` 
                    : '未选择任何级别（将分析所有级别）'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="enabled"
                  checked={formData.enabled}
                  onChange={(e) => setFormData(prev => ({ ...prev, enabled: e.target.checked }))}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <label htmlFor="enabled" className="text-sm font-medium text-gray-700">
                  启用任务
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200">
              <button
                onClick={() => {
                  setShowModal(false);
                  setEditingTask(null);
                  resetForm();
                }}
                className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleSubmit}
                disabled={!formData.name || formData.stream_ids.length === 0 || !formData.schedule}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {editingTask ? '保存修改' : '创建任务'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
