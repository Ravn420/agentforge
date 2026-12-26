import express from "express";
import {
  FINCH_SESSION_COOKIE,
  FINCH_STATE_COOKIE,
  adoptFinchTaskToAgentForge,
  callFinchMcpTool,
  connectWithFinchBearerToken,
  createFinchAuthRequest,
  disconnectFinchSession,
  exchangeFinchAuthCode,
  getFinchConnectionStatus,
  hydrateFinchMcpSession,
  importFinchSkillToBotsStudio,
  isSameOriginFinchMutation,
  listFinchAgentCatalog,
  listFinchMarketTasks,
  parseCookies,
  renderFinchOAuthCallbackHtml,
  searchFinchMarket,
} from "../finchClient";

export const finchRouter = express.Router();

const SESSION_COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const STATE_COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/auth/finch/callback",
  maxAge: 10 * 60 * 1000,
};

function requireSameOrigin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (
    !isSameOriginFinchMutation(
      typeof req.headers.origin === "string" ? req.headers.origin : undefined,
      typeof req.headers.host === "string" ? req.headers.host : undefined,
      typeof req.headers["x-forwarded-host"] === "string"
        ? req.headers["x-forwarded-host"]
        : undefined
    )
  ) {
    res.status(403).json({ error: "Cross-origin Finch mutation blocked." });
    return;
  }
  next();
}

function getSessionIdFromReq(req: express.Request): string | undefined {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[FINCH_SESSION_COOKIE];
}

finchRouter.get("/api/finch/status", (req, res) => {
  const sessionId = getSessionIdFromReq(req);
  res.json(getFinchConnectionStatus(sessionId));
});

finchRouter.get("/api/finch/auth/url", async (_req, res) => {
  try {
    const { url, nonce } = await createFinchAuthRequest();
    res.cookie(FINCH_STATE_COOKIE, nonce, STATE_COOKIE_OPTS);
    res.json({ url });
  } catch (err: any) {
    res.status(400).json({
      error: err?.message || "Failed to initialize Finch OAuth authorization.",
    });
  }
});

async function handleFinchOAuthCallback(req: express.Request, res: express.Response) {
  const oauthErr = typeof req.query.error === "string" ? req.query.error : "";
  const oauthErrDesc =
    typeof req.query.error_description === "string" ? req.query.error_description : "";
  if (oauthErr) {
    res.clearCookie(FINCH_STATE_COOKIE, { ...STATE_COOKIE_OPTS, maxAge: undefined });
    res
      .status(400)
      .setHeader("Content-Type", "text/html; charset=utf-8")
      .send(renderFinchOAuthCallbackHtml(false, oauthErrDesc || oauthErr));
    return;
  }

  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  if (!code || !state) {
    res.clearCookie(FINCH_STATE_COOKIE, { ...STATE_COOKIE_OPTS, maxAge: undefined });
    res
      .status(400)
      .setHeader("Content-Type", "text/html; charset=utf-8")
      .send(renderFinchOAuthCallbackHtml(false, "Missing authorization code or state."));
    return;
  }

  try {
    const cookies = parseCookies(req.headers.cookie);
    const cookieNonce = cookies[FINCH_STATE_COOKIE];
    res.clearCookie(FINCH_STATE_COOKIE, { ...STATE_COOKIE_OPTS, maxAge: undefined });

    const { sessionId } = await exchangeFinchAuthCode({
      code,
      state,
      cookieNonce,
    });
    res.cookie(FINCH_SESSION_COOKIE, sessionId, SESSION_COOKIE_OPTS);
    res
      .status(200)
      .setHeader("Content-Type", "text/html; charset=utf-8")
      .send(renderFinchOAuthCallbackHtml(true));
  } catch (err: any) {
    res
      .status(400)
      .setHeader("Content-Type", "text/html; charset=utf-8")
      .send(
        renderFinchOAuthCallbackHtml(false, err?.message || "Finch token exchange failed.")
      );
  }
}

