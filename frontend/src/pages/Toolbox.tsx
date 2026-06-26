import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Wrench, 
  Plus, 
  Search, 
  ExternalLink, 
  FolderOpen, 
  Grid3X3, 
  List,
  Edit3,
  Trash2,
  X,
  Folder,
  Star,
  Clock,
  Globe,
  Server,
  Database,
  Shield,
  Bot,
  BarChart3,
  Activity,
  Network,
  Terminal,
  Monitor,
  Key,
  AlertTriangle,
  Lightbulb,
  FileCode,
  Settings,
} from 'lucide-react';
import clsx from 'clsx';
import api from '../lib/api';

interface ToolboxItem {
  id: number;
  name: string;
  description: string;
  icon: string;
  url: string;
  category: string;
  isExternal: boolean;
  created_at: string;
}

const iconOptions = [
  { name: 'Wrench', icon: Wrench },
  { name: 'Server', icon: Server },
  { name: 'Database', icon: Database },
  { name: 'Shield', icon: Shield },
  { name: 'Bot', icon: Bot },
  { name: 'BarChart3', icon: BarChart3 },
  { name: 'Activity', icon: Activity },
  { name: 'Network', icon: Network },
  { name: 'Terminal', icon: Terminal },
  { name: 'Monitor', icon: Monitor },
  { name: 'Key', icon: Key },
  { name: 'AlertTriangle', icon: AlertTriangle },
  { name: 'Lightbulb', icon: Lightbulb },
  { name: 'FileCode', icon: FileCode },
  { name: 'Globe', icon: Globe },
  { name: 'Settings', icon: Settings },
];

const categoryColors: Record<string, string> = {
  '系统工具': 'bg-blue-100 text-blue-600',
  '监控告警': 'bg-red-100 text-red-600',
  '安全合规': 'bg-green-100 text-green-600',
  '网络管理': 'bg-purple-100 text-purple-600',
  '数据库': 'bg-orange-100 text-orange-600',
  '自动化': 'bg-indigo-100 text-indigo-600',
  '其他': 'bg-gray-100 text-gray-600',
};

