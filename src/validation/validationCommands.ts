import { readFile } from "node:fs/promises";
import { accessSync } from "node:fs";
import { join } from "node:path";

export async function resolveValidationCommands(rootPath: string, configured: string[]): Promise<string[]> {
  if (configured.length) return configured;
  const pkg = await readPackageJson(rootPath);
  const scripts = pkg?.scripts ?? {};
  const commands: string[] = [];
  if (scripts.typecheck) commands.push(`${packageRunner(rootPath)} run typecheck`);
  if (scripts.lint) commands.push(`${packageRunner(rootPath)} run lint`);
  if (scripts.test) commands.push(`${packageRunner(rootPath)} test`);
  return commands;
}

async function readPackageJson(rootPath: string): Promise<{ scripts?: Record<string, string> } | undefined> {
  try {
    return JSON.parse(await readFile(join(rootPath, "package.json"), "utf8")) as { scripts?: Record<string, string> };
  } catch {
    return undefined;
  }
}

function packageRunner(rootPath: string): "pnpm" | "yarn" | "npm" {
  return hasFile(rootPath, "pnpm-lock.yaml") ? "pnpm" : hasFile(rootPath, "yarn.lock") ? "yarn" : "npm";
}

function hasFile(rootPath: string, file: string): boolean {
  try {
    accessSync(join(rootPath, file));
    return true;
  } catch {
    return false;
  }
}
