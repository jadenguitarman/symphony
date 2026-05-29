import { cwd } from "node:process";
import { StateStore } from "../../state/StateStore.js";

export async function runsCommand(): Promise<void> {
  const state = new StateStore(cwd());
  await state.init();
  const runs = await state.listRuns();
  for (const run of runs) {
    console.log(`${run.id}\t${run.status}\t${run.notionTaskId}\t${run.branchName ?? ""}\t${run.prUrl ?? ""}`);
  }
}
