export type AgentPrepareInput = {
  taskId: string;
  workspacePath: string;
  contextMarkdown: string;
};

export type AgentPreparedRun = {
  runId: string;
  workspacePath: string;
};

export type AgentRunInput = AgentPreparedRun;

export type AgentRunResult = {
  runId: string;
  success: boolean;
  summary: string;
  logs: string;
};

export interface CodingAgentAdapter {
  prepare(input: AgentPrepareInput): Promise<AgentPreparedRun>;
  run(input: AgentRunInput): Promise<AgentRunResult>;
  stop(runId: string): Promise<void>;
  getLogs(runId: string): Promise<string>;
}
