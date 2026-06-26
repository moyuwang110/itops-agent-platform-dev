const Database = require('better-sqlite3');

// 连接数据库
const db = new Database('/app/data/app.db');

try {
  console.log('=== 检查策略严重级别配置 ===');
  
  // 查询匹配的策略
  const policies = db.prepare(`
    SELECT name, alert_source, alert_severity, enabled, execution_mode, workflow_id 
    FROM remediation_policies 
    WHERE (alert_source = 'zabbix' OR alert_source = '*') 
      AND enabled = 1
    ORDER BY name
  `).all();
  
  console.log('\n策略列表:');
  console.log('-------------------------------------------------------------------');
  console.log('| 名称 | source | severity | enabled | mode | workflow_id |');
  console.log('-------------------------------------------------------------------');
  
  policies.forEach((p) => {
    console.log(`| ${p.name.padEnd(12)} | ${p.alert_source.padEnd(6)} | ${(p.alert_severity || 'any').padEnd(8)} | ${p.enabled.toString().padEnd(7)} | ${p.execution_mode.padEnd(4)} | ${(p.workflow_id || '').substring(0, 8)}... |`);
  });
  
  console.log('-------------------------------------------------------------------');
  
} catch (error) {
  console.error('❌ 查询失败:', error.message);
} finally {
  db.close();
}