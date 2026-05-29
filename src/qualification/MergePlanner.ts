import type { NotionTaskSource } from "../notion/NotionTaskSource.js";
import type { QualificationResult } from "../tasks/taskTypes.js";
import type { MergePlan } from "./plannerTypes.js";

export function mergePlansFromQualification(qualification: QualificationResult): MergePlan[] {
  return qualification.proposedMergeCandidates.map((candidate) => ({
    canonicalTaskId: qualification.taskId,
    duplicateTaskIds: [candidate.taskId],
    confidence: candidate.confidence,
    mergeType: candidate.mergeType,
    rationale: candidate.rationale,
  }));
}

export async function applyMergeRecommendation(source: NotionTaskSource, plan: MergePlan, options: { allowMerge: boolean }): Promise<void> {
  if (!options.allowMerge || plan.confidence < 0.9 || !plan.canonicalTaskId) {
    await source.appendTaskComment(plan.canonicalTaskId ?? plan.duplicateTaskIds[0], renderMergeRecommendation(plan));
    return;
  }

  for (const duplicateId of plan.duplicateTaskIds) {
    await source.updateTask(duplicateId, {
      status: "Duplicate",
      agentRunSummary: `Marked duplicate of ${plan.canonicalTaskId}. ${plan.rationale}`,
    });
  }
}

function renderMergeRecommendation(plan: MergePlan): string {
  return `## Merge Recommendation

Type: ${plan.mergeType}  
Confidence: ${plan.confidence}

${plan.rationale}
`;
}
