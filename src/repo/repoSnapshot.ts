import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { RepoSnapshotSummary } from "../tasks/taskTypes.js";

const execFileAsync = promisify(execFile);

export async function buildRepoSnapshot(rootPath: string): Promise<RepoSnapshotSummary> {
  const [branch, status, files] = await Promise.all([git(rootPath, ["branch", "--show-current"]), git(rootPath, ["status", "--porcelain"]), listFiles(rootPath)]);
  return {
    rootPath,
    currentBranch: branch.trim() || undefined,
    isClean: !status.trim(),
    files,
    packageManager: files.includes("pnpm-lock.yaml") ? "pnpm" : files.includes("yarn.lock") ? "yarn" : files.includes("package-lock.json") ? "npm" : undefined,
  };
}

async function git(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", args, { cwd });
    return stdout;
  } catch {
    return "";
  }
}

async function listFiles(rootPath: string, dir = rootPath, acc: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await listFiles(rootPath, path, acc);
    else acc.push(relative(rootPath, path));
    if (acc.length >= 500) break;
  }
  return acc;
}
