# Live MVP Scenario Suite

MVP sign-off requires these live scenarios to pass against Notion, LM Studio, GitHub, and a target repo.

- `Needs Triage` task qualifies and writes risk/backend/context to Notion.
- Missing-context task moves to `Needs Context`.
- Material edit after approval invalidates eligibility and skips execution.
- Local Agent task produces a ready GitHub PR and Notion review update.
- Codex task produces a ready GitHub PR and Notion review update.
- High-confidence split creates child tasks.
- High-confidence merge/duplicate marks related tasks.
- Blocked/manual-only task refuses execution.
- Critical task refuses execution without override and runs only with override/config permission.
- Failed run keeps approval, marks task `Failed`, writes error, preserves logs.
- Parallel `run-approved` respects `max_parallel_runs` and does not double-claim tasks.
- PR merge cleanup removes worktree while preserving artifacts.
