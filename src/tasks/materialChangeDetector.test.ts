import test from "node:test";
import assert from "node:assert/strict";
import { approvalInvalidatedByMaterialEdit, needsRequalification } from "./materialChangeDetector.js";
import type { NormalizedTask } from "./taskTypes.js";

test("needsRequalification reads Notion rich_text version values", () => {
  const task = makeTask({
    lastEditedTime: "2026-05-29T10:00:00.000Z",
    properties: {
      "Agent Qualified Version": { rich_text: [{ plain_text: "2026-05-29T09:00:00.000Z" }] },
    },
  });

  assert.equal(needsRequalification(task), true);
});

test("approvalInvalidatedByMaterialEdit is false without approval version", () => {
  assert.equal(approvalInvalidatedByMaterialEdit(makeTask()), false);
});

function makeTask(overrides: Partial<NormalizedTask> = {}): NormalizedTask {
  return {
    id: "task-id",
    sourceId: "task-id",
    projectId: "symphony",
    title: "Task",
    status: "Approved for Agent",
    description: "Description",
    humanNotes: "",
    acceptanceCriteria: ["Works"],
    explicitDependencies: [],
    agentApproved: true,
    lastEditedTime: "2026-05-29T10:00:00.000Z",
    properties: {},
    ...overrides,
  };
}
