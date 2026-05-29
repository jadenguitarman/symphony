import type { AgentBackend, QualificationResult } from "../tasks/taskTypes.js";
import type { ValidationResult } from "../validation/ValidationRunner.js";
import type { AcceptanceCheck } from "../validation/AcceptanceCriteriaChecker.js";

export type PullRequestBodyInput = {
  taskId: string;
  taskTitle: string;
  notionTaskUrl?: string;
  backend: AgentBackend;
  qualification: QualificationResult;
  agentSummary: string;
  validation: ValidationResult;
  acceptance?: AcceptanceCheck;
};

export function buildPullRequestTitle(taskId: string, taskTitle: string): string {
  return `[Notion ${taskId}] ${taskTitle}`;
}

export function buildPullRequestBody(input: PullRequestBodyInput): string {
  return `## Summary

${input.agentSummary}

## Notion Task

${input.notionTaskUrl ?? input.taskId}

## Backend

${input.backend}

## Qualification

Complexity: ${input.qualification.complexity}  
Risk: ${input.qualification.risk}

## Changed Files

${input.validation.changedFiles.map((file) => `- ${file}`).join("\n") || "- None"}

## Validation

${input.validation.checks.map((check) => `- ${check.name}: ${check.status}`).join("\n")}

## Acceptance Criteria

${renderAcceptance(input)}

## Human Review Notes

${input.qualification.humanReviewRequired ? "Human review required by qualification policy." : "No extra review requirement identified by qualification."}
`;
}

function renderAcceptance(input: PullRequestBodyInput): string {
  if (input.acceptance?.criteria.length) {
    return input.acceptance.criteria.map((item) => `- [${item.status === "met" ? "x" : " "}] ${item.text} (${item.status}) - ${item.evidence}`).join("\n");
  }
  return input.qualification.proposedAcceptanceCriteria.map((item) => `- [ ] ${item}`).join("\n") || "- [ ] Human review required";
}
