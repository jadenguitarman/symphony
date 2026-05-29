import type { QualificationInput } from "../../tasks/taskTypes.js";

export function buildQualificationPrompt(input: QualificationInput): string {
  return `You are not executing code.
You are qualifying a task for a coding-agent orchestrator.
Prefer conservative decisions.
If the task is ambiguous, mark it as needs_context.
If the task is too large, propose smaller child tasks.
If the task overlaps another task, explain the overlap.
Do not mark a task as executable unless acceptance criteria are clear.
Recommend Local Agent only for small, bounded, low-risk work.
Recommend Codex for complex, cross-file, architectural, or higher-risk work.
Recommend Manual Only for tasks involving production secrets, deployment, destructive data operations, or unclear business decisions.
Return context that should be written visibly into Notion for human oversight.

Return only JSON matching this TypeScript shape:
{
  "action": "ready_for_approval" | "needs_context" | "split_recommended" | "merge_recommended" | "duplicate" | "blocked" | "manual_only" | "ignore",
  "complexity": "XS" | "S" | "M" | "L" | "XL",
  "risk": "Low" | "Medium" | "High" | "Critical",
  "recommendedBackend": "Local Agent" | "Codex" | "Manual Only" | "Unassigned",
  "confidence": number,
  "summary": string,
  "rationale": string,
  "relevantContextForNotion": string,
  "missingContextQuestions": string[],
  "proposedAcceptanceCriteria": string[],
  "proposedDependencies": [],
  "proposedSplits": [],
  "proposedMergeCandidates": [],
  "likelyFiles": string[],
  "forbiddenFiles": string[],
  "humanReviewRequired": boolean
}

Task:
${JSON.stringify(input.task, null, 2)}

Sibling tasks:
${JSON.stringify(input.siblingTasks.map((task) => ({ id: task.id, title: task.title, status: task.status })), null, 2)}

Project context:
${JSON.stringify(input.projectContext, null, 2)}

Repository snapshot:
${JSON.stringify(input.repoSnapshot, null, 2)}

Workflow rules:
${JSON.stringify(input.workflowRules, null, 2)}

Read-only research context:
${JSON.stringify(input.researchContext ?? {}, null, 2)}
`;
}
