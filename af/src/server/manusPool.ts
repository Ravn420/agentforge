import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const AF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MANUS_POOL_PATH = path.join(AF_ROOT, "data", "manus-pool.json");
const MANUS_API_BASE = "https://api.manus.ai";

export type ManusAccountStatus = "active" | "cooling" | "error";

export interface ManusAccountRecord {
  id: string;
  label: string;
  apiKey: string;
  maskedKey: string;
  enabled: boolean;
  status: ManusAccountStatus;
  cooldownUntil: number | null;
  activeTasks: number;
  completionsCount: number;
  lastUsedAt: string | null;
  lastError: string | null;
  source: "env" | "vault";
  createdAt: string;
}

export interface PublicManusAccount {
  id: string;
  label: string;
  maskedKey: string;
  enabled: boolean;
  status: ManusAccountStatus;
  cooldownUntil: number | null;
  activeTasks: number;
  completionsCount: number;
  lastUsedAt: string | null;
  lastError: string | null;
  source: "env" | "vault";
  createdAt: string;
}

export interface ManusFanOutItem {
  accountId: string;
  label: string;
  maskedKey: string;
  success: boolean;
  latencyMs: number;
  text?: string;
  taskId?: string;
  error?: string;
}

const pool: ManusAccountRecord[] = [];
let roundRobinCursor = 0;
let hydrated = false;

export function maskManusKey(rawKey: string): string {
  const clean = String(rawKey || "").trim();
  if (!clean) return "";
  if (clean.length <= 10) {
    return `${clean.slice(0, 2)}...${clean.slice(-2)}`;
  }
  const prefixMatch = clean.match(/^[a-zA-Z]+[-_]/);
  const prefix = prefixMatch ? prefixMatch[0] : clean.slice(0, 3);
  return `${prefix}...${clean.slice(-4)}`;
}

export function sanitizeManusKeyInput(raw: string): string {
  let k = String(raw || "").trim();
  if (!k) return "";
  k = k
    .replace(/^(?:export\s+)?(?:MANUS_API_KEY|MANUS_KEY|API_KEY|x-manus-api-key)\s*[:=]\s*/i, "")
    .trim();
  if (
    (k.startsWith('"') && k.endsWith('"')) ||
    (k.startsWith("'") && k.endsWith("'")) ||
    (k.startsWith("`") && k.endsWith("`"))
  ) {
    k = k.slice(1, -1).trim();
  }
  k = k.replace(/^bearer\s+/i, "").trim();
  return k.replace(/[\r\n\t\s]+/g, "");
}

export function toPublicManusAccount(acc: ManusAccountRecord): PublicManusAccount {
  return {
    id: acc.id,
    label: acc.label,
    maskedKey: acc.maskedKey || maskManusKey(acc.apiKey),
    enabled: acc.enabled,
    status: acc.status,
    cooldownUntil: acc.cooldownUntil,
    activeTasks: acc.activeTasks,
    completionsCount: acc.completionsCount,
    lastUsedAt: acc.lastUsedAt,
    lastError: acc.lastError,
    source: acc.source,
    createdAt: acc.createdAt,
  };
}

