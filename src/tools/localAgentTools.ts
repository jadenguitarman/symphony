import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { evaluateCommandPolicy } from "./commandPolicy.js";
import { evaluateFilePolicy } from "./filePolicy.js";

const execFileAsync = promisify(execFile);

export class LocalAgentTools {
  constructor(private readonly workspacePath: string) {}

  async listFiles(path = "."): Promise<string[]> {
    this.assertFileAllowed(path);
    return this.walk(path);
  }

  async readFile(path: string): Promise<string> {
    this.assertFileAllowed(path);
    return readFile(join(this.workspacePath, path), "utf8");
  }

  async writeFile(path: string, content: string): Promise<void> {
    this.assertFileAllowed(path);
    await writeFile(join(this.workspacePath, path), content, "utf8");
  }

  async searchText(query: string): Promise<string> {
    return this.runCommand(`rg ${shellToken(query)}`);
  }

  async runCommand(command: string): Promise<string> {
    const decision = evaluateCommandPolicy(command);
    if (!decision.allowed) throw new Error(decision.reason);
    const [cmd, ...args] = command.split(" ");
    const { stdout, stderr } = await execFileAsync(cmd, args, { cwd: this.workspacePath });
    return [stdout, stderr].filter(Boolean).join("\n");
  }

  async gitStatus(): Promise<string> {
    return this.runCommand("git status");
  }

  async gitDiff(): Promise<string> {
    return this.runCommand("git diff");
  }

  private assertFileAllowed(path: string): void {
    const decision = evaluateFilePolicy(this.workspacePath, path);
    if (!decision.allowed) throw new Error(decision.reason);
  }

  private async walk(path: string, acc: string[] = []): Promise<string[]> {
    const entries = await readdir(join(this.workspacePath, path), { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
      const child = path === "." ? entry.name : `${path}/${entry.name}`;
      if (entry.isDirectory()) await this.walk(child, acc);
      else acc.push(child);
      if (acc.length >= 500) break;
    }
    return acc;
  }
}

function shellToken(value: string): string {
  return value.replace(/[^A-Za-z0-9_./:-]/g, "");
}
