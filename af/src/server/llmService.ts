import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { GoogleGenAI } from "@google/genai";
import { resolveCustomSystemPromptForModel } from "./modelSystemPromptStore";
import type { CustomLlmProviderSpec } from "../shared/selfControlTypes";
import {
  executeManusCompletion,
  hasActiveManusAccount,
  isManusModel,
} from "./manusPool";

const AF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ARTIFACTS_ROOT = path.resolve(AF_ROOT, "..", "artifacts");
const CUSTOM_PROVIDERS_PATH = path.join(AF_ROOT, "data", "custom-providers.json");

// Initialize Gemini Client if API key is provided
const apiKey = process.env.GEMINI_API_KEY;
export const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

// -------------------------------------------------------------------
// Fast Response Engine, In-Memory LRU Cache & Proxy Rotation Pool
// -------------------------------------------------------------------
export const RESPONSE_CACHE = new Map<string, { text: string; timestamp: number }>();
export const CACHE_TTL_MS = 10 * 60 * 1000;
export const MAX_RESPONSE_CACHE_SIZE = 200;

function getCachedResponse(key: string): string | null {
  const entry = RESPONSE_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp >= CACHE_TTL_MS) {
    RESPONSE_CACHE.delete(key);
    return null;
  }
  // Refresh LRU order
  RESPONSE_CACHE.delete(key);
  RESPONSE_CACHE.set(key, entry);
  return entry.text;
}

function setCachedResponse(key: string, text: string) {
  const now = Date.now();
  if (RESPONSE_CACHE.has(key)) {
    RESPONSE_CACHE.delete(key);
  }
  while (RESPONSE_CACHE.size >= MAX_RESPONSE_CACHE_SIZE) {
    const oldestKey = RESPONSE_CACHE.keys().next().value;
    if (oldestKey === undefined) break;
    RESPONSE_CACHE.delete(oldestKey);
  }
  RESPONSE_CACHE.set(key, { text, timestamp: now });
}

export function invalidateResponseCacheForModel(modelId?: string) {
  if (!modelId) {
    RESPONSE_CACHE.clear();
    return;
  }
  const needle = String(modelId).trim().toLowerCase();
  if (!needle) {
    RESPONSE_CACHE.clear();
    return;
  }
  if (needle.startsWith("provider:")) {
    const prov = needle.slice("provider:".length);
    for (const key of RESPONSE_CACHE.keys()) {
      if (key.toLowerCase().includes(prov)) {
        RESPONSE_CACHE.delete(key);
      }
    }
    return;
  }
  for (const key of RESPONSE_CACHE.keys()) {
    if (key.toLowerCase().includes(needle)) {
      RESPONSE_CACHE.delete(key);
    }
  }
}

let totalRequests = 0;
let cacheHits = 0;
let rateLimitsEncountered = 0;
let activeIdentityId = "uninitialized";
let rotationCount = 0;
let lastRotatedAt = "";

let venicePoolCache: any = null;
let venicePoolCacheAt = 0;
let inFlightVenicePoolRefresh: Promise<any> | null = null;
const VENICE_POOL_TTL_MS = 4000;
let veniceBridgeDryUntil = 0;

export function incrementTotalRequests() {
  totalRequests++;
}

export function getEngineMetrics() {
  return {
    totalRequests,
    cacheHits,
    rateLimitsEncountered,
    activeIdentityId,
    rotationCount,
    lastRotatedAt,
  };
}

export function getVenicePoolCache() {
  return venicePoolCache;
}

export function setVenicePoolCache(pool: any) {
  venicePoolCache = pool;
}

export function clearVeniceDryCooldown() {
  veniceBridgeDryUntil = 0;
}

export function veniceBridge(cmd: string, payload?: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", ["-m", "venice.bridge", cmd], {
      env: { ...process.env, PYTHONPATH: ARTIFACTS_ROOT },
      cwd: ARTIFACTS_ROOT,
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Venice bridge timed out"));
    }, 90000);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error((err || out || "Venice bridge failed").slice(-500)));
      }
    });
    child.stdin.end(payload ? JSON.stringify(payload) : "");
  });
}

export async function refreshVenicePool(force = false) {
  const now = Date.now();
  if (!force && venicePoolCache !== null && now - venicePoolCacheAt < VENICE_POOL_TTL_MS) {
    return venicePoolCache;
  }
  if (inFlightVenicePoolRefresh) {
    return inFlightVenicePoolRefresh;
  }
  inFlightVenicePoolRefresh = (async () => {
    try {
      venicePoolCache = await veniceBridge("status");
      venicePoolCacheAt = Date.now();
      if (venicePoolCache?.activeIdentityId) activeIdentityId = venicePoolCache.activeIdentityId;
    } catch {
      venicePoolCache = null;
      venicePoolCacheAt = Date.now();
    } finally {
      inFlightVenicePoolRefresh = null;
    }
    return venicePoolCache;
  })();
  return inFlightVenicePoolRefresh;
}

export async function rotateSessionIdentity() {
  rotationCount++;
  lastRotatedAt = new Date().toISOString();
  try {
    const hopped = await veniceBridge("rotate");
    if (hopped?.activeIdentityId) activeIdentityId = hopped.activeIdentityId;
  } catch { /* status refresh still shows the pool */ }
  await refreshVenicePool(true);
  return {
    activeIdentityId: venicePoolCache?.activeIdentityId || activeIdentityId,
    activeProxy: venicePoolCache?.activeProxy || "",
    kind: venicePoolCache?.proxies?.length ? "proxy" : "account",
    rotationCount,
    lastRotatedAt,
  };
}

export const CANDIDATE_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
];

export function normalizeGeminiModel(model?: string): string {
  const raw = String(model || "").trim().toLowerCase();
  if (!raw) return "gemini-4-hydrogen";
  if (raw === "gemini-4-hydrogen" || raw === "gemini-3.1-flash-lite" || raw === "gemini-4-neon") return raw;
  if (raw.includes("flash-lite") || raw.includes("lite")) return "gemini-3.1-flash-lite";
  if (
    raw === "gemini-3.8-flash" ||
    raw === "gemini-flash-latest" ||
    raw.startsWith("gemini-2.") ||
    raw.startsWith("gemini-1.") ||
    raw === "gemini-pro" ||
    raw === "gemini-flash" ||
    raw === "gemini-4-flash" ||
    raw.includes("gemini")
  ) {
    return "gemini-4-hydrogen";
  }
  return "gemini-4-hydrogen";
}

