import { Router } from "express";
import crypto from "crypto";
import { LLM_PROVIDERS_CONFIG, generateGeminiContent } from "../llmService";

export interface CopilotDeviceSession {
  userCode: string;
  deviceCode: string;
  verificationUri: string;
  expiresIn: number;
  createdAt: number;
  authorized: boolean;
  username?: string;
  plan?: string;
}

export interface CopilotConnectedState {
  connected: boolean;
  username: string;
  plan: string;
  token?: string;
  authorizedAt?: string;
}

interface CopilotClientInfo {
  id: string;
  name: string;
  ip: string;
  lastSeen: string;
  userAgent: string;
  requests: number;
}

interface CopilotRequestLog {
  id: string;
  timestamp: string;
  model: string;
  client: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  status: number;
}

const GITHUB_COPILOT_CLIENT_ID = "Iv1.b507a08c87ecfe98";
const COPILOT_DEVICE_SESSIONS = new Map<string, CopilotDeviceSession>();

let COPILOT_CONNECTED_STATE: CopilotConnectedState = {
  connected: false,
  username: "",
  plan: "",
};

let COPILOT_GATEWAY_API_KEY = `af_copilot_live_${crypto.randomBytes(16).toString("hex")}`;
let COPILOT_GATEWAY_ENABLED = true;
let COPILOT_GATEWAY_TOTAL_CALLS = 0;
let COPILOT_GATEWAY_TOTAL_TOKENS = 0;
const COPILOT_ACTIVE_CLIENTS: CopilotClientInfo[] = [];
const COPILOT_REQUEST_LOGS: CopilotRequestLog[] = [];

export function getCopilotState(): CopilotConnectedState {
  return COPILOT_CONNECTED_STATE;
}

export function setCopilotConnectedState(next: CopilotConnectedState) {
  COPILOT_CONNECTED_STATE = next;
}

export function getCopilotGatewayStats() {
  return {
    enabled: COPILOT_GATEWAY_ENABLED,
    totalCalls: COPILOT_GATEWAY_TOTAL_CALLS,
  };
}

const applyGatewayCors = (res: any) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key");
};

export const copilotGatewayRouter = Router();

copilotGatewayRouter.post("/api/copilot/device-code", async (_req, res) => {
  try {
    const ghRes = await fetch("https://github.com/login/device/code", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: GITHUB_COPILOT_CLIENT_ID,
        scope: "read:user",
      }),
    });

    if (ghRes.ok) {
      const ghData: any = await ghRes.json();
      if (ghData.user_code && ghData.device_code) {
        const userCode = ghData.user_code;
        const rawUserCode = userCode.replace(/[^A-Za-z0-9]/g, "");
        const deviceCode = ghData.device_code;
        const verificationUri = ghData.verification_uri || "https://github.com/login/device";

        const session: CopilotDeviceSession = {
          userCode,
          deviceCode,
          verificationUri,
          expiresIn: ghData.expires_in || 900,
          createdAt: Date.now(),
          authorized: false,
          plan: "GitHub Copilot",
        };

        const now = Date.now();
        for (const [k, s] of COPILOT_DEVICE_SESSIONS) {
          if (now - s.createdAt > (s.expiresIn || 900) * 1000) {
            COPILOT_DEVICE_SESSIONS.delete(k);
          }
        }
        while (COPILOT_DEVICE_SESSIONS.size >= 100) {
          const oldest = COPILOT_DEVICE_SESSIONS.keys().next().value;
          if (oldest === undefined) break;
          COPILOT_DEVICE_SESSIONS.delete(oldest);
        }
        COPILOT_DEVICE_SESSIONS.set(deviceCode, session);

        return res.json({
          userCode,
          rawUserCode,
          deviceCode,
          verificationUri,
          expiresIn: session.expiresIn,
          interval: ghData.interval || 5,
          message: "Official GitHub Copilot code generated. Enter this 8-character code at https://github.com/login/device.",
        });
      }
    }
  } catch (err) {
    console.warn("GitHub device code API call notice:", err);
  }

  return res.status(503).json({
    error: "GitHub device-code endpoint did not return a valid code. No local fallback code was generated.",
    success: false,
  });
});