function savePoolToDisk() {
  try {
    const dir = path.dirname(MANUS_POOL_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const vaultItems = pool
      .filter((a) => a.source === "vault" && a.apiKey)
      .map((a) => ({
        id: a.id,
        label: a.label,
        apiKey: a.apiKey,
        enabled: a.enabled,
        completionsCount: a.completionsCount,
        lastUsedAt: a.lastUsedAt,
        createdAt: a.createdAt,
      }));
    fs.writeFileSync(MANUS_POOL_PATH, JSON.stringify(vaultItems, null, 2), { encoding: "utf8", mode: 0o600 });
  } catch {
    // Ignore persistence failures on read-only filesystems
  }
}

function ensureHydrated() {
  if (hydrated) return;
  hydrated = true;

  // 1. Load persisted vault accounts
  try {
    if (fs.existsSync(MANUS_POOL_PATH)) {
      const raw = JSON.parse(fs.readFileSync(MANUS_POOL_PATH, "utf8"));
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const cleanKey = sanitizeManusKeyInput(item?.apiKey || "");
          if (!cleanKey) continue;
          if (pool.some((p) => p.apiKey === cleanKey)) continue;
          pool.push({
            id: String(item.id || `manus_${Date.now().toString(36)}_${pool.length + 1}`),
            label: String(item.label || `Manus Account #${String(pool.length + 1).padStart(2, "0")}`).trim().slice(0, 64),
            apiKey: cleanKey,
            maskedKey: maskManusKey(cleanKey),
            enabled: typeof item.enabled === "boolean" ? item.enabled : true,
            status: "active",
            cooldownUntil: null,
            activeTasks: 0,
            completionsCount: Number(item.completionsCount || 0),
            lastUsedAt: item.lastUsedAt ? String(item.lastUsedAt) : null,
            lastError: null,
            source: "vault",
            createdAt: String(item.createdAt || new Date().toISOString()),
          });
        }
      }
    }
  } catch {
    // Ignore malformed file
  }

  // 2. Seed from environment variables (single or comma/newline separated MANUS_API_KEYS)
  const envRaw = [
    process.env.MANUS_API_KEY || "",
    process.env.MANUS_KEY || "",
    process.env.MANUS_API_KEYS || "",
  ]
    .filter(Boolean)
    .join("\n");

  const envKeys = envRaw
    .split(/[\r\n,]+/)
    .map((s) => sanitizeManusKeyInput(s))
    .filter(Boolean);

  envKeys.forEach((envKey, idx) => {
    if (pool.some((p) => p.apiKey === envKey)) return;
    pool.push({
      id: `manus_env_${String(idx + 1).padStart(2, "0")}`,
      label: envKeys.length === 1 ? "Manus Primary (Env)" : `Manus Env #${String(idx + 1).padStart(2, "0")}`,
      apiKey: envKey,
      maskedKey: maskManusKey(envKey),
      enabled: true,
      status: "active",
      cooldownUntil: null,
      activeTasks: 0,
      completionsCount: 0,
      lastUsedAt: null,
      lastError: null,
      source: "env",
      createdAt: new Date().toISOString(),
    });
  });
}

function expireCooldowns() {
  ensureHydrated();
  const now = Date.now();
  for (const acc of pool) {
    if (acc.status === "cooling" && acc.cooldownUntil && acc.cooldownUntil <= now) {
      acc.status = "active";
      acc.cooldownUntil = null;
      acc.lastError = null;
    }
  }
}

export function isManusModel(model?: string): boolean {
  const m = String(model || "").trim().toLowerCase();
  return m === "manus" || m.startsWith("manus-") || m.startsWith("manus:");
}

export async function verifyManusApiKey(apiKey: string): Promise<{
  ok: boolean;
  statusCode?: number;
  message: string;
  reachable: boolean;
}> {
  const cleanKey = sanitizeManusKeyInput(apiKey);
  if (!cleanKey || cleanKey.length < 8) {
    return { ok: false, statusCode: 400, message: "Invalid Manus API key format.", reachable: true };
  }

  const probes: Array<{ url: string; headers: Record<string, string> }> = [
    {
      url: `${MANUS_API_BASE}/v2/task.list?limit=1`,
      headers: { "x-manus-api-key": cleanKey, Accept: "application/json" },
    },
    {
      url: `${MANUS_API_BASE}/v1/tasks?limit=1`,
      headers: { API_KEY: cleanKey, Accept: "application/json" },
    },
  ];

  let lastStatus = 0;
  let authStatus = 0;
  let authMessage = "";
  let lastMessage = "";
  let anyReachable = false;

  for (const probe of probes) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(probe.url, { method: "GET", headers: probe.headers, signal: controller.signal });
      clearTimeout(timer);
      anyReachable = true;
      lastStatus = res.status;
      if (res.ok) {
        return { ok: true, statusCode: res.status, message: "Manus API key verified.", reachable: true };
      }
      const txt = await res.text().catch(() => "");
      if (res.status === 401 || res.status === 403) {
        authStatus = res.status;
        authMessage = `Manus API rejected key (HTTP ${res.status})${txt ? `: ${txt.slice(0, 100)}` : ""}`;
        lastMessage = authMessage;
        continue;
      }
      if (res.status === 404 || res.status === 405) {
        continue;
      }
      lastMessage = `Manus API returned HTTP ${res.status}${txt ? `: ${txt.slice(0, 100)}` : ""}`;
    } catch (err: any) {
      clearTimeout(timer);
      lastMessage = err?.name === "AbortError" ? "Manus verification timed out" : (err?.message || "Network error");
    }
  }

  return {
    ok: false,
    statusCode: authStatus || lastStatus || 503,
    message: authMessage || lastMessage || "Could not verify Manus API key.",
    reachable: anyReachable,
  };
}

