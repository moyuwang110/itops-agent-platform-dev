const Database = require('better-sqlite3');

// 连接数据库
const db = new Database('/app/data/app.db');

try {
  console.log('=== 检查 Zabbix 相关修复策略 ===');
  
  // 查询所有 zabbix 相关策略
  const policies = db.prepare(`
    SELECT name, alert_source, alert_severity, alert_keywords, enabled 
    FROM remediation_policies 
    WHERE alert_source = ? OR alert_source = ? 
    ORDER BY alert_source, alert_severity
  `).all('zabbix', '*');
  
  console.log(`\n找到 ${policies.length} 个策略:`);
  
  policies.forEach((p, i) => {
    console.log(`\n策略 ${i + 1}: ${p.name}`);
    console.log(`  source: ${p.alert_source}`);
    console.log(`  severity: ${p.alert_severity}`);
    console.log(`  keywords: ${p.alert_keywords}`);
    console.log(`  enabled: ${p.enabled}`);
    
    // 测试关键词匹配
    const alertTitle = 'Zabbix agent is not available';
    const alertText = alertTitle.toLowerCase();
    
    if (p.alert_keywords) {
      try {
        const keywords = JSON.parse(p.alert_keywords);
        const matched = keywords.some(kw => alertText.includes(kw.toLowerCase()));
        console.log(`  匹配测试(agent is not available): ${matched ? '✅ 匹配' : '❌ 不匹配'}`);
      } catch (e) {
        console.log(`  关键词解析失败: ${e.message}`);
      }
    }
  });
  
} catch (error) {
  console.error('❌ 查询失败:', error.message);
} finally {
  db.close();
}