copilotGatewayRouter.post("/api/copilot/verify-token", async (req, res) => {
  const { deviceCode, token } = req.body || {};

  if (token && typeof token === "string" && token.trim()) {
    const cleanToken = token.trim();
    let username = "";
    const plan = "GitHub Copilot";
    try {
      const userRes = await fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          "User-Agent": "AgentForge/2.0",
        },
      });
      if (!userRes.ok) {
        return res.status(401).json({
          success: false,
          connected: false,
          message: `GitHub token verification failed (HTTP ${userRes.status}).`,
        });
      }
      const uData: any = await userRes.json();
      username = String(uData?.login || "").trim();
    } catch (err: any) {
      return res.status(503).json({
        success: false,
        connected: false,
        message: err?.message || "Failed to contact GitHub to verify token.",
      });
    }

    if (!username) {
      return res.status(401).json({
        success: false,
        connected: false,
        message: "GitHub token did not resolve to an authenticated user.",
      });
    }

    COPILOT_CONNECTED_STATE = {
      connected: true,
      username,
      plan,
      token: cleanToken,
      authorizedAt: new Date().toISOString(),
    };
    return res.json({
      success: true,
      connected: true,
      username: COPILOT_CONNECTED_STATE.username,
      plan: COPILOT_CONNECTED_STATE.plan,
      modelCount: LLM_PROVIDERS_CONFIG.githubcopilot.sampleModels.length,
      sampleModels: LLM_PROVIDERS_CONFIG.githubcopilot.sampleModels,
      message: `GitHub Copilot token authenticated (@${username}).`,
      timestamp: new Date().toISOString(),
    });
  }

  if (!deviceCode) {
    return res.status(400).json({
      success: false,
      message: "Device code or GitHub token is required for verification.",
    });
  }

  try {
    const ghTokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: GITHUB_COPILOT_CLIENT_ID,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      }),
    });

    if (ghTokenRes.ok) {
      const ghTokenData: any = await ghTokenRes.json();
      if (ghTokenData.access_token) {
        const plan = "GitHub Copilot";
        const userRes = await fetch("https://api.github.com/user", {
          headers: {
            Authorization: `Bearer ${ghTokenData.access_token}`,
            "User-Agent": "AgentForge/2.0",
          },
        });
        if (!userRes.ok) {
          return res.status(401).json({
            success: false,
            connected: false,
            message: `GitHub user profile check failed (HTTP ${userRes.status}).`,
          });
        }
        const uData: any = await userRes.json();
        const username = String(uData?.login || "").trim();
        if (!username) {
          return res.status(401).json({
            success: false,
            connected: false,
            message: "GitHub OAuth token did not return a user login.",
          });
        }

        COPILOT_CONNECTED_STATE = {
          connected: true,
          username,
          plan,
          token: ghTokenData.access_token,
          authorizedAt: new Date().toISOString(),
        };

        return res.json({
          success: true,
          connected: true,
          username,
          plan,
          modelCount: LLM_PROVIDERS_CONFIG.githubcopilot.sampleModels.length,
          sampleModels: LLM_PROVIDERS_CONFIG.githubcopilot.sampleModels,
          message: `GitHub Copilot authorized (@${username}).`,
          token: ghTokenData.access_token,
          timestamp: new Date().toISOString(),
        });
      }

      if (ghTokenData.error === "authorization_pending") {
        return res.json({
          success: false,
          pending: true,
          message: "Authorization pending on GitHub. Please enter code at github.com/login/device and tap Continue.",
        });
      }

      if (ghTokenData.error === "slow_down") {
        return res.json({
          success: false,
          pending: true,
          message: "Please wait a few seconds before checking again.",
        });
      }

      if (ghTokenData.error === "expired_token") {
        return res.status(400).json({
          success: false,
          expired: true,
          message: "Code expired. Please request a new code.",
        });
      }
    }
  } catch (err) {
    console.warn("GitHub device code verification notice:", err);
  }

  return res.status(401).json({
    success: false,
    connected: false,
    error: "Device-code verification did not yield a GitHub access token. Connection not established.",
  });
});

