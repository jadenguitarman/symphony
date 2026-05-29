import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type PullRequestInfo = {
  url: string;
};

export class GitHubAdapter {
  constructor(private readonly workspacePath: string) {}

  async createPullRequest(input: { title: string; body: string; baseBranch: string; headBranch: string }): Promise<PullRequestInfo> {
    const { stdout } = await execFileAsync(
      "gh",
      ["pr", "create", "--title", input.title, "--body", input.body, "--base", input.baseBranch, "--head", input.headBranch],
      { cwd: this.workspacePath },
    );
    return { url: stdout.trim().split(/\s+/).at(-1) ?? stdout.trim() };
  }
}
