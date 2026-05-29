import type { AgentBackend, NormalizedTask, RawNotionTask, TaskStatus } from "./taskTypes.js";

const statuses = new Set<TaskStatus>([
  "Backlog",
  "Needs Triage",
  "Needs Context",
  "Ready for Approval",
  "Approved for Agent",
  "Running",
  "PR Created",
  "Human Review",
  "Changes Requested",
  "Done",
  "Blocked",
  "Duplicate",
  "Merged",
  "Failed",
  "Manual Only",
]);

const backends = new Set<AgentBackend>(["Unassigned", "Local Agent", "Codex", "Manual Only"]);

export function normalizeTask(raw: RawNotionTask): NormalizedTask {
  const body = raw.bodyMarkdown ?? "";
  const acceptanceCriteria = readStringList(raw.properties["Acceptance Criteria"]) || extractListSection(body, "Acceptance Criteria");
  const explicitDependencies = readStringList(raw.properties["Agent Dependencies"]) || extractListSection(body, "Dependencies");
  const requestedBackend = backends.has(raw.agentBackend as AgentBackend) ? (raw.agentBackend as AgentBackend) : undefined;

  return {
    id: raw.id,
    sourceId: raw.id,
    projectId: raw.project,
    title: raw.title.trim(),
    status: statuses.has(raw.status as TaskStatus) ? (raw.status as TaskStatus) : "Needs Triage",
    description: body.trim(),
    humanNotes: String(raw.humanNotes ?? raw.properties["Human Notes"] ?? "").trim(),
    acceptanceCriteria,
    explicitDependencies,
    existingAgentContext: String(raw.properties["Agent Context"] ?? "").trim() || undefined,
    agentApproved: raw.agentApproved,
    requestedBackend,
    lastEditedTime: raw.lastEditedTime,
    properties: raw.properties,
  };
}

function readStringList(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  if (typeof value !== "string") return undefined;
  return value
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean);
}

function extractListSection(markdown: string, heading: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^#{1,6}\\s+${escapeRegExp(heading)}\\s*$`, "i").test(line.trim()));
  if (start < 0) return [];
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s+/.test(line)) break;
    const match = line.match(/^\s*[-*]\s+(.+)$/);
    if (match) items.push(match[1].trim());
  }
  return items;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
