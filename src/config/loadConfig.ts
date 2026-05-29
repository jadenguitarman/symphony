import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectContext } from "../tasks/taskTypes.js";
import type { WorkflowConfig } from "./schema.js";

export async function loadWorkflowConfig(rootPath: string): Promise<WorkflowConfig> {
  const path = join(rootPath, ".agent", "workflow.yaml");
  const text = await readFile(path, "utf8");
  return parseWorkflowYaml(text);
}

export async function loadProjectContext(rootPath: string, projectId: string): Promise<ProjectContext> {
  const dir = join(rootPath, ".agent");
  const [overview, codingStandards, testing, reviewChecklist, safety] = await Promise.all([
    readOptional(join(dir, "project-context.md")),
    readOptional(join(dir, "coding-standards.md")),
    readOptional(join(dir, "testing.md")),
    readOptional(join(dir, "review-checklist.md")),
    readOptional(join(dir, "safety.md")),
  ]);
  return { projectId, overview, codingStandards, testing, reviewChecklist, safety };
}

function parseWorkflowYaml(text: string): WorkflowConfig {
  const get = (key: string, fallback = "") => readScalar(text, key) ?? fallback;
  return {
    projectId: get("project_id"),
    defaultBaseBranch: get("default_base_branch", "main"),
    protectedBranches: readList(text, "protected_branches"),
    notion: {
      databaseId: expandEnv(get("database_id")),
      dataSourceId: expandEnv(get("data_source_id", get("database_id"))),
    },
    agents: {
      defaultBackend: get("default_backend", "Local Agent"),
      allowCodex: readBoolean(text, "allow_codex", true),
      allowLocalAgent: readBoolean(text, "allow_local_agent", true),
      maxParallelRuns: Number(get("max_parallel_runs", "1")),
    },
    qualification: {
      endpoint: process.env.LOCAL_LLM_ENDPOINT ?? "http://localhost:11434/api/generate",
      model: get("model", process.env.LOCAL_LLM_MODEL ?? "llama3.1"),
      timeoutMs: Number(process.env.LOCAL_LLM_TIMEOUT_MS ?? 120000),
      requireRequalificationAfterHumanEdit: readBoolean(text, "require_requalification_after_human_edit", true),
      writeContextToNotion: readBoolean(text, "write_context_to_notion", true),
    },
    execution: {
      requireAgentApprovedCheckbox: readBoolean(text, "require_agent_approved_checkbox", true),
      createPr: readBoolean(text, "create_pr", true),
      allowDirectPushToMain: readBoolean(text, "allow_direct_push_to_main", false),
      allowAgentMerge: readBoolean(text, "allow_agent_merge", false),
    },
    validation: { commands: readList(text, "commands") },
    safety: {
      requireCriticalOverride: true,
      blockDeployCommands: readBoolean(text, "block_deploy_commands", true),
      blockProductionEnv: readBoolean(text, "block_production_env", true),
      requireManualForMigrations: readBoolean(text, "require_manual_for_migrations", true),
      requireManualForAuth: readBoolean(text, "require_manual_for_auth", true),
      requireManualForBilling: readBoolean(text, "require_manual_for_billing", true),
    },
  };
}

function readScalar(text: string, key: string): string | undefined {
  const match = text.match(new RegExp(`^\\s*${key}:\\s*(.+?)\\s*$`, "m"));
  return match?.[1]?.replace(/^["']|["']$/g, "");
}

function readBoolean(text: string, key: string, fallback: boolean): boolean {
  const value = readScalar(text, key);
  if (value === undefined) return fallback;
  return value === "true";
}

function readList(text: string, key: string): string[] {
  const match = text.match(new RegExp(`^\\s*${key}:\\s*\\n((?:\\s+-\\s+.+\\n?)+)`, "m"));
  if (!match) return [];
  return match[1].split(/\r?\n/).map((line) => line.match(/^\s+-\s+(.+)$/)?.[1]?.trim()).filter((value): value is string => Boolean(value));
}

async function readOptional(path: string): Promise<string> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return "";
  }
}

function expandEnv(value: string): string {
  return value.replace(/\$\{([^}]+)\}/g, (_, name: string) => process.env[name] ?? "");
}
