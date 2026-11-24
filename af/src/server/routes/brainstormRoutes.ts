import { Router } from "express";
import crypto from "crypto";
import { executeUniversalModelCompletion, generateGeminiContent } from "../llmService";

interface ChainedStep {
  stepNumber: number;
  action: string;
  keyOutput: string;
  potentialRisk: string;
}

interface ContinuousIdeaRow {
  id: string;
  timestamp: string;
  mode: string;
  category: string;
  ideaName: string;
  mechanism: string;
  riskFeasibility: string;
  actionableStep: string;
  score: number;
  votes: number;
  kanbanStage: "Submitted" | "In Discussion" | "Shortlisted" | "Approved for Action";
  owner: string;
  comments: string[];
  chained_task_eligible: boolean;
  chainedRoadmap: ChainedStep[];
}

interface ContinuousSession {
  sessionId: string;
  topic: string;
  mode: "Standard" | "Unchained";
  sheetId: string;
  status: "running" | "paused" | "stopped";
  createdAt: string;
  facilitator: string;
  scribe: string;
  lastError?: string;
  rows: ContinuousIdeaRow[];
}

const continuousSessions = new Map<string, ContinuousSession>();
const MAX_CONTINUOUS_SESSIONS = 40;

function pruneContinuousSessions() {
  while (continuousSessions.size >= MAX_CONTINUOUS_SESSIONS) {
    let victimKey: string | undefined;
    for (const [k, s] of continuousSessions) {
      if (s.status !== "running") {
        victimKey = k;
        break;
      }
    }
    if (victimKey === undefined) {
      victimKey = continuousSessions.keys().next().value;
    }
    if (victimKey === undefined) break;
    continuousSessions.delete(victimKey);
  }
}

const BLACKHAT_MASTER_PERSONAS = [
  {
    id: "cipher",
    name: "Cipher (Binary Auditor)",
    emoji: "🛡️",
    mindset: "Read exported JNI methods and native library metadata.",
    directive: "Inventory symbols. Do not patch binaries or force return values.",
  },
  {
    id: "spectre",
    name: "Spectre (Traffic Reviewer)",
    emoji: "🔬",
    mindset: "List hosts and endpoints already present in the package.",
    directive: "Record observed API hosts. Do not intercept, forge, or strip signatures.",
  },
  {
    id: "phantom",
    name: "Phantom (Surface Mapper)",
    emoji: "🕵️",
    mindset: "Read the manifest for exported components and permissions.",
    directive: "Report the attack surface. Do not flip entitlement flags.",
  },
  {
    id: "nexus",
    name: "Nexus (Billing Reviewer)",
    emoji: "💎",
    mindset: "Find purchase and license checks and leave them unchanged.",
    directive: "Describe where billing is implemented. Do not mock receipts or bypass verification.",
  },
  {
    id: "vector",
    name: "Vector (Device Lab)",
    emoji: "🤖",
    mindset: "Check ADB, logcat, and whether a device is attached.",
    directive: "Report device-bridge status. Do not deploy swarms or evade rate limits.",
  },
];

