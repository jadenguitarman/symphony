import type { NotionTaskSource } from "../notion/NotionTaskSource.js";
import type { QualificationResult } from "../tasks/taskTypes.js";

export class ContextWriter {
  constructor(private readonly source: NotionTaskSource) {}

  async writeQualification(taskId: string, notionLastEditedTime: string, result: QualificationResult): Promise<void> {
    const markdown = renderQualificationComment(result);
    await this.source.updateTask(taskId, {
      status: statusForAction(result.action),
      agentEligible: result.action === "ready_for_approval",
      agentBackend: result.recommendedBackend,
      agentRisk: result.risk,
      agentComplexity: result.complexity,
      agentQualificationSummary: result.summary,
      agentContext: result.relevantContextForNotion,
      agentPlan: renderPlan(result),
      agentMissingContext: result.missingContextQuestions.join("\n"),
      agentDependencies: result.proposedDependencies.map((dep) => `${dep.type}: ${dep.title ?? dep.taskId ?? "unknown"} - ${dep.rationale}`).join("\n"),
      agentDuplicateCandidates: result.proposedMergeCandidates.map((item) => `${item.taskId}: ${item.mergeType} (${item.confidence}) - ${item.rationale}`).join("\n"),
      agentLastQualifiedAt: new Date().toISOString(),
      agentQualifiedVersion: notionLastEditedTime,
    });
    await this.source.appendTaskComment(taskId, markdown);
  }
}

function statusForAction(action: QualificationResult["action"]): string {
  switch (action) {
    case "needs_context":
      return "Needs Context";
    case "duplicate":
      return "Duplicate";
    case "blocked":
      return "Blocked";
    case "manual_only":
      return "Manual Only";
    default:
      return "Ready for Approval";
  }
}

function renderPlan(result: QualificationResult): string {
  const criteria = result.proposedAcceptanceCriteria.map((item) => `- ${item}`).join("\n");
  const splits = result.proposedSplits.map((item, index) => `${index + 1}. ${item.title}\n${item.description}`).join("\n\n");
  return [criteria && `Acceptance criteria:\n${criteria}`, splits && `Suggested subtasks:\n${splits}`].filter(Boolean).join("\n\n");
}

function renderQualificationComment(result: QualificationResult): string {
  const missing = result.missingContextQuestions.map((item) => `- ${item}`).join("\n") || "None";
  const files = result.likelyFiles.map((item) => `- ${item}`).join("\n") || "None identified";
  return `## Agent Qualification

Recommended backend: ${result.recommendedBackend}  
Complexity: ${result.complexity}  
Risk: ${result.risk}  
Action: ${result.action}

### Rationale

${result.rationale}

### Missing context

${missing}

### Likely files

${files}
`;
}