finchRouter.get("/auth/finch/callback", handleFinchOAuthCallback);
finchRouter.get("/auth/finch/callback/", handleFinchOAuthCallback);

finchRouter.post("/api/finch/auth/token", requireSameOrigin, async (req, res) => {
  try {
    const token = String(req.body?.token || "").trim();
    const existingSession = getSessionIdFromReq(req);
    const { sessionId, status } = await connectWithFinchBearerToken(token, existingSession);
    res.cookie(FINCH_SESSION_COOKIE, sessionId, SESSION_COOKIE_OPTS);
    res.json(status);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to connect Finch bearer token." });
  }
});

finchRouter.post("/api/finch/auth/disconnect", requireSameOrigin, async (req, res) => {
  const sessionId = getSessionIdFromReq(req);
  await disconnectFinchSession(sessionId);
  res.clearCookie(FINCH_SESSION_COOKIE, { ...SESSION_COOKIE_OPTS, maxAge: undefined });
  res.json(getFinchConnectionStatus(undefined));
});

finchRouter.post("/api/finch/mcp/refresh", requireSameOrigin, async (req, res) => {
  try {
    const sessionId = getSessionIdFromReq(req);
    if (!sessionId) {
      return res.status(401).json({ error: "Finch account not connected." });
    }
    const status = await hydrateFinchMcpSession(sessionId);
    res.json(status);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to sync Finch Remote MCP tools." });
  }
});

finchRouter.post("/api/finch/mcp/call", requireSameOrigin, async (req, res) => {
  try {
    const sessionId = getSessionIdFromReq(req);
    const { toolName, args, confirmSpendOrWrite } = req.body || {};
    const out = await callFinchMcpTool({
      sessionId,
      toolName: String(toolName || ""),
      args: args && typeof args === "object" ? args : {},
      confirmSpendOrWrite: Boolean(confirmSpendOrWrite),
    });
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to call Finch MCP tool." });
  }
});

finchRouter.get("/api/finch/market/search", async (req, res) => {
  try {
    const kind = req.query.kind === "agent" ? "agent" : "skill";
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const price =
      req.query.price === "free" || req.query.price === "paid" ? req.query.price : "any";
    const sort =
      req.query.sort === "recent" || req.query.sort === "price" || req.query.sort === "relevance"
        ? req.query.sort
        : undefined;
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
    const data = await searchFinchMarket({ kind, q, category, price, sort, cursor });
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load Finch Market catalog." });
  }
});

finchRouter.get("/api/finch/market/services", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const items = await listFinchAgentCatalog(q);
    res.json({ items });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load Finch Agent Services." });
  }
});

finchRouter.get("/api/finch/market/tasks", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const items = await listFinchMarketTasks(q);
    res.json({ items });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || "Failed to load Finch Market tasks." });
  }
});

finchRouter.post("/api/finch/skills/import", requireSameOrigin, (req, res) => {
  try {
    const body = req.body || {};
    const saved = importFinchSkillToBotsStudio({
      id: body.id ? String(body.id) : undefined,
      slug: body.slug ? String(body.slug) : undefined,
      name: String(body.name || ""),
      summary: String(body.summary || ""),
      category: body.category ? String(body.category) : undefined,
      priceDisplay: body.priceDisplay ? String(body.priceDisplay) : undefined,
      url: body.url ? String(body.url) : undefined,
    });
    res.status(201).json({ skill: saved });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to import Finch skill." });
  }
});

finchRouter.post("/api/finch/tasks/adopt", requireSameOrigin, async (req, res) => {
  try {
    const body = req.body || {};
    const out = await adoptFinchTaskToAgentForge({
      taskId: body.taskId ? String(body.taskId) : undefined,
      title: String(body.title || ""),
      description: String(body.description || ""),
      rewardAmount: body.rewardAmount ? String(body.rewardAmount) : undefined,
      rewardCurrency: body.rewardCurrency ? String(body.rewardCurrency) : undefined,
      url: body.url ? String(body.url) : undefined,
      delegateToManager: body.delegateToManager !== false,
    });
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to adopt Finch task." });
  }
});
