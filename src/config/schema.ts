import type { WorkflowRules } from "../tasks/taskTypes.js";

export type WorkflowConfig = {
  projectId: string;
  defaultBaseBranch: string;
  protectedBranches: string[];
  notion: {
    databaseId: string;
    dataSourceId: string;
  };
  agents: {
    defaultBackend: string;
    allowCodex: boolean;
    allowLocalAgent: boolean;
    maxParallelRuns: number;
  };
  qualification: {
    endpoint: string;
    model: string;
    timeoutMs: number;
    requireRequalificationAfterHumanEdit: boolean;
    writeContextToNotion: boolean;
  };
  execution: {
    requireAgentApprovedCheckbox: boolean;
    createPr: boolean;
    allowDirectPushToMain: boolean;
    allowAgentMerge: boolean;
  };
  validation: {
    commands: string[];
  };
  safety: {
    requireCriticalOverride: boolean;
    blockDeployCommands: boolean;
    blockProductionEnv: boolean;
    requireManualForMigrations: boolean;
    requireManualForAuth: boolean;
    requireManualForBilling: boolean;
    allowCriticalAgentOverride: boolean;
  };
};

export function toWorkflowRules(config: WorkflowConfig): WorkflowRules {
  return {
    protectedBranches: [...new Set(["main", "master", ...config.protectedBranches])],
    defaultBaseBranch: config.defaultBaseBranch,
    allowCodex: config.agents.allowCodex,
    allowLocalAgent: config.agents.allowLocalAgent,
    requireAgentApprovedCheckbox: config.execution.requireAgentApprovedCheckbox,
    createPr: config.execution.createPr,
    validationCommands: config.validation.commands,
    requireCriticalOverride: config.safety.requireCriticalOverride,
    allowCriticalAgentOverride: config.safety.allowCriticalAgentOverride,
  };
}
