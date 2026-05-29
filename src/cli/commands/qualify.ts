import { cwd } from "node:process";
import { loadProjectContext, loadWorkflowConfig } from "../../config/loadConfig.js";
import { toWorkflowRules } from "../../config/schema.js";
import { resolveLocalLlmModel } from "../../config/localLlmModels.js";
import { ContextWriter } from "../../context/ContextWriter.js";
import { NotionHttpTaskSource } from "../../notion/NotionHttpTaskSource.js";
import { LocalLLMQualificationAdapter } from "../../qualification/LocalLLMQualificationAdapter.js";
import { QualificationEngine } from "../../qualification/QualificationEngine.js";
import { buildRepoSnapshot } from "../../repo/repoSnapshot.js";
import { buildResearchContext } from "../../repo/ResearchContextBuilder.js";
import { StateStore } from "../../state/StateStore.js";
import { normalizeTask } from "../../tasks/normalizeTask.js";
import { readOption } from "../args.js";
import { applySplitPlan, splitPlanFromQualification } from "../../qualification/SplitPlanner.js";
import { applyMergeRecommendation, mergePlansFromQualification } from "../../qualification/MergePlanner.js";
import { dependencyPlanFromQualifications } from "../../qualification/DependencyPlanner.js";

export async function qualifyCommand(args: string[]): Promise<void> {
  const rootPath = cwd();
  const config = await resolveLocalLlmModel(await loadWorkflowConfig(rootPath), { selectModel: process.env.SYMPHONY_SELECT_MODEL === "1" });
  const projectId = readOption(args, "project") ?? config.projectId;
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN is required for qualify.");

  const source = new NotionHttpTaskSource({ token, dataSourceId: config.notion.dataSourceId });
  const state = new StateStore(rootPath);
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
  const results = [];
  const dryRun = process.env.SYMPHONY_DRY_RUN === "1";

  for (const task of tasks) {
    const researchContext = await buildResearchContext(rootPath, task, rules.validationCommands);
    const result = await engine.qualifyTask({
      task,
      siblingTasks: tasks.filter((candidate) => candidate.id !== task.id),
      projectContext,
      repoSnapshot,
      workflowRules: rules,
      researchContext,
    });
    if (!dryRun) {
      await writer.writeQualification(task.id, task.lastEditedTime, result);
      await state.saveQualification(task.id, task.lastEditedTime, result);
    }
    results.push(result);
    if (!dryRun && result.action === "split_recommended" && result.confidence >= 0.9) {
      await applySplitPlan(source, splitPlanFromQualification(task.id, result), { allowSplit: true });
    }
    if (!dryRun && (result.action === "merge_recommended" || result.action === "duplicate") && result.confidence >= 0.9) {
      for (const plan of mergePlansFromQualification(result)) await applyMergeRecommendation(source, plan, { allowMerge: true });
    }
    if (process.env.SYMPHONY_JSON !== "1") console.log(`${dryRun ? "Would qualify" : "Qualified"} ${task.id}: ${result.action} / ${result.recommendedBackend}`);
  }
  const dependencyPlan = dependencyPlanFromQualifications(results);
  for (const edge of dryRun ? [] : dependencyPlan.edges) {
    await source.appendTaskComment(edge.fromTaskId, `Dependency detected: ${edge.type} ${edge.toTaskId}\n\n${edge.rationale}`);
  }
  if (process.env.SYMPHONY_JSON === "1") console.log(JSON.stringify({ dryRun, results, dependencyPlan }, null, 2));
}
