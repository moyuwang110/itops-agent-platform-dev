const Database = require('better-sqlite3');

// 连接数据库
const db = new Database('data/app.db');

try {
  // 修改密码必须更改标志
  const result = db.prepare(
    'UPDATE users SET password_must_change = 0 WHERE username = ?'
  ).run('admin');
  
  if (result.changes > 0) {
    console.log('✅ 成功禁用密码修改要求');
  } else {
    console.log('❌ 未找到用户或无需修改');
  }
  
  // 验证修改
  const user = db.prepare(
    'SELECT username, password_must_change FROM users WHERE username = ?'
  ).get('admin');
  
  console.log('用户状态:', JSON.stringify(user, null, 2));
  
} catch (error) {
  console.error('❌ 修改失败:', error.message);
} finally {
  db.close();
}