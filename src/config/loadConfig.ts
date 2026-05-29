import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import type { ProjectContext } from "../tasks/taskTypes.js";
import type { WorkflowConfig } from "./schema.js";

export const defaultLocalLlmEndpoint = "http://192.168.0.103:1234/v1/chat/completions";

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
  const doc = (parse(text) ?? {}) as Record<string, any>;
  const qualification = doc.qualification ?? {};
  const notion = doc.notion ?? {};
  const agents = doc.agents ?? {};
  const execution = doc.execution ?? {};
  const validation = doc.validation ?? {};
  const safety = doc.safety ?? {};
  return {
    projectId: stringValue(doc.project_id),
    defaultBaseBranch: stringValue(doc.default_base_branch, "main"),
    protectedBranches: stringArray(doc.protected_branches),
    notion: {
      databaseId: expandEnv(stringValue(notion.database_id)),
      dataSourceId: expandEnv(stringValue(notion.data_source_id, stringValue(notion.database_id))),
    },
    agents: {
      defaultBackend: stringValue(agents.default_backend, "Local Agent"),
      allowCodex: booleanValue(agents.allow_codex, true),
      allowLocalAgent: booleanValue(agents.allow_local_agent, true),
      maxParallelRuns: numberValue(agents.max_parallel_runs, 1),
    },
    qualification: {
      endpoint: normalizeLocalLlmEndpoint(expandEnv(stringValue(qualification.endpoint, process.env.LOCAL_LLM_ENDPOINT ?? defaultLocalLlmEndpoint))),
      model: process.env.LOCAL_LLM_MODEL ?? stringValue(qualification.model, "local"),
      timeoutMs: Number(process.env.LOCAL_LLM_TIMEOUT_MS ?? 120000),
      requireRequalificationAfterHumanEdit: booleanValue(qualification.require_requalification_after_human_edit, true),
      writeContextToNotion: booleanValue(qualification.write_context_to_notion, true),
    },
    execution: {
      requireAgentApprovedCheckbox: booleanValue(execution.require_agent_approved_checkbox, true),
      createPr: booleanValue(execution.create_pr, true),
      allowDirectPushToMain: booleanValue(execution.allow_direct_push_to_main, false),
      allowAgentMerge: booleanValue(execution.allow_agent_merge, false),
    },
    validation: { commands: stringArray(validation.commands) },
    safety: {
      requireCriticalOverride: true,
      blockDeployCommands: booleanValue(safety.block_deploy_commands, true),
      blockProductionEnv: booleanValue(safety.block_production_env, true),
      requireManualForMigrations: booleanValue(safety.require_manual_for_migrations, true),
      requireManualForAuth: booleanValue(safety.require_manual_for_auth, true),
      requireManualForBilling: booleanValue(safety.require_manual_for_billing, true),
      allowCriticalAgentOverride: booleanValue(safety.allow_critical_agent_override, true),
    },
  };
}

async function readOptional(path: string): Promise<string> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return "";
  }
}

function stringValue(value: unknown, fallback = ""): string {
  if (value === undefined || value === null || value === "") return fallback;
  return String(value);
}

function numberValue(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  return String(value).toLowerCase() === "true";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

function expandEnv(value: string): string {
  return value.replace(/\$\{([^}]+)\}/g, (_, name: string) => process.env[name] ?? "");
}

function normalizeLocalLlmEndpoint(value: string): string {
  const withScheme = /^https?:\/\//.test(value) ? value : `http://${value}`;
  const url = new URL(withScheme);
  if (url.pathname === "/" || url.pathname === "") url.pathname = "/v1/chat/completions";
  return url.toString();
}
