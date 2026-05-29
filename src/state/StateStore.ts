import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { QualificationResult } from "../tasks/taskTypes.js";

const execFileAsync = promisify(execFile);

export type TaskRunRecord = {
  id: string;
  notionTaskId: string;
  projectId: string;
  backend: string;
  status: string;
  branchName?: string;
  workspacePath?: string;
  qualificationSnapshotJson?: string;
  contextPackPath?: string;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  prUrl?: string;
  cleanupStatus?: string;
  retryCount?: number;
};

export type QualificationEventRecord = {
  id: string;
  notionTaskId: string;
  notionLastEditedTime: string;
  result: QualificationResult;
  createdAt: string;
};

export class StateStore {
  constructor(private readonly rootPath: string) {}

  async init(): Promise<void> {
    await mkdir(this.stateDir(), { recursive: true });
    await this.exec(`
PRAGMA journal_mode=WAL;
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
  error TEXT,
  pr_url TEXT,
  cleanup_status TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0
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
CREATE TABLE IF NOT EXISTS context_packs (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS validation_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS acceptance_checks (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS locks (
  name TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
`);
    await this.migrateColumns();
  }

  private async migrateColumns(): Promise<void> {
    const migrations = [
      "ALTER TABLE task_runs ADD COLUMN pr_url TEXT;",
      "ALTER TABLE task_runs ADD COLUMN cleanup_status TEXT;",
      "ALTER TABLE task_runs ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;",
    ];
    for (const migration of migrations) {
      await this.exec(migration).catch(() => undefined);
    }
  }

