/**
 * Zabbix Webhook JavaScript 脚本 (Zabbix 7.x)
 * 用于将告警发送到 IT运维自动化平台
 */

var request = new HttpRequest();

// 构建告警数据对象
var payload = {};

// 触发器信息
payload.TRIGGER = {
    NAME: params.TRIGGER_NAME || '{TRIGGER.NAME}',
    SEVERITY: params.TRIGGER_SEVERITY || '{TRIGGER.SEVERITY}',
    ID: params.TRIGGER_ID || '{TRIGGER.ID}'
};

// 主机信息
payload.HOST = {
    NAME: params.HOST_NAME || '{HOST.NAME}',
    IP: params.HOST_IP || '{HOST.IP}',
    ID: params.HOST_ID || '{HOST.ID}'
};

// 监控项信息
payload.ITEM = {
    NAME: params.ITEM_NAME || '{ITEM.NAME}',
    LASTVALUE: params.ITEM_VALUE || '{ITEM.LASTVALUE}'
};

// 事件信息
payload.EVENT = {
    ID: params.EVENT_ID || '{EVENT.ID}',
    VALUE: params.EVENT_VALUE || '{EVENT.VALUE}',
    SEVERITY: params.EVENT_SEVERITY || '{EVENT.SEVERITY}',
    TIME: params.EVENT_TIME || '{EVENT.TIME}',
    DATE: params.EVENT_DATE || '{EVENT.DATE}'
};

// 附加信息
payload.severity_name = params.EVENT_SEVERITY || '{EVENT.SEVERITY}';
payload.problem = params.EVENT_VALUE || '{EVENT.VALUE}';

// 获取 URL
var url = params.WEBHOOK_URL || 'http://your-server:3001/api/webhooks/zabbix';

// 发送请求
request.addHeader('Content-Type: application/json');
var response = request.post(url, JSON.stringify(payload));

// 检查响应
if (request.getStatus() !== 200) {
    Zabbix.log(3, '[ITOPS Webhook] 发送失败: HTTP ' + request.getStatus());
    Zabbix.log(3, '[ITOPS Webhook] 响应内容: ' + response);
    return '发送失败: HTTP ' + request.getStatus();
}

Zabbix.log(3, '[ITOPS Webhook] 发送成功: ' + response);
return response;