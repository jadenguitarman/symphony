# Spec: Notion-Controlled Multi-Agent Coding Orchestrator

## 1. Purpose

Build a standalone codebase that coordinates software-development tasks stored in Notion and dispatches approved tasks to coding agents. The system should:

1. Read development tasks from a Notion database.
2. Use a local LLM to qualify, classify, split, merge, and contextualize tasks.
3. Respect human edits made in Notion before execution.
4. Require explicit human permission through a Notion checkbox before any coding agent can pick up a task.
5. Route each task to the appropriate execution backend:

   * a simpler local LLM coding agent for small, bounded tasks
   * Codex for harder tasks requiring stronger model/tool use
6. Run each task in an isolated Git branch/workspace.
7. Prevent agents from modifying `master` / `main` directly.
8. Create a PR for completed work.
9. Write PR links, execution summaries, risks, and review notes back to Notion.

Codex CLI is suitable as one execution backend because OpenAI documents it as a local terminal coding agent that can read, change, and run code in the selected directory. ([OpenAI Developers][1]) The Codex system also supports multi-agent coding workflows and PR-oriented development, which fits this architecture. ([OpenAI][2])

---

# 2. Core Design Principles

## 2.1 Notion is the human control plane

Notion is not just a task source. It is the place where humans:

* define tasks
* edit task scope
* add clarifying context
* approve execution
* inspect generated context
* see risk classification
* see branch and PR links
* review execution results
* override LLM decisions

The orchestrator must never assume that a task it read earlier is still valid. Before dispatching an agent, it must re-read the task from Notion and respect the latest human edits.

## 2.2 Local LLM handles task qualification

Do not start with embeddings, vector search, or semantic deduplication infrastructure. The local LLM should perform the main qualification work:

* too large
* too small
* overlapping
* redundant
* duplicate
* underspecified
* missing context
* blocked
* risky
* suitable for local agent
* requires Codex
* requires human review before execution

This keeps the system simpler and makes its reasoning legible because the LLM can write its rationale back to Notion.

## 2.3 Human permission is mandatory

No coding agent can execute a task unless the task has a Notion checkbox property set to true.

Recommended property:

```txt
Agent Approved = true
```

The system may qualify, comment on, split, or propose changes to a task before approval. It may not execute code for that task until approval is granted.

## 2.4 Context must be written back to Notion

Any relevant context produced by the LLM should be visible to the human reviewer in Notion.

Examples:

* why a task is too large
* proposed subtasks
* duplicate/overlap explanation
* missing context questions
* dependency assumptions
* recommended agent backend
* risk level
* expected files
* execution plan
* PR review notes

The task database should become progressively clearer over time.

## 2.5 Agents work only in branches

Agents may:

* create branches
* update their own task branches
* commit changes
* push branches
* open PRs

Agents may not:

* commit to `main`
* commit to `master`
* force-push protected branches
* merge their own PRs
* deploy to production
* modify production data
* bypass review

## 2.6 Adapters isolate model/runtime differences

Both the local LLM and Codex should be accessed through adapters.

There are two separate adapter categories:

1. **Qualification Model Adapters**

   * Used for triage, classification, splitting, merging, context creation.
2. **Coding Agent Adapters**

   * Used for actual repository changes.

Codex and local agents may have different toolsets. Codex can use its native/harnessed tools and configured environment; a local LLM may need a simpler custom toolset with explicit file, shell, and Git operations. Codex CLI’s agent loop is documented as coordinating model inference, tools, prompts, and context management. ([OpenAI][3])

---

# 3. High-Level System Flow

```txt
1. Poll Notion database.
2. Read candidate tasks.
3. Normalize task data.
4. Run local LLM qualification.
5. Write qualification results back to Notion.
6. Propose splits, merges, dependencies, or clarification requests.
7. Wait for human edits and approval.
8. Re-read approved task from Notion.
9. Re-run final readiness check against latest task content.
10. Select execution backend: local coding agent or Codex.
11. Create isolated Git branch/workspace.
12. Build task context pack.
13. Run agent with backend-specific tools.
14. Validate changes.
15. Commit changes.
16. Push branch.
17. Open PR.
18. Write PR link and review summary back to Notion.
19. Move task to Human Review.
```

---

# 4. Notion Database Schema

## 4.1 Required properties

