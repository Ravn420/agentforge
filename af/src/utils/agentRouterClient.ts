export interface BrowserAgentRouterVerifyResult {
  success: boolean;
  providerId: string;
  name: string;
  modelCount?: number;
  sampleModels?: string[];
  liveModels?: string[];
  message: string;
  wafChallengeUrl?: string;
  requiresCliProxy?: boolean;
}

export interface AgentRouterCapabilities {
  origin: string;
  chatCompletions: boolean;
  responsesApi: boolean;
  anthropicMessages: boolean;
  liveModels: string[];
  testedAt: number;
}

const DEFAULT_AGENTROUTER_ORIGIN = "https://agentrouter.org";

export const DEFAULT_AGENTROUTER_MODELS = [
  "agentrouter:claude-sonnet-4-5-20250929",
  "agentrouter:claude-opus-4-5-20251101",
  "agentrouter:claude-haiku-4-5-20251001",
  "agentrouter:deepseek-v3.2",
  "agentrouter:deepseek-r1",
  "agentrouter:glm-4.6",
  "agentrouter:gpt-5",
  "agentrouter:gpt-4o",
];

const AGENTROUTER_LIVE_MODELS_STORAGE_KEY = "af_agentrouter_live_models";
const AGENTROUTER_CAPS_STORAGE_KEY = "af_agentrouter_caps";

