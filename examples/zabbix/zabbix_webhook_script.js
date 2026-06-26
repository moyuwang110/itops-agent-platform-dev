/**
 * Zabbix Webhook JavaScript 脚本
 * 用于将告警发送到 IT运维自动化平台
 *
 * 使用方法：
 * 1. 在 Zabbix 中创建 Webhook 媒介类型
 * 2. 添加参数（见下方参数列表）
 * 3. 将此脚本复制到 Script 字段
 */

var request = new HttpRequest();

// 构建告警数据对象（嵌套格式，符合 ITOPS 平台适配器）
var payload = {
    'TRIGGER': {
        'NAME': params.trigger_name,
        'SEVERITY': params.trigger_severity,
        'ID': params.trigger_id
    },
    'HOST': {
        'NAME': params.host_name,
        'IP': params.host_ip,
        'ID': params.host_id
    },
    'ITEM': {
        'NAME': params.item_name,
        'LASTVALUE': params.item_value
    },
    'EVENT': {
        'ID': params.event_id,
        'VALUE': params.event_value,
        'SEVERITY': params.event_severity,
        'NSEVERITY': params.event_nseverity,
        'TIME': params.event_time,
        'DATE': params.event_date,
        'STATUS': params.event_status,
        'TAGS': params.event_tags,
        'OPDATA': params.event_opdata
    },
    'severity_name': params.event_severity,
    'problem': params.event_value
};

// 发送 POST 请求
request.addHeader('Content-Type: application/json');
var response = request.post(params.url, JSON.stringify(payload));

// 检查响应
if (request.getStatus() !== 200) {
    Zabbix.log(3, '[ITOPS Webhook] 发送失败: HTTP ' + request.getStatus());
    Zabbix.log(3, '[ITOPS Webhook] 响应内容: ' + response);
    return '发送失败: HTTP ' + request.getStatus();
}

Zabbix.log(3, '[ITOPS Webhook] 发送成功: ' + response);
return response;