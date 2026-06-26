const Database = require('better-sqlite3');

// 连接数据库
const db = new Database('data/app.db');

try {
  // 修改策略，移除标签要求
  const result = db.prepare(
    'UPDATE remediation_policies SET alert_tags = NULL WHERE name = ?'
  ).run('Zabbix Agent 不可用自动修复');
  
  if (result.changes > 0) {
    console.log('✅ 成功移除策略的标签要求');
    
    // 验证修改
    const policy = db.prepare(
      'SELECT name, alert_tags FROM remediation_policies WHERE name = ?'
    ).get('Zabbix Agent 不可用自动修复');
    
    console.log('策略状态:', JSON.stringify(policy, null, 2));
  } else {
    console.log('❌ 未找到策略或无需修改');
  }
  
} catch (error) {
  console.error('❌ 修改失败:', error.message);
} finally {
  db.close();
}