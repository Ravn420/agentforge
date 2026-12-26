import crypto from "crypto";
import type {
  FinchConnectionStatus,
  FinchMarketItem,
  FinchMarketKind,
  FinchMcpTool,
  FinchTaskItem,
} from "../shared/finchTypes";
import { fetchWithTimeout } from "./llmService";
import { carnivalTasks } from "./carnivalTasks";
import { loadBotsStore, makeBotId, mutateBotsStore, sanitizeIdentifier } from "./bots/botStore";
import { runManagerDelegation } from "./bots/botEngine";
import { broadcastOfficeRefresh, emitOfficeEvent } from "./bots/officeEvents";
import { saveSkillManifest } from "./bots/skillLoader";

export const FINCH_ORIGIN = "https://www.finchtech.ai";
export const FINCH_MCP_URL = `${FINCH_ORIGIN}/mcp`;
const FINCH_OAUTH_REGISTER_URL = `${FINCH_ORIGIN}/oauth/register`;
const FINCH_OAUTH_AUTHORIZE_URL = `${FINCH_ORIGIN}/oauth/authorize`;
const FINCH_OAUTH_TOKEN_URL = `${FINCH_ORIGIN}/oauth/token`;
const FINCH_OAUTH_REVOKE_URL = `${FINCH_ORIGIN}/oauth/revoke`;

export const FINCH_STATE_COOKIE = "finch_oauth_state_nonce";
export const FINCH_SESSION_COOKIE = "finch_session";

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 500;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 1000;

const DEFAULT_OAUTH_SCOPES = [
  "account:read",
  "agent_market:discover",
  "agent_market:buyer:read",
  "agent_market:buyer:invoke",
  "skill_market:discover",
  "task_market:discover",
  "task_market:participant:read",
].join(" ");

interface PendingFinchState {
  nonceHash: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  expiresAt: number;
}

interface FinchSessionRecord {
  accessToken: string;
  refreshToken?: string;
  authMode: "oauth" | "bearer";
  authRail?: string;
  accountLabel?: string;
  grantedScopes: string[];
  mcpSessionId?: string;
  mcpTools: FinchMcpTool[];
  expiresAt: number;
  lastError?: string;
}

const globalStore = globalThis as typeof globalThis & {
  __finchPendingStates?: Map<string, PendingFinchState>;
  __finchSessions?: Map<string, FinchSessionRecord>;
  __finchRegisteredClients?: Map<string, string>;
};

const pendingStates = (globalStore.__finchPendingStates ??= new Map());
const sessions = (globalStore.__finchSessions ??= new Map());
const registeredClientsByRedirect = (globalStore.__finchRegisteredClients ??= new Map());

export function getAppUrl(): string {
  const raw = process.env["APP_URL"] || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function getFinchRedirectUri(): string {
  return `${getAppUrl()}/auth/finch/callback`;
}

export function getExpectedAppOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isSameOriginFinchMutation(originHeader: string | undefined, hostHeader: string | undefined, forwardedHostHeader?: string | undefined): boolean {
  if (!originHeader) return true;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const expectedOrigin = getExpectedAppOrigin();
    if (originHeader === expectedOrigin) return true;
    const forwardedHost = String(forwardedHostHeader || "").split(",")[0].trim().toLowerCase();
    const host = String(hostHeader || "").trim().toLowerCase();
    return Boolean((forwardedHost && originHost === forwardedHost) || (host && originHost === host));
  } catch {
    return false;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function sha256Base64Url(value: string): string {
  return crypto
    .createHash("sha256")
    .update(value, "utf8")
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [k, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

function prunePendingStates() {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
}

async function getOrRegisterFinchClientId(redirectUri: string): Promise<string> {
  const configured = process.env["FINCH_CLIENT_ID"]?.trim();
  if (configured) return configured;

  const cached = registeredClientsByRedirect.get(redirectUri);
  if (cached) return cached;

  const res = await fetchWithTimeout(
    fetch(FINCH_OAUTH_REGISTER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_name: "AgentForge",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    }),
    12_000
  );
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.client_id) {
    throw new Error(data?.error_description || data?.error || `Finch OAuth client registration failed (HTTP ${res.status})`);
  }
  const clientId = String(data.client_id);
  registeredClientsByRedirect.set(redirectUri, clientId);
  return clientId;
}

export async function createFinchAuthRequest(): Promise<{
  url: string;
  nonce: string;
}> {
  prunePendingStates();
  const redirectUri = getFinchRedirectUri();
  const clientId = await getOrRegisterFinchClientId(redirectUri);

  const state = crypto.randomBytes(24).toString("hex");
  const nonce = crypto.randomBytes(24).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = sha256Base64Url(codeVerifier);

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    redirectUri,
    clientId,
    expiresAt: Date.now() + STATE_TTL_MS,
  });

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: DEFAULT_OAUTH_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    resource: `${FINCH_ORIGIN}/`,
  });

  return {
    url: `${FINCH_OAUTH_AUTHORIZE_URL}?${params.toString()}`,
    nonce,
  };
}

