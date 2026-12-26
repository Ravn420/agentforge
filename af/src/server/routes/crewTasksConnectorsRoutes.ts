import { Router } from "express";
import { AGENTS, CREW_PRESETS } from "../../shared/agentsCatalog";
import { carnivalTasks } from "../carnivalTasks";
import { ai, generateGeminiContent } from "../llmService";
import {
  startSelfImprovementMission,
  getSelfImprovementStatus,
  cancelSelfImprovement,
  rollbackSelfImprovementFix,
} from "../../server_self_improvement";
import {
  clearUnityConfig,
  isUnityConfigured,
  syncUnityFromConnectorAuth,
} from "../unity/unityClient";
import { getConfiguredGameDevMap, getGameDevConnector } from "../gamedev/registry";
import { clearConnectorCredentials } from "../gamedev/security";

const activeConnectors: Record<string, boolean> = {};

function hydrateUnityConnectorState() {
  if (isUnityConfigured()) {
    activeConnectors["Unity"] = true;
  }
  Object.assign(activeConnectors, getConfiguredGameDevMap());
}
hydrateUnityConnectorState();

export function getActiveConnectorsCount(): number {
  hydrateUnityConnectorState();
  return Object.values(activeConnectors).filter(Boolean).length;
}

function toUiTask(t: any) {
  return {
    id: t.id,
    emoji: t.emoji || "🕒",
    name: t.title,
    when: t.when || "",
    status: t.status === "paused" ? "paused" : t.status === "completed" || t.status === "failed" ? "done" : "active",
    title: t.title,
    goal: t.goal,
    autonomy_level: t.autonomy_level,
    provider: t.provider,
    model_id: t.model_id,
  };
}

export const crewTasksConnectorsRouter = Router();

crewTasksConnectorsRouter.get("/api/crew/presets", (_req, res) => {
  res.json({ agents: AGENTS, presets: CREW_PRESETS });
});

crewTasksConnectorsRouter.get("/api/connectors", (_req, res) => {
  activeConnectors["Unity"] = isUnityConfigured();
  const gdMap = getConfiguredGameDevMap();
  for (const [k, v] of Object.entries(gdMap)) {
    activeConnectors[k] = v;
  }
  res.json(activeConnectors);
});

crewTasksConnectorsRouter.post("/api/connectors/auth", (req, res) => {
  const { name, active, authType, credentials } = req.body || {};
  const cleanName = String(name || "").trim();
  if (!cleanName) {
    return res.status(400).json({ success: false, error: "Connector name is required." });
  }
  if (active === false) {
    activeConnectors[cleanName] = false;
    if (cleanName === "Unity") {
      try {
        clearUnityConfig();
      } catch {
        // ignore missing file on clear
      }
    } else {
      const gdSpec = getGameDevConnector(cleanName);
      if (gdSpec && gdSpec.requiresKey) {
        try {
          clearConnectorCredentials(gdSpec);
        } catch {
          // ignore
        }
      }
    }
    return res.json({ success: true, name: cleanName, active: false });
  }
  if (authType === "oauth") {
    return res.status(501).json({
      success: false,
      error: `OAuth integration for ${cleanName} requires configuring provider OAuth credentials first.`,
    });
  }
  if (cleanName === "Unity") {
    try {
      const config = syncUnityFromConnectorAuth(credentials);
      activeConnectors["Unity"] = config.connected;
      return res.json({ success: true, name: cleanName, active: config.connected, config });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || "Invalid Unity credentials.",
      });
    }
  }
  const vals =
    credentials && typeof credentials === "object"
      ? Object.values(credentials).map((v) => String(v || "").trim()).filter(Boolean)
      : [];
  if (vals.length === 0) {
    return res.status(400).json({
      success: false,
      error: `Credentials or API key are required to connect ${cleanName}.`,
    });
  }
  activeConnectors[cleanName] = true;
  res.json({ success: true, name: cleanName, active: true });
});

crewTasksConnectorsRouter.get("/api/self-improvement/status", (_req, res) => {
  res.json(getSelfImprovementStatus());
});

crewTasksConnectorsRouter.post("/api/self-improvement/start", async (req, res) => {
  const { brainstormRounds, userPrompt } = req.body || {};
  const rounds = brainstormRounds ? Math.min(25, Math.max(3, Number(brainstormRounds))) : 3;
  const job = await startSelfImprovementMission(ai, rounds, userPrompt);
  res.json({ success: true, job });
});

crewTasksConnectorsRouter.post("/api/self-improvement/cancel", (_req, res) => {
  const success = cancelSelfImprovement();
  res.json({ success });
});

crewTasksConnectorsRouter.get("/api/self-improvement/patches", (_req, res) => {
  const { history } = getSelfImprovementStatus();
  const keptJobs = history.filter(
    (job) =>
      job.appliedFixes?.some((f) => f.status === "verified") ||
      (job.qualityGateStatus === "passed" && (job.summary?.totalOptimizations || 0) > 0)
  );
  const patches = keptJobs.map((job, idx) => {
    const fix = job.appliedFixes?.find((f) => f.status === "verified") || job.appliedFixes?.[0];
    const num = keptJobs.length - idx;
    return {
      icon: "🛠️",
      title: fix?.description || job.userPrompt || fix?.file || "Verified optimization",
      file: fix?.file || "",
      version: `v2.0.${num}`,
      n: num,
      jobId: job.id,
      status: fix?.status || "verified",
    };
  });
  res.json({
    version: `v2.0.${patches.length}`,
    patches,
    latest: patches[0] || null,
  });
});

