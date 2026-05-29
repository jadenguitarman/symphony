import { cwd } from "node:process";
import { loadWorkflowConfig } from "../../config/loadConfig.js";
import { StateStore } from "../../state/StateStore.js";
import { ValidationRunner } from "../../validation/ValidationRunner.js";
import { readOption } from "../args.js";
import { resolveValidationCommands } from "../../validation/validationCommands.js";

export async function validateCommand(args: string[] = []): Promise<void> {
  const runId = readOption(args, "run");
  if (!runId) throw new Error("validate requires --run RUN_ID.");

  const rootPath = cwd();
  const config = await loadWorkflowConfig(rootPath);
  const state = new StateStore(rootPath);
  await state.init();
  const run = await state.getRun(runId);
  if (!run) throw new Error(`Run not found: ${runId}`);
  if (!run.workspacePath) throw new Error(`Run has no workspace path: ${runId}`);

  const qualification = run.qualificationSnapshotJson ? JSON.parse(run.qualificationSnapshotJson) as { forbiddenFiles?: string[] } : {};
  const validationCommands = await resolveValidationCommands(run.workspacePath, config.validation.commands);
  const validation = await new ValidationRunner(run.workspacePath).run(validationCommands, qualification.forbiddenFiles ?? []);
  await state.recordValidation(runId, validation);
  await state.updateRun(runId, {
    status: validation.passed ? "validated" : "validation_failed",
    finishedAt: validation.passed ? new Date().toISOString() : undefined,
    error: validation.passed ? undefined : validation.summary,
  });

  console.log(validation.summary);
  for (const check of validation.checks) console.log(`${check.status} ${check.name}`);
}
