import { cwd } from "node:process";
import { loadWorkflowConfig } from "../../config/loadConfig.js";
import { NotionHttpTaskSource } from "../../notion/NotionHttpTaskSource.js";

export async function presetNotionCommand(args: string[]): Promise<void> {
  const config = await loadWorkflowConfig(cwd());
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN is required for preset-notion.");
  if (!config.notion.dataSourceId) throw new Error("notion.data_source_id is required for preset-notion.");

  const source = new NotionHttpTaskSource({ token, dataSourceId: config.notion.dataSourceId });
  const result = await source.presetTaskDatabase({ force: args.includes("--force") });
  console.log(`Added/updated ${result.added.length} properties.`);
  for (const name of result.added) console.log(`added ${name}`);
  console.log(`${result.alreadyPresent.length} properties already present.`);
}