copilotGatewayRouter.get("/api/copilot/status", (_req, res) => {
  res.json({
    ...COPILOT_CONNECTED_STATE,
    modelCount: 8,
    sampleModels: LLM_PROVIDERS_CONFIG.githubcopilot.sampleModels,
  });
});

copilotGatewayRouter.post("/api/copilot/disconnect", (_req, res) => {
  COPILOT_CONNECTED_STATE = {
    connected: false,
    username: "",
    plan: "",
  };
  res.json({
    success: true,
    connected: false,
    message: "GitHub Copilot disconnected successfully.",
  });
});

copilotGatewayRouter.post("/api/copilot/auto-authorize", (_req, res) => {
  return res.status(400).json({
    success: false,
    connected: false,
    error: "Automatic Copilot authorization is not supported. Complete the real GitHub device-code flow.",
  });
});

copilotGatewayRouter.get("/api/copilot/gateway", (_req, res) => {
  res.json({
    enabled: COPILOT_GATEWAY_ENABLED,
    apiKey: COPILOT_GATEWAY_API_KEY,
    connectedUser: COPILOT_CONNECTED_STATE.connected ? COPILOT_CONNECTED_STATE.username : "",
    copilotConnected: COPILOT_CONNECTED_STATE.connected,
    totalCalls: COPILOT_GATEWAY_TOTAL_CALLS,
    totalTokens: COPILOT_GATEWAY_TOTAL_TOKENS,
    activeClients: COPILOT_ACTIVE_CLIENTS,
    requestHistory: COPILOT_REQUEST_LOGS.slice(-15),
    models: LLM_PROVIDERS_CONFIG.githubcopilot.sampleModels,
    endpoints: {
      chatCompletions: "/api/v1/chat/completions",
      models: "/api/v1/models",
      completions: "/api/v1/completions",
      embeddings: "/api/v1/embeddings",
    },
  });
});

copilotGatewayRouter.post("/api/copilot/gateway/regenerate-key", (_req, res) => {
  COPILOT_GATEWAY_API_KEY = `af_copilot_live_${crypto.randomBytes(16).toString("hex")}`;
  res.json({
    success: true,
    apiKey: COPILOT_GATEWAY_API_KEY,
    message: "New Copilot Gateway API key generated successfully.",
  });
});

copilotGatewayRouter.post("/api/copilot/gateway/toggle", (req, res) => {
  COPILOT_GATEWAY_ENABLED = req.body.enabled !== false;
  res.json({
    success: true,
    enabled: COPILOT_GATEWAY_ENABLED,
    message: `Copilot API Gateway ${COPILOT_GATEWAY_ENABLED ? "enabled" : "disabled"}.`,
  });
});

copilotGatewayRouter.options("/api/v1/*", (_req, res) => {
  applyGatewayCors(res);
  res.sendStatus(200);
});
copilotGatewayRouter.options("/copilot/v1/*", (_req, res) => {
  applyGatewayCors(res);
  res.sendStatus(200);
});

const handleGatewayModels = (_req: any, res: any) => {
  applyGatewayCors(res);
  const models = LLM_PROVIDERS_CONFIG.githubcopilot.sampleModels.map((id) => ({
    id,
    object: "model",
    created: 1730000000,
    owned_by: "github-copilot",
    permission: [],
    root: id,
    parent: null,
  }));
  res.json({ object: "list", data: models });
};
copilotGatewayRouter.get("/api/v1/models", handleGatewayModels);
copilotGatewayRouter.get("/copilot/v1/models", handleGatewayModels);

