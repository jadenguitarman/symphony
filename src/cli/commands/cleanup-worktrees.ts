import { cwd } from "node:process";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GitHubAdapter } from "../../git/GitHubAdapter.js";
import { StateStore } from "../../state/StateStore.js";

const execFileAsync = promisify(execFile);

export async function cleanupWorktreesCommand(): Promise<void> {
  const rootPath = cwd();
  const state = new StateStore(rootPath);
  await state.init();
  const runs = await state.listRuns();
  for (const run of runs.filter((item) => item.prUrl && item.workspacePath && item.cleanupStatus !== "removed")) {
    const pr = await new GitHubAdapter(rootPath).getPullRequestState(run.prUrl!);
    if (!pr.merged) continue;
    await execFileAsync("git", ["worktree", "remove", run.workspacePath!, "--force"], { cwd: rootPath });
    if (run.branchName) {
      await execFileAsync("git", ["branch", "-D", run.branchName], { cwd: rootPath }).catch(() => undefined);
      await execFileAsync("git", ["push", "origin", "--delete", run.branchName], { cwd: rootPath }).catch(() => undefined);
    }
    await state.updateRun(run.id, { cleanupStatus: "removed" });
    console.log(`Removed worktree for ${run.id}`);
  }
}
