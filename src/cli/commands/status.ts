import { cwd } from "node:process";
import { StateStore } from "../../state/StateStore.js";

export async function statusCommand(): Promise<void> {
  const state = new StateStore(cwd());
  await state.init();
  const runs = await state.listRuns();
  const counts = new Map<string, number>();
  for (const run of runs) counts.set(run.status, (counts.get(run.status) ?? 0) + 1);
  console.log(`Runs: ${runs.length}`);
  for (const [status, count] of counts) console.log(`${status}: ${count}`);
}
