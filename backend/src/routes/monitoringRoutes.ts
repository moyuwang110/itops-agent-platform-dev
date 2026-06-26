import { Router, Request, Response } from 'express';
import db from '../models/database';
import zabbixService from '../services/zabbixService';
import { graylogService } from '../services/graylogService';
import { alertDeviceResolver } from '../services/alertDeviceResolver';
import { generateCompletion } from '../services/llmService';
import { logger } from '../utils/logger';

const router = Router();

// ==================== ZABBIX 配置 ====================

router.get('/zabbix/config', (_req: Request, res: Response) => {
  try {
    const config = db.prepare('SELECT * FROM settings WHERE key LIKE ?').all('ZABBIX_%') as { key: string; value: string }[];
    const configObj: Record<string, string> = {};
    config.forEach((c) => {
      configObj[c.key.replace('ZABBIX_', '').toLowerCase()] = c.value;
    });
    res.json({ success: true, data: configObj });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX config' });
  }
});

router.post('/zabbix/config', async (req: Request, res: Response) => {
  try {
    const { url, token } = req.body;
    
    if (!url) {
      return res.status(400).json({ success: false, error: 'ZABBIX URL is required' });
    }

    if (!token) {
      return res.status(400).json({ success: false, error: 'ZABBIX API Token is required' });
    }

    // 验证连接 - 使用 API Token
    const connected = await zabbixService.init(url, token);
    if (!connected) {
      return res.status(403).json({ success: false, error: 'Failed to authenticate with ZABBIX API Token. Please check your token and try again.' });
    }
    
    const upsertStmt = db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now','localtime'))
      ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = datetime('now','localtime')
    `);
    
    upsertStmt.run('ZABBIX_URL', url, url);
    upsertStmt.run('ZABBIX_TOKEN', token, token);
    
    res.json({ success: true, message: 'ZABBIX config saved and connected successfully' });
  } catch (error) {
    console.error('ZABBIX config save error:', error);
    res.status(500).json({ success: false, error: 'Failed to save ZABBIX config' });
  }
});

router.get('/zabbix/status', async (_req: Request, res: Response) => {
  try {
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_URL');
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_TOKEN');
    
    const url = urlResult ? (urlResult as { value: string }).value : null;
    const token = tokenResult ? (tokenResult as { value: string }).value : null;
    
    if (!url || !token) {
      return res.json({ success: true, data: { connected: false, hostCount: 0, alertCount: 0, lastSync: null } });
    }

    // 尝试获取状态
    try {
      // 如果未初始化，先初始化连接
      if (!zabbixService.isAuthenticated()) {
        await zabbixService.init(url, token);
      }
      
      const status = await zabbixService.getStatus();
      if (status) {
        return res.json({
          success: true,
          data: {
            connected: true,
            hostCount: status.hostCount,
            activeHostCount: status.activeHostCount,
            alertCount: status.alertCount,
            problemCount: status.problemCount,
            lastSync: new Date().toLocaleString('zh-CN'),
          },
        });
      }
    } catch {
      // 如果获取状态失败，尝试重新连接
      const connected = await zabbixService.init(url, token);
      if (connected) {
        const status = await zabbixService.getStatus();
        if (status) {
          return res.json({
            success: true,
            data: {
              connected: true,
              hostCount: status.hostCount,
              activeHostCount: status.activeHostCount,
              alertCount: status.alertCount,
              problemCount: status.problemCount,
              lastSync: new Date().toLocaleString('zh-CN'),
            },
          });
        }
      }
    }

    res.json({
      success: true,
      data: {
        connected: false,
        hostCount: 0,
        alertCount: 0,
        lastSync: null,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX status' });
  }
});

router.get('/zabbix/hosts', async (_req: Request, res: Response) => {
  try {
    // 确保已连接
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_TOKEN');
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_URL');
    
    if (!zabbixService.isAuthenticated() && tokenResult && urlResult) {
      await zabbixService.init(
        (urlResult as { value: string }).value,
        (tokenResult as { value: string }).value
      );
    }
    
    const hosts = await zabbixService.getHosts();
    if (hosts) {
      res.json({ success: true, data: hosts });
    } else {
      res.json({ success: true, data: [] });
    }
  } catch (error) {
    console.error('ZABBIX hosts error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX hosts' });
  }
});

router.get('/zabbix/hosts/:hostId/items', async (req: Request, res: Response) => {
  try {
    const { hostId } = req.params;
    
    // 确保已连接
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_TOKEN');
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_URL');
    
    if (!zabbixService.isAuthenticated() && tokenResult && urlResult) {
      await zabbixService.init(
        (urlResult as { value: string }).value,
        (tokenResult as { value: string }).value
      );
    }
    
    const items = await zabbixService.getItems(hostId);
    if (items) {
      res.json({ success: true, data: items });
    } else {
      res.json({ success: true, data: [] });
    }
  } catch (error) {
    console.error('ZABBIX items error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX items' });
  }
});

router.get('/zabbix/triggers', async (_req: Request, res: Response) => {
  try {
    // 确保已连接
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_TOKEN');
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_URL');
    
    if (!zabbixService.isAuthenticated() && tokenResult && urlResult) {
      await zabbixService.init(
        (urlResult as { value: string }).value,
        (tokenResult as { value: string }).value
      );
    }
    
    const triggers = await zabbixService.getTriggers();
    if (triggers) {
      res.json({ success: true, data: triggers });
    } else {
      res.json({ success: true, data: [] });
    }
  } catch (error) {
    console.error('ZABBIX triggers error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX triggers' });
  }
});

router.get('/zabbix/alerts', async (_req: Request, res: Response) => {
  try {
    // 确保已连接
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_TOKEN');
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_URL');
    
    if (!zabbixService.isAuthenticated() && tokenResult && urlResult) {
      await zabbixService.init(
        (urlResult as { value: string }).value,
        (tokenResult as { value: string }).value
      );
    }
    
    const alerts = await zabbixService.getAlerts();
    if (alerts) {
      res.json({ success: true, data: alerts });
    } else {
      res.json({ success: true, data: [] });
    }
  } catch (error) {
    console.error('ZABBIX alerts error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX alerts' });
  }
});

router.get('/zabbix/hostgroups', async (_req: Request, res: Response) => {
  try {
    // 确保已连接
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_TOKEN');
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_URL');
    
    if (!zabbixService.isAuthenticated() && tokenResult && urlResult) {
      await zabbixService.init(
        (urlResult as { value: string }).value,
        (tokenResult as { value: string }).value
      );
    }
    
    const groups = await zabbixService.getHostGroups();
    if (groups) {
      res.json({ success: true, data: groups });
    } else {
      res.json({ success: true, data: [] });
    }
  } catch (error) {
    console.error('ZABBIX hostgroups error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX host groups' });
  }
});

router.get('/zabbix/version', async (_req: Request, res: Response) => {
  try {
    // 确保已连接
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_TOKEN');
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('ZABBIX_URL');
    
    if (!zabbixService.isAuthenticated() && tokenResult && urlResult) {
      await zabbixService.init(
        (urlResult as { value: string }).value,
        (tokenResult as { value: string }).value
      );
    }
    
    const version = await zabbixService.getApiVersion();
    if (version) {
      res.json({ success: true, data: { version } });
    } else {
      res.json({ success: true, data: { version: 'unknown' } });
    }
  } catch (error) {
    console.error('ZABBIX version error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch ZABBIX version' });
  }
});

// ==================== Grafana 配置 ====================

router.get('/grafana/config', (_req: Request, res: Response) => {
  try {
    const config = db.prepare('SELECT * FROM settings WHERE key LIKE ?').all('GRAFANA_%') as { key: string; value: string }[];
    const configObj: Record<string, string> = {};
    config.forEach((c) => {
      configObj[c.key.replace('GRAFANA_', '').toLowerCase()] = c.value;
    });
    res.json({ success: true, data: configObj });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch Grafana config' });
  }
});

router.post('/grafana/config', (req: Request, res: Response) => {
  try {
    const { url, dashboardPath } = req.body;
    
    if (!url) {
      return res.status(400).json({ success: false, error: 'Grafana URL is required' });
    }
    
    const upsertStmt = db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now','localtime'))
      ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = datetime('now','localtime')
    `);
    
    upsertStmt.run('GRAFANA_URL', url, url);
    if (dashboardPath) {
      upsertStmt.run('GRAFANA_DASHBOARD_PATH', dashboardPath, dashboardPath);
    }
    
    res.json({ success: true, message: 'Grafana config saved' });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to save Grafana config' });
  }
});

