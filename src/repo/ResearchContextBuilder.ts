import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { NormalizedTask } from "../tasks/taskTypes.js";
import { resolveValidationCommands } from "../validation/validationCommands.js";

const execFileAsync = promisify(execFile);

export type ResearchContext = {
  packageJson?: string;
  validationCommands: string[];
  validationProbe: Array<{ command: string; status: "passed" | "failed"; output: string }>;
  relevantSnippets: Array<{ file: string; snippet: string }>;
};

export async function buildResearchContext(rootPath: string, task: NormalizedTask, configuredValidation: string[]): Promise<ResearchContext> {
  const validationCommands = await resolveValidationCommands(rootPath, configuredValidation);
  const relevantFiles = await findRelevantFiles(rootPath, task);
  const [packageJson, validationProbe, relevantSnippets] = await Promise.all([
    readOptional(join(rootPath, "package.json")),
    runValidationProbe(rootPath, validationCommands),
    Promise.all(relevantFiles.map(async (file) => ({ file, snippet: (await readOptional(join(rootPath, file)))?.slice(0, 4000) ?? "" }))),
  ]);
  return { packageJson, validationCommands, validationProbe, relevantSnippets: relevantSnippets.filter((item) => item.snippet.trim()) };
}

function terms(task: NormalizedTask): string[] {
  return `${task.title} ${task.description}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length >= 4)
    .slice(0, 8);
}

async function findRelevantFiles(rootPath: string, task: NormalizedTask): Promise<string[]> {
  const query = terms(task).join("|");
  if (!query) return [];
  try {
    const { stdout } = await execFileAsync("rg", ["-l", "-i", query, "."], { cwd: rootPath, timeout: 10000, maxBuffer: 1024 * 1024 });
    return stdout.split(/\r?\n/).map((line) => line.replace(/^\.\//, "").trim()).filter(Boolean).filter((file) => !file.startsWith("dist/") && !file.startsWith("node_modules/")).slice(0, 8);
  } catch {
    return [];
  }
}

async function runValidationProbe(rootPath: string, commands: string[]): Promise<ResearchContext["validationProbe"]> {
  const probes: ResearchContext["validationProbe"] = [];
  for (const command of commands.slice(0, 3)) {
    const [cmd, ...args] = command.split(" ");
    try {
      const { stdout, stderr } = await execFileAsync(cmd, args, { cwd: rootPath, timeout: 120000, maxBuffer: 1024 * 1024 });
      probes.push({ command, status: "passed", output: [stdout, stderr].filter(Boolean).join("\n").slice(0, 2000) });
    } catch (error) {
      probes.push({ command, status: "failed", output: error instanceof Error ? error.message.slice(0, 2000) : String(error).slice(0, 2000) });
    }
  }
  return probes;
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
}
