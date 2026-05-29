export type TaskStatus =
  | "Backlog"
  | "Needs Triage"
  | "Needs Context"
  | "Ready for Approval"
  | "Approved for Agent"
  | "Running"
  | "PR Created"
  | "Human Review"
  | "Changes Requested"
  | "Done"
  | "Blocked"
  | "Duplicate"
  | "Merged"
  | "Failed"
  | "Manual Only";

export type AgentBackend = "Unassigned" | "Local Agent" | "Codex" | "Manual Only";
export type Complexity = "XS" | "S" | "M" | "L" | "XL";
export type Risk = "Low" | "Medium" | "High" | "Critical";

export type RawNotionTask = {
  id: string;
  title: string;
  status: string;
  project: string;
  priority?: string;
  agentApproved: boolean;
  agentBackend?: string;
  humanNotes?: string;
  bodyMarkdown?: string;
  properties: Record<string, unknown>;
  lastEditedTime: string;
};

export type NormalizedTask = {
  id: string;
  sourceId: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  description: string;
  humanNotes: string;
  acceptanceCriteria: string[];
  explicitDependencies: string[];
  existingAgentContext?: string;
  agentApproved: boolean;
  requestedBackend?: AgentBackend;
  lastEditedTime: string;
  properties: Record<string, unknown>;
};

export type ProposedDependency = {
  taskId?: string;
  title?: string;
  type: "blocks" | "blocked_by" | "subtask_of" | "depends_on" | "conflicts_with" | "duplicates" | "related" | "should_run_after";
  rationale: string;
};

export type ProposedChildTask = {
  title: string;
  description: string;
  acceptanceCriteria: string[];
  recommendedBackend: AgentBackend;
  complexity: Complexity;
  risk: Risk;
  dependencies: string[];
};

export type ProposedMergeCandidate = {
  taskId: string;
  title: string;
  mergeType: "exact_duplicate" | "semantic_duplicate" | "overlapping_scope" | "parent_child_duplicate" | "contradiction";
  confidence: number;
  rationale: string;
};

export type QualificationResult = {
  taskId: string;
  action:
    | "ready_for_approval"
    | "needs_context"
    | "split_recommended"
    | "merge_recommended"
    | "duplicate"
    | "blocked"
    | "manual_only"
    | "ignore";
  complexity: Complexity;
  risk: Risk;
  recommendedBackend: AgentBackend;
  confidence: number;
  summary: string;
  rationale: string;
  relevantContextForNotion: string;
  missingContextQuestions: string[];
  proposedAcceptanceCriteria: string[];
  proposedDependencies: ProposedDependency[];
  proposedSplits: ProposedChildTask[];
  proposedMergeCandidates: ProposedMergeCandidate[];
  likelyFiles: string[];
  forbiddenFiles: string[];
  humanReviewRequired: boolean;
};

export type ProjectContext = {
  projectId: string;
  overview: string;
  codingStandards?: string;
  testing?: string;
  reviewChecklist?: string;
  safety?: string;
};

export type RepoSnapshotSummary = {
  rootPath: string;
  currentBranch?: string;
  isClean: boolean;
  files: string[];
  packageManager?: string;
};

export type WorkflowRules = {
  protectedBranches: string[];
  defaultBaseBranch: string;
  allowCodex: boolean;
  allowLocalAgent: boolean;
  requireAgentApprovedCheckbox: boolean;
  createPr: boolean;
  validationCommands: string[];
  requireCriticalOverride: boolean;
  allowCriticalAgentOverride: boolean;
};

export type QualificationInput = {
  task: NormalizedTask;
  siblingTasks: NormalizedTask[];
  projectContext: ProjectContext;
  repoSnapshot: RepoSnapshotSummary;
  workflowRules: WorkflowRules;
  researchContext?: unknown;
};
