/**
 * Zabbix Webhook 测试脚本
 *
 * 测试 Zabbix 发送的不同格式的数据
 */

// 直接定义函数，避免导入问题
function normalizeSeverity(level: string | number): string {
  if (typeof level === 'number') {
    if (level >= 5) return 'critical';
    if (level >= 4) return 'high';
    if (level >= 3) return 'medium';
    if (level >= 2) return 'low';
    return 'info';
  }
  const map: Record<string, string> = {
    critical: 'critical',
    critical_severity: 'critical',
    disaster: 'critical',
    high: 'high',
    error: 'high',
    warning: 'medium',
    warn: 'medium',
    average: 'medium',
    information: 'low',
    info: 'low',
    low: 'low',
    not_classified: 'info',
  };
  return map[level.toLowerCase()] || 'medium';
}

interface NormalizedAlert {
  external_id?: string;
  source: string;
  severity: string;
  title: string;
  content: string;
  metadata: Record<string, unknown>;
  status: 'firing' | 'resolved';
  host?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  starts_at?: string;
  ends_at?: string;
}

interface AlertAdapterResult {
  alerts: NormalizedAlert[];
  errors: string[];
}

function adaptZabbix(payload: unknown): AlertAdapterResult {
  const errors: string[] = [];
  const alerts: NormalizedAlert[] = [];

  if (!payload || typeof payload !== 'object') {
    errors.push('Invalid payload');
    return { alerts, errors };
  }

  const body = payload as Record<string, unknown>;

  try {
    const triggerObj = body.TRIGGER as Record<string, unknown> | undefined;
    const hostObj = body.HOST as Record<string, unknown> | undefined;
    const eventObj = (body.event as Record<string, unknown>) || (body.EVENT as Record<string, unknown>);
    const itemObj = (body.ITEM as Record<string, unknown>) || (body.item as Record<string, unknown>);

    // 触发器名称
    const trigger = (triggerObj?.NAME as string)
      || (triggerObj?.DESCRIPTION as string)
      || (body.trigger as string)
      || (body.trigger_name as string)
      || (body.TRIGGER_NAME as string)
      || (eventObj?.name as string)
      || (body.name as string);

    if (!trigger) {
      errors.push('Missing trigger name');
      return { alerts, errors };
    }

    // 主机信息
    const host = (hostObj?.NAME as string)
      || (body.host as string)
      || (body.host_name as string)
      || (body.HOST_NAME as string)
      || ((eventObj?.host as Record<string, unknown>)?.name as string)
      || (eventObj?.host as string)
      || 'Unknown';

    // 主机 IP
    const hostIp = (hostObj?.IP as string)
      || (body.host_ip as string)
      || (body.HOST_IP as string)
      || '';

    // 严重级别（支持数字和文本）
    const rawSeverity = (triggerObj?.SEVERITY as string | number)
      || (triggerObj?.PRIORITY as string | number)
      || (body.severity as string | number)
      || (body.severity_name as string)
      || ((eventObj?.severity as string))
      || (body.trigger_severity as string | number)
      || (body.TRIGGER_SEVERITY as string | number)
      || '';

    const severity = normalizeSeverity(rawSeverity);

    // 事件 ID
    const eventId = (eventObj?.ID as string)
      || (eventObj?.id as string)
      || (body.eventid as string)
      || (body.event_id as string)
      || (body.EVENT_ID as string)
      || '';

    // 触发器 ID
    const triggerId = (triggerObj?.ID as string)
      || (body.triggerid as string)
      || (body.trigger_id as string)
      || (body.TRIGGER_ID as string)
      || '';

    // 监控项名称
    const item = (itemObj?.NAME as string)
      || (itemObj?.LASTVALUE as string)
      || (body.item as string)
      || (body.item_name as string)
      || (body.ITEM_NAME as string)
      || '';

    // 监控项值
    const itemValue = (itemObj?.VALUE as string)
      || (itemObj?.LASTVALUE as string)
      || ((body.item as Record<string, unknown>)?.value as string)
      || ((body.item as Record<string, unknown>)?.lastvalue as string)
      || (body.value as string)
      || (body.ITEM_VALUE as string)
      || (body.ITEM_LASTVALUE as string)
      || '';

    // 事件时间
    const eventTime = (eventObj?.TIME as string)
      || (eventObj?.clock as string)
      || (eventObj?.time as string)
      || (body.clock as string)
      || (body.time as string)
      || (body.EVENT_TIME as string)
      || '';

    const eventDate = (eventObj?.DATE as string)
      || (eventObj?.date as string)
      || (body.date as string)
      || (body.EVENT_DATE as string)
      || '';

    // 事件值（0=正常，1=问题）
    const eventValue = (eventObj?.VALUE as string)
      || (eventObj?.value as string)
      || (body.value as string)
      || (body.problem as string)
      || (body.EVENT_VALUE as string)
      || '';

    const isResolved = eventValue === '0' || eventValue === 'OK';
    const content = [
      `Host: ${host}`,
      hostIp ? `IP: ${hostIp}` : '',
      `Trigger: ${trigger}`,
      item ? `Item: ${item}` : '',
      itemValue ? `Value: ${itemValue}` : '',
      eventDate && eventTime ? `Time: ${eventDate} ${eventTime}` : '',
      `Severity: ${severity}`,
    ].filter(Boolean).join('\n');

    alerts.push({
      external_id: eventId ? `zabbix-${eventId}` : undefined,
      source: 'zabbix',
      severity,
      title: `[${severity.toUpperCase()}] ${trigger}`,
      content,
      metadata: {
        zabbix_host: host,
        zabbix_host_ip: hostIp,
        zabbix_trigger_id: triggerId,
        zabbix_event_id: eventId,
        zabbix_item: item,
        zabbix_value: itemValue,
        zabbix_event_time: eventTime,
        raw: body,
      },
      status: isResolved ? 'resolved' : 'firing',
      host,
    });
  } catch (e) {
    errors.push(`Failed to parse Zabbix alert: ${(e as Error).message}`);
  }

  return { alerts, errors };
}