export function getStoredAgentRouterLiveModels(): string[] {
  try {
    const raw = localStorage.getItem(AGENTROUTER_LIVE_MODELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((m) => String(m || "").trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function saveAgentRouterLiveModels(models: string[]) {
  try {
    const clean = Array.from(
      new Set(models.map((m) => String(m || "").trim()).filter(Boolean))
    );
    localStorage.setItem(AGENTROUTER_LIVE_MODELS_STORAGE_KEY, JSON.stringify(clean));
  } catch {}
}

export function getStoredAgentRouterCaps(): AgentRouterCapabilities | null {
  try {
    const raw = localStorage.getItem(AGENTROUTER_CAPS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.origin === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAgentRouterCaps(caps: AgentRouterCapabilities) {
  try {
    localStorage.setItem(AGENTROUTER_CAPS_STORAGE_KEY, JSON.stringify(caps));
  } catch {}
}

export function clearAgentRouterBrowserCache() {
  try {
    localStorage.removeItem(AGENTROUTER_LIVE_MODELS_STORAGE_KEY);
    localStorage.removeItem(AGENTROUTER_CAPS_STORAGE_KEY);
  } catch {}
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

export function getStoredAgentRouterKey(): string {
  try {
    const raw = localStorage.getItem("af_llm_apikeys");
    if (!raw) return "";
    const parsed = JSON.parse(raw);
    return sanitizeAgentRouterApiKey(parsed?.agentrouter);
  } catch {
    return "";
  }
}

export function getStoredAgentRouterBaseUrl(): string {
  try {
    const raw = (localStorage.getItem("af_agentrouter_base_url") || "").trim();
    return normalizeAgentRouterOrigin(raw);
  } catch {
    return DEFAULT_AGENTROUTER_ORIGIN;
  }
}

export function normalizeAgentRouterOrigin(rawInput?: string): string {
  const raw = String(rawInput || "").trim();
  if (!raw) return DEFAULT_AGENTROUTER_ORIGIN;
  try {
    const withScheme = /^https?:\/\//i.test(raw)
      ? raw
      : /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i.test(raw)
        ? `http://${raw}`
        : `https://${raw}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_AGENTROUTER_ORIGIN;
    }
    const cleanPath = parsed.pathname
      .replace(/\/+$/, "")
      .replace(/\/v1\/(?:chat\/completions|completions|messages|responses|models)$/i, "")
      .replace(/\/(?:chat\/completions|completions|messages|responses|models)$/i, "")
      .replace(/\/v1$/i, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return DEFAULT_AGENTROUTER_ORIGIN;
  }
}

function isWafHtmlBody(contentType: string, body: string): boolean {
  const ct = contentType.toLowerCase();
  return (
    !ct.includes("application/json") &&
    (ct.includes("text/html") ||
      /<!doctype|<html|aliyun_waf|aliyunCaptcha|cloudflare|attention required/i.test(body))
  );
}

function parseJsonSafe(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractApiErrorMsg(raw: string, status: number): string {
  const parsed = parseJsonSafe(raw);
  return String(
    parsed?.error?.message ||
      parsed?.message ||
      parsed?.msg ||
      raw.slice(0, 220) ||
      `HTTP ${status}`
  );
}

function isUnauthorizedClientError(raw: string): boolean {
  const parsed = parseJsonSafe(raw);
  const errType = String(parsed?.type || parsed?.error?.type || "").toLowerCase();
  const msg = String(parsed?.error?.message || parsed?.message || parsed?.msg || raw || "");
  return errType === "unauthorized_client_error" || /unauthorized client detected/i.test(msg);
}

function isInvalidKeyError(status: number, raw: string): boolean {
  const parsed = parseJsonSafe(raw);
  const code = Number(parsed?.code ?? parsed?.error?.code ?? status);
  const msg = String(parsed?.error?.message || parsed?.message || parsed?.msg || raw || "");
  if (isUnauthorizedClientError(raw)) return false;
  return (
    status === 401 ||
    code === 401 ||
    /invalid.*token|invalid.*api.?key|incorrect api key|无效的令牌|无效令牌|令牌无效/i.test(msg)
  );
}

function formatAgentRouterAuthError(rawMsg: string, status = 401): string {
  const detail = String(rawMsg || "").trim() || `HTTP ${status}`;
  if (/无效的令牌|无效令牌|令牌无效|invalid.*token|invalid.*api.?key|incorrect api key/i.test(detail)) {
    return `AgentRouter rejected your API token ("${detail}"). Your relay reached AgentRouter, and AgentRouter marked this key invalid or revoked — copy a valid sk-... token from https://agentrouter.org/console/token without extra spaces or a "Bearer " prefix.`;
  }
  return `AgentRouter API key rejected (HTTP ${status}): ${detail}`;
}

function stripThinkBlocks(raw: string): string {
  return String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*/gi, "")
    .trim();
}

export function extractResponsesApiText(data: any): string {
  if (!data || typeof data !== "object") return "";
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }
  if (Array.isArray(data.output)) {
    const parts: string[] = [];
    for (const item of data.output) {
      if (typeof item?.text === "string") {
        parts.push(item.text);
      } else if (typeof item?.content === "string") {
        parts.push(item.content);
      } else if (Array.isArray(item?.content)) {
        for (const chunk of item.content) {
          if (typeof chunk === "string") {
            parts.push(chunk);
          } else if (typeof chunk?.text === "string") {
            parts.push(chunk.text);
          } else if (typeof chunk?.output_text === "string") {
            parts.push(chunk.output_text);
          }
        }
      }
    }
    const joined = parts.join("");
    if (joined.trim()) return joined;
  }
  const choiceText = data?.choices?.[0]?.message?.content;
  return typeof choiceText === "string" ? choiceText : "";
}

function buildAnthropicPayload(
  upstreamModel: string,
  inputMessages: Array<{ role: string; content: string }>,
  opts: { temperature?: number; maxTokens?: number; jsonMode?: boolean }
) {
  const systemParts = inputMessages
    .filter((m) => m.role === "system" && String(m.content || "").trim())
    .map((m) => String(m.content).trim());
  if (opts.jsonMode) systemParts.push("Respond ONLY with valid JSON.");

  const anthropicMsgs: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const m of inputMessages) {
    if (m.role === "system") continue;
    const content = String(m.content || "").trim();
    if (!content) continue;
    const role: "user" | "assistant" = m.role === "assistant" ? "assistant" : "user";
    const prev = anthropicMsgs[anthropicMsgs.length - 1];
    if (prev && prev.role === role) {
      prev.content += `\n\n${content}`;
    } else {
      anthropicMsgs.push({ role, content });
    }
  }
  if (anthropicMsgs.length === 0) {
    anthropicMsgs.push({ role: "user", content: "Hello" });
  } else if (anthropicMsgs[0].role !== "user") {
    anthropicMsgs.unshift({ role: "user", content: "Continue." });
  }

  return {
    model: upstreamModel,
    max_tokens: opts.maxTokens ?? 4096,
    temperature: opts.temperature ?? (opts.jsonMode ? 0.35 : 0.7),
    ...(systemParts.length > 0 ? { system: systemParts.join("\n\n") } : {}),
    messages: anthropicMsgs,
  };
}

function buildResponsesPayload(
  upstreamModel: string,
  inputMessages: Array<{ role: string; content: string }>,
  opts: {
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
    omitTemperature?: boolean;
    omitMaxOutputTokens?: boolean;
  }
) {
  const systemParts = inputMessages
    .filter((m) => m.role === "system" && String(m.content || "").trim())
    .map((m) => String(m.content).trim());
  if (opts.jsonMode) systemParts.push("Respond ONLY with valid JSON.");

  const turns = inputMessages
    .filter((m) => m.role !== "system" && String(m.content || "").trim())
    .map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content).trim(),
    }));

  const input =
    turns.length === 0
      ? "Hello"
      : turns.length === 1 && turns[0].role === "user"
        ? turns[0].content
        : turns;

  return {
    model: upstreamModel,
    ...(systemParts.length > 0 ? { instructions: systemParts.join("\n\n") } : {}),
    input,
    ...(opts.omitTemperature ? {} : { temperature: opts.temperature ?? (opts.jsonMode ? 0.35 : 0.7) }),
    ...(!opts.omitMaxOutputTokens && opts.maxTokens && opts.maxTokens >= 16
      ? { max_output_tokens: opts.maxTokens }
      : {}),
  };
}

export async function verifyAgentRouterInBrowser(
  apiKey: string,
  customBaseUrl?: string
): Promise<BrowserAgentRouterVerifyResult> {
  const cleanKey = sanitizeAgentRouterApiKey(apiKey);
  if (!cleanKey) {
    return {
      success: false,
      providerId: "agentrouter",
      name: "AgentRouter",
      message: "API Key is required to test connection.",
    };
  }

  const origin = normalizeAgentRouterOrigin(customBaseUrl || getStoredAgentRouterBaseUrl());
  const isCustomOrigin = origin !== DEFAULT_AGENTROUTER_ORIGIN;
  let sawWaf = false;
  let sawUnauthorizedClient = false;
  let authErrorMsg = "";
  let lastErrorMsg = "";
  let liveIds: string[] = [];
  const failedNetworkEndpoints = new Set<string>();

  const isNetworkFetchError = (err: any) =>
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed|fetch failed/i.test(String(err?.message || ""));

  const extractModelIds = (data: any): string[] => {
    const arr = Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.models)
        ? data.models
        : [];
    return arr
      .map((m: any) => (typeof m === "string" ? m.trim() : String(m?.id || m?.name || "").trim()))
      .filter(Boolean);
  };

  const openaiGetHeaders: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${cleanKey}`,
  };
  if (!isCustomOrigin) {
    openaiGetHeaders.originator = "codex_cli_rs";
  }

  const isOkApiPayload = (ct: string, raw: string): boolean => {
    const data = parseJsonSafe(raw);
    if (data) {
      return (
        !data?.error &&
        data?.success !== false &&
        data?.code !== 401 &&
        data?.code !== 403
      );
    }
    const sseText = extractSseTextBrowser(raw);
    if (sseText.trim()) return true;
    return ct.includes("text/event-stream") && raw.includes("data:") && !/"error"\s*:/i.test(raw);
  };

  const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs = 6000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  // 1. Probe OpenAI-compatible GET <origin>/v1/models and fallback GET <origin>/models only on 404
  for (const mUrl of [`${origin}/v1/models`, `${origin}/models`]) {
    if (liveIds.length > 0 || sawWaf) break;
    try {
      const res = await fetchWithTimeout(mUrl, {
        method: "GET",
        headers: openaiGetHeaders,
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      const raw = await res.text().catch(() => "");

      if (isWafHtmlBody(ct, raw)) {
        sawWaf = true;
      } else if (isUnauthorizedClientError(raw)) {
        sawUnauthorizedClient = true;
        lastErrorMsg = extractApiErrorMsg(raw, res.status);
      } else if (isInvalidKeyError(res.status, raw)) {
        authErrorMsg = formatAgentRouterAuthError(extractApiErrorMsg(raw, res.status || 401), res.status || 401);
        break;
      } else if (res.ok) {
        const data = parseJsonSafe(raw);
        if (data && !data?.error && data?.success !== false && data?.code !== 401 && data?.code !== 403) {
          liveIds = extractModelIds(data);
        } else if (raw) {
          lastErrorMsg = extractApiErrorMsg(raw, res.status);
        }
      } else if (res.status !== 404 && raw) {
        lastErrorMsg = extractApiErrorMsg(raw, res.status);
      }
    } catch (err: any) {
      if (isNetworkFetchError(err)) {
        failedNetworkEndpoints.add(mUrl);
      }
      lastErrorMsg = err?.message || lastErrorMsg;
    }
  }

  const originBlockedInBrowser =
    failedNetworkEndpoints.has(`${origin}/v1/models`) &&
    failedNetworkEndpoints.has(`${origin}/models`);

  if (originBlockedInBrowser) {
    return {
      success: false,
      providerId: "agentrouter",
      name: "AgentRouter",
      requiresCliProxy: !isCustomOrigin,
      wafChallengeUrl: isCustomOrigin ? undefined : origin,
      message: isCustomOrigin
        ? `Failed to fetch ${origin} directly from browser (CORS/network).`
        : "AgentRouter's edge WAF/CORS blocked direct verification from this cloud/browser origin. Paste a CLI relay URL below (or use the Cloudflare Worker snippet) and tap Verify.",
    };
  }

  const modelsOk = liveIds.length > 0;
  const nonClaudeLive = liveIds.find((id) => !/claude|codex|gpt-5/i.test(id)) || liveIds.find((id) => !id.toLowerCase().includes("claude"));
  const claudeLive = liveIds.find((id) => id.toLowerCase().includes("claude"));
  const codexLive = liveIds.find((id) => /codex|gpt-5/i.test(id));

  let chatCompletionsOk = false;
  let responsesApiOk = false;
  let anthropicMessagesOk = false;

  // 2. Real probe: Anthropic Messages (AgentRouter's primary Claude Code protocol)
  const anthropicCandidates = Array.from(
    new Set(
      [
        claudeLive,
        "claude-sonnet-4-5-20250929",
        "claude-haiku-4-5-20251001",
      ].filter((m): m is string => Boolean(m && typeof m === "string"))
    )
  ).slice(0, 3);
  const anthropicEndpoints = [`${origin}/v1/messages`, `${origin}/messages`];
  const anthropicHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${cleanKey}`,
    "x-api-key": cleanKey,
    "anthropic-version": "2023-06-01",
  };
  if (!isCustomOrigin) {
    anthropicHeaders["x-app"] = "cli";
    anthropicHeaders["anthropic-dangerous-direct-browser-access"] = "true";
  }

  let anthropicAuthRejected = false;
  for (const model of anthropicCandidates) {
    if (anthropicMessagesOk || anthropicAuthRejected || sawWaf) break;
    if (anthropicEndpoints.every((ep) => failedNetworkEndpoints.has(ep))) break;
    for (const endpoint of anthropicEndpoints) {
      if (anthropicMessagesOk || anthropicAuthRejected || sawWaf) break;
      if (failedNetworkEndpoints.has(endpoint)) continue;
      try {
        const msgRes = await fetchWithTimeout(endpoint, {
          method: "POST",
          headers: anthropicHeaders,
          body: JSON.stringify({
            model,
            max_tokens: 16,
            messages: [{ role: "user", content: "ping" }],
          }),
        });
        const ct = (msgRes.headers.get("content-type") || "").toLowerCase();
        const raw = await msgRes.text().catch(() => "");
        if (isWafHtmlBody(ct, raw)) {
          sawWaf = true;
          break;
        }
        if (isUnauthorizedClientError(raw)) {
          sawUnauthorizedClient = true;
          lastErrorMsg = extractApiErrorMsg(raw, msgRes.status);
          break;
        }
        if (isInvalidKeyError(msgRes.status, raw)) {
          authErrorMsg = formatAgentRouterAuthError(extractApiErrorMsg(raw, msgRes.status || 401), msgRes.status || 401);
          anthropicAuthRejected = true;
          break;
        }
        if (msgRes.ok) {
          if (isOkApiPayload(ct, raw)) {
            anthropicMessagesOk = true;
          } else {
            lastErrorMsg = extractApiErrorMsg(raw, msgRes.status);
            break;
          }
        } else if (msgRes.status === 404) {
          continue;
        } else {
          if (raw) lastErrorMsg = extractApiErrorMsg(raw, msgRes.status);
          break;
        }
      } catch (err: any) {
        if (isNetworkFetchError(err)) {
          failedNetworkEndpoints.add(endpoint);
        }
        lastErrorMsg = err?.message || lastErrorMsg;
      }
    }
  }

  // 3. Real probe: OpenAI POST <origin>/v1/chat/completions
  const openaiCandidates = Array.from(
    new Set(
      [nonClaudeLive, "deepseek-v3.2", "gpt-4o"]
        .filter((m): m is string => Boolean(m && typeof m === "string"))
    )
  ).slice(0, 3);
  const openaiEndpoints = [`${origin}/v1/chat/completions`, `${origin}/chat/completions`];
  const openaiPostHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${cleanKey}`,
  };
  if (!isCustomOrigin) {
    openaiPostHeaders.originator = "codex_cli_rs";
  }

  let openaiAuthRejected = false;
  for (const model of openaiCandidates) {
    if (chatCompletionsOk || anthropicMessagesOk || openaiAuthRejected || sawWaf) break;
    if (openaiEndpoints.every((ep) => failedNetworkEndpoints.has(ep))) break;
    for (const endpoint of openaiEndpoints) {
      if (chatCompletionsOk || openaiAuthRejected || sawWaf) break;
      if (failedNetworkEndpoints.has(endpoint)) continue;
      try {
        const pingRes = await fetchWithTimeout(endpoint, {
          method: "POST",
          headers: openaiPostHeaders,
          body: JSON.stringify({
            model,
            max_tokens: 16,
            messages: [{ role: "user", content: "ping" }],
          }),
        });
        const ct = (pingRes.headers.get("content-type") || "").toLowerCase();
        const raw = await pingRes.text().catch(() => "");
        if (isWafHtmlBody(ct, raw)) {
          sawWaf = true;
          break;
        }
        if (isUnauthorizedClientError(raw)) {
          sawUnauthorizedClient = true;
          lastErrorMsg = extractApiErrorMsg(raw, pingRes.status);
          break;
        }
        if (isInvalidKeyError(pingRes.status, raw)) {
          authErrorMsg = formatAgentRouterAuthError(extractApiErrorMsg(raw, pingRes.status || 401), pingRes.status || 401);
          openaiAuthRejected = true;
          break;
        }
        if (pingRes.ok) {
          if (isOkApiPayload(ct, raw)) {
            chatCompletionsOk = true;
          } else {
            lastErrorMsg = extractApiErrorMsg(raw, pingRes.status);
            break;
          }
        } else if (pingRes.status === 404) {
          continue;
        } else {
          if (raw) lastErrorMsg = extractApiErrorMsg(raw, pingRes.status);
          break;
        }
      } catch (err: any) {
        if (isNetworkFetchError(err)) {
          failedNetworkEndpoints.add(endpoint);
        }
        lastErrorMsg = err?.message || lastErrorMsg;
      }
    }
  }

  // 4. Real probe: Codex / OpenAI POST <origin>/v1/responses (if neither Anthropic nor Chat Completions succeeded)
  if (!chatCompletionsOk && !anthropicMessagesOk && !sawWaf) {
    const responsesEndpoints = [`${origin}/v1/responses`, `${origin}/responses`];
    const respModel = codexLive || "gpt-5";
    for (const rEndpoint of responsesEndpoints) {
      if (responsesApiOk || sawWaf || failedNetworkEndpoints.has(rEndpoint)) continue;
      try {
        const respRes = await fetchWithTimeout(rEndpoint, {
          method: "POST",
          headers: openaiPostHeaders,
          body: JSON.stringify({
            model: respModel,
            instructions: "Reply OK.",
            input: "ping",
            max_output_tokens: 16,
          }),
        });
        const ct = (respRes.headers.get("content-type") || "").toLowerCase();
        const raw = await respRes.text().catch(() => "");
        if (isWafHtmlBody(ct, raw)) {
          sawWaf = true;
          break;
        }
        if (isUnauthorizedClientError(raw)) {
          sawUnauthorizedClient = true;
          lastErrorMsg = extractApiErrorMsg(raw, respRes.status);
          break;
        }
        if (isInvalidKeyError(respRes.status, raw)) {
          authErrorMsg = formatAgentRouterAuthError(extractApiErrorMsg(raw, respRes.status || 401), respRes.status || 401);
          break;
        }
        if (respRes.ok && isOkApiPayload(ct, raw)) {
          responsesApiOk = true;
          break;
        } else if (respRes.status !== 404) {
          if (raw) lastErrorMsg = extractApiErrorMsg(raw, respRes.status);
          break;
        }
      } catch (err: any) {
        if (isNetworkFetchError(err)) {
          failedNetworkEndpoints.add(rEndpoint);
        }
        lastErrorMsg = err?.message || lastErrorMsg;
      }
    }
  }

  const prefixedLive = liveIds.map((id) =>
    id.startsWith("agentrouter:") ? id : `agentrouter:${id}`
  );
  const anyCompletionOk = chatCompletionsOk || responsesApiOk || anthropicMessagesOk || modelsOk;

  if (anyCompletionOk) {
    saveAgentRouterCaps({
      origin,
      chatCompletions: chatCompletionsOk,
      responsesApi: responsesApiOk,
      anthropicMessages: anthropicMessagesOk,
      liveModels: liveIds,
      testedAt: Date.now(),
    });
    const merged = Array.from(new Set([...prefixedLive, ...DEFAULT_AGENTROUTER_MODELS]));
    saveAgentRouterLiveModels(merged);

    const activePaths: string[] = [];
    if (anthropicMessagesOk) activePaths.push("/v1/messages");
    if (chatCompletionsOk) activePaths.push("/v1/chat/completions");
    if (responsesApiOk) activePaths.push("/v1/responses");
    if (activePaths.length === 0 && modelsOk) activePaths.push("/v1/models");

    const liveNote =
      liveIds.length > 0
        ? `Live models: ${liveIds.slice(0, 6).join(", ")}${liveIds.length > 6 ? ` (+${liveIds.length - 6} more)` : ""}.`
        : `${merged.length} models configured.`;

    return {
      success: true,
      providerId: "agentrouter",
      name: "AgentRouter",
      modelCount: merged.length,
      sampleModels: merged,
      liveModels: liveIds,
      message: `Verified with AgentRouter (${origin}) via ${activePaths.join(" + ")}! ${liveNote}`,
    };
  }

  if (sawUnauthorizedClient) {
    if (prefixedLive.length > 0) {
      saveAgentRouterLiveModels(Array.from(new Set([...prefixedLive, ...DEFAULT_AGENTROUTER_MODELS])));
    }
    const discoveredNote =
      liveIds.length > 0
        ? `GET /v1/models connected (${liveIds.length} model(s): ${liveIds.join(", ")}), but POST completions`
        : "Your key reached AgentRouter, but AgentRouter POST completions";
    return {
      success: false,
      providerId: "agentrouter",
      name: "AgentRouter",
      requiresCliProxy: true,
      liveModels: liveIds,
      message: isCustomOrigin
        ? `Relay '${origin}'${liveIds.length > 0 ? ` listed ${liveIds.join(", ")} on /v1/models, yet` : ""} forwarded AgentRouter's client check ('${lastErrorMsg || "unauthorized client detected"}'). Ensure your relay sets User-Agent to 'claude-cli/2.1.0 (external, cli)' or 'codex_cli_rs/0.1.0' on POST requests.`
        : `${discoveredNote} failed AgentRouter's client check ('unauthorized client detected') because web browsers cannot spoof CLI User-Agent headers. Add a free Cloudflare Worker CLI-header relay URL below to verify and chat.`,
    };
  }

  if (sawWaf || (!isCustomOrigin && failedNetworkEndpoints.size > 0)) {
    return {
      success: false,
      providerId: "agentrouter",
      name: "AgentRouter",
      requiresCliProxy: true,
      wafChallengeUrl: isCustomOrigin ? undefined : origin,
      liveModels: liveIds,
      message: isCustomOrigin
        ? `Relay '${origin}' received AgentRouter's Aliyun WAF challenge page. Make sure the relay strips browser headers (sec-fetch-*, cookie, host) and sets CLI User-Agent headers.`
        : "AgentRouter's edge WAF/CORS blocked direct verification from this cloud/browser origin. Paste a CLI relay URL below (or use the Cloudflare Worker snippet) and tap Verify.",
    };
  }

  if (authErrorMsg) {
    return {
      success: false,
      providerId: "agentrouter",
      name: "AgentRouter",
      liveModels: liveIds,
      message: authErrorMsg,
    };
  }

  return {
    success: false,
    providerId: "agentrouter",
    name: "AgentRouter",
    liveModels: liveIds,
    message: lastErrorMsg
      ? `AgentRouter verification failed: ${lastErrorMsg}`
      : `Could not complete verification against ${origin}.`,
  };
}