  async acquireLock(name: string, ttlMs: number): Promise<string | undefined> {
    const owner = `${process.pid}-${Date.now()}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
    await this.exec(`DELETE FROM locks WHERE name = ${sql(name)} AND expires_at < ${sql(now.toISOString())};`);
    try {
      await this.exec(`INSERT INTO locks (name, owner, acquired_at, expires_at) VALUES (${sql(name)}, ${sql(owner)}, ${sql(now.toISOString())}, ${sql(expiresAt)});`);
      return owner;
    } catch {
      return undefined;
    }
  }

  async releaseLock(name: string, owner: string): Promise<void> {
    await this.exec(`DELETE FROM locks WHERE name = ${sql(name)} AND owner = ${sql(owner)};`);
  }

  async saveQualification(notionTaskId: string, notionLastEditedTime: string, result: QualificationResult): Promise<QualificationEventRecord> {
    const record: QualificationEventRecord = {
      id: `qual-${notionTaskId}-${Date.now()}`,
      notionTaskId,
      notionLastEditedTime,
      result,
      createdAt: new Date().toISOString(),
    };
    await this.exec(`INSERT INTO qualification_events (id, notion_task_id, notion_last_edited_time, result_json, created_at)
VALUES (${sql(record.id)}, ${sql(record.notionTaskId)}, ${sql(record.notionLastEditedTime)}, ${sql(JSON.stringify(record.result))}, ${sql(record.createdAt)});`);
    return record;
  }

  async latestQualification(notionTaskId: string): Promise<QualificationEventRecord | undefined> {
    const rows = await this.queryRows(`SELECT * FROM qualification_events WHERE notion_task_id = ${sql(notionTaskId)} ORDER BY created_at DESC LIMIT 1;`);
    const row = rows[0];
    return row ? mapQualification(row) : undefined;
  }

  async createRun(record: Omit<TaskRunRecord, "id" | "startedAt">): Promise<TaskRunRecord> {
    const run: TaskRunRecord = {
      ...record,
      id: `run-${record.notionTaskId}-${Date.now()}`,
      startedAt: new Date().toISOString(),
      retryCount: record.retryCount ?? 0,
    };
    await this.exec(`INSERT INTO task_runs (
id, notion_task_id, project_id, backend, status, branch_name, workspace_path, qualification_snapshot_json, context_pack_path, started_at, finished_at, error, pr_url, cleanup_status, retry_count
) VALUES (
${sql(run.id)}, ${sql(run.notionTaskId)}, ${sql(run.projectId)}, ${sql(run.backend)}, ${sql(run.status)}, ${sql(run.branchName)}, ${sql(run.workspacePath)}, ${sql(run.qualificationSnapshotJson)}, ${sql(run.contextPackPath)}, ${sql(run.startedAt)}, ${sql(run.finishedAt)}, ${sql(run.error)}, ${sql(run.prUrl)}, ${sql(run.cleanupStatus)}, ${run.retryCount ?? 0}
);`);
    return run;
  }

  async updateRun(runId: string, patch: Partial<TaskRunRecord>): Promise<TaskRunRecord> {
    const existing = await this.getRun(runId);
    if (!existing) throw new Error(`Run not found: ${runId}`);
    const next = { ...existing, ...patch };
    await this.exec(`UPDATE task_runs SET
status = ${sql(next.status)},
branch_name = ${sql(next.branchName)},
workspace_path = ${sql(next.workspacePath)},
qualification_snapshot_json = ${sql(next.qualificationSnapshotJson)},
context_pack_path = ${sql(next.contextPackPath)},
finished_at = ${sql(next.finishedAt)},
error = ${sql(next.error)},
pr_url = ${sql(next.prUrl)},
cleanup_status = ${sql(next.cleanupStatus)},
retry_count = ${next.retryCount ?? 0}
WHERE id = ${sql(runId)};`);
    return next;
  }

  async getRun(runId: string): Promise<TaskRunRecord | undefined> {
    const rows = await this.queryRows(`SELECT * FROM task_runs WHERE id = ${sql(runId)} LIMIT 1;`);
    return rows[0] ? mapRun(rows[0]) : undefined;
  }

  async listRuns(): Promise<TaskRunRecord[]> {
    return (await this.queryRows("SELECT * FROM task_runs ORDER BY started_at DESC;")).map(mapRun);
  }

  async recordAgentLog(runId: string, logPath: string): Promise<void> {
    await this.exec(`INSERT INTO agent_logs (id, run_id, log_path, created_at) VALUES (${sql(`log-${runId}-${Date.now()}`)}, ${sql(runId)}, ${sql(logPath)}, ${sql(new Date().toISOString())});`);
  }

  async writeAgentLog(runId: string, content: string): Promise<string> {
    const path = join(this.stateDir(), "logs", `${runId}.log`);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, "utf8");
    await this.recordAgentLog(runId, path);
    return path;
  }

  async recordValidation(runId: string, result: unknown): Promise<void> {
    await this.exec(`INSERT INTO validation_results (id, run_id, result_json, created_at) VALUES (${sql(`val-${runId}-${Date.now()}`)}, ${sql(runId)}, ${sql(JSON.stringify(result))}, ${sql(new Date().toISOString())});`);
  }

  async recordAcceptance(runId: string, result: unknown): Promise<void> {
    await this.exec(`INSERT INTO acceptance_checks (id, run_id, result_json, created_at) VALUES (${sql(`acc-${runId}-${Date.now()}`)}, ${sql(runId)}, ${sql(JSON.stringify(result))}, ${sql(new Date().toISOString())});`);
  }

  async latestLogPath(runId: string): Promise<string | undefined> {
    const rows = await this.queryRows(`SELECT log_path FROM agent_logs WHERE run_id = ${sql(runId)} ORDER BY created_at DESC LIMIT 1;`);
    return rows[0]?.log_path;
  }

  contextPackPath(runId: string): string {
    return join(this.stateDir(), "context-packs", `${runId}.md`);
  }

  async writeContextPack(runId: string, markdown: string): Promise<string> {
    const path = this.contextPackPath(runId);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, markdown, "utf8");
    await this.exec(`INSERT INTO context_packs (id, run_id, path, created_at) VALUES (${sql(`ctx-${runId}-${Date.now()}`)}, ${sql(runId)}, ${sql(path)}, ${sql(new Date().toISOString())});`);
    return path;
  }

  async readContextPack(path: string): Promise<string> {
    return readFile(path, "utf8");
  }

  private dbPath(): string {
    return join(this.stateDir(), "symphony.sqlite");
  }

  private stateDir(): string {
    return join(this.rootPath, ".agent", "state");
  }

  private async exec(statement: string): Promise<void> {
    await mkdir(this.stateDir(), { recursive: true });
    await execFileAsync("sqlite3", ["-batch", "-cmd", ".timeout 10000", this.dbPath(), statement], { maxBuffer: 1024 * 1024 * 20 });
  }

  private async queryRows(statement: string): Promise<Array<Record<string, any>>> {
    await mkdir(this.stateDir(), { recursive: true });
    const { stdout } = await execFileAsync("sqlite3", ["-json", "-cmd", ".timeout 10000", this.dbPath(), statement], { maxBuffer: 1024 * 1024 * 20 });
    return stdout.trim() ? JSON.parse(stdout) as Array<Record<string, any>> : [];
  }
}

export function sql(value: string | undefined | null): string {
  if (value === undefined || value === null) return "NULL";
  return `'${String(value).replaceAll("'", "''")}'`;
}

function mapRun(row: Record<string, any>): TaskRunRecord {
  return {
    id: row.id,
    notionTaskId: row.notion_task_id,
    projectId: row.project_id,
    backend: row.backend,
    status: row.status,
    branchName: row.branch_name ?? undefined,
    workspacePath: row.workspace_path ?? undefined,
    qualificationSnapshotJson: row.qualification_snapshot_json ?? undefined,
    contextPackPath: row.context_pack_path ?? undefined,
    startedAt: row.started_at ?? undefined,
    finishedAt: row.finished_at ?? undefined,
    error: row.error ?? undefined,
    prUrl: row.pr_url ?? undefined,
    cleanupStatus: row.cleanup_status ?? undefined,
    retryCount: Number(row.retry_count ?? 0),
  };
}

function mapQualification(row: Record<string, any>): QualificationEventRecord {
  return {
    id: row.id,
    notionTaskId: row.notion_task_id,
    notionLastEditedTime: row.notion_last_edited_time,
    result: JSON.parse(row.result_json),
    createdAt: row.created_at,
  };
}