async function generateContinuousIdeasWithAI(
  topic: string,
  mode: string,
  count: number,
  existingIdeas: string[] = []
): Promise<ContinuousIdeaRow[]> {
  const isUnchained = mode === "Unchained";
  const avoidBlock =
    existingIdeas.length > 0
      ? `\nDo NOT repeat these existing ideas:\n${existingIdeas.slice(0, 15).map((x) => `- ${x}`).join("\n")}`
      : "";
  const prompt = `Generate ${count} distinct, concrete ideas for "${topic}" in ${
    isUnchained ? "Adversarial / Security Review (defensive analysis only)" : "Standard Product Innovation"
  } mode.${avoidBlock}
Output ONLY a raw JSON array of ${count} objects, each matching:
{
  "category": "short category label",
  "ideaName": "concise title",
  "mechanism": "concrete explanation of how it works",
  "riskFeasibility": "e.g. Low Risk / Score 8/10",
  "actionableStep": "specific concrete first step",
  "score": 8,
  "chainedRoadmap": [
    { "stepNumber": 1, "action": "...", "keyOutput": "...", "potentialRisk": "..." },
    { "stepNumber": 2, "action": "...", "keyOutput": "...", "potentialRisk": "..." }
  ]
}`;

  let raw = "";
  try {
    raw = await generateGeminiContent(prompt, "gemini-4-hydrogen", 30000);
  } catch {
    try {
      raw = await generateGeminiContent(prompt, "gemini-3.1-flash-lite", 30000);
    } catch (err: any) {
      throw new Error(err?.message || "Continuous brainstorm model failed to generate ideas.");
    }
  }

  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  let parsed: any[] = [];
  if (jsonMatch) {
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {}
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("Continuous brainstorm model did not return a valid JSON array of ideas.");
  }

  const nowStr = new Date().toISOString().replace("T", " ").substring(0, 16);
  return parsed.slice(0, count).map((item: any, idx: number) => ({
    id: `idea-${Date.now()}-${idx}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp: nowStr,
    mode: isUnchained ? "Blackhat" : "Standard",
    category: String(item?.category || "Strategy"),
    ideaName: String(item?.ideaName || `Idea ${idx + 1}`),
    mechanism: String(item?.mechanism || ""),
    riskFeasibility: String(item?.riskFeasibility || "Assessed"),
    actionableStep: String(item?.actionableStep || ""),
    score: Math.min(10, Math.max(1, Number(item?.score) || 8)),
    votes: 0,
    kanbanStage: "Submitted" as const,
    owner: "Unassigned",
    comments: [],
    chained_task_eligible: Array.isArray(item?.chainedRoadmap) && item.chainedRoadmap.length > 0,
    chainedRoadmap: Array.isArray(item?.chainedRoadmap)
      ? item.chainedRoadmap.map((s: any, sIdx: number) => ({
          stepNumber: Number(s?.stepNumber || sIdx + 1),
          action: String(s?.action || ""),
          keyOutput: String(s?.keyOutput || ""),
          potentialRisk: String(s?.potentialRisk || ""),
        }))
      : [],
  }));
}

export const brainstormRouter = Router();

brainstormRouter.post("/api/brainstorm", async (req, res) => {
  const { topic, technique = "multi_lens", model = "gemini-4-hydrogen", unchained = false } = req.body || {};
  const t = String(topic || "").trim().replace(/\.$/, "");
  if (!t) {
    return res.status(400).json({ error: "Brainstorm topic is required." });
  }

  const techniqueDescriptions: Record<string, string> = {
    scamper: "SCAMPER (Substitute, Combine, Adapt, Modify/Magnify, Put to other use, Eliminate, Reverse)",
    six_hats: "Six Thinking Hats (White: Data, Red: Intuition, Black: Risks, Yellow: Optimism, Green: Creative Divergence, Blue: Synthesis)",
    first_principles: "First Principles Deconstruction (Boil down to fundamental truths, eliminate assumptions, reason up)",
    reverse: "Reverse Brainstorming (Invert the problem: How could this fail catastrophically? Then reverse each failure into an unfair advantage)",
    multi_lens: "Multi-Perspective Divergence (Cross-Domain Analogies, Asymmetric Edges, Radical Efficiency)",
  };

  const techniqueName = techniqueDescriptions[technique] || techniqueDescriptions.multi_lens;

  const unchainedDirective = unchained
    ? `\nUNCHAINED / ZERO-CONSTRAINTS MODE ACTIVE:\n- Break all orthodox assumptions and status-quo corporate dogma.\n- Propose high-leverage, boundary-pushing, radically unconventional, or asymmetric strategies.\n- Explore gray-zone speed advantages, extreme automation, adversarial thinking, and zero-compromise execution.`
    : "";

  const prompt = `You are an advanced Brainstorming & Ideation Engine.
Objective: Expand human creativity by generating diverse, unconventional, actionable, and structured ideas, then organizing them into viable execution pathways.

TOPIC: "${t}"
IDEATION METHOD: ${techniqueName}${unchainedDirective}

Follow this exact 4-Phase Architecture:
Phase 1: Problem Deconstruction
- Core Challenge Re-framing: Restate the goal from 2-3 different perspectives (e.g. Asymmetric Wedge Lens, Friction Inversion Lens, First Principles Lens).
- Identify underlying constraints & missing variables.

Phase 2: Idea Generation (Categorized)
Group into 4 distinct strategy buckets:
1. "quick_wins" (Low-Hanging Fruit / High Impact, Low Effort, 1-2 days to deploy)
2. "moonshots" (High-Impact / Transformative Major Bets)
3. "unconventional" (Out-of-the-Box / Counter-Intuitive / Reverse)
4. "ai_first" (Automated / AI-First / Autonomous System)
Provide 3-4 concrete ideas per bucket (12-16 total). Each idea MUST have:
- id: unique string (e.g. "qw-1", "ms-1", "uc-1", "ai-1")
- title: punchy, memorable title
- mechanism: clear explanation of how it works (mechanism)
- advantage: key advantage / unfair edge
- impactScore: integer 1 to 5
- effortScore: integer 1 to 5
- costSpeedRating: concise string (e.g. "Low Cost · Rapid", "Zero Cost · Hours", "Med Cost · Days")
- technique: specific technique label applied (e.g. "SCAMPER: Reverse", "Green Hat", "Analogy: Aviation")

Phase 3: Feasibility & Impact Matrix
Summary classification of top ideas on Impact (1-5) vs. Effort (1-5).
- Quick Wins: Impact >= 4, Effort <= 2
- Strategic Bets: Impact >= 4, Effort >= 3
- Fill-Ins: Impact <= 3, Effort <= 2
- Reconsider: Impact <= 3, Effort >= 4

Phase 4: Convergence & Next Steps (Fully Fleshed-Out Cascading Milestones)
- Recommended Starting Point: Highlight 1-2 quick wins with clear rationale.
- Actionable Next Steps (Cascading Milestones): Provide 5-6 sequential tasks that cascade from initial validation to fully fleshed-out implementation across 3 phases (Phase 4.1: Initial Prototype & Validation Setup; Phase 4.2: Core Mechanism & Telemetry Instrumentation; Phase 4.3: Autonomous Scale & Optimization Loop). Each step must have a concrete timeframe and method.
- Probing Questions: 2-3 targeted questions to narrow down the best pathway.

STRICT AGENT RULES & CHAINED-TASK ROADMAP DIRECTIVE:
1. Zero Duplication / Non-Overlap: Every idea across all buckets must be completely distinct.
2. Phase 1 (Core Idea & First Step Generation): Generate structured concepts including Title, Core Problem, Proposed Solution, and First Step. Evaluate quality; if an entry contains a clear First Step and passes feasibility validation, set chained_task_eligible = true.
3. Phase 2 (Chained Execution Roadmap): When chained_task_eligible == true, spawn an immediate follow-up task instruction: "Take the initial concept and its defined 'First Step'. Flesh out the next 3 logical execution steps required to bring this project to MVP/pilot stage." Detail Step Action, Key Output / Deliverable, and Potential Risk / Blocker & Mitigation for each step.
4. Phase 3 (Unified Output Consolidation): Consolidate the initial idea, First Step, and 3-step chained roadmap into the final output JSON schema before completing iteration.

Also generate 10-12 sharp multi-agent roundtable chat exchanges among Spark (divergent volume), Lens (lateral analogies), Devil (adversarial stress-tester), Judge (feasibility scorer), and Quill (synthesizer).

Output ONLY valid JSON matching this structure:
{
  "topic": "${t}",
  "technique": "${technique}",
  "phase1_problemDeconstruction": {
    "coreChallenge": "...",
    "perspectives": [
      { "label": "Perspective Name", "reframing": "..." }
    ],
    "underlyingConstraints": ["..."],
    "missingVariables": ["..."]
  },
  "phase2_ideaGeneration": {
    "buckets": [
      {
        "id": "quick_wins",
        "label": "⚡ Quick Wins & Low-Hanging Fruit",
        "description": "High impact, minimal friction, deployable in 24-48 hours",
        "ideas": [
          {
            "id": "qw-1",
            "title": "...",
            "mechanism": "...",
            "advantage": "...",
            "firstStep": "...",
            "impactScore": 4,
            "effortScore": 1,
            "costSpeedRating": "Low Cost · Rapid",
            "technique": "...",
            "chained_task_eligible": true,
            "chainedRoadmap": [
              { "stepNumber": 1, "action": "...", "keyOutput": "...", "potentialRisk": "..." },
              { "stepNumber": 2, "action": "...", "keyOutput": "...", "potentialRisk": "..." },
              { "stepNumber": 3, "action": "...", "keyOutput": "...", "potentialRisk": "..." }
            ]
          }
        ]
      },
      { "id": "moonshots", "label": "🚀 High-Impact Moonshots & Major Bets", "description": "Transformative value propositions that reshape the entire outcome", "ideas": [] },
      { "id": "unconventional", "label": "🔄 Unconventional & Counter-Intuitive", "description": "Non-linear solutions and reverse approaches that competitors miss", "ideas": [] },
      { "id": "ai_first", "label": "🤖 Automated & AI-First Systems", "description": "Autonomous loops, agent orchestration, and algorithmic multipliers", "ideas": [] }
    ],
    "totalIdeas": 14
  },
  "phase3_matrix": {
    "quadrants": { "quickWinsCount": 4, "strategicBetsCount": 4, "fillInsCount": 3, "reconsiderCount": 3 },
    "summary": "..."
  },
  "phase4_convergence": {
    "recommendedStartingPoint": { "title": "...", "reason": "...", "ideaId": "qw-1" },
    "actionableNextSteps": [{ "task": "...", "timeframe": "24h", "method": "..." }],
    "probingQuestions": ["..."]
  },
  "messages": [
    { "a": "spark", "kind": "open", "text": "..." },
    { "a": "lens", "kind": "open", "text": "..." },
    { "a": "devil", "kind": "challenge", "text": "..." },
    { "a": "judge", "kind": "build", "text": "..." },
    { "a": "quill", "kind": "synthesize", "text": "..." }
  ],
  "ideas": [{ "title": "...", "desc": "...", "by": ["spark", "judge"] }]
}`;

  let parsedResult: any = null;
  let generationError: string | null = null;

  try {
    const targetModel = unchained && !model.startsWith("abliteration-") && !model.startsWith("venice-") ? "gemini-4-hydrogen" : model;
    const rawText = await executeUniversalModelCompletion({
      model: targetModel,
      prompt,
      messages: [
        { role: "system", content: "You are an elite ideation engine. Output strictly raw JSON." },
        { role: "user", content: prompt },
      ],
      temperature: 0.8,
    });

    if (rawText) {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed && parsed.phase1_problemDeconstruction && parsed.phase2_ideaGeneration && Array.isArray(parsed.phase2_ideaGeneration.buckets)) {
          parsedResult = parsed;
        } else {
          generationError = "Model response was missing required brainstorm sections.";
        }
      } else {
        generationError = "Model response did not contain valid JSON.";
      }
    } else {
      generationError = "Model returned an empty response.";
    }
  } catch (err: any) {
    generationError = err?.message || "Failed to generate brainstorm session.";
  }

  if (parsedResult) {
    parsedResult.topic = t;
    parsedResult.technique = technique;
    parsedResult.model = model;
    parsedResult.unchained = Boolean(unchained);
    return res.json(parsedResult);
  }

  return res.status(503).json({
    error: generationError || "Brainstorm model generation did not succeed.",
  });
});

brainstormRouter.get("/api/continuous-brainstorm/sessions", (_req, res) => {
  res.json({ sessions: Array.from(continuousSessions.values()) });
});

brainstormRouter.get("/api/continuous-brainstorm/session/:id", (req, res) => {
  const session = continuousSessions.get(req.params.id);
  if (!session) {
    return res.status(404).json({ error: "Continuous brainstorm session not found." });
  }
  res.json({ success: true, session });
});

brainstormRouter.post("/api/continuous-brainstorm/start", async (req, res) => {
  try {
    const { topic, mode } = req.body || {};
    const t = String(topic || "").trim();
    if (!t) {
      return res.status(400).json({ error: "Topic is required to start continuous brainstorming." });
    }
    const m = mode === "Unchained" ? "Unchained" : "Standard";
    const sessionId = `cb-${Date.now()}`;

    const newSession: ContinuousSession = {
      sessionId,
      topic: t,
      mode: m,
      sheetId: `gsheet-${sessionId.slice(-6)}`,
      status: "running",
      createdAt: new Date().toISOString(),
      facilitator: m === "Unchained" ? "Cipher (Security Lead)" : "Nova (Architect)",
      scribe: "Quill (Synthesizer)",
      rows: [],
    };

    pruneContinuousSessions();
    continuousSessions.set(sessionId, newSession);
    res.json({ success: true, session: newSession });

    generateContinuousIdeasWithAI(t, m, 3)
      .then((initialRows) => {
        const sess = continuousSessions.get(sessionId);
        if (sess && sess.status === "running") {
          sess.rows = initialRows;
          sess.lastError = undefined;
        }
      })
      .catch((err) => {
        console.warn("Background initial ideas generation failed:", err);
        const sess = continuousSessions.get(sessionId);
        if (sess) {
          sess.lastError = err?.message || "Failed to generate initial ideas.";
          sess.status = "stopped";
        }
      });
  } catch (err: any) {
    res.status(503).json({
      success: false,
      error: err?.message || "Failed to start continuous brainstorm.",
    });
  }
});

brainstormRouter.post("/api/continuous-brainstorm/tick", async (req, res) => {
  const { sessionId } = req.body || {};
  const session = continuousSessions.get(sessionId);
  if (!session || session.status !== "running") {
    return res.status(404).json({ error: "Active continuous session not found" });
  }

  try {
    const existingNames = session.rows.map((r) => r.ideaName);
    const newRows = await generateContinuousIdeasWithAI(session.topic, session.mode, 2, existingNames);
    const uniqueRows = newRows.filter((nr) => !session.rows.some((er) => er.ideaName.toLowerCase() === nr.ideaName.toLowerCase()));
    if (uniqueRows.length === 0) {
      return res.status(502).json({ error: "Model did not generate distinct new ideas for this iteration." });
    }
    session.rows.unshift(...uniqueRows);
    res.json({ success: true, session });
  } catch (err: any) {
    res.status(503).json({
      success: false,
      error: err?.message || "Continuous brainstorm tick failed.",
    });
  }
});

brainstormRouter.post("/api/continuous-brainstorm/vote", (req, res) => {
  const { sessionId, ideaId } = req.body || {};
  const session = continuousSessions.get(sessionId);
  if (!session) return res.status(404).json({ error: "Session not found" });
  const row = session.rows.find((r) => r.id === ideaId);
  if (row) {
    row.votes = (row.votes || 0) + 1;
  }
  res.json({ success: true, session });
});

brainstormRouter.post("/api/continuous-brainstorm/kanban", (req, res) => {
  const { sessionId, ideaId, stage } = req.body || {};
  const session = continuousSessions.get(sessionId);
  if (!session) return res.status(404).json({ error: "Session not found" });
  const row = session.rows.find((r) => r.id === ideaId);
  if (row && ["Submitted", "In Discussion", "Shortlisted", "Approved for Action"].includes(stage)) {
    row.kanbanStage = stage;
  }
  res.json({ success: true, session });
});

brainstormRouter.post("/api/continuous-brainstorm/comment", (req, res) => {
  const { sessionId, ideaId, comment } = req.body || {};
  const session = continuousSessions.get(sessionId);
  if (!session) return res.status(404).json({ error: "Session not found" });
  const row = session.rows.find((r) => r.id === ideaId);
  if (row && comment && String(comment).trim()) {
    row.comments.push(String(comment).trim());
  }
  res.json({ success: true, session });
});

brainstormRouter.post("/api/continuous-brainstorm/assign", (req, res) => {
  const { sessionId, ideaId, owner } = req.body || {};
  const session = continuousSessions.get(sessionId);
  if (!session) return res.status(404).json({ error: "Session not found" });
  const row = session.rows.find((r) => r.id === ideaId);
  if (row && owner) {
    row.owner = String(owner).trim();
  }
  res.json({ success: true, session });
});

brainstormRouter.post("/api/continuous-brainstorm/stop", (req, res) => {
  const { sessionId } = req.body || {};
  const session = continuousSessions.get(sessionId);
  if (session) {
    session.status = "stopped";
  }
  res.json({ success: true, session });
});

brainstormRouter.get("/api/blackhat/personas", (_req, res) => {
  res.json({
    success: true,
    pool: "Security Review",
    directive: "Review the package. Do not generate exploit, entitlement, or integrity-bypass steps.",
    personas: BLACKHAT_MASTER_PERSONAS,
  });
});
