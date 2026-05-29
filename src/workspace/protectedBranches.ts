export const defaultProtectedBranches = ["main", "master", "production", "staging", "develop"];

export function isProtectedBranch(branch: string, configured: string[] = []): boolean {
  return new Set([...defaultProtectedBranches, ...configured]).has(branch);
}
