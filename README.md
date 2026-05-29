# Symphony

Symphony is a Notion-controlled coding-agent orchestrator. It reads approved tasks from a Notion data source, qualifies them with a local LLM, prepares isolated git worktrees, runs either the Local Agent or Codex, validates changes, opens GitHub PRs, and writes results back to Notion.

## Install

From this repository:

```bash
npm install
npm run build
ln -sf "$(pwd)/dist/cli/index.js" "$HOME/.local/bin/symphony"
```

Ensure `$HOME/.local/bin` is on `PATH`.

## Initialize A Target Repo

Run this inside the repository agents should edit:

```bash
symphony init
```

The wizard creates `.agent/workflow.yaml`, supporting context docs, and `.env.example`.

Required environment:

```bash
NOTION_TOKEN=...
NOTION_DATA_SOURCE_ID=...
```

Optional environment:

```bash
LOCAL_LLM_ENDPOINT=http://192.168.0.103:1234/v1/chat/completions
LOCAL_LLM_MODEL=qwen3-coder-30b-a3b-instruct
```

If no model is configured, Symphony queries LM Studio `/v1/models`, chooses one, and prints `Using xyz model`.

## Notion Setup

Run:

```bash
symphony preset-notion
```

Symphony uses a Notion `select` property for `Status`. Native Notion `status` is intentionally out of scope for MVP because schema updates are less predictable through the API.

## Command Lifecycle

```bash
symphony doctor
symphony qualify
symphony run-approved
symphony run-task --task NOTION_TASK_ID
symphony validate --run RUN_ID
symphony runs
symphony logs --run RUN_ID
symphony cleanup-worktrees
```

Use `--dry-run` on `qualify`, `run-approved`, and `run-task` to inspect decisions without mutating Notion or code. Use `--json` for machine-readable output where supported.

## Safety Model

- No task runs unless `Agent Approved` is true.
- Approved tasks are re-read from Notion immediately before execution.
- Material edits after approval invalidate eligibility and require human review.
- Agents work in isolated worktrees and task branches.
- Protected branches are never committed to or pushed.
- Critical tasks require `Critical Agent Override` and workflow permission.
- Failures keep `Agent Approved`, mark the task `Failed`, and write the error to Notion.
- PRs are normal ready-for-review GitHub PRs.

## Troubleshooting

Run:

```bash
symphony doctor
```

It checks config, Notion schema, git repo state, GitHub CLI/auth, Codex CLI, and LM Studio availability.
