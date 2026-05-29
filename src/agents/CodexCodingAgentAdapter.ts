import type { AgentPrepareInput, AgentPreparedRun, AgentRunInput, AgentRunResult, CodingAgentAdapter } from "./CodingAgentAdapter.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";

export class CodexCodingAgentAdapter implements CodingAgentAdapter {
  private readonly runs = new Map<string, { logsPath: string; lastMessagePath: string; contextMarkdown: string; timeoutMs: number }>();

  constructor(private readonly options: { timeoutMs?: number } = {}) {}

  async prepare(input: AgentPrepareInput): Promise<AgentPreparedRun> {
    const runId = `codex-${input.taskId}-${Date.now()}`;
    const dir = join(input.workspacePath, ".agent-run", runId);
    await mkdir(dir, { recursive: true });
    const logsPath = join(dir, "codex.log");
    const lastMessagePath = join(dir, "last-message.md");
    this.runs.set(runId, { logsPath, lastMessagePath, contextMarkdown: input.contextMarkdown, timeoutMs: this.options.timeoutMs ?? 30 * 60 * 1000 });
    return { runId, workspacePath: input.workspacePath };
  }

  async run(input: AgentRunInput): Promise<AgentRunResult> {
    const prepared = this.runs.get(input.runId);
    if (!prepared) throw new Error(`Codex run was not prepared: ${input.runId}`);
    const logs: string[] = [];
    const exitCode = await new Promise<number>((resolve, reject) => {
      const child = spawn(
        "codex",
        ["exec", "--json", "--cd", input.workspacePath, "--sandbox", "workspace-write", "--ask-for-approval", "never", "--output-last-message", prepared.lastMessagePath, "-"],
        { cwd: input.workspacePath, stdio: ["pipe", "pipe", "pipe"] },
      );
      const timer = setTimeout(() => {
        logs.push(`Codex timed out after ${prepared.timeoutMs}ms.`);
        child.kill("SIGTERM");
      }, prepared.timeoutMs);
      child.stdin.write(prepared.contextMarkdown);
      child.stdin.end();
      child.stdout.on("data", (chunk: Buffer) => logs.push(chunk.toString()));
      child.stderr.on("data", (chunk: Buffer) => logs.push(chunk.toString()));
      child.on("error", reject);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve(code ?? 1);
      });
    });
    const logText = logs.join("");
    await writeFile(prepared.logsPath, logText, "utf8");
    const summary = await readOptional(prepared.lastMessagePath);
    return {
      runId: input.runId,
      success: exitCode === 0,
      summary: summary || `Codex exited with code ${exitCode}.`,
      logs: logText,
    };
  }

  async stop(): Promise<void> {}

  async getLogs(runId: string): Promise<string> {
    const prepared = this.runs.get(runId);
    return prepared ? readOptional(prepared.logsPath) : "";
  }
}

async function readOptional(path: string): Promise<string> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return "";
  }
}
