import { cwd } from "node:process";
import { AgentExecutionService } from "../../agents/AgentExecutionService.js";
import { loadProjectContext, loadWorkflowConfig } from "../../config/loadConfig.js";
import { toWorkflowRules } from "../../config/schema.js";
import { resolveLocalLlmModel } from "../../config/localLlmModels.js";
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

export async function runApprovedCommand(args: string[] = []): Promise<void> {
  const rootPath = cwd();
  const config = await resolveLocalLlmModel(await loadWorkflowConfig(rootPath), { selectModel: process.env.SYMPHONY_SELECT_MODEL === "1" });
  const projectId = readOption(args, "project") ?? config.projectId;
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN is required for run-approved.");

  const source = new NotionHttpTaskSource({ token, dataSourceId: config.notion.dataSourceId });
  const state = new StateStore(rootPath);
  await state.init();
  const lockOwner = await state.acquireLock("run-approved", 30 * 60 * 1000);
  if (!lockOwner) {
    console.log("Another run-approved process is already active.");
    return;
  }

  try {
    const engine = new QualificationEngine(new LocalLLMQualificationAdapter(config.qualification));
    const writer = new ContextWriter(source);
    const rules = toWorkflowRules(config);
    rules.validationCommands = await resolveValidationCommands(rootPath, rules.validationCommands);
    const workspaceManager = new WorkspaceManager(rootPath);
    const [candidates, projectContext, repoSnapshot] = await Promise.all([
      source.listCandidateTasks(projectId),
      loadProjectContext(rootPath, projectId),
      buildRepoSnapshot(rootPath),
    ]);

    const approvedCandidates = candidates.filter((raw) => raw.agentApproved && raw.status === "Approved for Agent").slice(0, config.agents.maxParallelRuns);
    if (!approvedCandidates.length) {
      console.log("No approved tasks found.");
      return;
    }

    await Promise.all(approvedCandidates.map((candidate) => processApprovedCandidate({
      candidate,
      candidates,
      source,
      state,
      engine,
      writer,
      rules,
      workspaceManager,
      projectContext,
      repoSnapshot,
      projectId,
      config,
      rootPath,
    })));
  } finally {
    await state.releaseLock("run-approved", lockOwner);
  }
}

type ProcessApprovedInput = {
  candidate: Awaited<ReturnType<NotionHttpTaskSource["listCandidateTasks"]>>[number];
  candidates: Awaited<ReturnType<NotionHttpTaskSource["listCandidateTasks"]>>;
  source: NotionHttpTaskSource;
  state: StateStore;
  engine: QualificationEngine;
  writer: ContextWriter;
  rules: ReturnType<typeof toWorkflowRules>;
  workspaceManager: WorkspaceManager;
  projectContext: Awaited<ReturnType<typeof loadProjectContext>>;
  repoSnapshot: Awaited<ReturnType<typeof buildRepoSnapshot>>;
  projectId: string;
  config: Awaited<ReturnType<typeof loadWorkflowConfig>>;
  rootPath: string;
};

async function processApprovedCandidate(input: ProcessApprovedInput): Promise<void> {
  const { candidate, candidates, source, state, engine, writer, rules, workspaceManager, projectContext, repoSnapshot, projectId, config, rootPath } = input;
  const latestRaw = await source.getTask(candidate.id);
  const task = normalizeTask(latestRaw);

  if (approvalInvalidatedByMaterialEdit(task)) {
    await source.updateTask(task.id, { agentEligible: false, agentRunStatus: "Approval invalidated", agentError: "Task was materially edited after approval. Human re-approval is required." });
    await source.appendTaskComment(task.id, "Execution skipped because task content changed after approval. Human re-approval is required.");
    console.log(`Approval invalidated for ${task.id}.`);
    return;
  }

  const latestQualification = await state.latestQualification(task.id);
  if (!latestQualification || needsRequalification(task) || latestQualification.notionLastEditedTime !== task.lastEditedTime) {
    const siblings = candidates.filter((item) => item.id !== task.id).map(normalizeTask);
    const researchContext = await buildResearchContext(rootPath, task, rules.validationCommands);
    const result = await engine.qualifyTask({ task, siblingTasks: siblings, projectContext, repoSnapshot, workflowRules: rules, researchContext });
    await writer.writeQualification(task.id, task.lastEditedTime, result);
    await state.saveQualification(task.id, task.lastEditedTime, result);
    await source.appendTaskComment(task.id, "Task was requalified because its latest Notion content did not match the stored qualification version. Execution was skipped for this cycle.");
    console.log(`Requalified ${task.id}; skipped execution until human review.`);
    return;
  }

  const readiness = evaluateReadiness(task, latestQualification.result, rules);
  if (!readiness.executable) {
    const message = `Execution blocked:\n${readiness.reasons.map((reason) => `- ${reason}`).join("\n")}`;
    await source.updateTask(task.id, { agentRunStatus: "Blocked", agentError: message });
    await source.appendTaskComment(task.id, message);
    console.log(`Blocked ${task.id}: ${readiness.reasons.join("; ")}`);
    return;
  }
  if (process.env.SYMPHONY_DRY_RUN === "1") {
    const backend = task.requestedBackend ?? latestQualification.result.recommendedBackend;
    console.log(process.env.SYMPHONY_JSON === "1" ? JSON.stringify({ taskId: task.id, executable: true, backend }, null, 2) : `Dry run passed for ${task.id}: ${backend}`);
    return;
  }

    const backend = task.requestedBackend ?? latestQualification.result.recommendedBackend;
    const run = await state.createRun({
      notionTaskId: task.id,
      projectId,
      backend,
      status: "preparing_workspace",
      qualificationSnapshotJson: JSON.stringify(latestQualification.result),
    });

    try {
      await source.updateTask(task.id, { status: "Running", agentRunStatus: "Preparing workspace", agentApprovedVersion: task.lastEditedTime });
      const workspace = await workspaceManager.prepareTaskWorkspace(task.id, task.title, rules.defaultBaseBranch, rules.protectedBranches);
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
      await source.appendTaskComment(task.id, `Workspace preparation failed:\n${message}`);
      console.log(`Failed ${task.id}: ${message}`);
    }
}

function renderExecutionValidation(summary?: string, acceptance?: { passed: boolean; criteria: Array<{ text: string; status: string; evidence: string }> }): string {
  return [summary, acceptance && `Acceptance advisory: ${acceptance.passed ? "passed" : "not passed"}\n${acceptance.criteria.map((item) => `- ${item.status}: ${item.text} - ${item.evidence}`).join("\n")}`]
    .filter(Boolean)
    .join("\n\n");
}
