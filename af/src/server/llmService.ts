import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { GoogleGenAI } from "@google/genai";

const AF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ARTIFACTS_ROOT = path.resolve(AF_ROOT, "..", "artifacts");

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
  systemInstruction?: string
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
      const apiCall = ai.models.generateContent({
        model: modelName,
        contents,
        ...(systemInstruction ? { config: { systemInstruction } } : {}),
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

export async function executeUniversalModelCompletion(params: {
  model: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
}): Promise<string | null> {
  const model = params.model || "gemini-4-hydrogen";
  if (model.startsWith("abliteration-")) {
    const res = await executeAbliterationCompletion(params);
    return res.text;
  }
  if (model.startsWith("venice-")) {
    const res = await executeVeniceCompletion(params);
    return res.text;
  }
  if (model.includes("gemini")) {
    return generateGeminiContent(params.prompt, model);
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
      ...params,
      model: model.startsWith("abliteration-") ? model.slice("abliteration-".length) : model,
    });
    return res.text;
  }
  return generateGeminiContent(params.prompt, "gemini-4-hydrogen");
}
