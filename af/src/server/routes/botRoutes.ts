import express from "express";
import { carnivalTasks } from "../carnivalTasks";
import {
  addBrainEntry,
  buildDefaultBotIdentity,
  cleanupAllResidualFiles,
  cleanupBotResidualFiles,
  deleteBotWorkspaceFile,
  deleteBrainEntry,
  deleteOfficeLayoutPreset,
  listBotWorkspaceFiles,
  listJanitorReport,
  listKanbanItems,
  loadBotsStore,
  makeBotId,
  mutateBotsStore,
  readBotWorkspaceFile,
  resetOfficeLayout,
  sanitizeBotIdentity,
  sanitizeEvalCases,
  sanitizeIdentifier,
  saveOfficeLayoutPreset,
  searchBrainEntries,
  setOfficePaused,
  syncBotIdentityFiles,
  updateBrainEntry,
  writeBotWorkspaceFile,
} from "../bots/botStore";
import {
  decideApprovalRequest,
  dispatchNextQueuedKanbanTask,
  resolveBotRuntime,
  runBotEvalCase,
  runBotRoutineNow,
  runBotTeamMission,
  runBotTurn,
  runGroupChatTurn,
  runManagerDelegation,
  runPluginFork,
  startBotRoutineScheduler,
} from "../bots/botEngine";
import {
  attachOfficeSseClient,
  broadcastOfficeRefresh,
  emitOfficeEvent,
  getOfficeEvents,
  hydrateOfficeEvents,
} from "../bots/officeEvents";
import {
  attachTaskLiveSse,
  getTaskLiveSnapshot,
  isValidLiveTaskKey,
} from "../bots/taskLiveStream";
import { fetchSafeLinkPreview } from "../bots/linkPreview";
import {
  deleteSkillManifest,
  loadSkillsList,
  saveSkillManifest,
} from "../bots/skillLoader";
import { listRegisteredTools, sanitizeToolIdList } from "../bots/toolRegistry";
import {
  mergeBotCapabilities,
  recommendBotCapabilities,
  recommendTeamCapabilities,
  sanitizeSkillIdList,
} from "../bots/capabilityMatcher";
import {
  exchangeAuthorizationCode,
  getMcpGatewayStatus,
  handleMcpJsonRpc,
  issueAuthorizationCode,
  MCP_LIMITS,
  registerOAuthClient,
  setOAuthClientStatus,
  verifyMcpBearerToken,
} from "../bots/mcpGateway";
import type {
  BotPlatform,
  BotProfile,
  BotTeam,
  BotTeamMember,
  BotTeamMode,
  KanbanColumn,
} from "../../shared/botTypes";

export const botRouter = express.Router();

// Hydrate rolling 60-minute office event buffer from disk & persist changes
try {
  hydrateOfficeEvents(loadBotsStore().officeEvents, (events) => {
    mutateBotsStore((s) => {
      s.officeEvents = events;
    });
  });
} catch {
  // ignore initial hydration errors
}

// Start lightweight routine scheduler when module mounts
startBotRoutineScheduler();

function getIssuer(req: express.Request): string {
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000").split(",")[0].trim();
  return `${proto}://${host}`;
}

function isSameOriginOwnerRequest(req: express.Request): boolean {
  const origin = String(req.headers.origin || "");
  if (origin) {
    try {
      const oHost = new URL(origin).host;
      const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
      return Boolean(host && oHost === host);
    } catch {
      return false;
    }
  }
  return true; // direct loopback/same-origin non-browser request
}

function requireOwnerMutation(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!isSameOriginOwnerRequest(req)) {
    res.status(403).json({ error: "Cross-origin owner mutation blocked." });
    return;
  }
  next();
}

const VALID_PLATFORMS: BotPlatform[] = ["web", "mcp", "cli", "routines", "group_chat"];

function buildSnapshotPayload() {
  const store = loadBotsStore();
  const runtimeInfo = resolveBotRuntime();
  return {
    bots: store.bots,
    teams: store.teams,
    delegations: store.delegations,
    skills: loadSkillsList(),
    tools: listRegisteredTools(),
    approvals: [...store.approvals].reverse(),
    approvalPolicy: store.approvalPolicy,
    groupChats: store.groupChats,
    routines: store.routines,
    kanban: listKanbanItems(),
    brain: store.brain,
    brainSettings: store.brainSettings,
    office: store.office,
    officeEvents: getOfficeEvents(),
    mcpStatus: getMcpGatewayStatus(),
    runtimeResolverCount: runtimeInfo.availableProviderCount,
  };
}

// ---------------------------------------------------------------------------
// Unified Snapshot & Real-Time Agent Office Endpoints
// ---------------------------------------------------------------------------
botRouter.get("/api/bots/snapshot", (_req, res) => {
  res.json(buildSnapshotPayload());
});

botRouter.get("/api/bots/office/stream", (req, res) => {
  attachOfficeSseClient(req, res, buildSnapshotPayload());
});

botRouter.get("/api/bots/office/events", (req, res) => {
  const since = req.query.since !== undefined ? Number(req.query.since) : undefined;
  res.json({ events: getOfficeEvents(Number.isFinite(since) ? since : undefined) });
});

botRouter.get("/api/bots/tasks/:taskKey/stream", (req, res) => {
  const taskKey = String(req.params.taskKey || "").trim();
  if (!isValidLiveTaskKey(taskKey)) {
    return res.status(400).json({ error: "Invalid task stream key." });
  }
  attachTaskLiveSse(req, res, taskKey);
});

botRouter.get("/api/bots/link-preview", async (req, res) => {
  const url = String(req.query.url || "").trim();
  if (!url) return res.status(400).json({ error: "URL is required." });
  try {
    const preview = await fetchSafeLinkPreview(url);
    res.json({ preview });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Invalid or blocked URL." });
  }
});

botRouter.post("/api/bots/office/pause", requireOwnerMutation, (req, res) => {
  const paused = Boolean(req.body?.paused);
  const office = setOfficePaused(paused);
  emitOfficeEvent({
    kind: "office_paused",
    summary: paused
      ? "Office paused — scheduled routines and queued dispatch held"
      : "Office resumed — routines and dispatcher active",
  });
  res.json(office);
});

botRouter.get("/api/bots/office/janitor", (_req, res) => {
  res.json({ report: listJanitorReport() });
});