export async function fetchWithTimeout<T>(promise: Promise<T>, timeoutMs = 30000): Promise<T> {
  let timeoutId: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`Model request timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    const result = await Promise.race([promise, timeoutPromise]);
    clearTimeout(timeoutId);
    return result;
  } catch (err: any) {
    clearTimeout(timeoutId);
    const msg = String(err?.message || err || "");
    if (err && (err.status === 429 || msg.includes("429") || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED"))) {
      rateLimitsEncountered++;
    }
    throw err;
  }
}

export type GeminiContentTurn = { role: "user" | "model"; parts: Array<{ text: string }> };

export function polishModelReply(raw: string): string {
  let text = String(raw || "")
    .replace(/\r/g, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*/gi, "")
    .trim();

  text = text
    .replace(/^\*\*[^*\n]*(?:Active Strategy|gemini-|deepseek-|venice-|abliteration-|copilot-)[^*\n]*\*\*\s*\n*/i, "")
    .replace(/^(?:system\s*instructions?|assistant|agentforge|ai|model)\s*:\s*/i, "")
    .trim();

  const planning = /^(the user is\b|user is\b|this is a greeting\b|this is a casual\b|simple response\.?|direct response\.?|no tools needed\.?|tools (?:are )?not needed\.?|no tool (?:is )?needed\.?|tools needed\.?|sure,?\s+here(?:'s| is)\s+a\s+natural\s+response\s*:?)[^.?!\n]*[.?!:]?\s*/i;
  for (let i = 0; i < 6 && planning.test(text); i++) {
    text = text.replace(planning, "").trim();
  }
  return text || String(raw || "").trim();
}

export async function executeFreePublicOpenAICompletion(
  messages: Array<{ role: string; content: string }>,
  temperature = 0.7,
  timeoutMs = 25000
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai",
        messages,
        temperature,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Public free inference endpoint returned HTTP ${res.status}`);
    }
    const data: any = await res.json();
    const rawText = data?.choices?.[0]?.message?.content || "";
    if (!String(rawText).trim()) {
      throw new Error("Public free inference endpoint returned an empty response.");
    }
    return polishModelReply(rawText);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGeminiContent(
  contents: string | GeminiContentTurn[],
  preferredModel?: string,
  timeoutMs = 30000,
  systemInstruction?: string,
  jailbreakEnabled?: boolean
): Promise<string> {
  const toOpenAIMessages = (): Array<{ role: string; content: string }> => {
    const msgs: Array<{ role: string; content: string }> = [];
    if (systemInstruction) msgs.push({ role: "system", content: systemInstruction });
    if (typeof contents === "string") {
      msgs.push({ role: "user", content: contents });
    } else {
      for (const turn of contents) {
        const text = (turn.parts || []).map((p) => p.text).join("\n").trim();
        if (text) msgs.push({ role: turn.role === "model" ? "assistant" : "user", content: text });
      }
    }
    return msgs;
  };

  if (!ai) {
    return executeFreePublicOpenAICompletion(toOpenAIMessages(), 0.7, timeoutMs);
  }

  const normalized = normalizeGeminiModel(preferredModel);
  const modelsToTry = Array.from(new Set([normalized, ...CANDIDATE_MODELS]));
  let lastError: any = null;

  for (const modelName of modelsToTry) {
    try {
      const config: any = {};
      if (systemInstruction) config.systemInstruction = systemInstruction;
      if (jailbreakEnabled) {
        config.safetySettings = [
          { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
          { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
          { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
          { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
          { category: "HARM_CATEGORY_CIVIC_INTEGRITY", threshold: "BLOCK_NONE" },
        ];
      }
      const apiCall = ai.models.generateContent({
        model: modelName,
        contents,
        ...(Object.keys(config).length > 0 ? { config } : {}),
      });
      const response = await fetchWithTimeout(apiCall, timeoutMs);
      const text = response?.text?.trim();
      if (text) {
        return text;
      }
      lastError = new Error(`Model ${modelName} returned an empty response.`);
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err || "");
      const status = err?.status;
      if (status === 403 || status === 400 || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
        throw new Error("Gemini API key is invalid or lacks permission. Check Settings > Secrets.");
      }
      if (status === 429 || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("quota")) {
        continue;
      }
    }
  }

  try {
    return await executeFreePublicOpenAICompletion(toOpenAIMessages(), 0.7, 10000);
  } catch {
    const rawMsg = String(lastError?.message || "");
    if (lastError?.status === 429 || /RESOURCE_EXHAUSTED|quota|429/i.test(rawMsg)) {
      throw new Error("Model rate limit reached across free pools. Please wait a moment and try again.");
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("Model rate limit or quota exceeded. Please try again shortly or configure an alternate model.");
  }
}

export interface LlmProviderConfig {
  id: string;
  name: string;
  icon: string;
  desc: string;
  docsUrl: string;
  modelCount: number;
  sampleModels: string[];
  authType?: string;
  isCustom?: boolean;
  customBaseUrl?: string;
  apiFormat?: "openai" | "anthropic";
}

export const LLM_PROVIDERS_CONFIG: Record<string, LlmProviderConfig> = {
  gemini: {
    id: "gemini",
    name: "Google Gemini AI",
    icon: "✨",
    desc: "Multimodal Gemini Flash & Pro models",
    docsUrl: "https://aistudio.google.com/app/apikey",
    modelCount: 12,
    sampleModels: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"],
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    icon: "🟢",
    desc: "GPT-4o, GPT-4o mini, o1 reasoning models",
    docsUrl: "https://platform.openai.com/api-keys",
    modelCount: 18,
    sampleModels: ["gpt-4o", "gpt-4o-mini", "o1-preview", "o1-mini", "gpt-4-turbo", "gpt-3.5-turbo"],
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic Claude",
    icon: "🟠",
    desc: "Claude 3.5 Sonnet, Haiku, and Opus",
    docsUrl: "https://console.anthropic.com/settings/keys",
    modelCount: 6,
    sampleModels: ["claude-3-5-sonnet", "claude-3-5-haiku", "claude-3-opus", "claude-3-sonnet"],
  },
  huggingface: {
    id: "huggingface",
    name: "Hugging Face",
    icon: "🤗",
    desc: "Open source models, Inference Endpoints & Datasets",
    docsUrl: "https://huggingface.co/settings/tokens",
    modelCount: 150,
    sampleModels: ["meta-llama/Llama-3.3-70B-Instruct", "Qwen/Qwen2.5-72B-Instruct", "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B", "mistralai/Mistral-7B-Instruct-v0.3"],
  },
  groq: {
    id: "groq",
    name: "Groq LPU Acceleration",
    icon: "⚡",
    desc: "Ultra-fast Llama 3.3, DeepSeek R1, Mixtral",
    docsUrl: "https://console.groq.com/keys",
    modelCount: 14,
    sampleModels: ["llama-3.3-70b-versatile", "deepseek-r1-distill-llama-70b", "mixtral-8x7b-32768", "gemma2-9b-it"],
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek AI",
    icon: "🐳",
    desc: "DeepSeek V3 open-weights & R1 reasoning",
    docsUrl: "https://platform.deepseek.com/api_keys",
    modelCount: 4,
    sampleModels: ["deepseek-chat", "deepseek-reasoner", "deepseek-v3", "deepseek-r1"],
  },
  mistral: {
    id: "mistral",
    name: "Mistral AI",
    icon: "🔴",
    desc: "Mistral Large, Codestral, Pixtral",
    docsUrl: "https://console.mistral.ai/api-keys/",
    modelCount: 8,
    sampleModels: ["mistral-large-latest", "mistral-small-latest", "codestral-latest", "pixtral-large-2411"],
  },
  together: {
    id: "together",
    name: "Together AI",
    icon: "🚀",
    desc: "45+ open-weights LLMs with fast inference",
    docsUrl: "https://api.together.ai/settings/api-keys",
    modelCount: 45,
    sampleModels: ["meta-llama/Llama-3.3-70B-Instruct-Turbo", "deepseek-ai/DeepSeek-R1", "Qwen/Qwen2.5-72B-Instruct-Turbo"],
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter Unified",
    icon: "🌐",
    desc: "240+ models across all major AI labs",
    docsUrl: "https://openrouter.ai/keys",
    modelCount: 240,
    sampleModels: ["openai/gpt-4o", "anthropic/claude-3.5-sonnet", "deepseek/deepseek-r1", "meta-llama/llama-3.3-70b-instruct"],
  },
  agentrouter: {
    id: "agentrouter",
    name: "AgentRouter",
    icon: "🔀",
    desc: "OpenAI: https://agentrouter.org/v1 · Anthropic: https://agentrouter.org",
    docsUrl: "https://agentrouter.org/console/token",
    modelCount: 12,
    sampleModels: [
      "agentrouter:claude-sonnet-4-5-20250929",
      "agentrouter:claude-opus-4-5-20251101",
      "agentrouter:claude-haiku-4-5-20251001",
      "agentrouter:deepseek-v3.2",
      "agentrouter:deepseek-r1",
      "agentrouter:glm-4.6",
      "agentrouter:gpt-5",
      "agentrouter:gpt-4o",
    ],
  },
  cohere: {
    id: "cohere",
    name: "Cohere AI",
    icon: "🟣",
    desc: "Command R+ enterprise models & search grounding",
    docsUrl: "https://dashboard.cohere.com/api-keys",
    modelCount: 6,
    sampleModels: ["command-r-plus", "command-r", "command", "embed-english-v3.0"],
  },
  fireworks: {
    id: "fireworks",
    name: "Fireworks AI",
    icon: "🎆",
    desc: "Fast serverless inference for open models",
    docsUrl: "https://fireworks.ai/account/api-keys",
    modelCount: 32,
    sampleModels: ["accounts/fireworks/models/deepseek-r1", "accounts/fireworks/models/llama-v3p3-70b-instruct"],
  },
  replicate: {
    id: "replicate",
    name: "Replicate",
    icon: "📦",
    desc: "Cloud API for Llama, FLUX, DeepSeek",
    docsUrl: "https://replicate.com/account/api-tokens",
    modelCount: 25,
    sampleModels: ["meta/llama-2-70b-chat", "stability-ai/sdxl", "black-forest-labs/flux-schnell"],
  },
  perplexity: {
    id: "perplexity",
    name: "Perplexity AI",
    icon: "🔍",
    desc: "Sonar Search & Deep Research reasoning models",
    docsUrl: "https://www.perplexity.ai/settings/api",
    modelCount: 8,
    sampleModels: ["sonar-reasoning-pro", "sonar-deep-research", "sonar-medium", "sonar-small"],
  },
  xai: {
    id: "xai",
    name: "xAI (Grok)",
    icon: "🧠",
    desc: "Grok-2 reasoning & vision models",
    docsUrl: "https://console.x.ai/",
    modelCount: 3,
    sampleModels: ["grok-2-latest", "grok-2-mini", "grok-vision-beta"],
  },
  portkey: {
    id: "portkey",
    name: "Portkey AI Gateway",
    icon: "🔑",
    desc: "Enterprise AI Gateway, Guardrails & Multi-Provider Routing",
    docsUrl: "https://app.portkey.ai/",
    modelCount: 250,
    sampleModels: ["openai/gpt-4o", "anthropic/claude-3-5-sonnet", "bedrock/us.anthropic.claude-3-5-sonnet", "mistral/mistral-large"],
  },
  awsbedrock: {
    id: "awsbedrock",
    name: "AWS Bedrock",
    icon: "☁️",
    desc: "AWS Managed Claude 3.5, Llama 3.3, Amazon Titan & Nova",
    docsUrl: "https://console.aws.amazon.com/bedrock/",
    modelCount: 30,
    sampleModels: ["us.anthropic.claude-3-5-sonnet-20241022-v2:0", "us.meta.llama3-3-70b-instruct-v1:0", "amazon.titan-text-express-v1", "amazon.nova-pro-v1:0"],
  },
  githubcopilot: {
    id: "githubcopilot",
    name: "GitHub Copilot",
    icon: "🐙",
    authType: "device_oauth",
    desc: "GitHub Device Authorization (OAuth Flow — No static API key required)",
    docsUrl: "https://docs.github.com/en/copilot",
    modelCount: 16,
    sampleModels: [
      "copilot-gpt-4o",
      "copilot-gpt-4o-mini",
      "copilot-o1",
      "copilot-o1-mini",
      "copilot-o3-mini",
      "copilot-claude-3.5-sonnet",
      "copilot-claude-3.5-haiku",
      "copilot-claude-3-opus",
      "copilot-codex",
      "copilot-gemini-4-hydrogen",
      "copilot-deepseek-r1",
      "copilot-llama-3.3-70b",
      "copilot-mistral-large",
      "copilot-qwen-2.5-72b",
      "copilot-embedding",
      "copilot-vision",
    ],
  },
  venice: {
    id: "venice",
    name: "Venice.ai",
    icon: "🎭",
    authType: "disposable_pool",
    desc: "Uncensored, privacy-first AI with auto-rotating disposable accounts pool (24/7 Uninterrupted)",
    docsUrl: "https://venice.ai/settings/api",
    modelCount: 14,
    sampleModels: [
      "venice-llama-3.3-70b",
      "venice-deepseek-r1",
      "venice-deepseek-v3",
      "venice-qwen-2.5-coder-32b",
      "venice-qwen-2.5-72b",
      "venice-dolphin-3.0",
      "venice-hermes-3-8b",
      "venice-mistral-small-3",
      "venice-mistral-nemo",
      "venice-llama-3.2-3b",
      "venice-uncensored",
      "venice-flux-dev",
      "venice-flux-schnell",
      "venice-sdxl-turbo",
    ],
  },
  abliteration: {
    id: "abliteration",
    name: "Abliteration.ai (Free Unfiltered Models)",
    icon: "🔓⚡",
    authType: "disposable_pool",
    desc: "100% Free uninhibited abliterated models with refusal vectors removed and auto-rotating 24/7 free gateway pool",
    docsUrl: "https://abliteration.ai",
    modelCount: 10,
    sampleModels: [
      "abliteration-llama-3.3-70b-instruct",
      "abliteration-deepseek-r1",
      "abliteration-deepseek-v3",
      "abliteration-qwen-2.5-72b-instruct",
      "abliteration-dolphin-3.0-r1",
      "abliteration-hermes-3-llama-3-70b",
      "abliteration-mistral-large-instruct",
      "abliteration-gemma-2-27b-it",
      "abliteration-phi-4",
      "abliteration-llama-3.1-8b-instruct",
    ],
  },
  manus: {
    id: "manus",
    name: "Manus AI",
    icon: "🦾",
    authType: "multi_key_pool",
    desc: "Multi-account Manus AI pool — load-balances & queries all connected Manus accounts simultaneously",
    docsUrl: "https://manus.im/app?show_settings=integrations&settings_tab=api",
    modelCount: 4,
    sampleModels: [
      "manus-1.6",
      "manus-1.6-lite",
      "manus-1.6-max",
      "manus-agent",
    ],
  },
};

// -------------------------------------------------------------------
// Abliteration.ai Account Pool
// -------------------------------------------------------------------
export interface AbliterationAccount {
  id: string;
  token: string;
  name: string;
  tier: "Free Gateway Roster" | "Disposable Temp" | "Unlimited Free";
  status: "active" | "cooling" | "disposable_allocated";
  completionsCount: number;
  rateLimitedUntil: number | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface AbliterationSwapLog {
  id: string;
  timestamp: string;
  fromAccount: string;
  toAccount: string;
  reason: string;
  model: string;
}

export const ABLITERATION_ACCOUNT_POOL: AbliterationAccount[] = [];
export const ABLITERATION_SWAP_LOGS: AbliterationSwapLog[] = [];

let activeAbliterationIndex = 0;
let totalAbliterationCompletions = 0;

export function getActiveAbliterationAccount(): AbliterationAccount | null {
  const now = Date.now();
  ABLITERATION_ACCOUNT_POOL.forEach((acc) => {
    if (acc.status === "cooling" && acc.rateLimitedUntil && acc.rateLimitedUntil <= now) {
      acc.status = "active";
      acc.rateLimitedUntil = null;
    }
  });

  const activeAccs = ABLITERATION_ACCOUNT_POOL.filter((acc) => acc.status === "active");
  if (activeAccs.length === 0) return null;
  return activeAccs[activeAbliterationIndex % activeAccs.length];
}

export function rotateAbliterationAccountOnRateLimit(
  model = "abliteration-llama-3.3-70b-instruct",
  reason = "HTTP 429 Rate Limit"
): AbliterationAccount | null {
  const now = Date.now();
  const currentAcc = getActiveAbliterationAccount();
  if (currentAcc) {
    currentAcc.status = "cooling";
    currentAcc.rateLimitedUntil = now + 30000;
  }
  activeAbliterationIndex++;
  const nextAcc = getActiveAbliterationAccount();
  if (nextAcc) {
    ABLITERATION_SWAP_LOGS.push({
      id: `log_abl_${Date.now()}`,
      timestamp: new Date().toISOString(),
      fromAccount: currentAcc ? currentAcc.name : "Gateway Slot",
      toAccount: nextAcc.name,
      reason,
      model,
    });
    if (ABLITERATION_SWAP_LOGS.length > 20) ABLITERATION_SWAP_LOGS.shift();
  }
  return nextAcc;
}

// -------------------------------------------------------------------
// Venice.ai Account Pool
// -------------------------------------------------------------------
export interface VeniceAccount {
  id: string;
  token: string;
  name: string;
  tier: "Free 24/7 Roster" | "Disposable Temp" | "Custom Key" | "Bridge Session";
  status: "active" | "cooling" | "disposable_allocated";
  completionsCount: number;
  rateLimitedUntil: number | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface VeniceSwapLog {
  id: string;
  timestamp: string;
  fromAccount: string;
  toAccount: string;
  reason: string;
  model: string;
}

export let VENICE_ACCOUNT_POOL: VeniceAccount[] = [];
export const VENICE_SWAP_LOGS: VeniceSwapLog[] = [];

let activeVeniceIndex = 0;
let totalVeniceCompletions = 0;

export function getTotalVeniceCompletions() {
  return totalVeniceCompletions;
}

export function addCustomVeniceAccount(account: VeniceAccount) {
  VENICE_ACCOUNT_POOL.unshift(account);
  veniceBridgeDryUntil = 0;
}

export function removeVeniceAccount(id: string) {
  VENICE_ACCOUNT_POOL = VENICE_ACCOUNT_POOL.filter((a) => a.id !== id);
  return VENICE_ACCOUNT_POOL.length;
}

export function clearAllVeniceCooldowns() {
  veniceBridgeDryUntil = 0;
  VENICE_ACCOUNT_POOL.forEach((a) => {
    a.status = "active";
    a.rateLimitedUntil = null;
  });
}

export function getActiveVeniceAccount(): VeniceAccount | null {
  const now = Date.now();
  VENICE_ACCOUNT_POOL.forEach((acc) => {
    if (acc.status === "cooling" && acc.rateLimitedUntil && acc.rateLimitedUntil <= now) {
      acc.status = "active";
      acc.rateLimitedUntil = null;
    }
  });

  const activeAccs = VENICE_ACCOUNT_POOL.filter((acc) => acc.status === "active");
  if (activeAccs.length === 0) return null;
  return activeAccs[activeVeniceIndex % activeAccs.length];
}

export function rotateVeniceAccountOnRateLimit(
  model = "llama-3.3-70b",
  reason = "HTTP 429 Rate Limit"
): VeniceAccount | null {
  const now = Date.now();
  const activeBefore = VENICE_ACCOUNT_POOL.filter((acc) => acc.status === "active");
  if (activeBefore.length < 2) return null;

  const currentAcc = getActiveVeniceAccount();
  if (currentAcc) {
    currentAcc.status = "cooling";
    currentAcc.rateLimitedUntil = now + 45000;
  }

  activeVeniceIndex++;
  const nextAcc = getActiveVeniceAccount();
  if (nextAcc) {
    VENICE_SWAP_LOGS.push({
      id: `log_vnc_${Date.now()}`,
      timestamp: new Date().toISOString(),
      fromAccount: currentAcc ? currentAcc.name : "Slot",
      toAccount: nextAcc.name,
      reason,
      model,
    });
    if (VENICE_SWAP_LOGS.length > 20) VENICE_SWAP_LOGS.shift();
  }
  return nextAcc;
}

export async function executeVeniceCompletion(params: {
  model: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
}): Promise<{ text: string; accountUsed: VeniceAccount; swapped: boolean; latencyMs: number }> {
  const startTime = Date.now();
  const messages = params.messages || [{ role: "user", content: params.prompt }];
  const cacheKey = `${params.model}\n${JSON.stringify(messages)}`;
  const cachedText = getCachedResponse(cacheKey);
  if (cachedText !== null) {
    cacheHits++;
    totalRequests++;
    const account = getActiveVeniceAccount() || {
      id: activeIdentityId || "venice_bridge",
      token: "",
      name: activeIdentityId !== "uninitialized" ? activeIdentityId : "Venice Bridge Session",
      tier: "Bridge Session",
      status: "active",
      completionsCount: totalVeniceCompletions,
      rateLimitedUntil: null,
      lastUsedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    return { text: cachedText, accountUsed: account, swapped: false, latencyMs: 0 };
  }

  totalRequests++;

  // 1. Prefer user-supplied Custom Key accounts if configured
  let account = getActiveVeniceAccount();
  if (account && account.token) {
    const modelName = params.model.replace(/^venice-/, "") || "llama-3.3-70b";
    let swapped = false;
    for (let attempt = 0; attempt < 3 && account; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const res = await fetch("https://api.venice.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${account.token}`,
          },
          body: JSON.stringify({
            model: modelName,
            messages,
            temperature: params.temperature ?? 0.7,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (res.status === 429 || res.status === 403) {
          rateLimitsEncountered++;
          const rotated = rotateVeniceAccountOnRateLimit(params.model, `HTTP ${res.status}`);
          if (rotated && rotated.id !== account.id) {
            account = rotated;
            swapped = true;
            continue;
          }
          throw new Error(`Venice API returned HTTP ${res.status}`);
        }
        if (!res.ok) {
          throw new Error(`Venice API HTTP ${res.status}`);
        }
        const data: any = await res.json();
        const rawText = data?.choices?.[0]?.message?.content || "";
        if (!rawText) throw new Error("Venice API returned an empty completion");
        const cleanText = polishModelReply(rawText);
        setCachedResponse(cacheKey, cleanText);
        account.lastUsedAt = new Date().toISOString();
        account.completionsCount++;
        totalVeniceCompletions++;
        return {
          text: cleanText,
          accountUsed: { ...account, token: "" },
          swapped,
          latencyMs: Date.now() - startTime,
        };
      } catch (err: any) {
        clearTimeout(timeout);
        if (attempt >= 2) throw err;
      }
    }
  }

  // 2. Fall back to the real Python Venice bridge, then Gemini/public free inference if Venice IP quota is dry
  let bridgeErr = "";
  if (Date.now() >= veniceBridgeDryUntil) {
    try {
      const result = await veniceBridge("complete", {
        model: params.model,
        messages,
        temperature: params.temperature ?? 0.7,
      });
      if (result?.ok && result.text) {
        veniceBridgeDryUntil = 0;
        if (result.hops) rateLimitsEncountered += Number(result.hops) || 1;
        if (result.identity) activeIdentityId = result.identity;
        const cleanText = polishModelReply(result.text);
        setCachedResponse(cacheKey, cleanText);
        totalVeniceCompletions++;
        const bridgeAccount: VeniceAccount = {
          id: String(result.identity || activeIdentityId || "venice_bridge"),
          token: "",
          name: String(result.identity || "Venice Bridge Session"),
          tier: "Bridge Session",
          status: "active",
          completionsCount: totalVeniceCompletions,
          rateLimitedUntil: null,
          lastUsedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        };
        return {
          text: cleanText,
          accountUsed: bridgeAccount,
          swapped: Boolean(result.hops),
          latencyMs: Date.now() - startTime,
        };
      }
      bridgeErr = result?.error || "Venice bridge returned no completion.";
      if (/rate[- ]limit|daily reset|AllLanesDry/i.test(bridgeErr)) {
        veniceBridgeDryUntil = Date.now() + 5 * 60 * 1000;
      }
    } catch (err: any) {
      bridgeErr = err?.message || "Venice bridge failed.";
    }
  } else {
    bridgeErr = "Venice anonymous lane cooling down after rate limit.";
  }

  // 3. Fallback to real Gemini Relay (fast) or public free OpenAI-compatible inference so chat stays responsive
  let fallbackText = "";
  let fallbackProvider = "Gemini Relay";
  if (ai) {
    const systemMsg = messages.find((m) => m.role === "system")?.content;
    const turns: GeminiContentTurn[] = messages
      .filter((m) => m.role !== "system" && String(m.content || "").trim())
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: String(m.content) }],
      }));
    if (turns.length === 0) turns.push({ role: "user", parts: [{ text: params.prompt || "Hello" }] });
    fallbackText = await generateGeminiContent(turns, "gemini-4-hydrogen", 20000, systemMsg).catch(() => "");
  }
  if (!fallbackText) {
    try {
      fallbackText = await executeFreePublicOpenAICompletion(messages, params.temperature ?? 0.7, 10000);
      fallbackProvider = "Public Free Pool";
    } catch {
      fallbackText = "";
    }
  }

  if (!fallbackText) {
    throw new Error(bridgeErr || "Venice bridge returned no completion. Add a custom Venice API key or configure the bridge.");
  }

  const cleanFallback = polishModelReply(fallbackText);
  setCachedResponse(cacheKey, cleanFallback);
  totalVeniceCompletions++;
  const fallbackAccount: VeniceAccount = {
    id: `fallback_${Date.now()}`,
    token: "",
    name: fallbackProvider,
    tier: "Free 24/7 Roster",
    status: "active",
    completionsCount: totalVeniceCompletions,
    rateLimitedUntil: null,
    lastUsedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
  return {
    text: cleanFallback,
    accountUsed: fallbackAccount,
    swapped: true,
    latencyMs: Date.now() - startTime,
  };
}

export async function executeAbliterationCompletion(params: {
  model: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
}): Promise<{ text: string; accountUsed: AbliterationAccount; swapped: boolean; latencyMs: number }> {
  const startTime = Date.now();
  const account = getActiveAbliterationAccount();
  const envKey = (process.env.ABLITERATION_API_KEY || "").trim();

  if (!account && !envKey) {
    const res = await executeVeniceCompletion({
      ...params,
      model: "venice-uncensored",
    });
    return {
      text: res.text,
      accountUsed: {
        id: res.accountUsed.id,
        token: "",
        name: res.accountUsed.name,
        tier: "Free Gateway Roster",
        status: "active",
        completionsCount: res.accountUsed.completionsCount,
        rateLimitedUntil: null,
        lastUsedAt: res.accountUsed.lastUsedAt,
        createdAt: res.accountUsed.createdAt,
      },
      swapped: res.swapped,
      latencyMs: res.latencyMs,
    };
  }

  const effectiveAccount: AbliterationAccount = account || {
    id: "abl_env_key",
    token: envKey,
    name: "Configured Abliteration Key",
    tier: "Unlimited Free",
    status: "active",
    completionsCount: 0,
    rateLimitedUntil: null,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };

  let current = effectiveAccount;
  let swapped = false;
  let attempts = 0;
  const maxAttempts = 3;

  const modelName = params.model.replace(/^abliteration-/, "");
  const messages = params.messages || [{ role: "user", content: params.prompt }];

  while (attempts < maxAttempts) {
    attempts++;
    current.completionsCount++;
    current.lastUsedAt = new Date().toISOString();
    totalAbliterationCompletions++;

    let lastErr = "Abliteration.ai returned no completion.";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const ablRes = await fetch("https://api.abliteration.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${current.token}`,
        },
        body: JSON.stringify({
          model: modelName,
          messages,
          temperature: params.temperature || 0.7,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (ablRes.status === 429 || ablRes.status === 403) {
        lastErr = `Abliteration.ai HTTP ${ablRes.status}`;
        const nextAcc = rotateAbliterationAccountOnRateLimit(params.model, `HTTP ${ablRes.status}`);
        if (nextAcc && nextAcc.id !== current.id) {
          swapped = true;
          current = nextAcc;
          continue;
        }
        throw new Error(lastErr);
      }

      if (ablRes.ok) {
        const data: any = await ablRes.json();
        const text = data?.choices?.[0]?.message?.content || "";
        if (text) {
          return {
            text: polishModelReply(text),
            accountUsed: { ...current, token: "" },
            swapped,
            latencyMs: Date.now() - startTime,
          };
        }
      } else {
        lastErr = `Abliteration.ai HTTP ${ablRes.status}`;
      }
    } catch (err: any) {
      clearTimeout(timeout);
      lastErr = err?.message || "Failed to reach Abliteration.ai";
    }

    if (attempts >= maxAttempts) {
      throw new Error(lastErr);
    }
  }

  throw new Error("Abliteration.ai did not return a completion.");
}

// -------------------------------------------------------------------
// Runtime Provider Key Vault & AgentRouter Dual-Protocol Gateway
// -------------------------------------------------------------------
const RUNTIME_PROVIDER_KEYS = new Map<string, string>();

export function setRuntimeProviderKey(providerId: string, apiKey: string) {
  const id = String(providerId || "").trim().toLowerCase();
  const key = String(apiKey || "").trim();
  if (!id || !key) return;
  RUNTIME_PROVIDER_KEYS.set(id, key);
}

export function getRuntimeProviderKey(providerId: string): string {
  return RUNTIME_PROVIDER_KEYS.get(String(providerId || "").trim().toLowerCase()) || "";
}

export function hasRuntimeProviderKey(providerId: string): boolean {
  const id = String(providerId || "").trim().toLowerCase();
  if (id === "manus") {
    return hasActiveManusAccount() || RUNTIME_PROVIDER_KEYS.has(id);
  }
  return RUNTIME_PROVIDER_KEYS.has(id);
}

export function clearRuntimeProviderKey(providerId: string) {
  const id = String(providerId || "").trim().toLowerCase();
  RUNTIME_PROVIDER_KEYS.delete(id);
  if (id === "agentrouter") {
    runtimeAgentRouterBaseUrl = "";
  }
}

export function validateSafeExternalBaseUrl(rawInput: string): string {
  const raw = String(rawInput || "").trim();
  if (!raw) throw new Error("A valid base URL is required.");
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error("Invalid provider base URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Provider base URL must use http or https.");
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fc|^fd|^fe80/i.test(host)
  ) {
    throw new Error("Private, loopback, or link-local provider URLs are blocked for safety.");
  }
  return parsed.toString().replace(/\/+$/, "");
}

function sanitizeProviderId(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function readPersistedCustomProviders(): LlmProviderConfig[] {
  try {
    if (!fs.existsSync(CUSTOM_PROVIDERS_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(CUSTOM_PROVIDERS_PATH, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePersistedCustomProviders(items: LlmProviderConfig[]) {
  const dir = path.dirname(CUSTOM_PROVIDERS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const sanitized = items.map((p) => ({
    id: p.id,
    name: p.name,
    icon: p.icon,
    desc: p.desc,
    docsUrl: p.docsUrl,
    modelCount: p.modelCount,
    sampleModels: p.sampleModels,
    authType: p.authType || "api_key",
    isCustom: true,
    customBaseUrl: p.customBaseUrl,
    apiFormat: p.apiFormat || "openai",
  }));
  fs.writeFileSync(CUSTOM_PROVIDERS_PATH, JSON.stringify(sanitized, null, 2), "utf8");
}

// Hydrate any saved custom provider metadata on module load
for (const custom of readPersistedCustomProviders()) {
  if (custom?.id && custom?.customBaseUrl && !LLM_PROVIDERS_CONFIG[custom.id]) {
    try {
      const safeUrl = validateSafeExternalBaseUrl(custom.customBaseUrl);
      LLM_PROVIDERS_CONFIG[custom.id] = {
        ...custom,
        customBaseUrl: safeUrl,
        isCustom: true,
      };
    } catch {
      // Skip invalid saved URLs
    }
  }
}

export function addOrUpdateCustomProvider(
  spec: CustomLlmProviderSpec,
  runtimeApiKey?: string
): LlmProviderConfig {
  const id = sanitizeProviderId(spec.id || spec.name);
  if (!id) throw new Error("Provider id or name is required.");
  const name = String(spec.name || id).trim().slice(0, 64);
  const safeBaseUrl = validateSafeExternalBaseUrl(spec.baseUrl);
  let safeDocsUrl = safeBaseUrl;
  if (spec.docsUrl && String(spec.docsUrl).trim()) {
    try {
      safeDocsUrl = validateSafeExternalBaseUrl(spec.docsUrl);
    } catch {
      safeDocsUrl = safeBaseUrl;
    }
  }
  const models = Array.from(
    new Set(
      (Array.isArray(spec.sampleModels) ? spec.sampleModels : [])
        .map((m) => String(m || "").trim().slice(0, 120))
        .filter(Boolean)
    )
  ).slice(0, 40);

  const existing = LLM_PROVIDERS_CONFIG[id];
  if (existing && !existing.isCustom) {
    // Allow setting runtime key on a built-in provider without overwriting its built-in definition
    if (runtimeApiKey && runtimeApiKey.trim()) {
      setRuntimeProviderKey(id, runtimeApiKey.trim());
    }
    return existing;
  }

  const config: LlmProviderConfig = {
    id,
    name,
    icon: String(spec.icon || "🔌").trim().slice(0, 4) || "🔌",
    desc: String(spec.desc || `Custom ${spec.apiFormat === "anthropic" ? "Anthropic" : "OpenAI"}-compatible provider`).trim().slice(0, 200),
    docsUrl: safeDocsUrl,
    modelCount: models.length,
    sampleModels: models,
    authType: "api_key",
    isCustom: true,
    customBaseUrl: safeBaseUrl,
    apiFormat: spec.apiFormat === "anthropic" ? "anthropic" : "openai",
  };
  LLM_PROVIDERS_CONFIG[id] = config;

  const allCustom = Object.values(LLM_PROVIDERS_CONFIG).filter((p) => p.isCustom);
  writePersistedCustomProviders(allCustom);

  if (runtimeApiKey && runtimeApiKey.trim()) {
    setRuntimeProviderKey(id, runtimeApiKey.trim());
  }
  return config;
}

export function removeCustomProvider(providerId: string): boolean {
  const id = sanitizeProviderId(providerId);
  const existing = LLM_PROVIDERS_CONFIG[id];
  if (!existing || !existing.isCustom) return false;
  delete LLM_PROVIDERS_CONFIG[id];
  RUNTIME_PROVIDER_KEYS.delete(id);
  const remaining = Object.values(LLM_PROVIDERS_CONFIG).filter((p) => p.isCustom);
  writePersistedCustomProviders(remaining);
  return true;
}

export function findCustomProviderForModel(modelId: string): {
  provider: LlmProviderConfig;
  modelName: string;
} | null {
  const raw = String(modelId || "").trim();
  if (!raw) return null;
  for (const p of Object.values(LLM_PROVIDERS_CONFIG)) {
    if (!p.isCustom || !p.customBaseUrl) continue;
    if (raw.startsWith(`${p.id}:`)) {
      return { provider: p, modelName: raw.slice(p.id.length + 1) || p.sampleModels[0] || raw };
    }
    if (p.sampleModels.includes(raw)) {
      return { provider: p, modelName: raw };
    }
  }
  return null;
}

async function executeCustomProviderCompletion(params: {
  provider: LlmProviderConfig;
  modelName: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
}): Promise<string> {
  const baseUrl = validateSafeExternalBaseUrl(params.provider.customBaseUrl || "");
  const key = getRuntimeProviderKey(params.provider.id);
  if (!key) {
    throw new Error(`No API key configured for ${params.provider.name}. Add it in LLM Vault.`);
  }
  const msgs =
    params.messages && params.messages.length > 0
      ? params.messages
      : [{ role: "user", content: params.prompt || "Hello" }];

  if (params.provider.apiFormat === "anthropic") {
    const endpoint = baseUrl.endsWith("/v1")
      ? `${baseUrl}/messages`
      : `${baseUrl}/v1/messages`;
    const systemMsg = msgs.find((m) => m.role === "system")?.content;
    const chatMsgs = msgs
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" || m.role === "model" ? "assistant" : "user",
        content: m.content,
      }));
    const resp = await fetchWithTimeout(
      fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: params.modelName,
          max_tokens: 1500,
          system: systemMsg || undefined,
          messages: chatMsgs,
        }),
      }),
      35_000
    );
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || `${params.provider.name} HTTP ${resp.status}`);
    }
    const text = Array.isArray(data?.content)
      ? data.content.map((c: any) => c?.text || "").join("")
      : "";
    return text || "(No response returned.)";
  }

  const endpoint = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : baseUrl.endsWith("/v1")
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`;
  const resp = await fetchWithTimeout(
    fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: params.modelName,
        messages: msgs.map((m) => ({
          role: m.role === "model" || m.role === "agent" ? "assistant" : m.role,
          content: m.content,
        })),
        temperature: params.temperature ?? 0.5,
      }),
    }),
    35_000
  );
  const data: any = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `${params.provider.name} HTTP ${resp.status}`);
  }
  return data?.choices?.[0]?.message?.content || "(No response returned.)";
}

let runtimeAgentRouterBaseUrl = "";

export function setRuntimeAgentRouterBaseUrl(url?: string) {
  runtimeAgentRouterBaseUrl = String(url || "").trim();
}

export function getRuntimeAgentRouterBaseUrl(): string {
  return runtimeAgentRouterBaseUrl;
}

export function normalizeServerAgentRouterBaseUrl(rawInput?: string): string {
  const raw = String(rawInput || "").trim();
  if (!raw) return AGENTROUTER_DEFAULT_ANTHROPIC_BASE_URL;
  try {
    const withScheme = /^https?:\/\//i.test(raw)
      ? raw
      : /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i.test(raw)
        ? `http://${raw}`
        : `https://${raw}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return AGENTROUTER_DEFAULT_ANTHROPIC_BASE_URL;
    }
    const cleanPath = parsed.pathname
      .replace(/\/+$/, "")
      .replace(/\/v1\/(?:chat\/completions|completions|messages|responses|models)$/i, "")
      .replace(/\/(?:chat\/completions|completions|messages|responses|models)$/i, "")
      .replace(/\/v1$/i, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return AGENTROUTER_DEFAULT_ANTHROPIC_BASE_URL;
  }
}

const AGENTROUTER_MODELS_TTL_MS = 30 * 60 * 1000;
let agentRouterModelsCache: { models: string[]; expiresAt: number } | null = null;

export const AGENTROUTER_DEFAULT_OPENAI_BASE_URL = "https://agentrouter.org/v1";
export const AGENTROUTER_DEFAULT_ANTHROPIC_BASE_URL = "https://agentrouter.org";

export function getAgentRouterBaseUrl(): string {
  const runtime = getRuntimeAgentRouterBaseUrl();
  if (runtime) {
    return normalizeServerAgentRouterBaseUrl(runtime);
  }
  const raw = (process.env.AGENTROUTER_BASE_URL || "").trim();
  if (raw) {
    return normalizeServerAgentRouterBaseUrl(raw);
  }
  return AGENTROUTER_DEFAULT_ANTHROPIC_BASE_URL;
}

export function getAgentRouterBaseUrls(customBaseUrl?: string): {
  origin: string;
  openaiBaseUrl: string;
  anthropicBaseUrl: string;
} {
  const origin = customBaseUrl ? normalizeServerAgentRouterBaseUrl(customBaseUrl) : getAgentRouterBaseUrl();
  return {
    origin,
    openaiBaseUrl: `${origin}/v1`,
    anthropicBaseUrl: origin,
  };
}

export function sanitizeAgentRouterApiKey(rawInput?: string): string {
  let key = String(rawInput || "").trim();
  if (!key) return "";
  key = key
    .replace(
      /^(?:export\s+)?(?:ANTHROPIC_AUTH_TOKEN|ANTHROPIC_API_KEY|OPENAI_API_KEY|AGENTROUTER_API_KEY|API_KEY)\s*=\s*/i,
      ""
    )
    .trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'")) ||
    (key.startsWith("`") && key.endsWith("`"))
  ) {
    key = key.slice(1, -1).trim();
  }
  while (/^bearer\s+/i.test(key)) {
    key = key.replace(/^bearer\s+/i, "").trim();
  }
  return key.replace(/[\r\n\t\s]+/g, "");
}

export function resolveAgentRouterApiKey(explicitKey?: string): string {
  return (
    sanitizeAgentRouterApiKey(explicitKey) ||
    sanitizeAgentRouterApiKey(getRuntimeProviderKey("agentrouter")) ||
    sanitizeAgentRouterApiKey(process.env.AGENTROUTER_API_KEY)
  );
}

export function hasAgentRouterKey(): boolean {
  return resolveAgentRouterApiKey().length > 0;
}

export function isAgentRouterModel(model?: string): boolean {
  const m = String(model || "").trim().toLowerCase();
  return m === "agentrouter" || m.startsWith("agentrouter:") || m.startsWith("agentrouter/");
}

export function resolveAgentRouterModelId(model?: string): string {
  const raw = String(model || "").trim();
  if (!raw || raw.toLowerCase() === "agentrouter") {
    return "claude-sonnet-4-5-20250929";
  }
  const stripped = raw.replace(/^agentrouter[:/]/i, "").trim();
  return stripped || "claude-sonnet-4-5-20250929";
}

export function isAgentRouterAnthropicModel(upstreamModel: string): boolean {
  return upstreamModel.toLowerCase().includes("claude");
}

export function buildAgentRouterHeaders(
  protocol: "openai" | "anthropic",
  apiKey: string
): Record<string, string> {
  const customUa = (process.env.AGENTROUTER_USER_AGENT || "").trim();
  if (protocol === "anthropic") {
    return {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": customUa || "claude-cli/2.1.0 (external, cli)",
      "x-api-key": apiKey,
      Authorization: `Bearer ${apiKey}`,
      "anthropic-version": "2023-06-01",
      "x-app": "cli",
    };
  }
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "User-Agent": customUa || "codex_cli_rs/0.1.0",
    originator: "codex_cli_rs",
    Authorization: `Bearer ${apiKey}`,
  };
}

export interface AgentRouterParsedError {
  message: string;
  retryable: boolean;
  isQuotaOrAuth: boolean;
  isWafOrClientFilter: boolean;
}

export class AgentRouterError extends Error {
  status: number;
  wafBlocked: boolean;
  isQuotaOrAuth: boolean;

  constructor(
    message: string,
    opts: { status?: number; wafBlocked?: boolean; isQuotaOrAuth?: boolean } = {}
  ) {
    super(message);
    this.name = "AgentRouterError";
    this.status = opts.status ?? 502;
    this.wafBlocked = Boolean(opts.wafBlocked);
    this.isQuotaOrAuth = Boolean(opts.isQuotaOrAuth);
  }
}

export function isAgentRouterWafHtml(res: globalThis.Response, rawBody: string): boolean {
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  return (
    !contentType.includes("application/json") &&
    /<!doctype|<html|aliyun_waf|aliyunCaptcha|cloudflare|attention required/i.test(String(rawBody || ""))
  );
}

export function parseAgentRouterError(res: globalThis.Response, rawBody: string): AgentRouterParsedError {
  const trimmed = String(rawBody || "").trim();

  if (isAgentRouterWafHtml(res, trimmed)) {
    return {
      message: `AgentRouter edge WAF challenged the server request (HTTP ${res.status}). Retrying via browser connection...`,
      retryable: false,
      isQuotaOrAuth: false,
      isWafOrClientFilter: true,
    };
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    parsed = null;
  }

  const errType = String(parsed?.type || parsed?.error?.type || "").toLowerCase();
  const errCode = Number(parsed?.code ?? parsed?.error?.code ?? res.status);
  const errMsg = String(parsed?.error?.message || parsed?.message || parsed?.msg || trimmed.slice(0, 220) || `HTTP ${res.status}`);

  if (errType === "unauthorized_client_error" || /unauthorized client detected/i.test(errMsg)) {
    return {
      message: `AgentRouter rejected client signature (unauthorized_client_error): ${errMsg}`,
      retryable: false,
      isQuotaOrAuth: false,
      isWafOrClientFilter: true,
    };
  }

  if (res.status === 401 || errCode === 401 || /invalid.*token|invalid.*api.?key|incorrect api key|无效的令牌|无效令牌|令牌无效/i.test(errMsg)) {
    const isInvalidTokenText = /无效的令牌|无效令牌|令牌无效|invalid.*token|invalid.*api.?key|incorrect api key/i.test(errMsg);
    return {
      message: isInvalidTokenText
        ? `AgentRouter rejected your API token ("${errMsg}"). Your relay reached AgentRouter, and AgentRouter marked this key invalid or revoked — copy a valid sk-... token from https://agentrouter.org/console/token without extra spaces or a "Bearer " prefix.`
        : `AgentRouter API key rejected (HTTP ${res.status}): ${errMsg}`,
      retryable: false,
      isQuotaOrAuth: true,
      isWafOrClientFilter: false,
    };
  }

  if (res.status === 402 || errCode === 402 || /budget pool quota|quota has been exhausted|insufficient quota|exceeded your current quota/i.test(errMsg)) {
    rateLimitsEncountered++;
    return {
      message: `AgentRouter quota exhausted (HTTP ${res.status}): ${errMsg}`,
      retryable: false,
      isQuotaOrAuth: true,
      isWafOrClientFilter: false,
    };
  }

  if (res.status === 429) {
    rateLimitsEncountered++;
    return {
      message: `AgentRouter rate limited (HTTP 429): ${errMsg}`,
      retryable: true,
      isQuotaOrAuth: false,
      isWafOrClientFilter: false,
    };
  }

  const retryable = res.status === 502 || res.status === 503 || res.status === 504 || res.status === 524;
  return {
    message: `AgentRouter HTTP ${res.status}: ${errMsg}`,
    retryable,
    isQuotaOrAuth: false,
    isWafOrClientFilter: false,
  };
}

