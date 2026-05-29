#!/usr/bin/env node
import { cwd } from "node:process";
import { qualifyCommand } from "./commands/qualify.js";
import { doctorCommand } from "./commands/doctor.js";
import { runApprovedCommand } from "./commands/run-approved.js";
import { runTaskCommand } from "./commands/run-task.js";
import { validateCommand } from "./commands/validate.js";
import { presetNotionCommand } from "./commands/preset-notion.js";
import { openPrCommand } from "./commands/open-pr.js";
import { runsCommand } from "./commands/runs.js";
import { statusCommand } from "./commands/status.js";
import { logsCommand } from "./commands/logs.js";
import { cleanupWorktreesCommand } from "./commands/cleanup-worktrees.js";
import { initCommand } from "./commands/init.js";
import { loadEnvFile } from "../config/loadEnv.js";
import { hasFlag, stripFlags } from "./args.js";

const [, , command, ...rawArgs] = process.argv;
loadEnvFile(cwd());
const selectModel = hasFlag(rawArgs, "s", "select-model");
const dryRun = rawArgs.includes("--dry-run");
const jsonOutput = rawArgs.includes("--json");
const args = stripFlags(rawArgs, [{ short: "s", long: "select-model" }]).filter((arg) => arg !== "--dry-run" && arg !== "--json");
process.env.SYMPHONY_SELECT_MODEL = selectModel ? "1" : "";
process.env.SYMPHONY_DRY_RUN = dryRun ? "1" : "";
process.env.SYMPHONY_JSON = jsonOutput ? "1" : "";

try {
  switch (command) {
    case "qualify":
      await qualifyCommand(args);
      break;
    case "run-approved":
      await runApprovedCommand(args);
      break;
    case "run-task":
      await runTaskCommand(args);
      break;
    case "validate":
      await validateCommand(args);
      break;
    case "doctor":
      await doctorCommand(args);
      break;
    case "preset-notion":
      await presetNotionCommand(args);
      break;
    case "open-pr":
      await openPrCommand(args);
      break;
    case "init":
      await initCommand();
      break;
    case "status":
      await statusCommand();
      break;
    case "runs":
      await runsCommand();
      break;
    case "logs":
      await logsCommand(args);
      break;
    case "cleanup-worktrees":
      await cleanupWorktreesCommand();
      break;
    default:
      printHelp();
      process.exit(command ? 1 : 0);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

function printHelp(): void {
  console.log(`symphony

Commands:
  qualify [--project PROJECT_ID] [-s|--select-model] [--dry-run] [--json]
  run-approved [--project PROJECT_ID] [-s|--select-model] [--dry-run] [--json]
  run-task --task NOTION_TASK_ID [--dry-run] [--json]
  validate --run RUN_ID
  preset-notion [--force]
  open-pr --run RUN_ID
  init
  status
  runs
  logs --run RUN_ID
  cleanup-worktrees
  doctor
`);
}