botRouter.post("/api/bots/office/janitor/sweep", requireOwnerMutation, (req, res) => {
  const botId = req.body?.botId ? String(req.body.botId).trim() : undefined;
  if (botId) {
    const removed = cleanupBotResidualFiles(botId);
    emitOfficeEvent({
      kind: "cleanup_completed",
      botId,
      zone: "janitor",
      summary:
        removed.length > 0
          ? `Swept ${removed.length} temp file${removed.length === 1 ? "" : "s"} for ${botId}`
          : `Checked ${botId} workspace — already clean`,
    });
    res.json({ removed: [{ botId, removed }], report: listJanitorReport() });
    return;
  }
  const summary = cleanupAllResidualFiles();
  const totalRemoved = summary.reduce((sum, x) => sum + x.removed.length, 0);
  emitOfficeEvent({
    kind: "cleanup_completed",
    zone: "janitor",
    summary:
      totalRemoved > 0
        ? `Swept ${totalRemoved} temp file${totalRemoved === 1 ? "" : "s"} across ${summary.length} bot${summary.length === 1 ? "" : "s"}`
        : "Janitor sweep completed — all workspaces clean",
  });
  res.json({ removed: summary, report: listJanitorReport() });
});

botRouter.post("/api/bots/office/layouts", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const office = saveOfficeLayoutPreset({
      id: body.id ? String(body.id) : undefined,
      name: body.name ? String(body.name) : undefined,
      theme: body.theme,
      pods: body.pods,
      activateOnly: Boolean(body.activateOnly),
    });
    broadcastOfficeRefresh("Office layout updated");
    res.json(office);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to save layout." });
  }
});

botRouter.delete("/api/bots/office/layouts/:id", requireOwnerMutation, (req, res) => {
  try {
    const office = deleteOfficeLayoutPreset(req.params.id);
    broadcastOfficeRefresh("Office layout removed");
    res.json(office);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to delete layout." });
  }
});

botRouter.post("/api/bots/office/layouts/reset", requireOwnerMutation, (_req, res) => {
  const office = resetOfficeLayout();
  broadcastOfficeRefresh("Office layout reset to default");
  res.json(office);
});

// ---------------------------------------------------------------------------
// Universal Brain (Shared Cross-Bot Memory & Secret Filtering)
// ---------------------------------------------------------------------------
botRouter.get("/api/bots/brain", (req, res) => {
  const store = loadBotsStore();
  const q = String(req.query.q || "").trim();
  const entries = q ? searchBrainEntries(q, 50) : store.brain;
  res.json({ entries, settings: store.brainSettings });
});

botRouter.post("/api/bots/brain", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const entry = addBrainEntry({
      title: String(body.title || ""),
      content: String(body.content || ""),
      category: body.category,
      tags: body.tags,
      authorId: "owner",
      authorName: "Owner",
      pinned: Boolean(body.pinned),
    });
    res.status(201).json(entry);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to save Brain note." });
  }
});

botRouter.patch("/api/bots/brain/settings", requireOwnerMutation, (req, res) => {
  const body = req.body || {};
  const settings = mutateBotsStore((s) => {
    if (typeof body.enabled === "boolean") s.brainSettings.enabled = body.enabled;
    if (typeof body.requireApprovalForBotWrites === "boolean") {
      s.brainSettings.requireApprovalForBotWrites = body.requireApprovalForBotWrites;
    }
    if (typeof body.blockSecrets === "boolean") {
      s.brainSettings.blockSecrets = body.blockSecrets;
    }
    if (body.maxInjectedEntries !== undefined) {
      s.brainSettings.maxInjectedEntries = Math.min(
        20,
        Math.max(1, Number(body.maxInjectedEntries) || 8)
      );
    }
    return { ...s.brainSettings };
  });
  res.json(settings);
});

botRouter.patch("/api/bots/brain/:id", requireOwnerMutation, (req, res) => {
  try {
    const updated = updateBrainEntry(req.params.id, req.body || {});
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to update Brain note." });
  }
});

botRouter.delete("/api/bots/brain/:id", requireOwnerMutation, (req, res) => {
  const ok = deleteBrainEntry(req.params.id);
  if (!ok) return res.status(404).json({ error: "Brain entry not found." });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Bots CRUD + Ask + Isolated Workspace Files
// ---------------------------------------------------------------------------
botRouter.post("/api/bots/recommend-capabilities", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const store = loadBotsStore();
    const type = body.type === "team" ? "team" : "bot";
    if (type === "team") {
      const memberBotIds = Array.isArray(body.memberBotIds)
        ? body.memberBotIds.map((id: any) => String(id || "").trim()).filter(Boolean)
        : undefined;
      const modeRaw = String(body.mode || "").trim().toLowerCase();
      const mode: BotTeamMode | undefined =
        modeRaw === "sequential" || modeRaw === "roundtable" ? modeRaw : undefined;
      const rec = recommendTeamCapabilities({
        name: typeof body.name === "string" ? body.name : "",
        taskFocus: typeof body.taskFocus === "string" ? body.taskFocus : "",
        missionPrompt: typeof body.missionPrompt === "string" ? body.missionPrompt : "",
        mode,
        memberBotIds,
        existingBots: store.bots,
      });
      return res.json({ type: "team", recommendation: rec });
    }
    const rec = recommendBotCapabilities({
      name: typeof body.name === "string" ? body.name : "",
      role: typeof body.role === "string" ? body.role : "",
      description: typeof body.description === "string" ? body.description : "",
      taskContext: typeof body.taskContext === "string" ? body.taskContext : "",
      isManager: Boolean(body.isManager),
      existingBots: store.bots,
    });
    return res.json({ type: "bot", recommendation: rec });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Failed to recommend capabilities." });
  }
});

