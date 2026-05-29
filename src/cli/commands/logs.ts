import { cwd } from "node:process";
import { readFile } from "node:fs/promises";
import { StateStore } from "../../state/StateStore.js";
import { readOption } from "../args.js";

export async function logsCommand(args: string[]): Promise<void> {
  const runId = readOption(args, "run");
  if (!runId) throw new Error("logs requires --run RUN_ID.");
  const state = new StateStore(cwd());
  await state.init();
  const logPath = await state.latestLogPath(runId);
  if (!logPath) throw new Error(`No logs found for run: ${runId}`);
  console.log(await readFile(logPath, "utf8"));
}
