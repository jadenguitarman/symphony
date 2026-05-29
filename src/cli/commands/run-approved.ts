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

export async function runApprovedCommand(args: string[] = []): Promise<void> {
  const rootPath = cwd();
  const config = await loadWorkflowConfig(rootPath);
  const projectId = readOption(args, "project") ?? config.projectId;
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN is required for run-approved.");

  const source = new NotionHttpTaskSource({ token, dataSourceId: config.notion.dataSourceId });
  const state = new FileStateStore(rootPath);
  await state.init();

  const engine = new QualificationEngine(new LocalLLMQualificationAdapter(config.qualification));
  const writer = new ContextWriter(source);
  const rules = toWorkflowRules(config);
  const workspaceManager = new WorkspaceManager(rootPath);
  const [candidates, projectContext, repoSnapshot] = await Promise.all([
    source.listCandidateTasks(projectId),
    loadProjectContext(rootPath, projectId),
    buildRepoSnapshot(rootPath),
  ]);

  const approvedCandidates = candidates.filter((raw) => raw.agentApproved && raw.status === "Approved for Agent");
  if (!approvedCandidates.length) {
    console.log("No approved tasks found.");
    return;
  }

  for (const candidate of approvedCandidates) {
    const latestRaw = await source.getTask(candidate.id);
    const task = normalizeTask(latestRaw);

    const latestQualification = await state.latestQualification(task.id);
    if (!latestQualification || needsRequalification(task) || latestQualification.notionLastEditedTime !== task.lastEditedTime) {
      const siblings = candidates.filter((item) => item.id !== task.id).map(normalizeTask);
      const result = await engine.qualifyTask({ task, siblingTasks: siblings, projectContext, repoSnapshot, workflowRules: rules });
      await writer.writeQualification(task.id, task.lastEditedTime, result);
      await state.saveQualification(task.id, task.lastEditedTime, result);
      await source.appendTaskComment(task.id, "Task was requalified because its latest Notion content did not match the stored qualification version. Execution was skipped for this cycle.");
      console.log(`Requalified ${task.id}; skipped execution until human review.`);
      continue;
    }

    const readiness = evaluateReadiness(task, latestQualification.result, rules);
    if (!readiness.executable) {
      const message = `Execution blocked:\n${readiness.reasons.map((reason) => `- ${reason}`).join("\n")}`;
      await source.updateTask(task.id, { agentRunStatus: "Blocked", agentError: message });
      await source.appendTaskComment(task.id, message);
      console.log(`Blocked ${task.id}: ${readiness.reasons.join("; ")}`);
      continue;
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
      await source.appendTaskComment(task.id, `Prepared agent workspace on branch ${workspace.branchName}. Agent execution is intentionally deferred until the coding adapter milestone is implemented.`);
      console.log(`Prepared workspace for ${task.id}: ${workspace.branchName}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await state.updateRun(run.id, { status: "failed", finishedAt: new Date().toISOString(), error: message });
      await source.updateTask(task.id, { status: "Failed", agentRunStatus: "Failed", agentError: message });
      await source.appendTaskComment(task.id, `Workspace preparation failed:\n${message}`);
      console.log(`Failed ${task.id}: ${message}`);
    }
  }
}
