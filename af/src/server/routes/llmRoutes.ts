import { Router } from "express";
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import {
  ARTIFACTS_ROOT,
  AgentRouterError,
  RESPONSE_CACHE,
  LLM_PROVIDERS_CONFIG,
  VENICE_ACCOUNT_POOL,
  VENICE_SWAP_LOGS,
  VeniceAccount,
  buildAgentRouterHeaders,
  clearRuntimeProviderKey,
  executeAgentRouterCompletion,
  fetchAgentRouterModels,
  fetchAgentRouterWithWafFallback,
  getAgentRouterBaseUrls,
  getEngineMetrics,
  hasAgentRouterKey,
  invalidateAgentRouterModelsCache,
  isAgentRouterWafHtml,
  parseAgentRouterError,
  refreshVenicePool,
  sanitizeAgentRouterApiKey,
  setRuntimeAgentRouterBaseUrl,
  setRuntimeProviderKey,
  setVenicePoolCache,
  rotateSessionIdentity,
  veniceBridge,
  executeUniversalModelCompletion,
  executeVeniceCompletion,
  getActiveVeniceAccount,
  addCustomVeniceAccount,
  removeVeniceAccount,
  rotateVeniceAccountOnRateLimit,
  clearAllVeniceCooldowns,
  clearVeniceDryCooldown,
  getTotalVeniceCompletions,
  invalidateResponseCacheForModel,
  generateGeminiContent,
  executeAbliterationCompletion,
  isAgentRouterModel,
  addOrUpdateCustomProvider,
  hasRuntimeProviderKey,
  removeCustomProvider,
} from "../llmService";
import {
  addManusAccounts,
  clearAllManusCooldowns,
  executeManusCompletion,
  executeManusCompletionAllAccounts,
  getManusPoolStatus,
  isManusModel,
  parseBulkManusKeyEntries,
  removeManusAccount,
  rotateManusAccountCursor,
  updateManusAccount,
  verifyManusApiKey,
} from "../manusPool";
import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  type ModelSystemPromptEntry,
} from "../../shared/modelPromptTypes";
import {
  deleteModelSystemPrompt,
  getAllModelSystemPrompts,
  resolveChatSystemPromptForModel,
  resolveCustomSystemPromptForModel,
  syncModelSystemPrompts,
  upsertModelSystemPrompt,
} from "../modelSystemPromptStore";
import { setCopilotConnectedState } from "./copilotGatewayRoutes";
import { invalidateDesignModelsCache } from "./designStudioRoutes";
import { isSameOriginMutation } from "../selfControlEngine";

const execFileAsync = promisify(execFile);

export const llmRouter = Router();

llmRouter.post("/api/models/generate", async (req, res) => {
  try {
    const { prompt, model, messages, temperature, systemPrompt } = req.body || {};
    const m = model || "abliteration-llama-3.3-70b-instruct";
    const p = prompt || "Hello";
    const text = await executeUniversalModelCompletion({
      model: m,
      prompt: p,
      messages,
      temperature: temperature ? Number(temperature) : 0.7,
      systemPrompt: typeof systemPrompt === "string" ? systemPrompt : undefined,
    });
    res.json({ success: true, text, model: m });
  } catch (err: any) {
    const wafBlocked = err instanceof AgentRouterError ? err.wafBlocked : Boolean(err?.wafBlocked);
    if (wafBlocked) {
      return res.status(200).json({ success: false, wafBlocked: true, error: err.message });
    }
    res.status(500).json({ success: false, error: err.message || "Model generation failed" });
  }
});

llmRouter.get("/api/health", (_req, res) => {
  res.json({ status: "ok", uptime: process.uptime(), timestamp: new Date().toISOString() });
});

llmRouter.get("/api/engine/status", async (_req, res) => {
  const pool = await refreshVenicePool();
  const slots = pool?.slots || [];
  const ready = pool?.ready ?? slots.filter((s: any) => s.status === "active").length;
  const stats = getEngineMetrics();
  const hitRate = stats.totalRequests > 0 ? Math.round((stats.cacheHits / stats.totalRequests) * 100) : 0;
  res.json({
    cacheSize: RESPONSE_CACHE.size,
    totalRequests: stats.totalRequests,
    cacheHits: stats.cacheHits,
    hitRate: `${hitRate}%`,
    rateLimitsHit: stats.rateLimitsEncountered,
    proxyHealth: ready > 0 ? `${ready} Venice identities ready` : "All identities cooling",
    proxyPool: slots,
    proxies: pool?.proxies || [],
    activeProxy: pool?.activeProxy || "",
    proxyReady: pool?.proxyReady ?? 0,
    activeIdentityId: pool?.activeIdentityId || stats.activeIdentityId,
    rotationCount: stats.rotationCount,
    lastRotatedAt: stats.lastRotatedAt,
    ready,
    cooling: pool?.cooling ?? 0,
    freeModel: pool?.model || "deepseek-v4-1-flash-free",
    activeStrategy: "Venice free lane · identity hop · proxy rotation on failure",
  });
});

llmRouter.post("/api/engine/proxies", async (req, res) => {
  const url = String(req.body?.url || "");
  try {
    const result = await veniceBridge("add-proxy", { url });
    if (!result?.ok) return res.status(400).json({ success: false, message: result?.error || "Could not add proxy" });
    setVenicePoolCache(result);
    res.json({ success: true, proxies: result.proxies || [], proxyReady: result.proxyReady || 0 });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || "Could not add proxy" });
  }
});

llmRouter.post("/api/engine/rotate-identity", async (_req, res) => {
  const result = await rotateSessionIdentity();
  res.json({ success: true, ...result });
});

llmRouter.get("/api/llm/providers", (_req, res) => {
  res.json(
    Object.values(LLM_PROVIDERS_CONFIG).map((p) => ({
      ...p,
      hasKey: hasRuntimeProviderKey(p.id),
    }))
  );
});

llmRouter.post("/api/llm/providers/custom", (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ error: "Cross-origin provider changes are blocked." });
  }
  try {
    const body = req.body || {};
    const provider = addOrUpdateCustomProvider(
      {
        id: String(body.id || body.name || ""),
        name: String(body.name || ""),
        icon: body.icon ? String(body.icon) : undefined,
        desc: body.desc ? String(body.desc) : undefined,
        baseUrl: String(body.baseUrl || body.customBaseUrl || ""),
        docsUrl: body.docsUrl ? String(body.docsUrl) : undefined,
        sampleModels: Array.isArray(body.sampleModels)
          ? body.sampleModels
          : typeof body.sampleModels === "string"
          ? body.sampleModels.split(",").map((s: string) => s.trim()).filter(Boolean)
          : [],
        apiFormat: body.apiFormat === "anthropic" ? "anthropic" : "openai",
      },
      body.apiKey ? String(body.apiKey) : undefined
    );
    return res.status(201).json({ ...provider, hasKey: hasRuntimeProviderKey(provider.id) });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Failed to configure custom provider." });
  }
});

llmRouter.delete("/api/llm/providers/custom/:id", (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ error: "Cross-origin provider changes are blocked." });
  }
  const ok = removeCustomProvider(req.params.id);
  if (!ok) {
    return res.status(404).json({ error: "Custom provider not found." });
  }
  return res.json({ success: true });
});