```txt
Name
Status
Project
Priority
Agent Approved
Agent Eligible
Agent Backend
Agent Risk
Agent Complexity
Agent Qualification Summary
Agent Context
Agent Plan
Agent Missing Context
Agent Dependencies
Agent Duplicate Candidates
Agent Parent Task
Agent Child Tasks
Agent Branch
Agent PR Link
Agent Run Status
Agent Run Summary
Agent Validation Result
Agent Last Qualified At
Agent Last Executed At
Agent Error
Human Notes
```

## 4.2 Recommended statuses

```txt
Backlog
Needs Triage
Needs Context
Ready for Approval
Approved for Agent
Running
PR Created
Human Review
Changes Requested
Done
Blocked
Duplicate
Merged
Failed
Manual Only
```

## 4.3 Important checkbox properties

```txt
Agent Approved
Allow Split
Allow Merge
Allow Codex
Allow Local Agent
Requires Manual Review
```

The most important one is `Agent Approved`. Without it, no execution happens.

## 4.4 Backend selection property

```txt
Agent Backend:
- Unassigned
- Local Agent
- Codex
- Manual Only
```

The local LLM may recommend a backend, but the human should be able to override it in Notion.

## 4.5 Complexity property

```txt
Agent Complexity:
- XS
- S
- M
- L
- XL
```

Suggested meaning:

```txt
XS: one-file or copy-level change
S: small bounded implementation
M: moderate feature or bug fix
L: multi-file feature, architecture-sensitive
XL: should be split before execution
```

## 4.6 Risk property

```txt
Agent Risk:
- Low
- Medium
- High
- Critical
```

Suggested meaning:

```txt
Low:
- UI copy
- styling
- isolated component
- tests

Medium:
- API route
- data fetching
- shared component
- moderate refactor

High:
- auth
- billing
- permissions
- migrations
- security-sensitive behavior

Critical:
- production data
- deployment
- secrets
- irreversible migrations
```

---

# 5. Main Modules

## 5.1 Notion Source Adapter

### Purpose

Read and write task data from Notion.

### Responsibilities

* Query project tasks.
* Read full task pages before qualification.
* Read full task pages again before execution.
* Write qualification output back to Notion.
* Update task status.
* Link parent/child tasks.
* Write PR links.
* Write validation results.
* Preserve human-authored task fields.

### Must not do

* Decide task readiness.
* Execute code.
* Mutate task scope without explicit module instruction.
* Overwrite human notes.

### Interface

```ts
interface NotionTaskSource {
  listCandidateTasks(projectId: string): Promise<RawNotionTask[]>
  getTask(taskId: string): Promise<RawNotionTask>
  updateTask(taskId: string, patch: NotionTaskPatch): Promise<void>
  appendTaskComment(taskId: string, markdown: string): Promise<void>
  createChildTask(parentTaskId: string, input: CreateTaskInput): Promise<RawNotionTask>
  linkTasks(input: LinkTasksInput): Promise<void>
}
```

---

## 5.2 Task Normalizer

### Purpose

Convert Notion’s flexible task shape into an internal stable representation.

### Input

```ts
type RawNotionTask = {
  id: string
  title: string
  status: string
  project: string
  priority?: string
  agentApproved: boolean
  agentBackend?: string
  humanNotes?: string
  bodyMarkdown?: string
  properties: Record<string, unknown>
  lastEditedTime: string
}
```

### Output

```ts
type NormalizedTask = {
  id: string
  sourceId: string
  projectId: string
  title: string
  status: TaskStatus
  description: string
  humanNotes: string
  acceptanceCriteria: string[]
  explicitDependencies: string[]
  existingAgentContext?: string
  agentApproved: boolean
  requestedBackend?: AgentBackend
  lastEditedTime: string
}
```

### Key behavior

The normalizer should preserve both structured properties and page-body content. Many important details will probably live in the body or comments, not only in database columns.

---

## 5.3 Local LLM Qualification Engine

### Purpose

Use the local LLM to evaluate tasks before execution.

This is the core “thinking” module of the system.

### Responsibilities

For each candidate task, decide:

* Is it actionable?
* Is it too large?
* Is it too small?
* Is it duplicate or redundant?
* Does it overlap another task?
* Does it need more context?
* Does it have dependencies?
* Is it blocked?
* What complexity is it?
* What risk level is it?
* Can the simple local coding agent handle it?
* Does it need Codex?
* Should it be manual-only?
* What context should be written back to Notion?
* What questions should be asked of the human?
* Should it be split?
* Should it be merged?

