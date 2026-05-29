import type { RawNotionTask } from "../tasks/taskTypes.js";

export type NotionTaskPatch = {
  status?: string;
  agentEligible?: boolean;
  agentBackend?: string;
  agentRisk?: string;
  agentComplexity?: string;
  agentQualificationSummary?: string;
  agentContext?: string;
  agentPlan?: string;
  agentMissingContext?: string;
  agentDependencies?: string;
  agentDuplicateCandidates?: string;
  agentBranch?: string;
  agentPrLink?: string;
  agentRunStatus?: string;
  agentRunSummary?: string;
  agentValidationResult?: string;
  agentLastQualifiedAt?: string;
  agentLastExecutedAt?: string;
  agentError?: string;
  agentQualifiedVersion?: string;
  agentApprovedVersion?: string;
};

export type CreateTaskInput = {
  title: string;
  description: string;
  acceptanceCriteria: string[];
  properties?: Record<string, unknown>;
};

export type LinkTasksInput = {
  parentTaskId: string;
  childTaskIds: string[];
};

export interface NotionTaskSource {
  listCandidateTasks(projectId: string): Promise<RawNotionTask[]>;
  getTask(taskId: string): Promise<RawNotionTask>;
  updateTask(taskId: string, patch: NotionTaskPatch): Promise<void>;
  appendTaskComment(taskId: string, markdown: string): Promise<void>;
  createChildTask(parentTaskId: string, input: CreateTaskInput): Promise<RawNotionTask>;
  linkTasks(input: LinkTasksInput): Promise<void>;
}