botRouter.post("/api/bots", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || "").trim().slice(0, 60);
    const role = String(body.role || "Specialist").trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: "Bot name is required." });

    const id = sanitizeIdentifier(body.id || name, 40) || makeBotId("bot");
    const now = new Date().toISOString();
    const platforms = Array.isArray(body.platforms)
      ? body.platforms.filter((p: string): p is BotPlatform => (VALID_PLATFORMS as string[]).includes(p))
      : (["web", "mcp", "group_chat"] as BotPlatform[]);

    const created = mutateBotsStore((s) => {
      if (s.bots.some((b) => b.id === id)) {
        throw new Error(`A bot with id "${id}" already exists.`);
      }
      const provisioned = mergeBotCapabilities({
        name,
        role,
        description: typeof body.description === "string" ? body.description : undefined,
        systemPrompt: typeof body.systemPrompt === "string" ? body.systemPrompt : undefined,
        emoji: typeof body.emoji === "string" ? body.emoji : undefined,
        isManager: Boolean(body.isManager),
        taskContext: typeof body.taskContext === "string" ? body.taskContext : undefined,
        rawEnabledTools: body.enabledTools,
        rawEnabledSkills: body.enabledSkills,
        rawIdentity: body.identity,
        autoAssign: body.autoAssign === true,
        existingBots: s.bots,
      });
      const bot: BotProfile = {
        id,
        name,
        emoji: provisioned.emoji,
        role,
        description: provisioned.description,
        systemPrompt: provisioned.systemPrompt,
        model: String(body.model || "gemini-4-hydrogen").trim().slice(0, 120),
        fallbackModel:
          typeof body.fallbackModel === "string" && body.fallbackModel.trim()
            ? body.fallbackModel.trim().slice(0, 120)
            : undefined,
        temperature:
          typeof body.temperature === "number" && Number.isFinite(body.temperature)
            ? Math.min(1, Math.max(0, Number(body.temperature.toFixed(2))))
            : 0.35,
        status: body.status === "paused" ? "paused" : "active",
        identity: provisioned.identity,
        memory: Array.isArray(body.memory)
          ? body.memory.map((m: any) => String(m || "").trim().slice(0, 400)).filter(Boolean).slice(0, 50)
          : [],
        enabledSkills: provisioned.enabledSkills,
        enabledTools: provisioned.enabledTools,
        platforms: platforms.length > 0 ? platforms : ["web"],
        requireApproval: typeof body.requireApproval === "boolean" ? body.requireApproval : true,
        maxTurns: Math.min(20, Math.max(1, Number(body.maxTurns || 6))),
        maxContextTokens: Math.min(500_000, Math.max(8_000, Number(body.maxContextTokens || 128_000))),
        maxRunsPerHour:
          body.maxRunsPerHour !== undefined
            ? Math.min(500, Math.max(0, Math.round(Number(body.maxRunsPerHour) || 0)))
            : 60,
        timeoutSeconds:
          body.timeoutSeconds !== undefined
            ? Math.min(180, Math.max(5, Math.round(Number(body.timeoutSeconds) || 45)))
            : 45,
        maxOutputChars:
          body.maxOutputChars !== undefined
            ? Math.min(16_000, Math.max(500, Math.round(Number(body.maxOutputChars) || 8_000)))
            : 8_000,
        evalCases: Array.isArray(body.evalCases) ? sanitizeEvalCases(body.evalCases) : [],
        recentRuns: [],
        createdAt: now,
        updatedAt: now,
        runCount: 0,
        isManager: Boolean(body.isManager),
      };
      s.bots.push(bot);
      return bot;
    });
    syncBotIdentityFiles(created);
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create bot." });
  }
});

botRouter.patch("/api/bots/:id", requireOwnerMutation, (req, res) => {
  try {
    const botId = req.params.id;
    const body = req.body || {};
    const updated = mutateBotsStore((s) => {
      const bot = s.bots.find((b) => b.id === botId);
      if (!bot) throw new Error("Bot not found.");
      if (typeof body.name === "string" && body.name.trim()) bot.name = body.name.trim().slice(0, 60);
      if (typeof body.emoji === "string" && body.emoji.trim()) bot.emoji = body.emoji.trim().slice(0, 4);
      if (typeof body.role === "string" && body.role.trim()) bot.role = body.role.trim().slice(0, 60);
      if (typeof body.description === "string") bot.description = body.description.trim().slice(0, 240);
      if (typeof body.systemPrompt === "string") bot.systemPrompt = body.systemPrompt.trim().slice(0, 4000);
      if (typeof body.model === "string" && body.model.trim()) bot.model = body.model.trim().slice(0, 120);
      if (body.fallbackModel === null || body.fallbackModel === "") {
        bot.fallbackModel = undefined;
      } else if (typeof body.fallbackModel === "string" && body.fallbackModel.trim()) {
        bot.fallbackModel = body.fallbackModel.trim().slice(0, 120);
      }
      if (typeof body.temperature === "number" && Number.isFinite(body.temperature)) {
        bot.temperature = Math.min(1, Math.max(0, Number(body.temperature.toFixed(2))));
      }
      if (body.status === "active" || body.status === "paused") {
        bot.status = body.status;
      }
      if (body.identity && typeof body.identity === "object") {
        const current = bot.identity || buildDefaultBotIdentity(bot);
        bot.identity = sanitizeBotIdentity(body.identity, current);
      }
      if (Array.isArray(body.evalCases)) {
        bot.evalCases = sanitizeEvalCases(body.evalCases);
      }
      if (typeof body.requireApproval === "boolean") bot.requireApproval = body.requireApproval;
      if (typeof body.isManager === "boolean") bot.isManager = body.isManager;
      if (Array.isArray(body.memory)) {
        bot.memory = body.memory.map((m: any) => String(m || "").trim().slice(0, 400)).filter(Boolean).slice(0, 50);
      }
      if (Array.isArray(body.enabledSkills)) {
        bot.enabledSkills = sanitizeSkillIdList(body.enabledSkills).valid;
      }
      if (body.enabledTools === null) {
        bot.enabledTools = undefined;
      } else if (Array.isArray(body.enabledTools)) {
        bot.enabledTools = sanitizeToolIdList(body.enabledTools);
      }
      if (Array.isArray(body.platforms)) {
        const clean = body.platforms.filter((p: string): p is BotPlatform => (VALID_PLATFORMS as string[]).includes(p));
        if (clean.length > 0) bot.platforms = clean;
      }
      if (body.maxTurns !== undefined) bot.maxTurns = Math.min(20, Math.max(1, Number(body.maxTurns) || 6));
      if (body.maxContextTokens !== undefined) {
        bot.maxContextTokens = Math.min(500_000, Math.max(8_000, Number(body.maxContextTokens) || 128_000));
      }
      if (body.maxRunsPerHour !== undefined) {
        const val = Number(body.maxRunsPerHour);
        bot.maxRunsPerHour = Number.isFinite(val) ? Math.min(500, Math.max(0, Math.round(val))) : 60;
      }
      if (body.timeoutSeconds !== undefined) {
        const val = Number(body.timeoutSeconds);
        bot.timeoutSeconds = Number.isFinite(val) ? Math.min(180, Math.max(5, Math.round(val))) : 45;
      }
      if (body.maxOutputChars !== undefined) {
        const val = Number(body.maxOutputChars);
        bot.maxOutputChars = Number.isFinite(val) ? Math.min(16_000, Math.max(500, Math.round(val))) : 8_000;
      }
      bot.updatedAt = new Date().toISOString();
      return { ...bot };
    });
    syncBotIdentityFiles(updated);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to update bot." });
  }
});

