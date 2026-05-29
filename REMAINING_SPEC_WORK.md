# Remaining Spec Work

This document tracks what remains to implement or harden from `SPEC.md` as of the current codebase.

## Current Baseline

Implemented at a functional scaffold level:

- Global `symphony` CLI command.
- Notion data source schema preset.
- Notion task listing, task fetch, update, comments, child creation, and child linking.
- Task normalization.
- Local LLM qualification adapter with LM Studio model discovery.
- Qualification write-back to Notion.
- Approval/readiness gate.
- Material edit requalification and approval invalidation checks.
- Workspace branch/worktree preparation.
- Context pack builder.
- Local coding agent adapter using constrained patch output.
- Codex adapter using `codex exec`.
- Agent execution service.
- Validation runner, diff inspection, advisory acceptance check.
- Git commit/push and GitHub PR creation through `gh`.
- File-backed local state.
- Basic tests for pure policy/helpers.

## Highest Priority Remaining Work

### 1. End-to-End Live Task Validation

The system has not yet been proven against a real approved Notion task in a target repository.

Needed:

- Create representative Notion tasks for:
  - `Needs Triage`
  - `Ready for Approval`
  - `Approved for Agent`
  - split recommendation
  - duplicate/merge recommendation
  - missing context
  - local-agent task
  - Codex task
- Run:
  - `symphony qualify`
  - manual Notion approval
  - `symphony run-approved`
  - validation
  - PR creation
  - Notion review update
- Confirm Notion fields are written correctly and no human-authored fields are overwritten.

Blocker: requires real tasks in the configured Notion data source and a target repo with a GitHub remote.

### 2. Replace File State Store With SQLite

`SPEC.md` recommends SQLite for structured run/task state. Current implementation uses JSON files in `.agent/state`.

Needed:

- Implement SQLite-backed state store.
- Persist:
  - task runs
  - qualification events
  - agent logs
  - context pack paths
  - retry count
  - crash recovery state
- Add migration/init command or automatic DB initialization.
- Keep JSON store only as a dev fallback if useful.

### 3. Robust Notion Property Mapping

The current Notion adapter handles the required happy path, but the mapper is still narrow.

Needed:

- Fetch and preserve full page body beyond the first 100 blocks.
- Handle paginated block children.
- Handle nested blocks and richer markdown conversion.
- Support Notion relation property shape variations.
- Confirm self-relations for parent/child tasks work consistently with current Notion API.
- Add stronger validation that the data source has the expected schema before running commands.
- Decide whether `Status` should remain `select` or support an existing Notion `status` property if a user already has one.

### 4. Split/Merge/Dependency Automation Integration

Planner modules exist, but they are not fully wired into the qualification lifecycle.

Needed:

- In `qualify`, apply split recommendation behavior:
  - if `Allow Split` is false: write recommendation only
  - if `Allow Split` is true: create child tasks, link them, update parent
- In `qualify`, apply merge recommendation behavior:
  - if `Allow Merge` is false: write recommendation only
  - if `Allow Merge` is true and confidence is high: mark duplicates/merged
- Write dependency edges back to Notion.
- Detect circular dependency chains.
- Detect tasks that should not run in parallel.

### 5. Safer Local Coding Agent

The local agent is constrained to a patch-only flow, but it still depends on model output quality.

Needed:

- Add patch validation before `git apply`.
- Limit patch size and touched files.
- Reject patches touching forbidden files before applying.
- Enforce expected file scope.
- Add retry/re-prompt behavior when the model returns malformed JSON or an invalid diff.
- Capture local agent logs in the state store.
- Add tests for malformed patch handling.

### 6. Codex Adapter Hardening

The Codex adapter runs `codex exec`, but production safety needs more controls.

Needed:

- Capture structured JSON events with `--json`.
- Persist full Codex logs to state.
- Add timeout handling.
- Add cancellation support for `stop(runId)`.
- Detect no-op runs before validation.
- Decide model/profile configuration strategy.
- Confirm `--ask-for-approval never` is acceptable for the worktree sandbox, or make it configurable.

### 7. PR Flow Hardening

PR creation exists through `gh`, but needs edge-case handling.

Needed:

- Detect and handle no staged changes before commit.
- Handle existing branch/worktree collisions.
- Handle existing open PR for the branch.
- Push retry behavior.
- Better PR URL parsing from `gh`.
- Add `LocalOnlyPatchAdapter` fallback for repos without GitHub remote.
- Write richer review notes and risk flags into the PR body.

### 8. Validation Completeness

