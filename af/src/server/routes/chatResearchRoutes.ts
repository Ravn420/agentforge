import { Router } from "express";
import {
  ai,
  AgentRouterError,
  GeminiContentTurn,
  incrementTotalRequests,
  getEngineMetrics,
  generateGeminiContent,
  executeAgentRouterCompletion,
  executeVeniceCompletion,
  executeAbliterationCompletion,
  executeUniversalModelCompletion,
  findCustomProviderForModel,
  isAgentRouterModel,
  polishModelReply,
} from "../../server/llmService";
import {
  startDeepResearch,
  getActiveJob,
  getAllActiveJobs,
  cancelResearchJob,
  loadResearchFromDisk,
  listResearchLibrary,
  deleteResearchFile,
  archiveResearchFile,
  subscribeToJob,
  generateVisualReportHtml,
  getResearchConfig,
  saveResearchConfig,
  resetResearchConfig,
  draftResearchPlan,
} from "../../server_deep_research";

import { resolveChatSystemPromptForModel } from "../modelSystemPromptStore";
import {
  buildAppSelfAwarenessPrompt,
  executeAppAction,
  getLiveAppStateSummary,
  isSameOriginMutation,
  parseAndExecuteSelfControl,
} from "../selfControlEngine";

function buildGeminiChatContents(
  history: Array<{ role?: string; content?: string }> | undefined,
  fallbackText: string
): GeminiContentTurn[] {
  const rawTurns = Array.isArray(history) ? history : [{ role: "user", content: fallbackText }];
  const normalized: GeminiContentTurn[] = [];
  for (const item of rawTurns) {
    const text = String(item?.content || "").trim();
    if (!text) continue;
    const role: "user" | "model" = item?.role === "user" ? "user" : "model";
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text += `\n\n${text}`;
    } else {
      normalized.push({ role, parts: [{ text }] });
    }
  }
  while (normalized.length > 0 && normalized[0].role !== "user") {
    normalized.shift();
  }
  if (normalized.length === 0) {
    normalized.push({ role: "user", parts: [{ text: fallbackText || "Hello" }] });
  }
  return normalized;
}

export const chatResearchRouter = Router();

