import type { CreateTaskInput, LinkTasksInput, NotionTaskPatch, NotionTaskSource } from "./NotionTaskSource.js";
import type { RawNotionTask } from "../tasks/taskTypes.js";
import { buildRequiredTaskProperties, missingTaskProperties } from "./notionSchemaPreset.js";

export type NotionHttpTaskSourceConfig = {
  token: string;
  dataSourceId: string;
};

export class NotionHttpTaskSource implements NotionTaskSource {
  constructor(private readonly config: NotionHttpTaskSourceConfig) {}

  async listCandidateTasks(projectId: string): Promise<RawNotionTask[]> {
    const data = await this.request<{ results: unknown[] }>(`/data_sources/${this.config.dataSourceId}/query`, {
      method: "POST",
      body: JSON.stringify({
        filter: {
          and: [
            { property: "Project", rich_text: { equals: projectId } },
            {
              or: [
                { property: "Status", select: { equals: "Needs Triage" } },
                { property: "Status", select: { equals: "Ready for Approval" } },
                { property: "Status", select: { equals: "Approved for Agent" } },
              ],
            },
          ],
        },
      }),
    });
    return data.results.map((page) => mapNotionPage(page));
  }

  async presetTaskDatabase(options: { force?: boolean } = {}): Promise<{ added: string[]; alreadyPresent: string[] }> {
    const dataSource = await this.request<{ properties?: Record<string, unknown> }>(`/data_sources/${this.config.dataSourceId}`);
    const existing = dataSource.properties ?? {};
    const required = buildRequiredTaskProperties(this.config.dataSourceId);
    const properties = options.force ? required : missingTaskProperties(existing, required);
    const added = Object.keys(properties);

    if (added.length) {
      await this.request(`/data_sources/${this.config.dataSourceId}`, {
        method: "PATCH",
        body: JSON.stringify({ properties }),
      });
    }

    return {
      added,
      alreadyPresent: Object.keys(required).filter((name) => existing[name] && !added.includes(name)),
    };
  }

  async getTask(taskId: string): Promise<RawNotionTask> {
    const [page, bodyMarkdown] = await Promise.all([this.request<unknown>(`/pages/${taskId}`), this.getPageBodyMarkdown(taskId)]);
    return { ...mapNotionPage(page), bodyMarkdown };
  }

  async updateTask(taskId: string, patch: NotionTaskPatch): Promise<void> {
    await this.request(`/pages/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify({ properties: mapPatchToProperties(patch) }),
    });
  }

  async appendTaskComment(taskId: string, markdown: string): Promise<void> {
    await this.request("/comments", {
      method: "POST",
      body: JSON.stringify({
        parent: { page_id: taskId },
        rich_text: [{ type: "text", text: { content: markdown.slice(0, 1900) } }],
      }),
    });
  }

  async createChildTask(parentTaskId: string, input: CreateTaskInput): Promise<RawNotionTask> {
    const page = await this.request<unknown>("/pages", {
      method: "POST",
      body: JSON.stringify({
        parent: { data_source_id: this.config.dataSourceId },
        properties: {
          Name: { title: [{ type: "text", text: { content: input.title } }] },
          Status: { select: { name: "Needs Triage" } },
          "Acceptance Criteria": { rich_text: [{ type: "text", text: { content: input.acceptanceCriteria.join("\n").slice(0, 1900) } }] },
          "Agent Parent Task": { relation: [{ id: parentTaskId }] },
          ...(input.properties ?? {}),
        },
        children: markdownToParagraphBlocks(input.description),
      }),
    });
    return mapNotionPage(page);
  }

  async linkTasks(_input: LinkTasksInput): Promise<void> {
    throw new Error("Task linking is reserved for the split/merge/dependency milestone.");
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`https://api.notion.com/v1${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${this.config.token}`,
        "content-type": "application/json",
        "notion-version": "2026-03-11",
        ...init.headers,
      },
    });
    if (!res.ok) throw new Error(`Notion request failed: ${res.status} ${res.statusText} ${await res.text()}`);
    return (await res.json()) as T;
  }

  private async getPageBodyMarkdown(pageId: string): Promise<string> {
    const data = await this.request<{ results: Array<Record<string, unknown>> }>(`/blocks/${pageId}/children?page_size=100`);
    return data.results.map(blockToMarkdown).filter(Boolean).join("\n\n");
  }
}

