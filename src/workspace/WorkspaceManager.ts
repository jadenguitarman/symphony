import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildTaskBranchName } from "./branchNaming.js";
import { isProtectedBranch } from "./protectedBranches.js";

const execFileAsync = promisify(execFile);

export type PreparedWorkspace = {
  branchName: string;
  workspacePath: string;
};

export class WorkspaceManager {
  constructor(private readonly repoPath: string, private readonly worktreesPath = join(repoPath, ".agent-worktrees")) {}

  async prepareTaskWorkspace(taskId: string, title: string, baseBranch: string, protectedBranches: string[]): Promise<PreparedWorkspace> {
    await this.assertClean();
    if (!baseBranch || isProtectedBranch(buildTaskBranchName(taskId, title), protectedBranches)) {
      throw new Error("Refusing to create a protected or invalid task branch.");
    }
    if (isProtectedBranch(buildTaskBranchName(taskId, title), protectedBranches)) {
      throw new Error("Refusing to create a protected task branch.");
    }

    const branchName = buildTaskBranchName(taskId, title);
    const workspacePath = join(this.worktreesPath, branchName.replaceAll("/", "-"));
    await this.assertBranchAvailable(branchName);
    await mkdir(this.worktreesPath, { recursive: true });
    await execFileAsync("git", ["worktree", "add", "-b", branchName, workspacePath, baseBranch], { cwd: this.repoPath });
    return { branchName, workspacePath };
  }

  private async currentBranch(): Promise<string> {
    const { stdout } = await execFileAsync("git", ["branch", "--show-current"], { cwd: this.repoPath });
    return stdout.trim();
  }

  private async assertClean(): Promise<void> {
    const { stdout } = await execFileAsync("git", ["status", "--porcelain"], { cwd: this.repoPath });
    if (stdout.trim()) throw new Error("Repository has uncommitted changes; refusing to prepare an agent workspace.");
  }

  private async assertBranchAvailable(branchName: string): Promise<void> {
    try {
      await execFileAsync("git", ["rev-parse", "--verify", branchName], { cwd: this.repoPath });
      throw new Error(`Branch already exists: ${branchName}`);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Branch already exists")) throw error;
    }
  }
}
