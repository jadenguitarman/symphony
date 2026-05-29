import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DiffInspector } from "./DiffInspector.js";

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
    const inspection = await new DiffInspector(this.workspacePath).inspect();
    const changedFiles = inspection.changedFiles;
    const forbiddenChanges = changedFiles.filter((file) => forbiddenFiles.some((forbidden) => file.startsWith(forbidden) || file === forbidden));
    const checks = [];
    if (!inspection.hasChanges) checks.push({ name: "git diff review", status: "failed" as const, output: "No changes detected." });
    else checks.push({ name: "git diff review", status: "passed" as const, output: `${changedFiles.length} changed file(s).` });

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
}
