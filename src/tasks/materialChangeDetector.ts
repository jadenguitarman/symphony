import type { NormalizedTask } from "./taskTypes.js";

export function needsRequalification(task: NormalizedTask): boolean {
  const qualifiedVersion = readPropertyText(task.properties["Agent Qualified Version"]);
  return Boolean(qualifiedVersion && task.lastEditedTime > qualifiedVersion);
}

export function approvalInvalidatedByMaterialEdit(task: NormalizedTask): boolean {
  const approvedVersion = readPropertyText(task.properties["Agent Approved Version"]);
  if (!approvedVersion) return false;
  return task.lastEditedTime > approvedVersion && materialFieldsPresent(task);
}

function materialFieldsPresent(task: NormalizedTask): boolean {
  return Boolean(
    task.title ||
      task.description ||
      task.acceptanceCriteria.length ||
      task.humanNotes ||
      task.explicitDependencies.length ||
      task.requestedBackend ||
      task.properties.Priority ||
      task.projectId,
  );
}

function readPropertyText(value: unknown): string {
  if (typeof value === "string") return value;
  const prop = value as { rich_text?: Array<{ plain_text?: string }> } | undefined;
  return prop?.rich_text?.map((item) => item.plain_text ?? "").join("").trim() ?? "";
}