class ClientHeaderRejectedError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "ClientHeaderRejectedError";
  }
}

class EndpointUnsupportedError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "EndpointUnsupportedError";
  }
}

async function callAnthropicMessagesBrowser(
  origin: string,
  apiKey: string,
  upstreamModel: string,
  inputMessages: Array<{ role: string; content: string }>,
  opts: { temperature?: number; maxTokens?: number; jsonMode?: boolean }
): Promise<{ text: string; rawText: string; protocol: "anthropic" }> {
  const isCustomOrigin = origin !== DEFAULT_AGENTROUTER_ORIGIN;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${apiKey}`,
    "x-api-key": apiKey,
    "anthropic-version": "2023-06-01",
  };
  if (!isCustomOrigin) {
    headers["x-app"] = "cli";
    headers["anthropic-dangerous-direct-browser-access"] = "true";
  }

  const endpoints = [`${origin}/v1/messages`, `${origin}/messages`];
  let lastRaw = "";
  let lastStatus = 500;

  for (const endpoint of endpoints) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(buildAnthropicPayload(upstreamModel, inputMessages, opts)),
    });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const raw = await res.text().catch(() => "");
    lastRaw = raw;
    lastStatus = res.status;

    if (isWafHtmlBody(ct, raw)) {
      throw new Error(
        "AgentRouter's edge WAF challenged this browser request. Open agentrouter.org once in a browser tab, then retry."
      );
    }
    if (res.status === 404 && endpoint !== `${origin}/messages`) {
      continue;
    }
    if (!res.ok) {
      if (isUnauthorizedClientError(raw)) {
        throw new ClientHeaderRejectedError(extractApiErrorMsg(raw, res.status));
      }
      if (res.status === 404 || res.status === 405 || /unsupported.*endpoint|not found/i.test(raw)) {
        throw new EndpointUnsupportedError(`HTTP ${res.status}: ${extractApiErrorMsg(raw, res.status)}`);
      }
      throw new Error(`AgentRouter HTTP ${res.status}: ${extractApiErrorMsg(raw, res.status)}`);
    }
    const data = parseJsonSafe(raw);
    if (data?.error) {
      throw new Error(`AgentRouter error: ${extractApiErrorMsg(raw, res.status || 502)}`);
    }
    const rawText = data
      ? Array.isArray(data?.content)
        ? data.content
            .filter((b: any) => b?.type === "text" || typeof b?.text === "string")
            .map((b: any) => String(b?.text || ""))
            .join("")
        : String(data?.completion || data?.output_text || "")
      : extractSseTextBrowser(raw);
    if (!rawText.trim()) throw new Error(`AgentRouter '${upstreamModel}' returned an empty response.`);
    return {
      text: stripThinkBlocks(rawText) || rawText.trim(),
      rawText,
      protocol: "anthropic",
    };
  }
  throw new Error(`AgentRouter HTTP ${lastStatus}: ${extractApiErrorMsg(lastRaw, lastStatus)}`);
}

function extractSseTextBrowser(raw: string): string {
  if (!raw.includes("data:")) return "";
  const parts: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) continue;
    const payloadStr = trimmed.slice(5).trim();
    if (!payloadStr || payloadStr === "[DONE]") continue;
    const evt = parseJsonSafe(payloadStr);
    if (!evt) continue;
    const delta =
      evt?.choices?.[0]?.delta?.content ??
      evt?.choices?.[0]?.delta?.reasoning_content ??
      evt?.delta?.text ??
      evt?.content_block?.text ??
      evt?.response?.output_text ??
      "";
    if (typeof delta === "string" && delta) parts.push(delta);
  }
  return parts.join("");
}

async function callOpenAIChatBrowser(
  origin: string,
  apiKey: string,
  upstreamModel: string,
  inputMessages: Array<{ role: string; content: string }>,
  opts: { temperature?: number; maxTokens?: number; jsonMode?: boolean }
): Promise<{ text: string; rawText: string; protocol: "openai" }> {
  const isCustomOrigin = origin !== DEFAULT_AGENTROUTER_ORIGIN;
  let useJsonMode = Boolean(opts.jsonMode);
  let useMaxCompletionTokens = false;
  let omitTemperature = /^(?:o[134](?:-|$)|gpt-5)|codex/i.test(upstreamModel);
  const endpoints = [`${origin}/v1/chat/completions`, `${origin}/chat/completions`];
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const endpoint of endpoints) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      };
      if (!isCustomOrigin) {
        headers.originator = "codex_cli_rs";
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: upstreamModel,
          messages: inputMessages,
          ...(omitTemperature ? {} : { temperature: opts.temperature ?? (opts.jsonMode ? 0.35 : 0.7) }),
          ...(opts.maxTokens
            ? useMaxCompletionTokens
              ? { max_completion_tokens: opts.maxTokens }
              : { max_tokens: opts.maxTokens }
            : {}),
          ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      const raw = await res.text().catch(() => "");
      if (isWafHtmlBody(ct, raw)) {
        throw new Error(
          "AgentRouter's edge WAF challenged this browser request. Open agentrouter.org once in a browser tab, then retry."
        );
      }
      if (res.status === 404 && endpoint !== `${origin}/chat/completions`) {
        continue;
      }
      if (!res.ok) {
        if (isUnauthorizedClientError(raw)) {
          throw new ClientHeaderRejectedError(extractApiErrorMsg(raw, res.status));
        }
        if (useJsonMode && res.status === 400 && /response_format|json_object|unsupported/i.test(raw)) {
          useJsonMode = false;
          break;
        }
        if (res.status === 400 && /max_tokens|max_completion_tokens/i.test(raw) && !useMaxCompletionTokens) {
          useMaxCompletionTokens = true;
          break;
        }
        if (res.status === 400 && /temperature/i.test(raw) && !omitTemperature) {
          omitTemperature = true;
          break;
        }
        if (
          res.status === 404 ||
          res.status === 405 ||
          (res.status === 400 && /responses|unsupported|not a chat model|use \/v1\/responses/i.test(raw))
        ) {
          throw new EndpointUnsupportedError(`HTTP ${res.status}: ${extractApiErrorMsg(raw, res.status)}`);
        }
        throw new Error(`AgentRouter HTTP ${res.status}: ${extractApiErrorMsg(raw, res.status)}`);
      }
      const data = parseJsonSafe(raw);
      if (data?.error) {
        throw new Error(`AgentRouter error: ${extractApiErrorMsg(raw, res.status || 502)}`);
      }
      const rawText = data
        ? String(
            data?.choices?.[0]?.message?.content ||
              data?.choices?.[0]?.message?.reasoning_content ||
              data?.choices?.[0]?.text ||
              extractResponsesApiText(data) ||
              ""
          )
        : extractSseTextBrowser(raw);
      if (!rawText.trim()) throw new Error(`AgentRouter '${upstreamModel}' returned an empty response.`);
      return {
        text: stripThinkBlocks(rawText) || rawText.trim(),
        rawText,
        protocol: "openai",
      };
    }
  }
  throw new Error("AgentRouter chat completions request failed.");
}

async function callOpenAIResponsesBrowser(
  origin: string,
  apiKey: string,
  upstreamModel: string,
  inputMessages: Array<{ role: string; content: string }>,
  opts: { temperature?: number; maxTokens?: number; jsonMode?: boolean }
): Promise<{ text: string; rawText: string; protocol: "openai" }> {
  const isCustomOrigin = origin !== DEFAULT_AGENTROUTER_ORIGIN;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (!isCustomOrigin) {
    headers.originator = "codex_cli_rs";
  }

  let omitTemperature = /^(?:o[134](?:-|$)|gpt-5)|codex/i.test(upstreamModel);
  let omitMaxOutputTokens = false;
  const endpoints = [`${origin}/v1/responses`, `${origin}/responses`];

  for (let attempt = 0; attempt < 3; attempt++) {
    let shouldRetry = false;
    for (const endpoint of endpoints) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(
          buildResponsesPayload(upstreamModel, inputMessages, {
            ...opts,
            omitTemperature,
            omitMaxOutputTokens,
          })
        ),
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      const raw = await res.text().catch(() => "");
      if (isWafHtmlBody(ct, raw)) {
        throw new Error(
          "AgentRouter's edge WAF challenged this browser request. Open agentrouter.org once in a browser tab, then retry."
        );
      }
      if (res.status === 404 && endpoint !== `${origin}/responses`) {
        continue;
      }
      if (!res.ok) {
        if (isUnauthorizedClientError(raw)) {
          throw new ClientHeaderRejectedError(extractApiErrorMsg(raw, res.status));
        }
        if (res.status === 400 && /temperature/i.test(raw) && !omitTemperature) {
          omitTemperature = true;
          shouldRetry = true;
          break;
        }
        if (res.status === 400 && /max_output_tokens/i.test(raw) && !omitMaxOutputTokens) {
          omitMaxOutputTokens = true;
          shouldRetry = true;
          break;
        }
        if (res.status === 404 || res.status === 405) {
          throw new EndpointUnsupportedError(`HTTP ${res.status}: ${extractApiErrorMsg(raw, res.status)}`);
        }
        throw new Error(`AgentRouter HTTP ${res.status}: ${extractApiErrorMsg(raw, res.status)}`);
      }
      const data = parseJsonSafe(raw);
      if (data?.error) {
        const errMsg = extractApiErrorMsg(raw, res.status || 502);
        if (/temperature/i.test(errMsg) && !omitTemperature) {
          omitTemperature = true;
          shouldRetry = true;
          break;
        }
        if (/max_output_tokens/i.test(errMsg) && !omitMaxOutputTokens) {
          omitMaxOutputTokens = true;
          shouldRetry = true;
          break;
        }
        throw new Error(`AgentRouter error: ${errMsg}`);
      }
      const rawText = data ? extractResponsesApiText(data) : extractSseTextBrowser(raw);
      if (!rawText.trim()) throw new Error(`AgentRouter '${upstreamModel}' returned an empty response.`);
      return {
        text: stripThinkBlocks(rawText) || rawText.trim(),
        rawText,
        protocol: "openai",
      };
    }
    if (!shouldRetry) break;
  }
  throw new Error("AgentRouter OpenAI Responses request failed.");
}

export async function executeAgentRouterInBrowser(params: {
  model: string;
  prompt?: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  apiKey?: string;
  baseUrl?: string;
}): Promise<{ text: string; rawText: string; modelUsed: string; protocol: "openai" | "anthropic" }> {
  const apiKey = sanitizeAgentRouterApiKey(params.apiKey) || getStoredAgentRouterKey();
  if (!apiKey) {
    throw new Error("AgentRouter API key is missing. Verify your key in Settings -> LLM API Keys.");
  }

  const origin = normalizeAgentRouterOrigin(params.baseUrl || getStoredAgentRouterBaseUrl());
  const rawModel = String(params.model || "").trim();
  const caps = getStoredAgentRouterCaps();
  const defaultFallbackModel =
    caps?.origin === origin && caps.liveModels.length > 0
      ? caps.liveModels[0]
      : "claude-3-5-sonnet-20241022";
  const upstreamModel =
    !rawModel || rawModel.toLowerCase() === "agentrouter"
      ? defaultFallbackModel
      : rawModel.replace(/^agentrouter[:/]/i, "").trim() || defaultFallbackModel;

  const isClaude = upstreamModel.toLowerCase().includes("claude");
  const isCodexStyle = /codex|gpt-5/i.test(upstreamModel);
  const preferResponses =
    isCodexStyle ||
    Boolean(caps && caps.origin === origin && caps.responsesApi && !caps.chatCompletions);

  const inputMessages =
    Array.isArray(params.messages) && params.messages.length > 0
      ? params.messages
      : [{ role: "user", content: params.prompt || "Hello" }];

  const opts = {
    temperature: params.temperature,
    maxTokens: params.maxTokens,
    jsonMode: params.jsonMode,
  };

  type Runner = () => Promise<{ text: string; rawText: string; protocol: "openai" | "anthropic" }>;
  const runners: Runner[] = isClaude
    ? [
        () => callAnthropicMessagesBrowser(origin, apiKey, upstreamModel, inputMessages, opts),
        () => callOpenAIChatBrowser(origin, apiKey, upstreamModel, inputMessages, opts),
        () => callOpenAIResponsesBrowser(origin, apiKey, upstreamModel, inputMessages, opts),
      ]
    : preferResponses
      ? [
          () => callOpenAIResponsesBrowser(origin, apiKey, upstreamModel, inputMessages, opts),
          () => callOpenAIChatBrowser(origin, apiKey, upstreamModel, inputMessages, opts),
        ]
      : [
          () => callOpenAIChatBrowser(origin, apiKey, upstreamModel, inputMessages, opts),
          () => callOpenAIResponsesBrowser(origin, apiKey, upstreamModel, inputMessages, opts),
        ];

  let lastErr: any = null;
  let sawUnauthorizedClient = false;

  for (const run of runners) {
    try {
      const out = await run();
      return {
        ...out,
        modelUsed: upstreamModel,
      };
    } catch (err: any) {
      lastErr = err;
      if (err instanceof ClientHeaderRejectedError) {
        sawUnauthorizedClient = true;
        continue;
      }
      if (err instanceof EndpointUnsupportedError) {
        continue;
      }
      throw err;
    }
  }

  if (sawUnauthorizedClient) {
    throw new Error(
      "AgentRouter rejected direct browser headers ('unauthorized client detected'). Open Settings → LLM API Keys → AgentRouter to deploy/paste the 15-line Cloudflare Worker CLI-header relay URL."
    );
  }

  throw lastErr instanceof Error ? lastErr : new Error("AgentRouter browser request failed.");
}