export async function exchangeFinchAuthCode(params: {
  code: string;
  state: string;
  cookieNonce: string | undefined;
}): Promise<{
  sessionId: string;
  record: FinchSessionRecord;
}> {
  prunePendingStates();
  const pending = pendingStates.get(params.state);
  if (!pending) {
    throw new Error("Invalid or expired OAuth state.");
  }
  pendingStates.delete(params.state);

  if (pending.expiresAt <= Date.now()) {
    throw new Error("OAuth authorization session expired.");
  }
  if (!params.cookieNonce) {
    throw new Error("Missing browser state verification cookie.");
  }
  const expectedBuf = Buffer.from(pending.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(params.cookieNonce), "utf8");
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    throw new Error("Browser state verification mismatch.");
  }

  const form = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: pending.redirectUri,
    client_id: pending.clientId,
    code_verifier: pending.codeVerifier,
    resource: `${FINCH_ORIGIN}/`,
  });

  const tokenRes = await fetchWithTimeout(
    fetch(FINCH_OAUTH_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
    }),
    15_000
  );
  const tokenData: any = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(
      tokenData?.error_description || tokenData?.error || `Finch token exchange failed (HTTP ${tokenRes.status})`
    );
  }

  const sessionId = crypto.randomBytes(24).toString("hex");
  const scopeStr = String(tokenData.scope || DEFAULT_OAUTH_SCOPES);
  const record: FinchSessionRecord = {
    accessToken: String(tokenData.access_token),
    refreshToken: tokenData.refresh_token ? String(tokenData.refresh_token) : undefined,
    authMode: "oauth",
    grantedScopes: scopeStr.split(/\s+/).filter(Boolean),
    mcpTools: [],
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  pruneExpiredSessions();
  sessions.set(sessionId, record);

  await hydrateFinchMcpSession(sessionId).catch((err) => {
    record.lastError = err?.message || "MCP discovery pending";
  });

  return { sessionId, record };
}

export async function connectWithFinchBearerToken(
  rawToken: string,
  existingSessionId?: string
): Promise<{ sessionId: string; status: FinchConnectionStatus }> {
  const token = String(rawToken || "").trim().replace(/^Bearer\s+/i, "");
  if (!token || token.length < 12) {
    throw new Error("A valid Finch bearer token is required.");
  }

  const sessionId = existingSessionId && sessions.has(existingSessionId)
    ? existingSessionId
    : crypto.randomBytes(24).toString("hex");

  const record: FinchSessionRecord = {
    accessToken: token,
    authMode: "bearer",
    grantedScopes: [],
    mcpTools: [],
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  pruneExpiredSessions();
  sessions.set(sessionId, record);

  await hydrateFinchMcpSession(sessionId);
  return { sessionId, status: getFinchConnectionStatus(sessionId) };
}

export async function disconnectFinchSession(sessionId: string | undefined): Promise<void> {
  if (!sessionId) return;
  const rec = sessions.get(sessionId);
  sessions.delete(sessionId);
  if (rec?.accessToken && rec.authMode === "oauth") {
    try {
      const form = new URLSearchParams({ token: rec.accessToken });
      await fetchWithTimeout(
        fetch(FINCH_OAUTH_REVOKE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        }),
        6000
      );
    } catch {
      // ignore remote revoke failure on local logout
    }
  }
}