### Input

```ts
type QualificationInput = {
  task: NormalizedTask
  siblingTasks: NormalizedTask[]
  projectContext: ProjectContext
  repoSnapshot: RepoSnapshotSummary
  workflowRules: WorkflowRules
}
```

### Output

```ts
type QualificationResult = {
  taskId: string

  action:
    | "ready_for_approval"
    | "needs_context"
    | "split_recommended"
    | "merge_recommended"
    | "duplicate"
    | "blocked"
    | "manual_only"
    | "ignore"

  complexity: "XS" | "S" | "M" | "L" | "XL"
  risk: "Low" | "Medium" | "High" | "Critical"

  recommendedBackend:
    | "Local Agent"
    | "Codex"
    | "Manual Only"
    | "Unassigned"

  confidence: number

  summary: string
  rationale: string

  relevantContextForNotion: string
  missingContextQuestions: string[]

  proposedAcceptanceCriteria: string[]
  proposedDependencies: ProposedDependency[]
  proposedSplits: ProposedChildTask[]
  proposedMergeCandidates: ProposedMergeCandidate[]

  likelyFiles: string[]
  forbiddenFiles: string[]

  humanReviewRequired: boolean
}
```

### Qualification prompt requirements

The prompt should require structured JSON plus a short markdown explanation.

It should explicitly tell the LLM:

```txt
You are not executing code.
You are qualifying a task for a coding-agent orchestrator.
Prefer conservative decisions.
If the task is ambiguous, mark it as Needs Context.
If the task is too large, propose smaller child tasks.
If the task overlaps another task, explain the overlap.
Do not mark a task as executable unless acceptance criteria are clear.
Recommend Local Agent only for small, bounded, low-risk work.
Recommend Codex for complex, cross-file, architectural, or higher-risk work.
Recommend Manual Only for tasks involving production secrets, deployment, destructive data operations, or unclear business decisions.
Return context that should be written visibly into Notion for human oversight.
```

---

## 5.4 Context Writer

### Purpose

Write the LLM’s qualification output back into Notion in a human-readable way.

### Responsibilities

* Update structured fields:

  * complexity
  * risk
  * backend recommendation
  * run eligibility
  * dependencies
  * duplicate candidates
* Append an audit comment.
* Write a concise “Agent Context” section.
* Avoid overwriting human-authored notes.
* Preserve the previous qualification history when useful.

### Example Notion output

```md
## Agent Qualification

Recommended backend: Codex  
Complexity: L  
Risk: Medium  
Action: Split recommended

### Rationale

This task touches API routing, UI state, and billing display logic. It is probably too broad for one local-agent run.

### Suggested subtasks

1. Add billing summary API endpoint.
2. Add billing dashboard layout.
3. Add invoice history component.
4. Add loading/error/empty states.
5. Add tests.

### Missing context

- Should invoice downloads use the existing billing provider portal link?
- Should failed invoices be shown?

### Likely files

- app/billing/page.tsx
- lib/billing/*
- components/billing/*
```

---

## 5.5 Split Planner

### Purpose

Turn oversized tasks into proposed child tasks.

### Important behavior

The system should distinguish between:

* proposing child tasks
* actually creating child tasks

Default behavior should be conservative:

```txt
If Allow Split is false:
  write proposed split plan to Notion only.

If Allow Split is true:
  create child tasks in Notion.
  link them to parent.
  mark parent as split or blocked by children.
```

### Output

```ts
type SplitPlan = {
  parentTaskId: string
  children: Array<{
    title: string
    description: string
    acceptanceCriteria: string[]
    recommendedBackend: AgentBackend
    complexity: Complexity
    risk: Risk
    dependencies: string[]
  }>
}
```

---

## 5.6 Merge and Redundancy Planner

### Purpose

Use the local LLM to identify overlapping or redundant tasks.

### Important behavior

Do not automatically merge tasks unless explicitly allowed.

```txt
If Allow Merge is false:
  write merge recommendation to Notion.

If Allow Merge is true and confidence is high:
  create or update canonical task.
  mark duplicates as Duplicate or Merged.
  link duplicate tasks to canonical task.
```