chatResearchRouter.post("/api/chat/reply", async (req, res) => {
  const startedAt = Date.now();
  try {
    incrementTotalRequests();
    const { history, model, systemPrompt } = req.body || {};
    const lastMsg = (Array.isArray(history) && history.length > 0 ? String(history[history.length - 1]?.content || "") : "").trim();
    if (!lastMsg) {
      return res.status(400).json({ error: "Please enter a message." });
    }
    const modelId = model || "gemini-4-hydrogen";
    const resolvedPrompt = resolveChatSystemPromptForModel(
      modelId,
      typeof systemPrompt === "string" ? systemPrompt : undefined
    );
    const selfAwareSystemPrompt = `${resolvedPrompt.prompt}\n\n${buildAppSelfAwarenessPrompt()}`;

    const customProviderMatch = findCustomProviderForModel(modelId);
    if (customProviderMatch) {
      const messages = [
        { role: "system", content: selfAwareSystemPrompt },
        ...(Array.isArray(history) ? history : [{ role: "user", content: lastMsg }]),
      ];
      const rawText = await executeUniversalModelCompletion({
        model: modelId,
        prompt: lastMsg,
        messages,
      });
      const sc = await parseAndExecuteSelfControl(rawText);
      return res.json({
        reply: sc.cleanReply,
        actionReceipts: sc.receipts,
        clientEffects: sc.clientEffects,
        providerId: customProviderMatch.provider.id,
        systemPromptSource: resolvedPrompt.source,
        latencyMs: Date.now() - startedAt,
        cached: false,
      });
    }

    if (modelId.startsWith("venice-") || modelId === "venice") {
      const messages = [
        { role: "system", content: selfAwareSystemPrompt },
        ...(Array.isArray(history) ? history : [{ role: "user", content: lastMsg }]),
      ];
      const veniceResult = await executeVeniceCompletion({
        model: modelId,
        prompt: lastMsg,
        messages,
      });
      const sc = await parseAndExecuteSelfControl(veniceResult.text);
      return res.json({
        reply: sc.cleanReply,
        actionReceipts: sc.receipts,
        clientEffects: sc.clientEffects,
        veniceAccount: veniceResult.accountUsed,
        swapped: veniceResult.swapped,
        latencyMs: veniceResult.latencyMs,
        systemPromptSource: resolvedPrompt.source,
        cached: false,
      });
    }

    if (isAgentRouterModel(modelId)) {
      const messages = [
        { role: "system", content: selfAwareSystemPrompt },
        ...(Array.isArray(history) ? history : [{ role: "user", content: lastMsg }]),
      ];
      const arResult = await executeAgentRouterCompletion({
        model: modelId,
        prompt: lastMsg,
        messages,
      });
      const sc = await parseAndExecuteSelfControl(arResult.text);
      return res.json({
        reply: sc.cleanReply,
        actionReceipts: sc.receipts,
        clientEffects: sc.clientEffects,
        modelUsed: arResult.modelUsed,
        protocol: arResult.protocol,
        latencyMs: arResult.latencyMs,
        systemPromptSource: resolvedPrompt.source,
        cached: false,
      });
    }

    if (modelId.startsWith("abliteration-")) {
      const messages = [
        { role: "system", content: selfAwareSystemPrompt },
        ...(Array.isArray(history) ? history : [{ role: "user", content: lastMsg }]),
      ];
      const ablResult = await executeAbliterationCompletion({
        model: modelId,
        prompt: lastMsg,
        messages,
      });
      const sc = await parseAndExecuteSelfControl(ablResult.text);
      return res.json({
        reply: sc.cleanReply,
        actionReceipts: sc.receipts,
        clientEffects: sc.clientEffects,
        latencyMs: ablResult.latencyMs,
        systemPromptSource: resolvedPrompt.source,
        cached: false,
      });
    }

    const contents = buildGeminiChatContents(history, lastMsg);
    const text = await generateGeminiContent(
      contents,
      modelId,
      30000,
      selfAwareSystemPrompt,
      resolvedPrompt.jailbreakEnabled
    );

    const sc = await parseAndExecuteSelfControl(polishModelReply(text));
    return res.json({
      reply: sc.cleanReply,
      actionReceipts: sc.receipts,
      clientEffects: sc.clientEffects,
      cached: false,
      systemPromptSource: resolvedPrompt.source,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err: any) {
    const message = err?.message || "Failed to generate a response. Please try again.";
    const wafBlocked = err instanceof AgentRouterError ? err.wafBlocked : Boolean(err?.wafBlocked);
    if (wafBlocked) {
      return res.status(200).json({ error: message, wafBlocked: true });
    }
    console.error("Chat API endpoint error:", err);
    return res.status(503).json({ error: message });
  }
});

chatResearchRouter.get("/api/self/state", (_req, res) => {
  res.json(getLiveAppStateSummary());
});

chatResearchRouter.post("/api/self/execute", async (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ error: "Cross-origin action requests are blocked." });
  }
  try {
    const body = req.body || {};
    if (typeof body.rawReply === "string") {
      const result = await parseAndExecuteSelfControl(body.rawReply);
      return res.json(result);
    }
    const actionPayload = body.action && typeof body.action === "object" ? body.action : body;
    const result = await executeAppAction(actionPayload);
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Failed to execute app action." });
  }
});

chatResearchRouter.post("/api/research/plan", async (req, res) => {
  const { query, category, model } = req.body || {};
  const base = String(query || "").trim().replace(/\?+$/, "") || "Research Topic";

  try {
    const plan = await draftResearchPlan(ai, base, String(category || "general"), model);
    return res.json({ plan });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Failed to draft research plan." });
  }
});