crewTasksConnectorsRouter.post("/api/self-improvement/rollback", (req, res) => {
  const { jobId, filePath } = req.body || {};
  if (!jobId || !filePath) return res.status(400).json({ error: "Missing jobId or filePath" });
  const result = rollbackSelfImprovementFix(jobId, filePath);
  res.json(result);
});

crewTasksConnectorsRouter.get("/api/self-improvement/memory-search", (req, res) => {
  const queryStr = String(req.query.q || "").toLowerCase();
  const status = getSelfImprovementStatus();
  const matches = status.history.filter(
    (job) =>
      job.domainVectorTags?.some((t) => t.includes(queryStr)) ||
      job.logs?.some((l) => l.message.toLowerCase().includes(queryStr)) ||
      job.appliedFixes?.some((f) => f.description.toLowerCase().includes(queryStr))
  );
  res.json({ query: queryStr, total: matches.length, vectorResults: matches });
});

crewTasksConnectorsRouter.get("/api/tasks", (_req, res) => {
  res.json(carnivalTasks.list().map(toUiTask));
});

crewTasksConnectorsRouter.get("/api/tasks/:id", (req, res) => {
  const t = carnivalTasks.get(req.params.id);
  if (!t) return res.status(404).json({ error: "not found" });
  res.json({
    ...toUiTask(t),
    steps: carnivalTasks.steps(t.id),
    messages: carnivalTasks.messages(t.id),
    deliverables: carnivalTasks.deliverables(t.id),
  });
});

crewTasksConnectorsRouter.post("/api/tasks", (req, res) => {
  const body = req.body || {};
  const task = carnivalTasks.create({
    title: body.title || body.name || "New task",
    goal: body.goal || body.name || "No goal given",
    emoji: body.emoji,
    when: body.when,
    status: body.status === "paused" ? "paused" : "queued",
    autonomy_level: body.autonomy_level,
    provider: body.provider,
    model_id: body.model_id,
    max_steps: body.max_steps,
  });
  carnivalTasks.addMessage(task.id, "user", task.goal);
  res.json(toUiTask(task));
});

crewTasksConnectorsRouter.delete("/api/tasks/:id", (req, res) => {
  const ok = carnivalTasks.remove(req.params.id);
  res.json({ success: ok, id: req.params.id });
});

crewTasksConnectorsRouter.get("/api/tasks/:id/steps", (req, res) => {
  res.json(carnivalTasks.steps(req.params.id));
});

crewTasksConnectorsRouter.post("/api/tasks/:id/steps", (req, res) => {
  const body = req.body || {};
  const step = carnivalTasks.addStep(req.params.id, {
    order_index: body.order_index ?? carnivalTasks.steps(req.params.id).length,
    title: body.title || "Step",
    description: body.description,
    status: body.status || "pending",
  });
  res.json(step);
});

crewTasksConnectorsRouter.get("/api/tasks/:id/messages", (req, res) => {
  res.json(carnivalTasks.messages(req.params.id));
});

crewTasksConnectorsRouter.post("/api/tasks/:id/messages", (req, res) => {
  const body = req.body || {};
  const m = carnivalTasks.addMessage(req.params.id, body.role || "user", body.content || "");
  res.json(m);
});

crewTasksConnectorsRouter.get("/api/tasks/:id/deliverables", (req, res) => {
  res.json(carnivalTasks.deliverables(req.params.id));
});

crewTasksConnectorsRouter.post("/api/tasks/:id/deliverables", (req, res) => {
  const body = req.body || {};
  const d = carnivalTasks.addDeliverable(req.params.id, {
    name: body.name || "artifact",
    file_type: body.file_type || "text",
    content: body.content,
    storage_url: body.storage_url,
    size_bytes: body.size_bytes,
  });
  res.json(d);
});

crewTasksConnectorsRouter.get("/api/tasks/:id/status", (req, res) => {
  const t = carnivalTasks.get(req.params.id);
  if (!t) return res.status(404).json({ error: "not found" });
  res.json({
    id: t.id,
    status: t.status,
    steps: carnivalTasks.steps(t.id).length,
    messages: carnivalTasks.messages(t.id).length,
  });
});

crewTasksConnectorsRouter.post("/api/tasks/:id/plan", async (req, res) => {
  const t = carnivalTasks.get(req.params.id);
  if (!t) return res.status(404).json({ error: "not found" });
  const existing = carnivalTasks.steps(t.id);
  if (existing.length === 0) {
    try {
      const raw = await generateGeminiContent(
        `Create a 4-step execution plan for the task "${t.title}" with goal "${t.goal}". Output ONLY a JSON array of objects with "title" and "description" string fields.`,
        t.model_id || "gemini-4-hydrogen"
      );
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return res.status(502).json({ error: "Planner model did not return a valid step list." });
      }
      parsed.slice(0, 6).forEach((step: any, i: number) =>
        carnivalTasks.addStep(t.id, {
          order_index: i,
          title: String(step?.title || `Step ${i + 1}`),
          description: String(step?.description || t.goal),
          status: "pending",
        })
      );
    } catch (err: any) {
      return res.status(503).json({ error: err?.message || "Failed to generate task plan." });
    }
  }
  carnivalTasks.update(t.id, { status: "queued" });
  res.json({ id: t.id, steps: carnivalTasks.steps(t.id) });
});