### Merge decision types

```txt
Exact Duplicate
Semantic Duplicate
Overlapping Scope
Parent/Child Duplication
Contradictory Tasks
```

### Output

```ts
type MergePlan = {
  canonicalTaskId?: string
  duplicateTaskIds: string[]
  confidence: number
  mergeType:
    | "exact_duplicate"
    | "semantic_duplicate"
    | "overlapping_scope"
    | "parent_child_duplicate"
    | "contradiction"

  mergedTitle?: string
  mergedDescription?: string
  mergedAcceptanceCriteria?: string[]
  rationale: string
}
```

---

## 5.7 Dependency Planner

### Purpose

Identify subtasks, blockers, and execution order.

### Responsibilities

* Identify dependency edges.
* Identify conflict edges.
* Detect tasks that should not run in parallel.
* Detect parent-child relationships.
* Detect tasks that depend on human decisions.
* Detect circular dependency chains.

### Edge types

```ts
type DependencyType =
  | "blocks"
  | "blocked_by"
  | "subtask_of"
  | "depends_on"
  | "conflicts_with"
  | "duplicates"
  | "related"
  | "should_run_after"
```

---

## 5.8 Permission Gate

### Purpose

Prevent unauthorized agent execution.

### Hard rule

A task is executable only when all of the following are true:

```txt
Agent Approved = true
Status is Approved for Agent or equivalent
Task is not blocked
Task is not duplicate
Task is not manual-only
Task has clear acceptance criteria
Task has a selected backend
Task has no unresolved missing-context questions
Latest Notion version has been read after approval
Repository branch is clean
No protected branch will be modified
```

### Critical behavior

Before execution:

1. Fetch task from Notion again.
2. Compare `lastEditedTime` against the last qualification time.
3. If the task was edited after qualification, re-run qualification.
4. If human approval predates material task edits, require re-approval.
5. If `Agent Approved` is false, do nothing.

### Suggested approval invalidation rule

Store:

```txt
Agent Qualified Version = Notion lastEditedTime at qualification
Agent Approved Version = Notion lastEditedTime at approval
```

Before execution:

```txt
If task.lastEditedTime > Agent Qualified Version:
  requalify

If material fields changed after Agent Approved Version:
  unset Agent Eligible
  require human approval again
```

Material fields include:

```txt
Name
Description
Acceptance Criteria
Human Notes
Dependencies
Agent Backend
Risk
Project
Priority
```

---

# 6. Backend Selection Logic

## 6.1 Model routing

The local LLM qualification engine recommends one of:

```txt
Local Agent
Codex
Manual Only
Unassigned
```

## 6.2 Local Agent is appropriate for

```txt
- Small UI fixes
- Copy updates
- Single-file changes
- Basic tests
- Simple bug fixes with obvious scope
- Minor refactors
- Low-risk code cleanup
```

## 6.3 Codex is appropriate for

```txt
- Multi-file changes
- Architectural refactors
- Complex debugging
- Test generation across modules
- API + frontend integration
- Tasks requiring deeper repository understanding
- Tasks likely to need stronger tool use
- Medium/high complexity implementation
```

Codex CLI has documented support for reading and changing code locally, running commands, and using configured tools, so it is a reasonable adapter target for more complex repository work. ([OpenAI Developers][1])

## 6.4 Manual Only is appropriate for

```txt
- Production deployment
- Secrets handling
- Billing policy decisions
- Auth policy decisions
- Destructive migrations
- Data deletion
- Ambiguous product behavior
- Tasks requiring external credentials
- Legal/compliance/security decisions
```

## 6.5 Human override

If the human sets `Agent Backend` manually, the orchestrator should treat that as authoritative unless it conflicts with safety rules.

Example:

```txt
Human selects Local Agent for a High-risk auth task.
System should refuse execution and write a safety note.
```

---

# 7. Adapter Architecture

## 7.1 Qualification Model Adapter

### Purpose

Provide a standard interface for task analysis models.

```ts
interface QualificationModelAdapter {
  qualifyTask(input: QualificationInput): Promise<QualificationResult>
  proposeSplit(input: SplitInput): Promise<SplitPlan>
  proposeMerge(input: MergeInput): Promise<MergePlan>
  proposeDependencies(input: DependencyInput): Promise<DependencyPlan>
}
```

### Initial implementation

