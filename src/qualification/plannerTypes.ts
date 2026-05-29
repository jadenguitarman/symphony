import type { AgentBackend, Complexity, NormalizedTask, ProjectContext, RepoSnapshotSummary, Risk, WorkflowRules } from "../tasks/taskTypes.js";

export type SplitInput = {
  task: NormalizedTask;
  projectContext: ProjectContext;
  repoSnapshot: RepoSnapshotSummary;
  workflowRules: WorkflowRules;
};

export type SplitPlan = {
  parentTaskId: string;
  children: Array<{
    title: string;
    description: string;
    acceptanceCriteria: string[];
    recommendedBackend: AgentBackend;
    complexity: Complexity;
    risk: Risk;
    dependencies: string[];
  }>;
};

export type MergeInput = {
  task: NormalizedTask;
  candidates: NormalizedTask[];
  projectContext: ProjectContext;
};

export type MergePlan = {
  canonicalTaskId?: string;
  duplicateTaskIds: string[];
  confidence: number;
  mergeType: "exact_duplicate" | "semantic_duplicate" | "overlapping_scope" | "parent_child_duplicate" | "contradiction";
  mergedTitle?: string;
  mergedDescription?: string;
  mergedAcceptanceCriteria?: string[];
  rationale: string;
};

export type DependencyType =
  | "blocks"
  | "blocked_by"
  | "subtask_of"
  | "depends_on"
  | "conflicts_with"
  | "duplicates"
  | "related"
  | "should_run_after";

export type DependencyInput = {
  tasks: NormalizedTask[];
  projectContext: ProjectContext;
};

export type DependencyPlan = {
  edges: Array<{
    fromTaskId: string;
    toTaskId: string;
    type: DependencyType;
    rationale: string;
  }>;
  circularDependencies: string[][];
  parallelismWarnings: string[];
};