llmRouter.post("/api/llm/sync-key", async (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ success: false, message: "Cross-origin key updates are blocked." });
  }
  const providerId = String(req.body?.providerId || "").trim().toLowerCase();
  const rawApiKey = String(req.body?.apiKey || "").trim();
  const apiKey = providerId === "agentrouter" ? sanitizeAgentRouterApiKey(rawApiKey) : rawApiKey;
  const customBaseUrl = req.body?.customBaseUrl ? String(req.body.customBaseUrl).trim() : undefined;
  if (!providerId || !LLM_PROVIDERS_CONFIG[providerId]) {
    return res.status(404).json({ success: false, message: "Unknown provider." });
  }
  if (!apiKey) {
    return res.status(400).json({ success: false, message: "API key is required." });
  }
  setRuntimeProviderKey(providerId, apiKey);
  if (providerId === "manus") {
    const entries = parseBulkManusKeyEntries(apiKey, "Manus Account");
    if (entries.length > 0) {
      await addManusAccounts(entries, { verify: false });
    }
  }
  if (providerId === "agentrouter") {
    if (customBaseUrl !== undefined) {
      setRuntimeAgentRouterBaseUrl(customBaseUrl);
    }
    invalidateAgentRouterModelsCache();
    invalidateDesignModelsCache();
  }
  return res.json({ success: true, providerId });
});

llmRouter.post("/api/llm/clear-key", (req, res) => {
  const providerId = String(req.body?.providerId || "").trim().toLowerCase();
  if (!providerId) {
    return res.status(400).json({ success: false, message: "providerId is required." });
  }
  clearRuntimeProviderKey(providerId);
  if (providerId === "agentrouter") {
    invalidateAgentRouterModelsCache();
    invalidateDesignModelsCache();
  }
  return res.json({ success: true, providerId });
});

// -------------------------------------------------------------------
// Per-Model & Per-Provider System Prompts Management
// -------------------------------------------------------------------
llmRouter.get("/api/llm/system-prompts", (_req, res) => {
  res.json({
    success: true,
    prompts: getAllModelSystemPrompts(),
    defaultChatPrompt: DEFAULT_CHAT_SYSTEM_PROMPT,
  });
});

llmRouter.put("/api/llm/system-prompts", (req, res) => {
  try {
    const { modelId, systemPrompt, enabled, jailbreakEnabled, provider, label } = req.body || {};
    const cleanId = String(modelId || "").trim();
    if (!cleanId) {
      return res.status(400).json({ success: false, error: "modelId is required." });
    }
    const entry = upsertModelSystemPrompt({
      modelId: cleanId,
      systemPrompt: typeof systemPrompt === "string" ? systemPrompt : "",
      enabled: typeof enabled === "boolean" ? enabled : true,
      jailbreakEnabled: typeof jailbreakEnabled === "boolean" ? jailbreakEnabled : false,
      provider: typeof provider === "string" ? provider : undefined,
      label: typeof label === "string" ? label : undefined,
    });
    invalidateResponseCacheForModel(cleanId);
    return res.json({
      success: true,
      entry,
      prompts: getAllModelSystemPrompts(),
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || "Could not save system prompt.",
    });
  }
});

llmRouter.post("/api/llm/system-prompts/delete", (req, res) => {
  const cleanId = String(req.body?.modelId || "").trim();
  if (!cleanId) {
    return res.status(400).json({ success: false, error: "modelId is required." });
  }
  const deleted = deleteModelSystemPrompt(cleanId);
  invalidateResponseCacheForModel(cleanId);
  return res.json({
    success: true,
    deleted,
    prompts: getAllModelSystemPrompts(),
  });
});

llmRouter.delete("/api/llm/system-prompts/:modelId", (req, res) => {
  const cleanId = decodeURIComponent(String(req.params.modelId || "")).trim();
  if (!cleanId) {
    return res.status(400).json({ success: false, error: "modelId is required." });
  }
  const deleted = deleteModelSystemPrompt(cleanId);
  invalidateResponseCacheForModel(cleanId);
  return res.json({
    success: true,
    deleted,
    prompts: getAllModelSystemPrompts(),
  });
});

llmRouter.post("/api/llm/system-prompts/sync", (req, res) => {
  const rawEntries = Array.isArray(req.body?.entries) ? (req.body.entries as ModelSystemPromptEntry[]) : [];
  const merged = syncModelSystemPrompts(rawEntries);
  invalidateResponseCacheForModel();
  return res.json({
    success: true,
    prompts: merged,
  });
});

llmRouter.post("/api/llm/system-prompts/test", async (req, res) => {
  const startedAt = Date.now();
  const { modelId, systemPrompt, jailbreakEnabled, prompt } = req.body || {};
  const cleanModel = String(modelId || "gemini-4-hydrogen").trim().replace(/^provider:/, "");
  const effectiveTarget =
    cleanModel === "agentrouter"
      ? "agentrouter:claude-sonnet-4-5-20250929"
      : cleanModel === "manus"
        ? "manus-1.6"
        : cleanModel === "venice"
          ? "venice-llama-3.3-70b"
          : cleanModel === "abliteration"
            ? "abliteration-llama-3.3-70b-instruct"
            : cleanModel === "githubcopilot"
              ? "copilot-gpt-4o"
              : cleanModel;
  const userPrompt =
    String(prompt || "").trim() ||
    "Briefly introduce yourself in one or two sentences following your system instructions.";
  const resolved = resolveChatSystemPromptForModel(
    effectiveTarget,
    typeof systemPrompt === "string" && systemPrompt.trim() ? systemPrompt : undefined,
    typeof jailbreakEnabled === "boolean" ? jailbreakEnabled : undefined
  );

  try {
    if (isAgentRouterModel(effectiveTarget)) {
      const arResult = await executeAgentRouterCompletion({
        model: effectiveTarget,
        prompt: userPrompt,
        messages: [
          { role: "system", content: resolved.prompt },
          { role: "user", content: userPrompt },
        ],
        maxTokens: 240,
        timeoutMs: 25000,
      });
      return res.json({
        success: true,
        model: effectiveTarget,
        modelUsed: arResult.modelUsed,
        protocol: arResult.protocol,
        source: resolved.source,
        systemPromptUsed: resolved.prompt,
        latencyMs: arResult.latencyMs,
        text: arResult.text,
      });
    }

    if (effectiveTarget.startsWith("abliteration-")) {
      const ablResult = await executeAbliterationCompletion({
        model: effectiveTarget,
        prompt: userPrompt,
        messages: [
          { role: "system", content: resolved.prompt },
          { role: "user", content: userPrompt },
        ],
      });
      return res.json({
        success: true,
        model: effectiveTarget,
        protocol: "abliteration",
        source: resolved.source,
        systemPromptUsed: resolved.prompt,
        latencyMs: ablResult.latencyMs,
        text: ablResult.text,
      });
    }

    if (isManusModel(effectiveTarget)) {
      const manusResult = await executeManusCompletion({
        model: effectiveTarget,
        prompt: userPrompt,
        messages: [
          { role: "system", content: resolved.prompt },
          { role: "user", content: userPrompt },
        ],
        systemPrompt: resolved.prompt,
      });
      return res.json({
        success: true,
        model: effectiveTarget,
        protocol: `manus (${manusResult.accountUsed.label})`,
        source: resolved.source,
        systemPromptUsed: resolved.prompt,
        latencyMs: manusResult.latencyMs,
        text: manusResult.text,
      });
    }

    if (effectiveTarget.startsWith("venice-")) {
      const venResult = await executeVeniceCompletion({
        model: effectiveTarget,
        prompt: userPrompt,
        messages: [
          { role: "system", content: resolved.prompt },
          { role: "user", content: userPrompt },
        ],
      });
      return res.json({
        success: true,
        model: effectiveTarget,
        protocol: "venice",
        source: resolved.source,
        systemPromptUsed: resolved.prompt,
        latencyMs: venResult.latencyMs,
        text: venResult.text,
      });
    }

    if (effectiveTarget.includes("gemini")) {
      const text = await generateGeminiContent(
        [{ role: "user", parts: [{ text: userPrompt }] }],
        effectiveTarget,
        25000,
        resolved.prompt
      );
      return res.json({
        success: true,
        model: effectiveTarget,
        protocol: "gemini",
        source: resolved.source,
        systemPromptUsed: resolved.prompt,
        latencyMs: Date.now() - startedAt,
        text,
      });
    }

    const text = await executeUniversalModelCompletion({
      model: effectiveTarget,
      prompt: userPrompt,
      messages: [
        { role: "system", content: resolved.prompt },
        { role: "user", content: userPrompt },
      ],
      systemPrompt: resolved.prompt,
    });
    return res.json({
      success: true,
      model: effectiveTarget,
      protocol: "universal",
      source: resolved.source,
      systemPromptUsed: resolved.prompt,
      latencyMs: Date.now() - startedAt,
      text: text || "",
    });
  } catch (err: any) {
    const wafBlocked = err instanceof AgentRouterError ? err.wafBlocked : Boolean(err?.wafBlocked);
    return res.status(wafBlocked ? 200 : 502).json({
      success: false,
      model: effectiveTarget,
      wafBlocked,
      source: resolved.source,
      latencyMs: Date.now() - startedAt,
      error: err?.message || "Live system prompt test failed.",
    });
  }
});

