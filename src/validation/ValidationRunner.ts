import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type ValidationResult = {
  passed: boolean;
  checks: Array<{ name: string; status: "passed" | "failed" | "skipped"; output?: string }>;
  changedFiles: string[];
  forbiddenChanges: string[];
  summary: string;
};

export class ValidationRunner {
  constructor(private readonly workspacePath: string) {}

  async run(commands: string[], forbiddenFiles: string[]): Promise<ValidationResult> {
    const changedFiles = await this.changedFiles();
    const forbiddenChanges = changedFiles.filter((file) => forbiddenFiles.some((forbidden) => file.startsWith(forbidden) || file === forbidden));
    const checks = [];

    for (const command of commands) {
      try {
        const [cmd, ...args] = command.split(" ");
        const { stdout, stderr } = await execFileAsync(cmd, args, { cwd: this.workspacePath, timeout: 120000 });
        checks.push({ name: command, status: "passed" as const, output: [stdout, stderr].filter(Boolean).join("\n").slice(0, 4000) });
      } catch (error) {
        checks.push({ name: command, status: "failed" as const, output: error instanceof Error ? error.message : String(error) });
      }
    }

    if (!commands.length) checks.push({ name: "validation commands", status: "skipped" as const, output: "No validation commands configured." });
    if (forbiddenChanges.length) checks.push({ name: "forbidden file check", status: "failed" as const, output: forbiddenChanges.join("\n") });
    else checks.push({ name: "forbidden file check", status: "passed" as const });

    const passed = checks.every((check) => check.status !== "failed");
    return {
      passed,
      checks,
      changedFiles,
      forbiddenChanges,
      summary: passed ? "Validation passed." : "Validation failed.",
    };
  }

  private async changedFiles(): Promise<string[]> {
    try {
      const { stdout } = await execFileAsync("git", ["diff", "--name-only", "HEAD"], { cwd: this.workspacePath });
      return stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    } catch {
      return [];
    }
  }
}
