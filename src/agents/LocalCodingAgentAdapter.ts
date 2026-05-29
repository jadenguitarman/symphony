import type { AgentPrepareInput, AgentPreparedRun, AgentRunInput, AgentRunResult, CodingAgentAdapter } from "./CodingAgentAdapter.js";
import type { LocalLLMConfig } from "../qualification/LocalLLMQualificationAdapter.js";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { validateUnifiedDiff } from "./patchPolicy.js";

type LocalAgentResponse = {
  summary: string;
  patch: string;
};

export class LocalCodingAgentAdapter implements CodingAgentAdapter {
  private readonly runs = new Map<string, { contextMarkdown: string; logsPath: string }>();

  constructor(private readonly config?: LocalLLMConfig, private readonly policy: { expectedFiles?: string[]; forbiddenFiles?: string[] } = {}) {}

  async prepare(input: AgentPrepareInput): Promise<AgentPreparedRun> {
    const runId = `local-${input.taskId}-${Date.now()}`;
    const logsPath = join(input.workspacePath, ".agent-run", `${runId}.log`);
    this.runs.set(runId, { contextMarkdown: input.contextMarkdown, logsPath });
    return { runId, workspacePath: input.workspacePath };
  }

  async run(input: AgentRunInput): Promise<AgentRunResult> {
    if (!this.config) {
      return {
        runId: input.runId,
        success: false,
        summary: "Local coding agent is missing local LLM configuration.",
        logs: "No LocalLLMConfig was provided.",
      };
    }
    const prepared = this.runs.get(input.runId);
    if (!prepared) throw new Error(`Local run was not prepared: ${input.runId}`);

    const { responseText, parsed } = await this.callModelWithRetry(prepared.contextMarkdown);
    await writeFile(prepared.logsPath, responseText, "utf8").catch(() => undefined);
    if (!parsed.patch.trim()) {
      return {
        runId: input.runId,
        success: false,
        summary: parsed.summary || "Local agent did not return a patch.",
        logs: responseText,
      };
    }
    const validation = validateUnifiedDiff({
      patch: parsed.patch,
      expectedFiles: this.policy.expectedFiles ?? [],
      forbiddenFiles: this.policy.forbiddenFiles ?? [],
    });
    if (!validation.valid) {
      return {
        runId: input.runId,
        success: false,
        summary: "Local agent patch failed policy validation.",
        logs: `${responseText}\n\n${validation.reasons.join("\n")}`,
      };
    }

    try {
      await applyPatch(input.workspacePath, parsed.patch);
      return {
        runId: input.runId,
        success: true,
        summary: parsed.summary,
        logs: responseText,
      };
    } catch (error) {
      return {
        runId: input.runId,
        success: false,
        summary: "Local agent patch failed to apply.",
        logs: `${responseText}\n\n${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  private async callModel(prompt: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config?.timeoutMs ?? 120000);
    try {
      const res = await fetch(this.config!.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.config!.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.1,
          stream: false,
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Local agent LLM request failed: ${res.status} ${res.statusText}`);
      const data = await res.json() as { choices?: Array<{ message?: { content?: string }; text?: string }>; response?: string };
      return data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? data.response ?? "";
    } finally {
      clearTimeout(timeout);
    }
  }

  private async callModelWithRetry(contextMarkdown: string): Promise<{ responseText: string; parsed: LocalAgentResponse }> {
    let lastText = "";
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const prompt = buildLocalAgentPrompt(contextMarkdown, attempt > 0 ? "Your prior response was invalid. Return valid JSON with a non-empty unified git diff patch." : undefined);
        const responseText = await this.callModel(prompt);
        lastText = responseText;
        return { responseText, parsed: parseLocalAgentResponse(responseText) };
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  async stop(): Promise<void> {}

  async getLogs(runId: string): Promise<string> {
    return this.runs.get(runId)?.logsPath ?? "";
  }
}

function buildLocalAgentPrompt(contextMarkdown: string, retryInstruction?: string): string {
  return `You are a constrained local coding agent.
You may not run shell commands.
You may not access Notion.
You may only return a unified diff patch for the provided task context.
Keep the change small and directly scoped to the acceptance criteria.
Return JSON only:
{
  "summary": "short implementation summary",
  "patch": "unified diff suitable for git apply"
}

${retryInstruction ?? ""}

Context:
${contextMarkdown}
`;
}

function parseLocalAgentResponse(text: string): LocalAgentResponse {
  const json = extractJson(text);
  const parsed = JSON.parse(json) as Partial<LocalAgentResponse>;
  return {
    summary: String(parsed.summary ?? ""),
    patch: String(parsed.patch ?? ""),
  };
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  throw new Error("Local agent response did not contain JSON.");
}

async function applyPatch(workspacePath: string, patch: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("git", ["apply", "--whitespace=fix", "-"], { cwd: workspacePath, stdio: ["pipe", "pipe", "pipe"] });
    const stderr: string[] = [];
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.join("") || `git apply exited with ${code}`));
    });
    child.stdin.write(patch);
    child.stdin.end();
  });
}