function mapNotionPage(page: unknown): RawNotionTask {
  const item = page as { id: string; properties?: Record<string, unknown>; last_edited_time?: string };
  const properties = item.properties ?? {};
  return {
    id: item.id,
    title: readTitle(properties.Name) || item.id,
    status: readNamed(properties.Status) || "Needs Triage",
    project: readNamed(properties.Project) || readText(properties.Project) || "",
    priority: readNamed(properties.Priority),
    agentApproved: readCheckbox(properties["Agent Approved"]),
    agentBackend: readNamed(properties["Agent Backend"]),
    humanNotes: readText(properties["Human Notes"]),
    bodyMarkdown: "",
    properties,
    lastEditedTime: item.last_edited_time ?? new Date(0).toISOString(),
  };
}

function mapPatchToProperties(patch: NotionTaskPatch): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  if (patch.status) props.Status = { select: { name: patch.status } };
  if (patch.agentEligible !== undefined) props["Agent Eligible"] = { checkbox: patch.agentEligible };
  if (patch.agentBackend) props["Agent Backend"] = { select: { name: patch.agentBackend } };
  if (patch.agentRisk) props["Agent Risk"] = { select: { name: patch.agentRisk } };
  if (patch.agentComplexity) props["Agent Complexity"] = { select: { name: patch.agentComplexity } };
  writeRichText(props, "Agent Qualification Summary", patch.agentQualificationSummary);
  writeRichText(props, "Agent Context", patch.agentContext);
  writeRichText(props, "Agent Plan", patch.agentPlan);
  writeRichText(props, "Agent Missing Context", patch.agentMissingContext);
  writeRichText(props, "Agent Dependencies", patch.agentDependencies);
  writeRichText(props, "Agent Duplicate Candidates", patch.agentDuplicateCandidates);
  writeRichText(props, "Agent Branch", patch.agentBranch);
  writeUrl(props, "Agent PR Link", patch.agentPrLink);
  writeRichText(props, "Agent Run Status", patch.agentRunStatus);
  writeRichText(props, "Agent Run Summary", patch.agentRunSummary);
  writeRichText(props, "Agent Validation Result", patch.agentValidationResult);
  writeDate(props, "Agent Last Qualified At", patch.agentLastQualifiedAt);
  writeDate(props, "Agent Last Executed At", patch.agentLastExecutedAt);
  writeRichText(props, "Agent Error", patch.agentError);
  writeRichText(props, "Agent Qualified Version", patch.agentQualifiedVersion);
  writeRichText(props, "Agent Approved Version", patch.agentApprovedVersion);
  return props;
}

function markdownToParagraphBlocks(markdown: string): unknown[] {
  return markdown
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => ({
      object: "block",
      type: "paragraph",
      paragraph: { rich_text: [{ type: "text", text: { content: paragraph.slice(0, 1900) } }] },
    }));
}

function blockToMarkdown(block: Record<string, unknown>): string {
  const type = String(block.type ?? "");
  const payload = block[type] as { rich_text?: Array<{ plain_text?: string }> } | undefined;
  const text = payload?.rich_text?.map((item) => item.plain_text ?? "").join("") ?? "";
  if (!text.trim()) return "";
  if (type === "heading_1") return `# ${text}`;
  if (type === "heading_2") return `## ${text}`;
  if (type === "heading_3") return `### ${text}`;
  if (type === "bulleted_list_item") return `- ${text}`;
  if (type === "numbered_list_item") return `1. ${text}`;
  if (type === "to_do") return `- [ ] ${text}`;
  return text;
}

function writeRichText(props: Record<string, unknown>, name: string, value?: string): void {
  if (value !== undefined) props[name] = { rich_text: [{ type: "text", text: { content: value.slice(0, 1900) } }] };
}

function writeUrl(props: Record<string, unknown>, name: string, value?: string): void {
  if (value !== undefined) props[name] = { url: value };
}

function writeDate(props: Record<string, unknown>, name: string, value?: string): void {
  if (value !== undefined) props[name] = { date: { start: value } };
}

function readTitle(value: unknown): string {
  const prop = value as { title?: Array<{ plain_text?: string }> };
  return prop?.title?.map((item) => item.plain_text ?? "").join("").trim() ?? "";
}

function readText(value: unknown): string {
  const prop = value as { rich_text?: Array<{ plain_text?: string }> };
  return prop?.rich_text?.map((item) => item.plain_text ?? "").join("").trim() ?? "";
}

function readNamed(value: unknown): string | undefined {
  const prop = value as { select?: { name?: string }; status?: { name?: string }; rich_text?: Array<{ plain_text?: string }> };
  return prop?.select?.name ?? prop?.status?.name ?? readText(prop);
}

function readCheckbox(value: unknown): boolean {
  return Boolean((value as { checkbox?: boolean })?.checkbox);
}
