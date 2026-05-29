import type { LocalLLMConfig } from "../qualification/LocalLLMQualificationAdapter.js";

export type AcceptanceCheck = {
  passed: boolean;
  criteria: Array<{
    text: string;
    status: "met" | "not_met" | "unclear";
    evidence: string;
  }>;
};

export type AcceptanceCriteriaInput = {
  criteria: string[];
  agentSummary: string;
  gitDiff: string;
  validationSummary: string;
};

export class AcceptanceCriteriaChecker {
  constructor(private readonly config?: LocalLLMConfig) {}

  async check(input: AcceptanceCriteriaInput): Promise<AcceptanceCheck> {
    if (!input.criteria.length) return { passed: false, criteria: [] };
    if (!this.config) {
      return {
        passed: false,
        criteria: input.criteria.map((text) => ({ text, status: "unclear", evidence: "No local LLM config available for advisory acceptance check." })),
      };
    }

    const res = await fetch(this.config.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.config.model,
        temperature: 0,
        stream: false,
        messages: [{ role: "user", content: buildPrompt(input) }],
      }),
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });
    if (!res.ok) throw new Error(`Acceptance check failed: ${res.status} ${res.statusText}`);
    const data = await res.json() as { choices?: Array<{ message?: { content?: string }; text?: string }>; response?: string };
    const text = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? data.response ?? "";
    return parseAcceptanceCheck(text, input.criteria);
  }
}

function buildPrompt(input: AcceptanceCriteriaInput): string {
  return `Compare acceptance criteria against implementation evidence.
This is advisory only. Be conservative; mark unclear when evidence is insufficient.
Return JSON only:
{
  "passed": boolean,
  "criteria": [{"text": string, "status": "met" | "not_met" | "unclear", "evidence": string}]
}

Acceptance criteria:
${input.criteria.map((item) => `- ${item}`).join("\n")}

Agent summary:
${input.agentSummary}

Validation summary:
${input.validationSummary}

Git diff:
${input.gitDiff.slice(0, 50000)}
`;
}

function parseAcceptanceCheck(text: string, fallbackCriteria: string[]): AcceptanceCheck {
  const json = extractJson(text);
  const parsed = JSON.parse(json) as Partial<AcceptanceCheck>;
  return {
    passed: Boolean(parsed.passed),
    criteria: parsed.criteria?.length
      ? parsed.criteria
      : fallbackCriteria.map((criterion) => ({ text: criterion, status: "unclear", evidence: "Checker did not return criterion-level evidence." })),
  };
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  throw new Error("Acceptance check response did not contain JSON.");
}