```txt
LocalLLMQualificationAdapter
```

This can call:

```txt
Ollama
LM Studio
llama.cpp server
custom local inference endpoint
```

The exact backend should be configurable.

---

## 7.2 Coding Agent Adapter

### Purpose

Run implementation tasks in isolated workspaces.

```ts
interface CodingAgentAdapter {
  prepare(input: AgentPrepareInput): Promise<AgentPreparedRun>
  run(input: AgentRunInput): Promise<AgentRunResult>
  stop(runId: string): Promise<void>
  getLogs(runId: string): Promise<string>
}
```

### Implementations

```txt
LocalCodingAgentAdapter
CodexCodingAgentAdapter
```

---

## 7.3 Codex Coding Agent Adapter

### Purpose

Run Codex for tasks that require stronger coding ability.

### Responsibilities

* Start Codex in the task workspace.
* Pass the generated context pack as the initial prompt.
* Configure approval/tool policy.
* Capture logs.
* Detect completion.
* Detect failure.
* Run validation after Codex exits.
* Commit/push/PR through orchestrator-controlled Git layer, not by uncontrolled agent behavior unless explicitly allowed.

### Notes

Codex CLI can run locally from the terminal and work inside a selected directory. ([OpenAI Developers][1]) It also supports tool/harness behavior through the agent loop, and its tool definitions can include CLI-provided tools, API-provided tools, and user-provided MCP servers. ([OpenAI][3])

---

## 7.4 Local Coding Agent Adapter

### Purpose

Run a smaller local model with a simpler custom toolset.

### Responsibilities

* Provide file read/list/search tools.
* Provide constrained file edit tools.
* Provide constrained shell command tools.
* Provide Git status/diff tools.
* Prevent unsafe commands.
* Prevent protected branch modification.
* Keep prompts shorter and more explicit.
* Prefer patch-style edits over open-ended autonomous behavior.

### Local agent should not receive

```txt
- unrestricted shell
- production credentials
- deployment commands
- broad filesystem access
- direct Notion write access
- direct GitHub merge access
```

---

# 8. Toolset Design

## 8.1 Codex toolset

Codex should generally use its own configured environment and tool harness. The orchestrator should not try to poorly reimplement Codex’s native loop.

The Codex adapter should control:

```txt
- workspace path
- prompt
- environment variables
- allowed commands if configurable
- timeout
- logging
- completion detection
```

## 8.2 Local LLM toolset

The local agent needs a simpler, explicit tool API.

### Required tools

```ts
interface LocalAgentTools {
  listFiles(path: string): Promise<FileListing>
  readFile(path: string): Promise<string>
  searchText(query: string, options?: SearchOptions): Promise<SearchResult[]>
  writeFile(path: string, content: string): Promise<void>
  applyPatch(patch: string): Promise<PatchResult>
  runCommand(command: string): Promise<CommandResult>
  gitStatus(): Promise<GitStatus>
  gitDiff(): Promise<string>
  gitAdd(paths: string[]): Promise<void>
  gitCommit(message: string): Promise<void>
}
```

### Command allowlist

Start strict:

```txt
Allowed:
- npm test
- pnpm test
- yarn test
- npm run lint
- pnpm lint
- npm run typecheck
- pnpm typecheck
- git status
- git diff
- git log
- grep / rg
- ls
- cat

Blocked:
- rm -rf
- sudo
- chmod recursive
- chown recursive
- curl arbitrary scripts
- deployment commands
- production database commands
- secret-reading commands
- git push --force
- git checkout main
- git checkout master
```

### File access restrictions

The local agent should only access the task workspace.

It should not access:

```txt
~/.ssh
~/.aws
.env.production
.env.local unless explicitly allowed
system directories
other projects
```

---

# 9. Workspace and Git Management

## 9.1 Workspace Manager

### Purpose

Create isolated workspaces for each task.

### Responsibilities

* Ensure base branch is clean.
* Create a branch for each task.
* Create a worktree or cloned workspace.
* Prevent branch name collisions.
* Prevent concurrent agents from touching the same branch.
* Clean up stale workspaces only after review.

### Branch naming

```txt
agent/notion-{taskId}-{slug}
```

Example:

```txt
agent/notion-184-add-invoice-history-table
```

## 9.2 Protected branch rule

Hardcoded protected branches:

```txt
main
master
production
staging
develop
```