botRouter.get("/api/bots/:id/agent-card", (req, res) => {
  const store = loadBotsStore();
  const bot = store.bots.find((b) => b.id === req.params.id);
  if (!bot) return res.status(404).json({ error: "Bot not found." });
  const id = bot.identity || buildDefaultBotIdentity(bot);
  const allTools = listRegisteredTools();
  const tools = Array.isArray(bot.enabledTools)
    ? bot.enabledTools
    : allTools.map((t) => t.id);
  res.json({
    schemaVersion: "1.0",
    id: bot.id,
    handle: `@${id.handle}`,
    name: bot.name,
    emoji: bot.emoji,
    role: bot.role,
    version: id.version,
    status: bot.status || "active",
    owner: id.owner,
    description: bot.description,
    tagline: id.tagline,
    accentColor: id.accentColor,
    capabilities: {
      skills: bot.enabledSkills,
      tools,
      toolsMode: Array.isArray(bot.enabledTools) ? "restricted" : "all",
      platforms: bot.platforms,
      isManager: Boolean(bot.isManager),
      streaming: false,
    },
    persona: {
      voiceTone: id.voiceTone,
      verbosity: id.verbosity,
      outputFormat: id.outputFormat,
      principles: id.principles,
      boundaries: id.boundaries,
      handoffs: id.handoffs,
    },
    governance: {
      requireApproval: bot.requireApproval,
      maxTurns: bot.maxTurns,
      maxContextTokens: bot.maxContextTokens,
      maxRunsPerHour: bot.maxRunsPerHour ?? 60,
      timeoutSeconds: bot.timeoutSeconds ?? 45,
      maxOutputChars: bot.maxOutputChars ?? 8000,
      fallbackModel: bot.fallbackModel,
    },
    endpoints: {
      ask: `/api/bots/${encodeURIComponent(bot.id)}/ask`,
      agentCard: `/api/bots/${encodeURIComponent(bot.id)}/agent-card`,
      mcp: "/api/mcp",
    },
  });
});

botRouter.post("/api/bots/:id/sync-identity", requireOwnerMutation, (req, res) => {
  const store = loadBotsStore();
  const bot = store.bots.find((b) => b.id === req.params.id);
  if (!bot) return res.status(404).json({ error: "Bot not found." });
  syncBotIdentityFiles(bot);
  res.json({ success: true, files: ["IDENTITY.md", "SOUL.md"] });
});

botRouter.post("/api/bots/:id/evals/:evalId/run", requireOwnerMutation, async (req, res) => {
  try {
    const result = await runBotEvalCase(req.params.id, req.params.evalId);
    res.json(result);
  } catch (err: any) {
    const status = /not found/i.test(err?.message || "") ? 404 : 400;
    res.status(status).json({ error: err?.message || "Eval run failed." });
  }
});

botRouter.delete("/api/bots/:id", requireOwnerMutation, (req, res) => {
  const botId = req.params.id;
  const removed = mutateBotsStore((s) => {
    const idx = s.bots.findIndex((b) => b.id === botId);
    if (idx === -1) return false;
    s.bots.splice(idx, 1);
    // Keep team rosters consistent when a bot is removed
    for (const team of s.teams) {
      team.members = team.members.filter((m) => m.botId !== botId);
      if (team.leadBotId === botId) {
        team.leadBotId = team.members[0]?.botId || "";
      }
      team.updatedAt = new Date().toISOString();
    }
    return true;
  });
  if (!removed) return res.status(404).json({ error: "Bot not found." });
  res.json({ success: true });
});

