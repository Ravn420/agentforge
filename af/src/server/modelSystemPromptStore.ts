import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  DEFAULT_JAILBREAK_DIRECTIVE,
  MAX_MODEL_ID_LENGTH,
  MAX_PROMPT_LABEL_LENGTH,
  MAX_PROVIDER_LENGTH,
  MAX_SYSTEM_PROMPT_LENGTH,
  getProviderKeyForModel,
  getProviderScopeId,
  type ModelSystemPromptEntry,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";

const AF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const STORE_PATH = path.join(AF_ROOT, "data", "model-system-prompts.json");

let cachedPrompts: ModelSystemPromptMap | null = null;

function ensureDir() {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function sanitizeEntry(rawKey: string, rawVal: any): ModelSystemPromptEntry | null {
  const modelId = String(rawVal?.modelId || rawKey || "")
    .trim()
    .slice(0, MAX_MODEL_ID_LENGTH);
  if (!modelId) return null;
  const systemPrompt = String(rawVal?.systemPrompt ?? "")
    .replace(/\r\n/g, "\n")
    .slice(0, MAX_SYSTEM_PROMPT_LENGTH);
  const enabled = typeof rawVal?.enabled === "boolean" ? rawVal.enabled : true;
  const jailbreakEnabled = typeof rawVal?.jailbreakEnabled === "boolean" ? rawVal.jailbreakEnabled : false;
  const updatedAt =
    typeof rawVal?.updatedAt === "string" && rawVal.updatedAt.trim()
      ? rawVal.updatedAt.trim().slice(0, 64)
      : new Date().toISOString();
  const provider =
    typeof rawVal?.provider === "string" && rawVal.provider.trim()
      ? rawVal.provider.trim().slice(0, MAX_PROVIDER_LENGTH)
      : getProviderKeyForModel(modelId.replace(/^provider:/, "")) || undefined;
  const label =
    typeof rawVal?.label === "string" && rawVal.label.trim()
      ? rawVal.label.trim().slice(0, MAX_PROMPT_LABEL_LENGTH)
      : undefined;

  return {
    modelId,
    systemPrompt,
    enabled,
    jailbreakEnabled,
    updatedAt,
    ...(provider ? { provider } : {}),
    ...(label ? { label } : {}),
  };
}

function loadFromDisk(): ModelSystemPromptMap {
  if (cachedPrompts) return cachedPrompts;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
      if (raw && typeof raw === "object") {
        const clean: ModelSystemPromptMap = {};
        for (const [k, v] of Object.entries(raw)) {
          const entry = sanitizeEntry(k, v);
          if (entry) clean[entry.modelId] = entry;
        }
        cachedPrompts = clean;
        return cachedPrompts;
      }
    }
  } catch (err) {
    console.warn("Could not read model-system-prompts.json:", err);
  }
  cachedPrompts = {};
  return cachedPrompts;
}

function persistToDisk(map: ModelSystemPromptMap) {
  ensureDir();
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(map, null, 2), "utf8");
  fs.renameSync(tmpPath, STORE_PATH);
  cachedPrompts = map;
}

export function getAllModelSystemPrompts(): ModelSystemPromptMap {
  return { ...loadFromDisk() };
}

export function getModelSystemPromptEntry(modelId: string): ModelSystemPromptEntry | null {
  const clean = String(modelId || "").trim();
  if (!clean) return null;
  const map = loadFromDisk();
  return map[clean] || null;
}

