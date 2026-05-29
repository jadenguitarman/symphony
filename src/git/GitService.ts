import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isProtectedBranch } from "../workspace/protectedBranches.js";

const execFileAsync = promisify(execFile);

export class GitService {
  constructor(private readonly workspacePath: string, private readonly protectedBranches: string[]) {}

  async currentBranch(): Promise<string> {
    const { stdout } = await execFileAsync("git", ["branch", "--show-current"], { cwd: this.workspacePath });
    return stdout.trim();
  }

  async commitAll(message: string): Promise<void> {
    const branch = await this.currentBranch();
    if (isProtectedBranch(branch, this.protectedBranches)) throw new Error(`Refusing to commit on protected branch: ${branch}`);
    const { stdout } = await execFileAsync("git", ["status", "--porcelain"], { cwd: this.workspacePath });
    if (!stdout.trim()) throw new Error("No changes to commit.");
    await execFileAsync("git", ["add", "-A"], { cwd: this.workspacePath });
    await execFileAsync("git", ["commit", "-m", message], { cwd: this.workspacePath });
  }

  async pushBranch(branch: string): Promise<void> {
    if (isProtectedBranch(branch, this.protectedBranches)) throw new Error(`Refusing to push protected branch: ${branch}`);
    await execFileAsync("git", ["push", "-u", "origin", branch], { cwd: this.workspacePath });
  }
}