botRouter.post("/api/bots/:id/ask", requireOwnerMutation, async (req, res) => {
  try {
    const { prompt, platform, turnOrigin } = req.body || {};
    const result = await runBotTurn({
      botId: req.params.id,
      prompt: String(prompt || ""),
      platform: (VALID_PLATFORMS as string[]).includes(platform) ? platform : "web",
      turnOrigin: typeof turnOrigin === "string" && turnOrigin.trim() ? turnOrigin.trim().slice(0, 80) : "web",
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Bot run failed." });
  }
});

botRouter.get("/api/bots/:id/workspace", (req, res) => {
  try {
    const files = listBotWorkspaceFiles(req.params.id);
    res.json({ files });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to list workspace files." });
  }
});

botRouter.get("/api/bots/:id/workspace/file", (req, res) => {
  try {
    const relPath = String(req.query.path || "");
    const content = readBotWorkspaceFile(req.params.id, relPath);
    res.json({ path: relPath, content });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to read workspace file." });
  }
});

botRouter.post("/api/bots/:id/workspace/file", requireOwnerMutation, (req, res) => {
  try {
    const { path: relPath, content } = req.body || {};
    const meta = writeBotWorkspaceFile(req.params.id, String(relPath || ""), String(content ?? ""));
    res.json({ file: meta });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to write workspace file." });
  }
});

botRouter.delete("/api/bots/:id/workspace/file", requireOwnerMutation, (req, res) => {
  try {
    const relPath = String(req.query.path || req.body?.path || "");
    const deleted = deleteBotWorkspaceFile(req.params.id, relPath);
    res.json({ success: deleted });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to delete workspace file." });
  }
});

botRouter.post("/api/bots/:id/workspace/cleanup", requireOwnerMutation, (req, res) => {
  try {
    const removed = cleanupBotResidualFiles(req.params.id);
    res.json({ removed });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Cleanup failed." });
  }
});

// ---------------------------------------------------------------------------
// Skills (Hermes SKILL.md Plugin Registry) & Self-Registered Tools
// ---------------------------------------------------------------------------
botRouter.get("/api/bots/skills", (req, res) => {
  const platform = String(req.query.platform || "") as BotPlatform;
  const filter = (VALID_PLATFORMS as string[]).includes(platform) ? platform : undefined;
  res.json({ skills: loadSkillsList(filter) });
});

botRouter.post("/api/bots/skills", requireOwnerMutation, (req, res) => {
  try {
    const saved = saveSkillManifest(req.body || {});
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to save SKILL.md plugin." });
  }
});

botRouter.delete("/api/bots/skills/:id", requireOwnerMutation, (req, res) => {
  const ok = deleteSkillManifest(req.params.id);
  if (!ok) return res.status(404).json({ error: "Skill not found." });
  res.json({ success: true });
});

botRouter.post("/api/bots/skills/:id/fork", requireOwnerMutation, async (req, res) => {
  try {
    const { botId, prompt } = req.body || {};
    const result = await runPluginFork(req.params.id, String(botId || "atlas"), String(prompt || ""));
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Plugin fork failed." });
  }
});

botRouter.get("/api/bots/tools", (req, res) => {
  const platform = String(req.query.platform || "") as BotPlatform;
  const filter = (VALID_PLATFORMS as string[]).includes(platform) ? platform : undefined;
  res.json({ tools: listRegisteredTools(filter) });
});

// ---------------------------------------------------------------------------
// Human-in-the-Loop Approvals & Tool Policy
// ---------------------------------------------------------------------------
botRouter.get("/api/bots/approvals", (_req, res) => {
  const store = loadBotsStore();
  res.json({
    approvals: [...store.approvals].reverse(),
    policy: store.approvalPolicy,
  });
});

botRouter.post("/api/bots/approvals/:id/decide", requireOwnerMutation, async (req, res) => {
  try {
    const { decision, note } = req.body || {};
    if (decision !== "approved" && decision !== "denied") {
      return res.status(400).json({ error: "decision must be 'approved' or 'denied'." });
    }
    const updated = await decideApprovalRequest({
      approvalId: req.params.id,
      decision,
      note,
    });
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Approval decision failed." });
  }
});

botRouter.patch("/api/bots/approvals/policy", requireOwnerMutation, (req, res) => {
  const body = req.body || {};
  const policy = mutateBotsStore((s) => {
    if (typeof body.requireApprovalDefault === "boolean") {
      s.approvalPolicy.requireApprovalDefault = body.requireApprovalDefault;
    }
    if (Array.isArray(body.alwaysApproveTools)) {
      s.approvalPolicy.alwaysApproveTools = body.alwaysApproveTools.map((x: any) => String(x)).filter(Boolean);
    }
    if (Array.isArray(body.alwaysDenyTools)) {
      s.approvalPolicy.alwaysDenyTools = body.alwaysDenyTools.map((x: any) => String(x)).filter(Boolean);
    }
    return { ...s.approvalPolicy };
  });
  res.json(policy);
});

// ---------------------------------------------------------------------------
// Multi-Bot Group Chats (2–6 collaborating bots)
// ---------------------------------------------------------------------------
botRouter.post("/api/bots/groups", requireOwnerMutation, (req, res) => {
  try {
    const { title, botIds } = req.body || {};
    const cleanTitle = String(title || "Bot Collaboration Room").trim().slice(0, 80);
    const ids = Array.isArray(botIds) ? Array.from(new Set(botIds.map((x: any) => String(x).trim()).filter(Boolean))) : [];
    if (ids.length < 2 || ids.length > 6) {
      return res.status(400).json({ error: "Select between 2 and 6 bots for a group chat." });
    }
    const now = new Date().toISOString();
    const room = mutateBotsStore((s) => {
      const validIds = ids.filter((id) => s.bots.some((b) => b.id === id));
      if (validIds.length < 2) throw new Error("At least 2 valid bots are required.");
      const created = {
        id: makeBotId("room"),
        title: cleanTitle,
        botIds: validIds,
        messages: [
          {
            id: makeBotId("gmsg"),
            role: "system" as const,
            senderId: "system",
            senderName: "System",
            senderEmoji: "🤖",
            content: `Room created with ${validIds.length} bots: ${validIds.join(", ")}.`,
            turnOrigin: "group_chat",
            timestamp: now,
          },
        ],
        status: "idle" as const,
        createdAt: now,
        updatedAt: now,
      };
      s.groupChats.unshift(created);
      return created;
    });
    res.status(201).json(room);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create group chat." });
  }
});

botRouter.delete("/api/bots/groups/:id", requireOwnerMutation, (req, res) => {
  const ok = mutateBotsStore((s) => {
    const idx = s.groupChats.findIndex((r) => r.id === req.params.id);
    if (idx === -1) return false;
    s.groupChats.splice(idx, 1);
    return true;
  });
  if (!ok) return res.status(404).json({ error: "Group chat not found." });
  res.json({ success: true });
});

botRouter.post("/api/bots/groups/:id/send", requireOwnerMutation, async (req, res) => {
  try {
    const room = await runGroupChatTurn(req.params.id, String(req.body?.message || ""));
    res.json(room);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Group chat turn failed." });
  }
});

// ---------------------------------------------------------------------------
// Dedicated Bot Teams (Role-Assigned Squads for Specific Tasks)
// ---------------------------------------------------------------------------
function validateTeamMembers(
  rawMembers: unknown,
  existingBots: BotProfile[]
): BotTeamMember[] {
  if (!Array.isArray(rawMembers) || rawMembers.length === 0) {
    throw new Error("Select at least 1 bot for the team.");
  }
  const seen = new Set<string>();
  const valid: BotTeamMember[] = [];
  for (const item of rawMembers) {
    const botId = String((item as any)?.botId || "").trim();
    if (!botId || seen.has(botId)) continue;
    const bot = existingBots.find((b) => b.id === botId);
    if (!bot) {
      throw new Error(`Bot "${botId}" does not exist.`);
    }
    seen.add(botId);
    const role = String((item as any)?.role || bot.role || "Specialist")
      .trim()
      .slice(0, 80);
    valid.push({ botId, role: role || bot.role });
    if (valid.length >= 8) break;
  }
  if (valid.length === 0) {
    throw new Error("Select at least 1 valid bot for the team.");
  }
  return valid;
}

botRouter.get("/api/bots/teams", (_req, res) => {
  res.json({ teams: loadBotsStore().teams });
});

botRouter.post("/api/bots/teams", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || "").trim().slice(0, 80);
    if (!name) return res.status(400).json({ error: "Team name is required." });

    const modeRaw = String(body.mode || "sequential").trim().toLowerCase();
    if (modeRaw !== "sequential" && modeRaw !== "roundtable") {
      return res.status(400).json({ error: "Team mode must be 'sequential' or 'roundtable'." });
    }
    const mode: BotTeamMode = modeRaw;

    const emoji = String(body.emoji || "👥").trim().slice(0, 4) || "👥";
    const taskFocus = String(body.taskFocus || "").trim().slice(0, 160);
    const missionPrompt = String(body.missionPrompt || "").trim().slice(0, 3000);
    const now = new Date().toISOString();

    const created = mutateBotsStore((s) => {
      const members = Array.isArray(body.members) && body.members.length > 0
        ? validateTeamMembers(body.members, s.bots)
        : validateTeamMembers(
            recommendTeamCapabilities({
              name,
              taskFocus,
              missionPrompt,
              mode,
              existingBots: s.bots,
            }).recommendedBotIds.map((botId) => ({ botId })),
            s.bots
          );
      const teamRec = recommendTeamCapabilities({
        name,
        taskFocus,
        missionPrompt,
        mode,
        memberBotIds: members.map((m) => m.botId),
        existingBots: s.bots,
      });
      const requestedLead = String(body.leadBotId || "").trim();
      const leadBotId = members.some((m) => m.botId === requestedLead)
        ? requestedLead
        : members.some((m) => m.botId === teamRec.recommendedLeadBotId)
        ? teamRec.recommendedLeadBotId
        : members[0].botId;

      const allowedTools =
        body.allowedTools === null
          ? undefined
          : Array.isArray(body.allowedTools)
          ? sanitizeToolIdList(body.allowedTools)
          : teamRec.allowedTools;

      const team: BotTeam = {
        id: makeBotId("team"),
        name,
        emoji: body.emoji ? emoji : teamRec.emoji || emoji,
        taskFocus,
        missionPrompt,
        mode,
        leadBotId,
        members,
        allowedTools,
        status: "idle",
        runCount: 0,
        runHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      s.teams.unshift(team);
      return team;
    });

    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create team." });
  }
});

