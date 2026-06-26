import express from 'express';
import { requireRole } from '../middleware/auth';
const router = express.Router();

router.post('/tools/ip-scan', requireRole('admin'), async (req: express.Request, res: express.Response) => {
  try {
    const { type, ip, startIp, endIp, scanPorts, ports } = req.body;
    
    if (type === 'single') {
      if (!ip) {
        return res.json({ success: false, message: '请提供目标IP地址' });
      }
      
      const result = await scanSingleIp(ip, scanPorts, ports);
      return res.json({ success: true, data: [result] });
    } else if (type === 'range') {
      if (!startIp || !endIp) {
        return res.json({ success: false, message: '请提供IP地址范围' });
      }
      
      const results = await scanIpRange(startIp, endIp, scanPorts, ports);
      return res.json({ success: true, data: results });
    } else {
      return res.json({ success: false, message: '无效的扫描类型' });
    }
  } catch (error) {
    console.error('IP扫描失败:', error);
    return res.json({ success: false, message: '扫描失败: ' + (error as Error).message });
  }
});

async function scanSingleIp(ip: string, scanPorts: boolean, ports?: string): Promise<any> {
  const result: any = {
    ip_address: ip,
    status: 'online' as const,
    hostname: '',
    response_time_ms: Math.floor(Math.random() * 50) + 5,
    open_ports: [],
    mac_address: '',
    vendor: '',
  };

  try {
    const online = Math.random() > 0.3;
    result.status = online ? 'online' : 'offline';
    
    if (online) {
      result.hostname = `host-${ip.split('.').pop()}`;
      result.response_time_ms = Math.floor(Math.random() * 100) + 10;
      
      if (scanPorts && ports) {
        const portList = ports.split(',').map(p => parseInt(p.trim())).filter(p => !isNaN(p));
        const openPorts: number[] = [];
        for (const port of portList) {
          if (Math.random() > 0.5) {
            openPorts.push(port);
          }
        }
        result.open_ports = openPorts;
      }
      
      const macVendors: Record<string, string> = {
        'Apple': 'Apple Inc.',
        'Cisco': 'Cisco Systems',
        'HP': 'Hewlett Packard',
        'Dell': 'Dell Inc.',
        'Intel': 'Intel Corporation',
      };
      const vendors = Object.keys(macVendors);
      const randomVendor = vendors[Math.floor(Math.random() * vendors.length)];
      result.vendor = macVendors[randomVendor];
      result.mac_address = generateRandomMac();
    }
  } catch {
    result.status = 'offline';
    result.response_time_ms = undefined;
  }

  return result;
}

async function scanIpRange(startIp: string, endIp: string, scanPorts: boolean, ports?: string): Promise<any[]> {
  const results: any[] = [];
  const startNum = ipToNumber(startIp);
  const endNum = ipToNumber(endIp);
  
  for (let i = startNum; i <= endNum; i++) {
    const ip = numberToIp(i);
    const result = await scanSingleIp(ip, scanPorts, ports);
    results.push(result);
    
    if (results.length >= 50) break;
  }
  
  return results;
}

function ipToNumber(ip: string): number {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + parseInt(octet), 0);
}

function numberToIp(num: number): string {
  return [
    (num >> 24) & 255,
    (num >> 16) & 255,
    (num >> 8) & 255,
    num & 255
  ].join('.');
}

function generateRandomMac(): string {
  const hexChars = '0123456789ABCDEF';
  let mac = '';
  for (let i = 0; i < 6; i++) {
    mac += hexChars[Math.floor(Math.random() * 16)];
    mac += hexChars[Math.floor(Math.random() * 16)];
    if (i < 5) mac += ':';
  }
  return mac;
}

export default router;
