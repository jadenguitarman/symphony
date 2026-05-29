import test from "node:test";
import assert from "node:assert/strict";
import { buildTaskBranchName } from "./branchNaming.js";

test("builds agent task branch name", () => {
  assert.equal(buildTaskBranchName("abc", "Add Invoice History Table"), "agent/notion-abc-add-invoice-history-table");
});