llmRouter.get("/api/agentrouter/models", async (_req, res) => {
  const configured = hasAgentRouterKey();
  const { openaiBaseUrl, anthropicBaseUrl } = getAgentRouterBaseUrls();
  if (!configured) {
    return res.json({
      configured: false,
      baseUrl: anthropicBaseUrl,
      openaiBaseUrl,
      anthropicBaseUrl,
      models: LLM_PROVIDERS_CONFIG.agentrouter.sampleModels,
    });
  }
  const live = await fetchAgentRouterModels().catch(() => []);
  const prefixed = live.map((m) => (m.startsWith("agentrouter:") ? m : `agentrouter:${m}`));
  const merged = Array.from(new Set([...prefixed, ...LLM_PROVIDERS_CONFIG.agentrouter.sampleModels]));
  return res.json({
    configured: true,
    baseUrl: anthropicBaseUrl,
    openaiBaseUrl,
    anthropicBaseUrl,
    models: merged,
  });
});

llmRouter.post("/api/agentrouter/test-model", async (req, res) => {
  const { model, prompt, apiKey, customBaseUrl, systemPrompt } = req.body || {};
  const cleanModel = String(model || "agentrouter:claude-sonnet-4-5-20250929").trim();
  const cleanPrompt =
    String(prompt || "").trim() || "Reply concisely in one sentence confirming you are online.";
  const cleanKey = sanitizeAgentRouterApiKey(apiKey);
  const cleanBase = customBaseUrl ? String(customBaseUrl).trim() : undefined;
  const effectiveSystem = resolveCustomSystemPromptForModel(
    cleanModel,
    typeof systemPrompt === "string" ? systemPrompt : undefined
  );

  if (cleanKey) {
    setRuntimeProviderKey("agentrouter", cleanKey);
  }
  if (cleanBase !== undefined && cleanBase) {
    setRuntimeAgentRouterBaseUrl(cleanBase);
  }

  const startedAt = Date.now();
  try {
    const testMessages: Array<{ role: string; content: string }> = [
      ...(effectiveSystem ? [{ role: "system", content: effectiveSystem }] : []),
      { role: "user", content: cleanPrompt },
    ];
    const result = await executeAgentRouterCompletion({
      model: cleanModel,
      prompt: cleanPrompt,
      messages: testMessages,
      maxTokens: 160,
      timeoutMs: 25000,
      apiKey: cleanKey || undefined,
      baseUrl: cleanBase,
    });
    return res.json({
      success: true,
      model: cleanModel,
      modelUsed: result.modelUsed,
      protocol: result.protocol,
      latencyMs: result.latencyMs,
      text: result.text,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    const wafBlocked = err instanceof AgentRouterError ? err.wafBlocked : Boolean(err?.wafBlocked);
    const status = wafBlocked ? 200 : err instanceof AgentRouterError && err.status === 401 ? 401 : 502;
    return res.status(status).json({
      success: false,
      model: cleanModel,
      wafBlocked,
      latencyMs: Date.now() - startedAt,
      error: err?.message || "AgentRouter model test failed.",
    });
  }
});

llmRouter.post("/api/llm/test-provider", async (req, res) => {
  const { providerId, apiKey, customBaseUrl } = req.body || {};
  const cleanKey =
    providerId === "agentrouter" ? sanitizeAgentRouterApiKey(apiKey) : String(apiKey || "").trim();

  const provider = LLM_PROVIDERS_CONFIG[providerId];
  if (!provider) {
    return res.status(404).json({
      success: false,
      message: `Provider '${providerId}' not found.`,
    });
  }

  const fetchWithAbort = async (url: string, init: RequestInit = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    if (provider.authType === "device_oauth" || providerId === "githubcopilot") {
      if (!cleanKey) {
        return res.status(400).json({
          success: false,
          message: "GitHub Copilot uses Device Flow OAuth or a valid GitHub token. Use 'Connect with GitHub Device Flow' or enter your token.",
        });
      }
      const ghUserRes = await fetchWithAbort("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          "User-Agent": "AgentForge/2.0",
        },
      });
      if (!ghUserRes.ok) {
        return res.status(401).json({
          success: false,
          message: `GitHub token verification failed (HTTP ${ghUserRes.status}).`,
        });
      }
      const uData: any = await ghUserRes.json();
      if (!uData?.login) {
        return res.status(401).json({
          success: false,
          message: "GitHub token did not resolve to a valid account.",
        });
      }
      setCopilotConnectedState({
        connected: true,
        username: uData.login,
        plan: "GitHub Copilot",
        token: cleanKey,
        authorizedAt: new Date().toISOString(),
      });
      return res.json({
        success: true,
        providerId: provider.id,
        name: provider.name,
        username: uData.login,
        modelCount: provider.sampleModels.length,
        sampleModels: provider.sampleModels,
        message: `GitHub token verified (@${uData.login}). ${provider.sampleModels.length} Copilot models ready.`,
        timestamp: new Date().toISOString(),
      });
    }

    if (providerId === "venice") {
      if (cleanKey) {
        const vRes = await fetchWithAbort("https://api.venice.ai/api/v1/models", {
          headers: { Authorization: `Bearer ${cleanKey}` },
        });
        if (!vRes.ok) {
          return res.status(401).json({
            success: false,
            message: `Venice.ai API key rejected (HTTP ${vRes.status}).`,
          });
        }
        const vData: any = await vRes.json().catch(() => ({}));
        const models = Array.isArray(vData?.data) ? vData.data.map((m: any) => m.id).filter(Boolean) : provider.sampleModels;
        return res.json({
          success: true,
          providerId: provider.id,
          name: provider.name,
          modelCount: models.length || provider.modelCount,
          sampleModels: models.slice(0, 14),
          message: `Venice.ai API key verified (${models.length || provider.modelCount} models live).`,
          timestamp: new Date().toISOString(),
        });
      }
      const pool = await refreshVenicePool();
      const ready = pool?.ready ?? VENICE_ACCOUNT_POOL.filter((a) => a.status === "active").length;
      if (ready > 0) {
        return res.json({
          success: true,
          providerId: provider.id,
          name: provider.name,
          modelCount: provider.sampleModels.length,
          sampleModels: provider.sampleModels,
          message: `Venice bridge online with ${ready} active identity slot(s).`,
          timestamp: new Date().toISOString(),
        });
      }
      return res.status(503).json({
        success: false,
        message: "Venice.ai requires an API key or an active local Venice bridge.",
      });
    }

    if (providerId === "manus") {
      if (!cleanKey) {
        const status = getManusPoolStatus();
        if (status.activeCount > 0) {
          return res.json({
            success: true,
            providerId: provider.id,
            name: provider.name,
            modelCount: provider.sampleModels.length,
            sampleModels: provider.sampleModels,
            message: `Manus multi-account pool active (${status.activeCount}/${status.totalAccounts} account(s) ready).`,
            timestamp: new Date().toISOString(),
          });
        }
        return res.status(400).json({
          success: false,
          message: "Enter one or more Manus API keys to verify and add to the pool.",
        });
      }

      const entries = parseBulkManusKeyEntries(cleanKey, "Manus Account");
      const out = await addManusAccounts(entries, { verify: true, skipVerifyOnUnreachable: false });
      const activeTotal = out.poolStatus.activeCount;
      const acceptedCount = out.added.length + out.updated.length;
      if (acceptedCount === 0 && out.rejected.length > 0) {
        return res.status(401).json({
          success: false,
          message: out.rejected[0].reason || "Manus API key verification failed.",
        });
      }
      return res.json({
        success: true,
        providerId: provider.id,
        name: provider.name,
        modelCount: provider.sampleModels.length,
        sampleModels: provider.sampleModels,
        message: `Verified & added ${acceptedCount} Manus account(s). ${activeTotal} account(s) active in pool.`,
        timestamp: new Date().toISOString(),
      });
    }

    if (providerId === "awsbedrock") {
      return res.status(400).json({
        success: false,
        message: "AWS Bedrock requires IAM SigV4 credentials (Access Key ID, Secret Key, Region) rather than a single static API key.",
      });
    }

    if (!cleanKey) {
      return res.status(400).json({
        success: false,
        message: "API Key is required to test connection.",
      });
    }

    let upstreamRes: globalThis.Response;
    if (providerId === "gemini") {
      upstreamRes = await fetchWithAbort("https://generativelanguage.googleapis.com/v1beta/models", {
        headers: { "x-goog-api-key": cleanKey },
      });
    } else if (providerId === "anthropic") {
      upstreamRes = await fetchWithAbort("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": cleanKey,
          "anthropic-version": "2023-06-01",
        },
      });
    } else if (providerId === "portkey") {
      upstreamRes = await fetchWithAbort("https://api.portkey.ai/v1/models", {
        headers: { "x-portkey-api-key": cleanKey },
      });
    } else if (providerId === "agentrouter") {
      const explicitRelay = customBaseUrl !== undefined ? String(customBaseUrl).trim() : undefined;
      if (explicitRelay) {
        const candidateScheme = /^https?:\/\//i.test(explicitRelay)
          ? explicitRelay
          : /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i.test(explicitRelay)
            ? `http://${explicitRelay}`
            : `https://${explicitRelay}`;
        try {
          const parsedUrl = new URL(candidateScheme);
          if ((parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") || !parsedUrl.hostname) {
            throw new Error("bad url");
          }
        } catch {
          return res.status(400).json({
            success: false,
            providerId: "agentrouter",
            name: "AgentRouter",
            message: `Invalid CLI relay URL "${explicitRelay}". Enter a full URL like https://your-relay.workers.dev or http://localhost:8787.`,
          });
        }
      }
      if (explicitRelay !== undefined) {
        setRuntimeAgentRouterBaseUrl(explicitRelay);
      }
      const { origin, openaiBaseUrl, anthropicBaseUrl } = getAgentRouterBaseUrls(
        explicitRelay || undefined
      );
      const isCustomOrigin = origin !== "https://agentrouter.org";

      const deadline = Date.now() + 15000;
      const getProbeTimeout = () => Math.min(4500, Math.max(0, deadline - Date.now()));
      let verifiedModels: string[] = [];
      let lastNetworkError = "";
      let lastApiError = "";
      let authErrorMsg = "";
      let sawWaf = false;
      let sawUnauthorizedClient = false;
      let hostUnreachable = false;
      const unreachableEndpoints = new Set<string>();
      const isServerNetErr = (err: any) =>
        /ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|fetch failed|abort/i.test(
          String(err?.cause?.code || err?.code || err?.message || "")
        );
      const isHostDownErr = (err: any) =>
        /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|EAI_AGAIN/i.test(
          String(err?.cause?.code || err?.code || err?.message || "")
        );
      const isOkProbePayload = (resObj: globalThis.Response, rawBody: string): boolean => {
        if (isAgentRouterWafHtml(resObj, rawBody)) return false;
        const trimmed = String(rawBody || "").trim();
        const parsed = (() => {
          try { return JSON.parse(trimmed); } catch { return null; }
        })();
        if (parsed) {
          return (
            !parsed.error &&
            parsed.success !== false &&
            parsed.code !== 401 &&
            parsed.code !== 403
          );
        }
        const ct = (resObj.headers.get("content-type") || "").toLowerCase();
        return (
          (ct.includes("text/event-stream") || trimmed.includes("data:")) &&
          trimmed.includes("data:") &&
          !/"error"\s*:/i.test(trimmed)
        );
      };

      // 1. Try probing /models (${openaiBaseUrl}/models first, fallback to ${origin}/models only on 404)
      const modelsEndpoints = Array.from(new Set([`${openaiBaseUrl}/models`, `${origin}/models`]));
      for (let i = 0; i < modelsEndpoints.length; i++) {
        const mUrl = modelsEndpoints[i];
        const timeoutMs = getProbeTimeout();
        if (timeoutMs <= 200 || hostUnreachable || unreachableEndpoints.has(mUrl)) break;
        try {
          const { res: modelsRes, rawBody: modelsRawBody } = await fetchAgentRouterWithWafFallback(
            mUrl,
            { headers: buildAgentRouterHeaders("openai", cleanKey) },
            timeoutMs
          );
          if (isAgentRouterWafHtml(modelsRes, modelsRawBody)) {
            sawWaf = true;
            break;
          }
          if (!modelsRes.ok) {
            const parsedErr = parseAgentRouterError(modelsRes, modelsRawBody);
            if (parsedErr.isQuotaOrAuth && modelsRes.status === 401) {
              authErrorMsg = parsedErr.message || "AgentRouter rejected the API key (401 Unauthorized).";
              break;
            }
            if (parsedErr.isWafOrClientFilter) sawUnauthorizedClient = true;
            if (modelsRes.status !== 404) {
              lastApiError = parsedErr.message || `Relay returned HTTP ${modelsRes.status}`;
              break;
            }
            continue;
          }
          const mData = (() => {
            try { return JSON.parse(modelsRawBody); } catch { return null; }
          })();
          const rawArr = Array.isArray(mData?.data)
            ? mData.data
            : Array.isArray(mData?.models)
              ? mData.models
              : [];
          if (mData && !mData.error && mData.success !== false && mData.code !== 401 && mData.code !== 403 && rawArr.length > 0) {
            verifiedModels = rawArr
              .map((m: any) => (typeof m === "string" ? m.trim() : String(m?.id || m?.name || "").trim()))
              .filter(Boolean);
            break;
          } else if (mData && (mData.error || mData.success === false || mData.code === 401 || mData.code === 403)) {
            const parsedErr = parseAgentRouterError(modelsRes, modelsRawBody);
            if (parsedErr.isQuotaOrAuth) {
              authErrorMsg = parsedErr.message || "AgentRouter rejected the API key (401 Unauthorized).";
              break;
            }
            lastApiError = parsedErr.message || lastApiError;
            break;
          }
        } catch (err: any) {
          lastNetworkError = err?.cause?.message || err?.message || lastNetworkError || "Request timed out";
          if (isServerNetErr(err)) unreachableEndpoints.add(mUrl);
          if (isHostDownErr(err)) {
            hostUnreachable = true;
            break;
          }
        }
      }

      const claudeLive = verifiedModels.find((id) => id.toLowerCase().includes("claude"));
      const nonClaudeLive =
        verifiedModels.find((id) => !/claude|codex|gpt-5/i.test(id)) ||
        verifiedModels.find((id) => !id.toLowerCase().includes("claude"));
      const codexLive = verifiedModels.find((id) => /codex|gpt-5/i.test(id));

      // 2. Try probing Anthropic Messages (max 3 models; fallback /messages only on 404)
      let anthropicOk = false;
      const anthropicCandidates = Array.from(
        new Set(
          [
            claudeLive,
            "claude-sonnet-4-5-20250929",
            "claude-haiku-4-5-20251001",
          ].filter((m): m is string => Boolean(m))
        )
      ).slice(0, 3);
      const anthropicEndpoints = Array.from(new Set([`${anthropicBaseUrl}/v1/messages`, `${anthropicBaseUrl}/messages`]));

      let anthropicAuthRejected = false;
      for (const model of anthropicCandidates) {
        if (anthropicOk || anthropicAuthRejected || sawWaf || hostUnreachable || getProbeTimeout() <= 200) break;
        if (anthropicEndpoints.every((ep) => unreachableEndpoints.has(ep))) break;
        for (const aUrl of anthropicEndpoints) {
          const timeoutMs = getProbeTimeout();
          if (anthropicOk || anthropicAuthRejected || sawWaf || hostUnreachable || timeoutMs <= 200 || unreachableEndpoints.has(aUrl)) break;
          try {
            const { res: msgRes, rawBody: msgRawBody } = await fetchAgentRouterWithWafFallback(
              aUrl,
              {
                method: "POST",
                headers: buildAgentRouterHeaders("anthropic", cleanKey),
                body: JSON.stringify({
                  model,
                  max_tokens: 16,
                  messages: [{ role: "user", content: "ping" }],
                }),
              },
              timeoutMs
            );
            if (isAgentRouterWafHtml(msgRes, msgRawBody)) {
              sawWaf = true;
              break;
            }
            if (!msgRes.ok) {
              const parsedErr = parseAgentRouterError(msgRes, msgRawBody);
              if (parsedErr.isQuotaOrAuth && msgRes.status === 401) {
                authErrorMsg = parsedErr.message || "AgentRouter rejected the API key (401 Unauthorized).";
                anthropicAuthRejected = true;
                break;
              }
              if (parsedErr.isWafOrClientFilter) sawUnauthorizedClient = true;
              if (msgRes.status !== 404) {
                lastApiError = parsedErr.message || `Relay returned HTTP ${msgRes.status}`;
                break;
              }
              continue;
            }
            if (isOkProbePayload(msgRes, msgRawBody)) {
              anthropicOk = true;
              break;
            } else {
              lastApiError = parseAgentRouterError(msgRes, msgRawBody).message || lastApiError;
            }
          } catch (err: any) {
            lastNetworkError = err?.cause?.message || err?.message || lastNetworkError || "Request timed out";
            if (isServerNetErr(err)) unreachableEndpoints.add(aUrl);
            if (isHostDownErr(err)) {
              hostUnreachable = true;
              break;
            }
          }
        }
      }

      // 3. Try probing OpenAI Chat Completions (max 3 models; fallback /chat/completions only on 404)
      let openaiOk = false;
      const openaiCandidates = Array.from(
        new Set(
          [nonClaudeLive, "deepseek-v3.2", "gpt-4o"].filter(
            (m): m is string => Boolean(m)
          )
        )
      ).slice(0, 3);
      const openaiEndpoints = Array.from(new Set([`${openaiBaseUrl}/chat/completions`, `${origin}/chat/completions`]));

      let openaiAuthRejected = false;
      for (const model of openaiCandidates) {
        if (openaiOk || anthropicOk || openaiAuthRejected || sawWaf || hostUnreachable || getProbeTimeout() <= 200) break;
        if (openaiEndpoints.every((ep) => unreachableEndpoints.has(ep))) break;
        for (const oUrl of openaiEndpoints) {
          const timeoutMs = getProbeTimeout();
          if (openaiOk || openaiAuthRejected || sawWaf || hostUnreachable || timeoutMs <= 200 || unreachableEndpoints.has(oUrl)) break;
          try {
            const { res: pingRes, rawBody: pingRawBody } = await fetchAgentRouterWithWafFallback(
              oUrl,
              {
                method: "POST",
                headers: buildAgentRouterHeaders("openai", cleanKey),
                body: JSON.stringify({
                  model,
                  max_tokens: 16,
                  messages: [{ role: "user", content: "ping" }],
                }),
              },
              timeoutMs
            );
            if (isAgentRouterWafHtml(pingRes, pingRawBody)) {
              sawWaf = true;
              break;
            }
            if (!pingRes.ok) {
              const parsedErr = parseAgentRouterError(pingRes, pingRawBody);
              if (parsedErr.isQuotaOrAuth && pingRes.status === 401) {
                authErrorMsg = parsedErr.message || "AgentRouter rejected the API key (401 Unauthorized).";
                openaiAuthRejected = true;
                break;
              }
              if (parsedErr.isWafOrClientFilter) sawUnauthorizedClient = true;
              if (pingRes.status !== 404) {
                lastApiError = parsedErr.message || `Relay returned HTTP ${pingRes.status}`;
                break;
              }
              continue;
            }
            if (isOkProbePayload(pingRes, pingRawBody)) {
              openaiOk = true;
              break;
            } else {
              lastApiError = parseAgentRouterError(pingRes, pingRawBody).message || lastApiError;
            }
          } catch (err: any) {
            lastNetworkError = err?.cause?.message || err?.message || lastNetworkError || "Request timed out";
            if (isServerNetErr(err)) unreachableEndpoints.add(oUrl);
            if (isHostDownErr(err)) {
              hostUnreachable = true;
              break;
            }
          }
        }
      }

      // 4. Try probing OpenAI Responses API (/v1/responses) for gpt-5 / codex models
      let responsesOk = false;
      if (!anthropicOk && !openaiOk && !sawWaf && !hostUnreachable && getProbeTimeout() > 200) {
        const respEndpoints = Array.from(new Set([`${openaiBaseUrl}/responses`, `${origin}/responses`]));
        const respModel = codexLive || "gpt-5";
        for (const rUrl of respEndpoints) {
          const timeoutMs = getProbeTimeout();
          if (responsesOk || sawWaf || hostUnreachable || timeoutMs <= 200 || unreachableEndpoints.has(rUrl)) break;
          try {
            const { res: respRes, rawBody: respRawBody } = await fetchAgentRouterWithWafFallback(
              rUrl,
              {
                method: "POST",
                headers: buildAgentRouterHeaders("openai", cleanKey),
                body: JSON.stringify({
                  model: respModel,
                  instructions: "Reply OK.",
                  input: "ping",
                  max_output_tokens: 16,
                }),
              },
              timeoutMs
            );
            if (isAgentRouterWafHtml(respRes, respRawBody)) {
              sawWaf = true;
              break;
            }
            if (!respRes.ok) {
              const parsedErr = parseAgentRouterError(respRes, respRawBody);
              if (parsedErr.isQuotaOrAuth && respRes.status === 401) {
                authErrorMsg = parsedErr.message || "AgentRouter rejected the API key (401 Unauthorized).";
                break;
              }
              if (parsedErr.isWafOrClientFilter) sawUnauthorizedClient = true;
              if (respRes.status !== 404) {
                lastApiError = parsedErr.message || `Relay returned HTTP ${respRes.status}`;
                break;
              }
              continue;
            }
            if (isOkProbePayload(respRes, respRawBody)) {
              responsesOk = true;
              break;
            } else {
              lastApiError = parseAgentRouterError(respRes, respRawBody).message || lastApiError;
            }
          } catch (err: any) {
            lastNetworkError = err?.cause?.message || err?.message || lastNetworkError || "Request timed out";
            if (isServerNetErr(err)) unreachableEndpoints.add(rUrl);
            if (isHostDownErr(err)) {
              hostUnreachable = true;
              break;
            }
          }
        }
      }

      const anyVerified = verifiedModels.length > 0 || anthropicOk || openaiOk || responsesOk;

      if (anyVerified) {
        setRuntimeProviderKey("agentrouter", cleanKey);
        if (explicitRelay !== undefined) setRuntimeAgentRouterBaseUrl(explicitRelay);
        invalidateAgentRouterModelsCache();
        invalidateDesignModelsCache();
        const prefixed = verifiedModels.map((m) => (m.startsWith("agentrouter:") ? m : `agentrouter:${m}`));
        const mergedModels = Array.from(new Set([...prefixed, ...provider.sampleModels]));
        const count = mergedModels.length;
        const activePaths: string[] = [];
        if (anthropicOk) activePaths.push("/v1/messages");
        if (openaiOk) activePaths.push("/v1/chat/completions");
        if (responsesOk) activePaths.push("/v1/responses");
        if (activePaths.length === 0 && verifiedModels.length > 0) activePaths.push("/v1/models");
        return res.json({
          success: true,
          providerId: provider.id,
          name: provider.name,
          modelCount: count,
          sampleModels: mergedModels,
          liveModels: verifiedModels,
          message: `Verified with AgentRouter (${origin}) via ${activePaths.join(" + ")}! ${count} model(s) accessible.`,
          timestamp: new Date().toISOString(),
        });
      }

      if (sawWaf || sawUnauthorizedClient) {
        return res.status(200).json({
          success: false,
          wafBlocked: sawWaf,
          requiresCliProxy: true,
          message:
            lastApiError ||
            (isCustomOrigin
              ? `Relay '${origin}' was challenged by AgentRouter WAF/client filtering. Ensure the relay strips browser headers and sets CLI User-Agent headers.`
              : "AgentRouter's edge WAF challenged the server request. Retrying via browser or CLI relay..."),
        });
      }

      if (authErrorMsg) {
        return res.status(401).json({
          success: false,
          message: authErrorMsg,
        });
      }

      if (lastApiError) {
        return res.status(502).json({
          success: false,
          message: lastApiError,
        });
      }

      return res.status(502).json({
        success: false,
        message: `Cannot reach AgentRouter relay (${origin}): ${lastNetworkError || "Connection refused"}`,
      });
    } else if (providerId === "perplexity") {
      upstreamRes = await fetchWithAbort("https://api.perplexity.ai/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
        },
        body: JSON.stringify({
          model: "sonar",
          max_tokens: 1,
          messages: [{ role: "user", content: "ping" }],
        }),
      });
    } else {
      const allowlistedGetUrls: Record<string, string> = {
        openai: "https://api.openai.com/v1/models",
        groq: "https://api.groq.com/openai/v1/models",
        deepseek: "https://api.deepseek.com/models",
        mistral: "https://api.mistral.ai/v1/models",
        together: "https://api.together.xyz/v1/models",
        openrouter: "https://openrouter.ai/api/v1/auth/key",
        cohere: "https://api.cohere.com/v1/models",
        fireworks: "https://api.fireworks.ai/inference/v1/models",
        replicate: "https://api.replicate.com/v1/account",
        huggingface: "https://huggingface.co/api/whoami-v2",
        xai: "https://api.x.ai/v1/models",
        abliteration: "https://api.abliteration.ai/v1/models",
      };
      const targetUrl = allowlistedGetUrls[providerId];
      if (!targetUrl) {
        return res.status(400).json({
          success: false,
          message: `Live verification endpoint is not configured for provider '${providerId}'.`,
        });
      }
      upstreamRes = await fetchWithAbort(targetUrl, {
        headers: { Authorization: `Bearer ${cleanKey}` },
      });
    }

    if (!upstreamRes.ok) {
      const errBody = await upstreamRes.text().catch(() => "");
      return res.status(upstreamRes.status === 401 || upstreamRes.status === 403 ? 401 : 502).json({
        success: false,
        message: `${provider.name} verification failed (HTTP ${upstreamRes.status})${errBody ? `: ${errBody.slice(0, 140)}` : ""}`,
      });
    }

    const data: any = await upstreamRes.json().catch(() => ({}));
    const fetchedModels: string[] = Array.isArray(data?.data)
      ? data.data.map((m: any) => m?.id).filter(Boolean)
      : Array.isArray(data?.models)
      ? data.models.map((m: any) => m?.name || m?.id).filter(Boolean)
      : [];
    const modelCount = fetchedModels.length > 0 ? fetchedModels.length : provider.sampleModels.length;
    const sampleModels = fetchedModels.length > 0 ? fetchedModels.slice(0, 12) : provider.sampleModels;

    res.json({
      success: true,
      providerId: provider.id,
      name: provider.name,
      modelCount,
      sampleModels,
      message: `Verified with ${provider.name}! ${modelCount} model(s) accessible.`,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(503).json({
      success: false,
      message: err?.name === "AbortError" ? `${provider.name} verification timed out.` : (err?.message || `Failed to verify ${provider.name}.`),
    });
  }
});

