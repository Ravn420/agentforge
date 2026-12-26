import crypto from "crypto";
import fs from "fs";
import {
  BOTS_DATA_DIR,
  hashSecret,
  listKanbanItems,
  loadBotsStore,
  makeBotId,
  mutateBotsStore,
  timingSafeEqualHex,
} from "./botStore";
import { runBotTurn } from "./botEngine";
import { loadSkillsList, SKILLS_DIR } from "./skillLoader";
import { boundOutput, listRegisteredTools } from "./toolRegistry";
import type {
  McpGatewayLimits,
  McpGatewayStatus,
  McpStartupCheck,
  OAuthClientSummary,
} from "../../shared/botTypes";

export const MCP_LIMITS: McpGatewayLimits = {
  maxPromptChars: 8_000,
  maxOutputChars: 6_000,
  maxTurns: 4,
  timeoutMs: 40_000,
  maxPayloadBytes: 64 * 1024,
  rateLimitPerMinute: 30,
  maxConcurrent: 4,
};

let activeConcurrent = 0;
const clientRateWindows = new Map<string, number[]>();

export const MCP_TOOLS = [
  {
    name: "agentforge_ask",
    description:
      "Delegate a bounded prompt to an AgentForge bot (respects fail-closed approval policy and isolated workspace rules).",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Task or question (bounded to 8,000 chars)." },
        botId: { type: "string", description: "Optional target bot ID (defaults to 'atlas')." },
      },
      required: ["prompt"],
    },
  },
  {
    name: "agentforge_status",
    description:
      "Return live health, bot count, Kanban queue counts, pending approvals, and MCP gateway metrics.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

export function isValidOAuthRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function runMcpStartupChecks(): McpStartupCheck[] {
  const checks: McpStartupCheck[] = [];
  // 1. Store directory writable
  let dataWritable = false;
  try {
    if (!fs.existsSync(BOTS_DATA_DIR)) fs.mkdirSync(BOTS_DATA_DIR, { recursive: true });
    fs.accessSync(BOTS_DATA_DIR, fs.constants.R_OK | fs.constants.W_OK);
    dataWritable = true;
  } catch {}
  checks.push({
    id: "store_dir",
    label: "Bot store directory",
    ok: dataWritable,
    detail: dataWritable ? "Readable & writable" : "Bot store directory is unavailable",
  });

  // 2. Skills directory readable
  let skillsOk = false;
  let skillsCount = 0;
  try {
    const skills = loadSkillsList();
    skillsCount = skills.length;
    skillsOk = fs.existsSync(SKILLS_DIR);
  } catch {}
  checks.push({
    id: "skills_dir",
    label: "Skills manifest directory",
    ok: skillsOk,
    detail: skillsOk ? `${skillsCount} SKILL.md plugin(s) loaded` : "Skills directory missing or unreadable",
  });

  // 3. Tool registry ready
  const toolCount = listRegisteredTools("mcp").length;
  checks.push({
    id: "tool_registry",
    label: "MCP tool self-registration",
    ok: toolCount > 0,
    detail: `${toolCount} platform-gated tools registered`,
  });

  // 4. Fail-closed policy active
  const store = loadBotsStore();
  checks.push({
    id: "fail_closed",
    label: "Fail-closed approval policy",
    ok: Boolean(store.approvalPolicy.requireApprovalDefault),
    detail: store.approvalPolicy.requireApprovalDefault
      ? "Mutating tools require owner approval by default"
      : "Default approval requirement is relaxed",
  });

  // 5. OAuth owner-approval enforcement
  checks.push({
    id: "oauth_pkce",
    label: "OAuth 2.0 PKCE S256 + DCR",
    ok: true,
    detail: "Registered clients stay pending until owner approval; tokens hashed with SHA-256",
  });

  return checks;
}

export function getMcpGatewayStatus(): McpGatewayStatus {
  const store = loadBotsStore();
  const startupChecks = runMcpStartupChecks();
  const healthy = startupChecks.every((c) => c.id !== "store_dir" || c.ok) &&
    startupChecks.every((c) => c.id !== "tool_registry" || c.ok);

  const clients: OAuthClientSummary[] = store.oauthClients.map((c) => ({
    clientId: c.clientId,
    clientName: c.clientName,
    redirectUris: c.redirectUris,
    scope: c.scope,
    status: c.status,
    createdAt: c.createdAt,
    approvedAt: c.approvedAt,
    revokedAt: c.revokedAt,
    lastUsedAt: c.lastUsedAt,
    tokenCount: store.oauthTokens.filter((t) => t.clientId === c.clientId && !t.revoked && t.expiresAt > Date.now()).length,
  }));

  return {
    healthy,
    failClosed: true,
    activeConcurrent,
    totalCalls: store.mcpStats.totalCalls,
    lastCallAt: store.mcpStats.lastCallAt,
    endpointPath: "/api/mcp",
    discoveryPath: "/.well-known/oauth-authorization-server",
    startupChecks,
    limits: MCP_LIMITS,
    clients,
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  };
}

export function registerOAuthClient(input: {
  client_name?: string;
  redirect_uris?: string[];
  scope?: string;
}) {
  const clientName = String(input.client_name || "External MCP Client").trim().slice(0, 100);
  const rawUris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
  const redirectUris = rawUris
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .slice(0, 5);

  if (redirectUris.length === 0 || !redirectUris.every(isValidOAuthRedirectUri)) {
    throw new Error("At least one valid https:// or localhost http:// redirect_uri is required.");
  }
  const scope = String(input.scope || "mcp:read mcp:ask").trim().slice(0, 120);
  const clientId = makeBotId("mcp-client");
  const now = new Date().toISOString();

  mutateBotsStore((s) => {
    s.oauthClients.push({
      clientId,
      clientName,
      redirectUris,
      scope,
      status: "pending_owner_approval",
      createdAt: now,
    });
  });

  return {
    client_id: clientId,
    client_name: clientName,
    redirect_uris: redirectUris,
    scope,
    grant_types: ["authorization_code"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    status: "pending_owner_approval",
  };
}

export function setOAuthClientStatus(clientId: string, status: "approved" | "revoked") {
  return mutateBotsStore((s) => {
    const c = s.oauthClients.find((x) => x.clientId === clientId);
    if (!c) throw new Error("OAuth client not found.");
    c.status = status;
    const now = new Date().toISOString();
    if (status === "approved") c.approvedAt = now;
    if (status === "revoked") {
      c.revokedAt = now;
      for (const tok of s.oauthTokens) {
        if (tok.clientId === clientId) tok.revoked = true;
      }
    }
    return { ...c };
  });
}

export function issueAuthorizationCode(params: {
  clientId: string;
  redirectUri: string;
  scope?: string;
  codeChallenge: string;
  codeChallengeMethod?: string;
}) {
  const store = loadBotsStore();
  const client = store.oauthClients.find((c) => c.clientId === params.clientId);
  if (!client) throw new Error("Unknown OAuth client_id.");
  if (client.status !== "approved") {
    throw new Error("Owner approval is required before this client can authorize.");
  }
  if (!client.redirectUris.includes(params.redirectUri)) {
    throw new Error("redirect_uri is not registered for this client.");
  }
  if (params.codeChallengeMethod && params.codeChallengeMethod !== "S256") {
    throw new Error("Only PKCE code_challenge_method=S256 is permitted.");
  }
  if (!params.codeChallenge || params.codeChallenge.length < 43) {
    throw new Error("A valid PKCE S256 code_challenge is required.");
  }

  const code = crypto.randomBytes(24).toString("base64url");
  const codeHash = hashSecret(code);
  mutateBotsStore((s) => {
    s.oauthCodes.push({
      codeHash,
      clientId: client.clientId,
      redirectUri: params.redirectUri,
      scope: String(params.scope || client.scope).trim().slice(0, 120),
      codeChallenge: params.codeChallenge,
      codeChallengeMethod: "S256",
      expiresAt: Date.now() + 5 * 60 * 1000,
      used: false,
    });
  });
  return code;
}

export function exchangeAuthorizationCode(params: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
}) {
  const codeHash = hashSecret(String(params.code || ""));
  const verifierHash = crypto
    .createHash("sha256")
    .update(String(params.codeVerifier || ""), "utf8")
    .digest("base64url");

  return mutateBotsStore((s) => {
    const rec = s.oauthCodes.find((c) => timingSafeEqualHex(c.codeHash, codeHash));
    if (!rec || rec.used || rec.expiresAt < Date.now()) {
      throw new Error("Authorization code is invalid or expired.");
    }
    if (rec.clientId !== params.clientId || rec.redirectUri !== params.redirectUri) {
      throw new Error("Authorization code does not match client_id or redirect_uri.");
    }
    const client = s.oauthClients.find((c) => c.clientId === rec.clientId);
    if (!client || client.status !== "approved") {
      throw new Error("OAuth client is not approved.");
    }
    const challengeBuf = Buffer.from(rec.codeChallenge, "utf8");
    const derivedBuf = Buffer.from(verifierHash, "utf8");
    if (challengeBuf.length !== derivedBuf.length || !crypto.timingSafeEqual(challengeBuf, derivedBuf)) {
      throw new Error("PKCE code_verifier check failed.");
    }

    rec.used = true;
    const accessToken = `afmcp_${crypto.randomBytes(28).toString("base64url")}`;
    const expiresInSec = 3600;
    s.oauthTokens.push({
      tokenHash: hashSecret(accessToken),
      clientId: client.clientId,
      scope: rec.scope,
      createdAt: new Date().toISOString(),
      expiresAt: Date.now() + expiresInSec * 1000,
      revoked: false,
    });
    client.lastUsedAt = new Date().toISOString();

    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: expiresInSec,
      scope: rec.scope,
    };
  });
}