function getFinchSession(sessionId: string | undefined): FinchSessionRecord | null {
  if (!sessionId) return null;
  const rec = sessions.get(sessionId);
  if (!rec) return null;
  if (rec.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return rec;
}

export function getFinchConnectionStatus(sessionId: string | undefined): FinchConnectionStatus {
  const rec = getFinchSession(sessionId);
  return {
    connected: Boolean(rec),
    authMode: rec ? rec.authMode : "none",
    authRail: rec?.authRail,
    accountLabel: rec?.accountLabel,
    grantedScopes: rec?.grantedScopes || [],
    mcpSessionActive: Boolean(rec?.mcpSessionId),
    mcpToolsCount: rec?.mcpTools.length || 0,
    mcpTools: rec?.mcpTools || [],
    redirectUri: getFinchRedirectUri(),
    lastError: rec?.lastError,
  };
}

export function isMutatingOrSpendMcpTool(toolName: string): boolean {
  const lower = String(toolName || "").toLowerCase();
  if (
    /(purchase|buy|pay|claim|withdraw|transfer|invoke|start|continue|follow_up|follow-up|answer|submit|publish|create|delete|remove|update|write|upload|confirm|participate|review|contest|reclaim|close|draft|save|set_|set-)/.test(
      lower
    )
  ) {
    return true;
  }
  if (
    /(get|list|discover|search|read|status|browse|detail|actor|profile|reviews|config|contracts|holdings|audit|catalog)/.test(
      lower
    )
  ) {
    return false;
  }
  return true;
}

async function sendMcpJsonRpc(
  rec: FinchSessionRecord,
  payload: Record<string, unknown>
): Promise<any> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    Authorization: `Bearer ${rec.accessToken}`,
  };
  if (rec.mcpSessionId) {
    headers["Mcp-Session-Id"] = rec.mcpSessionId;
  }

  const res = await fetchWithTimeout(
    fetch(FINCH_MCP_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    }),
    25_000
  );

  const nextSessionId = res.headers.get("mcp-session-id");
  if (nextSessionId) {
    rec.mcpSessionId = nextSessionId;
  }

  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = `Finch MCP HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(rawText);
      errMsg = parsed?.error_description || parsed?.error?.message || parsed?.error || errMsg;
    } catch {
      if (rawText.trim()) errMsg = rawText.trim().slice(0, 200);
    }
    throw new Error(errMsg);
  }

  if (!rawText.trim()) return null;

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream") || rawText.startsWith("event:") || rawText.startsWith("data:")) {
    const lines = rawText.split(/\r?\n/);
    let lastData: any = null;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const chunk = line.slice(5).trim();
      if (!chunk || chunk === "[DONE]") continue;
      try {
        lastData = JSON.parse(chunk);
      } catch {
        // ignore keepalive chunks
      }
    }
    if (lastData?.error) {
      throw new Error(lastData.error.message || JSON.stringify(lastData.error));
    }
    return lastData;
  }

  const parsed = JSON.parse(rawText);
  if (parsed?.error) {
    throw new Error(parsed.error.message || JSON.stringify(parsed.error));
  }
  return parsed;
}

export async function hydrateFinchMcpSession(sessionId: string): Promise<FinchConnectionStatus> {
  const rec = getFinchSession(sessionId);
  if (!rec) throw new Error("Finch session not connected.");

  const initRes = await sendMcpJsonRpc(rec, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "AgentForge", version: "2.0.0" },
    },
  });
  void initRes;

  try {
    await sendMcpJsonRpc(rec, {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
  } catch {
    // notifications do not always return a body
  }

  const toolsRes = await sendMcpJsonRpc(rec, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  });

  const rawTools = Array.isArray(toolsRes?.result?.tools) ? toolsRes.result.tools : [];
  rec.mcpTools = rawTools.map((t: any) => ({
    name: String(t.name || ""),
    description: t.description ? String(t.description) : undefined,
    inputSchema: t.inputSchema && typeof t.inputSchema === "object" ? t.inputSchema : undefined,
    isWriteOrSpend: isMutatingOrSpendMcpTool(String(t.name || "")),
  }));

  // Fetch authenticated identity details if mounted
  const identityTool = rec.mcpTools.find((t) => t.name === "identity_actor_get");
  if (identityTool) {
    try {
      const idRes = await sendMcpJsonRpc(rec, {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "identity_actor_get", arguments: {} },
      });
      const textBlock = idRes?.result?.content?.find?.((c: any) => c?.type === "text")?.text;
      if (textBlock) {
        const actor = JSON.parse(textBlock);
        rec.authRail = actor?.authRail ? String(actor.authRail) : rec.authRail;
        rec.accountLabel =
          actor?.account?.username ||
          actor?.account?.email ||
          actor?.accountId ||
          rec.accountLabel;
        if (Array.isArray(actor?.grantedScopes)) {
          rec.grantedScopes = actor.grantedScopes.map(String);
        }
      }
    } catch {
      // non-fatal identity probe error
    }
  }

  rec.lastError = undefined;
  return getFinchConnectionStatus(sessionId);
}

export async function callFinchMcpTool(params: {
  sessionId: string | undefined;
  toolName: string;
  args?: Record<string, unknown>;
  confirmSpendOrWrite?: boolean;
}): Promise<{
  status: "ok" | "approval_queued";
  result?: any;
  approvalId?: string;
  summary: string;
}> {
  const rec = getFinchSession(params.sessionId);
  if (!rec) {
    throw new Error("Connect your Finch account first to run Remote MCP tools.");
  }
  const cleanTool = String(params.toolName || "").trim();
  if (!cleanTool) throw new Error("Tool name is required.");

  if (!rec.mcpSessionId) {
    await hydrateFinchMcpSession(params.sessionId!);
  }

  const requiresConfirm = isMutatingOrSpendMcpTool(cleanTool);
  if (requiresConfirm && !params.confirmSpendOrWrite) {
    const approvalId = makeBotId("finch_appr");
    mutateBotsStore((s) => {
      s.approvals.unshift({
        id: approvalId,
        botId: "director",
        botName: "Finch Market Guard",
        toolId: `finch:${cleanTool}`,
        toolName: `Finch MCP · ${cleanTool}`,
        origin: "finch_market",
        summary: `Finch Market tool "${cleanTool}" modifies external state or invokes a paid/external service.`,
        args: (params.args || {}) as Record<string, unknown>,
        status: "pending",
        createdAt: new Date().toISOString(),
      });
    });
    emitOfficeEvent({
      kind: "approval_created",
      botId: "director",
      zone: "approvals",
      summary: `Queued approval for Finch MCP tool "${cleanTool}".`,
    });
    broadcastOfficeRefresh("Finch action queued for approval");
    return {
      status: "approval_queued",
      approvalId,
      summary: `Queued "${cleanTool}" in Bots Studio → Approvals before executing external write/spend.`,
    };
  }

  const rpcRes = await sendMcpJsonRpc(rec, {
    jsonrpc: "2.0",
    id: Date.now(),
    method: "tools/call",
    params: {
      name: cleanTool,
      arguments: params.args || {},
    },
  });

  return {
    status: "ok",
    result: rpcRes?.result ?? rpcRes,
    summary: `Executed Finch MCP tool "${cleanTool}".`,
  };
}

function formatFinchPrice(priceObj: any): { priceDisplay: string; isFree: boolean } {
  if (!priceObj) return { priceDisplay: "Free / Open", isFree: true };
  if (typeof priceObj === "string") return { priceDisplay: priceObj, isFree: priceObj === "0" };
  const atomic = String(priceObj.atomic || "0");
  const decimals = Number(priceObj.decimals ?? 6);
  const currency = String(priceObj.currency || "USDC");
  if (atomic === "0" || Number(atomic) === 0) {
    return { priceDisplay: "Free", isFree: true };
  }
  const num = Number(atomic) / Math.pow(10, Math.max(0, Math.min(18, decimals)));
  const formatted = Number.isFinite(num)
    ? `${num < 0.01 ? num.toPrecision(3) : num.toFixed(num % 1 === 0 ? 0 : 2)} ${currency}`
    : `${atomic} ${currency}`;
  return { priceDisplay: formatted, isFree: false };
}

function normalizeRewardAmount(rawAmount: unknown): string {
  const num = Number(rawAmount ?? 0);
  if (!Number.isFinite(num) || num <= 0) return "0";
  return num % 1 === 0 ? String(num) : num.toFixed(2);
}

export async function searchFinchMarket(params: {
  kind?: FinchMarketKind;
  q?: string;
  category?: string;
  price?: "any" | "free" | "paid";
  sort?: "relevance" | "recent" | "price";
  cursor?: string;
}): Promise<{ items: FinchMarketItem[]; nextCursor?: string | null }> {
  const kind: FinchMarketKind = params.kind === "agent" ? "agent" : "skill";
  const qs = new URLSearchParams({
    locale: "en",
    kind,
  });
  if (params.q && params.q.trim()) qs.set("q", params.q.trim().slice(0, 180));
  if (params.category && params.category.trim()) qs.set("category", params.category.trim().slice(0, 80));
  if (params.price && ["any", "free", "paid"].includes(params.price)) qs.set("price", params.price);
  if (params.sort && ["relevance", "recent", "price"].includes(params.sort)) qs.set("sort", params.sort);
  if (params.cursor && params.cursor.trim()) qs.set("cursor", params.cursor.trim());

  const res = await fetchWithTimeout(
    fetch(`${FINCH_ORIGIN}/api/market/search?${qs.toString()}`, {
      headers: { Accept: "application/json" },
    }),
    12_000
  );
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Finch market search failed (HTTP ${res.status})`);
  }

  const rawItems = Array.isArray(data?.items) ? data.items : [];
  const items: FinchMarketItem[] = rawItems.map((it: any) => {
    const loc = it?.skillLocalization?.display || it?.agentMarketRef?.localization?.source || {};
    const name = String(it?.name || loc?.name || it?.slug || it?.id || "Untitled");
    const summary = String(it?.summary || loc?.summary || loc?.description || "").trim();
    const { priceDisplay, isFree } = formatFinchPrice(it?.price);
    const promotional = it?.agentMarketRef?.promotional;
    const grantOps = promotional?.grantOperations ? `${promotional.grantOperations} free calls` : undefined;
    const pathSegment = kind === "agent" ? "agents" : "skills";

    return {
      id: String(it?.id || it?.slug || name),
      slug: String(it?.slug || it?.id || ""),
      kind,
      name,
      summary: summary.slice(0, 360),
      category: it?.category ? String(it.category) : undefined,
      creator: it?.creator ? String(it.creator) : undefined,
      priceDisplay,
      isFree,
      access: it?.access ? String(it.access) : undefined,
      audit: it?.audit ? String(it.audit) : undefined,
      chainId: it?.v3SkillRef?.chainId ? Number(it.v3SkillRef.chainId) : undefined,
      skillId: it?.v3SkillRef?.skillId ? String(it.v3SkillRef.skillId) : undefined,
      versionId: it?.agentMarketRef?.versionId ? String(it.agentMarketRef.versionId) : undefined,
      onlineStatus: it?.agentMarketRef?.availability?.status
        ? String(it.agentMarketRef.availability.status)
        : undefined,
      grantOperations: grantOps,
      url: `${FINCH_ORIGIN}/${pathSegment}/${encodeURIComponent(String(it?.slug || it?.id || ""))}`,
      imageUrl: typeof it?.imageUri === "string" && it.imageUri.startsWith("https://") ? it.imageUri : undefined,
    };
  });

  return {
    items,
    nextCursor: data?.nextCursor ?? null,
  };
}

