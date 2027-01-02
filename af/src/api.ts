import type {
  DesignAvailableModel,
  DesignDocument,
  DesignKitId,
  DesignNode,
  DesignPage,
  DesignVariables,
  DesignViewport,
  ProjectDesignScanResult,
} from "./shared/figmaTypes";
import type { DesignCorpusEntry, DesignIntegrityAudit } from "./utils/figmaLayoutEngine";
import {
  executeAgentRouterInBrowser,
  getStoredAgentRouterBaseUrl,
  getStoredAgentRouterKey,
  getStoredAgentRouterLiveModels,
  normalizeAgentRouterOrigin,
  sanitizeAgentRouterApiKey,
  verifyAgentRouterInBrowser,
} from "./utils/agentRouterClient";
import type {
  ModelSystemPromptEntry,
  ModelSystemPromptMap,
} from "./shared/modelPromptTypes";
import type { LocalHfModelInfo } from "./shared/localModelsTypes";
import type { AppActionReceipt, ChatClientEffect } from "./shared/selfControlTypes";

export interface ChatMessage {
  role: string;
  content: string;
  actionReceipts?: AppActionReceipt[];
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface BrainstormMessage {
  a: string;
  kind: string;
  text: string;
}

export interface BrainstormIdea {
  id?: string;
  title: string;
  desc?: string;
  mechanism?: string;
  advantage?: string;
  firstStep?: string;
  chained_task_eligible?: boolean;
  chainedRoadmap?: Array<{
    stepNumber?: number;
    action?: string;
    keyOutput?: string;
    potentialRisk?: string;
  }>;
  bucket?: "quick_wins" | "moonshots" | "unconventional" | "ai_first";
  bucketLabel?: string;
  impactScore?: number;
  effortScore?: number;
  costSpeedRating?: string;
  technique?: string;
  by?: string[];
}

export interface BrainstormBucket {
  id: "quick_wins" | "moonshots" | "unconventional" | "ai_first";
  label: string;
  description: string;
  ideas: BrainstormIdea[];
}

export interface ProblemPerspective {
  label: string;
  reframing: string;
}

export interface ValidationStep {
  task: string;
  timeframe: string;
  method: string;
}

export interface BrainstormEngineResult {
  topic: string;
  technique: string;
  model: string;
  unchained?: boolean;
  phase1_problemDeconstruction: {
    coreChallenge: string;
    perspectives: ProblemPerspective[];
    underlyingConstraints: string[];
    missingVariables: string[];
  };
  phase2_ideaGeneration: {
    buckets: BrainstormBucket[];
    totalIdeas: number;
  };
  phase3_matrix: {
    quadrants: {
      quickWinsCount: number;
      strategicBetsCount: number;
      fillInsCount: number;
      reconsiderCount: number;
    };
    summary: string;
  };
  phase4_convergence: {
    recommendedStartingPoint: {
      title: string;
      reason: string;
      ideaId?: string;
    };
    actionableNextSteps: ValidationStep[];
    probingQuestions: string[];
  };
  messages: BrainstormMessage[];
  ideas: BrainstormIdea[];
}

export interface TaskItem {
  id: string | number;
  emoji: string;
  name: string;
  when: string;
  status: string;
}

export interface ClawFile {
  name: string;
  size: string;
  source: string;
  isApk?: boolean;
  isBinary?: boolean;
  isArchive?: boolean;
}

class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/** Shared JSON HTTP helper. */
async function requestJson<T = any>(url: string, init?: RequestInit, fallbackMsg?: string): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any = {};
  let parsedJsonOk = !text.trim();
  if (text.trim()) {
    try {
      data = JSON.parse(text);
      parsedJsonOk = true;
    } catch {
      data = {};
      parsedJsonOk = false;
    }
  }
  if (!res.ok) {
    const detail = data?.error || data?.message;
    if (detail) {
      throw new ApiError(typeof detail === "string" ? detail : JSON.stringify(detail), res.status, data);
    }
    if (fallbackMsg) {
      throw new ApiError(`${fallbackMsg} (HTTP ${res.status})`, res.status, data);
    }
    throw new ApiError(text ? `HTTP ${res.status}: ${text.slice(0, 300)}` : `HTTP ${res.status}`, res.status, data);
  }
  if (!parsedJsonOk) {
    if (res.ok) {
      return {
        reply: text,
        error: `Unexpected non-JSON response from ${url}: ${text.replace(/\s+/g, " ").slice(0, 140)}`,
      } as unknown as T;
    }
    throw new ApiError(
      `Unexpected non-JSON response from ${url}: ${text.replace(/\s+/g, " ").slice(0, 140)}`,
      res.status,
      { raw: text.slice(0, 300) }
    );
  }
  return data as T;
}

function jsonPost(body?: unknown): RequestInit {
  return body === undefined
    ? { method: "POST" }
    : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      };
}

/** Shared JSON helper with fallback object for background polling endpoints. */
async function safeJson<T>(url: string, fallback: T | ((err: any) => T), init?: RequestInit): Promise<T> {
  try {
    return await requestJson<T>(url, init);
  } catch (err) {
    return typeof fallback === "function" ? (fallback as (e: any) => T)(err) : fallback;
  }
}

function xhrRawUpload<T = any>(url: string, file: File, onProgress?: (percent: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error("Invalid server response"));
        }
      } else {
        reject(new Error(`Upload failed: ${xhr.statusText || `HTTP ${xhr.status}`}`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.send(file);
  });
}

