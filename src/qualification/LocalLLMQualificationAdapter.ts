import type { QualificationModelAdapter } from "./QualificationEngine.js";
import type { AgentBackend, QualificationInput, QualificationResult } from "../tasks/taskTypes.js";
import { buildQualificationPrompt } from "./prompts/qualifyTask.js";

export type LocalLLMConfig = {
  endpoint: string;
  model: string;
  timeoutMs: number;
};

type LocalLLMResponse = {
  response?: string;
  message?: { content?: string };
  choices?: Array<{ message?: { content?: string }; text?: string }>;
};

export class LocalLLMQualificationAdapter implements QualificationModelAdapter {
  constructor(private readonly config: LocalLLMConfig) {}

  async qualifyTask(input: QualificationInput): Promise<QualificationResult> {
    const prompt = buildQualificationPrompt(input);
    const response = await this.callModel(prompt);
    return parseQualificationResponse(response, input.task.id);
  }

  private async callModel(prompt: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const res = await fetch(this.config.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.config.model,
          prompt,
          stream: false,
          messages: [{ role: "user", content: prompt }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Local LLM request failed: ${res.status} ${res.statusText}`);
      const data = (await res.json()) as LocalLLMResponse;
      return data.response ?? data.message?.content ?? data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? "";
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function parseQualificationResponse(text: string, taskId: string): QualificationResult {
  const jsonText = extractJson(text);
  const parsed = JSON.parse(jsonText) as Partial<QualificationResult>;
  return {
    taskId,
    action: parsed.action ?? "needs_context",
    complexity: parsed.complexity ?? "M",
    risk: parsed.risk ?? "Medium",
    recommendedBackend: normalizeBackend(parsed.recommendedBackend),
    confidence: Number(parsed.confidence ?? 0),
    summary: String(parsed.summary ?? ""),
    rationale: String(parsed.rationale ?? ""),
    relevantContextForNotion: String(parsed.relevantContextForNotion ?? ""),
    missingContextQuestions: parsed.missingContextQuestions ?? [],
    proposedAcceptanceCriteria: parsed.proposedAcceptanceCriteria ?? [],
    proposedDependencies: parsed.proposedDependencies ?? [],
    proposedSplits: parsed.proposedSplits ?? [],
    proposedMergeCandidates: parsed.proposedMergeCandidates ?? [],
    likelyFiles: parsed.likelyFiles ?? [],
    forbiddenFiles: parsed.forbiddenFiles ?? [],
    humanReviewRequired: Boolean(parsed.humanReviewRequired ?? true),
  };
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  throw new Error("Local LLM response did not contain JSON.");
}

function normalizeBackend(value: unknown): AgentBackend {
  if (value === "Local Agent" || value === "Codex" || value === "Manual Only" || value === "Unassigned") return value;
  return "Unassigned";
}
