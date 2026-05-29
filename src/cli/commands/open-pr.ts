import { cwd } from "node:process";
import { loadWorkflowConfig } from "../../config/loadConfig.js";
import { GitHubAdapter } from "../../git/GitHubAdapter.js";
import { GitService } from "../../git/GitService.js";
import { buildPullRequestBody, buildPullRequestTitle } from "../../git/PullRequestBuilder.js";
import { NotionHttpTaskSource } from "../../notion/NotionHttpTaskSource.js";
import { StateStore } from "../../state/StateStore.js";
import type { AgentBackend, QualificationResult } from "../../tasks/taskTypes.js";
import { ValidationRunner } from "../../validation/ValidationRunner.js";
import { readOption } from "../args.js";
import { resolveValidationCommands } from "../../validation/validationCommands.js";

export async function openPrCommand(args: string[]): Promise<void> {
  const runId = readOption(args, "run");
  if (!runId) throw new Error("open-pr requires --run RUN_ID.");

  const rootPath = cwd();
  const config = await loadWorkflowConfig(rootPath);
  const state = new StateStore(rootPath);
  await state.init();
  const run = await state.getRun(runId);
  if (!run) throw new Error(`Run not found: ${runId}`);
  if (!run.workspacePath || !run.branchName) throw new Error(`Run is missing workspace or branch info: ${runId}`);
  if (!run.qualificationSnapshotJson) throw new Error(`Run is missing qualification snapshot: ${runId}`);

  const qualification = JSON.parse(run.qualificationSnapshotJson) as QualificationResult;
  const validationCommands = await resolveValidationCommands(run.workspacePath, config.validation.commands);
  const validation = await new ValidationRunner(run.workspacePath).run(validationCommands, qualification.forbiddenFiles);
  if (!validation.passed) throw new Error("Validation failed; refusing to open PR.");

  const source = process.env.NOTION_TOKEN
    ? new NotionHttpTaskSource({ token: process.env.NOTION_TOKEN, dataSourceId: config.notion.dataSourceId })
    : undefined;
  const task = source ? await source.getTask(run.notionTaskId) : undefined;
  const taskTitle = task?.title ?? run.notionTaskId;
  const backend = run.backend as AgentBackend;
  const git = new GitService(run.workspacePath, config.protectedBranches);

  await git.commitAll(buildPullRequestTitle(run.notionTaskId, taskTitle));
  await git.pushBranch(run.branchName);

  const body = buildPullRequestBody({
    taskId: run.notionTaskId,
    taskTitle,
    backend,
    qualification,
    agentSummary: run.status,
    validation,
  });
  const pr = await new GitHubAdapter(run.workspacePath).createPullRequest({
    title: buildPullRequestTitle(run.notionTaskId, taskTitle),
    body,
    baseBranch: config.defaultBaseBranch,
    headBranch: run.branchName,
  });

  await state.updateRun(run.id, { status: "pr_created", finishedAt: new Date().toISOString() });
  if (source) {
    await source.updateTask(run.notionTaskId, {
      status: "Human Review",
      agentPrLink: pr.url,
      agentRunStatus: "PR Created",
      agentValidationResult: validation.summary,
    });
  }
  console.log(pr.url);
}
