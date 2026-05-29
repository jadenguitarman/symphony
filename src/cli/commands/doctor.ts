import { access } from "node:fs/promises";
import { execFile } from "node:child_process";
import { cwd } from "node:process";
import { join } from "node:path";
import { promisify } from "node:util";
import { loadWorkflowConfig } from "../../config/loadConfig.js";
import { listLocalLlmModels } from "../../config/localLlmModels.js";
import { NotionHttpTaskSource } from "../../notion/NotionHttpTaskSource.js";

const execFileAsync = promisify(execFile);

export async function doctorCommand(_args: string[]): Promise<void> {
  const rootPath = cwd();
  const checks: Array<[string, boolean, string]> = [];
  checks.push([".agent/workflow.yaml", await exists(join(rootPath, ".agent", "workflow.yaml")), "Create .agent/workflow.yaml from .agent.example/workflow.yaml."]);
  checks.push(["NOTION_TOKEN", Boolean(process.env.NOTION_TOKEN), "Set NOTION_TOKEN before using Notion commands."]);

  try {
    const config = await loadWorkflowConfig(rootPath);
    checks.push(["Notion data source id", Boolean(config.notion.dataSourceId), "Set notion.data_source_id or NOTION_DATA_SOURCE_ID."]);
    if (process.env.NOTION_TOKEN && config.notion.dataSourceId) {
      const schema = await new NotionHttpTaskSource({ token: process.env.NOTION_TOKEN, dataSourceId: config.notion.dataSourceId }).validateTaskDatabase();
      checks.push(["Notion schema", schema.ok, `Run symphony preset-notion. Missing: ${schema.missing.join(", ")}`]);
    }
    checks.push(["Project id", Boolean(config.projectId), "Set project_id."]);
    checks.push(["Git repository", await commandSucceeds("git", ["rev-parse", "--is-inside-work-tree"], rootPath), "Initialize this project as a git repository before preparing agent workspaces."]);
    checks.push(["Git remote", await commandSucceeds("git", ["remote", "get-url", "origin"], rootPath), "Add a GitHub origin remote before PR creation."]);
    checks.push(["Base branch", await commandSucceeds("git", ["rev-parse", "--verify", config.defaultBaseBranch], rootPath), `Create or fetch base branch ${config.defaultBaseBranch}.`]);
    checks.push(["GitHub CLI", await commandSucceeds("gh", ["--version"], rootPath), "Install/authenticate gh before PR creation."]);
    checks.push(["GitHub auth", await commandSucceeds("gh", ["auth", "status"], rootPath), "Authenticate gh before PR creation."]);
    checks.push(["Codex CLI", await commandSucceeds("codex", ["--version"], rootPath), "Install Codex CLI before using the Codex coding adapter."]);
    const models = await localModels(config.qualification.endpoint);
    checks.push(["Local LLM endpoint", models.ok, `Start local LLM endpoint: ${config.qualification.endpoint}`]);
    if (models.ok) console.log(`Using ${models.models[0]} model`);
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

async function localModels(endpoint: string): Promise<{ ok: boolean; models: string[] }> {
  try {
    const models = await listLocalLlmModels(endpoint);
    return { ok: models.length > 0, models };
  } catch {
    return { ok: false, models: [] };
  }
}
