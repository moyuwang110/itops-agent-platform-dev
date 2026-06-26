import { Migration } from './migrationFramework';

export const up = async (db: any): Promise<void> => {
  // 创建工具箱表
  db.exec(`
    CREATE TABLE IF NOT EXISTS toolbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      icon TEXT DEFAULT 'Wrench',
      url TEXT NOT NULL,
      category TEXT DEFAULT '其他',
      isExternal INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      updated_at TEXT DEFAULT (datetime('now','localtime'))
    )
  `);

  // 创建索引
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_toolbox_category ON toolbox(category);
    CREATE INDEX IF NOT EXISTS idx_toolbox_created_at ON toolbox(created_at);
  `);
};

export const down = async (db: any): Promise<void> => {
  db.exec('DROP TABLE IF EXISTS toolbox');
};

const migration: Migration = {
  id: '20240101000018',
  version: 18,
  name: 'toolbox_table',
  description: 'Create toolbox table for storing custom tools and web pages',
  up: async (db: any) => { up(db); },
  down: async (db: any) => { down(db); },
};

export default migration;
