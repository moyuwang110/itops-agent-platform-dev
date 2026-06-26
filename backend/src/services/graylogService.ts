import axios, { AxiosInstance } from 'axios';

interface GraylogResponse {
  total: number;
  page: number;
  per_page: number;
  count: number;
  results: any[];
}

interface GraylogStream {
  id: string;
  title: string;
  description: string;
  matching_type: string;
  disabled: boolean;
  created_at: string;
}

interface GraylogDashboard {
  id: string;
  title: string;
  description: string;
  created_at: string;
}

interface GraylogSystemStats {
  lb_status: string;
  master: boolean;
  version: string;
  started: string;
}

class GraylogService {
  private axiosInstance: AxiosInstance | null = null;
  private apiUrl: string = '';
  private apiToken: string = '';
  private username: string = '';
  private password: string = '';
  private authType: 'token' | 'password' = 'token';
  private connected: boolean = false;
  private lastSync: string = '';

  async init(url: string, credentials: { type: 'token'; token: string } | { type: 'password'; username: string; password: string }): Promise<boolean> {
    try {
      this.apiUrl = url + (url.endsWith('/') ? '' : '/') + 'api';

      if (credentials.type === 'token') {
        this.apiToken = credentials.token;
        this.authType = 'token';
        // Graylog API Token认证：使用token作为Basic Auth的用户名，密码为空
        this.axiosInstance = axios.create({
          baseURL: this.apiUrl,
          headers: {
            'Content-Type': 'application/json',
          },
          auth: {
            username: credentials.token,
            password: '',
          },
        });
      } else {
        this.username = credentials.username;
        this.password = credentials.password;
        this.authType = 'password';
        // 用户名密码认证
        this.axiosInstance = axios.create({
          baseURL: this.apiUrl,
          headers: {
            'Content-Type': 'application/json',
          },
          auth: {
            username: credentials.username,
            password: credentials.password,
          },
        });
      }

      console.log(`[GraylogService] Connecting to: ${this.apiUrl}`);
      console.log(`[GraylogService] Auth type: ${this.authType}`);

      // 验证连接 - 获取系统信息
      const response = await this.axiosInstance.get('/system');
      
      if (response.data && response.data.version) {
        console.log(`[GraylogService] Connected successfully. Version: ${response.data.version}`);
        this.connected = true;
        this.lastSync = new Date().toLocaleString('zh-CN');
        return true;
      }
      
      console.log('[GraylogService] API returned empty result');
      return false;
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        console.error(`[GraylogService] Connection failed - HTTP Status: ${error.response?.status}, Message: ${error.message}`);
        if (error.response?.data) {
          console.error(`[GraylogService] Response data:`, error.response.data);
        }
      } else {
        console.error(`[GraylogService] Connection failed - Error:`, error);
      }
      this.connected = false;
      return false;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  getLastSync(): string {
    return this.lastSync;
  }

  async getSystemStats(): Promise<any> {
    if (!this.axiosInstance) {
      throw new Error('Graylog service not initialized');
    }

    try {
      const response = await this.axiosInstance.get('/system');
      return {
        version: response.data.version,
        lb_status: response.data.lb_status,
        master: response.data.is_leader,
        started: response.data.started_at,
      };
    } catch (error) {
      console.error('[GraylogService] Failed to get system stats:', error);
      throw error;
    }
  }

  async getStreams(): Promise<GraylogStream[]> {
    if (!this.axiosInstance) {
      throw new Error('Graylog service not initialized');
    }

    try {
      const response = await this.axiosInstance.get('/streams');
      
      // Graylog 7.x 返回 { streams: [...] } 或 { total: N, streams: [...] }
      const streams = response.data.streams || [];
      return streams.map((stream: any) => ({
        id: stream.id,
        title: stream.title,
        description: stream.description,
        matching_type: stream.matching_type,
        disabled: stream.disabled,
        created_at: stream.created_at,
      }));
    } catch (error) {
      console.error('[GraylogService] Failed to get streams:', error);
      throw error;
    }
  }

  async getDashboards(): Promise<GraylogDashboard[]> {
    if (!this.axiosInstance) {
      throw new Error('Graylog service not initialized');
    }

    try {
      const response = await this.axiosInstance.get('/dashboards');
      
      // Graylog 7.x 返回 { elements: [...] } 或 { dashboards: [...] }
      const dashboards = response.data.elements || response.data.dashboards || [];
      return dashboards.map((dashboard: any) => ({
        id: dashboard.id,
        title: dashboard.title,
        description: dashboard.description || dashboard.summary,
        created_at: dashboard.created_at,
      }));
    } catch (error) {
      console.error('[GraylogService] Failed to get dashboards:', error);
      throw error;
    }
  }

  private parseTimeRange(from: string): number {
    const match = from.match(/^(\d+)([mhd])$/);
    if (!match) {
      return 300; // 默认5分钟（300秒）
    }
    
    const value = parseInt(match[1]);
    const unit = match[2];
    
    switch (unit) {
      case 'm': // 分钟
        return value * 60;
      case 'h': // 小时
        return value * 60 * 60;
      case 'd': // 天
        return value * 24 * 60 * 60;
      default:
        return 300;
    }
  }

  async searchMessages(query: string, from: string = '5m', limit: number = 100, streamId?: string, source?: string, level?: string, startTime?: string, endTime?: string): Promise<any[]> {
    if (!this.axiosInstance) {
      throw new Error('Graylog service not initialized');
    }

    try {
      let searchQuery = query;
      
      if (streamId) {
        if (query === '*') {
          searchQuery = `streams:"${streamId}"`;
        } else {
          searchQuery = `streams:"${streamId}" AND (${query})`;
        }
      }
      
      if (source) {
        searchQuery = `${searchQuery} AND source:"${source}"`;
      }
      
      if (level) {
        const levels = level.split(',');
        if (levels.length > 1) {
          const levelConditions = levels.map((l: string) => `level:${l.trim()}`).join(' OR ');
          searchQuery = `${searchQuery} AND (${levelConditions})`;
        } else {
          searchQuery = `${searchQuery} AND level:${level}`;
        }
      }
      
      console.log('[GraylogService] Final search query:', searchQuery);
      
      let response;
      
      if (startTime && endTime) {
        const startTimestamp = new Date(startTime).toISOString();
        const endTimestamp = new Date(endTime).toISOString();
        
        response = await this.axiosInstance.get('/search/universal/absolute', {
          params: {
            query: searchQuery,
            from: startTimestamp,
            to: endTimestamp,
            limit: limit,
            offset: 0,
          },
        });
      } else {
        const rangeSeconds = this.parseTimeRange(from);
        
        response = await this.axiosInstance.get('/search/universal/relative', {
          params: {
            query: searchQuery,
            range: rangeSeconds,
            limit: limit,
            offset: 0,
          },
        });
      }
      
      console.log('[GraylogService] Search response keys:', Object.keys(response.data));
      
      let messages = [];
      if (Array.isArray(response.data)) {
        messages = response.data;
      } else if (response.data.messages) {
        messages = response.data.messages;
      }
      
      if (messages.length > 0) {
        console.log('[GraylogService] First message keys:', Object.keys(messages[0]));
      }
      
      return messages.map((m: any) => {
        return m.message || m;
      });
    } catch (error) {
      console.error('[GraylogService] Failed to search messages:', error);
      throw error;
    }
  }

  async getCounts(): Promise<{ streams: number; dashboards: number; alerts: number }> {
    if (!this.axiosInstance) {
      throw new Error('Graylog service not initialized');
    }

    try {
      const [streams, dashboards] = await Promise.all([
        this.getStreams(),
        this.getDashboards(),
      ]);

      return {
        streams: streams.length,
        dashboards: dashboards.length,
        alerts: 0, // Graylog alerts API 需要额外配置
      };
    } catch (error) {
      console.error('[GraylogService] Failed to get counts:', error);
      return {
        streams: 0,
        dashboards: 0,
        alerts: 0,
      };
    }
  }
}

export const graylogService = new GraylogService();
