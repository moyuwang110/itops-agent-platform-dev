/**
 * Zabbix Webhook JavaScript 脚本 (兼容 Zabbix 5.x)
 * 用于将告警发送到 IT运维自动化平台
 *
 * 使用方法：
 * 1. 在 Zabbix 中创建 Webhook 媒介类型
 * 2. 添加参数（见下方参数列表）
 * 3. 将此脚本复制到 Script 字段
 */

var request = new HttpRequest();

// Zabbix 5.x 使用宏变量直接访问参数
// 注意：在 Zabbix 5.x 中，参数值会直接替换脚本中的宏变量
var payload = {
    'TRIGGER': {
        'NAME': '{TRIGGER.NAME}',
        'SEVERITY': '{TRIGGER.SEVERITY}',
        'ID': '{TRIGGER.ID}'
    },
    'HOST': {
        'NAME': '{HOST.NAME}',
        'IP': '{HOST.IP}',
        'ID': '{HOST.ID}'
    },
    'ITEM': {
        'NAME': '{ITEM.NAME}',
        'LASTVALUE': '{ITEM.LASTVALUE}'
    },
    'EVENT': {
        'ID': '{EVENT.ID}',
        'VALUE': '{EVENT.VALUE}',
        'SEVERITY': '{EVENT.SEVERITY}',
        'NSEVERITY': '{EVENT.NSEVERITY}',
        'TIME': '{EVENT.TIME}',
        'DATE': '{EVENT.DATE}',
        'STATUS': '{EVENT.STATUS}',
        'TAGS': '{EVENT.TAGS}',
        'OPDATA': '{EVENT.OPDATA}'
    },
    'severity_name': '{EVENT.SEVERITY}',
    'problem': '{EVENT.VALUE}'
};

// 发送 POST 请求
request.addHeader('Content-Type: application/json');
var response = request.post('{WEBHOOK_URL}', JSON.stringify(payload));

// 检查响应
if (request.getStatus() !== 200) {
    Zabbix.log(3, '[ITOPS Webhook] 发送失败: HTTP ' + request.getStatus());
    Zabbix.log(3, '[ITOPS Webhook] 响应内容: ' + response);
    return '发送失败: HTTP ' + request.getStatus();
}

Zabbix.log(3, '[ITOPS Webhook] 发送成功: ' + response);
return response;