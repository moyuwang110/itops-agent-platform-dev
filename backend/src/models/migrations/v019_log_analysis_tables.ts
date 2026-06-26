import { Migration } from './migrationFramework';

export const up = async (db: any): Promise<void> => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS log_analysis_tasks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      device_ids TEXT NOT NULL,
      device_names TEXT NOT NULL,
      schedule TEXT NOT NULL,
      time_range TEXT DEFAULT '24h',
      log_level TEXT DEFAULT '',
      enabled INTEGER DEFAULT 1,
      last_run TEXT,
      last_status TEXT,
      next_run TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS log_analysis_reports (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      task_name TEXT NOT NULL,
      devices TEXT NOT NULL,
      analysis_time TEXT NOT NULL,
      log_count INTEGER NOT NULL,
      summary TEXT NOT NULL,
      findings TEXT NOT NULL,
      recommendations TEXT NOT NULL,
      severity TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES log_analysis_tasks(id) ON DELETE CASCADE
    )
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_log_analysis_reports_task_id ON log_analysis_reports(task_id);
    CREATE INDEX IF NOT EXISTS idx_log_analysis_reports_created_at ON log_analysis_reports(created_at);
  `);
};

export const down = async (db: any): Promise<void> => {
  db.exec('DROP TABLE IF EXISTS log_analysis_reports');
  db.exec('DROP TABLE IF EXISTS log_analysis_tasks');
};

const migration: Migration = {
  id: '20240101000019',
  version: 19,
  name: 'log_analysis_tables',
  description: 'Log analysis scheduler tables: tasks and reports',
  up: async (db: any) => { up(db); },
  down: async (db: any) => { down(db); },
};

export default migration;
