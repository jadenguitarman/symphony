import { access } from "node:fs/promises";
import { execFile } from "node:child_process";
import { cwd } from "node:process";
import { join } from "node:path";
import { promisify } from "node:util";
import { loadWorkflowConfig } from "../../config/loadConfig.js";

const execFileAsync = promisify(execFile);

export async function doctorCommand(_args: string[]): Promise<void> {
  const rootPath = cwd();
  const checks: Array<[string, boolean, string]> = [];
  checks.push([".agent/workflow.yaml", await exists(join(rootPath, ".agent", "workflow.yaml")), "Create .agent/workflow.yaml from .agent.example/workflow.yaml."]);
  checks.push(["NOTION_TOKEN", Boolean(process.env.NOTION_TOKEN), "Set NOTION_TOKEN before using Notion commands."]);

  try {
    const config = await loadWorkflowConfig(rootPath);
    checks.push(["Notion data source id", Boolean(config.notion.dataSourceId), "Set notion.data_source_id or NOTION_DATA_SOURCE_ID."]);
    checks.push(["Project id", Boolean(config.projectId), "Set project_id."]);
    checks.push(["Git repository", await commandSucceeds("git", ["rev-parse", "--is-inside-work-tree"], rootPath), "Initialize this project as a git repository before preparing agent workspaces."]);
    checks.push(["GitHub CLI", await commandSucceeds("gh", ["--version"], rootPath), "Install/authenticate gh before PR creation."]);
    checks.push(["Codex CLI", await commandSucceeds("codex", ["--version"], rootPath), "Install Codex CLI before using the Codex coding adapter."]);
    checks.push(["Local LLM endpoint", await endpointResponds(config.qualification.endpoint), `Start local LLM endpoint: ${config.qualification.endpoint}`]);
  } catch (error) {
    checks.push(["Workflow config parse", false, error instanceof Error ? error.message : String(error)]);
  }

  for (const [name, ok, detail] of checks) {
    console.log(`${ok ? "ok" : "fail"} ${name}${ok ? "" : ` - ${detail}`}`);
  }
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function commandSucceeds(command: string, args: string[], cwdPath: string): Promise<boolean> {
  try {
    await execFileAsync(command, args, { cwd: cwdPath, timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function endpointResponds(endpoint: string): Promise<boolean> {
  try {
    const url = new URL(endpoint);
    const root = `${url.protocol}//${url.host}`;
    const res = await fetch(root, { signal: AbortSignal.timeout(3000) });
    return res.status < 500;
  } catch {
    return false;
  }
}
