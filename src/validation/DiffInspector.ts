import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type DiffInspection = {
  changedFiles: string[];
  diff: string;
  hasChanges: boolean;
};

export class DiffInspector {
  constructor(private readonly workspacePath: string) {}

  async inspect(): Promise<DiffInspection> {
    const [files, diff] = await Promise.all([this.changedFiles(), this.diff()]);
    return {
      changedFiles: files,
      diff,
      hasChanges: files.length > 0 || diff.trim().length > 0,
    };
  }

  private async changedFiles(): Promise<string[]> {
    const { stdout } = await execFileAsync("git", ["diff", "--name-only", "HEAD"], { cwd: this.workspacePath });
    return stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  }

  private async diff(): Promise<string> {
    const { stdout } = await execFileAsync("git", ["diff", "--", "."], { cwd: this.workspacePath, maxBuffer: 1024 * 1024 * 10 });
    return stdout;
  }
}