The system should allow configuration, but `main` and `master` should always be protected by default.

## 9.3 Agent branch permissions

Agents may:

```txt
create task branch
edit files in task workspace
commit to task branch
update task branch
```

Agents may not:

```txt
commit to main
commit to master
merge PR
delete protected branches
force push protected branches
```

## 9.4 Git service adapter

The orchestrator, not the model, should own final PR creation.

```ts
interface GitProviderAdapter {
  createBranch(input: CreateBranchInput): Promise<BranchInfo>
  pushBranch(input: PushBranchInput): Promise<void>
  createPullRequest(input: CreatePullRequestInput): Promise<PullRequestInfo>
  updatePullRequest(input: UpdatePullRequestInput): Promise<void>
}
```

Initial implementation:

```txt
GitHubAdapter
```

Later:

```txt
GitLabAdapter
BitbucketAdapter
LocalOnlyPatchAdapter
```

---

# 10. Context Pack Builder

## 10.1 Purpose

Generate the exact task brief passed to the coding agent.

## 10.2 Inputs

```ts
type ContextPackInput = {
  task: NormalizedTask
  qualification: QualificationResult
  projectContext: ProjectContext
  workflowRules: WorkflowRules
  repoSnapshot: RepoSnapshotSummary
  dependencies: NormalizedTask[]
  humanNotes: string
}
```

## 10.3 Output

```ts
type ContextPack = {
  markdown: string
  taskId: string
  backend: AgentBackend
  allowedTools: string[]
  expectedFiles: string[]
  forbiddenFiles: string[]
  validationCommands: string[]
}
```

## 10.4 Required sections

```md
# Task

# Current Notion Task Content

# Human Notes

# Acceptance Criteria

# Relevant Context

# Dependencies

# Expected Scope

# Likely Files

# Forbidden Changes

# Backend-Specific Instructions

# Validation Commands

# Completion Requirements
```

## 10.5 Important behavior

The context pack should be generated after the final Notion re-read.

Do not execute using stale context.

---

# 11. Execution Lifecycle

## 11.1 Candidate polling

The orchestrator polls Notion for tasks where:

```txt
Project = configured project
Status in [Needs Triage, Ready for Approval, Approved for Agent]
```

## 11.2 Qualification lifecycle

```txt
Needs Triage
  → local LLM qualification
  → write context/risk/backend recommendation
  → Ready for Approval
```

If missing context:

```txt
Needs Triage
  → local LLM qualification
  → Needs Context
```

If too large:

```txt
Needs Triage
  → split recommended
  → Ready for Approval or Needs Triage for child tasks
```

If duplicate:

```txt
Needs Triage
  → duplicate recommendation
  → Duplicate or Needs Triage
```

## 11.3 Approval lifecycle

Human reviews:

```txt
Agent Qualification Summary
Agent Context
Agent Plan
Agent Risk
Agent Complexity
Agent Backend
```

Human may then set:

```txt
Agent Approved = true
Status = Approved for Agent
```

## 11.4 Execution lifecycle

```txt
Approved for Agent
  → final Notion re-read
  → final readiness check
  → workspace creation
  → agent run
  → validation
  → commit
  → push
  → PR creation
  → PR Created / Human Review
```

## 11.5 Failure lifecycle

```txt
Running
  → Failed
  → write error to Notion
  → unset Agent Approved or keep based on config
  → require human review
```

---

# 12. Validation

## 12.1 Required validation checks

After agent execution:

```txt
git diff review
forbidden file check
protected branch check
lint
typecheck
tests
acceptance criteria check
PR body generation
```

## 12.2 Validation result

```ts
type ValidationResult = {
  passed: boolean
  checks: Array<{
    name: string
    status: "passed" | "failed" | "skipped"
    output?: string
  }>
  changedFiles: string[]
  forbiddenChanges: string[]
  summary: string
}
```

## 12.3 Acceptance criteria check

Use local LLM to compare:

```txt
Task acceptance criteria
Agent summary
Git diff
Validation output
```

Return:

```ts
type AcceptanceCheck = {
  passed: boolean
  criteria: Array<{
    text: string
    status: "met" | "not_met" | "unclear"
    evidence: string
  }>
}
```

This check is advisory. It should not replace human review.

---

# 13. PR Creation

## 13.1 PR title

