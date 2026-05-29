import { resolve, relative } from "node:path";

const blockedPathFragments = ["/.ssh/", "/.aws/", "/.gnupg/", "/.config/"];
const blockedFileNames = new Set([".env.production", ".env.local"]);

export type FilePolicyResult = {
  allowed: boolean;
  reason?: string;
};

export function evaluateFilePolicy(rootPath: string, targetPath: string): FilePolicyResult {
  const root = resolve(rootPath);
  const target = resolve(rootPath, targetPath);
  const relativePath = relative(root, target);
  if (relativePath.startsWith("..")) return { allowed: false, reason: "Path is outside the task workspace." };
  if (blockedPathFragments.some((fragment) => target.includes(fragment))) return { allowed: false, reason: "Path is in a blocked credential/config directory." };
  if (blockedFileNames.has(target.split("/").at(-1) ?? "")) return { allowed: false, reason: "Path is a blocked environment file." };
  return { allowed: true };
}