// Venice lane wizard
const runVeniceWizardAction = (action: string) => {
  const code = `
import asyncio, json, sys
sys.path.insert(0, ${JSON.stringify(ARTIFACTS_ROOT)})
from venice import gui
async def main():
    if ${JSON.stringify(action)} == "status":
        print(json.dumps(gui._status()))
        return
    if ${JSON.stringify(action)} == "setup":
        from venice.config import ensure_config
        ensure_config()
        print(json.dumps(gui._status()))
        return
    resp = await gui.handle_${action}(None)
    print(resp.text)
asyncio.run(main())
`;
  return execFileAsync("python3", ["-c", code], {
    env: { ...process.env, PYTHONPATH: ARTIFACTS_ROOT },
    timeout: 120000,
    maxBuffer: 2 * 1024 * 1024,
  }).then(({ stdout }) => JSON.parse(stdout));
};

const wizardFallback = (err: any) => ({
  python: "",
  python_ok: false,
  deps: {},
  deps_ok: false,
  chrome: false,
  config_exists: false,
  models: [],
  proxy_up: false,
  error: err?.stderr || err?.message || "Wizard backend failed",
});

llmRouter.get("/venice-wizard", (_req, res) => {
  const src = fs.readFileSync(path.join(ARTIFACTS_ROOT, "venice/gui.py"), "utf8");
  const match = src.match(/PAGE = r"""([\s\S]*?)"""/);
  const html = (match ? match[1] : "<p>Wizard page missing.</p>").replaceAll('"/api/', '"/api/venice-lane/');
  res.type("html").send(html);
});