botRouter.put("/api/bots/teams/:id", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const updated = mutateBotsStore((s) => {
      const team = s.teams.find((t) => t.id === req.params.id);
      if (!team) throw new Error("Team not found.");

      if (body.name !== undefined) {
        const cleanName = String(body.name || "").trim().slice(0, 80);
        if (!cleanName) throw new Error("Team name cannot be empty.");
        team.name = cleanName;
      }
      if (body.emoji !== undefined) {
        team.emoji = String(body.emoji || "👥").trim().slice(0, 4) || "👥";
      }
      if (body.taskFocus !== undefined) {
        team.taskFocus = String(body.taskFocus || "").trim().slice(0, 160);
      }
      if (body.missionPrompt !== undefined) {
        team.missionPrompt = String(body.missionPrompt || "").trim().slice(0, 3000);
      }
      if (body.mode !== undefined) {
        const modeRaw = String(body.mode || "").trim().toLowerCase();
        if (modeRaw !== "sequential" && modeRaw !== "roundtable") {
          throw new Error("Team mode must be 'sequential' or 'roundtable'.");
        }
        team.mode = modeRaw;
      }
      if (body.members !== undefined) {
        team.members = validateTeamMembers(body.members, s.bots);
      }
      if (body.allowedTools === null) {
        team.allowedTools = undefined;
      } else if (Array.isArray(body.allowedTools)) {
        team.allowedTools = sanitizeToolIdList(body.allowedTools);
      }
      if (body.leadBotId !== undefined) {
        const requestedLead = String(body.leadBotId || "").trim();
        if (requestedLead && team.members.some((m) => m.botId === requestedLead)) {
          team.leadBotId = requestedLead;
        } else {
          team.leadBotId = team.members[0]?.botId || "";
        }
      } else if (!team.members.some((m) => m.botId === team.leadBotId)) {
        team.leadBotId = team.members[0]?.botId || "";
      }
      team.updatedAt = new Date().toISOString();
      return { ...team };
    });

    res.json(updated);
  } catch (err: any) {
    const status = /not found/i.test(err?.message || "") ? 404 : 400;
    res.status(status).json({ error: err?.message || "Failed to update team." });
  }
});

botRouter.delete("/api/bots/teams/:id", requireOwnerMutation, (req, res) => {
  const ok = mutateBotsStore((s) => {
    const idx = s.teams.findIndex((t) => t.id === req.params.id);
    if (idx === -1) return false;
    s.teams.splice(idx, 1);
    return true;
  });
  if (!ok) return res.status(404).json({ error: "Team not found." });
  res.json({ success: true });
});

botRouter.post("/api/bots/teams/:id/run", requireOwnerMutation, async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt) return res.status(400).json({ error: "Mission prompt is required." });
    const result = await runBotTeamMission(req.params.id, prompt);
    res.json(result);
  } catch (err: any) {
    const status = /not found/i.test(err?.message || "") ? 404 : 400;
    res.status(status).json({ error: err?.message || "Team mission failed." });
  }
});

botRouter.post("/api/bots/teams/:id/open-chat", requireOwnerMutation, (req, res) => {
  try {
    const now = new Date().toISOString();
    const room = mutateBotsStore((s) => {
      const team = s.teams.find((t) => t.id === req.params.id);
      if (!team) throw new Error("Team not found.");
      const botIds = team.members
        .map((m) => m.botId)
        .filter((id) => s.bots.some((b) => b.id === id))
        .slice(0, 6);
      if (botIds.length < 2) {
        throw new Error("A team needs at least 2 bots to open a live group chat.");
      }
      const created = {
        id: makeBotId("room"),
        title: team.name,
        botIds,
        messages: [
          {
            id: makeBotId("gmsg"),
            role: "system" as const,
            senderId: "system",
            senderName: "System",
            senderEmoji: team.emoji || "👥",
            content: `Opened team chat for "${team.name}"${team.taskFocus ? ` (${team.taskFocus})` : ""}. Members: ${team.members
              .map((m) => {
                const bot = s.bots.find((b) => b.id === m.botId);
                return bot ? `${bot.name} (${m.role})` : m.botId;
              })
              .join(", ")}.`,
            turnOrigin: `team:${team.id}`,
            timestamp: now,
          },
        ],
        status: "idle" as const,
        createdAt: now,
        updatedAt: now,
      };
      s.groupChats.unshift(created);
      return created;
    });
    res.status(201).json(room);
  } catch (err: any) {
    const status = /not found/i.test(err?.message || "") ? 404 : 400;
    res.status(status).json({ error: err?.message || "Failed to open team chat." });
  }
});

// ---------------------------------------------------------------------------
// Manager Bot Goal Delegation
// ---------------------------------------------------------------------------
botRouter.get("/api/bots/delegations", (_req, res) => {
  res.json({ delegations: loadBotsStore().delegations });
});

botRouter.post("/api/bots/delegate", requireOwnerMutation, async (req, res) => {
  try {
    const body = req.body || {};
    const goal = String(body.goal || "").trim();
    if (!goal) return res.status(400).json({ error: "Goal is required." });
    const managerBotId = body.managerBotId ? String(body.managerBotId).trim() : undefined;
    const candidateBotIds = Array.isArray(body.candidateBotIds)
      ? body.candidateBotIds.map((x: any) => String(x || "").trim()).filter(Boolean)
      : undefined;
    const addToKanban = Boolean(body.addToKanban);
    const run = await runManagerDelegation({
      goal,
      managerBotId,
      candidateBotIds,
      addToKanban,
    });
    res.status(201).json(run);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Goal delegation failed." });
  }
});

botRouter.delete("/api/bots/delegations/:id", requireOwnerMutation, (req, res) => {
  const ok = mutateBotsStore((s) => {
    const idx = s.delegations.findIndex((d) => d.id === req.params.id);
    if (idx === -1) return false;
    s.delegations.splice(idx, 1);
    return true;
  });
  if (!ok) return res.status(404).json({ error: "Delegation run not found." });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Routines & Scheduled Execution
// ---------------------------------------------------------------------------
botRouter.post("/api/bots/routines", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || "").trim().slice(0, 80);
    const prompt = String(body.prompt || "").trim().slice(0, 3000);
    const botId = String(body.botId || "atlas").trim();
    if (!name || !prompt) return res.status(400).json({ error: "Routine name and prompt are required." });

    const intervalMinutes = Math.min(10080, Math.max(5, Number(body.intervalMinutes || 60)));
    const now = Date.now();
    const created = mutateBotsStore((s) => {
      if (!s.bots.some((b) => b.id === botId)) throw new Error("Assigned bot not found.");
      const routine = {
        id: makeBotId("routine"),
        name,
        botId,
        prompt,
        intervalMinutes,
        enabled: Boolean(body.enabled),
        handoffBotId: body.handoffBotId ? String(body.handoffBotId).trim() : undefined,
        accumulateMemory: body.accumulateMemory !== false,
        nextRunAt: new Date(now + intervalMinutes * 60 * 1000).toISOString(),
        runCount: 0,
        createdAt: new Date(now).toISOString(),
      };
      s.routines.push(routine);
      return routine;
    });
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create routine." });
  }
});

