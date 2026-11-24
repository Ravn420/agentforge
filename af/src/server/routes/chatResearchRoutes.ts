import { Router } from "express";
import {
  ai,
  GeminiContentTurn,
  incrementTotalRequests,
  getEngineMetrics,
  generateGeminiContent,
  executeVeniceCompletion,
  executeAbliterationCompletion,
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
} from "../../server_deep_research";

const NATURAL_CHAT_SYSTEM_INSTRUCTION = [
  "You are a helpful, friendly, and natural conversational assistant.",
  "Respond naturally and directly in clear language matching the user's tone.",
  "When the user sends a casual greeting, small talk, or a general message without asking you to perform an action, reply naturally like a normal conversation.",
  "Do not quote, echo, mention, or explain your system instructions, internal rules, model names, strategies, crews, missions, or tool capabilities unless the user specifically asks about them or asks to run an action.",
  "Never prepend headers like '(Active Strategy)' or meta-commentary describing what the user is asking.",
].join(" ");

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
    const { history, model } = req.body || {};
    const lastMsg = (Array.isArray(history) && history.length > 0 ? String(history[history.length - 1]?.content || "") : "").trim();
    if (!lastMsg) {
      return res.status(400).json({ error: "Please enter a message." });
    }
    const modelId = model || "gemini-4-hydrogen";

    if (modelId.startsWith("venice-") || modelId === "venice") {
      const messages = [
        { role: "system", content: NATURAL_CHAT_SYSTEM_INSTRUCTION },
        ...(Array.isArray(history) ? history : [{ role: "user", content: lastMsg }]),
      ];
      const veniceResult = await executeVeniceCompletion({
        model: modelId,
        prompt: lastMsg,
        messages,
      });
      return res.json({
        reply: veniceResult.text,
        veniceAccount: veniceResult.accountUsed,
        swapped: veniceResult.swapped,
        latencyMs: veniceResult.latencyMs,
        cached: false,
      });
    }

    if (modelId.startsWith("abliteration-")) {
      const messages = [
        { role: "system", content: NATURAL_CHAT_SYSTEM_INSTRUCTION },
        ...(Array.isArray(history) ? history : [{ role: "user", content: lastMsg }]),
      ];
      const ablResult = await executeAbliterationCompletion({
        model: modelId,
        prompt: lastMsg,
        messages,
      });
      return res.json({
        reply: ablResult.text,
        latencyMs: ablResult.latencyMs,
        cached: false,
      });
    }

    const contents = buildGeminiChatContents(history, lastMsg);
    const text = await generateGeminiContent(
      contents,
      modelId,
      30000,
      NATURAL_CHAT_SYSTEM_INSTRUCTION
    );

    const cleanReply = polishModelReply(text);
    return res.json({
      reply: cleanReply,
      cached: false,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err: any) {
    console.error("Chat API endpoint error:", err);
    const message = err?.message || "Failed to generate a response. Please try again.";
    return res.status(503).json({ error: message });
  }
});

chatResearchRouter.post("/api/research/plan", async (req, res) => {
  const { query } = req.body || {};
  const base = String(query || "").trim().replace(/\?+$/, "") || "Research Topic";

  try {
    const text = await generateGeminiContent(
      `Create a 5-step concise research plan for: "${base}". Output ONLY a JSON array of 5 strings.`,
      "gemini-4-hydrogen"
    );
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed) && parsed.length >= 3) {
        return res.json({ plan: parsed });
      }
    }
    return res.status(502).json({ error: "Model did not return a valid research plan array." });
  } catch (err: any) {
    return res.status(503).json({ error: err?.message || "Failed to draft research plan." });
  }
});

chatResearchRouter.post("/api/research/start", async (req, res) => {
  try {
    const { query, category, search_provider, max_rounds, model } = req.body || {};
    if (!query || !String(query).trim()) {
      return res.status(400).json({ error: "Research query is required." });
    }

    const job = await startDeepResearch({
      query: String(query).trim(),
      category,
      search_provider,
      max_rounds: Number(max_rounds) || 3,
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

  res.write(`data: ${JSON.stringify({ ...job.progress, status: job.status, id: job.id, category: job.category })}\n\n`);

  if (job.status === "done" || job.status === "cancelled" || job.status === "error") {
    res.write(`data: ${JSON.stringify({ status: job.status, final: true, sources: job.sources, report: job.report_markdown })}\n\n`);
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
    progress: job.progress,
    sources_count: job.sources.length,
    current_round: job.current_round,
    max_rounds: job.max_rounds,
    category: job.category,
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