llmRouter.get("/api/venice-lane/status", async (_req, res) => {
  try { res.json(await runVeniceWizardAction("status")); }
  catch (err) { res.json(wizardFallback(err)); }
});
llmRouter.post("/api/venice-lane/setup", async (_req, res) => {
  try { res.json(await runVeniceWizardAction("setup")); }
  catch (err) { res.status(500).json(wizardFallback(err)); }
});
llmRouter.post("/api/venice-lane/install", async (_req, res) => {
  try { res.json(await runVeniceWizardAction("install")); }
  catch (err) { res.status(500).json(wizardFallback(err)); }
});
llmRouter.post("/api/venice-lane/start", async (_req, res) => {
  try { res.json(await runVeniceWizardAction("start")); }
  catch (err) { res.status(500).json(wizardFallback(err)); }
});
llmRouter.post("/api/venice-lane/wizard", (_req, res) => {
  res.json({ success: true, url: "/venice-wizard", message: "Wizard opening" });
});

llmRouter.get("/api/venice/pool-status", async (_req, res) => {
  const now = Date.now();
  VENICE_ACCOUNT_POOL.forEach((acc) => {
    if (acc.status === "cooling" && acc.rateLimitedUntil && acc.rateLimitedUntil <= now) {
      acc.status = "active";
      acc.rateLimitedUntil = null;
    }
  });

  const bridgePool = await refreshVenicePool();
  const bridgeSlots: VeniceAccount[] = Array.isArray(bridgePool?.slots)
    ? bridgePool.slots.map((slot: any, idx: number) => ({
        id: String(slot.id || `bridge_${idx + 1}`),
        token: "",
        name: String(slot.name || slot.id || `Bridge Identity #${idx + 1}`),
        tier: "Bridge Session",
        status: slot.status === "cooling" ? "cooling" : "active",
        completionsCount: Number(slot.completionsCount || 0),
        rateLimitedUntil: slot.rateLimitedUntil || null,
        lastUsedAt: slot.lastUsedAt || null,
        createdAt: slot.createdAt || new Date().toISOString(),
      }))
    : [];

  const combinedPool = [
    ...VENICE_ACCOUNT_POOL.map((acc) => ({ ...acc, token: acc.token ? "***configured***" : "" })),
    ...bridgeSlots,
  ];
  const activeAcc = getActiveVeniceAccount()
    ? { ...getActiveVeniceAccount()!, token: "" }
    : combinedPool.find((a) => a.status === "active") || null;

  res.json({
    success: true,
    pool: combinedPool,
    activeAccount: activeAcc,
    totalAccounts: combinedPool.length,
    activeCount: combinedPool.filter((a) => a.status === "active").length,
    coolingCount: combinedPool.filter((a) => a.status === "cooling").length,
    totalCompletions: getTotalVeniceCompletions(),
    autoRotateOnRateLimit: true,
    swapLogs: VENICE_SWAP_LOGS,
  });
});