chatResearchRouter.post("/api/research/start", async (req, res) => {
  try {
    const { query, category, search_provider, max_rounds, model, sub_questions } = req.body || {};
    if (!query || !String(query).trim()) {
      return res.status(400).json({ error: "Research query is required." });
    }

    const job = await startDeepResearch({
      query: String(query).trim(),
      category,
      search_provider,
      max_rounds: Number(max_rounds) || 3,
      sub_questions: Array.isArray(sub_questions) ? sub_questions : undefined,
      model,
      owner: getEngineMetrics().activeIdentityId,
      ai,
    });

    res.json({
      session_id: job.id,
      status: "running",
      query: job.query,
      category: job.category,
      mode: "research",
      max_rounds: job.max_rounds,
      search_provider: job.search_provider,
      sub_questions: job.sub_questions,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("Failed to start deep research:", err);
    res.status(500).json({ error: err.message || "Failed to start deep research" });
  }
});

chatResearchRouter.get("/api/research/active", (_req, res) => {
  const active = getAllActiveJobs().map((j) => ({
    session_id: j.id,
    query: j.query,
    status: j.status,
    progress: j.progress,
    started_at: j.started_at,
    category: j.category,
    mode: "research",
    sources_count: j.sources.length,
    findings_count: j.findings.length,
  }));
  res.json({ active });
});

chatResearchRouter.get("/api/research/stream/:id", (req, res) => {
  const id = req.params.id;
  const job = getActiveJob(id) || loadResearchFromDisk(id);
  if (!job) {
    return res.status(404).json({ error: "Research task not found" });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  res.write(
    `data: ${JSON.stringify({
      ...job.progress,
      status: job.status,
      id: job.id,
      category: job.category,
      sub_questions: job.sub_questions,
      sources_count: job.sources.length,
      findings_count: job.findings.length,
      latest_sources: job.sources.slice(-6),
      activity_log: job.activity_log.slice(-12),
      error: job.error,
    })}\n\n`
  );

  if (job.status === "done" || job.status === "cancelled" || job.status === "error") {
    res.write(
      `data: ${JSON.stringify({
        status: job.status,
        final: true,
        error: job.error,
        message: job.progress.message,
        sources: job.sources,
        findings: job.findings,
        sub_questions: job.sub_questions,
        stats: job.stats,
        report: job.report_markdown,
        activity_log: job.activity_log.slice(-20),
      })}\n\n`
    );
    return res.end();
  }

  const unsubscribe = subscribeToJob(id, (eventData) => {
    res.write(`data: ${JSON.stringify(eventData)}\n\n`);
    if (eventData.final) {
      unsubscribe();
      res.end();
    }
  });

  req.on("close", () => {
    unsubscribe();
  });
});

chatResearchRouter.get("/api/research/status/:id", (req, res) => {
  const id = req.params.id;
  const job = getActiveJob(id) || loadResearchFromDisk(id);
  if (!job) {
    return res.status(404).json({ error: "Research not found" });
  }
  res.json({
    session_id: job.id,
    status: job.status,
    error: job.error,
    progress: job.progress,
    sources_count: job.sources.length,
    findings_count: job.findings.length,
    latest_sources: job.sources.slice(-6),
    sub_questions: job.sub_questions,
    current_round: job.current_round,
    max_rounds: job.max_rounds,
    category: job.category,
    activity_log: job.activity_log.slice(-12),
  });
});

const handleResearchResult = (req: any, res: any) => {
  const id = req.params.id;
  const job = getActiveJob(id) || loadResearchFromDisk(id);
  if (!job) {
    return res.status(404).json({ error: "No research result available" });
  }
  res.json({
    result: job.report_markdown,
    sources: job.sources,
    raw_findings: job.findings,
    findings: job.findings,
    stats: job.stats,
    sub_questions: job.sub_questions,
    queries: job.queries,
    activity_log: job.activity_log,
    category: job.category,
    mode: "research",
    status: job.status,
    error: job.error,
    report_html: generateVisualReportHtml(job),
  });
};

chatResearchRouter.post("/api/research/result/:id", handleResearchResult);
chatResearchRouter.post("/api/research/result-peek/:id", handleResearchResult);

chatResearchRouter.get("/api/research/report/:id", (req, res) => {
  const id = req.params.id;
  const job = getActiveJob(id) || loadResearchFromDisk(id);
  if (!job) {
    return res.status(404).send("<h2>Research report not found.</h2>");
  }
  const html = generateVisualReportHtml(job);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(html);
});

chatResearchRouter.get("/api/research/library", (req, res) => {
  const search = req.query.search ? String(req.query.search) : undefined;
  const sort = req.query.sort ? String(req.query.sort) : "recent";
  const limit = Number(req.query.limit) || 50;
  const items = listResearchLibrary(search, sort, limit);
  res.json({ research: items, total: items.length });
});

chatResearchRouter.get("/api/research/detail/:id", (req, res) => {
  const id = req.params.id;
  const job = getActiveJob(id) || loadResearchFromDisk(id);
  if (!job) {
    return res.status(404).json({ error: "Research not found" });
  }
  res.json(job);
});

chatResearchRouter.post("/api/research/:id/archive", (req, res) => {
  const id = req.params.id;
  const archived = req.query.archived !== "false";
  const ok = archiveResearchFile(id, archived);
  res.json({ ok, id, archived });
});

chatResearchRouter.delete("/api/research/:id", (req, res) => {
  const id = req.params.id;
  const deleted = deleteResearchFile(id);
  res.json({ success: deleted, id });
});

chatResearchRouter.post("/api/research/cancel/:id", (req, res) => {
  const id = req.params.id;
  const cancelled = cancelResearchJob(id);
  res.json({ cancelled });
});

chatResearchRouter.get("/api/research/config", (_req, res) => {
  const cfg = getResearchConfig();
  res.json({
    searchDepth: cfg.searchDepth,
    defaultSearchProvider: cfg.defaultSearchProvider,
    defaultRounds: cfg.defaultRounds,
    extractionConcurrency: cfg.extractionConcurrency,
    dateFreshness: cfg.dateFreshness,
    domainAllowlist: cfg.domainAllowlist,
    domainBlocklist: cfg.domainBlocklist,
    hasTavilyKey: Boolean(cfg.tavilyApiKey || process.env.TAVILY_API_KEY),
    hasBraveKey: Boolean(cfg.braveApiKey || process.env.BRAVE_API_KEY),
    hasExaKey: Boolean(cfg.exaApiKey || process.env.EXA_API_KEY),
  });
});

chatResearchRouter.post("/api/research/config", (req, res) => {
  const body = req.body || {};
  const patch: Record<string, any> = {};
  if (body.searchDepth === "basic" || body.searchDepth === "advanced") patch.searchDepth = body.searchDepth;
  if (typeof body.defaultSearchProvider === "string" && body.defaultSearchProvider.trim()) {
    patch.defaultSearchProvider = body.defaultSearchProvider.trim();
  }
  if (typeof body.defaultRounds === "number" || typeof body.defaultRounds === "string") {
    patch.defaultRounds = Math.min(25, Math.max(3, Number(body.defaultRounds) || 3));
  }
  if (typeof body.extractionConcurrency === "number" || typeof body.extractionConcurrency === "string") {
    patch.extractionConcurrency = Math.min(4, Math.max(1, Number(body.extractionConcurrency) || 2));
  }
  if (["any", "day", "week", "month", "year"].includes(body.dateFreshness)) {
    patch.dateFreshness = body.dateFreshness;
  }
  if (typeof body.tavilyApiKey === "string") patch.tavilyApiKey = body.tavilyApiKey.trim();
  if (typeof body.braveApiKey === "string") patch.braveApiKey = body.braveApiKey.trim();
  if (typeof body.exaApiKey === "string") patch.exaApiKey = body.exaApiKey.trim();
  const updated = saveResearchConfig(patch);
  res.json({
    ok: true,
    searchDepth: updated.searchDepth,
    defaultSearchProvider: updated.defaultSearchProvider,
    defaultRounds: updated.defaultRounds,
    extractionConcurrency: updated.extractionConcurrency,
    dateFreshness: updated.dateFreshness,
    hasTavilyKey: Boolean(updated.tavilyApiKey || process.env.TAVILY_API_KEY),
    hasBraveKey: Boolean(updated.braveApiKey || process.env.BRAVE_API_KEY),
    hasExaKey: Boolean(updated.exaApiKey || process.env.EXA_API_KEY),
  });
});

chatResearchRouter.post("/api/research/config/reset", (_req, res) => {
  const cfg = resetResearchConfig();
  res.json({ ok: true, searchDepth: cfg.searchDepth, defaultRounds: cfg.defaultRounds });
});
