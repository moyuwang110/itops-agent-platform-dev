import axios, { AxiosInstance } from 'axios';

interface ZabbixResponse<T> {
  jsonrpc: string;
  result: T;
  id: number;
  error?: {
    code: number;
    message: string;
    data: string;
  };
}

interface ZabbixHost {
  hostid: string;
  host: string;
  name: string;
  status: number;
  available: number;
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
}

interface ZabbixHostGroup {
  groupid: string;
  name: string;
}

export class ZabbixService {
  private axiosInstance: AxiosInstance | null = null;
  private apiUrl: string = '';
  private apiToken: string = '';
  private requestId = 0;

  constructor() {}

  async init(url: string, token: string): Promise<boolean> {
    try {
      this.apiUrl = url + (url.endsWith('/') ? '' : '/') + 'api_jsonrpc.php';
      this.apiToken = token;
      
      this.axiosInstance = axios.create({
        baseURL: this.apiUrl,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      console.log(`[ZabbixService] Connecting to: ${this.apiUrl}`);
      console.log(`[ZabbixService] Using API Token: ${token.substring(0, 10)}...`);

      // 验证连接 - 尝试获取主机列表（需要认证）
      const response = await this.axiosInstance.post<ZabbixResponse<ZabbixHost[]>>('', {
        jsonrpc: '2.0',
        method: 'host.get',
        params: {
          output: ['hostid', 'host'],
          limit: 1,
        },
        id: ++this.requestId,
      });

      if (response.data.result) {
        console.log(`[ZabbixService] Connected successfully. Found ${response.data.result.length} host(s)`);
        return true;
      }
      console.log('[ZabbixService] API returned empty result');
      return false;
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        console.error(`[ZabbixService] Connection failed - HTTP Status: ${error.response?.status}, Message: ${error.message}`);
        if (error.response?.data) {
          console.error(`[ZabbixService] Response data:`, error.response.data);
        }
      } else {
        console.error(`[ZabbixService] Connection failed - Error:`, error);
      }
      return false;
    }
  }

  async callApi<T>(method: string, params: Record<string, unknown>): Promise<T | null> {
    if (!this.axiosInstance) {
      return null;
    }

    try {
      const response = await this.axiosInstance.post<ZabbixResponse<T>>('', {
        jsonrpc: '2.0',
        method,
        params,
        id: ++this.requestId,
      });

      if (response.data.error) {
        console.error('ZABBIX API Error:', response.data.error);
        return null;
      }

      return response.data.result;
    } catch (error) {
      console.error('ZABBIX API Call Error:', error);
      return null;
    }
  }

  async getHosts(filter?: Record<string, unknown>): Promise<ZabbixHost[] | null> {
    const params: Record<string, unknown> = {
      output: ['hostid', 'host', 'name', 'status', 'available'],
      monitored_hosts: true,
      selectInterfaces: ['interfaceid', 'ip', 'dns', 'port', 'type'],
    };

    if (filter) {
      params.filter = filter;
    }

    return this.callApi<ZabbixHost[]>('host.get', params);
  }

  async getHostGroups(): Promise<ZabbixHostGroup[] | null> {
    return this.callApi<ZabbixHostGroup[]>('hostgroup.get', {
      output: ['groupid', 'name'],
    });
  }

  async getItems(hostId: string): Promise<ZabbixItem[] | null> {
    return this.callApi<ZabbixItem[]>('item.get', {
      output: ['itemid', 'hostid', 'name', 'key_', 'value_type', 'lastvalue', 'lastclock'],
      hostids: hostId,
      monitored: true,
    });
  }

  async getTriggers(filter?: Record<string, unknown>): Promise<ZabbixTrigger[] | null> {
    const params: Record<string, unknown> = {
      output: ['triggerid', 'description', 'status', 'value', 'priority', 'lastchange'],
      selectHosts: ['hostid', 'host', 'name'],
      monitored: true,
      active: true,
      expandDescription: true,
    };

    if (filter) {
      params.filter = filter;
    }

    return this.callApi<ZabbixTrigger[]>('trigger.get', params);
  }

  async getAlerts(): Promise<{ alertid: string; message: string; clock: string }[] | null> {
    return this.callApi('alert.get', {
      output: ['alertid', 'message', 'clock'],
      limit: 50,
      sortfield: 'clock',
      sortorder: 'DESC',
    });
  }

  async getLatestData(hostId?: string): Promise<{
    itemid: string;
    hostid: string;
    name: string;
    key_: string;
    lastvalue: string;
    lastclock: string;
  }[] | null> {
    const params: Record<string, unknown> = {
      output: ['itemid', 'hostid', 'name', 'key_', 'lastvalue', 'lastclock'],
      history: 0,
    };

    if (hostId) {
      params.hostids = hostId;
    }

    return this.callApi('history.get', params);
  }

  async getStatus(): Promise<{
    hostCount: number;
    activeHostCount: number;
    alertCount: number;
    problemCount: number;
  } | null> {
    try {
      const [hosts, triggers] = await Promise.all([
        this.getHosts(),
        this.getTriggers(),
      ]);

      if (!hosts || !triggers) {
        return null;
      }

      console.log('[ZabbixService] getStatus - hosts count:', hosts.length);
      console.log('[ZabbixService] getStatus - triggers count:', triggers.length);
      if (hosts.length > 0) {
        console.log('[ZabbixService] First host sample:', JSON.stringify(hosts[0]));
      }
      if (triggers.length > 0) {
        console.log('[ZabbixService] First trigger sample:', JSON.stringify(triggers[0]));
      }

      const activeHosts = hosts.filter(h => Number(h.status) === 0);
      const problems = triggers.filter(t => Number(t.value) === 1);

      return {
        hostCount: hosts.length,
        activeHostCount: activeHosts.length,
        alertCount: problems.length,
        problemCount: problems.length,
      };
    } catch {
      return null;
    }
  }

  isAuthenticated(): boolean {
    return !!this.axiosInstance && !!this.apiToken;
  }

  getApiVersion(): Promise<string | null> {
    return this.callApi<string>('apiinfo.version', {});
  }
}

export default new ZabbixService();