export function getManusPoolStatus() {
  expireCooldowns();
  const active = pool.filter((a) => a.enabled && a.status === "active");
  const cooling = pool.filter((a) => a.enabled && a.status === "cooling");
  const inFlightTotal = pool.reduce((sum, a) => sum + a.activeTasks, 0);
  const totalCompletions = pool.reduce((sum, a) => sum + a.completionsCount, 0);
  const cursorAcc =
    active.length > 0 ? active[roundRobinCursor % active.length] : pool[0] || null;

  return {
    success: true,
    pool: pool.map(toPublicManusAccount),
    activeAccount: cursorAcc ? toPublicManusAccount(cursorAcc) : null,
    totalAccounts: pool.length,
    enabledCount: pool.filter((a) => a.enabled).length,
    activeCount: active.length,
    coolingCount: cooling.length,
    inFlightTotal,
    totalCompletions,
  };
}

export function hasActiveManusAccount(): boolean {
  expireCooldowns();
  return pool.some((a) => a.enabled && a.status !== "error");
}

export function getAnyManusApiKey(preferredId?: string): { account: ManusAccountRecord; key: string } | null {
  expireCooldowns();
  if (preferredId) {
    const exact = pool.find((a) => a.id === preferredId && a.enabled && a.apiKey);
    if (exact) return { account: exact, key: exact.apiKey };
  }
  const eligible = pool.filter((a) => a.enabled && a.status === "active" && a.apiKey);
  const candidatePool = eligible.length > 0 ? eligible : pool.filter((a) => a.enabled && a.apiKey);
  if (candidatePool.length === 0) return null;
  const sorted = [...candidatePool].sort((a, b) => a.activeTasks - b.activeTasks);
  const minTasks = sorted[0].activeTasks;
  const tied = sorted.filter((a) => a.activeTasks === minTasks);
  const picked = tied[roundRobinCursor % tied.length];
  roundRobinCursor = (roundRobinCursor + 1) % Math.max(1, pool.length);
  return { account: picked, key: picked.apiKey };
}

export interface AddManusKeyInput {
  label?: string;
  apiKey: string;
}

/**
 * Parses either structured entries or bulk multiline / comma-separated API keys
 * (supports "Label: sk-..." or "Label | sk-..." or plain keys).
 */