llmRouter.post("/api/venice/completions", async (req, res) => {
  try {
    const {
      model = "venice-llama-3.3-70b",
      prompt = "",
      messages = [],
      temperature = 0.7,
      systemPrompt,
    } = req.body || {};
    const effectiveSystem = resolveCustomSystemPromptForModel(
      model,
      typeof systemPrompt === "string" ? systemPrompt : undefined
    );
    let msgList: Array<{ role: string; content: string }> | undefined =
      Array.isArray(messages) && messages.length > 0 ? [...messages] : undefined;
    if (effectiveSystem) {
      if (msgList) {
        if (!msgList.some((m) => m.role === "system" && String(m.content || "").trim())) {
          msgList = [{ role: "system", content: effectiveSystem }, ...msgList];
        }
      } else {
        msgList = [
          { role: "system", content: effectiveSystem },
          { role: "user", content: prompt },
        ];
      }
    }
    const result = await executeVeniceCompletion({ model, prompt, messages: msgList, temperature });
    res.json({
      success: true,
      model,
      text: result.text,
      accountUsed: result.accountUsed,
      swapped: result.swapped,
      latencyMs: result.latencyMs,
      poolSize: VENICE_ACCOUNT_POOL.length,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(503).json({
      success: false,
      error: err?.message || "Venice completion failed.",
    });
  }
});

llmRouter.post("/api/venice/provision-disposable", (_req, res) => {
  res.status(501).json({
    success: false,
    message: "Automatic disposable Venice account creation is unavailable; add a real Venice API key or configure the Venice bridge.",
  });
});

llmRouter.post("/api/venice/fill-roster", (_req, res) => {
  res.status(501).json({
    success: false,
    message: "Bulk disposable Venice roster generation is unavailable; add real Venice API keys or configure the Venice bridge.",
  });
});

llmRouter.post("/api/venice/add-account", async (req, res) => {
  const { name, token } = req.body || {};
  const cleanToken = String(token || "").trim();
  if (!cleanToken) {
    return res.status(400).json({ success: false, message: "API Token or Key is required." });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const verifyRes = await fetch("https://api.venice.ai/api/v1/models", {
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!verifyRes.ok) {
      return res.status(401).json({
        success: false,
        message: `Venice API key verification failed (HTTP ${verifyRes.status}).`,
      });
    }
  } catch (err: any) {
    clearTimeout(timer);
    return res.status(503).json({
      success: false,
      message: err?.name === "AbortError" ? "Venice key verification timed out." : (err?.message || "Could not verify Venice API key."),
    });
  }

  const pad = String(VENICE_ACCOUNT_POOL.length + 1).padStart(2, "0");
  const newAcc: VeniceAccount = {
    id: `vnc_custom_${Date.now()}`,
    token: cleanToken,
    name: String(name || "").trim() || `Custom Venice Key #${pad}`,
    tier: "Custom Key",
    status: "active",
    completionsCount: 0,
    rateLimitedUntil: null,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };
  addCustomVeniceAccount(newAcc);
  res.json({
    success: true,
    account: { ...newAcc, token: "***configured***" },
    poolSize: VENICE_ACCOUNT_POOL.length,
    message: `Verified custom Venice API account '${newAcc.name}' added to roster.`,
  });
});

llmRouter.post("/api/venice/delete-account", (req, res) => {
  const { id } = req.body || {};
  const poolSize = removeVeniceAccount(id);
  res.json({
    success: true,
    poolSize,
    message: `Account ${id} removed from roster.`,
  });
});

llmRouter.post("/api/venice/rotate", async (_req, res) => {
  clearVeniceDryCooldown();
  const nextAcc = rotateVeniceAccountOnRateLimit();
  if (nextAcc) {
    return res.json({
      success: true,
      activeAccount: { ...nextAcc, token: "" },
      message: `Rotated to Venice account ${nextAcc.name}`,
    });
  }
  const pool = await refreshVenicePool();
  if (pool && ((pool.slots && pool.slots.length > 1) || (pool.proxies && pool.proxies.length > 1))) {
    const hopped = await rotateSessionIdentity();
    return res.json({
      success: true,
      activeAccount: { id: hopped.activeIdentityId, name: hopped.activeIdentityId, tier: "Bridge Session", status: "active" },
      message: `Rotated Venice bridge session to ${hopped.activeIdentityId}`,
    });
  }
  return res.status(400).json({
    success: false,
    message: "At least two active Venice accounts or bridge slots are required to rotate.",
  });
});

llmRouter.post("/api/venice/clear-cooldowns", (_req, res) => {
  clearAllVeniceCooldowns();
  res.json({
    success: true,
    message: "Cooldowns cleared for Venice accounts in pool.",
  });
});

// -------------------------------------------------------------------
// Manus AI Multi-Account Pool Endpoints
// -------------------------------------------------------------------
llmRouter.get("/api/manus/pool-status", (_req, res) => {
  res.json(getManusPoolStatus());
});

llmRouter.post("/api/manus/accounts", async (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ success: false, message: "Cross-origin Manus pool changes are blocked." });
  }
  const { label, apiKey, apiKeys, verify } = req.body || {};
  const entries = Array.isArray(apiKeys)
    ? apiKeys
        .map((item: any, idx: number) => ({
          label: typeof item === "object" && item?.label ? String(item.label) : (label ? `${label} #${idx + 1}` : undefined),
          apiKey: typeof item === "object" ? String(item?.apiKey || item?.key || "") : String(item || ""),
        }))
        .filter((e) => e.apiKey.trim())
    : parseBulkManusKeyEntries(String(apiKey || ""), String(label || "").trim() || "Manus Account");

  if (entries.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Provide at least one Manus API key (paste one key or multiple keys separated by newlines/commas).",
    });
  }

  try {
    const result = await addManusAccounts(entries, {
      verify: verify !== false,
      skipVerifyOnUnreachable: verify === "offline_ok",
    });
    const accepted = result.added.length + result.updated.length;
    if (accepted === 0 && result.rejected.length > 0) {
      return res.status(401).json({
        success: false,
        ...result,
        message: result.rejected[0].reason || "No valid Manus API keys were verified.",
      });
    }
    return res.json({
      success: true,
      ...result,
      message:
        result.rejected.length > 0
          ? `Added/updated ${accepted} Manus account(s); ${result.rejected.length} rejected (${result.rejected[0].reason}).`
          : `Added/updated ${accepted} Manus account(s). ${result.poolStatus.activeCount} account(s) active.`,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || "Failed to register Manus account(s).",
    });
  }
});

