import type { AgentBackend, NormalizedTask, ProjectContext, QualificationResult, RepoSnapshotSummary, WorkflowRules } from "../tasks/taskTypes.js";

export type ContextPackInput = {
  task: NormalizedTask;
  qualification: QualificationResult;
  projectContext: ProjectContext;
  workflowRules: WorkflowRules;
  repoSnapshot: RepoSnapshotSummary;
  dependencies: NormalizedTask[];
  humanNotes: string;
};

export type ContextPack = {
  markdown: string;
  taskId: string;
  backend: AgentBackend;
  allowedTools: string[];
  expectedFiles: string[];
  forbiddenFiles: string[];
  validationCommands: string[];
};

export function buildContextPack(input: ContextPackInput): ContextPack {
  const backend = input.task.requestedBackend ?? input.qualification.recommendedBackend;
  const acceptanceCriteria = [...input.task.acceptanceCriteria, ...input.qualification.proposedAcceptanceCriteria];
  const markdown = `# Task

${input.task.title}

# Current Notion Task Content

${input.task.description || "_No page body provided._"}

# Human Notes

${input.humanNotes || "_None._"}

# Acceptance Criteria

${acceptanceCriteria.map((item) => `- ${item}`).join("\n") || "- Clarify acceptance criteria before execution."}

# Relevant Context

${input.qualification.relevantContextForNotion}

# Dependencies

${input.dependencies.map((task) => `- ${task.title} (${task.id})`).join("\n") || "- None identified."}

# Expected Scope

Complexity: ${input.qualification.complexity}
Risk: ${input.qualification.risk}

# Likely Files

${input.qualification.likelyFiles.map((file) => `- ${file}`).join("\n") || "- Unknown."}

# Forbidden Changes

${input.qualification.forbiddenFiles.map((file) => `- ${file}`).join("\n") || "- Protected branches and production/secrets files."}

# Backend-Specific Instructions

Use ${backend}. Do not modify Notion approval fields. Do not merge your own PR.

# Validation Commands

${input.workflowRules.validationCommands.map((command) => `- ${command}`).join("\n") || "- No configured validation commands."}

# Completion Requirements

- Summarize implementation work.
- Report validation results.
- Leave changes on the task branch only.
`;
  return {
    markdown,
    taskId: input.task.id,
    backend,
    allowedTools: backend === "Local Agent" ? ["listFiles", "readFile", "searchText", "applyPatch", "runCommand", "gitStatus", "gitDiff"] : ["codex"],
    expectedFiles: input.qualification.likelyFiles,
    forbiddenFiles: input.qualification.forbiddenFiles,
    validationCommands: input.workflowRules.validationCommands,
  };
}