export default function Toolbox() {
  const navigate = useNavigate();
  const [tools, setTools] = useState<ToolboxItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('全部');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTool, setEditingTool] = useState<ToolboxItem | null>(null);
  
  // iframe嵌套显示状态
  const [iframeUrl, setIframeUrl] = useState<string | null>(null);
  const [iframeTitle, setIframeTitle] = useState<string>('');

  const handleInternalNavigation = (url: string) => {
    console.log('Navigating to:', url);
    navigate(url);
  };

  // 在iframe中打开工具
  const handleOpenInIframe = (tool: ToolboxItem) => {
    setIframeUrl(tool.url);
    setIframeTitle(tool.name);
  };

  // 关闭iframe
  const closeIframe = () => {
    setIframeUrl(null);
    setIframeTitle('');
  };

  // 表单状态
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    icon: 'Wrench',
    url: '',
    category: '其他',
    isExternal: true,
  });

  useEffect(() => {
    fetchTools();
  }, []);

  const fetchTools = async () => {
    setIsLoading(true);
    try {
      const response = await api.get('/api/toolbox/tools');
      if (response.data.success) {
        const toolsData = (response.data.data || []).map((tool: any) => ({
          ...tool,
          isExternal: tool.isExternal === 1 || tool.isExternal === true
        }));
        setTools(toolsData);
      }
    } catch (error) {
      console.error('Failed to fetch tools:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingTool) {
        await api.put(`/api/toolbox/tools/${editingTool.id}`, formData);
      } else {
        await api.post('/api/toolbox/tools', formData);
      }
      await fetchTools();
      setShowAddModal(false);
      setEditingTool(null);
      resetForm();
    } catch (error) {
      console.error('Failed to save tool:', error);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确定要删除这个工具吗？')) return;
    try {
      await api.delete(`/api/toolbox/tools/${id}`);
      await fetchTools();
    } catch (error) {
      console.error('Failed to delete tool:', error);
    }
  };

  const handleEdit = (tool: ToolboxItem) => {
    setEditingTool(tool);
    setFormData({
      name: tool.name,
      description: tool.description,
      icon: tool.icon,
      url: tool.url,
      category: tool.category,
      isExternal: tool.isExternal,
    });
    setShowAddModal(true);
  };

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      icon: 'Wrench',
      url: '',
      category: '其他',
      isExternal: true,
    });
  };

  const getIconComponent = (iconName: string) => {
    const iconMap: Record<string, any> = {
      Wrench, Server, Database, Shield, Bot, BarChart3, Activity,
      Network, Terminal, Monitor, Key, AlertTriangle, Lightbulb,
      FileCode, Globe, Settings, FolderOpen,
    };
    const Icon = iconMap[iconName] || Wrench;
    return Icon;
  };

  const categories = ['全部', ...Array.from(new Set(tools.map(t => t.category)))];

  const filteredTools = tools.filter(tool => {
    const matchesSearch = tool.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         tool.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === '全部' || tool.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const getCategoryColor = (category: string) => {
    return categoryColors[category] || categoryColors['其他'];
  };

  return (
    <div className="p-6 max-w-[1600px] mx-auto">
      {/* 头部 */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">运维工具箱</h1>
            <p className="text-sm text-gray-500 mt-1">快速访问常用运维工具和自定义应用</p>
          </div>
          <button
            onClick={() => {
              resetForm();
              setEditingTool(null);
              setShowAddModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            添加工具
          </button>
        </div>

        {/* 搜索和筛选 */}
        <div className="flex flex-col md:flex-row gap-4 mb-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="搜索工具..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <div className="flex border border-gray-300 rounded-lg overflow-hidden">
              <button
                onClick={() => setViewMode('grid')}
                className={clsx(
                  'px-3 py-2 transition-colors',
                  viewMode === 'grid' ? 'bg-blue-100 text-blue-600' : 'bg-white text-gray-600 hover:bg-gray-50'
                )}
              >
                <Grid3X3 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={clsx(
                  'px-3 py-2 transition-colors',
                  viewMode === 'list' ? 'bg-blue-100 text-blue-600' : 'bg-white text-gray-600 hover:bg-gray-50'
                )}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 工具列表 */}
      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : filteredTools.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 bg-white rounded-xl border border-gray-200">
          <FolderOpen className="w-16 h-16 text-gray-400 mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">暂无工具</h3>
          <p className="text-sm text-gray-500 mb-4">点击"添加工具"来添加工具到工具箱</p>
          <button
            onClick={() => {
              resetForm();
              setEditingTool(null);
              setShowAddModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            添加第一个工具
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredTools.map((tool) => {
            const Icon = getIconComponent(tool.icon);
            return (
              <div
                key={tool.id}
                className="group bg-white rounded-xl border border-gray-200 p-4 hover:shadow-lg hover:border-blue-300 transition-all duration-200"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center text-white shadow-md">
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 group-hover:text-blue-600 transition-colors">
                        {tool.name}
                      </h3>
                      <span className={clsx('inline-block px-2 py-0.5 rounded text-xs font-medium mt-1', getCategoryColor(tool.category))}>
                        {tool.category}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleEdit(tool)}
                      className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(tool.id)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-gray-500 mb-4 line-clamp-2">{tool.description}</p>
                {tool.isExternal ? (
                  <a
                    href={tool.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 w-full px-4 py-2 bg-gray-100 hover:bg-blue-50 text-gray-700 hover:text-blue-600 rounded-lg transition-colors text-sm font-medium"
                  >
                    <ExternalLink className="w-4 h-4" />
                    在新窗口打开
                  </a>
                ) : (
                  <button
                    onClick={() => handleOpenInIframe(tool)}
                    className="flex items-center justify-center gap-2 w-full px-4 py-2 bg-gray-100 hover:bg-blue-50 text-gray-700 hover:text-blue-600 rounded-lg transition-colors text-sm font-medium"
                  >
                    <Globe className="w-4 h-4" />
                    在本系统打开
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredTools.map((tool) => {
            const Icon = getIconComponent(tool.icon);
            return (
              <div
                key={tool.id}
                className="group flex items-center gap-4 bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md hover:border-blue-300 transition-all"
              >
                <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center text-white shadow-md flex-shrink-0">
                  <Icon className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-semibold text-gray-900 group-hover:text-blue-600 transition-colors">
                      {tool.name}
                    </h3>
                    <span className={clsx('inline-block px-2 py-0.5 rounded text-xs font-medium', getCategoryColor(tool.category))}>
                      {tool.category}
                    </span>
                  </div>
                  <p className="text-sm text-gray-500 truncate">{tool.description}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => handleEdit(tool)}
                    className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(tool.id)}
                    className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  {tool.isExternal ? (
                    <a
                      href={tool.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-medium"
                    >
                      <ExternalLink className="w-4 h-4" />
                      新窗口打开
                    </a>
                  ) : (
                    <button
                      onClick={() => handleOpenInIframe(tool)}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-medium"
                    >
                      <Globe className="w-4 h-4" />
                      本系统打开
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 添加/编辑工具模态框 */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">
                {editingTool ? '编辑工具' : '添加新工具'}
              </h2>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setEditingTool(null);
                  resetForm();
                }}
                className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  工具名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="例如：服务器监控"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  描述
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="简要描述工具功能"
                  rows={3}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  工具地址 <span className="text-red-500">*</span>
                </label>
                <input
                  type="url"
                  required
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                  placeholder="http://或https://开头的完整URL"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  支持HTTP/HTTPS协议，可以是内部页面或外部链接
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  选择图标
                </label>
                <div className="grid grid-cols-8 gap-2">
                  {iconOptions.map(({ name, icon: Icon }) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setFormData({ ...formData, icon: name })}
                      className={clsx(
                        'p-2 rounded-lg border-2 transition-all',
                        formData.icon === name
                          ? 'border-blue-500 bg-blue-50'
                          : 'border-gray-200 hover:border-gray-300'
                      )}
                    >
                      <Icon className={clsx(
                        'w-5 h-5 mx-auto',
                        formData.icon === name ? 'text-blue-600' : 'text-gray-600'
                      )} />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  分类
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="系统工具">系统工具</option>
                  <option value="监控告警">监控告警</option>
                  <option value="安全合规">安全合规</option>
                  <option value="网络管理">网络管理</option>
                  <option value="数据库">数据库</option>
                  <option value="自动化">自动化</option>
                  <option value="其他">其他</option>
                </select>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="isExternal"
                  checked={formData.isExternal}
                  onChange={(e) => setFormData({ ...formData, isExternal: e.target.checked })}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <label htmlFor="isExternal" className="text-sm text-gray-700">
                  在新窗口打开（外部链接）
                </label>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingTool(null);
                    resetForm();
                  }}
                  className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  {editingTool ? '保存修改' : '添加工具'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* iframe嵌套显示模态框 */}
      {iframeUrl && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-[1600px] h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50 rounded-t-xl">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-gray-600" />
                <h2 className="text-lg font-semibold text-gray-900">{iframeTitle}</h2>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={iframeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-3 py-2 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors text-sm font-medium"
                >
                  <ExternalLink className="w-4 h-4" />
                  在新窗口打开
                </a>
                <button
                  onClick={closeIframe}
                  className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-hidden bg-gray-100 rounded-b-xl">
              <iframe
                src={iframeUrl}
                title={iframeTitle}
                className="w-full h-full border-0"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
