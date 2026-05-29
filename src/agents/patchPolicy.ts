export type PatchValidationInput = {
  patch: string;
  expectedFiles: string[];
  forbiddenFiles: string[];
  maxBytes?: number;
  maxFiles?: number;
};

export type PatchValidationResult = {
  valid: boolean;
  files: string[];
  reasons: string[];
};

export function validateUnifiedDiff(input: PatchValidationInput): PatchValidationResult {
  const reasons: string[] = [];
  const maxBytes = input.maxBytes ?? 200_000;
  const maxFiles = input.maxFiles ?? 12;
  if (Buffer.byteLength(input.patch, "utf8") > maxBytes) reasons.push(`Patch exceeds ${maxBytes} bytes.`);
  if (!/^diff --git /m.test(input.patch)) reasons.push("Patch is not a unified git diff.");
  const files = [...input.patch.matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)].map((match) => match[2]);
  if (!files.length) reasons.push("Patch does not contain changed files.");
  if (files.length > maxFiles) reasons.push(`Patch touches ${files.length} files; limit is ${maxFiles}.`);
  for (const file of files) {
    if (input.forbiddenFiles.some((forbidden) => file === forbidden || file.startsWith(`${forbidden}/`))) reasons.push(`Patch touches forbidden file: ${file}.`);
    if (isSecretPath(file)) reasons.push(`Patch touches secret/environment file: ${file}.`);
  }
  if (input.expectedFiles.length) {
    const outsideExpected = files.filter((file) => !input.expectedFiles.some((expected) => file === expected || file.startsWith(expected) || expected.startsWith(file)));
    if (outsideExpected.length) reasons.push(`Patch touches files outside expected scope: ${outsideExpected.join(", ")}.`);
  }
  return { valid: reasons.length === 0, files, reasons };
}

function isSecretPath(file: string): boolean {
  return /(^|\/)\.env($|\.|\/)|(^|\/)(id_rsa|id_ed25519|credentials|secrets?)(\.|$|\/)/i.test(file);
}
