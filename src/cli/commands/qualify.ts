import { cwd } from "node:process";
import { loadProjectContext, loadWorkflowConfig } from "../../config/loadConfig.js";
import { toWorkflowRules } from "../../config/schema.js";
import { ContextWriter } from "../../context/ContextWriter.js";
import { NotionHttpTaskSource } from "../../notion/NotionHttpTaskSource.js";
import { LocalLLMQualificationAdapter } from "../../qualification/LocalLLMQualificationAdapter.js";
import { QualificationEngine } from "../../qualification/QualificationEngine.js";
import { buildRepoSnapshot } from "../../repo/repoSnapshot.js";
import { FileStateStore } from "../../state/FileStateStore.js";
import { normalizeTask } from "../../tasks/normalizeTask.js";
import { readOption } from "../args.js";

export async function qualifyCommand(args: string[]): Promise<void> {
  const rootPath = cwd();
  const config = await loadWorkflowConfig(rootPath);
  const projectId = readOption(args, "project") ?? config.projectId;
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN is required for qualify.");

  const source = new NotionHttpTaskSource({ token, dataSourceId: config.notion.dataSourceId });
  const state = new FileStateStore(rootPath);
  await state.init();
  const engine = new QualificationEngine(new LocalLLMQualificationAdapter(config.qualification));
  const writer = new ContextWriter(source);
  const [candidateTasks, projectContext, repoSnapshot] = await Promise.all([
    source.listCandidateTasks(projectId),
    loadProjectContext(rootPath, projectId),
    buildRepoSnapshot(rootPath),
  ]);
  const rawTasks = await Promise.all(candidateTasks.map((task) => source.getTask(task.id)));
  const tasks = rawTasks.map(normalizeTask);
  const rules = toWorkflowRules(config);

  for (const task of tasks) {
    const result = await engine.qualifyTask({
      task,
      siblingTasks: tasks.filter((candidate) => candidate.id !== task.id),
      projectContext,
      repoSnapshot,
      workflowRules: rules,
    });
    await writer.writeQualification(task.id, task.lastEditedTime, result);
    await state.saveQualification(task.id, task.lastEditedTime, result);
    console.log(`Qualified ${task.id}: ${result.action} / ${result.recommendedBackend}`);
  }
}
