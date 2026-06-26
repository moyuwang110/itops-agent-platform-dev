/**
 * Zabbix Agent 不可用故障测试脚本
 * 
 * 模拟发送 "Zabbix agent is not available" 告警到 ITOPS 平台
 */

import axios from 'axios';

// 配置
const ITOPS_WEBHOOK_URL = 'http://localhost:3001/api/webhooks/zabbix';
const TEST_HOST_NAME = 'Test-Server-01';
const TEST_HOST_IP = '192.168.1.100';

// Zabbix 发送的告警数据格式
const alertPayload = {
  TRIGGER: {
    NAME: 'Zabbix agent is not available',
    SEVERITY: 'high',
    ID: '12345',
    DESCRIPTION: 'Zabbix agent on host is not responding'
  },
  HOST: {
    NAME: TEST_HOST_NAME,
    IP: TEST_HOST_IP,
    ID: '10001'
  },
  ITEM: {
    NAME: 'Zabbix agent ping',
    LASTVALUE: '0'
  },
  EVENT: {
    ID: '67890',
    VALUE: '1',
    SEVERITY: 'High',
    TIME: '14:30:00',
    DATE: '2024-01-15',
    STATUS: 'Problem'
  },
  severity_name: 'High',
  problem: '1'
};

async function sendTestAlert() {
  console.log('=== Zabbix Agent 不可用故障测试 ===');
  console.log('发送告警数据:', JSON.stringify(alertPayload, null, 2));
  
  try {
    const response = await axios.post(ITOPS_WEBHOOK_URL, alertPayload, {
      headers: {
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });
    
    console.log('\n✅ 告警发送成功!');
    console.log('响应状态:', response.status);
    console.log('响应数据:', JSON.stringify(response.data, null, 2));
    
  } catch (error) {
    console.log('\n❌ 告警发送失败!');
    if (axios.isAxiosError(error)) {
      console.log('错误状态:', error.response?.status);
      console.log('错误信息:', error.response?.data || error.message);
    } else {
      console.log('错误:', error);
    }
  }
}

// 运行测试
sendTestAlert();
