import type { QualificationResult } from "../tasks/taskTypes.js";
import type { DependencyPlan } from "./plannerTypes.js";

export function dependencyPlanFromQualifications(results: QualificationResult[]): DependencyPlan {
  return {
    edges: results.flatMap((result) =>
      result.proposedDependencies
        .filter((dependency) => dependency.taskId)
        .map((dependency) => ({
          fromTaskId: result.taskId,
          toTaskId: dependency.taskId!,
          type: dependency.type,
          rationale: dependency.rationale,
        })),
    ),
    circularDependencies: [],
    parallelismWarnings: [],
  };
}
