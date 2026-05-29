import type { NormalizedTask, QualificationResult, WorkflowRules } from "../tasks/taskTypes.js";

export type SafetyDecision = {
  allowed: boolean;
  reasons: string[];
};

const criticalTerms = [
  "production credential",
  "production database",
  "deploy",
  "deployment",
  "billing provider",
  "auth policy",
  "security policy",
  "destructive migration",
  "secret rotation",
  "delete data",
  "data deletion",
];

export function evaluateSafety(task: NormalizedTask, qualification: QualificationResult | undefined, rules: WorkflowRules): SafetyDecision {
  const text = `${task.title}\n${task.description}\n${task.humanNotes}`.toLowerCase();
  const reasons: string[] = [];

  for (const term of criticalTerms) {
    if (text.includes(term)) reasons.push(`Task mentions hard-blocked safety term: ${term}.`);
  }

  const backend = task.requestedBackend ?? qualification?.recommendedBackend;
  if (backend === "Local Agent" && qualification?.risk === "High") reasons.push("High-risk tasks cannot be forced to Local Agent.");
  if (qualification?.risk === "Critical" && rules.requireCriticalOverride && !readCheckbox(task.properties["Critical Agent Override"])) {
    reasons.push("Critical task requires Critical Agent Override.");
  }
  if (qualification?.risk === "Critical" && !rules.allowCriticalAgentOverride) {
    reasons.push("Workflow config does not allow critical task execution.");
  }

  return { allowed: reasons.length === 0, reasons };
}

function readCheckbox(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return Boolean((value as { checkbox?: boolean } | undefined)?.checkbox);
}
