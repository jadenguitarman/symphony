#!/usr/bin/env node
import { cwd } from "node:process";
import { qualifyCommand } from "./commands/qualify.js";
import { doctorCommand } from "./commands/doctor.js";
import { runApprovedCommand } from "./commands/run-approved.js";
import { runTaskCommand } from "./commands/run-task.js";
import { validateCommand } from "./commands/validate.js";
import { presetNotionCommand } from "./commands/preset-notion.js";
import { openPrCommand } from "./commands/open-pr.js";
import { loadEnvFile } from "../config/loadEnv.js";

const [, , command, ...args] = process.argv;
loadEnvFile(cwd());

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
    default:
      printHelp();
      process.exit(command ? 1 : 0);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

function printHelp(): void {
  console.log(`agent-orchestrator

Commands:
  qualify --project PROJECT_ID
  run-approved --project PROJECT_ID
  run-task --task NOTION_TASK_ID
  validate --run RUN_ID
  preset-notion [--force]
  open-pr --run RUN_ID
  doctor
`);
}
