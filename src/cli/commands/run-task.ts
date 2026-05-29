import { cwd } from "node:process";
import { loadProjectContext, loadWorkflowConfig } from "../../config/loadConfig.js";
import { resolveLocalLlmModel } from "../../config/localLlmModels.js";
import { AgentExecutionService } from "../../agents/AgentExecutionService.js";
import { toWorkflowRules } from "../../config/schema.js";
import { buildContextPack } from "../../context/ContextPackBuilder.js";
import { ContextWriter } from "../../context/ContextWriter.js";
import { NotionHttpTaskSource } from "../../notion/NotionHttpTaskSource.js";
import { LocalLLMQualificationAdapter } from "../../qualification/LocalLLMQualificationAdapter.js";
import { QualificationEngine } from "../../qualification/QualificationEngine.js";
import { buildRepoSnapshot } from "../../repo/repoSnapshot.js";
import { StateStore } from "../../state/StateStore.js";
import { approvalInvalidatedByMaterialEdit, needsRequalification } from "../../tasks/materialChangeDetector.js";
import { normalizeTask } from "../../tasks/normalizeTask.js";
import { evaluateReadiness } from "../../tasks/readinessGate.js";
import { WorkspaceManager } from "../../workspace/WorkspaceManager.js";
import { readOption } from "../args.js";
import { resolveValidationCommands } from "../../validation/validationCommands.js";
import { buildResearchContext } from "../../repo/ResearchContextBuilder.js";