Validation currently runs configured commands and checks forbidden files/no-op diffs.

Needed:

- Add protected branch check into validation output.
- Add explicit lint/typecheck/test categorization instead of raw command names only.
- Include command stdout/stderr artifacts in state.
- Add acceptance check output as persisted structured state.
- Make validation command timeout configurable.
- Support package-manager autodetection defaults when validation commands are absent.

## Medium Priority Remaining Work

### 9. Configuration System

The current YAML parser is intentionally minimal and regex-based.

Needed:

- Use a real YAML parser.
- Support repo-local config plus global defaults.
- Add `symphony init` to create `.agent/` config in a target repo.
- Add config validation with useful errors.
- Add support for per-project Notion data sources.
- Add configurable protected branches, worktree directory, timeouts, agent policies, and PR settings.

### 10. CLI Usability

Needed:

- Add `symphony init`.
- Add `symphony status`.
- Add `symphony runs`.
- Add `symphony logs --run RUN_ID`.
- Add `symphony cleanup-worktrees`.
- Add `--dry-run` to `qualify`, `run-approved`, and `run-task`.
- Add `--json` output for automation.

### 11. Doctor Improvements

Current `doctor` checks the core dependencies.

Needed:

- Verify GitHub auth with `gh auth status`.
- Verify remote exists and current user can push.
- Verify base branch exists locally/remotely.
- Verify Notion schema compatibility, not just data source ID presence.
- Verify LM Studio model can complete a small JSON response.
- Verify Codex auth via `codex doctor` parsing.

### 12. Notion Approval Semantics

Needed:

- Store `Agent Approved Version` only when approval is observed or execution begins.
- Consider automatically unsetting `Agent Eligible` after material edits.
- Decide whether the orchestrator is allowed to clear `Agent Approved`; spec suggests not self-approving, but failure behavior is configurable.
- Add clearer comments when approval is stale.

### 13. State Recovery and Concurrency

Needed:

- Resume interrupted runs.
- Prevent two `symphony run-approved` processes from taking the same task.
- Add task/run locks.
- Enforce `max_parallel_runs`.
- Handle stale worktrees.
- Add retry counts and backoff.

### 14. Security and Policy Expansion

Needed:

- Expand hard-block term detection.
- Distinguish warning, manual-only, and hard-block safety decisions.
- Validate that human backend overrides cannot downgrade unsafe tasks.
- Add production-secret/environment scanning.
- Prevent accidental inclusion of `.env` or secrets in PR diffs.

## Lower Priority Remaining Work

### 15. Better Qualification Prompts

Needed:

- Dedicated prompt files for:
  - split planning
  - merge planning
  - dependency planning
  - acceptance checking
- Add schema examples to prompts.
- Add stronger JSON schema validation.
- Add confidence thresholds and fallback behavior.

### 16. Better Repo Snapshot

Current snapshot is file-list and git status oriented.

Needed:

- Include package manager, scripts, dependency manifest, test structure, and framework hints.
- Avoid sending very large file lists.
- Include likely relevant files based on task title/body.
- Add repo summary cache.

### 17. More Tests

Needed:

- Notion mapper tests.
- Context writer tests.
- Readiness gate tests.
- Safety rules tests.
- Workspace manager tests with a temporary git repo.
- Validation runner tests.
- PR body tests.
- CLI smoke tests.
- Mock LM Studio tests.
- Mock Notion API tests.

### 18. Packaging

Needed:

- Replace manual `~/.local/bin/symphony` symlink with a repeatable install path.
- Add release packaging.
- Add README installation instructions.
- Add version command.
- Decide whether this should be published as an npm package or installed from source.

## Known Design Decisions To Revisit

- `Status` is implemented as a Notion `select` property because the public API cannot update status schema options the same way. If the user wants native Notion `status`, the adapter needs compatibility handling.
- Local agent currently returns a unified diff instead of using an interactive tool loop. This is safer and simpler but less capable.
- File state store is acceptable for development, but SQLite is still the spec target.
- PR creation assumes GitHub CLI and GitHub remote.
- Model auto-selection uses the first LM Studio model unless `LOCAL_LLM_MODEL` or `--select-model` is provided.

## Next Recommended Implementation Order

1. Add `symphony init`.
2. Replace JSON file state with SQLite.
3. Create mock Notion + mock LM Studio tests.
4. Wire split/merge/dependency planner actions into `qualify`.
5. Harden local agent patch validation.
6. Run an end-to-end task through a real target repo.
7. Harden PR creation and recovery behavior based on the first real run.
