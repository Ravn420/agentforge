export interface AppActionReceipt {
  id: string;
  action: string;
  label: string;
  status: "ok" | "error";
  summary: string;
  targetView?: string;
  targetBotsTab?: string;
  detail?: string;
}

export interface ChatClientEffect {
  type:
    | "navigate"
    | "select_model"
    | "refresh_providers"
    | "refresh_prompts"
    | "refresh_bots"
    | "refresh_connectors";
  view?: string;
  botsTab?: string;
  modelId?: string;
  providerId?: string;
  toast?: string;
}

export interface CustomLlmProviderSpec {
  id: string;
  name: string;
  icon?: string;
  desc?: string;
  baseUrl: string;
  docsUrl?: string;
  sampleModels: string[];
  apiFormat?: "openai" | "anthropic";
}
