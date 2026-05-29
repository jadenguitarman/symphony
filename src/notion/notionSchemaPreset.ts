export type NotionPropertySchema = Record<string, unknown>;

export function buildRequiredTaskProperties(dataSourceId: string): NotionPropertySchema {
  return {
  Name: { title: {} },
  Status: {
    select: {
      options: [
        { name: "Backlog", color: "gray" },
        { name: "Needs Triage", color: "yellow" },
        { name: "Needs Context", color: "orange" },
        { name: "Ready for Approval", color: "blue" },
        { name: "Approved for Agent", color: "purple" },
        { name: "Running", color: "yellow" },
        { name: "PR Created", color: "blue" },
        { name: "Human Review", color: "pink" },
        { name: "Changes Requested", color: "orange" },
        { name: "Done", color: "green" },
        { name: "Blocked", color: "red" },
        { name: "Duplicate", color: "gray" },
        { name: "Merged", color: "gray" },
        { name: "Failed", color: "red" },
        { name: "Manual Only", color: "red" },
      ],
    },
  },
  Project: { rich_text: {} },
  "Acceptance Criteria": { rich_text: {} },
  Priority: {
    select: {
      options: [
        { name: "Low", color: "gray" },
        { name: "Medium", color: "yellow" },
        { name: "High", color: "orange" },
        { name: "Urgent", color: "red" },
      ],
    },
  },
  "Agent Approved": { checkbox: {} },
  "Agent Eligible": { checkbox: {} },
  "Agent Backend": {
    select: {
      options: [
        { name: "Unassigned", color: "gray" },
        { name: "Local Agent", color: "green" },
        { name: "Codex", color: "blue" },
        { name: "Manual Only", color: "red" },
      ],
    },
  },
  "Agent Risk": {
    select: {
      options: [
        { name: "Low", color: "green" },
        { name: "Medium", color: "yellow" },
        { name: "High", color: "orange" },
        { name: "Critical", color: "red" },
      ],
    },
  },
  "Agent Complexity": {
    select: {
      options: [
        { name: "XS", color: "green" },
        { name: "S", color: "blue" },
        { name: "M", color: "yellow" },
        { name: "L", color: "orange" },
        { name: "XL", color: "red" },
      ],
    },
  },
  "Agent Qualification Summary": { rich_text: {} },
  "Agent Context": { rich_text: {} },
  "Agent Plan": { rich_text: {} },
  "Agent Missing Context": { rich_text: {} },
  "Agent Dependencies": { rich_text: {} },
  "Agent Duplicate Candidates": { rich_text: {} },
  "Agent Parent Task": { relation: { data_source_id: dataSourceId, type: "single_property", single_property: {} } },
  "Agent Child Tasks": { relation: { data_source_id: dataSourceId, type: "single_property", single_property: {} } },
  "Agent Branch": { rich_text: {} },
  "Agent PR Link": { url: {} },
  "Agent Run Status": { rich_text: {} },
  "Agent Run Summary": { rich_text: {} },
  "Agent Validation Result": { rich_text: {} },
  "Agent Last Qualified At": { date: {} },
  "Agent Last Executed At": { date: {} },
  "Agent Error": { rich_text: {} },
  "Agent Qualified Version": { rich_text: {} },
  "Agent Approved Version": { rich_text: {} },
  "Human Notes": { rich_text: {} },
  "Allow Split": { checkbox: {} },
  "Allow Merge": { checkbox: {} },
  "Allow Codex": { checkbox: {} },
  "Allow Local Agent": { checkbox: {} },
  "Requires Manual Review": { checkbox: {} },
  "Critical Agent Override": { checkbox: {} },
  };
}

export function missingTaskProperties(existing: Record<string, unknown>, required: NotionPropertySchema): NotionPropertySchema {
  return Object.fromEntries(Object.entries(required).filter(([name]) => !existing[name]));
}