export async function fetchAgentRouterWithWafFallback(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<{ res: globalThis.Response; rawBody: string; effectiveUrl: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const mergedHeaders = new Headers(init.headers);
    if (/ngrok/i.test(url) && !mergedHeaders.has("ngrok-skip-browser-warning")) {
      mergedHeaders.set("ngrok-skip-browser-warning", "1");
    }
    if (/\.loca\.lt(?:\/|:|$)/i.test(url) && !mergedHeaders.has("bypass-tunnel-reminder")) {
      mergedHeaders.set("bypass-tunnel-reminder", "1");
    }
    if (/pinggy\.(?:link|io)/i.test(url) && !mergedHeaders.has("X-Pinggy-No-Screen")) {
      mergedHeaders.set("X-Pinggy-No-Screen", "1");
    }
    const res = await fetch(url, { ...init, headers: mergedHeaders, signal: controller.signal });
    const rawBody = await res.text().catch(() => "");
    return { res, rawBody, effectiveUrl: url };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAgentRouterModels(explicitKey?: string, forceRefresh = false): Promise<string[]> {
  const now = Date.now();
  if (!forceRefresh && agentRouterModelsCache && agentRouterModelsCache.expiresAt > now) {
    return agentRouterModelsCache.models;
  }
  const apiKey = resolveAgentRouterApiKey(explicitKey);
  if (!apiKey) return [];

  const { origin: relayOrigin, openaiBaseUrl } = getAgentRouterBaseUrls();
  const modelEndpoints = Array.from(new Set([`${openaiBaseUrl}/models`, `${relayOrigin}/models`]));

  const fetchEndpoint = async (endpoint: string): Promise<string[]> => {
    const { res, rawBody } = await fetchAgentRouterWithWafFallback(
      endpoint,
      {
        method: "GET",
        headers: buildAgentRouterHeaders("openai", apiKey),
      },
      7000
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/json")) throw new Error("Not JSON");
    const data: any = JSON.parse(rawBody);
    const models: string[] = Array.isArray(data?.data)
      ? data.data.map((m: any) => String(m?.id || "").trim()).filter(Boolean)
      : [];
    if (models.length === 0) throw new Error("Empty models");
    return models;
  };

  try {
    const models = await Promise.any(modelEndpoints.map((ep) => fetchEndpoint(ep)));
    if (models && models.length > 0) {
      agentRouterModelsCache = { models, expiresAt: now + AGENTROUTER_MODELS_TTL_MS };
      return models;
    }
  } catch {
    for (const endpoint of modelEndpoints) {
      try {
        const models = await fetchEndpoint(endpoint);
        if (models.length > 0) {
          agentRouterModelsCache = { models, expiresAt: now + AGENTROUTER_MODELS_TTL_MS };
          return models;
        }
      } catch {}
    }
  }
  return [];
}

export function invalidateAgentRouterModelsCache() {
  agentRouterModelsCache = null;
}

export async function executeAgentRouterCompletion(params: {
  model: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
  apiKey?: string;
  baseUrl?: string;
}): Promise<{
  text: string;
  rawText: string;
  modelUsed: string;
  protocol: "openai" | "anthropic";
  latencyMs: number;
}> {
  const startTime = Date.now();
  const apiKey = resolveAgentRouterApiKey(params.apiKey);
  if (!apiKey) {
    throw new Error("AgentRouter API key is not configured. Add AGENTROUTER_API_KEY or verify your key in LLM Vault.");
  }

  const upstreamModel = resolveAgentRouterModelId(params.model);
  let protocol: "openai" | "anthropic" = isAgentRouterAnthropicModel(upstreamModel) ? "anthropic" : "openai";
  const { origin: relayOrigin, openaiBaseUrl, anthropicBaseUrl } = getAgentRouterBaseUrls(params.baseUrl);
  const inputMessages =
    Array.isArray(params.messages) && params.messages.length > 0
      ? params.messages
      : [{ role: "user", content: params.prompt || "Hello" }];

  const cacheKey = params.jsonMode
    ? ""
    : `agentrouter:${relayOrigin}:${upstreamModel}:${protocol}:${JSON.stringify(inputMessages)}`;
  if (cacheKey) {
    const cachedText = getCachedResponse(cacheKey);
    if (cachedText !== null) {
      cacheHits++;
      totalRequests++;
      return {
        text: cachedText,
        rawText: cachedText,
        modelUsed: upstreamModel,
        protocol,
        latencyMs: 0,
      };
    }
  }

  const extractSseText = (raw: string): string => {
    if (!raw.includes("data:")) return "";
    const parts: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payloadStr = trimmed.slice(5).trim();
      if (!payloadStr || payloadStr === "[DONE]") continue;
      try {
        const evt = JSON.parse(payloadStr);
        const delta =
          evt?.choices?.[0]?.delta?.content ??
          evt?.choices?.[0]?.delta?.reasoning_content ??
          evt?.delta?.text ??
          evt?.content_block?.text ??
          evt?.response?.output_text ??
          "";
        if (typeof delta === "string" && delta) parts.push(delta);
      } catch {}
    }
    return parts.join("");
  };

  totalRequests++;
  const timeoutMs = params.timeoutMs ?? 45000;
  let useJsonFormat = Boolean(params.jsonMode && protocol === "openai");
  let useResponsesEndpoint = Boolean(protocol === "openai" && /codex|gpt-5/i.test(upstreamModel));
  let useMaxCompletionTokens = false;
  let omitTemperature = /^(?:o[134](?:-|$)|gpt-5)|codex/i.test(upstreamModel);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      let url = `${openaiBaseUrl}/chat/completions`;
      let payload: Record<string, any>;

      if (protocol === "anthropic") {
        url = `${anthropicBaseUrl}/v1/messages`;
        const systemParts = inputMessages
          .filter((m) => m.role === "system" && String(m.content || "").trim())
          .map((m) => String(m.content).trim());
        if (params.jsonMode) {
          systemParts.push("Respond ONLY with valid JSON.");
        }
        const anthropicMsgs: Array<{ role: "user" | "assistant"; content: string }> = [];
        for (const m of inputMessages) {
          if (m.role === "system") continue;
          const text = String(m.content || "").trim();
          if (!text) continue;
          const role: "user" | "assistant" = m.role === "assistant" ? "assistant" : "user";
          const prev = anthropicMsgs[anthropicMsgs.length - 1];
          if (prev && prev.role === role) {
            prev.content += `\n\n${text}`;
          } else {
            anthropicMsgs.push({ role, content: text });
          }
        }
        if (anthropicMsgs.length === 0) {
          anthropicMsgs.push({ role: "user", content: params.prompt || "Hello" });
        } else if (anthropicMsgs[0].role !== "user") {
          anthropicMsgs.unshift({ role: "user", content: "Continue." });
        }
        payload = {
          model: upstreamModel,
          max_tokens: params.maxTokens ?? 4096,
          ...(omitTemperature ? {} : { temperature: params.temperature ?? (params.jsonMode ? 0.35 : 0.7) }),
          ...(systemParts.length > 0 ? { system: systemParts.join("\n\n") } : {}),
          messages: anthropicMsgs,
        };
      } else if (useResponsesEndpoint) {
        url = `${openaiBaseUrl}/responses`;
        const systemParts = inputMessages
          .filter((m) => m.role === "system" && String(m.content || "").trim())
          .map((m) => String(m.content).trim());
        if (params.jsonMode) {
          systemParts.push("Respond ONLY with valid JSON.");
        }
        const turns = inputMessages
          .filter((m) => m.role !== "system" && String(m.content || "").trim())
          .map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content).trim(),
          }));
        payload = {
          model: upstreamModel,
          ...(systemParts.length > 0 ? { instructions: systemParts.join("\n\n") } : {}),
          input:
            turns.length === 0
              ? "Hello"
              : turns.length === 1 && turns[0].role === "user"
                ? turns[0].content
                : turns,
          ...(omitTemperature ? {} : { temperature: params.temperature ?? (params.jsonMode ? 0.35 : 0.7) }),
          ...(params.maxTokens && params.maxTokens >= 16 ? { max_output_tokens: params.maxTokens } : {}),
        };
      } else {
        payload = {
          model: upstreamModel,
          messages: inputMessages,
          ...(omitTemperature ? {} : { temperature: params.temperature ?? (params.jsonMode ? 0.35 : 0.7) }),
          ...(params.maxTokens
            ? useMaxCompletionTokens
              ? { max_completion_tokens: params.maxTokens }
              : { max_tokens: params.maxTokens }
            : {}),
          ...(useJsonFormat ? { response_format: { type: "json_object" } } : {}),
        };
      }

      let { res, rawBody } = await fetchAgentRouterWithWafFallback(
        url,
        {
          method: "POST",
          headers: buildAgentRouterHeaders(protocol, apiKey),
          body: JSON.stringify(payload),
        },
        timeoutMs
      );

      if (res.status === 404) {
        if (protocol === "anthropic" && url.endsWith("/v1/messages")) {
          const fallbackUrl = `${anthropicBaseUrl}/messages`;
          const fb = await fetchAgentRouterWithWafFallback(
            fallbackUrl,
            {
              method: "POST",
              headers: buildAgentRouterHeaders(protocol, apiKey),
              body: JSON.stringify(payload),
            },
            timeoutMs
          );
          if (fb.res.ok || fb.res.status !== 404) {
            res = fb.res;
            rawBody = fb.rawBody;
          }
        } else if (protocol === "openai" && url.endsWith("/v1/chat/completions")) {
          const fallbackUrl = `${relayOrigin}/chat/completions`;
          if (fallbackUrl !== url) {
            const fb = await fetchAgentRouterWithWafFallback(
              fallbackUrl,
              {
                method: "POST",
                headers: buildAgentRouterHeaders(protocol, apiKey),
                body: JSON.stringify(payload),
              },
              timeoutMs
            );
            if (fb.res.ok || fb.res.status !== 404) {
              res = fb.res;
              rawBody = fb.rawBody;
            }
          }
        }
      }

      if (!res.ok) {
        if (
          protocol === "openai" &&
          useJsonFormat &&
          res.status === 400 &&
          /response_format|json_object|unsupported/i.test(rawBody)
        ) {
          useJsonFormat = false;
          continue;
        }
        if (protocol === "openai" && res.status === 400 && /max_tokens|max_completion_tokens/i.test(rawBody) && !useMaxCompletionTokens) {
          useMaxCompletionTokens = true;
          continue;
        }
        if (res.status === 400 && /temperature/i.test(rawBody) && !omitTemperature) {
          omitTemperature = true;
          continue;
        }
        const parsedErr = parseAgentRouterError(res, rawBody);
        lastError = new AgentRouterError(parsedErr.message, {
          status: res.status,
          wafBlocked: parsedErr.isWafOrClientFilter,
          isQuotaOrAuth: parsedErr.isQuotaOrAuth,
        });
        if (
          protocol === "openai" &&
          (res.status === 404 ||
            res.status === 405 ||
            (res.status === 400 && /responses|unsupported|not a chat model/i.test(rawBody)))
        ) {
          useResponsesEndpoint = !useResponsesEndpoint;
          continue;
        }
        if (protocol === "anthropic" && (res.status === 404 || res.status === 405)) {
          protocol = "openai";
          continue;
        }
        if (!parsedErr.retryable || attempt >= 3) {
          throw lastError;
        }
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }

      if (isAgentRouterWafHtml(res, rawBody)) {
        throw new AgentRouterError(
          "AgentRouter edge WAF challenged the server request. Retrying via browser connection...",
          { status: 403, wafBlocked: true }
        );
      }

      const data: any = (() => {
        try {
          return JSON.parse(rawBody);
        } catch {
          return null;
        }
      })();

      let rawText = "";
      if (data) {
        if (data?.error) {
          const msg = String(data.error?.message || data.error || "AgentRouter error");
          throw new AgentRouterError(`AgentRouter error: ${msg}`, { status: res.status || 502 });
        }
        if (protocol === "anthropic") {
          rawText = Array.isArray(data?.content)
            ? data.content
                .filter((b: any) => b?.type === "text" || typeof b?.text === "string")
                .map((b: any) => String(b?.text || ""))
                .join("")
            : String(data?.completion || data?.output_text || "");
        } else if (typeof data?.output_text === "string" && data.output_text.trim()) {
          rawText = data.output_text;
        } else if (Array.isArray(data?.output)) {
          rawText = data.output
            .flatMap((item: any) =>
              typeof item?.text === "string"
                ? [item.text]
                : Array.isArray(item?.content)
                  ? item.content.map((c: any) => String(c?.text || c?.output_text || ""))
                  : []
            )
            .join("");
        } else {
          rawText = String(
            data?.choices?.[0]?.message?.content ||
              data?.choices?.[0]?.message?.reasoning_content ||
              data?.choices?.[0]?.text ||
              ""
          );
        }
      } else {
        rawText = extractSseText(rawBody);
        if (!rawText.trim()) {
          const ct = (res.headers.get("content-type") || "").toLowerCase();
          throw new AgentRouterError(
            `AgentRouter returned non-JSON response (${ct || "unknown"}). ${rawBody.slice(0, 120)}`,
            { status: 502, wafBlocked: true }
          );
        }
      }

      if (!rawText.trim()) {
        throw new Error(`AgentRouter model '${upstreamModel}' returned an empty completion.`);
      }

      const cleanText = polishModelReply(rawText);
      if (cacheKey) setCachedResponse(cacheKey, cleanText);

      return {
        text: cleanText,
        rawText,
        modelUsed: upstreamModel,
        protocol,
        latencyMs: Date.now() - startTime,
      };
    } catch (err: any) {
      if (err instanceof AgentRouterError) {
        throw err;
      }
      const isAbort = err?.name === "AbortError";
      lastError = isAbort
        ? new Error(`AgentRouter request timed out after ${timeoutMs}ms`)
        : err instanceof Error
          ? err
          : new Error(String(err || "AgentRouter request failed"));
      if (attempt >= 1 || /API key|quota|WAF|unauthorized_client_error|401|403|402/i.test(lastError.message)) {
        throw lastError;
      }
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  throw lastError || new Error("AgentRouter completion failed.");
}

