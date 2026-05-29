import type { AgentPrepareInput, AgentPreparedRun, AgentRunInput, AgentRunResult, CodingAgentAdapter } from "./CodingAgentAdapter.js";

export class LocalCodingAgentAdapter implements CodingAgentAdapter {
  async prepare(input: AgentPrepareInput): Promise<AgentPreparedRun> {
    return { runId: `local-${input.taskId}-${Date.now()}`, workspacePath: input.workspacePath };
  }

  async run(input: AgentRunInput): Promise<AgentRunResult> {
    return {
      runId: input.runId,
      success: false,
      summary: "Local coding agent execution is not implemented yet.",
      logs: "Milestone 3 placeholder.",
    };
  }

  async stop(): Promise<void> {}

  async getLogs(): Promise<string> {
    return "";
  }
}
