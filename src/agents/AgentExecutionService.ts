import type { AgentBackend, QualificationResult } from "../tasks/taskTypes.js";
import type { ContextPack } from "../context/ContextPackBuilder.js";
import type { ValidationResult } from "../validation/ValidationRunner.js";
import { CodexCodingAgentAdapter } from "./CodexCodingAgentAdapter.js";
import { LocalCodingAgentAdapter } from "./LocalCodingAgentAdapter.js";
import { ValidationRunner } from "../validation/ValidationRunner.js";
import { GitService } from "../git/GitService.js";
import { GitHubAdapter, type PullRequestInfo } from "../git/GitHubAdapter.js";
import { buildPullRequestBody, buildPullRequestTitle } from "../git/PullRequestBuilder.js";
import type { LocalLLMConfig } from "../qualification/LocalLLMQualificationAdapter.js";
import { AcceptanceCriteriaChecker, type AcceptanceCheck } from "../validation/AcceptanceCriteriaChecker.js";
import { DiffInspector } from "../validation/DiffInspector.js";

export type AgentExecutionInput = {
  taskId: string;
  taskTitle: string;
  workspacePath: string;
  branchName: string;
  backend: AgentBackend;
  contextPack: ContextPack;
  qualification: QualificationResult;
  validationCommands: string[];
  protectedBranches: string[];
  createPr: boolean;
  baseBranch: string;
  localLlmConfig?: LocalLLMConfig;
};

export type AgentExecutionOutput = {
  success: boolean;
  agentSummary: string;
  validation?: ValidationResult;
  acceptance?: AcceptanceCheck;
  pr?: PullRequestInfo;
  error?: string;
  logs?: string;
};

export class AgentExecutionService {
  async execute(input: AgentExecutionInput): Promise<AgentExecutionOutput> {
    const adapter = input.backend === "Codex"
      ? new CodexCodingAgentAdapter()
      : new LocalCodingAgentAdapter(input.localLlmConfig, { expectedFiles: input.contextPack.expectedFiles, forbiddenFiles: input.contextPack.forbiddenFiles });
    const prepared = await adapter.prepare({
      taskId: input.taskId,
      workspacePath: input.workspacePath,
      contextMarkdown: input.contextPack.markdown,
    });
    const agentResult = await adapter.run(prepared);
    if (!agentResult.success) {
      return { success: false, agentSummary: agentResult.summary, error: agentResult.logs || agentResult.summary, logs: agentResult.logs };
    }

    const validation = await new ValidationRunner(input.workspacePath).run(input.validationCommands, input.contextPack.forbiddenFiles);
    if (!validation.passed) {
      return { success: false, agentSummary: agentResult.summary, validation, error: validation.summary, logs: agentResult.logs };
    }
    const diff = await new DiffInspector(input.workspacePath).inspect();
    const acceptance = await new AcceptanceCriteriaChecker(input.localLlmConfig).check({
      criteria: input.contextPack.acceptanceCriteria,
      agentSummary: agentResult.summary,
      gitDiff: diff.diff,
      validationSummary: validation.summary,
    });

    let pr: PullRequestInfo | undefined;
    if (input.createPr) {
      const git = new GitService(input.workspacePath, input.protectedBranches);
      await git.commitAll(buildPullRequestTitle(input.taskId, input.taskTitle));
      await git.pushBranch(input.branchName);
      pr = await new GitHubAdapter(input.workspacePath).createPullRequest({
        title: buildPullRequestTitle(input.taskId, input.taskTitle),
        body: buildPullRequestBody({
          taskId: input.taskId,
          taskTitle: input.taskTitle,
          backend: input.backend,
          qualification: input.qualification,
          agentSummary: agentResult.summary,
          validation,
          acceptance,
        }),
        baseBranch: input.baseBranch,
        headBranch: input.branchName,
      });
    }

    return { success: true, agentSummary: agentResult.summary, validation, acceptance, pr, logs: agentResult.logs };
  }
}
