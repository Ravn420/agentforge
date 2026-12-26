import express from "express";
import {
  clearUnityConfig,
  getMaskedUnityConfig,
  runUnityAction,
  saveUnityConfig,
  testUnityConnectivity,
  UNITY_CAPABILITIES,
  UNITY_COMMAND_PRESETS,
  UNITY_SQL_TEMPLATES,
} from "../unity/unityClient";

export const unityRouter = express.Router();

function isSameOriginRequest(req: express.Request): boolean {
  const origin = String(req.headers.origin || "");
  if (!origin) return true; // non-browser loopback or CLI request
  try {
    const originHost = new URL(origin).host;
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
      .split(",")[0]
      .trim();
    return Boolean(host && originHost === host);
  } catch {
    return false;
  }
}

function requireSameOrigin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (!isSameOriginRequest(req)) {
    res.status(403).json({ ok: false, error: "Cross-origin Unity mutation blocked." });
    return;
  }
  next();
}

unityRouter.get("/api/unity/config", (_req, res) => {
  res.json(getMaskedUnityConfig());
});

unityRouter.get("/api/unity/capabilities", (_req, res) => {
  res.json({
    capabilities: UNITY_CAPABILITIES,
    sqlTemplates: UNITY_SQL_TEMPLATES,
    commandPresets: UNITY_COMMAND_PRESETS,
    notices: [
      "Unity Multiplay Hosting was retired on March 31, 2026 and is intentionally excluded; use Matchmaker with Cloud Code or external dedicated fleets.",
    ],
  });
});

unityRouter.post("/api/unity/config", requireSameOrigin, (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const config = saveUnityConfig({
      organizationId: body.organizationId,
      projectId: body.projectId,
      environmentId: body.environmentId,
      environmentName: body.environmentName,
      serviceAccountKeyId: body.serviceAccountKeyId,
      serviceAccountSecretKey: body.serviceAccountSecretKey,
      buildApiKey: body.buildApiKey,
      plasticServerUrl: body.plasticServerUrl,
      plasticOrg: body.plasticOrg,
      levelPlaySecretKey: body.levelPlaySecretKey,
      levelPlayRefreshToken: body.levelPlayRefreshToken,
      vivoxDomain: body.vivoxDomain,
      vivoxIssuer: body.vivoxIssuer,
      vivoxSecret: body.vivoxSecret,
      mcpBridgeUrl: body.mcpBridgeUrl,
      mcpToken: body.mcpToken,
    });
    res.json({ ok: true, config });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message || "Invalid Unity configuration." });
  }
});

unityRouter.delete("/api/unity/config", requireSameOrigin, (_req, res) => {
  try {
    const config = clearUnityConfig();
    res.json({ ok: true, config });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to clear Unity config." });
  }
});

unityRouter.post("/api/unity/test", requireSameOrigin, async (_req, res) => {
  try {
    const result = await testUnityConnectivity();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      checkedAt: new Date().toISOString(),
      checks: [{ service: "Unity Connector", configured: true, ok: false, message: err?.message || "Test failed." }],
    });
  }
});

unityRouter.post("/api/unity/action", requireSameOrigin, async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = String(body.action || "").trim();
  const args = body.args && typeof body.args === "object" ? body.args : {};
  const approved = Boolean(body.approved);
  if (!action) {
    res.status(400).json({ ok: false, error: "Action ID is required." });
    return;
  }
  const result = await runUnityAction(action, args, { approved });
  const status = result.ok ? 200 : result.upstreamStatus && result.upstreamStatus >= 400 ? result.upstreamStatus : 400;
  res.status(status).json(result);
});