```txt
[Notion {taskId}] {task title}
```

## 13.2 PR body

```md
## Summary

{agent summary}

## Notion Task

{notion task link}

## Backend

{Local Agent | Codex}

## Qualification

Complexity: {complexity}  
Risk: {risk}

## Changed Files

- file 1
- file 2

## Validation

- Typecheck: passed/failed/skipped
- Lint: passed/failed/skipped
- Tests: passed/failed/skipped

## Acceptance Criteria

- [x] criterion 1
- [ ] criterion 2

## Human Review Notes

{risk flags or manual review instructions}
```

## 13.3 Notion PR update

After PR creation, write:

```txt
Agent PR Link = PR URL
Agent Branch = branch name
Status = Human Review
Agent Run Summary = summary
Agent Validation Result = validation summary
```

---

# 14. State Store

## 14.1 Purpose

Do not rely only on Notion for runtime state.

Use local storage for:

* run IDs
* workspace paths
* branch names
* prompt snapshots
* logs
* validation output
* model decisions
* retry count
* crash recovery

## 14.2 Recommended stack

```txt
SQLite for structured run/task state
filesystem for logs and context packs
Git for code state
Notion for human-facing state
```

## 14.3 Tables

```sql
CREATE TABLE task_runs (
  id TEXT PRIMARY KEY,
  notion_task_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  backend TEXT NOT NULL,
  status TEXT NOT NULL,
  branch_name TEXT,
  workspace_path TEXT,
  qualification_snapshot_json TEXT,
  context_pack_path TEXT,
  started_at TEXT,
  finished_at TEXT,
  error TEXT
);

CREATE TABLE qualification_events (
  id TEXT PRIMARY KEY,
  notion_task_id TEXT NOT NULL,
  notion_last_edited_time TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE agent_logs (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  log_path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

---

# 15. Safety Rules

## 15.1 Hard blocks

The system must block execution for tasks involving:

```txt
production credentials
production database mutation
deployment
billing provider configuration
auth/security policy changes without explicit approval
destructive migrations
secret rotation
data deletion
protected branch edits
```

## 15.2 Human approval is still not enough for critical tasks

For `Critical` tasks, `Agent Approved = true` should not be sufficient. Require a second property:

```txt
Critical Agent Override = true
```

Even then, the task may only run if the workflow config allows it.

## 15.3 Model cannot self-approve

Agents and qualification models may recommend approval. They may not set `Agent Approved = true`.

Only a human should set that checkbox.

---

# 16. Project Configuration

Each repository should include an agent config directory.

```txt
.agent/
  workflow.yaml
  project-context.md
  coding-standards.md
  testing.md
  review-checklist.md
  safety.md
```

## 16.1 Example workflow.yaml

```yaml
project_id: load-calc-guru
default_base_branch: main

protected_branches:
  - main
  - master
  - production

notion:
  database_id: "${NOTION_DATABASE_ID}"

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
    - pnpm typecheck
    - pnpm lint
    - pnpm test

safety:
  block_deploy_commands: true
  block_production_env: true
  require_manual_for_migrations: true
  require_manual_for_auth: true
  require_manual_for_billing: true
