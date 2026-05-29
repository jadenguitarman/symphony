import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cwd } from "node:process";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

export async function initCommand(): Promise<void> {
  const rootPath = cwd();
  const rl = createInterface({ input, output });
  try {
    const projectId = await ask(rl, "Project id", "symphony");
    const dataSourceId = await ask(rl, "Notion data source id", process.env.NOTION_DATA_SOURCE_ID ?? "");
    const baseBranch = await ask(rl, "Default base branch", "main");
    const validation = await ask(rl, "Validation commands (comma-separated, blank for auto-detect)", "");
    await mkdir(join(rootPath, ".agent"), { recursive: true });
    await writeFile(join(rootPath, ".agent", "workflow.yaml"), workflowYaml({ projectId, dataSourceId, baseBranch, validation }), "utf8");
    await writeFile(join(rootPath, ".agent", "project-context.md"), "# Project Context\n\nDescribe this repository.\n", "utf8");
    await writeFile(join(rootPath, ".agent", "coding-standards.md"), "# Coding Standards\n\nKeep changes scoped and reviewed.\n", "utf8");
    await writeFile(join(rootPath, ".agent", "testing.md"), "# Testing\n\nValidation is auto-detected unless commands are configured.\n", "utf8");
    await writeFile(join(rootPath, ".agent", "review-checklist.md"), "# Review Checklist\n\n- Acceptance criteria addressed.\n- Validation included.\n", "utf8");
    await writeFile(join(rootPath, ".agent", "safety.md"), "# Safety\n\nDo not deploy, mutate production data, or expose secrets.\n", "utf8");
    await writeFile(join(rootPath, ".env.example"), "NOTION_TOKEN=\nNOTION_DATA_SOURCE_ID=\nLOCAL_LLM_ENDPOINT=\nLOCAL_LLM_MODEL=\n", "utf8");
    console.log("Initialized .agent configuration.");
  } finally {
    rl.close();
  }
}

async function ask(rl: ReturnType<typeof createInterface>, label: string, fallback: string): Promise<string> {
  const answer = await rl.question(`${label}${fallback ? ` [${fallback}]` : ""}: `);
  return answer.trim() || fallback;
}

function workflowYaml(input: { projectId: string; dataSourceId: string; baseBranch: string; validation: string }): string {
  const commands = input.validation.split(",").map((item) => item.trim()).filter(Boolean);
  return `project_id: ${input.projectId}
default_base_branch: ${input.baseBranch}
protected_branches:
  - main
  - master
  - production
notion:
  data_source_id: "${input.dataSourceId}"
agents:
  default_backend: Local Agent
  allow_codex: true
  allow_local_agent: true
  max_parallel_runs: 2
qualification:
  model: local
  require_requalification_after_human_edit: true
  write_context_to_notion: true
execution:
  require_agent_approved_checkbox: true
  create_pr: true
  allow_direct_push_to_main: false
  allow_agent_merge: false
validation:
  commands:
${commands.length ? commands.map((command) => `    - ${command}`).join("\n") : ""}
safety:
  block_deploy_commands: true
  block_production_env: true
  require_manual_for_migrations: true
  require_manual_for_auth: true
  require_manual_for_billing: true
  allow_critical_agent_override: true
`;
}
