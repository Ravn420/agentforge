import express from "express";
import { executeGameDevAction } from "../gamedev/executor";
import { getGameDevConnector, listGameDevStatuses } from "../gamedev/registry";
import {
  clearConnectorCredentials,
  getMaskedConnectorConfig,
  saveConnectorCredentials,
} from "../gamedev/security";

export const gameDevRouter = express.Router();

function isSameOrigin(req: express.Request): boolean {
  const origin = String(req.headers.origin || "");
  if (!origin) return true;
  try {
    const oHost = new URL(origin).host;
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
      .split(",")[0]
      .trim();
    return Boolean(host && oHost === host);
  } catch {
    return false;
  }
}

function requireSameOrigin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, error: "Cross-origin game connector mutation blocked." });
    return;
  }
  next();
}

gameDevRouter.get("/api/gamedev/connectors", (_req, res) => {
  res.json({ connectors: listGameDevStatuses() });
});

gameDevRouter.get("/api/gamedev/connectors/:id", (req, res) => {
  const spec = getGameDevConnector(req.params.id);
  if (!spec) {
    res.status(404).json({ ok: false, error: "Game connector not found." });
    return;
  }
  res.json({
    spec,
    config: getMaskedConnectorConfig(spec),
  });
});

gameDevRouter.post("/api/gamedev/connectors/:id/config", requireSameOrigin, (req, res) => {
  const spec = getGameDevConnector(req.params.id);
  if (!spec) {
    res.status(404).json({ ok: false, error: "Game connector not found." });
    return;
  }
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const config = saveConnectorCredentials(spec, body);
    res.json({ ok: true, config });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message || "Invalid connector configuration." });
  }
});

gameDevRouter.delete("/api/gamedev/connectors/:id/config", requireSameOrigin, (req, res) => {
  const spec = getGameDevConnector(req.params.id);
  if (!spec) {
    res.status(404).json({ ok: false, error: "Game connector not found." });
    return;
  }
  try {
    const config = clearConnectorCredentials(spec);
    res.json({ ok: true, config });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to clear credentials." });
  }
});

gameDevRouter.post("/api/gamedev/connectors/:id/action", requireSameOrigin, async (req, res) => {
  const spec = getGameDevConnector(req.params.id);
  if (!spec) {
    res.status(404).json({ ok: false, error: "Game connector not found." });
    return;
  }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const actionId = String(body.action || "").trim();
  const args = body.args && typeof body.args === "object" ? body.args : {};
  const approved = Boolean(body.approved);
  if (!actionId) {
    res.status(400).json({ ok: false, error: "Action ID is required." });
    return;
  }
  const result = await executeGameDevAction(spec.id, actionId, args, { approved });
  const status = result.ok
    ? 200
    : result.upstreamStatus && result.upstreamStatus >= 400
    ? result.upstreamStatus
    : 400;
  res.status(status).json(result);
});
