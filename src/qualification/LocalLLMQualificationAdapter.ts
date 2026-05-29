import type { QualificationModelAdapter } from "./QualificationEngine.js";
import type { AgentBackend, QualificationInput, QualificationResult } from "../tasks/taskTypes.js";
import { buildQualificationPrompt } from "./prompts/qualifyTask.js";
import type { DependencyInput, DependencyPlan, MergeInput, MergePlan, SplitInput, SplitPlan } from "./plannerTypes.js";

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

  async proposeSplit(input: SplitInput): Promise<SplitPlan> {
    const response = await this.callModel(`Return JSON only for a SplitPlan. Task:\n${JSON.stringify(input, null, 2)}`);
    return JSON.parse(extractJson(response)) as SplitPlan;
  }

  async proposeMerge(input: MergeInput): Promise<MergePlan> {
    const response = await this.callModel(`Return JSON only for a MergePlan. Input:\n${JSON.stringify(input, null, 2)}`);
    return JSON.parse(extractJson(response)) as MergePlan;
  }

  async proposeDependencies(input: DependencyInput): Promise<DependencyPlan> {
    const response = await this.callModel(`Return JSON only for a DependencyPlan. Input:\n${JSON.stringify(input, null, 2)}`);
    return JSON.parse(extractJson(response)) as DependencyPlan;
  }

  private async callModel(prompt: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const res = await fetch(this.config.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(this.buildRequestBody(prompt)),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Local LLM request failed: ${res.status} ${res.statusText}`);
      const data = (await res.json()) as LocalLLMResponse;
      return data.response ?? data.message?.content ?? data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? "";
    } finally {
      clearTimeout(timeout);
    }
  }

  private buildRequestBody(prompt: string): Record<string, unknown> {
    if (this.config.endpoint.includes("/v1/chat/completions") || this.config.endpoint.includes("/chat/completions")) {
      return {
        model: this.config.model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        stream: false,
      };
    }

    if (this.config.endpoint.includes("/v1/completions")) {
      return {
        model: this.config.model,
        prompt,
        temperature: 0.1,
        stream: false,
      };
    }

    return {
      model: this.config.model,
      prompt,
      stream: false,
    };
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