export function parseBulkManusKeyEntries(rawInput: string, defaultLabelPrefix = "Manus Account"): AddManusKeyInput[] {
  const lines = String(rawInput || "")
    .split(/[\r\n,;]+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const results: AddManusKeyInput[] = [];
  const seenKeys = new Set<string>();
  lines.forEach((line, idx) => {
    let label = "";
    let rawKey = line;

    const pipeSplit = line.match(/^([^|:]{1,48})\s*[|:]\s*(.+)$/);
    if (pipeSplit && !/^(?:manus_api_key|manus_key|api_key|x-manus-api-key|https?)$/i.test(pipeSplit[1].trim())) {
      label = pipeSplit[1].trim();
      rawKey = pipeSplit[2].trim();
    }

    const cleanKey = sanitizeManusKeyInput(rawKey);
    if (!cleanKey || seenKeys.has(cleanKey)) return;
    seenKeys.add(cleanKey);

    results.push({
      label: label || `${defaultLabelPrefix} #${String(idx + 1).padStart(2, "0")}`,
      apiKey: cleanKey,
    });
  });

  return results;
}

export async function addManusAccounts(
  entries: AddManusKeyInput[],
  options?: { verify?: boolean; skipVerifyOnUnreachable?: boolean }
): Promise<{
  added: PublicManusAccount[];
  updated: PublicManusAccount[];
  rejected: Array<{ label: string; maskedKey: string; reason: string }>;
  poolStatus: ReturnType<typeof getManusPoolStatus>;
}> {
  ensureHydrated();
  const shouldVerify = options?.verify !== false;
  const allowOfflineSave = options?.skipVerifyOnUnreachable !== false;

  const added: PublicManusAccount[] = [];
  const updated: PublicManusAccount[] = [];
  const rejected: Array<{ label: string; maskedKey: string; reason: string }> = [];

  for (const entry of entries) {
    const cleanKey = sanitizeManusKeyInput(entry.apiKey);
    const label = String(entry.label || "").trim().slice(0, 64) || `Manus Account #${String(pool.length + 1).padStart(2, "0")}`;
    if (!cleanKey || cleanKey.length < 8) {
      rejected.push({ label, maskedKey: maskManusKey(cleanKey), reason: "API key is too short or empty." });
      continue;
    }

    if (shouldVerify) {
      const check = await verifyManusApiKey(cleanKey);
      if (!check.ok) {
        if (check.statusCode === 401 || check.statusCode === 403 || !allowOfflineSave || check.reachable) {
          // Reject explicit auth failures; if Manus returned non-401 reachable response, also surface unless offline
          if (check.statusCode === 401 || check.statusCode === 403) {
            rejected.push({ label, maskedKey: maskManusKey(cleanKey), reason: check.message });
            continue;
          }
          if (check.reachable) {
            rejected.push({ label, maskedKey: maskManusKey(cleanKey), reason: check.message });
            continue;
          }
        }
      }
    }

    const existing = pool.find((a) => a.apiKey === cleanKey);
    if (existing) {
      existing.label = label || existing.label;
      existing.enabled = true;
      existing.status = "active";
      existing.cooldownUntil = null;
      existing.lastError = null;
      updated.push(toPublicManusAccount(existing));
      continue;
    }

    const record: ManusAccountRecord = {
      id: `manus_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      apiKey: cleanKey,
      maskedKey: maskManusKey(cleanKey),
      enabled: true,
      status: "active",
      cooldownUntil: null,
      activeTasks: 0,
      completionsCount: 0,
      lastUsedAt: null,
      lastError: null,
      source: "vault",
      createdAt: new Date().toISOString(),
    };
    pool.push(record);
    added.push(toPublicManusAccount(record));
  }

  if (added.length > 0 || updated.length > 0) {
    savePoolToDisk();
  }

  return {
    added,
    updated,
    rejected,
    poolStatus: getManusPoolStatus(),
  };
}

export function updateManusAccount(
  id: string,
  updates: { enabled?: boolean; label?: string; resetStatus?: boolean }
): PublicManusAccount | null {
  ensureHydrated();
  const target = pool.find((a) => a.id === id);
  if (!target) return null;
  if (typeof updates.enabled === "boolean") {
    target.enabled = updates.enabled;
  }
  if (typeof updates.label === "string" && updates.label.trim()) {
    target.label = updates.label.trim().slice(0, 64);
  }
  if (updates.resetStatus) {
    target.status = "active";
    target.cooldownUntil = null;
    target.lastError = null;
  }
  savePoolToDisk();
  return toPublicManusAccount(target);
}

export function removeManusAccount(id: string): boolean {
  ensureHydrated();
  const idx = pool.findIndex((a) => a.id === id);
  if (idx === -1) return false;
  pool.splice(idx, 1);
  savePoolToDisk();
  return true;
}

export function rotateManusAccountCursor(): PublicManusAccount | null {
  expireCooldowns();
  const active = pool.filter((a) => a.enabled && a.status === "active");
  if (active.length === 0) return null;
  roundRobinCursor = (roundRobinCursor + 1) % active.length;
  return toPublicManusAccount(active[roundRobinCursor]);
}

export function clearAllManusCooldowns(): number {
  ensureHydrated();
  let cleared = 0;
  for (const acc of pool) {
    if (acc.status !== "active" || acc.cooldownUntil !== null || acc.lastError) {
      acc.status = "active";
      acc.cooldownUntil = null;
      acc.lastError = null;
      cleared++;
    }
  }
  return cleared;
}

function acquireManusLease(preferredId?: string, excludeIds?: Set<string>): {
  account: ManusAccountRecord;
  finish: (outcome: { ok: boolean; statusCode?: number; error?: string }) => void;
} | null {
  expireCooldowns();
  let candidates = pool.filter((a) => a.enabled && a.status === "active" && (!excludeIds || !excludeIds.has(a.id)));
  if (preferredId) {
    const exact = candidates.find((a) => a.id === preferredId);
    candidates = exact ? [exact] : [];
  }
  if (candidates.length === 0) return null;

  // Least-loaded concurrency + round-robin spread so concurrent calls hit different accounts at once
  candidates.sort((a, b) => a.activeTasks - b.activeTasks);
  const minActive = candidates[0].activeTasks;
  const tied = candidates.filter((a) => a.activeTasks === minActive);
  const picked = tied[roundRobinCursor % tied.length];
  roundRobinCursor = (roundRobinCursor + 1) % Math.max(1, pool.length);

  picked.activeTasks += 1;
  picked.lastUsedAt = new Date().toISOString();

  let finished = false;
  return {
    account: picked,
    finish: ({ ok, statusCode, error }) => {
      if (finished) return;
      finished = true;
      picked.activeTasks = Math.max(0, picked.activeTasks - 1);
      if (ok) {
        picked.completionsCount += 1;
        picked.status = "active";
        picked.cooldownUntil = null;
        picked.lastError = null;
        savePoolToDisk();
        return;
      }
      picked.lastError = error || `HTTP ${statusCode || 500}`;
      if (statusCode === 401 || statusCode === 403) {
        picked.status = "error";
        picked.cooldownUntil = null;
      } else if (statusCode === 429 || statusCode === 402 || (statusCode && statusCode >= 500)) {
        picked.status = "cooling";
        picked.cooldownUntil = Date.now() + 60_000;
      }
    },
  };
}

function mapManusProfile(model?: string): string {
  const m = String(model || "").trim().toLowerCase();
  if (m.includes("lite")) return "manus-1.6-lite";
  if (m.includes("max")) return "manus-1.6-max";
  return "manus-1.6";
}

function buildManusPrompt(params: {
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  systemPrompt?: string;
}): string {
  const parts: string[] = [];
  if (params.systemPrompt && params.systemPrompt.trim()) {
    parts.push(`System Instructions:\n${params.systemPrompt.trim()}`);
  }
  const msgs = Array.isArray(params.messages) ? params.messages : [];
  const nonSystem = msgs.filter((m) => m.role !== "system" && String(m.content || "").trim());
  if (nonSystem.length > 0) {
    if (nonSystem.length === 1 && nonSystem[0].role === "user" && !parts.length) {
      return String(nonSystem[0].content).trim();
    }
    const transcript = nonSystem
      .map((m) => `${m.role === "assistant" || m.role === "model" ? "Assistant" : "User"}: ${String(m.content).trim()}`)
      .join("\n\n");
    parts.push(transcript);
  } else if (params.prompt.trim()) {
    parts.push(params.prompt.trim());
  }
  return parts.join("\n\n") || "Hello";
}

async function runSingleManusKeyTask(params: {
  apiKey: string;
  model: string;
  fullPrompt: string;
  timeoutMs: number;
}): Promise<{ text: string; taskId: string; statusCode?: number }> {
  const agentProfile = mapManusProfile(params.model);
  const controller = new AbortController();
  const overallTimer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    // 1. Try Manus API v2 (/v2/task.create) first
    const v2Res = await fetch(`${MANUS_API_BASE}/v2/task.create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-manus-api-key": params.apiKey,
      },
      body: JSON.stringify({
        message: {
          content: [{ type: "text", text: params.fullPrompt, visibility: "visible" }],
        },
        agent_profile: agentProfile,
      }),
      signal: controller.signal,
    });

    if (v2Res.ok) {
      const created: any = await v2Res.json().catch(() => ({}));
      const taskId = String(created?.task_id || created?.id || "");
      if (!taskId) {
        throw Object.assign(new Error("Manus v2 did not return a task_id."), { statusCode: 502 });
      }
      const text = await pollManusV2Messages(taskId, params.apiKey, controller.signal);
      return { text, taskId };
    }

    // If v2 returns 404/405/400 unsupported, try Manus v1 (/v1/tasks)
    if (v2Res.status !== 404 && v2Res.status !== 405 && v2Res.status !== 400) {
      const errTxt = await v2Res.text().catch(() => "");
      throw Object.assign(
        new Error(`Manus API HTTP ${v2Res.status}${errTxt ? `: ${errTxt.slice(0, 140)}` : ""}`),
        { statusCode: v2Res.status }
      );
    }

    const v1Res = await fetch(`${MANUS_API_BASE}/v1/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        API_KEY: params.apiKey,
      },
      body: JSON.stringify({
        prompt: params.fullPrompt,
        agentProfile,
      }),
      signal: controller.signal,
    });

    if (!v1Res.ok) {
      const errTxt = await v1Res.text().catch(() => "");
      throw Object.assign(
        new Error(`Manus v1 API HTTP ${v1Res.status}${errTxt ? `: ${errTxt.slice(0, 140)}` : ""}`),
        { statusCode: v1Res.status }
      );
    }

    const v1Data: any = await v1Res.json().catch(() => ({}));
    const v1TaskId = String(v1Data?.task_id || v1Data?.id || "");
    if (!v1TaskId) {
      throw Object.assign(new Error("Manus v1 did not return a task_id."), { statusCode: 502 });
    }
    const text = await pollManusV1Task(v1TaskId, params.apiKey, controller.signal, v1Data?.task_url);
    return { text, taskId: v1TaskId };
  } finally {
    clearTimeout(overallTimer);
  }
}

async function pollManusV2Messages(taskId: string, apiKey: string, signal: AbortSignal): Promise<string> {
  while (!signal.aborted) {
    const res = await fetch(`${MANUS_API_BASE}/v2/task.listMessages?task_id=${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { Accept: "application/json", "x-manus-api-key": apiKey },
      signal,
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw Object.assign(
        new Error(`Manus v2 poll HTTP ${res.status}${errTxt ? `: ${errTxt.slice(0, 120)}` : ""}`),
        { statusCode: res.status }
      );
    }
    const data: any = await res.json().catch(() => ({}));
    const rawMessages = Array.isArray(data?.messages) ? data.messages : [];
    const agentMsgs = rawMessages.filter((m: any) => m?.role !== "user");
    const lastAgentText = agentMsgs
      .map((m: any) => {
        if (Array.isArray(m?.content)) {
          return m.content.map((c: any) => String(c?.text || c?.content || "")).filter(Boolean).join("\n");
        }
        return String(m?.text || m?.content || "");
      })
      .filter(Boolean)
      .pop();

    const stopReason = String(data?.stop_reason || data?.status || "").toLowerCase();
    if (stopReason.includes("fail") || stopReason.includes("error")) {
      throw Object.assign(new Error(lastAgentText || `Manus task ${taskId} failed.`), { statusCode: 502 });
    }
    if (stopReason.includes("finish") || stopReason.includes("completed") || stopReason.includes("ask")) {
      if (lastAgentText) return lastAgentText;
      const artText = Array.isArray(data?.artifacts)
        ? data.artifacts.map((a: any) => a?.content || a?.url || a?.name).filter(Boolean).join("\n")
        : "";
      return artText || `Manus task ${taskId} completed.`;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return `Manus task ${taskId} is still executing asynchronously. Check External Agents (Task ID: ${taskId}).`;
}

async function pollManusV1Task(
  taskId: string,
  apiKey: string,
  signal: AbortSignal,
  taskUrl?: string
): Promise<string> {
  while (!signal.aborted) {
    const res = await fetch(`${MANUS_API_BASE}/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { Accept: "application/json", API_KEY: apiKey },
      signal,
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw Object.assign(
        new Error(`Manus v1 poll HTTP ${res.status}${errTxt ? `: ${errTxt.slice(0, 120)}` : ""}`),
        { statusCode: res.status }
      );
    }
    const data: any = await res.json().catch(() => ({}));
    const status = String(data?.status || "").toLowerCase();
    const output = Array.isArray(data?.output) ? data.output : [];
    const lastText = output
      .filter((m: any) => m?.role !== "user")
      .flatMap((m: any) =>
        Array.isArray(m?.content)
          ? m.content.map((c: any) => String(c?.text || ""))
          : [String(m?.text || m?.content || "")]
      )
      .filter(Boolean)
      .pop();

    if (status === "failed" || status === "error") {
      throw Object.assign(new Error(data?.error || lastText || `Manus task ${taskId} failed.`), { statusCode: 502 });
    }
    if (status === "completed" || status === "finished" || status === "ask") {
      return lastText || `Manus task ${taskId} completed${taskUrl ? ` (${taskUrl})` : ""}.`;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return `Manus task ${taskId} is executing${taskUrl ? ` at ${taskUrl}` : ""}.`;
}

export async function executeManusCompletion(params: {
  model: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  systemPrompt?: string;
  temperature?: number;
  accountId?: string;
  timeoutMs?: number;
}): Promise<{
  text: string;
  taskId: string;
  accountUsed: PublicManusAccount;
  swapped: boolean;
  latencyMs: number;
}> {
  ensureHydrated();
  if (pool.length === 0) {
    throw new Error("No Manus API keys configured. Add one or more Manus keys in LLM Vault.");
  }

  const fullPrompt = buildManusPrompt(params);
  const timeoutMs = params.timeoutMs ?? 55_000;
  const startedAt = Date.now();
  const triedIds = new Set<string>();
  const maxAttempts = params.accountId ? 1 : Math.min(pool.filter((a) => a.enabled).length || 1, 6);
  let lastError = "No active Manus accounts available.";

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const lease = acquireManusLease(attempt === 0 ? params.accountId : undefined, triedIds);
    if (!lease) break;
    triedIds.add(lease.account.id);

    try {
      const result = await runSingleManusKeyTask({
        apiKey: lease.account.apiKey,
        model: params.model,
        fullPrompt,
        timeoutMs,
      });
      lease.finish({ ok: true });
      return {
        text: result.text,
        taskId: result.taskId,
        accountUsed: toPublicManusAccount(lease.account),
        swapped: attempt > 0,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err: any) {
      const statusCode = Number(err?.statusCode || 502);
      const msg = String(err?.message || "Manus request failed");
      lastError = msg;
      lease.finish({ ok: false, statusCode, error: msg });
      if (params.accountId) {
        throw new Error(msg);
      }
    }
  }

  throw new Error(lastError);
}

export async function executeManusCompletionAllAccounts(params: {
  model: string;
  prompt: string;
  messages?: Array<{ role: string; content: string }>;
  systemPrompt?: string;
  timeoutMs?: number;
}): Promise<{
  results: ManusFanOutItem[];
  totalAccountsRun: number;
  successCount: number;
  latencyMs: number;
}> {
  expireCooldowns();
  const eligible = pool.filter((a) => a.enabled && a.status === "active");
  if (eligible.length === 0) {
    throw new Error("No active Manus accounts available to run.");
  }

  const fullPrompt = buildManusPrompt(params);
  const timeoutMs = params.timeoutMs ?? 55_000;
  const startedAt = Date.now();

  const settled = await Promise.all(
    eligible.map(async (acc): Promise<ManusFanOutItem> => {
      const itemStart = Date.now();
      acc.activeTasks += 1;
      acc.lastUsedAt = new Date().toISOString();
      try {
        const res = await runSingleManusKeyTask({
          apiKey: acc.apiKey,
          model: params.model,
          fullPrompt,
          timeoutMs,
        });
        acc.activeTasks = Math.max(0, acc.activeTasks - 1);
        acc.completionsCount += 1;
        acc.status = "active";
        acc.cooldownUntil = null;
        acc.lastError = null;
        return {
          accountId: acc.id,
          label: acc.label,
          maskedKey: acc.maskedKey,
          success: true,
          latencyMs: Date.now() - itemStart,
          text: res.text,
          taskId: res.taskId,
        };
      } catch (err: any) {
        const statusCode = Number(err?.statusCode || 502);
        const msg = String(err?.message || "Manus task failed");
        acc.activeTasks = Math.max(0, acc.activeTasks - 1);
        acc.lastError = msg;
        if (statusCode === 401 || statusCode === 403) {
          acc.status = "error";
        } else if (statusCode === 429 || statusCode === 402 || statusCode >= 500) {
          acc.status = "cooling";
          acc.cooldownUntil = Date.now() + 60_000;
        }
        return {
          accountId: acc.id,
          label: acc.label,
          maskedKey: acc.maskedKey,
          success: false,
          latencyMs: Date.now() - itemStart,
          error: msg,
        };
      }
    })
  );

  savePoolToDisk();
  return {
    results: settled,
    totalAccountsRun: settled.length,
    successCount: settled.filter((r) => r.success).length,
    latencyMs: Date.now() - startedAt,
  };
}
