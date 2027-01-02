import { loadBotsStore, mutateBotsStore } from "./botStore";
import { ManusAdapter } from "./externalAgents/manusAdapter";
import { A2AAdapter } from "./externalAgents/a2aAdapter";
import { LlmAgentAdapter } from "./externalAgents/llmAgentAdapter";
import { getManusPoolStatus } from "../manusPool";
import type {
  ExternalAgentConfig,
  ExternalAgentTaskRecord,
  ExternalAgentType,
} from "../../shared/botTypes";

const manusAdapter = new ManusAdapter();
const a2aAdapter = new A2AAdapter();
const grokAdapter = new LlmAgentAdapter("grok");
const openaiAdapter = new LlmAgentAdapter("openai");
const anthropicAdapter = new LlmAgentAdapter("anthropic");
const geminiAdapter = new LlmAgentAdapter("gemini");
const deepseekAdapter = new LlmAgentAdapter("deepseek");
const mistralAdapter = new LlmAgentAdapter("mistral");

function getAdapter(agentType: ExternalAgentType) {
  switch (agentType) {
    case "manus":
      return manusAdapter;
    case "grok":
      return grokAdapter;
    case "openai":
      return openaiAdapter;
    case "anthropic":
      return anthropicAdapter;
    case "gemini":
      return geminiAdapter;
    case "deepseek":
      return deepseekAdapter;
    case "mistral":
      return mistralAdapter;
    case "a2a":
      return a2aAdapter;
    default:
      return manusAdapter;
  }
}

export function getExternalAgentConfig(): ExternalAgentConfig {
  const store = loadBotsStore();
  const manusPool = getManusPoolStatus();
  const manusKey = process.env.MANUS_API_KEY || process.env.MANUS_KEY || "";
  const manusMasked =
    manusPool.totalAccounts > 0
      ? `${manusPool.activeCount}/${manusPool.totalAccounts} accounts (${manusPool.pool[0]?.maskedKey || "pool"})`
      : manusKey
        ? `sk-manus-...${manusKey.slice(-4)}`
        : undefined;
  const grokKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY || "";
  const openaiKey = process.env.OPENAI_API_KEY || "";
  const anthropicKey = process.env.ANTHROPIC_API_KEY || "";
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GEMINI_KEY || "";
  const deepseekKey = process.env.DEEPSEEK_API_KEY || "";
  const mistralKey = process.env.MISTRAL_API_KEY || "";

  return {
    manusEnabled: store.externalAgentConfig?.manusEnabled ?? true,
    grokEnabled: store.externalAgentConfig?.grokEnabled ?? true,
    openaiEnabled: store.externalAgentConfig?.openaiEnabled ?? true,
    anthropicEnabled: store.externalAgentConfig?.anthropicEnabled ?? true,
    geminiEnabled: store.externalAgentConfig?.geminiEnabled ?? true,
    deepseekEnabled: store.externalAgentConfig?.deepseekEnabled ?? true,
    mistralEnabled: store.externalAgentConfig?.mistralEnabled ?? true,
    a2aEnabled: store.externalAgentConfig?.a2aEnabled ?? true,
    manusApiKeyMasked: manusMasked,
    grokApiKeyMasked: grokKey ? `xai-...${grokKey.slice(-4)}` : undefined,
    openaiApiKeyMasked: openaiKey ? `sk-proj-...${openaiKey.slice(-4)}` : undefined,
    anthropicApiKeyMasked: anthropicKey ? `sk-ant-...${anthropicKey.slice(-4)}` : undefined,
    geminiApiKeyMasked: geminiKey ? `AI...${geminiKey.slice(-4)}` : undefined,
    deepseekApiKeyMasked: deepseekKey ? `sk-ds-...${deepseekKey.slice(-4)}` : undefined,
    mistralApiKeyMasked: mistralKey ? `mis-...${mistralKey.slice(-4)}` : undefined,
  };
}

