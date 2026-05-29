import type { NormalizedTask, QualificationResult, WorkflowRules } from "./taskTypes.js";
import { evaluateSafety } from "../safety/safetyRules.js";

export type ReadinessDecision = {
  executable: boolean;
  reasons: string[];
};

export function evaluateReadiness(task: NormalizedTask, qualification: QualificationResult | undefined, rules: WorkflowRules): ReadinessDecision {
  const reasons: string[] = [];
  if (!qualification) reasons.push("No qualification result is available.");
  if (rules.requireAgentApprovedCheckbox && !task.agentApproved) reasons.push("Agent Approved is not true.");
  if (task.status !== "Approved for Agent") reasons.push(`Status is ${task.status}, not Approved for Agent.`);
  if (["Blocked", "Duplicate", "Manual Only"].includes(task.status)) reasons.push(`Task status blocks execution: ${task.status}.`);
  if (!task.acceptanceCriteria.length && !qualification?.proposedAcceptanceCriteria.length) reasons.push("No clear acceptance criteria are available.");

  const backend = task.requestedBackend ?? qualification?.recommendedBackend;
  if (!backend || backend === "Unassigned") reasons.push("No execution backend is selected.");
  if (backend === "Local Agent" && !rules.allowLocalAgent) reasons.push("Local Agent is disabled by workflow config.");
  if (backend === "Codex" && !rules.allowCodex) reasons.push("Codex is disabled by workflow config.");
  if (backend === "Manual Only") reasons.push("Task is marked Manual Only.");
  if (qualification?.action && qualification.action !== "ready_for_approval") reasons.push(`Qualification action is ${qualification.action}, not ready_for_approval.`);
  if (qualification?.missingContextQuestions.length) reasons.push("Qualification has unresolved missing-context questions.");
  if (qualification?.risk === "Critical" && rules.requireCriticalOverride) reasons.push("Critical tasks require a separate override before execution.");
  reasons.push(...evaluateSafety(task, qualification, rules).reasons);

  return { executable: reasons.length === 0, reasons };
}