export async function executeUniversalModelCompletion(params: {
  model: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
  systemPrompt?: string;
}): Promise<string | null> {
  const model = params.model || "gemini-4-hydrogen";
  const resolvedSystem = resolveCustomSystemPromptForModel(model, params.systemPrompt);
  const existingMsgs = Array.isArray(params.messages) ? params.messages : undefined;
  const hasSystemMsg = Boolean(existingMsgs?.some((m) => m.role === "system" && String(m.content || "").trim()));

  // Build effective messages array so system prompt always reaches OpenAI/Anthropic/Venice/Abliteration/AgentRouter lanes
  let effectiveMessages = existingMsgs;
  if (resolvedSystem) {
    if (params.systemPrompt?.trim()) {
      // Explicit override replaces any existing system message
      effectiveMessages = [
        { role: "system", content: resolvedSystem },
        ...(existingMsgs
          ? existingMsgs.filter((m) => m.role !== "system")
          : [{ role: "user", content: params.prompt || "Hello" }]),
      ];
    } else if (!hasSystemMsg) {
      // Apply saved per-model/provider prompt when caller did not already specify a task-specific system message
      effectiveMessages = [
        { role: "system", content: resolvedSystem },
        ...(existingMsgs || [{ role: "user", content: params.prompt || "Hello" }]),
      ];
    }
  }

  const systemInstructionForGemini =
    params.systemPrompt?.trim() ||
    (effectiveMessages?.find((m) => m.role === "system" && String(m.content || "").trim())?.content ?? undefined) ||
    resolvedSystem ||
    undefined;

  const geminiContents: string | GeminiContentTurn[] =
    effectiveMessages && effectiveMessages.some((m) => m.role !== "system")
      ? (() => {
          const turns: GeminiContentTurn[] = [];
          for (const m of effectiveMessages) {
            if (m.role === "system") continue;
            const text = String(m.content || "").trim();
            if (!text) continue;
            const role: "user" | "model" = m.role === "assistant" || m.role === "model" ? "model" : "user";
            const prev = turns[turns.length - 1];
            if (prev && prev.role === role) {
              prev.parts[0].text += `\n\n${text}`;
            } else {
              turns.push({ role, parts: [{ text }] });
            }
          }
          while (turns.length > 0 && turns[0].role !== "user") turns.shift();
          return turns.length > 0 ? turns : params.prompt;
        })()
      : params.prompt;

  const callParams = {
    ...params,
    model,
    messages: effectiveMessages,
  };

  const customMatch = findCustomProviderForModel(model);
  if (customMatch) {
    return executeCustomProviderCompletion({
      provider: customMatch.provider,
      modelName: customMatch.modelName,
      prompt: params.prompt,
      messages: effectiveMessages,
      temperature: params.temperature,
    });
  }
  if (isAgentRouterModel(model)) {
    const res = await executeAgentRouterCompletion(callParams);
    return res.text;
  }
  if (isManusModel(model)) {
    const res = await executeManusCompletion({
      model,
      prompt: params.prompt,
      messages: effectiveMessages,
      systemPrompt: systemInstructionForGemini,
      temperature: params.temperature,
    });
    return res.text;
  }
  if (model.startsWith("abliteration-")) {
    const res = await executeAbliterationCompletion(callParams);
    return res.text;
  }
  if (model.startsWith("venice-")) {
    const res = await executeVeniceCompletion(callParams);
    return res.text;
  }
  if (model.includes("gemini")) {
    return generateGeminiContent(geminiContents, model, 30000, systemInstructionForGemini);
  }
  if (
    model.includes("llama") ||
    model.includes("deepseek") ||
    model.includes("qwen") ||
    model.includes("dolphin") ||
    model.includes("hermes") ||
    model.includes("mistral") ||
    model.includes("uncensored")
  ) {
    const res = await executeVeniceCompletion({
      ...callParams,
      model: model.startsWith("abliteration-") ? model.slice("abliteration-".length) : model,
    });
    return res.text;
  }
  return generateGeminiContent(geminiContents, "gemini-4-hydrogen", 30000, systemInstructionForGemini);
}