export function updateExternalAgentConfig(updates: Partial<ExternalAgentConfig>): ExternalAgentConfig {
  mutateBotsStore((store) => {
    if (!store.externalAgentConfig) {
      store.externalAgentConfig = {
        manusEnabled: true,
        grokEnabled: true,
        openaiEnabled: true,
        anthropicEnabled: true,
        geminiEnabled: true,
        deepseekEnabled: true,
        mistralEnabled: true,
        a2aEnabled: true,
      };
    }
    if (typeof updates.manusEnabled === "boolean") store.externalAgentConfig.manusEnabled = updates.manusEnabled;
    if (typeof updates.grokEnabled === "boolean") store.externalAgentConfig.grokEnabled = updates.grokEnabled;
    if (typeof updates.openaiEnabled === "boolean") store.externalAgentConfig.openaiEnabled = updates.openaiEnabled;
    if (typeof updates.anthropicEnabled === "boolean") store.externalAgentConfig.anthropicEnabled = updates.anthropicEnabled;
    if (typeof updates.geminiEnabled === "boolean") store.externalAgentConfig.geminiEnabled = updates.geminiEnabled;
    if (typeof updates.deepseekEnabled === "boolean") store.externalAgentConfig.deepseekEnabled = updates.deepseekEnabled;
    if (typeof updates.mistralEnabled === "boolean") store.externalAgentConfig.mistralEnabled = updates.mistralEnabled;
    if (typeof updates.a2aEnabled === "boolean") store.externalAgentConfig.a2aEnabled = updates.a2aEnabled;
  });
  return getExternalAgentConfig();
}

export function listExternalTasks(): ExternalAgentTaskRecord[] {
  const store = loadBotsStore();
  return store.externalAgentTasks || [];
}

export async function createExternalAgentTask(
  agentType: ExternalAgentType,
  prompt: string,
  title?: string,
  endpointUrl?: string
): Promise<ExternalAgentTaskRecord> {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt) throw new Error("Task prompt cannot be empty.");

  const taskTitle = String(title || cleanPrompt.slice(0, 60)).trim();
  const now = new Date().toISOString();
  const internalId = `ext_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const adapter = getAdapter(agentType);
  const pollRes = await adapter.createTask({ prompt: cleanPrompt, title: taskTitle, endpointUrl });

  const record: ExternalAgentTaskRecord = {
    id: internalId,
    agentType,
    externalTaskId: pollRes.externalTaskId,
    title: taskTitle,
    prompt: cleanPrompt,
    status: pollRes.status,
    currentQuestion: pollRes.currentQuestion,
    endpointUrl,
    messages: pollRes.messages,
    artifacts: pollRes.artifacts,
    createdAt: now,
    updatedAt: now,
  };

  mutateBotsStore((store) => {
    if (!store.externalAgentTasks) store.externalAgentTasks = [];
    store.externalAgentTasks = [record, ...store.externalAgentTasks.slice(0, 99)];
  });

  return record;
}

export async function pollExternalAgentTask(internalId: string): Promise<ExternalAgentTaskRecord> {
  const store = loadBotsStore();
  const tasks = store.externalAgentTasks || [];
  const existing = tasks.find((t) => t.id === internalId);
  if (!existing) throw new Error(`External agent task not found: ${internalId}`);

  const adapter = getAdapter(existing.agentType);
  const pollRes = await adapter.pollTask(existing.externalTaskId, existing.endpointUrl);

  const now = new Date().toISOString();
  let updatedRecord: ExternalAgentTaskRecord = existing;

  mutateBotsStore((store) => {
    const list = store.externalAgentTasks || [];
    const idx = list.findIndex((t) => t.id === internalId);
    if (idx !== -1) {
      list[idx] = {
        ...list[idx],
        status: pollRes.status,
        currentQuestion: pollRes.currentQuestion,
        messages: pollRes.messages,
        artifacts: pollRes.artifacts,
        updatedAt: now,
      };
      updatedRecord = list[idx];
    }
  });

  return updatedRecord;
}

export async function sendExternalAgentMessage(internalId: string, content: string): Promise<ExternalAgentTaskRecord> {
  const store = loadBotsStore();
  const tasks = store.externalAgentTasks || [];
  const existing = tasks.find((t) => t.id === internalId);
  if (!existing) throw new Error(`External agent task not found: ${internalId}`);

  const adapter = getAdapter(existing.agentType);
  const pollRes = await adapter.sendMessage(existing.externalTaskId, content, existing.endpointUrl);

  const now = new Date().toISOString();
  let updatedRecord: ExternalAgentTaskRecord = existing;

  mutateBotsStore((store) => {
    const list = store.externalAgentTasks || [];
    const idx = list.findIndex((t) => t.id === internalId);
    if (idx !== -1) {
      list[idx] = {
        ...list[idx],
        status: pollRes.status,
        currentQuestion: pollRes.currentQuestion,
        messages: pollRes.messages,
        artifacts: pollRes.artifacts,
        updatedAt: now,
      };
      updatedRecord = list[idx];
    }
  });

  return updatedRecord;
}
