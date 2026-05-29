import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { QualificationResult } from "../tasks/taskTypes.js";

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
};

export type QualificationEventRecord = {
  id: string;
  notionTaskId: string;
  notionLastEditedTime: string;
  result: QualificationResult;
  createdAt: string;
};

export class FileStateStore {
  constructor(private readonly rootPath: string) {}

  async init(): Promise<void> {
    await mkdir(this.stateDir(), { recursive: true });
  }

  async saveQualification(notionTaskId: string, notionLastEditedTime: string, result: QualificationResult): Promise<QualificationEventRecord> {
    const record: QualificationEventRecord = {
      id: `qual-${notionTaskId}-${Date.now()}`,
      notionTaskId,
      notionLastEditedTime,
      result,
      createdAt: new Date().toISOString(),
    };
    const events = await this.readJson<QualificationEventRecord[]>(this.qualificationsPath(), []);
    events.push(record);
    await this.writeJson(this.qualificationsPath(), events);
    return record;
  }

  async latestQualification(notionTaskId: string): Promise<QualificationEventRecord | undefined> {
    const events = await this.readJson<QualificationEventRecord[]>(this.qualificationsPath(), []);
    return events.filter((event) => event.notionTaskId === notionTaskId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  }

  async createRun(record: Omit<TaskRunRecord, "id" | "startedAt">): Promise<TaskRunRecord> {
    const run: TaskRunRecord = {
      ...record,
      id: `run-${record.notionTaskId}-${Date.now()}`,
      startedAt: new Date().toISOString(),
    };
    const runs = await this.readJson<TaskRunRecord[]>(this.runsPath(), []);
    runs.push(run);
    await this.writeJson(this.runsPath(), runs);
    return run;
  }

  async updateRun(runId: string, patch: Partial<TaskRunRecord>): Promise<TaskRunRecord> {
    const runs = await this.readJson<TaskRunRecord[]>(this.runsPath(), []);
    const index = runs.findIndex((run) => run.id === runId);
    if (index < 0) throw new Error(`Run not found: ${runId}`);
    runs[index] = { ...runs[index], ...patch };
    await this.writeJson(this.runsPath(), runs);
    return runs[index];
  }

  async getRun(runId: string): Promise<TaskRunRecord | undefined> {
    const runs = await this.readJson<TaskRunRecord[]>(this.runsPath(), []);
    return runs.find((run) => run.id === runId);
  }

  async listRuns(): Promise<TaskRunRecord[]> {
    return this.readJson<TaskRunRecord[]>(this.runsPath(), []);
  }

  contextPackPath(runId: string): string {
    return join(this.stateDir(), "context-packs", `${runId}.md`);
  }

  async writeContextPack(runId: string, markdown: string): Promise<string> {
    const path = this.contextPackPath(runId);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, markdown, "utf8");
    return path;
  }

  private qualificationsPath(): string {
    return join(this.stateDir(), "qualification-events.json");
  }

  private runsPath(): string {
    return join(this.stateDir(), "task-runs.json");
  }

  private stateDir(): string {
    return join(this.rootPath, ".agent", "state");
  }

  private async readJson<T>(path: string, fallback: T): Promise<T> {
    try {
      return JSON.parse(await readFile(path, "utf8")) as T;
    } catch {
      return fallback;
    }
  }

  private async writeJson(path: string, value: unknown): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  }
}
