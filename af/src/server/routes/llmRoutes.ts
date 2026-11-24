import { Router } from "express";
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import {
  ARTIFACTS_ROOT,
  RESPONSE_CACHE,
  LLM_PROVIDERS_CONFIG,
  VENICE_ACCOUNT_POOL,
  VENICE_SWAP_LOGS,
  VeniceAccount,
  getEngineMetrics,
  refreshVenicePool,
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
} from "../llmService";
import { setCopilotConnectedState } from "./copilotGatewayRoutes";

const execFileAsync = promisify(execFile);

export const llmRouter = Router();

llmRouter.post("/api/models/generate", async (req, res) => {
  try {
    const { prompt, model, messages, temperature } = req.body || {};
    const m = model || "abliteration-llama-3.3-70b-instruct";
    const p = prompt || "Hello";
    const text = await executeUniversalModelCompletion({
      model: m,
      prompt: p,
      messages,
      temperature: temperature ? Number(temperature) : 0.7,
    });
    res.json({ success: true, text, model: m });
  } catch (err: any) {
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
  res.json(Object.values(LLM_PROVIDERS_CONFIG));
});

llmRouter.post("/api/llm/test-provider", async (req, res) => {
  const { providerId, apiKey } = req.body || {};
  const cleanKey = String(apiKey || "").trim();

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
    const { model = "venice-llama-3.3-70b", prompt = "", messages = [], temperature = 0.7 } = req.body || {};
    const msgList = Array.isArray(messages) && messages.length > 0 ? messages : undefined;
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
