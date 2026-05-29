# Symphony Architecture

## Data Flow

1. `symphony qualify` reads candidate tasks from Notion.
2. The task normalizer creates a stable internal task shape.
3. The research phase reads repo context and may run validation/test commands.
4. The local LLM qualifies tasks and proposes backend/risk/splits/merges/dependencies.
5. Qualification output is written to Notion and persisted to SQLite.
6. `symphony run-approved` re-reads approved tasks from Notion.
7. Readiness and safety gates block stale, ambiguous, unsafe, or unauthorized tasks.
8. Symphony creates a task worktree/branch.
9. A context pack is built and passed to Local Agent or Codex.
10. Changes are validated, committed, pushed, and opened as a GitHub PR.
11. PR and validation results are written back to Notion.

## Adapter Contracts

- `NotionTaskSource`: all Notion reads/writes.
- `QualificationModelAdapter`: qualification, split, merge, dependency analysis.
- `CodingAgentAdapter`: isolated code execution.
- `GitHubAdapter`: GitHub PR operations through `gh`.
- `StateStore`: SQLite persistence and locks.

## State

SQLite lives under `.agent/state/symphony.sqlite` in the target repo.

Stored records include:

- task runs
- qualification events
- logs
- context packs
- validation results
- acceptance checks
- locks
- cleanup status

## Locking and Concurrency

`run-approved` acquires a SQLite lock and processes up to `agents.max_parallel_runs` tasks. The lock prevents duplicate pickup across concurrent invocations.

## Validation and Acceptance

Validation runs configured commands, or auto-detected package scripts when no commands are configured. Diff inspection blocks no-op runs. Acceptance checking is advisory and uses the local LLM to compare criteria against summary, diff, and validation output.