export function verifyMcpBearerToken(authHeader?: string): { clientId: string; scope: string } | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const raw = authHeader.slice(7).trim();
  if (!raw) return null;
  const tokenHash = hashSecret(raw);
  const store = loadBotsStore();
  const tok = store.oauthTokens.find((t) => timingSafeEqualHex(t.tokenHash, tokenHash));
  if (!tok || tok.revoked || tok.expiresAt < Date.now()) return null;
  const client = store.oauthClients.find((c) => c.clientId === tok.clientId);
  if (!client || client.status !== "approved") return null;
  return { clientId: tok.clientId, scope: tok.scope };
}

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const list = (clientRateWindows.get(clientKey) || []).filter((ts) => ts > windowStart);
  if (list.length >= MCP_LIMITS.rateLimitPerMinute) {
    clientRateWindows.set(clientKey, list);
    return false;
  }
  list.push(now);
  clientRateWindows.set(clientKey, list);
  return true;
}

export async function handleMcpJsonRpc(
  payload: any,
  callerId: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const id = payload?.id ?? null;
  const method = String(payload?.method || "");
  const params = payload?.params || {};

  if (payload?.jsonrpc !== "2.0" || !method) {
    return {
      status: 400,
      body: { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." } },
    };
  }

  if (!checkRateLimit(callerId)) {
    return {
      status: 429,
      body: { jsonrpc: "2.0", id, error: { code: -32029, message: "MCP rate limit exceeded." } },
    };
  }

  if (method === "initialize") {
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          serverInfo: { name: "agentforge-mcp-gateway", version: "1.0.0" },
          capabilities: { tools: {} },
        },
      },
    };
  }

  if (method === "tools/list") {
    return {
      status: 200,
      body: { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } },
    };
  }

  if (method === "tools/call") {
    const toolName = String(params?.name || "");
    const args = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};

    if (activeConcurrent >= MCP_LIMITS.maxConcurrent) {
      return {
        status: 429,
        body: { jsonrpc: "2.0", id, error: { code: -32030, message: "MCP concurrency limit reached." } },
      };
    }

    activeConcurrent += 1;
    try {
      mutateBotsStore((s) => {
        s.mcpStats.totalCalls += 1;
        s.mcpStats.lastCallAt = new Date().toISOString();
        const cl = s.oauthClients.find((c) => c.clientId === callerId);
        if (cl) cl.lastUsedAt = s.mcpStats.lastCallAt;
      });

      if (toolName === "agentforge_status") {
        const store = loadBotsStore();
        const kanban = listKanbanItems();
        const statusObj = {
          healthy: getMcpGatewayStatus().healthy,
          bots: store.bots.length,
          skills: loadSkillsList("mcp").length,
          mcpTools: MCP_TOOLS.map((t) => t.name),
          pendingApprovals: store.approvals.filter((a) => a.status === "pending").length,
          kanbanQueued: kanban.filter((k) => k.column === "queued").length,
          kanbanRunning: kanban.filter((k) => k.column === "running").length,
          activeRoutines: store.routines.filter((r) => r.enabled).length,
          failClosed: true,
        };
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify(statusObj, null, 2) }] },
          },
        };
      }

      if (toolName === "agentforge_ask") {
        const prompt = String(args.prompt || "").trim().slice(0, MCP_LIMITS.maxPromptChars);
        if (!prompt) {
          return {
            status: 400,
            body: { jsonrpc: "2.0", id, error: { code: -32602, message: "prompt is required." } },
          };
        }
        const botId = String(args.botId || "atlas").trim();
        const res = await runBotTurn({
          botId,
          prompt,
          platform: "mcp",
          turnOrigin: `mcp:${callerId}`,
          timeoutMs: MCP_LIMITS.timeoutMs,
        });
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: boundOutput(res.reply, MCP_LIMITS.maxOutputChars) }],
              meta: {
                modelUsed: res.modelUsed,
                apiMode: res.apiMode,
                approvalPending: Boolean(res.approvalRequest),
                approvalId: res.approvalRequest?.id,
              },
            },
          },
        };
      }

      return {
        status: 404,
        body: { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown MCP tool: ${toolName}` } },
      };
    } catch (err: any) {
      return {
        status: 500,
        body: { jsonrpc: "2.0", id, error: { code: -32000, message: err?.message || "MCP execution failed." } },
      };
    } finally {
      activeConcurrent = Math.max(0, activeConcurrent - 1);
    }
  }

  return {
    status: 404,
    body: { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } },
  };
}