llmRouter.patch("/api/manus/accounts/:id", async (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ success: false, message: "Cross-origin Manus pool changes are blocked." });
  }
  const id = String(req.params.id || "").trim();
  const { enabled, label, resetStatus } = req.body || {};
  const updated = updateManusAccount(id, {
    enabled: typeof enabled === "boolean" ? enabled : undefined,
    label: typeof label === "string" ? label : undefined,
    resetStatus: Boolean(resetStatus),
  });
  if (!updated) {
    return res.status(404).json({ success: false, message: "Manus account not found." });
  }
  return res.json({
    success: true,
    account: updated,
    poolStatus: getManusPoolStatus(),
    message: `Updated ${updated.label}.`,
  });
});

llmRouter.delete("/api/manus/accounts/:id", (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ success: false, message: "Cross-origin Manus pool changes are blocked." });
  }
  const id = String(req.params.id || "").trim();
  const removed = removeManusAccount(id);
  if (!removed) {
    return res.status(404).json({ success: false, message: "Manus account not found." });
  }
  return res.json({
    success: true,
    poolStatus: getManusPoolStatus(),
    message: "Manus account removed from pool.",
  });
});

llmRouter.post("/api/manus/rotate", (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ success: false, message: "Cross-origin Manus pool changes are blocked." });
  }
  const nextAcc = rotateManusAccountCursor();
  if (!nextAcc) {
    return res.status(400).json({ success: false, message: "No active Manus accounts available to rotate." });
  }
  return res.json({
    success: true,
    activeAccount: nextAcc,
    poolStatus: getManusPoolStatus(),
    message: `Rotated Manus cursor to ${nextAcc.label} (${nextAcc.maskedKey}).`,
  });
});