router.get('/grafana/status', (_req: Request, res: Response) => {
  try {
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAFANA_URL');
    const url = urlResult ? (urlResult as { value: string }).value : null;
    
    if (!url) {
      return res.json({ success: true, data: { connected: false, panelCount: 0, datasourceCount: 0, lastSync: null } });
    }
    
    res.json({
      success: true,
      data: {
        connected: true,
        panelCount: 0,
        datasourceCount: 0,
        lastSync: new Date().toLocaleString('zh-CN'),
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch Grafana status' });
  }
});

// ==================== Graylog 配置 ====================

router.get('/graylog/config', (_req: Request, res: Response) => {
  try {
    const config = db.prepare('SELECT * FROM settings WHERE key LIKE ?').all('GRAYLOG_%') as { key: string; value: string }[];
    const configObj: Record<string, string> = {};
    config.forEach((c) => {
      configObj[c.key.replace('GRAYLOG_', '').toLowerCase()] = c.value;
    });
    res.json({ success: true, data: configObj });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch Graylog config' });
  }
});

router.post('/graylog/config', async (req: Request, res: Response) => {
  try {
    const { url, token, username, password, authType } = req.body;
    
    if (!url) {
      return res.status(400).json({ success: false, error: 'Graylog URL is required' });
    }

    // 验证连接
    let connected: boolean;
    let errorMessage = 'Failed to connect to Graylog';
    
    try {
      if (authType === 'password' && username && password) {
        connected = await graylogService.init(url, { type: 'password', username, password });
        if (!connected) {
          errorMessage = 'Failed to authenticate with Graylog. Please check username and password.';
        }
      } else if (authType === 'token' && token) {
        connected = await graylogService.init(url, { type: 'token', token });
        if (!connected) {
          errorMessage = 'Failed to authenticate with Graylog. Please check API token.';
        }
      } else {
        return res.status(400).json({ success: false, error: 'Please provide either username/password or API token' });
      }
    } catch (error: any) {
      console.error('Graylog connection error:', error);
      if (error.message && error.message.includes('Invalid URL')) {
        errorMessage = `Invalid Graylog URL format. Please check if the URL "${url}" is correct.`;
      } else if (error.code === 'ECONNREFUSED') {
        errorMessage = 'Cannot connect to Graylog server. Please check if the server is running and the URL is correct.';
      } else if (error.response?.status === 401) {
        errorMessage = 'Authentication failed. Please check username and password.';
      } else if (error.response?.status === 403) {
        errorMessage = 'Access denied. Please check if you have permission to access Graylog API.';
      } else {
        errorMessage = `Connection error: ${error.message || 'Unknown error'}`;
      }
      return res.status(403).json({ success: false, error: errorMessage });
    }
    
    if (!connected) {
      return res.status(403).json({ success: false, error: errorMessage });
    }
    
    const upsertStmt = db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now','localtime'))
      ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = datetime('now','localtime')
    `);
    
    upsertStmt.run('GRAYLOG_URL', url, url);
    upsertStmt.run('GRAYLOG_AUTH_TYPE', authType, authType);
    
    if (authType === 'password') {
      upsertStmt.run('GRAYLOG_USERNAME', username, username);
      upsertStmt.run('GRAYLOG_PASSWORD', password, password);
      upsertStmt.run('GRAYLOG_TOKEN', '', '');
    } else {
      upsertStmt.run('GRAYLOG_TOKEN', token, token);
      upsertStmt.run('GRAYLOG_USERNAME', '', '');
      upsertStmt.run('GRAYLOG_PASSWORD', '', '');
    }
    
    res.json({ success: true, message: 'Graylog config saved and connected successfully' });
  } catch (error) {
    console.error('Graylog config save error:', error);
    res.status(500).json({ success: false, error: 'Failed to save Graylog config' });
  }
});

router.get('/graylog/status', async (_req: Request, res: Response) => {
  try {
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_URL');
    const authTypeResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_AUTH_TYPE');
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_TOKEN');
    const usernameResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_USERNAME');
    const passwordResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_PASSWORD');
    
    const url = urlResult ? (urlResult as { value: string }).value : null;
    const authType = authTypeResult ? (authTypeResult as { value: string }).value : 'token';
    const token = tokenResult ? (tokenResult as { value: string }).value : null;
    const username = usernameResult ? (usernameResult as { value: string }).value : null;
    const password = passwordResult ? (passwordResult as { value: string }).value : null;
    
    if (!url || (!token && (!username || !password))) {
      return res.json({ success: true, data: { connected: false, streams: 0, dashboards: 0, alerts: 0, lastSync: null } });
    }

    // 尝试获取状态
    try {
      if (!graylogService.isConnected()) {
        if (authType === 'password' && username && password) {
          await graylogService.init(url, { type: 'password', username, password });
        } else if (authType === 'token' && token) {
          await graylogService.init(url, { type: 'token', token });
        }
      }
      
      const counts = await graylogService.getCounts();
      return res.json({
        success: true,
        data: {
          connected: true,
          streams: counts.streams,
          dashboards: counts.dashboards,
          alerts: counts.alerts,
          lastSync: graylogService.getLastSync(),
        },
      });
    } catch {
      // 如果获取状态失败，尝试重新连接
      let connected = false;
      if (authType === 'password' && username && password) {
        connected = await graylogService.init(url, { type: 'password', username, password });
      } else if (authType === 'token' && token) {
        connected = await graylogService.init(url, { type: 'token', token });
      }
      
      if (connected) {
        const counts = await graylogService.getCounts();
        return res.json({
          success: true,
          data: {
            connected: true,
            streams: counts.streams,
            dashboards: counts.dashboards,
            alerts: counts.alerts,
            lastSync: graylogService.getLastSync(),
          },
        });
      }
    }

    res.json({
      success: true,
      data: {
        connected: false,
        streams: 0,
        dashboards: 0,
        alerts: 0,
        lastSync: null,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch Graylog status' });
  }
});

router.get('/graylog/streams', async (_req: Request, res: Response) => {
  try {
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_URL');
    const authTypeResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_AUTH_TYPE');
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_TOKEN');
    const usernameResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_USERNAME');
    const passwordResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_PASSWORD');
    
    const url = urlResult ? (urlResult as { value: string }).value : null;
    const authType = authTypeResult ? (authTypeResult as { value: string }).value : 'token';
    const token = tokenResult ? (tokenResult as { value: string }).value : null;
    const username = usernameResult ? (usernameResult as { value: string }).value : null;
    const password = passwordResult ? (passwordResult as { value: string }).value : null;
    
    if (!url || (!token && (!username || !password))) {
      return res.json({ success: true, data: [] });
    }

    if (!graylogService.isConnected()) {
      if (authType === 'password' && username && password) {
        await graylogService.init(url, { type: 'password', username, password });
      } else if (authType === 'token' && token) {
        await graylogService.init(url, { type: 'token', token });
      }
    }
    
    const streams = await graylogService.getStreams();
    res.json({ success: true, data: streams });
  } catch (error) {
    console.error('Graylog streams error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch Graylog streams' });
  }
});

router.get('/graylog/dashboards', async (_req: Request, res: Response) => {
  try {
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_URL');
    const authTypeResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_AUTH_TYPE');
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_TOKEN');
    const usernameResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_USERNAME');
    const passwordResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_PASSWORD');
    
    const url = urlResult ? (urlResult as { value: string }).value : null;
    const authType = authTypeResult ? (authTypeResult as { value: string }).value : 'token';
    const token = tokenResult ? (tokenResult as { value: string }).value : null;
    const username = usernameResult ? (usernameResult as { value: string }).value : null;
    const password = passwordResult ? (passwordResult as { value: string }).value : null;
    
    if (!url || (!token && (!username || !password))) {
      return res.json({ success: true, data: [] });
    }

    if (!graylogService.isConnected()) {
      if (authType === 'password' && username && password) {
        await graylogService.init(url, { type: 'password', username, password });
      } else if (authType === 'token' && token) {
        await graylogService.init(url, { type: 'token', token });
      }
    }
    
    const dashboards = await graylogService.getDashboards();
    res.json({ success: true, data: dashboards });
  } catch (error) {
    console.error('Graylog dashboards error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch Graylog dashboards' });
  }
});

router.get('/graylog/system', async (_req: Request, res: Response) => {
  try {
    const urlResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_URL');
    const authTypeResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_AUTH_TYPE');
    const tokenResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_TOKEN');
    const usernameResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_USERNAME');
    const passwordResult = db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_PASSWORD');
    
    const url = urlResult ? (urlResult as { value: string }).value : null;
    const authType = authTypeResult ? (authTypeResult as { value: string }).value : 'token';
    const token = tokenResult ? (tokenResult as { value: string }).value : null;
    const username = usernameResult ? (usernameResult as { value: string }).value : null;
    const password = passwordResult ? (passwordResult as { value: string }).value : null;
    
    if (!url || (!token && (!username || !password))) {
      return res.json({ success: true, data: {} });
    }

    if (!graylogService.isConnected()) {
      if (authType === 'password' && username && password) {
        await graylogService.init(url, { type: 'password', username, password });
      } else if (authType === 'token' && token) {
        await graylogService.init(url, { type: 'token', token });
      }
    }
    
    const stats = await graylogService.getSystemStats();
    res.json({ success: true, data: stats });
  } catch (error) {
    console.error('Graylog system error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch Graylog system info' });
  }
});

router.get('/graylog/search', async (req: Request, res: Response) => {
  try {
    const { value: url } = (db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_URL') as { value: string }) || {};
    const { value: authType } = (db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_AUTH_TYPE') as { value: string }) || { value: 'password' };
    const { value: token } = (db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_TOKEN') as { value: string }) || { value: '' };
    const { value: username } = (db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_USERNAME') as { value: string }) || { value: '' };
    const { value: password } = (db.prepare('SELECT value FROM settings WHERE key = ?').get('GRAYLOG_PASSWORD') as { value: string }) || { value: '' };

    if (!url || (!token && (!username || !password))) {
      return res.json({ success: true, data: [] });
    }

    if (!graylogService.isConnected()) {
      if (authType === 'password' && username && password) {
        await graylogService.init(url, { type: 'password', username, password });
      } else if (authType === 'token' && token) {
        await graylogService.init(url, { type: 'token', token });
      }
    }

    const query = req.query.query as string || '*';
    const timerange = req.query.timerange as string || '5m';
    const limit = parseInt(req.query.limit as string) || 100;
    const streamId = req.query.streamId as string || undefined;
    const source = req.query.source as string || undefined;
    const level = req.query.level as string || undefined;
    const startTime = req.query.startTime as string || undefined;
    const endTime = req.query.endTime as string || undefined;

    const messages = await graylogService.searchMessages(query, timerange, limit, streamId, source, level, startTime, endTime);
    res.json({ success: true, data: messages });
  } catch (error) {
    console.error('Graylog search error:', error);
    res.status(500).json({ success: false, error: 'Failed to search Graylog messages' });
  }
});

// ==================== 告警关联接口 ====================

router.get('/graylog/alert/:alertId/host', (req: Request, res: Response) => {
  try {
    const { alertId } = req.params;

    if (!alertId) {
      return res.status(400).json({ success: false, error: 'alertId is required' });
    }

    // 获取告警信息
    const alert = db.prepare('SELECT id, title, content, severity, source FROM alerts WHERE id = ?').get(alertId) as {
      id: string;
      title: string;
      content: string;
      severity: string;
      source: string;
    } | undefined;

    if (!alert) {
      return res.status(404).json({ success: false, error: 'Alert not found' });
    }

    // 获取告警关联的设备信息
    const deviceInfo = alertDeviceResolver.getDeviceForAlert(alertId);

    // 如果没有自动关联，尝试从告警内容中解析主机信息
    let hostname: string | undefined;
    let ipAddress: string | undefined;

    if (!deviceInfo) {
      // 尝试从标题或内容中提取主机名
      const hostnameMatch = (alert.title + ' ' + alert.content).match(/hostname[:\s]+([^\s,;]+)/i);
      if (hostnameMatch) {
        hostname = hostnameMatch[1];
      }

      // 尝试从内容中提取 IP 地址
      const ipMatch = (alert.title + ' ' + alert.content).match(/\b((?:\d{1,3}\.){3}\d{1,3})\b/);
      if (ipMatch) {
        ipAddress = ipMatch[1];
      }
    }

    res.json({
      success: true,
      data: {
        alert,
        device: deviceInfo,
        extracted: {
          hostname,
          ipAddress,
        },
      },
    });
  } catch (error) {
    console.error('Graylog alert host error:', error);
    res.status(500).json({ success: false, error: 'Failed to get alert host info' });
  }
});

// ==================== AI 日志分析接口 ====================

router.post('/graylog/ai/analyze', async (req: Request, res: Response) => {
  try {
    const { alertTitle, alertContent, deviceHostname, severity, timeRange } = req.body;

    if (!alertTitle && !alertContent) {
      return res.status(400).json({ success: false, error: 'alertTitle or alertContent is required' });
    }

    const systemPrompt = `你是一个 Graylog 日志查询专家。你的任务是根据告警信息生成准确的 Graylog 查询语句。

Graylog 查询语法：
- 字段匹配：field:value（如 source:web-server, level:3）
- 通配符：source:web-* 匹配前缀
- 模糊匹配：message:*error* 包含关键词
- 逻辑运算符：AND, OR, NOT
- 时间范围：5m（5分钟）, 1h（1小时）, 6h（6小时）, 24h（24小时）, 7d（7天）

常用字段：
- source: 日志来源/主机名
- level: 日志级别（0-7，3=ERROR, 4=WARNING）
- message: 消息内容
- host: 主机名
- timestamp: 时间戳

请根据告警信息，生成一个最优的 Graylog 查询语句，只返回查询语句本身，不要解释。`;

    const userInput = `告警标题: ${alertTitle || '无'}
告警内容: ${alertContent || '无'}
关联主机: ${deviceHostname || '未知'}
告警级别: ${severity || '未知'}
建议时间范围: ${timeRange || '1h'}

请生成一个 Graylog 查询语句来查找与此告警相关的日志。`;

    const query = await generateCompletion(userInput, systemPrompt, 0.3);

    res.json({
      success: true,
      data: {
        query: query.trim(),
        suggestion: `基于告警"${alertTitle || alertContent?.substring(0, 50)}"生成的查询建议`,
      },
    });
  } catch (error) {
    console.error('Graylog AI analyze error:', error);
    res.status(500).json({ success: false, error: 'Failed to analyze with AI' });
  }
});

router.post('/graylog/ai/summarize', async (req: Request, res: Response) => {
  try {
    const { logs, alertTitle, alertContent, agentId } = req.body;

    if (!logs || !Array.isArray(logs) || logs.length === 0) {
      return res.status(400).json({ success: false, error: 'logs array is required' });
    }

    const systemPrompt = `你是一个日志分析专家。请分析以下日志内容，提供：
1. 问题总结（发生了什么）
2. 关键错误和异常
3. 可能的原因分析
4. 建议的处理步骤

请用简洁的中文回答，使用结构化格式。`;

    // 格式化日志内容
    const formattedLogs = logs.map((log: any, index: number) => {
      const timestamp = log.timestamp || log.gl2_receive_timestamp || 'N/A';
      const source = log.source || log.host || log.gl2_source || 'N/A';
      const level = log.level || log.severity || 'INFO';
      const message = typeof log.message === 'string' ? log.message : typeof log.msg === 'string' ? log.msg : JSON.stringify(log.msg || log);
      return `[${index + 1}] [${timestamp}] [${source}] [${level}] ${message}`;
    }).join('\n');

    const contextInfo = alertTitle || alertContent ? `\n关联告警信息:\n标题: ${alertTitle || '无'}\n内容: ${alertContent || '无'}` : '';

    const userInput = `请分析以下日志：\n\n${formattedLogs}${contextInfo}`;

    let summary: string;
    
    if (agentId) {
      // 通过指定的 Agent 执行分析
      try {
        const agentRow = db.prepare('SELECT * FROM agents WHERE id = ?').get(agentId);
        
        if (agentRow) {
          const agent = agentRow as { id: string; name: string; enabled: number };
          if (agent.enabled === 1) {
            // 调用 Agent 执行分析
            logger.info(`Executing log analysis through agent: ${agent.name} (${agent.id})`);
            
            const agentResult = await generateCompletion(userInput, systemPrompt, 0.3);
            summary = `[通过 Agent ${agent.name} 分析]\n\n${agentResult}`;
          } else {
            logger.warn(`Agent ${agentId} is not enabled, falling back to default LLM`);
            summary = await generateCompletion(userInput, systemPrompt, 0.3);
          }
        } else {
          logger.warn(`Agent ${agentId} not found, falling back to default LLM`);
          summary = await generateCompletion(userInput, systemPrompt, 0.3);
        }
      } catch (error) {
        logger.warn(`Failed to execute agent ${agentId}, falling back to default LLM:`, error);
        summary = await generateCompletion(userInput, systemPrompt, 0.3);
      }
    } else {
      // 使用默认的 LLM 服务
      summary = await generateCompletion(userInput, systemPrompt, 0.3);
    }

    res.json({
      success: true,
      data: {
        summary,
        logCount: logs.length,
      },
    });
  } catch (error) {
    console.error('Graylog AI summarize error:', error);
    res.status(500).json({ success: false, error: 'Failed to summarize with AI' });
  }
});

export default router;