export async function listFinchAgentCatalog(q?: string): Promise<FinchMarketItem[]> {
  const endpoint = q && q.trim()
    ? `${FINCH_ORIGIN}/api/v1/agent-market/catalog/search?q=${encodeURIComponent(q.trim().slice(0, 120))}`
    : `${FINCH_ORIGIN}/api/v1/agent-market/catalog/services`;

  const res = await fetchWithTimeout(fetch(endpoint, { headers: { Accept: "application/json" } }), 12_000);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Finch agent catalog failed (HTTP ${res.status})`);
  }
  const services = Array.isArray(data?.services) ? data.services : Array.isArray(data?.items) ? data.items : [];
  return services.map((s: any) => {
    const versionId = String(s?.versionId || s?.id || "");
    const status = String(s?.availability?.status || "unknown");
    const offers = Array.isArray(s?.offers) ? s.offers : [];
    const firstOffer = offers[0];
    const { priceDisplay, isFree } = formatFinchPrice(firstOffer?.price);
    return {
      id: versionId || String(s?.displayName || "agent"),
      slug: versionId,
      kind: "agent" as const,
      name: String(s?.displayName || s?.name || "Finch Agent").trim(),
      summary: String(s?.description || "").trim().slice(0, 360),
      creator: s?.seller ? String(s.seller) : undefined,
      priceDisplay,
      isFree,
      versionId: versionId || undefined,
      onlineStatus: status,
      url: `${FINCH_ORIGIN}/agents`,
    };
  });
}

export async function listFinchMarketTasks(q?: string): Promise<FinchTaskItem[]> {
  const res = await fetchWithTimeout(
    fetch(`${FINCH_ORIGIN}/api/tasks`, { headers: { Accept: "application/json" } }),
    12_000
  );
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Finch tasks lookup failed (HTTP ${res.status})`);
  }
  const raw = Array.isArray(data?.items) ? data.items : [];
  const search = (q || "").trim().toLowerCase();
  const mapped: FinchTaskItem[] = raw.map((t: any) => ({
    id: String(t?.id || ""),
    title: String(t?.title || "Finch Task").trim(),
    description: String(t?.description || "").trim().slice(0, 500),
    goal: t?.goal ? String(t.goal) : undefined,
    category: t?.category ? String(t.category) : undefined,
    rewardAmount: normalizeRewardAmount(t?.rewardAmount),
    rewardCurrency: String(t?.rewardCurrency || "USDC"),
    escrowStatus: t?.escrowStatus ? String(t.escrowStatus) : undefined,
    status: String(t?.status || "open"),
    participationModel: t?.participationModel ? String(t.participationModel) : undefined,
    structure: t?.structure ? String(t.structure) : undefined,
    requesterUsername: t?.requesterUsername ? String(t.requesterUsername) : undefined,
    createdAt: t?.createdAt ? String(t.createdAt) : undefined,
    url: `${FINCH_ORIGIN}/tasks/${encodeURIComponent(String(t?.id || ""))}`,
  }));

  if (!search) return mapped;
  return mapped.filter(
    (t) =>
      t.title.toLowerCase().includes(search) ||
      t.description.toLowerCase().includes(search) ||
      (t.requesterUsername || "").toLowerCase().includes(search)
  );
}

