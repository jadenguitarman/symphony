import test from "node:test";
import assert from "node:assert/strict";
import { validateUnifiedDiff } from "./patchPolicy.js";

test("validateUnifiedDiff rejects secret paths", () => {
  const patch = "diff --git a/.env b/.env\n--- a/.env\n+++ b/.env\n@@ -1 +1 @@\n-a\n+b\n";
  const result = validateUnifiedDiff({ patch, expectedFiles: [], forbiddenFiles: [] });
  assert.equal(result.valid, false);
});

test("validateUnifiedDiff accepts scoped patch", () => {
  const patch = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
  const result = validateUnifiedDiff({ patch, expectedFiles: ["src/a.ts"], forbiddenFiles: [] });
  assert.equal(result.valid, true);
});
