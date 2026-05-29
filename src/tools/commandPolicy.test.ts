import test from "node:test";
import assert from "node:assert/strict";
import { evaluateCommandPolicy } from "./commandPolicy.js";

test("allows configured validation command", () => {
  assert.equal(evaluateCommandPolicy("npm run typecheck").allowed, true);
});

test("blocks force push", () => {
  assert.equal(evaluateCommandPolicy("git push origin main --force").allowed, false);
});