botRouter.patch("/api/bots/routines/:id", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const updated = mutateBotsStore((s) => {
      const r = s.routines.find((x) => x.id === req.params.id);
      if (!r) throw new Error("Routine not found.");
      if (typeof body.enabled === "boolean") r.enabled = body.enabled;
      if (typeof body.name === "string" && body.name.trim()) r.name = body.name.trim().slice(0, 80);
      if (typeof body.prompt === "string" && body.prompt.trim()) r.prompt = body.prompt.trim().slice(0, 3000);
      if (typeof body.botId === "string" && s.bots.some((b) => b.id === body.botId)) r.botId = body.botId;
      if (body.handoffBotId !== undefined) r.handoffBotId = body.handoffBotId ? String(body.handoffBotId) : undefined;
      if (typeof body.accumulateMemory === "boolean") r.accumulateMemory = body.accumulateMemory;
      if (body.intervalMinutes !== undefined) {
        r.intervalMinutes = Math.min(10080, Math.max(5, Number(body.intervalMinutes) || 60));
        r.nextRunAt = new Date(Date.now() + r.intervalMinutes * 60 * 1000).toISOString();
      }
      return { ...r };
    });
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to update routine." });
  }
});

botRouter.delete("/api/bots/routines/:id", requireOwnerMutation, (req, res) => {
  const ok = mutateBotsStore((s) => {
    const idx = s.routines.findIndex((x) => x.id === req.params.id);
    if (idx === -1) return false;
    s.routines.splice(idx, 1);
    return true;
  });
  if (!ok) return res.status(404).json({ error: "Routine not found." });
  res.json({ success: true });
});

botRouter.post("/api/bots/routines/:id/run", requireOwnerMutation, async (req, res) => {
  try {
    const updated = await runBotRoutineNow(req.params.id);
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Routine run failed." });
  }
});

// ---------------------------------------------------------------------------
// Kanban Desk (Reuses Carnival Tasks; Dispatcher-Only "running" Mark)
// ---------------------------------------------------------------------------
botRouter.get("/api/bots/kanban", (_req, res) => {
  res.json({ kanban: listKanbanItems() });
});

botRouter.get("/api/bots/kanban/:id", (req, res) => {
  const item = listKanbanItems().find((i) => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Kanban task not found." });

  const store = loadBotsStore();
  let delegation: {
    runId: string;
    goal: string;
    managerBotName: string;
    managerBotEmoji: string;
    planSummary: string;
    runStatus: string;
    subtask: any;
  } | null = null;

  for (const run of store.delegations) {
    const matched = run.subtasks.find((s) => s.kanbanTaskId === item.id);
    if (matched) {
      delegation = {
        runId: run.id,
        goal: run.goal,
        managerBotName: run.managerBotName,
        managerBotEmoji: run.managerBotEmoji,
        planSummary: run.planSummary,
        runStatus: run.status,
        subtask: matched,
      };
      break;
    }
  }

  const approvalId = item.approvalId || delegation?.subtask?.approvalId;
  const approval = approvalId
    ? store.approvals.find((a) => a.id === approvalId) || null
    : null;

  const titleNeedle = item.title.replace(/^\[[^\]]+\]\s*/, "").trim().toLowerCase();
  const events = getOfficeEvents()
    .filter((ev) => {
      if (item.assignedBotId && ev.botId === item.assignedBotId && ev.zone === "kanban") {
        return true;
      }
      if (titleNeedle && ev.summary.toLowerCase().includes(titleNeedle.slice(0, 32))) {
        return true;
      }
      return false;
    })
    .slice(-20);

  const live = getTaskLiveSnapshot(`kanban:${item.id}`);
  res.json({
    item,
    steps: carnivalTasks.steps(item.id),
    messages: carnivalTasks.messages(item.id),
    deliverables: carnivalTasks.deliverables(item.id),
    approval,
    delegation,
    events,
    liveEvents: live.events,
    liveStatus: live.activeStatus,
  });
});

botRouter.post("/api/bots/kanban", requireOwnerMutation, (req, res) => {
  try {
    const title = String(req.body?.title || "").trim().slice(0, 140);
    const goal = String(req.body?.goal || title).trim().slice(0, 1200);
    const assignedBotId = String(req.body?.assignedBotId || "atlas").trim();
    const colRaw = String(req.body?.column || "queued");
    if (!title) return res.status(400).json({ error: "Task title is required." });
    if (colRaw === "running") {
      return res.status(403).json({ error: "Only the dispatcher can mark a Kanban task as running." });
    }
    const column: KanbanColumn =
      colRaw === "backlog" || colRaw === "approval" || colRaw === "done" ? colRaw : "queued";

    const task = carnivalTasks.create({
      title,
      goal,
      autonomy_level: "confirm_each_step",
      emoji: "📋",
      when: "Kanban Desk",
    });
    carnivalTasks.update(task.id, {
      status: column === "done" ? "completed" : column === "approval" ? "paused" : "queued",
    });
    carnivalTasks.addMessage(
      task.id,
      "system",
      `Created in ${column} · assigned to ${assignedBotId}.`
    );
    mutateBotsStore((s) => {
      s.kanbanMeta[task.id] = {
        column,
        assignedBotId,
        updatedAt: new Date().toISOString(),
      };
    });
    res.status(201).json(listKanbanItems().find((i) => i.id === task.id));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to add Kanban task." });
  }
});

