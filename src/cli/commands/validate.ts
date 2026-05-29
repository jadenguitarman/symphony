import { cwd } from "node:process";
import { loadWorkflowConfig } from "../../config/loadConfig.js";
import { FileStateStore } from "../../state/FileStateStore.js";
import { ValidationRunner } from "../../validation/ValidationRunner.js";
import { readOption } from "../args.js";

export async function validateCommand(args: string[] = []): Promise<void> {
  const runId = readOption(args, "run");
  if (!runId) throw new Error("validate requires --run RUN_ID.");

  const rootPath = cwd();
  const config = await loadWorkflowConfig(rootPath);
  const state = new FileStateStore(rootPath);
  const run = await state.getRun(runId);
  if (!run) throw new Error(`Run not found: ${runId}`);
  if (!run.workspacePath) throw new Error(`Run has no workspace path: ${runId}`);

  const qualification = run.qualificationSnapshotJson ? JSON.parse(run.qualificationSnapshotJson) as { forbiddenFiles?: string[] } : {};
  const validation = await new ValidationRunner(run.workspacePath).run(config.validation.commands, qualification.forbiddenFiles ?? []);
  await state.updateRun(runId, {
    status: validation.passed ? "validated" : "validation_failed",
    finishedAt: validation.passed ? new Date().toISOString() : undefined,
    error: validation.passed ? undefined : validation.summary,
  });

  console.log(validation.summary);
  for (const check of validation.checks) console.log(`${check.status} ${check.name}`);
}
