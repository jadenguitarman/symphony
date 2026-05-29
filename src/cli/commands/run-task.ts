import { cwd } from "node:process";
import { loadProjectContext, loadWorkflowConfig } from "../../config/loadConfig.js";
import { toWorkflowRules } from "../../config/schema.js";
import { buildContextPack } from "../../context/ContextPackBuilder.js";
import { ContextWriter } from "../../context/ContextWriter.js";
import { NotionHttpTaskSource } from "../../notion/NotionHttpTaskSource.js";
import { LocalLLMQualificationAdapter } from "../../qualification/LocalLLMQualificationAdapter.js";
import { QualificationEngine } from "../../qualification/QualificationEngine.js";
import { buildRepoSnapshot } from "../../repo/repoSnapshot.js";
import { FileStateStore } from "../../state/FileStateStore.js";
import { needsRequalification } from "../../tasks/materialChangeDetector.js";
import { normalizeTask } from "../../tasks/normalizeTask.js";
import { evaluateReadiness } from "../../tasks/readinessGate.js";
import { WorkspaceManager } from "../../workspace/WorkspaceManager.js";
import { readOption } from "../args.js";

export async function runTaskCommand(args: string[] = []): Promise<void> {
  const taskId = readOption(args, "task");
  if (!taskId) throw new Error("run-task requires --task NOTION_TASK_ID.");

  const rootPath = cwd();
  const config = await loadWorkflowConfig(rootPath);
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN is required for run-task.");

  const source = new NotionHttpTaskSource({ token, dataSourceId: config.notion.dataSourceId });
  const state = new FileStateStore(rootPath);
  await state.init();

  const raw = await source.getTask(taskId);
  const task = normalizeTask(raw);
  const [projectContext, repoSnapshot] = await Promise.all([loadProjectContext(rootPath, task.projectId || config.projectId), buildRepoSnapshot(rootPath)]);
  const rules = toWorkflowRules(config);
  const latestQualification = await state.latestQualification(task.id);

  if (!latestQualification || needsRequalification(task) || latestQualification.notionLastEditedTime !== task.lastEditedTime) {
    const result = await new QualificationEngine(new LocalLLMQualificationAdapter(config.qualification)).qualifyTask({
      task,
      siblingTasks: [],
      projectContext,
      repoSnapshot,
      workflowRules: rules,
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
      agentRunSummary: `Prepared isolated workspace at ${workspace.workspacePath}. Agent execution is not enabled yet.`,
    });
    console.log(`Prepared workspace for ${task.id}: ${workspace.branchName}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await state.updateRun(run.id, { status: "failed", finishedAt: new Date().toISOString(), error: message });
    await source.updateTask(task.id, { status: "Failed", agentRunStatus: "Failed", agentError: message });
    throw error;
  }
}
