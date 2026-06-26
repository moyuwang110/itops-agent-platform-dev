const Database = require('better-sqlite3');

// 连接数据库
const db = new Database('/app/data/app.db');

try {
  console.log('=== 检查工作流配置 ===');
  
  // 查询工作流
  const workflows = db.prepare(`
    SELECT id, name, enabled FROM workflows ORDER BY name
  `).all();
  
  console.log(`\n找到 ${workflows.length} 个工作流:`);
  
  workflows.forEach((w) => {
    console.log(`  ${w.id.substring(0, 8)}... - ${w.name} (enabled: ${w.enabled})`);
  });
  
  // 检查策略关联的工作流是否存在
  console.log('\n=== 检查策略关联的工作流 ===');
  
  const policies = db.prepare(`
    SELECT p.name as policy_name, p.workflow_id, w.name as workflow_name, w.enabled as workflow_enabled
    FROM remediation_policies p
    LEFT JOIN workflows w ON p.workflow_id = w.id
    WHERE p.alert_source = 'zabbix' AND p.enabled = 1
    ORDER BY p.name
  `).all();
  
  console.log('\n策略 -> 工作流映射:');
  policies.forEach((p) => {
    if (p.workflow_name) {
      console.log(`  ✅ ${p.policy_name} -> ${p.workflow_name} (enabled: ${p.workflow_enabled})`);
    } else {
      console.log(`  ❌ ${p.policy_name} -> 工作流不存在! (workflow_id: ${p.workflow_id})`);
    }
  });
  
} catch (error) {
  console.error('❌ 查询失败:', error.message);
} finally {
  db.close();
}