export async function runTaskCommand(args: string[] = []): Promise<void> {
  const taskId = readOption(args, "task");
  if (!taskId) throw new Error("run-task requires --task NOTION_TASK_ID.");

  const rootPath = cwd();
  const config = await resolveLocalLlmModel(await loadWorkflowConfig(rootPath), { selectModel: process.env.SYMPHONY_SELECT_MODEL === "1" });
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN is required for run-task.");

  const source = new NotionHttpTaskSource({ token, dataSourceId: config.notion.dataSourceId });
  const state = new StateStore(rootPath);
  await state.init();

  const raw = await source.getTask(taskId);
  const task = normalizeTask(raw);
  const [projectContext, repoSnapshot] = await Promise.all([loadProjectContext(rootPath, task.projectId || config.projectId), buildRepoSnapshot(rootPath)]);
  const rules = toWorkflowRules(config);
  rules.validationCommands = await resolveValidationCommands(rootPath, rules.validationCommands);
  const latestQualification = await state.latestQualification(task.id);

  if (approvalInvalidatedByMaterialEdit(task)) {
    await source.updateTask(task.id, { agentEligible: false, agentRunStatus: "Approval invalidated", agentError: "Task was materially edited after approval. Human re-approval is required." });
    throw new Error("Task was materially edited after approval. Human re-approval is required.");
  }

  if (!latestQualification || needsRequalification(task) || latestQualification.notionLastEditedTime !== task.lastEditedTime) {
    const researchContext = await buildResearchContext(rootPath, task, rules.validationCommands);
    const result = await new QualificationEngine(new LocalLLMQualificationAdapter(config.qualification)).qualifyTask({
      task,
      siblingTasks: [],
      projectContext,
      repoSnapshot,
      workflowRules: rules,
      researchContext,
    });
    await new ContextWriter(source).writeQualification(task.id, task.lastEditedTime, result);
    await state.saveQualification(task.id, task.lastEditedTime, result);
    console.log(`Requalified ${task.id}; skipped execution until human review.`);
    return;
  }

  const readiness = evaluateReadiness(task, latestQualification.result, rules);
  if (!readiness.executable) {
    const message = `Execution blocked:\n${readiness.reasons.map((reason) => `- ${reason}`).join("\n")}`;
    await source.updateTask(task.id, { agentRunStatus: "Blocked", agentError: message });
    await source.appendTaskComment(task.id, message);
    throw new Error(message);
  }
  if (process.env.SYMPHONY_DRY_RUN === "1") {
    const payload = { taskId: task.id, executable: true, backend: task.requestedBackend ?? latestQualification.result.recommendedBackend };
    console.log(process.env.SYMPHONY_JSON === "1" ? JSON.stringify(payload, null, 2) : `Dry run passed for ${task.id}: ${payload.backend}`);
    return;
  }

  const backend = task.requestedBackend ?? latestQualification.result.recommendedBackend;
  const run = await state.createRun({
    notionTaskId: task.id,
    projectId: task.projectId || config.projectId,
    backend,
    status: "preparing_workspace",
    qualificationSnapshotJson: JSON.stringify(latestQualification.result),
  });

  try {
    await source.updateTask(task.id, { status: "Running", agentRunStatus: "Preparing workspace", agentApprovedVersion: task.lastEditedTime });
    const workspace = await new WorkspaceManager(rootPath).prepareTaskWorkspace(task.id, task.title, rules.defaultBaseBranch, rules.protectedBranches);
    const contextPack = buildContextPack({
      task,
      qualification: latestQualification.result,
      projectContext,
      workflowRules: rules,
      repoSnapshot,
      dependencies: [],
      humanNotes: task.humanNotes,
      researchContext: await buildResearchContext(rootPath, task, rules.validationCommands),
    });
    const contextPackPath = await state.writeContextPack(run.id, contextPack.markdown);
    await state.updateRun(run.id, {
      status: "workspace_prepared",
      branchName: workspace.branchName,
      workspacePath: workspace.workspacePath,
      contextPackPath,
    });
    await source.updateTask(task.id, {
      agentBranch: workspace.branchName,
      agentRunStatus: "Workspace prepared",
      agentRunSummary: `Prepared isolated workspace at ${workspace.workspacePath}.`,
    });
    const execution = await new AgentExecutionService().execute({
      taskId: task.id,
      taskTitle: task.title,
      workspacePath: workspace.workspacePath,
      branchName: workspace.branchName,
      backend,
      contextPack,
      qualification: latestQualification.result,
      validationCommands: rules.validationCommands,
      protectedBranches: rules.protectedBranches,
      createPr: rules.createPr,
      baseBranch: rules.defaultBaseBranch,
      localLlmConfig: config.qualification,
    });
    await state.updateRun(run.id, {
      status: execution.success ? "completed" : "failed",
      finishedAt: new Date().toISOString(),
      error: execution.error,
      prUrl: execution.pr?.url,
    });
    if (execution.logs) await state.writeAgentLog(run.id, execution.logs);
    if (execution.validation) await state.recordValidation(run.id, execution.validation);
    if (execution.acceptance) await state.recordAcceptance(run.id, execution.acceptance);
    await source.updateTask(task.id, {
      status: execution.success ? "Human Review" : "Failed",
      agentPrLink: execution.pr?.url,
      agentRunStatus: execution.success ? "Completed" : "Failed",
      agentRunSummary: execution.agentSummary,
      agentValidationResult: renderExecutionValidation(execution.validation?.summary, execution.acceptance),
      agentLastExecutedAt: new Date().toISOString(),
      agentError: execution.error,
    });
    if (!execution.success) throw new Error(execution.error ?? "Agent execution failed.");
    console.log(`Completed ${task.id}: ${execution.pr?.url ?? "no PR created"}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await state.updateRun(run.id, { status: "failed", finishedAt: new Date().toISOString(), error: message });
    await source.updateTask(task.id, { status: "Failed", agentRunStatus: "Failed", agentError: message });
    throw error;
  }
}

function renderExecutionValidation(summary?: string, acceptance?: { passed: boolean; criteria: Array<{ text: string; status: string; evidence: string }> }): string {
  return [summary, acceptance && `Acceptance advisory: ${acceptance.passed ? "passed" : "not passed"}\n${acceptance.criteria.map((item) => `- ${item.status}: ${item.text} - ${item.evidence}`).join("\n")}`]
    .filter(Boolean)
    .join("\n\n");
}