export const api = {
  async reply(
    history: ChatMessage[],
    modelId?: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): Promise<string> {
    const out = await this.replyWithActions(history, modelId, systemPrompt, signal);
    return out.reply;
  },

  async replyWithActions(
    history: ChatMessage[],
    modelId?: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): Promise<{
    reply: string;
    actionReceipts?: AppActionReceipt[];
    clientEffects?: ChatClientEffect[];
  }> {
    const cleanSystem = typeof systemPrompt === "string" ? systemPrompt.trim() : "";
    const isAr =
      typeof modelId === "string" &&
      (modelId === "agentrouter" ||
        modelId.startsWith("agentrouter:") ||
        modelId.startsWith("agentrouter/"));
    if (signal?.aborted) {
      const abortErr = new Error("Reply cancelled");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (isAr) {
      const customOrigin = getStoredAgentRouterBaseUrl();
      const storedKey = getStoredAgentRouterKey();
      if (storedKey && customOrigin !== "https://agentrouter.org") {
        try {
          const browserMessages = cleanSystem
            ? [
                { role: "system", content: cleanSystem },
                ...history.filter((m) => m.role !== "system"),
              ]
            : history;
          const browserReply = await executeAgentRouterInBrowser({
            model: modelId,
            messages: browserMessages,
            apiKey: storedKey,
            baseUrl: customOrigin,
          });
          return { reply: browserReply.text };
        } catch (browserErr: any) {
          if (signal?.aborted || browserErr?.name === "AbortError") {
            throw browserErr;
          }
          const msg = String(browserErr?.message || "");
          const isCorsOrClientErr =
            browserErr instanceof TypeError ||
            /failed to fetch|networkerror|load failed|unauthorized client|waf/i.test(msg);
          if (!isCorsOrClientErr) {
            throw browserErr;
          }
          // Fall through to server /api/chat/reply if browser CORS/client check blocks relay
        }
      }
    }
    try {
      const data = await requestJson<{
        reply?: string;
        actionReceipts?: AppActionReceipt[];
        clientEffects?: ChatClientEffect[];
        wafBlocked?: boolean;
        error?: string;
      }>(
        "/api/chat/reply",
        {
          ...jsonPost({
            history,
            model: modelId,
            ...(cleanSystem ? { systemPrompt: cleanSystem } : {}),
          }),
          signal,
        },
        "Request failed"
      );
      if (signal?.aborted) {
        const abortErr = new Error("Reply cancelled");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      if (isAr && data?.wafBlocked) {
        const key = getStoredAgentRouterKey();
        if (key) {
          const browserMessages = cleanSystem
            ? [
                { role: "system", content: cleanSystem },
                ...history.filter((m) => m.role !== "system"),
              ]
            : history;
          const browserReply = await executeAgentRouterInBrowser({
            model: modelId,
            messages: browserMessages,
            apiKey: key,
            baseUrl: getStoredAgentRouterBaseUrl(),
          });
          return { reply: browserReply.text };
        }
        throw new Error(data.error || "AgentRouter API key is missing.");
      }
      const text = typeof data?.reply === "string" ? data.reply.trim() : "";
      if (!text) throw new Error("The model returned an empty reply.");
      return {
        reply: text,
        actionReceipts: Array.isArray(data?.actionReceipts) ? data.actionReceipts : undefined,
        clientEffects: Array.isArray(data?.clientEffects) ? data.clientEffects : undefined,
      };
    } catch (err: any) {
      if (signal?.aborted || err?.name === "AbortError") {
        throw err;
      }
      if (isAr && (err?.data?.wafBlocked || err?.status === 403 || err?.status === 502 || err?.status === 503)) {
        const key = getStoredAgentRouterKey();
        if (key) {
          const browserMessages = cleanSystem
            ? [
                { role: "system", content: cleanSystem },
                ...history.filter((m) => m.role !== "system"),
              ]
            : history;
          const browserReply = await executeAgentRouterInBrowser({
            model: modelId,
            messages: browserMessages,
            apiKey: key,
            baseUrl: getStoredAgentRouterBaseUrl(),
          });
          return { reply: browserReply.text };
        }
      }
      throw err;
    }
  },

  async generateResearchPlan(query: string, category?: string, model?: string): Promise<string[]> {
    const data = await requestJson<{ plan?: string[] }>("/api/research/plan", jsonPost({ query, category, model }));
    if (!Array.isArray(data.plan) || data.plan.length === 0) {
      throw new Error("Research planner did not return any steps.");
    }
    return data.plan;
  },

  startDeepResearch(params: {
    query: string;
    category?: string;
    search_provider?: string;
    max_rounds?: number;
    sub_questions?: string[];
    model?: string;
  }): Promise<any> {
    return requestJson("/api/research/start", jsonPost(params));
  },

  getResearchResult(id: string): Promise<any> {
    return requestJson(`/api/research/result-peek/${id}`, jsonPost());
  },

  async getResearchLibrary(search?: string, sort = "recent"): Promise<any[]> {
    const q = search ? `&search=${encodeURIComponent(search)}` : "";
    const data = await requestJson<{ research?: any[] }>(`/api/research/library?sort=${sort}${q}`);
    return data.research || [];
  },

  cancelResearch(id: string): Promise<any> {
    return requestJson(`/api/research/cancel/${id}`, jsonPost());
  },

  brainstorm(
    topic: string,
    options?: { technique?: string; model?: string; unchained?: boolean }
  ): Promise<BrainstormEngineResult> {
    return requestJson<BrainstormEngineResult>(
      "/api/brainstorm",
      jsonPost({
        topic,
        technique: options?.technique || "multi_lens",
        model: options?.model || "gemini-4-hydrogen",
        unchained: Boolean(options?.unchained),
      }),
      "Brainstorm failed"
    );
  },

  async getSelfImprovement(): Promise<{ version: string; patches: any[]; latest: any }> {
    return safeJson("/api/self-improvement/patches", { version: "v2.0.0", patches: [], latest: null });
  },

  authenticateConnector(
    name: string,
    active: boolean,
    authType?: string,
    credentials?: Record<string, string>
  ) {
    return requestJson("/api/connectors/auth", jsonPost({ name, active, authType, credentials }), `Failed to update ${name}`);
  },

  createTask(task: Omit<TaskItem, "id">): Promise<TaskItem> {
    return requestJson<TaskItem>("/api/tasks", jsonPost(task));
  },

  async deleteTask(id: string | number) {
    const data = await requestJson<{ id: string | number }>(`/api/tasks/${id}`, { method: "DELETE" });
    return data.id;
  },

  async scanSources(): Promise<ClawFile[]> {
    const data = await requestJson<ClawFile[]>("/api/claw/scan");
    return Array.isArray(data) ? data : [];
  },

  getClawFile(path: string): Promise<{ path: string; content: string }> {
    return requestJson(`/api/claw/file?path=${encodeURIComponent(path)}`);
  },

  uploadClawStream(
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<{ success: boolean; name: string; size: string; isApk?: boolean; summary?: string; message?: string }> {
    return xhrRawUpload(`/api/claw/upload-stream?filename=${encodeURIComponent(file.name)}`, file, onProgress);
  },

  analyzeGhidra(path: string): Promise<{ success: boolean; jobId: string }> {
    return requestJson("/api/claw/ghidra-analyze", jsonPost({ path }));
  },

  getGhidraStatus(jobId: string): Promise<{ id: string; status: string; progress: number; result?: string; error?: string }> {
    return requestJson(`/api/claw/ghidra-status/${jobId}`);
  },

  getEngineStatus(): Promise<any> {
    return safeJson("/api/engine/status", {
      cacheSize: 0,
      totalRequests: 0,
      cacheHits: 0,
      hitRate: "0%",
      rateLimitsHit: 0,
      proxyHealth: "Unavailable",
      proxyPool: [],
      error: true,
    });
  },

  rotateIdentity(): Promise<any> {
    return safeJson("/api/engine/rotate-identity", { success: false, message: "Could not hop identity" }, jsonPost());
  },

  addProxy(url: string): Promise<any> {
    return safeJson("/api/engine/proxies", (err) => ({ success: false, message: err?.message || "Could not add proxy" }), jsonPost({ url }));
  },

  getLlmProviders(): Promise<any[]> {
    return safeJson("/api/llm/providers", []);
  },

  async testLlmProvider(providerId: string, apiKey: string, customBaseUrl?: string): Promise<any> {
    const effectiveKey =
      providerId === "agentrouter" ? sanitizeAgentRouterApiKey(apiKey) : String(apiKey || "").trim();
    if (providerId === "agentrouter" && !effectiveKey) {
      return {
        success: false,
        providerId: "agentrouter",
        name: "AgentRouter",
        message: "API Key is required to test connection.",
      };
    }
    const rawRelayInput = providerId === "agentrouter" ? String(customBaseUrl ?? "").trim() : "";
    if (providerId === "agentrouter" && rawRelayInput) {
      const hasSpaces = /\s/.test(rawRelayInput);
      const candidateScheme = /^https?:\/\//i.test(rawRelayInput)
        ? rawRelayInput
        : /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i.test(rawRelayInput)
          ? `http://${rawRelayInput}`
          : `https://${rawRelayInput}`;
      try {
        if (hasSpaces) throw new Error("bad url");
        const u = new URL(candidateScheme);
        const host = u.hostname.toLowerCase();
        const isLocalHost = host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "[::1]";
        if ((u.protocol !== "http:" && u.protocol !== "https:") || !host || (!isLocalHost && !host.includes("."))) {
          throw new Error("bad url");
        }
      } catch {
        return {
          success: false,
          providerId: "agentrouter",
          name: "AgentRouter",
          message: `Invalid CLI relay URL "${rawRelayInput}". Enter a full URL like https://your-relay.workers.dev or http://localhost:8787.`,
        };
      }
    }

    const effectiveArOrigin =
      providerId === "agentrouter"
        ? normalizeAgentRouterOrigin(rawRelayInput || getStoredAgentRouterBaseUrl())
        : "https://agentrouter.org";
    const isCustomRelay = providerId === "agentrouter" && effectiveArOrigin !== "https://agentrouter.org";
    const isLocalLoopbackRelay =
      isCustomRelay && /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i.test(effectiveArOrigin);
    const isRemoteHttpsPage =
      typeof window !== "undefined" &&
      window.location.protocol === "https:" &&
      !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);

    const normalizeMsg = (res: any, fallback: string) =>
      String(res?.message || res?.error || fallback).trim() || fallback;

    if (isCustomRelay) {
      if (isLocalLoopbackRelay && isRemoteHttpsPage && /^https:\/\//i.test(effectiveArOrigin)) {
        return {
          success: false,
          providerId: "agentrouter",
          name: "AgentRouter",
          requiresCliProxy: true,
          message: `127.0.0.1 / localhost is private to your phone (changing http:// to https:// on 127.0.0.1 won't connect). Run a Termux tunnel below and paste its public domain URL (e.g. https://...trycloudflare.com or https://...loca.lt), or use the Cloudflare Worker tab.`,
          customBaseUrl: effectiveArOrigin,
        };
      }

      let browserResult: any = null;
      // 1. Try in-browser verification against the relay
      try {
        browserResult = await verifyAgentRouterInBrowser(effectiveKey, effectiveArOrigin);
        if (browserResult.success) {
          await safeJson(
            "/api/llm/sync-key",
            { success: false },
            jsonPost({ providerId: "agentrouter", apiKey: effectiveKey, customBaseUrl: effectiveArOrigin })
          );
          return { ...browserResult, customBaseUrl: effectiveArOrigin };
        }
      } catch (bErr: any) {
        browserResult = {
          success: false,
          providerId: "agentrouter",
          name: "AgentRouter",
          message: bErr?.message || `Failed to verify relay at ${effectiveArOrigin}.`,
        };
      }

      const browserIsCorsFail = /failed to fetch|networkerror|load failed/i.test(
        String(browserResult?.message || "")
      );
      if (isLocalLoopbackRelay && isRemoteHttpsPage && browserIsCorsFail) {
        return {
          success: false,
          providerId: "agentrouter",
          name: "AgentRouter",
          requiresCliProxy: true,
          message: `Browser blocks local ${effectiveArOrigin} from HTTPS. Keep your relay running in Termux, run Option 1 or 2 below in Termux, and paste its public domain URL (e.g. https://...trycloudflare.com — NOT 127.0.0.1), or use the Cloudflare Worker tab.`,
          customBaseUrl: effectiveArOrigin,
        };
      }

      // 2. Try server verification (handles relays without CORS or relays expecting server User-Agent)
      try {
        const serverResult = await requestJson<any>(
          "/api/llm/test-provider",
          jsonPost({ providerId: "agentrouter", apiKey: effectiveKey, customBaseUrl: effectiveArOrigin })
        );
        if (serverResult?.success) {
          await safeJson(
            "/api/llm/sync-key",
            { success: false },
            jsonPost({ providerId: "agentrouter", apiKey: effectiveKey, customBaseUrl: effectiveArOrigin })
          );
          return { ...serverResult, customBaseUrl: effectiveArOrigin };
        }
        if (browserResult?.requiresCliProxy || (browserResult?.liveModels && browserResult.liveModels.length > 0)) {
          return {
            ...browserResult,
            message: normalizeMsg(browserResult, `Relay '${effectiveArOrigin}' requires CLI headers.`),
            customBaseUrl: effectiveArOrigin,
          };
        }
        const srvMsg = serverResult?.message || serverResult?.error;
        if (srvMsg && (browserIsCorsFail || !/fetch failed|ECONNREFUSED|ENOTFOUND/i.test(String(srvMsg)))) {
          return {
            ...serverResult,
            success: false,
            message: String(srvMsg),
            customBaseUrl: effectiveArOrigin,
          };
        }
        if (browserResult?.message && !browserIsCorsFail) {
          return { ...browserResult, customBaseUrl: effectiveArOrigin };
        }
        return {
          ...(serverResult || {}),
          success: false,
          providerId: "agentrouter",
          name: "AgentRouter",
          message:
            srvMsg ||
            browserResult?.message ||
            `Could not verify AgentRouter via relay ${effectiveArOrigin}.`,
          customBaseUrl: effectiveArOrigin,
        };
      } catch (err: any) {
        const browserIsCorsFail = /failed to fetch|networkerror|load failed/i.test(
          String(browserResult?.message || "")
        );
        if (err?.status !== 401 && browserResult?.message && !browserIsCorsFail) {
          return { ...browserResult, customBaseUrl: effectiveArOrigin };
        }
        const localHttpsFail = Boolean(isLocalLoopbackRelay && isRemoteHttpsPage && browserIsCorsFail);
        const localHttpsHint = localHttpsFail
          ? `Browser blocks direct access to ${effectiveArOrigin} from HTTPS, and the cloud server cannot reach your phone's localhost. Run a Termux tunnel below and paste its https:// URL, or use the Cloudflare Worker tab.`
          : "";
        return {
          success: false,
          providerId: "agentrouter",
          name: "AgentRouter",
          requiresCliProxy:
            err?.status === 401
              ? false
              : Boolean(localHttpsFail || err?.data?.requiresCliProxy || browserResult?.requiresCliProxy),
          wafChallengeUrl: err?.data?.wafChallengeUrl || browserResult?.wafChallengeUrl,
          message:
            localHttpsHint ||
            err?.message ||
            err?.data?.error ||
            browserResult?.message ||
            `Failed to connect to relay at ${effectiveArOrigin}.`,
          customBaseUrl: effectiveArOrigin,
        };
      }
    }

    try {
      const res = await requestJson<any>(
        "/api/llm/test-provider",
        jsonPost({ providerId, apiKey: effectiveKey, customBaseUrl: effectiveArOrigin })
      );
      if (providerId === "agentrouter" && res?.wafBlocked) {
        const browserResult = await verifyAgentRouterInBrowser(effectiveKey, effectiveArOrigin);
        if (browserResult.success) {
          await safeJson(
            "/api/llm/sync-key",
            { success: false },
            jsonPost({ providerId: "agentrouter", apiKey: effectiveKey, customBaseUrl: effectiveArOrigin })
          );
        }
        return {
          ...browserResult,
          message: normalizeMsg(browserResult, "AgentRouter verification failed."),
        };
      }
      if (!res?.success && !res?.message) {
        return {
          ...(res || {}),
          success: false,
          message: normalizeMsg(res, "Verification returned an empty response from server."),
        };
      }
      return res;
    } catch (err: any) {
      if (providerId === "agentrouter" && (err?.data?.wafBlocked || err?.status === 403)) {
        const browserResult = await verifyAgentRouterInBrowser(effectiveKey, effectiveArOrigin);
        if (browserResult.success) {
          await safeJson(
            "/api/llm/sync-key",
            { success: false },
            jsonPost({ providerId: "agentrouter", apiKey: effectiveKey, customBaseUrl: effectiveArOrigin })
          );
        }
        return {
          ...browserResult,
          message: normalizeMsg(browserResult, "AgentRouter verification failed."),
        };
      }
      return {
        success: false,
        message: err?.message || err?.data?.error || "Failed to connect to provider API.",
      };
    }
  },

  syncLlmProviderKey(providerId: string, apiKey: string, customBaseUrl?: string): Promise<{ success: boolean }> {
    const cleanKey = providerId === "agentrouter" ? sanitizeAgentRouterApiKey(apiKey) : apiKey;
    return safeJson("/api/llm/sync-key", { success: false }, jsonPost({ providerId, apiKey: cleanKey, customBaseUrl }));
  },

  clearLlmProviderKey(providerId: string): Promise<{ success: boolean }> {
    return safeJson("/api/llm/clear-key", { success: false }, jsonPost({ providerId }));
  },

  deleteCustomLlmProvider(providerId: string): Promise<{ success: boolean; error?: string }> {
    return safeJson(
      `/api/llm/providers/custom/${encodeURIComponent(providerId)}`,
      { success: false },
      { method: "DELETE" }
    );
  },

  getModelSystemPrompts(): Promise<{
    success: boolean;
    prompts: ModelSystemPromptMap;
    defaultChatPrompt?: string;
  }> {
    return safeJson("/api/llm/system-prompts", { success: false, prompts: {} });
  },

  saveModelSystemPrompt(input: {
    modelId: string;
    systemPrompt: string;
    enabled?: boolean;
    jailbreakEnabled?: boolean;
    provider?: string;
    label?: string;
  }): Promise<{
    success: boolean;
    entry?: ModelSystemPromptEntry;
    prompts?: ModelSystemPromptMap;
    error?: string;
  }> {
    return requestJson("/api/llm/system-prompts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  },

  deleteModelSystemPrompt(modelId: string): Promise<{
    success: boolean;
    deleted?: boolean;
    prompts?: ModelSystemPromptMap;
  }> {
    return requestJson("/api/llm/system-prompts/delete", jsonPost({ modelId }));
  },

  syncModelSystemPrompts(entries: ModelSystemPromptEntry[]): Promise<{
    success: boolean;
    prompts?: ModelSystemPromptMap;
  }> {
    return safeJson("/api/llm/system-prompts/sync", { success: false }, jsonPost({ entries }));
  },

  async testModelSystemPrompt(params: {
    modelId: string;
    systemPrompt?: string;
    jailbreakEnabled?: boolean;
    prompt?: string;
  }): Promise<{
    success: boolean;
    model?: string;
    modelUsed?: string;
    protocol?: string;
    source?: string;
    via?: "browser" | "server";
    latencyMs?: number;
    text?: string;
    error?: string;
  }> {
    const cleanModel = String(params.modelId || "gemini-4-hydrogen").replace(/^provider:/, "");
    const isAr =
      cleanModel === "agentrouter" ||
      cleanModel.startsWith("agentrouter:") ||
      cleanModel.startsWith("agentrouter/");
    const startedAt = Date.now();
    try {
      const res = await requestJson<any>(
        "/api/llm/system-prompts/test",
        jsonPost({
          modelId: params.modelId,
          systemPrompt: params.systemPrompt,
          jailbreakEnabled: params.jailbreakEnabled,
          prompt: params.prompt,
        }),
      );
      if (isAr && res?.wafBlocked) {
        const key = getStoredAgentRouterKey();
        if (key) {
          const out = await executeAgentRouterInBrowser({
            model: cleanModel === "agentrouter" ? "agentrouter:claude-sonnet-4-5-20250929" : cleanModel,
            messages: [
              ...(params.systemPrompt?.trim()
                ? [{ role: "system", content: params.systemPrompt.trim() }]
                : []),
              {
                role: "user",
                content:
                  params.prompt?.trim() ||
                  "Briefly introduce yourself in one or two sentences following your system instructions.",
              },
            ],
            maxTokens: 240,
            apiKey: key,
            baseUrl: getStoredAgentRouterBaseUrl(),
          });
          return {
            success: true,
            model: cleanModel,
            modelUsed: out.modelUsed,
            protocol: out.protocol,
            source: "override",
            via: "browser",
            latencyMs: Date.now() - startedAt,
            text: out.text,
          };
        }
      }
      return {
        ...res,
        via: "server",
      };
    } catch (err: any) {
      return {
        success: false,
        model: cleanModel,
        via: "server",
        latencyMs: Date.now() - startedAt,
        error: err?.data?.error || err?.message || "Live system prompt test failed.",
      };
    }
  },

  getAgentRouterModels(): Promise<{
    configured: boolean;
    baseUrl: string;
    openaiBaseUrl: string;
    anthropicBaseUrl: string;
    models: string[];
  }> {
    return safeJson("/api/agentrouter/models", {
      configured: false,
      baseUrl: "https://agentrouter.org",
      openaiBaseUrl: "https://agentrouter.org/v1",
      anthropicBaseUrl: "https://agentrouter.org",
      models: [],
    });
  },

  async testAgentRouterModel(params: {
    model: string;
    prompt?: string;
    apiKey?: string;
    customBaseUrl?: string;
    systemPrompt?: string;
  }): Promise<{
    success: boolean;
    model: string;
    modelUsed?: string;
    protocol?: "openai" | "anthropic";
    via?: "browser" | "server";
    latencyMs: number;
    text?: string;
    error?: string;
  }> {
    const cleanKey = sanitizeAgentRouterApiKey(params.apiKey) || getStoredAgentRouterKey();
    const effectiveOrigin = normalizeAgentRouterOrigin(
      params.customBaseUrl || getStoredAgentRouterBaseUrl()
    );
    const cleanPrompt =
      String(params.prompt || "").trim() || "Reply with OK and identify your model name.";
    const cleanSystem = typeof params.systemPrompt === "string" ? params.systemPrompt.trim() : "";
    const isCustomRelay = effectiveOrigin !== "https://agentrouter.org";
    const startedAt = Date.now();

    const tryBrowser = async () => {
      if (!cleanKey) {
        throw new Error("Enter an AgentRouter API key first.");
      }
      const out = await executeAgentRouterInBrowser({
        model: params.model,
        prompt: cleanPrompt,
        messages: [
          ...(cleanSystem ? [{ role: "system", content: cleanSystem }] : []),
          { role: "user", content: cleanPrompt },
        ],
        maxTokens: 160,
        apiKey: cleanKey,
        baseUrl: effectiveOrigin,
      });
      return {
        success: true,
        model: params.model,
        modelUsed: out.modelUsed,
        protocol: out.protocol,
        via: "browser" as const,
        latencyMs: Date.now() - startedAt,
        text: out.text,
      };
    };

    if (isCustomRelay && cleanKey) {
      let browserErrMsg = "";
      try {
        return await tryBrowser();
      } catch (err: any) {
        browserErrMsg = String(err?.message || "Browser request failed");
        const isLocalLoopback = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i.test(
          effectiveOrigin
        );
        const isRemoteHttps =
          typeof window !== "undefined" &&
          window.location.protocol === "https:" &&
          !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);
        const isBrowserBlocked = /failed to fetch|networkerror|load failed/i.test(browserErrMsg);
        if (isLocalLoopback && isRemoteHttps && isBrowserBlocked) {
          return {
            success: false,
            model: params.model,
            via: "browser",
            latencyMs: Date.now() - startedAt,
            error: `Browser blocks ${effectiveOrigin} from HTTPS. Replace it with your Termux https:// tunnel URL or a Cloudflare Worker URL.`,
          };
        }
        const isNetOrClientErr =
          err instanceof TypeError ||
          /failed to fetch|networkerror|load failed|unauthorized client|waf/i.test(browserErrMsg);
        if (!isNetOrClientErr) {
          return {
            success: false,
            model: params.model,
            via: "browser",
            latencyMs: Date.now() - startedAt,
            error: browserErrMsg,
          };
        }
      }

      try {
        const srv = await requestJson<any>(
          "/api/agentrouter/test-model",
          jsonPost({
            model: params.model,
            prompt: cleanPrompt,
            apiKey: cleanKey,
            customBaseUrl: effectiveOrigin,
            ...(cleanSystem ? { systemPrompt: cleanSystem } : {}),
          })
        );
        return {
          success: Boolean(srv?.success),
          model: params.model,
          modelUsed: srv?.modelUsed,
          protocol: srv?.protocol,
          via: "server",
          latencyMs: srv?.latencyMs ?? Date.now() - startedAt,
          text: srv?.text,
          error: srv?.error,
        };
      } catch (srvErr: any) {
        return {
          success: false,
          model: params.model,
          via: "server",
          latencyMs: Date.now() - startedAt,
          error:
            srvErr?.data?.error ||
            srvErr?.message ||
            browserErrMsg ||
            "AgentRouter model test failed.",
        };
      }
    }

    try {
      const srv = await requestJson<any>(
        "/api/agentrouter/test-model",
        jsonPost({
          model: params.model,
          prompt: cleanPrompt,
          apiKey: cleanKey || undefined,
          customBaseUrl: effectiveOrigin,
          ...(cleanSystem ? { systemPrompt: cleanSystem } : {}),
        })
      );
      if (srv?.wafBlocked && cleanKey) {
        return await tryBrowser();
      }
      return {
        success: Boolean(srv?.success),
        model: params.model,
        modelUsed: srv?.modelUsed,
        protocol: srv?.protocol,
        via: "server",
        latencyMs: srv?.latencyMs ?? Date.now() - startedAt,
        text: srv?.text,
        error: srv?.error,
      };
    } catch (err: any) {
      if ((err?.data?.wafBlocked || err?.status === 403 || err?.status === 502) && cleanKey) {
        try {
          return await tryBrowser();
        } catch (bErr: any) {
          return {
            success: false,
            model: params.model,
            via: "browser",
            latencyMs: Date.now() - startedAt,
            error: bErr?.message || err?.message || "AgentRouter model test failed.",
          };
        }
      }
      return {
        success: false,
        model: params.model,
        via: "server",
        latencyMs: Date.now() - startedAt,
        error: err?.data?.error || err?.message || "AgentRouter model test failed.",
      };
    }
  },

  getCopilotDeviceCode(): Promise<{
    userCode: string;
    rawUserCode?: string;
    deviceCode: string;
    verificationUri: string;
    expiresIn: number;
    interval?: number;
    message?: string;
  }> {
    return requestJson("/api/copilot/device-code", jsonPost());
  },

  verifyCopilotAuth(deviceCode?: string, token?: string): Promise<{
    success: boolean;
    connected: boolean;
    pending?: boolean;
    username: string;
    plan: string;
    modelCount: number;
    sampleModels: string[];
    message: string;
    token?: string;
  }> {
    return requestJson("/api/copilot/verify-token", jsonPost({ deviceCode, token }));
  },

  getCopilotStatus(): Promise<{ connected: boolean; username: string; plan: string; modelCount: number; sampleModels: string[] }> {
    return safeJson("/api/copilot/status", {
      connected: false,
      username: "",
      plan: "",
      modelCount: 0,
      sampleModels: [],
    });
  },

  disconnectCopilot(): Promise<{ success: boolean }> {
    return requestJson("/api/copilot/disconnect", jsonPost());
  },

  getCopilotGateway(): Promise<{
    enabled: boolean;
    apiKey: string;
    connectedUser: string;
    copilotConnected: boolean;
    totalCalls: number;
    totalTokens: number;
    activeClients: Array<{ id: string; name: string; ip: string; lastSeen: string; userAgent: string; requests: number }>;
    requestHistory: Array<{ id: string; timestamp: string; model: string; client: string; promptTokens: number; completionTokens: number; latencyMs: number; status: number }>;
    models: string[];
    endpoints: { chatCompletions: string; models: string; completions: string; embeddings: string };
  }> {
    return requestJson("/api/copilot/gateway");
  },

  regenerateCopilotGatewayKey(): Promise<{ success: boolean; apiKey: string }> {
    return requestJson("/api/copilot/gateway/regenerate-key", jsonPost());
  },

  toggleCopilotGateway(enabled: boolean): Promise<{ success: boolean; enabled: boolean }> {
    return requestJson("/api/copilot/gateway/toggle", jsonPost({ enabled }));
  },

  async testCopilotGateway(model: string, prompt: string, apiKey: string): Promise<any> {
    try {
      const startTime = performance.now();
      const res = await fetch("/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.7,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const latencyMs = Math.round(performance.now() - startTime);
      return { ok: res.ok, status: res.status, data, latencyMs };
    } catch (err: any) {
      return { ok: false, status: 500, error: err?.message || "Failed to call Copilot Gateway API" };
    }
  },

  getVenicePoolStatus(): Promise<any> {
    return safeJson("/api/venice/pool-status", {
      success: false,
      pool: [],
      totalAccounts: 0,
      activeCount: 0,
      coolingCount: 0,
      totalCompletions: 0,
    });
  },

  provisionVeniceDisposable(): Promise<any> {
    return safeJson("/api/venice/provision-disposable", (err) => ({ success: false, message: err?.message || "Failed to provision" }), jsonPost());
  },

  rotateVeniceAccount(): Promise<any> {
    return safeJson("/api/venice/rotate", (err) => ({ success: false, message: err?.message || "Failed to rotate" }), jsonPost());
  },

  clearVeniceCooldowns(): Promise<any> {
    return safeJson("/api/venice/clear-cooldowns", (err) => ({ success: false, message: err?.message || "Failed to clear cooldowns" }), jsonPost());
  },

  fillVeniceRoster(targetCount = 25): Promise<any> {
    return safeJson("/api/venice/fill-roster", (err) => ({ success: false, message: err?.message || "Failed to fill roster" }), jsonPost({ targetCount }));
  },

  addVeniceAccount(name: string, token: string): Promise<any> {
    return safeJson("/api/venice/add-account", (err) => ({ success: false, message: err?.message || "Failed to add account" }), jsonPost({ name, token }));
  },

  deleteVeniceAccount(id: string): Promise<any> {
    return safeJson("/api/venice/delete-account", (err) => ({ success: false, message: err?.message || "Failed to delete account" }), jsonPost({ id }));
  },

  callVeniceCompletion(
    model: string,
    prompt: string,
    messages?: ChatMessage[],
    temperature = 0.7,
    systemPrompt?: string
  ): Promise<any> {
    return safeJson(
      "/api/venice/completions",
      (err) => ({ success: false, text: `Error calling Venice completions: ${err?.message || "Request failed"}` }),
      jsonPost({
        model,
        prompt,
        messages,
        temperature,
        ...(systemPrompt?.trim() ? { systemPrompt: systemPrompt.trim() } : {}),
      })
    );
  },

  getSelfImprovementMissionStatus(): Promise<{ activeJob: any; history: any[] }> {
    return safeJson("/api/self-improvement/status", { activeJob: null, history: [] });
  },

  openVeniceWizard(): Promise<{ success: boolean; url?: string; message?: string }> {
    return safeJson("/api/venice-lane/wizard", (err) => ({ success: false, message: err?.message || "Could not open the wizard." }), jsonPost());
  },

  startSelfImprovementMission(brainstormRounds?: number, userPrompt?: string): Promise<any> {
    return safeJson("/api/self-improvement/start", { success: false, message: "Failed starting mission." }, jsonPost({ brainstormRounds, userPrompt }));
  },

  cancelSelfImprovementMission(): Promise<any> {
    return safeJson("/api/self-improvement/cancel", { success: false }, jsonPost());
  },

  rollbackSelfImprovementFix(jobId: string, filePath: string): Promise<any> {
    return safeJson("/api/self-improvement/rollback", (err) => ({ success: false, message: err?.message || "Rollback failed" }), jsonPost({ jobId, filePath }));
  },

  searchSelfImprovementMemory(query: string): Promise<any> {
    return safeJson(`/api/self-improvement/memory-search?q=${encodeURIComponent(query)}`, { query, total: 0, vectorResults: [] });
  },

  startContinuousBrainstorm(topic: string, mode: "Standard" | "Unchained"): Promise<any> {
    return requestJson("/api/continuous-brainstorm/start", jsonPost({ topic, mode }));
  },

  getContinuousBrainstormSession(sessionId: string): Promise<any> {
    return requestJson(`/api/continuous-brainstorm/session/${encodeURIComponent(sessionId)}`);
  },

  tickContinuousBrainstorm(sessionId: string): Promise<any> {
    return requestJson("/api/continuous-brainstorm/tick", jsonPost({ sessionId }));
  },

  stopContinuousBrainstorm(sessionId: string): Promise<any> {
    return requestJson("/api/continuous-brainstorm/stop", jsonPost({ sessionId }));
  },

  getSystemAudit(): Promise<{
    geminiConfigured: boolean;
    venicePoolCount: number;
    copilotConnected: boolean;
    copilotUsername: string;
    firestoreRulesPresent: boolean;
    agentsCount: number;
    presetsCount: number;
    activeConnectorsCount: number;
    pwaConfigured: boolean;
    gatewayEnabled: boolean;
    gatewayCalls: number;
    timestamp: string;
  }> {
    return requestJson("/api/system/audit");
  },

  getContinuousSessions(): Promise<any> {
    return safeJson("/api/continuous-brainstorm/sessions", { sessions: [] });
  },

  disassembleApk(apkName: string, model?: string): Promise<any> {
    return requestJson("/api/android-reforge/disassemble", jsonPost({ apkName, model }));
  },

  editApk(instruction: string, currentCode: string, smaliCode?: string, manifestXml?: string, model?: string): Promise<any> {
    return requestJson("/api/android-reforge/edit", jsonPost({ instruction, currentCode, smaliCode, manifestXml, model }));
  },

  rebuildApk(data: {
    apkName: string;
    jadxCode?: string;
    smaliCode?: string;
    fridaScript?: string;
    keystoreType?: "debug" | "release";
    keyAlias?: string;
    keyPassword?: string;
    v1Signing?: boolean;
    v2Signing?: boolean;
    v3Signing?: boolean;
  }): Promise<any> {
    return requestJson("/api/android-reforge/rebuild", jsonPost(data));
  },

  exportAndroidProject(appUrl?: string): Promise<any> {
    return requestJson("/api/android-reforge/export-android-project", jsonPost({ appUrl }));
  },

  signApk(data: {
    apkName: string;
    keystoreType: "debug" | "release";
    keyAlias?: string;
    keyPassword?: string;
    v1Signing?: boolean;
    v2Signing?: boolean;
    v3Signing?: boolean;
  }): Promise<any> {
    return requestJson("/api/android-reforge/sign", jsonPost(data));
  },

  uploadApk(formData: FormData): Promise<any> {
    return requestJson("/api/android-reforge/upload", { method: "POST", body: formData });
  },

  uploadApkWithProgress(
    formData: FormData,
    onProgress?: (percent: number, loaded: number, total: number) => void
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/android-reforge/upload");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100), event.loaded, event.total);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new Error("Invalid server response JSON"));
          }
        } else {
          reject(new Error(`Upload failed with status HTTP ${xhr.status}`));
        }
      };
      xhr.onerror = () => reject(new Error("Network error during APK upload"));
      xhr.send(formData);
    });
  },

  uploadApkStream(
    file: File,
    onProgress?: (percent: number, loaded: number, total: number, speedMbPerSec: number, etaSeconds: number) => void
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/android-reforge/upload-stream?filename=${encodeURIComponent(file.name)}`);
      xhr.timeout = 0;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");

      const startTime = performance.now();
      let lastTime = startTime;
      let lastLoaded = 0;
      let rollingSpeed = 0;

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || !onProgress) return;
        const now = performance.now();
        const timeDelta = (now - lastTime) / 1000;
        if (timeDelta < 0.1 && event.loaded !== event.total) return;
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        const bytesDelta = event.loaded - lastLoaded;
        const currentSpeed = bytesDelta / (1024 * 1024) / (timeDelta || 0.001);
        rollingSpeed = rollingSpeed === 0 ? currentSpeed : rollingSpeed * 0.7 + currentSpeed * 0.3;
        lastTime = now;
        lastLoaded = event.loaded;
        const remainingBytes = event.total - event.loaded;
        const speedBytes = rollingSpeed * 1024 * 1024 || 1;
        const etaSeconds = Math.max(0, Math.round(remainingBytes / speedBytes));
        onProgress(percent, event.loaded, event.total, Number(rollingSpeed.toFixed(1)), etaSeconds);
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new Error("Invalid server response JSON"));
          }
        } else {
          reject(new Error(`Stream upload failed with status HTTP ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new Error("Network error during APK stream upload"));
      xhr.send(file);
    });
  },

  uploadApkSample(filename: string): Promise<any> {
    return requestJson("/api/android-reforge/upload-sample", jsonPost({ filename }));
  },

  executeToolchain(tool: string, apkName?: string, options?: any): Promise<any> {
    return requestJson("/api/android-reforge/toolchain/execute", jsonPost({ tool, apkName, options }));
  },

  async runPipelineStage(stage: string, apkName?: string): Promise<any> {
    const body = await requestJson<any>("/api/android-reforge/pipeline/run-stage", jsonPost({ stage, apkName }));
    if (body.success === false && body.status !== "ready" && body.status !== "not-run") {
      throw new Error(body.error || body.message || "Stage did not complete.");
    }
    return body;
  },

  runAgentTask(instruction: string, apkName?: string, model?: string): Promise<any> {
    return requestJson("/api/android-reforge/agent/run-task", jsonPost({ instruction, apkName, model }));
  },

  generateAuditReport(apkName?: string, format: "markdown" | "json" = "markdown", context?: any): Promise<any> {
    return requestJson("/api/android-reforge/report/generate", jsonPost({ apkName, format, context }));
  },

  listLocalWorkspaceApks(): Promise<any> {
    return requestJson("/api/android-reforge/list-local-workspace-apks");
  },

  loadLocalWorkspaceApk(filename: string): Promise<any> {
    return requestJson("/api/android-reforge/load-local-workspace-apk", jsonPost({ filename }));
  },

  async getAvailableDesignModels(): Promise<DesignAvailableModel[]> {
    const data = await safeJson<{ models?: DesignAvailableModel[] }>("/api/design/available-models", {
      models: [],
    });
    const list: DesignAvailableModel[] = Array.isArray(data.models) ? [...data.models] : [];
    const arKey = getStoredAgentRouterKey();
    if (arKey) {
      const seen = new Set(list.map((m) => m.id));
      const fallbackArGui: DesignAvailableModel[] = [
        {
          id: "agentrouter:claude-sonnet-4-5-20250929",
          name: "AgentRouter Claude Sonnet 4.5",
          provider: "AgentRouter",
          badge: "AgentRouter · UI",
          reason: "High-craft Auto Layout hierarchy, design tokens & SVG iconography via Anthropic protocol",
        },
        {
          id: "agentrouter:claude-opus-4-5-20251101",
          name: "AgentRouter Claude Opus 4.5",
          provider: "AgentRouter",
          badge: "AgentRouter · Pro",
          reason: "Flagship multi-section product design & design system fidelity via Anthropic protocol",
        },
        {
          id: "agentrouter:deepseek-v3.2",
          name: "AgentRouter DeepSeek V3.2",
          provider: "AgentRouter",
          badge: "AgentRouter · Fast",
          reason: "Structured JSON layouts and responsive component trees via OpenAI protocol",
        },
        {
          id: "agentrouter:glm-4.6",
          name: "AgentRouter GLM 4.6",
          provider: "AgentRouter",
          badge: "AgentRouter · Code",
          reason: "Long-context UI generation & Tailwind component synthesis via OpenAI protocol",
        },
        {
          id: "agentrouter:gpt-5",
          name: "AgentRouter GPT-5",
          provider: "AgentRouter",
          badge: "AgentRouter · GPT",
          reason: "Consistent design-token binding and visual layout structure via OpenAI protocol",
        },
      ];
      for (const item of fallbackArGui) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          list.push(item);
        }
      }
      for (const liveId of getStoredAgentRouterLiveModels()) {
        const id = liveId.startsWith("agentrouter:") ? liveId : `agentrouter:${liveId}`;
        if (!seen.has(id)) {
          seen.add(id);
          const raw = id.replace(/^agentrouter:/, "");
          list.push({
            id,
            name: `AgentRouter ${raw}`,
            provider: "AgentRouter",
            badge: "AgentRouter · Live",
            reason: "Live model accessible via verified AgentRouter connection",
          });
        }
      }
    }
    return list;
  },

  scanProjectForDesign(params: {
    projectId: string;
    projectName: string;
    tasks?: Array<{ title?: string; status?: string; progress?: number }>;
    targetPath?: string;
    forceRefresh?: boolean;
  }): Promise<ProjectDesignScanResult> {
    return requestJson("/api/design/scan-project", jsonPost(params), "Project scan failed");
  },

  async generateDesignDraft(params: {
    prompt: string;
    kit?: DesignKitId;
    viewport?: DesignViewport;
    mode?: "light" | "dark";
    autoDetectKitAndMode?: boolean;
    model?: string;
    projectId?: string;
    projectName?: string;
    projectScan?: ProjectDesignScanResult | null;
    precomputedDesignJson?: unknown;
  }): Promise<{
    success: boolean;
    name: string;
    summary: string;
    kit?: DesignKitId;
    variables: DesignVariables;
    viewport: DesignViewport;
    root: DesignNode;
    pages?: DesignPage[];
    audit?: DesignIntegrityAudit;
    corpusGroundedCount?: number;
    projectId?: string;
    projectName?: string;
  }> {
    const handleBrowserDraft = async (spec: any) => {
      const key = getStoredAgentRouterKey();
      if (!key) {
        throw new Error("AgentRouter API key is missing. Verify your key in LLM Vault.");
      }
      const browserOut = await executeAgentRouterInBrowser({
        model: spec.model || params.model || "agentrouter:claude-sonnet-4-5-20250929",
        messages: [
          { role: "system", content: spec.systemInstruction },
          { role: "user", content: spec.userPrompt },
        ],
        temperature: 0.35,
        maxTokens: 8192,
        jsonMode: true,
        apiKey: key,
      });
      return requestJson<any>(
        "/api/design/generate",
        jsonPost({ ...params, precomputedDesignJson: browserOut.rawText }),
        "First Draft generation failed"
      );
    };

    try {
      const data = await requestJson<any>("/api/design/generate", jsonPost(params), "First Draft generation failed");
      if (data?.wafBlocked && data?.promptSpec && !params.precomputedDesignJson) {
        return await handleBrowserDraft(data.promptSpec);
      }
      return data;
    } catch (err: any) {
      if (err?.data?.wafBlocked && err?.data?.promptSpec && !params.precomputedDesignJson) {
        return await handleBrowserDraft(err.data.promptSpec);
      }
      throw err;
    }
  },

  implementDesignInProject(params: {
    document: DesignDocument;
    pageId?: string;
    componentName?: string;
  }): Promise<{
    success: boolean;
    componentName: string;
    filePath: string;
    barrelPath: string;
    tsxCode: string;
  }> {
    return requestJson("/api/design/implement", jsonPost(params), "Failed to implement design into project");
  },

  async editDesignWithAI(params: {
    instruction: string;
    targetNode: DesignNode;
    variables: DesignVariables;
    isRoot: boolean;
    viewport?: DesignViewport;
    model?: string;
    precomputedDesignJson?: unknown;
  }): Promise<{
    success: boolean;
    explanation: string;
    updatedVariables?: DesignVariables;
    updatedNode: DesignNode;
  }> {
    const handleBrowserEdit = async (spec: any) => {
      const key = getStoredAgentRouterKey();
      if (!key) {
        throw new Error("AgentRouter API key is missing. Verify your key in LLM Vault.");
      }
      const browserOut = await executeAgentRouterInBrowser({
        model: spec.model || params.model || "agentrouter:claude-sonnet-4-5-20250929",
        messages: [
          { role: "system", content: spec.systemInstruction },
          { role: "user", content: spec.userPrompt },
        ],
        temperature: 0.35,
        maxTokens: 8192,
        jsonMode: true,
        apiKey: key,
      });
      return requestJson<any>(
        "/api/design/edit",
        jsonPost({ ...params, precomputedDesignJson: browserOut.rawText }),
        "AI design edit failed"
      );
    };

    try {
      const data = await requestJson<any>("/api/design/edit", jsonPost(params), "AI design edit failed");
      if (data?.wafBlocked && data?.promptSpec && !params.precomputedDesignJson) {
        return await handleBrowserEdit(data.promptSpec);
      }
      return data;
    } catch (err: any) {
      if (err?.data?.wafBlocked && err?.data?.promptSpec && !params.precomputedDesignJson) {
        return await handleBrowserEdit(err.data.promptSpec);
      }
      throw err;
    }
  },

  async listDesignDocuments(): Promise<DesignDocument[]> {
    const data = await safeJson<{ documents?: DesignDocument[] }>("/api/design/documents", { documents: [] });
    return Array.isArray(data.documents) ? data.documents : [];
  },

  saveDesignDocument(document: DesignDocument): Promise<{ success: boolean; document: DesignDocument }> {
    return requestJson("/api/design/documents", jsonPost({ document }), "Failed to save design");
  },

  deleteDesignDocument(id: string): Promise<{ success: boolean; id: string }> {
    return requestJson(`/api/design/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  async listDesignCorpus(): Promise<DesignCorpusEntry[]> {
    const data = await safeJson<{ entries?: DesignCorpusEntry[] }>("/api/design/corpus", { entries: [] });
    return Array.isArray(data.entries) ? data.entries : [];
  },

  saveDesignCorpusEntry(params: {
    title: string;
    prompt: string;
    root: DesignNode;
    variables: DesignVariables;
    kit?: DesignKitId;
    viewport?: DesignViewport;
  }): Promise<{ success: boolean; entry: DesignCorpusEntry; entries: DesignCorpusEntry[] }> {
    return requestJson("/api/design/corpus", jsonPost(params), "Failed to save to design corpus");
  },

  deleteDesignCorpusEntry(id: string): Promise<{ success: boolean; id: string; entries: DesignCorpusEntry[] }> {
    return requestJson(`/api/design/corpus/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  getLocalHfModels(query?: string, limit = 18): Promise<{
    success: boolean;
    cached?: boolean;
    query: string;
    fetchedAt: string;
    liveCount: number;
    warning?: string;
    models: LocalHfModelInfo[];
  }> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (query && query.trim()) params.set("q", query.trim());
    return requestJson(`/api/hf/local-models?${params.toString()}`);
  },

  getManusPoolStatus(): Promise<any> {
    return safeJson("/api/manus/pool-status", {
      success: false,
      pool: [],
      activeAccount: null,
      totalAccounts: 0,
      enabledCount: 0,
      activeCount: 0,
      coolingCount: 0,
      inFlightTotal: 0,
      totalCompletions: 0,
    });
  },

  addManusAccounts(payload: {
    label?: string;
    apiKey?: string;
    apiKeys?: Array<string | { label?: string; apiKey: string }>;
    verify?: boolean | "offline_ok";
  }): Promise<any> {
    return safeJson(
      "/api/manus/accounts",
      (err) => ({ success: false, message: err?.message || "Failed to add Manus account(s)" }),
      jsonPost(payload)
    );
  },

  updateManusAccount(id: string, updates: { enabled?: boolean; label?: string; resetStatus?: boolean }): Promise<any> {
    return safeJson(
      `/api/manus/accounts/${encodeURIComponent(id)}`,
      (err) => ({ success: false, message: err?.message || "Failed to update Manus account" }),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      }
    );
  },

  deleteManusAccount(id: string): Promise<any> {
    return safeJson(
      `/api/manus/accounts/${encodeURIComponent(id)}`,
      (err) => ({ success: false, message: err?.message || "Failed to remove Manus account" }),
      { method: "DELETE" }
    );
  },

  rotateManusAccount(): Promise<any> {
    return safeJson(
      "/api/manus/rotate",
      (err) => ({ success: false, message: err?.message || "Failed to rotate Manus account" }),
      jsonPost()
    );
  },

  clearManusCooldowns(): Promise<any> {
    return safeJson(
      "/api/manus/clear-cooldowns",
      (err) => ({ success: false, message: err?.message || "Failed to reset Manus cooldowns" }),
      jsonPost()
    );
  },

  callManusCompletion(params: {
    model?: string;
    prompt: string;
    mode?: "pool" | "all";
    accountId?: string;
    systemPrompt?: string;
  }): Promise<any> {
    return safeJson(
      "/api/manus/completions",
      (err) => ({ success: false, error: err?.message || "Manus completion failed" }),
      jsonPost(params)
    );
  },
};

export default api;