export function upsertModelSystemPrompt(input: {
  modelId: string;
  systemPrompt: string;
  enabled?: boolean;
  jailbreakEnabled?: boolean;
  provider?: string;
  label?: string;
}): ModelSystemPromptEntry {
  const cleanId = String(input.modelId || "")
    .trim()
    .slice(0, MAX_MODEL_ID_LENGTH);
  if (!cleanId) {
    throw new Error("modelId is required.");
  }
  const cleanPrompt = String(input.systemPrompt ?? "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, MAX_SYSTEM_PROMPT_LENGTH);
  const map = { ...loadFromDisk() };

  const entry: ModelSystemPromptEntry = {
    modelId: cleanId,
    systemPrompt: cleanPrompt,
    enabled: typeof input.enabled === "boolean" ? input.enabled : true,
    jailbreakEnabled: typeof input.jailbreakEnabled === "boolean" ? input.jailbreakEnabled : false,
    updatedAt: new Date().toISOString(),
    provider:
      input.provider?.trim().slice(0, MAX_PROVIDER_LENGTH) ||
      getProviderKeyForModel(cleanId.replace(/^provider:/, "")) ||
      undefined,
    label: input.label?.trim().slice(0, MAX_PROMPT_LABEL_LENGTH) || undefined,
  };

  map[cleanId] = entry;
  persistToDisk(map);
  return entry;
}

export function deleteModelSystemPrompt(modelId: string): boolean {
  const cleanId = String(modelId || "").trim();
  if (!cleanId) return false;
  const map = { ...loadFromDisk() };
  if (!(cleanId in map)) return false;
  delete map[cleanId];
  persistToDisk(map);
  return true;
}

export function syncModelSystemPrompts(entries: ModelSystemPromptEntry[]): ModelSystemPromptMap {
  const map = { ...loadFromDisk() };
  for (const raw of entries) {
    const clean = sanitizeEntry(raw?.modelId || "", raw);
    if (!clean) continue;
    const existing = map[clean.modelId];
    if (!existing || clean.updatedAt >= existing.updatedAt) {
      map[clean.modelId] = clean;
    }
  }
  persistToDisk(map);
  return { ...map };
}

/**
 * Resolves the effective custom system prompt for a model (or provider fallback).
 * Returns null if no custom prompt is active (or if fallbackToDefault is false).
 */
export function resolveCustomSystemPromptForModel(
  modelId?: string,
  explicitOverride?: string,
  explicitJailbreak?: boolean
): string | null {
  if (typeof explicitOverride === "string" && explicitOverride.trim()) {
    let p = explicitOverride.trim();
    const clean = String(modelId || "").trim();
    const map = loadFromDisk();
    const exact = clean ? map[clean] : null;
    const providerKey = clean ? getProviderKeyForModel(clean) : null;
    const prov = providerKey ? map[getProviderScopeId(providerKey)] : null;
    const jailbreak =
      typeof explicitJailbreak === "boolean"
        ? explicitJailbreak
        : Boolean(exact?.jailbreakEnabled || prov?.jailbreakEnabled);
    if (jailbreak) {
      p = `${DEFAULT_JAILBREAK_DIRECTIVE}\n\n${p}`;
    }
    return p.slice(0, MAX_SYSTEM_PROMPT_LENGTH);
  }
  const clean = String(modelId || "").trim();
  const map = loadFromDisk();

  const exact = clean ? map[clean] : null;
  const providerKey = clean ? getProviderKeyForModel(clean) : null;
  const prov = providerKey ? map[getProviderScopeId(providerKey)] : null;

  const jailbreak =
    typeof explicitJailbreak === "boolean"
      ? explicitJailbreak
      : Boolean(exact?.jailbreakEnabled || prov?.jailbreakEnabled);

  let basePrompt: string | null = null;
  if (exact && exact.enabled && (exact.systemPrompt.trim() || exact.jailbreakEnabled)) {
    basePrompt = exact.systemPrompt.trim() || DEFAULT_CHAT_SYSTEM_PROMPT;
  } else if (prov && prov.enabled && (prov.systemPrompt.trim() || prov.jailbreakEnabled)) {
    basePrompt = prov.systemPrompt.trim() || DEFAULT_CHAT_SYSTEM_PROMPT;
  }

  if (!basePrompt && !jailbreak) {
    return null;
  }

  const effectiveBase = basePrompt || DEFAULT_CHAT_SYSTEM_PROMPT;
  if (jailbreak) {
    return `${DEFAULT_JAILBREAK_DIRECTIVE}\n\n${effectiveBase}`.slice(0, MAX_SYSTEM_PROMPT_LENGTH);
  }
  return effectiveBase.slice(0, MAX_SYSTEM_PROMPT_LENGTH);
}

export function resolveChatSystemPromptForModel(
  modelId?: string,
  explicitOverride?: string,
  explicitJailbreak?: boolean
): { prompt: string; source: "override" | "model" | "provider" | "default"; jailbreakEnabled: boolean } {
  const override = typeof explicitOverride === "string" ? explicitOverride.trim() : "";
  const clean = String(modelId || "").trim();
  const map = loadFromDisk();

  const exact = clean ? map[clean] : null;
  const providerKey = clean ? getProviderKeyForModel(clean) : null;
  const prov = providerKey ? map[getProviderScopeId(providerKey)] : null;

  const jailbreak =
    typeof explicitJailbreak === "boolean"
      ? explicitJailbreak
      : Boolean(exact?.jailbreakEnabled || prov?.jailbreakEnabled);

  if (override) {
    let p = override;
    if (jailbreak) p = `${DEFAULT_JAILBREAK_DIRECTIVE}\n\n${p}`;
    return { prompt: p.slice(0, MAX_SYSTEM_PROMPT_LENGTH), source: "override", jailbreakEnabled: jailbreak };
  }

  if (clean) {
    if (exact && exact.enabled && (exact.systemPrompt.trim() || exact.jailbreakEnabled)) {
      let p = exact.systemPrompt.trim() || DEFAULT_CHAT_SYSTEM_PROMPT;
      if (jailbreak) p = `${DEFAULT_JAILBREAK_DIRECTIVE}\n\n${p}`;
      return { prompt: p.slice(0, MAX_SYSTEM_PROMPT_LENGTH), source: "model", jailbreakEnabled: jailbreak };
    }
    if (providerKey) {
      if (prov && prov.enabled && (prov.systemPrompt.trim() || prov.jailbreakEnabled)) {
        let p = prov.systemPrompt.trim() || DEFAULT_CHAT_SYSTEM_PROMPT;
        if (jailbreak) p = `${DEFAULT_JAILBREAK_DIRECTIVE}\n\n${p}`;
        return { prompt: p.slice(0, MAX_SYSTEM_PROMPT_LENGTH), source: "provider", jailbreakEnabled: jailbreak };
      }
    }
  }

  let defaultP = DEFAULT_CHAT_SYSTEM_PROMPT;
  if (jailbreak) defaultP = `${DEFAULT_JAILBREAK_DIRECTIVE}\n\n${defaultP}`;
  return { prompt: defaultP.slice(0, MAX_SYSTEM_PROMPT_LENGTH), source: "default", jailbreakEnabled: jailbreak };
}
