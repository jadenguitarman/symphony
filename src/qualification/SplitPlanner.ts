import type { NotionTaskSource } from "../notion/NotionTaskSource.js";
import type { QualificationResult } from "../tasks/taskTypes.js";
import type { SplitPlan } from "./plannerTypes.js";

export function splitPlanFromQualification(parentTaskId: string, qualification: QualificationResult): SplitPlan {
  return {
    parentTaskId,
    children: qualification.proposedSplits.map((child) => ({
      title: child.title,
      description: child.description,
      acceptanceCriteria: child.acceptanceCriteria,
      recommendedBackend: child.recommendedBackend,
      complexity: child.complexity,
      risk: child.risk,
      dependencies: child.dependencies,
    })),
  };
}

export async function applySplitPlan(
  source: NotionTaskSource,
  plan: SplitPlan,
  options: { allowSplit: boolean },
): Promise<{ createdTaskIds: string[] }> {
  if (!options.allowSplit) {
    await source.appendTaskComment(plan.parentTaskId, renderSplitRecommendation(plan));
    return { createdTaskIds: [] };
  }

  const created = [];
  for (const child of plan.children) {
    const raw = await source.createChildTask(plan.parentTaskId, {
      title: child.title,
      description: child.description,
      acceptanceCriteria: child.acceptanceCriteria,
      properties: {
        "Agent Backend": { select: { name: child.recommendedBackend } },
        "Agent Complexity": { select: { name: child.complexity } },
        "Agent Risk": { select: { name: child.risk } },
      },
    });
    created.push(raw.id);
  }
  await source.linkTasks({ parentTaskId: plan.parentTaskId, childTaskIds: created });
  await source.updateTask(plan.parentTaskId, { status: "Blocked", agentRunSummary: "Parent task split into child tasks." });
  return { createdTaskIds: created };
}

function renderSplitRecommendation(plan: SplitPlan): string {
  return `## Split Recommendation

${plan.children.map((child, index) => `${index + 1}. ${child.title}\n${child.description}`).join("\n\n")}
`;
}
