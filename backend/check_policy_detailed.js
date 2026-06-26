const Database = require('better-sqlite3');

// 连接数据库
const db = new Database('data/app.db');

try {
  // 查询所有 zabbix 相关策略的详细信息
  console.log('=== Zabbix Agent 不可用自动修复策略 ===');
  const policies = db.prepare(
    'SELECT id, name, alert_source, alert_severity, alert_keywords, alert_tags, enabled FROM remediation_policies WHERE name = ?'
  ).all('Zabbix Agent 不可用自动修复');
  
  console.log(`找到 ${policies.length} 个策略:`);
  policies.forEach((p) => {
    console.log(`\n策略 ID: ${p.id}`);
    console.log(`名称: ${p.name}`);
    console.log(`alert_source: ${p.alert_source}`);
    console.log(`alert_severity: ${p.alert_severity}`);
    console.log(`alert_keywords: ${p.alert_keywords}`);
    console.log(`alert_tags: ${p.alert_tags}`);
    console.log(`enabled: ${p.enabled}`);
    
    // 测试关键词匹配
    const alertTitle = 'Zabbix agent is not available';
    const alertText = alertTitle.toLowerCase();
    console.log(`\n测试匹配:`);
    console.log(`告警标题: ${alertTitle}`);
    console.log(`告警文本(小写): ${alertText}`);
    
    if (p.alert_keywords) {
      try {
        const keywords = JSON.parse(p.alert_keywords);
        console.log(`关键词列表: ${keywords.join(', ')}`);
        const matched = keywords.some(kw => alertText.includes(kw.toLowerCase()));
        console.log(`关键词匹配结果: ${matched ? '✅ 匹配' : '❌ 不匹配'}`);
      } catch (e) {
        console.log(`关键词解析失败: ${e.message}`);
      }
    }
    
    if (p.alert_severity) {
      console.log(`告警严重级别: high`);
      console.log(`策略严重级别: ${p.alert_severity}`);
      console.log(`严重级别匹配: ${p.alert_severity === 'high' ? '✅ 匹配' : '❌ 不匹配'}`);
    }
    
    if (p.alert_tags) {
      try {
        const tags = JSON.parse(p.alert_tags);
        console.log(`标签列表: ${tags.join(', ')}`);
        console.log(`告警标签: 无`);
        console.log(`标签匹配: ${tags.length === 0 || tags.includes('__catch_all__') ? '✅ 匹配' : '❌ 需要标签匹配'}`);
      } catch (e) {
        console.log(`标签解析失败: ${e.message}`);
      }
    }
  });
  
} catch (error) {
  console.error('❌ 查询失败:', error.message);
} finally {
  db.close();
}