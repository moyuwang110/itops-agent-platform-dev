const Database = require('better-sqlite3');

// 连接数据库
const db = new Database('data/app.db');

try {
  // 查询所有重复的策略
  console.log('=== 查询重复策略 ===');
  const duplicates = db.prepare(`
    SELECT name, COUNT(*) as count 
    FROM remediation_policies 
    GROUP BY name 
    HAVING COUNT(*) > 1
  `).all();
  
  console.log('重复策略:', JSON.stringify(duplicates, null, 2));
  
  // 删除重复的策略（保留第一个）
  for (const dup of duplicates) {
    console.log(`\n处理重复策略: ${dup.name}`);
    
    // 获取所有重复的策略
    const policies = db.prepare(`
      SELECT id, created_at 
      FROM remediation_policies 
      WHERE name = ? 
      ORDER BY created_at
    `).all(dup.name);
    
    console.log(`找到 ${policies.length} 个实例:`);
    policies.forEach((p, i) => {
      console.log(`  ${i + 1}. id: ${p.id}, created_at: ${p.created_at}`);
    });
    
    // 删除除第一个以外的所有策略
    for (let i = 1; i < policies.length; i++) {
      db.prepare('DELETE FROM remediation_policies WHERE id = ?').run(policies[i].id);
      console.log(`  删除: ${policies[i].id}`);
    }
  }
  
  console.log('\n✅ 清理完成');
  
} catch (error) {
  console.error('❌ 清理失败:', error.message);
} finally {
  db.close();
}