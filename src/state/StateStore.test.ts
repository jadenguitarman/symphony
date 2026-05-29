import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { StateStore } from "./StateStore.js";
import type { QualificationResult } from "../tasks/taskTypes.js";

test("StateStore persists qualifications and locks", async () => {
  const root = await mkdtemp(join(tmpdir(), "symphony-state-"));
  const store = new StateStore(root);
  await store.init();
  const result: QualificationResult = {
    taskId: "task-1",
    action: "ready_for_approval",
    complexity: "S",
    risk: "Low",
    recommendedBackend: "Local Agent",
    confidence: 0.95,
    summary: "ok",
    rationale: "ok",
    relevantContextForNotion: "context",
    missingContextQuestions: [],
    proposedAcceptanceCriteria: [],
    proposedDependencies: [],
    proposedSplits: [],
    proposedMergeCandidates: [],
    likelyFiles: [],
    forbiddenFiles: [],
    humanReviewRequired: false,
  };
  await store.saveQualification("task-1", "2026-05-29T00:00:00.000Z", result);
  assert.equal((await store.latestQualification("task-1"))?.result.summary, "ok");
  const owner = await store.acquireLock("run-approved", 10000);
  assert.ok(owner);
  assert.equal(await store.acquireLock("run-approved", 10000), undefined);
  await store.releaseLock("run-approved", owner!);
  assert.ok(await store.acquireLock("run-approved", 10000));
});
