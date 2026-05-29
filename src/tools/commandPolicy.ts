export type CommandPolicyResult = {
  allowed: boolean;
  reason?: string;
};

const allowedExact = new Set([
  "npm test",
  "pnpm test",
  "yarn test",
  "npm run lint",
  "pnpm lint",
  "npm run typecheck",
  "pnpm typecheck",
  "git status",
  "git diff",
  "git log",
  "ls",
]);

const allowedPrefixes = ["rg ", "grep ", "cat "];
const blockedPatterns = [
  /\brm\s+-rf\b/,
  /\bsudo\b/,
  /\bchmod\s+-R\b/,
  /\bchown\s+-R\b/,
  /\bcurl\b.*\|\s*(sh|bash)\b/,
  /\b(wget)\b.*\|\s*(sh|bash)\b/,
  /\bvercel\s+deploy\b/,
  /\bfly\s+deploy\b/,
  /\brailway\s+up\b/,
  /\bgit\s+push\s+.*--force\b/,
  /\bgit\s+checkout\s+(main|master)\b/,
  /\b(drop|truncate|delete)\s+database\b/i,
];

export function evaluateCommandPolicy(command: string): CommandPolicyResult {
  const normalized = command.trim().replace(/\s+/g, " ");
  for (const pattern of blockedPatterns) {
    if (pattern.test(normalized)) return { allowed: false, reason: `Command matches blocked pattern: ${pattern}` };
  }
  if (allowedExact.has(normalized)) return { allowed: true };
  if (allowedPrefixes.some((prefix) => normalized.startsWith(prefix))) return { allowed: true };
  return { allowed: false, reason: "Command is not in the local agent allowlist." };
}