llmRouter.post("/api/manus/clear-cooldowns", (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ success: false, message: "Cross-origin Manus pool changes are blocked." });
  }
  const cleared = clearAllManusCooldowns();
  return res.json({
    success: true,
    cleared,
    poolStatus: getManusPoolStatus(),
    message: `Reset status on ${cleared} Manus account(s).`,
  });
});

llmRouter.post("/api/manus/completions", async (req, res) => {
  const {
    model = "manus-1.6",
    prompt = "",
    messages = [],
    systemPrompt,
    mode = "pool",
    accountId,
  } = req.body || {};

  const effectiveSystem = resolveCustomSystemPromptForModel(
    model,
    typeof systemPrompt === "string" ? systemPrompt : undefined
  );

  try {
    if (mode === "all") {
      const fanOut = await executeManusCompletionAllAccounts({
        model,
        prompt: String(prompt || ""),
        messages: Array.isArray(messages) ? messages : undefined,
        systemPrompt: effectiveSystem || undefined,
      });
      return res.json({
        success: true,
        mode: "all",
        model,
        ...fanOut,
        poolStatus: getManusPoolStatus(),
      });
    }

    const result = await executeManusCompletion({
      model,
      prompt: String(prompt || ""),
      messages: Array.isArray(messages) ? messages : undefined,
      systemPrompt: effectiveSystem || undefined,
      accountId: typeof accountId === "string" && accountId.trim() ? accountId.trim() : undefined,
    });
    return res.json({
      success: true,
      mode: "pool",
      model,
      text: result.text,
      taskId: result.taskId,
      accountUsed: result.accountUsed,
      swapped: result.swapped,
      latencyMs: result.latencyMs,
      poolStatus: getManusPoolStatus(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      error: err?.message || "Manus completion failed.",
      poolStatus: getManusPoolStatus(),
    });
  }
});

// Keep verifyManusApiKey referenced so unused import lint stays clean if needed
void verifyManusApiKey;