```

---

# 17. CLI Commands

Build a CLI for local control.

```txt
agent-orchestrator qualify --project load-calc-guru
agent-orchestrator sync --project load-calc-guru
agent-orchestrator run-approved --project load-calc-guru
agent-orchestrator run-task --task NOTION_TASK_ID
agent-orchestrator validate --run RUN_ID
agent-orchestrator open-pr --run RUN_ID
agent-orchestrator doctor
```

## 17.1 `qualify`

Reads tasks from Notion, runs local LLM qualification, writes results back.

## 17.2 `run-approved`

Finds approved tasks, re-reads them, checks permissions, dispatches agents.

## 17.3 `run-task`

Runs one task by ID, still respecting the approval checkbox unless explicitly run in dev override mode.

## 17.4 `doctor`

Checks:

```txt
Notion API access
GitHub access
repository state
local LLM endpoint
Codex availability
workflow config
validation commands
protected branch settings
```

---

# 18. Implementation Milestones

## Milestone 1: Notion + qualification only

Build:

```txt
Notion adapter
Task normalizer
Local LLM qualification adapter
Context writer
CLI qualify command
```

Outcome:

```txt
System can read Notion tasks and write back:
- complexity
- risk
- backend recommendation
- missing context
- proposed splits
- duplicate warnings
```

No code execution yet.

## Milestone 2: Approval gate + local workspace

Build:

```txt
Permission gate
Final Notion re-read
Workspace manager
Git branch creation
State store
```

Outcome:

```txt
System can identify approved executable tasks and create isolated branches.
```

## Milestone 3: Local coding agent

Build:

```txt
LocalCodingAgentAdapter
simple file tools
safe shell tool
validation module
```

Outcome:

```txt
Small approved tasks can be executed locally.
```

## Milestone 4: PR flow

Build:

```txt
GitHub adapter
commit creation
branch push
PR creation
Notion PR update
```

Outcome:

```txt
Completed tasks produce PRs and Notion review links.
```

## Milestone 5: Codex adapter

Build:

```txt
CodexCodingAgentAdapter
Codex prompt/context handoff
Codex logging
Codex result capture
```

Outcome:

```txt
Harder tasks can be routed to Codex.
```

## Milestone 6: Split/merge/dependency automation

Build:

```txt
Split planner
Merge planner
Dependency planner
child task creation
task linking
```

Outcome:

```txt
System can improve the task database before execution.
```

---

# 19. Recommended Repository Structure

```txt
agent-orchestrator/
  package.json
  src/
    cli/
      index.ts
      commands/
        qualify.ts
        run-approved.ts
        run-task.ts
        validate.ts
        doctor.ts

    config/
      loadConfig.ts
      schema.ts

    notion/
      NotionTaskSource.ts
      notionMappers.ts
      notionProperties.ts

    tasks/
      normalizeTask.ts
      taskTypes.ts
      readinessGate.ts
      materialChangeDetector.ts

    qualification/
      QualificationEngine.ts
      LocalLLMQualificationAdapter.ts
      prompts/
        qualifyTask.md
        splitTask.md
        mergeTasks.md
        dependencies.md

    context/
      ContextPackBuilder.ts
      templates/
        local-agent-context.md
        codex-context.md

    agents/
      CodingAgentAdapter.ts
      LocalCodingAgentAdapter.ts
      CodexCodingAgentAdapter.ts

    tools/
      localAgentTools.ts
      commandPolicy.ts
      filePolicy.ts

    workspace/
      WorkspaceManager.ts
      branchNaming.ts
      protectedBranches.ts

    git/
      GitService.ts
      GitHubAdapter.ts
      PullRequestBuilder.ts

    validation/
      ValidationRunner.ts
      AcceptanceCriteriaChecker.ts
      DiffInspector.ts

    state/
      db.ts
      runsRepository.ts
      qualificationRepository.ts

    logging/
      logger.ts

    safety/
      safetyRules.ts
      riskPolicy.ts

  .agent.example/
    workflow.yaml
    project-context.md
    coding-standards.md
    testing.md
    review-checklist.md
    safety.md
```

---

# 20. Non-Negotiable Acceptance Criteria

The implementation is not complete unless all of these are true:

```txt
1. No task can execute unless Agent Approved is true in Notion.
2. The task is re-read from Notion immediately before execution.
3. Human edits after qualification cause requalification.
4. Local LLM qualification results are written back to Notion.
5. Backend recommendation is visible in Notion.
6. Human can override backend selection.
7. Safety rules can override human/backend selection.
8. Local Agent and Codex are separate CodingAgentAdapter implementations.
9. Agents never commit to main or master.
10. Agents work only in task branches/workspaces.
11. Completed runs create PRs.
12. PR links are written back to Notion.
13. Validation output is written back to Notion.
14. Failed runs write errors back to Notion.
15. The local LLM does not self-approve tasks.
16. The coding agent does not directly modify Notion approval fields.
```

---

# 21. Critical Implementation Notes

The hardest part is not running an agent. The hard part is preventing stale, vague, or unsafe tasks from being executed.

The most important engineering choices are:

```txt
- use Notion as the human-visible control plane
- use local LLM qualification before execution
- require explicit approval
- re-read Notion after approval
- invalidate approval after material edits
- route simple tasks to local models
- route complex tasks to Codex
- isolate workspaces
- protect main/master
- put every completed change behind a PR
```

Build the boring control system first. Add more autonomous behavior only after the permission gate, branch isolation, validation, and PR loop are reliable.