console.log('=== Zabbix Webhook 数据格式测试 ===\n');

// 测试 1：标准嵌套对象格式（Zabbix 官方格式）
const nestedFormat = {
  TRIGGER: {
    NAME: 'CPU 使用率过高',
    SEVERITY: 'high',
    ID: '12345',
    DESCRIPTION: 'CPU 使用率超过 80%'
  },
  HOST: {
    NAME: 'Web Server 01',
    IP: '192.168.1.100',
    ID: '10001'
  },
  ITEM: {
    NAME: 'CPU Usage',
    LASTVALUE: '85',
    ID: '20001'
  },
  EVENT: {
    ID: '30001',
    VALUE: '1',  // 1 = 问题，0 = 正常
    SEVERITY: 'high',
    TIME: '14:30:00',
    DATE: '2024-01-15'
  }
};

console.log('测试 1：标准嵌套对象格式');
console.log(JSON.stringify(nestedFormat, null, 2));
const result1 = adaptZabbix(nestedFormat);
console.log('\n解析结果：');
if (result1.alerts.length > 0) {
  console.log('✅ 成功');
  console.log('标题:', result1.alerts[0].title);
  console.log('来源:', result1.alerts[0].source);
  console.log('严重级别:', result1.alerts[0].severity);
  console.log('内容:', result1.alerts[0].content);
  console.log('状态:', result1.alerts[0].status);
} else {
  console.log('❌ 失败');
  console.log('错误:', result1.errors);
}

console.log('\n---\n');

// 测试 2：扁平键值对格式（旧版 webhook）
const flatFormat = {
  trigger: '内存使用率过高',
  host: 'DB Server 02',
  host_ip: '192.168.1.200',
  item: 'Memory Usage',
  value: '92',
  severity: 'critical',
  eventid: '40001',
  triggerid: '12346'
};

console.log('测试 2：扁平键值对格式');
console.log(JSON.stringify(flatFormat, null, 2));
const result2 = adaptZabbix(flatFormat);
console.log('\n解析结果：');
if (result2.alerts.length > 0) {
  console.log('✅ 成功');
  console.log('标题:', result2.alerts[0].title);
  console.log('来源:', result2.alerts[0].source);
  console.log('严重级别:', result2.alerts[0].severity);
  console.log('内容:', result2.alerts[0].content);
  console.log('状态:', result2.alerts[0].status);
} else {
  console.log('❌ 失败');
  console.log('错误:', result2.errors);
}

console.log('\n---\n');

// 测试 3：混合格式（部分嵌套，部分扁平）
const mixedFormat = {
  TRIGGER: {
    NAME: '磁盘空间不足',
    SEVERITY: 'warning'
  },
  host: 'File Server 03',
  host_ip: '192.168.1.300',
  value: '95',
  EVENT: {
    ID: '50001',
    VALUE: '1'
  }
};

console.log('测试 3：混合格式');
console.log(JSON.stringify(mixedFormat, null, 2));
const result3 = adaptZabbix(mixedFormat);
console.log('\n解析结果：');
if (result3.alerts.length > 0) {
  console.log('✅ 成功');
  console.log('标题:', result3.alerts[0].title);
  console.log('来源:', result3.alerts[0].source);
  console.log('严重级别:', result3.alerts[0].severity);
  console.log('内容:', result3.alerts[0].content);
  console.log('状态:', result3.alerts[0].status);
} else {
  console.log('❌ 失败');
  console.log('错误:', result3.errors);
}

console.log('\n=== 测试完成 ===');
