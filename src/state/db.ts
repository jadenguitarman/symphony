export const stateSchemaSql = `
CREATE TABLE IF NOT EXISTS task_runs (
  id TEXT PRIMARY KEY,
  notion_task_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  backend TEXT NOT NULL,
  status TEXT NOT NULL,
  branch_name TEXT,
  workspace_path TEXT,
  qualification_snapshot_json TEXT,
  context_pack_path TEXT,
  started_at TEXT,
  finished_at TEXT,
  error TEXT
);

CREATE TABLE IF NOT EXISTS qualification_events (
  id TEXT PRIMARY KEY,
  notion_task_id TEXT NOT NULL,
  notion_last_edited_time TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_logs (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  log_path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;