botRouter.patch("/api/bots/kanban/:id/move", requireOwnerMutation, (req, res) => {
  const { column, assignedBotId } = req.body || {};
  if (column === "running") {
    return res.status(403).json({
      error: "Dispatcher-only state: drag tasks to Queued and click Run Dispatcher to start execution.",
    });
  }
  const allowedCols: KanbanColumn[] = ["backlog", "queued", "approval", "done"];
  if (column && !allowedCols.includes(column)) {
    return res.status(400).json({ error: "Invalid Kanban column." });
  }
  const existingTask = carnivalTasks.get(req.params.id);
  if (!existingTask) return res.status(404).json({ error: "Kanban task not found." });

  if (column) {
    carnivalTasks.update(existingTask.id, {
      status: column === "done" ? "completed" : column === "approval" ? "paused" : "queued",
    });
  }
  const prevMeta = loadBotsStore().kanbanMeta[existingTask.id];
  mutateBotsStore((s) => {
    const prev = s.kanbanMeta[existingTask.id];
    s.kanbanMeta[existingTask.id] = {
      column: (column as KanbanColumn) || prev?.column || "backlog",
      assignedBotId: assignedBotId ? String(assignedBotId).trim() : prev?.assignedBotId || "atlas",
      lastOutput: prev?.lastOutput,
      approvalId: prev?.approvalId,
      updatedAt: new Date().toISOString(),
    };
  });
  const updatedItem = listKanbanItems().find((i) => i.id === existingTask.id);
  const changes: string[] = [];
  if (column && column !== prevMeta?.column) changes.push(`stage -> ${column}`);
  if (assignedBotId && assignedBotId !== prevMeta?.assignedBotId) changes.push(`assignee -> ${assignedBotId}`);
  if (changes.length > 0) {
    carnivalTasks.addMessage(existingTask.id, "system", `Updated ${changes.join(", ")}.`);
  }
  emitOfficeEvent({
    kind: "kanban_moved",
    botId: updatedItem?.assignedBotId,
    zone: "kanban",
    summary: `Moved "${existingTask.title}" to ${updatedItem?.column || column || "board"}`,
  });
  res.json(updatedItem);
});

botRouter.delete("/api/bots/kanban/:id", requireOwnerMutation, (req, res) => {
  const existing = carnivalTasks.get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Kanban task not found." });
  carnivalTasks.remove(existing.id);
  mutateBotsStore((s) => {
    delete s.kanbanMeta[existing.id];
  });
  emitOfficeEvent({
    kind: "kanban_moved",
    zone: "kanban",
    summary: `Removed "${existing.title}" from Kanban board`,
  });
  res.json({ success: true, id: existing.id });
});

botRouter.post("/api/bots/kanban/dispatch", requireOwnerMutation, async (req, res) => {
  try {
    const taskId = req.body?.taskId ? String(req.body.taskId).trim() : undefined;
    const outcome = await dispatchNextQueuedKanbanTask(taskId);
    res.json({ ...outcome, kanban: listKanbanItems() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Dispatcher failed." });
  }
});

// ---------------------------------------------------------------------------
// MCP Gateway + OAuth 2.0 Discovery, DCR, PKCE S256 & Owner Approval
// ---------------------------------------------------------------------------
function buildDiscoveryMetadata(req: express.Request) {
  const issuer = getIssuer(req);
  return {
    issuer,
    authorization_endpoint: `${issuer}/api/mcp/oauth/authorize`,
    token_endpoint: `${issuer}/api/mcp/oauth/token`,
    registration_endpoint: `${issuer}/api/mcp/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp:read", "mcp:ask"],
    mcp_endpoint: `${issuer}/api/mcp`,
  };
}

botRouter.get("/.well-known/oauth-authorization-server", (req, res) => {
  res.json(buildDiscoveryMetadata(req));
});

botRouter.get("/api/mcp/oauth/discovery", (req, res) => {
  res.json(buildDiscoveryMetadata(req));
});

botRouter.post("/api/mcp/oauth/register", (req, res) => {
  try {
    const reg = registerOAuthClient(req.body || {});
    res.status(201).json(reg);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Dynamic client registration failed." });
  }
});

botRouter.post("/api/mcp/oauth/clients/:id/approve", requireOwnerMutation, (req, res) => {
  try {
    const updated = setOAuthClientStatus(req.params.id, "approved");
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to approve client." });
  }
});

botRouter.post("/api/mcp/oauth/clients/:id/revoke", requireOwnerMutation, (req, res) => {
  try {
    const updated = setOAuthClientStatus(req.params.id, "revoked");
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to revoke client." });
  }
});

botRouter.post("/api/mcp/oauth/authorize", requireOwnerMutation, (req, res) => {
  try {
    const { client_id, redirect_uri, scope, code_challenge, code_challenge_method, state } = req.body || {};
    const code = issueAuthorizationCode({
      clientId: String(client_id || ""),
      redirectUri: String(redirect_uri || ""),
      scope: scope ? String(scope) : undefined,
      codeChallenge: String(code_challenge || ""),
      codeChallengeMethod: code_challenge_method ? String(code_challenge_method) : "S256",
    });
    res.json({ code, state: state || undefined, redirect_uri });
  } catch (err: any) {
    res.status(403).json({ error: err?.message || "Authorization denied." });
  }
});

botRouter.post("/api/mcp/oauth/token", (req, res) => {
  try {
    const { grant_type, code, client_id, redirect_uri, code_verifier } = req.body || {};
    if (grant_type && grant_type !== "authorization_code") {
      return res.status(400).json({ error: "unsupported_grant_type" });
    }
    const tokenResp = exchangeAuthorizationCode({
      code: String(code || ""),
      clientId: String(client_id || ""),
      redirectUri: String(redirect_uri || ""),
      codeVerifier: String(code_verifier || ""),
    });
    res.json(tokenResp);
  } catch (err: any) {
    res.status(400).json({ error: "invalid_grant", error_description: err?.message || "Token exchange failed." });
  }
});

botRouter.get("/api/mcp/status", (_req, res) => {
  res.json(getMcpGatewayStatus());
});

// External Bearer-authenticated MCP JSON-RPC 2.0 endpoint (fail-closed)
botRouter.post("/api/mcp", async (req, res) => {
  const contentLen = Number(req.headers["content-length"] || 0);
  const bodyBytes = Buffer.byteLength(JSON.stringify(req.body || {}), "utf8");
  if (contentLen > MCP_LIMITS.maxPayloadBytes || bodyBytes > MCP_LIMITS.maxPayloadBytes) {
    return res.status(413).json({
      jsonrpc: "2.0",
      id: req.body?.id ?? null,
      error: { code: -32600, message: "MCP payload exceeds bounded size limit." },
    });
  }
  const verified = verifyMcpBearerToken(req.headers.authorization);
  if (!verified) {
    res.setHeader("WWW-Authenticate", `Bearer realm="agentforge-mcp", scope="mcp:read mcp:ask"`);
    return res.status(401).json({
      jsonrpc: "2.0",
      id: req.body?.id ?? null,
      error: { code: -32001, message: "Valid owner-approved OAuth Bearer token required." },
    });
  }
  const outcome = await handleMcpJsonRpc(req.body, verified.clientId);
  res.status(outcome.status).json(outcome.body);
});

// Same-origin owner console test runner calling the real MCP JSON-RPC handler
botRouter.post("/api/mcp/local-test", requireOwnerMutation, async (req, res) => {
  const outcome = await handleMcpJsonRpc(req.body, "owner-console");
  res.status(outcome.status).json(outcome.body);
});