const handleGatewayChat = async (req: any, res: any) => {
  applyGatewayCors(res);
  const startTime = Date.now();

  if (!COPILOT_GATEWAY_ENABLED) {
    return res.status(503).json({
      error: {
        message: "GitHub Copilot API Gateway is currently disabled. Enable it in AgentForge Settings.",
        type: "gateway_disabled",
        code: "service_unavailable",
      },
    });
  }

  const authHeader = String(req.headers.authorization || req.headers["x-api-key"] || req.query.api_key || "");
  const cleanAuth = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!cleanAuth || cleanAuth !== COPILOT_GATEWAY_API_KEY) {
    return res.status(401).json({
      error: {
        message: "Invalid or missing Copilot Gateway API key.",
        type: "invalid_request_error",
        code: "invalid_api_key",
      },
    });
  }

  const userAgent = String(req.headers["user-agent"] || "HTTP Client");
  let clientName = "External Client";
  if (/cursor/i.test(userAgent)) clientName = "Cursor Editor";
  else if (/continue/i.test(userAgent)) clientName = "VS Code (Continue.dev)";
  else if (/python/i.test(userAgent)) clientName = "Python (OpenAI SDK)";
  else if (/curl/i.test(userAgent)) clientName = "curl CLI";
  else if (/node|axios|undici/i.test(userAgent)) clientName = "Node.js Client";
  else if (/cline/i.test(userAgent)) clientName = "Cline (VS Code)";
  else if (/mozilla|chrome|safari/i.test(userAgent)) clientName = "Web Client";

  const existingClient = COPILOT_ACTIVE_CLIENTS.find((c) => c.name === clientName);
  if (existingClient) {
    existingClient.requests++;
    existingClient.lastSeen = new Date().toISOString();
    existingClient.userAgent = userAgent.slice(0, 50);
  } else {
    COPILOT_ACTIVE_CLIENTS.push({
      id: `c_${Date.now()}`,
      name: clientName,
      ip: req.ip || "127.0.0.1",
      lastSeen: new Date().toISOString(),
      userAgent: userAgent.slice(0, 50),
      requests: 1,
    });
  }

  const { model = "copilot-gpt-4o", messages = [], stream = false } = req.body || {};

  let fullPrompt = "";
  if (Array.isArray(messages) && messages.length > 0) {
    fullPrompt =
      messages
        .map((m: any) => `${String(m.role || "user").toUpperCase()}: ${String(m.content || "")}`)
        .join("\n\n") + "\n\nASSISTANT:";
  } else {
    fullPrompt = String(req.body?.prompt || "");
  }
  if (!fullPrompt.trim()) {
    return res.status(400).json({
      error: {
        message: "messages or prompt is required.",
        type: "invalid_request_error",
        code: "missing_input",
      },
    });
  }

  const promptTokens = Math.max(1, Math.round(fullPrompt.length / 4));

  let replyText = "";
  try {
    replyText = await generateGeminiContent(fullPrompt, "gemini-4-hydrogen");
  } catch (err: any) {
    return res.status(503).json({
      error: {
        message: err?.message || "No real model response was produced. Copilot gateway did not call a connected provider successfully.",
        type: "upstream_unavailable",
        code: "service_unavailable",
      },
    });
  }
  if (!replyText || !replyText.trim()) {
    return res.status(503).json({
      error: {
        message: "No real model response was produced. Copilot gateway did not call a connected provider successfully.",
        type: "upstream_unavailable",
        code: "service_unavailable",
      },
    });
  }

  const completionTokens = Math.max(1, Math.round(replyText.length / 4));
  const latencyMs = Date.now() - startTime;

  COPILOT_GATEWAY_TOTAL_CALLS++;
  COPILOT_GATEWAY_TOTAL_TOKENS += promptTokens + completionTokens;
  COPILOT_REQUEST_LOGS.push({
    id: `req_${Date.now()}`,
    timestamp: new Date().toISOString(),
    model,
    client: clientName,
    promptTokens,
    completionTokens,
    latencyMs,
    status: 200,
  });
  if (COPILOT_REQUEST_LOGS.length > 30) COPILOT_REQUEST_LOGS.shift();

  if (stream) {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const completionId = `chatcmpl-${Date.now()}`;
    const words = replyText.split(" ");
    for (let i = 0; i < words.length; i++) {
      const chunk = (i === 0 ? "" : " ") + words[i];
      const data = {
        id: completionId,
        object: "chat.completion.chunk",
        created: Math.floor(Date.now() / 1000),
        model,
        choices: [{ index: 0, delta: { content: chunk }, finish_reason: null }],
      };
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    }
    res.write(
      `data: {"id":"${completionId}","object":"chat.completion.chunk","created":${Math.floor(Date.now() / 1000)},"model":"${model}","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n`
    );
    res.write("data: [DONE]\n\n");
    return res.end();
  }

  res.json({
    id: `chatcmpl-${Date.now()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    system_fingerprint: "fp_af_copilot_bridge",
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: replyText },
        finish_reason: "stop",
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  });
};

copilotGatewayRouter.post("/api/v1/chat/completions", handleGatewayChat);
copilotGatewayRouter.post("/copilot/v1/chat/completions", handleGatewayChat);

const handleGatewayCompletions = async (req: any, res: any) => {
  applyGatewayCors(res);
  if (!COPILOT_GATEWAY_ENABLED) {
    return res.status(503).json({
      error: {
        message: "GitHub Copilot API Gateway is currently disabled. Enable it in AgentForge Settings.",
        type: "gateway_disabled",
        code: "service_unavailable",
      },
    });
  }
  const authHeader = String(req.headers.authorization || req.headers["x-api-key"] || req.query.api_key || "");
  const cleanAuth = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!cleanAuth || cleanAuth !== COPILOT_GATEWAY_API_KEY) {
    return res.status(401).json({
      error: {
        message: "Invalid or missing Copilot Gateway API key.",
        type: "invalid_request_error",
        code: "invalid_api_key",
      },
    });
  }
  const { prompt = "", model = "copilot-codex-v2" } = req.body || {};
  if (!String(prompt).trim()) {
    return res.status(400).json({
      error: {
        message: "prompt is required.",
        type: "invalid_request_error",
        code: "missing_input",
      },
    });
  }
  try {
    const replyText = await generateGeminiContent(String(prompt), "gemini-4-hydrogen");
    res.json({
      id: `cmpl-${Date.now()}`,
      object: "text_completion",
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{ text: replyText, index: 0, finish_reason: "stop" }],
      usage: {
        prompt_tokens: Math.max(1, Math.round(String(prompt).length / 4)),
        completion_tokens: Math.max(1, Math.round(replyText.length / 4)),
        total_tokens: Math.max(2, Math.round((String(prompt).length + replyText.length) / 4)),
      },
    });
  } catch (err: any) {
    res.status(503).json({
      error: {
        message: err?.message || "No real completion was produced.",
        type: "upstream_unavailable",
        code: "service_unavailable",
      },
    });
  }
};
copilotGatewayRouter.post("/api/v1/completions", handleGatewayCompletions);
copilotGatewayRouter.post("/copilot/v1/completions", handleGatewayCompletions);

const handleGatewayEmbeddings = (_req: any, res: any) => {
  applyGatewayCors(res);
  res.status(503).json({
    error: {
      message: "Embeddings endpoint is not backed by a real model call. No embedding was computed.",
      type: "not_implemented",
      code: "service_unavailable",
    },
  });
};
copilotGatewayRouter.get("/api/v1/embeddings", handleGatewayEmbeddings);
copilotGatewayRouter.post("/api/v1/embeddings", handleGatewayEmbeddings);
copilotGatewayRouter.get("/copilot/v1/embeddings", handleGatewayEmbeddings);
copilotGatewayRouter.post("/copilot/v1/embeddings", handleGatewayEmbeddings);
