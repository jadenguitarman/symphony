import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import type { WorkflowConfig } from "./schema.js";

export type ModelSelectionOptions = {
  selectModel: boolean;
  print?: boolean;
};

type ModelsResponse = {
  data?: Array<{ id?: string }>;
};

export async function resolveLocalLlmModel(config: WorkflowConfig, options: ModelSelectionOptions): Promise<WorkflowConfig> {
  const models = await listLocalLlmModels(config.qualification.endpoint);
  const envModel = process.env.LOCAL_LLM_MODEL;
  const configuredModel = isConcreteModel(config.qualification.model) ? config.qualification.model : undefined;
  let model: string | undefined;

  if (models.length === 1) {
    model = models[0];
  } else if (models.length > 1 && envModel) {
    model = envModel;
  } else if (models.length > 1 && configuredModel) {
    model = configuredModel;
  }

  if (model && !models.includes(model)) {
    throw new Error(`Configured local LLM model is not available: ${model}. Available models: ${models.join(", ") || "none"}`);
  }

  if (models.length > 1 && options.selectModel) {
    model = await promptForModel(models);
  }

  if (!model) {
    model = models[0];
  }

  if (!model) {
    throw new Error(`No models returned by local LLM endpoint: ${config.qualification.endpoint}`);
  }

  if (options.print !== false) console.log(`Using ${model} model`);
  return {
    ...config,
    qualification: {
      ...config.qualification,
      model,
    },
  };
}

export async function listLocalLlmModels(endpoint: string): Promise<string[]> {
  const url = new URL(endpoint);
  const modelsUrl = `${url.protocol}//${url.host}/v1/models`;
  const res = await fetch(modelsUrl, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Local LLM model list failed: ${res.status} ${res.statusText}`);
  const data = await res.json() as ModelsResponse;
  return (data.data ?? []).map((model) => model.id).filter((id): id is string => Boolean(id));
}

function isConcreteModel(model: string): boolean {
  return Boolean(model && model !== "local" && model !== "auto");
}

async function promptForModel(models: string[]): Promise<string> {
  if (!models.length) throw new Error("No local LLM models are available to select.");
  if (models.length === 1) return models[0];

  console.log("Available local LLM models:");
  models.forEach((model, index) => console.log(`${index + 1}. ${model}`));
  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question("Select model number: ");
    const selected = Number(answer.trim());
    if (!Number.isInteger(selected) || selected < 1 || selected > models.length) {
      throw new Error(`Invalid model selection: ${answer}`);
    }
    return models[selected - 1];
  } finally {
    rl.close();
  }
}
