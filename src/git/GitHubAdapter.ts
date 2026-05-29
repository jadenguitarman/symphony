import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type PullRequestInfo = {
  url: string;
};

export class GitHubAdapter {
  constructor(private readonly workspacePath: string) {}

  async createPullRequest(input: { title: string; body: string; baseBranch: string; headBranch: string }): Promise<PullRequestInfo> {
    const existing = await this.findPullRequest(input.headBranch);
    if (existing?.url) return { url: existing.url };
    const { stdout } = await execFileAsync(
      "gh",
      ["pr", "create", "--title", input.title, "--body", input.body, "--base", input.baseBranch, "--head", input.headBranch],
      { cwd: this.workspacePath },
    );
    return { url: stdout.trim().split(/\s+/).at(-1) ?? stdout.trim() };
  }

  async findPullRequest(headBranch: string): Promise<{ url?: string } | undefined> {
    try {
      const { stdout } = await execFileAsync("gh", ["pr", "view", headBranch, "--json", "url"], { cwd: this.workspacePath });
      return JSON.parse(stdout) as { url?: string };
    } catch {
      return undefined;
    }
  }

  async getPullRequestState(urlOrBranch: string): Promise<{ state?: string; merged?: boolean }> {
    const { stdout } = await execFileAsync("gh", ["pr", "view", urlOrBranch, "--json", "state,merged"], { cwd: this.workspacePath });
    return JSON.parse(stdout) as { state?: string; merged?: boolean };
  }
}
