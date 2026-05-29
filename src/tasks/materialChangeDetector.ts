import type { NormalizedTask } from "./taskTypes.js";

export function needsRequalification(task: NormalizedTask): boolean {
  const qualifiedVersion = String(task.properties["Agent Qualified Version"] ?? "");
  return Boolean(qualifiedVersion && task.lastEditedTime > qualifiedVersion);
}