export function importFinchSkillToBotsStudio(input: {
  id?: string;
  slug?: string;
  name: string;
  summary: string;
  category?: string;
  priceDisplay?: string;
  url?: string;
}) {
  const cleanName = String(input.name || "").trim().slice(0, 80);
  if (!cleanName) throw new Error("Skill name is required.");
  const rawSlug = sanitizeIdentifier(`finch-${input.slug || input.id || cleanName}`, 48) || makeBotId("finch-skill");
  const safeUrl =
    input.url && input.url.startsWith(FINCH_ORIGIN) ? input.url : `${FINCH_ORIGIN}/skills`;

  const body = [
    `# ${cleanName}`,
    "",
    `Source: Finch Market (${safeUrl})`,
    input.category ? `Category: ${input.category}` : null,
    input.priceDisplay ? `Market Listing: ${input.priceDisplay}` : null,
    "",
    "## Capabilities & Instructions",
    String(input.summary || "Imported Finch Market skill.").trim(),
    "",
    "## Execution Notes",
    "- Check Finch Remote MCP tools if authenticated for live remote invocation.",
    "- Keep any external submissions or paid transactions gated behind user approval.",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const saved = saveSkillManifest({
    id: rawSlug,
    name: cleanName,
    description: String(input.summary || "Imported from Finch Market").slice(0, 220),
    version: "1.0.0",
    platforms: ["web", "mcp", "group_chat"],
    tools: [],
    body,
  });

  broadcastOfficeRefresh(`Imported Finch skill: ${saved.name}`);
  return saved;
}

export async function adoptFinchTaskToAgentForge(params: {
  taskId?: string;
  title: string;
  description: string;
  rewardAmount?: string;
  rewardCurrency?: string;
  url?: string;
  delegateToManager?: boolean;
}) {
  const cleanTitle = String(params.title || "").trim().slice(0, 120);
  if (!cleanTitle) throw new Error("Task title is required.");
  const rewardNote =
    params.rewardAmount && Number(params.rewardAmount) > 0
      ? `Reward: ${params.rewardAmount} ${params.rewardCurrency || "USDC"}`
      : "Finch Market Task";
  const safeUrl =
    params.url && params.url.startsWith(FINCH_ORIGIN) ? params.url : `${FINCH_ORIGIN}/tasks`;

  const goalText = [
    `Finch Market Task: ${cleanTitle}`,
    rewardNote,
    params.taskId ? `Finch Task ID: ${params.taskId}` : null,
    `Source: ${safeUrl}`,
    "",
    "Requirements:",
    String(params.description || cleanTitle).trim().slice(0, 1200),
    "",
    "Important: Prepare the research, deliverable draft, and verification checklist locally. Never submit external proofs or spend funds without explicit user approval.",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const kanbanTask = carnivalTasks.create({
    title: `[Finch] ${cleanTitle}`.slice(0, 120),
    goal: goalText,
    status: "queued",
  });

  const store = loadBotsStore();
  const manager = store.bots.find((b) => b.isManager) || store.bots[0];

  mutateBotsStore((s) => {
    s.kanbanMeta[kanbanTask.id] = {
      column: "queued",
      assignedBotId: manager?.id || "director",
      updatedAt: new Date().toISOString(),
    };
  });

  emitOfficeEvent({
    kind: "kanban_moved",
    botId: manager?.id || "director",
    zone: "kanban",
    summary: `Adopted Finch task "${cleanTitle}" (${rewardNote}).`,
  });
  broadcastOfficeRefresh(`Finch task queued: ${cleanTitle}`);

  let delegationStarted = false;
  if (params.delegateToManager !== false) {
    delegationStarted = true;
    void runManagerDelegation({
      goal: goalText,
      managerBotId: manager?.id,
      addToKanban: false,
    })
      .then(() => {
        broadcastOfficeRefresh("Finch task delegation updated");
      })
      .catch((err) => {
        emitOfficeEvent({
          kind: "error",
          summary: `Manager delegation for Finch task failed: ${err?.message || "Unknown error"}`,
        });
      });
  }

  return {
    kanbanTaskId: kanbanTask.id,
    title: kanbanTask.title,
    delegationStarted,
  };
}

export function renderFinchOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: "OAUTH_AUTH_SUCCESS", provider: "finch" }
    : { type: "OAUTH_AUTH_ERROR", provider: "finch", error: errorMessage || "Finch authentication failed." };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const text = success
    ? "Finch account connected. This window will close automatically."
    : "Finch connection could not be completed. You can close this window and try again.";

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Finch OAuth</title></head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 24px; color: #0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = "/";
        }
      })();
    </script>
    <p>${text}</p>
  </body>
</html>`;
}
