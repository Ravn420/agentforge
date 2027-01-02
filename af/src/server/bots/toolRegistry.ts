import { carnivalTasks } from "../carnivalTasks";
import {
  addBrainEntry,
  cleanupBotResidualFiles,
  listBotWorkspaceFiles,
  listKanbanItems,
  loadBotsStore,
  mutateBotsStore,
  readBotWorkspaceFile,
  searchBrainEntries,
  writeBotWorkspaceFile,
} from "./botStore";
import { getSkillById, loadSkillsList } from "./skillLoader";
import { getMaskedUnityConfig, runUnityAction } from "../unity/unityClient";
import { executeGameDevAction } from "../gamedev/executor";
import { listGameDevStatuses } from "../gamedev/registry";
import { createExternalAgentTask } from "./externalAgentManager";
import type {
  BotPlatform,
  BotToolMeta,
  BotToolParameter,
} from "../../shared/botTypes";

export interface BotToolContext {
  botId: string;
  botName: string;
  platform: BotPlatform;
  turnOrigin: string;
}

export interface RegisteredBotTool extends BotToolMeta {
  execute: (args: Record<string, unknown>, ctx: BotToolContext) => Promise<string>;
}

const TOOL_REGISTRY = new Map<string, RegisteredBotTool>();
const MAX_TOOL_OUTPUT = 6000;

export function boundOutput(text: string, maxChars = MAX_TOOL_OUTPUT): string {
  const s = String(text ?? "");
  return s.length > maxChars ? `${s.slice(0, maxChars)}\n...[truncated ${s.length - maxChars} chars]` : s;
}

export function registerBotTool(def: {
  id: string;
  name: string;
  description: string;
  platforms: BotPlatform[];
  requireApproval?: boolean;
  parameters: Record<string, BotToolParameter>;
  execute: (args: Record<string, unknown>, ctx: BotToolContext) => Promise<string>;
}): void {
  TOOL_REGISTRY.set(def.id, {
    id: def.id,
    name: def.name,
    description: def.description,
    platforms: def.platforms,
    // Fail-closed default matching Orville/Hermes ToolPolicy
    requireApproval: def.requireApproval ?? true,
    parameters: def.parameters,
    registeredAt: new Date().toISOString(),
    execute: def.execute,
  });
}

export function sanitizeToolIdList(raw: unknown, maxItems = 64): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    const id = String(item || "").trim();
    if (!id || seen.has(id) || !TOOL_REGISTRY.has(id)) continue;
    seen.add(id);
    clean.push(id);
    if (clean.length >= maxItems) break;
  }
  return clean;
}

export function computeEffectiveToolIds(
  botAllowed?: string[],
  teamAllowed?: string[]
): string[] | undefined {
  const hasBot = Array.isArray(botAllowed);
  const hasTeam = Array.isArray(teamAllowed);
  if (!hasBot && !hasTeam) return undefined;
  if (hasBot && !hasTeam) return botAllowed;
  if (!hasBot && hasTeam) return teamAllowed;
  const teamSet = new Set(teamAllowed);
  return botAllowed.filter((id) => teamSet.has(id));
}

export function listRegisteredTools(
  platform?: BotPlatform,
  allowedToolIds?: string[]
): BotToolMeta[] {
  const all = Array.from(TOOL_REGISTRY.values());
  const allowSet = Array.isArray(allowedToolIds) ? new Set(allowedToolIds) : null;
  const filtered = all.filter((t) => {
    if (platform && !t.platforms.includes(platform)) return false;
    if (allowSet && !allowSet.has(t.id)) return false;
    return true;
  });
  return filtered.map(({ execute: _exec, ...meta }) => meta);
}

export function getRegisteredTool(toolId: string): RegisteredBotTool | null {
  return TOOL_REGISTRY.get(String(toolId || "").trim()) || null;
}

export function buildToolPromptSchema(
  platform: BotPlatform,
  allowedToolIds?: string[]
): string {
  const tools = listRegisteredTools(platform, allowedToolIds);
  if (tools.length === 0) return "No tools assigned for this bot/team on this platform.";
  return tools
    .map((t) => {
      const params = Object.entries(t.parameters)
        .map(([k, v]) => `${k} (${v.type}${v.required ? ", required" : ""}): ${v.description}`)
        .join("; ");
      return `- ${t.id} [${t.requireApproval ? "requires approval" : "auto-allowed"}]: ${t.description}${params ? ` | args: ${params}` : ""}`;
    })
    .join("\n");
}

// ---------------------------------------------------------------------------
// Hermes-style tool self-registration at module import time
// ---------------------------------------------------------------------------

registerBotTool({
  id: "workspace_list",
  name: "List Workspace Files",
  description: "List persistent files inside this bot's isolated workspace.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {},
  async execute(_args, ctx) {
    const files = listBotWorkspaceFiles(ctx.botId);
    if (files.length === 0) return "Workspace is empty.";
    return boundOutput(
      files.map((f) => `${f.path} (${f.size}B${f.residual ? ", residual" : ""})`).join("\n")
    );
  },
});

registerBotTool({
  id: "workspace_read",
  name: "Read Workspace File",
  description: "Read a file inside this bot's own workspace (blocks credentials and lateral reads).",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    path: { type: "string", description: "Relative file path inside this bot workspace", required: true },
  },
  async execute(args, ctx) {
    return boundOutput(readBotWorkspaceFile(ctx.botId, String(args.path || "")));
  },
});

registerBotTool({
  id: "workspace_write",
  name: "Write Workspace File",
  description: "Create or overwrite a file in this bot's persistent workspace.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: true,
  parameters: {
    path: { type: "string", description: "Relative file path to write", required: true },
    content: { type: "string", description: "UTF-8 content to write", required: true },
  },
  async execute(args, ctx) {
    const meta = writeBotWorkspaceFile(ctx.botId, String(args.path || ""), String(args.content ?? ""));
    return `Wrote ${meta.path} (${meta.size} bytes) to ${ctx.botName}'s workspace.`;
  },
});

registerBotTool({
  id: "workspace_cleanup",
  name: "Cleanup Residual Files",
  description: "Remove temporary/scratch residual files (tmp-*, *.tmp, *.bak, draft-*) from this bot's workspace.",
  platforms: ["web", "mcp", "cli", "routines"],
  requireApproval: true,
  parameters: {},
  async execute(_args, ctx) {
    const removed = cleanupBotResidualFiles(ctx.botId);
    return removed.length > 0
      ? `Removed ${removed.length} residual file(s): ${removed.join(", ")}`
      : "No residual temporary files found.";
  },
});

registerBotTool({
  id: "memory_read",
  name: "Read Bot Memory",
  description: "Read persistent memory entries saved across runs for this bot.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {},
  async execute(_args, ctx) {
    const store = loadBotsStore();
    const bot = store.bots.find((b) => b.id === ctx.botId);
    if (!bot || bot.memory.length === 0) return "No memory entries recorded yet.";
    return boundOutput(bot.memory.map((m, i) => `${i + 1}. ${m}`).join("\n"));
  },
});

registerBotTool({
  id: "memory_append",
  name: "Save Memory Note",
  description: "Append a durable fact or decision into this bot's persistent memory.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: true,
  parameters: {
    note: { type: "string", description: "Concise memory note to persist across runs", required: true },
  },
  async execute(args, ctx) {
    const note = String(args.note || "").trim().slice(0, 500);
    if (!note) throw new Error("Memory note cannot be empty.");
    mutateBotsStore((store) => {
      const bot = store.bots.find((b) => b.id === ctx.botId);
      if (!bot) throw new Error("Bot not found.");
      bot.memory = [...bot.memory.slice(-49), note];
      bot.updatedAt = new Date().toISOString();
    });
    return `Saved memory note for ${ctx.botName}: "${note}"`;
  },
});

registerBotTool({
  id: "kanban_list",
  name: "List Kanban Queue",
  description: "Inspect tasks in the AgentForge Kanban desk backed by Carnival tasks.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {},
  async execute() {
    const items = listKanbanItems();
    if (items.length === 0) return "Kanban desk has no tasks yet.";
    return boundOutput(
      items
        .slice(0, 30)
        .map((i) => `[${i.column}] ${i.title} (bot: ${i.assignedBotId || "unassigned"}, id: ${i.id})`)
        .join("\n")
    );
  },
});

registerBotTool({
  id: "kanban_enqueue",
  name: "Enqueue Kanban Task",
  description: "Create a new task in the Kanban 'queued' column for the dispatcher to run later.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: true,
  parameters: {
    title: { type: "string", description: "Short task title", required: true },
    goal: { type: "string", description: "Acceptance criteria or instructions", required: true },
    assignedBotId: { type: "string", description: "Target bot ID", required: false },
  },
  async execute(args, ctx) {
    const title = String(args.title || "").trim().slice(0, 140);
    const goal = String(args.goal || title).trim().slice(0, 1000);
    if (!title) throw new Error("Task title is required.");
    const task = carnivalTasks.create({
      title,
      goal,
      autonomy_level: "confirm_each_step",
      emoji: "🤖",
      when: "Queued by bot",
    });
    carnivalTasks.update(task.id, { status: "queued" });
    const assignedBotId = String(args.assignedBotId || ctx.botId).trim();
    mutateBotsStore((store) => {
      store.kanbanMeta[task.id] = {
        column: "queued",
        assignedBotId,
        updatedAt: new Date().toISOString(),
      };
    });
    return `Queued Kanban task "${task.title}" (id: ${task.id}) assigned to ${assignedBotId}.`;
  },
});

registerBotTool({
  id: "agentforge_status",
  name: "AgentForge Live Status",
  description: "Return live counts for bots, queued/running Kanban tasks, pending approvals, and skills.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {},
  async execute() {
    const store = loadBotsStore();
    const kanban = listKanbanItems();
    const skills = loadSkillsList();
    const pendingApprovals = store.approvals.filter((a) => a.status === "pending").length;
    const queued = kanban.filter((k) => k.column === "queued").length;
    const running = kanban.filter((k) => k.column === "running").length;
    return JSON.stringify(
      {
        bots: store.bots.length,
        skills: skills.length,
        tools: TOOL_REGISTRY.size,
        pendingApprovals,
        kanbanQueued: queued,
        kanbanRunning: running,
        activeRoutines: store.routines.filter((r) => r.enabled).length,
        oauthClientsApproved: store.oauthClients.filter((c) => c.status === "approved").length,
      },
      null,
      2
    );
  },
});

registerBotTool({
  id: "skill_fork",
  name: "Fork Skill Plugin",
  description: "Inspect and prepare a plugin fork run for a registered SKILL.md manifest.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: true,
  parameters: {
    skillId: { type: "string", description: "Skill ID from skills_list", required: true },
    prompt: { type: "string", description: "Prompt for the forked plugin run", required: true },
  },
  async execute(args) {
    const skill = getSkillById(String(args.skillId || ""));
    if (!skill) throw new Error(`Skill not found: ${String(args.skillId || "")}`);
    const prompt = String(args.prompt || "").trim().slice(0, 600);
    return `Prepared plugin fork for skill "${skill.name}" (turn_origin="plugin_fork:${skill.id}"). Prompt: ${prompt}`;
  },
});

registerBotTool({
  id: "brain_search",
  name: "Search Universal Brain",
  description: "Search shared cross-bot knowledge entries in the Universal Brain.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    query: { type: "string", description: "Keywords or topic to search", required: false },
  },
  async execute(args) {
    const store = loadBotsStore();
    if (!store.brainSettings.enabled) {
      return "Universal Brain is currently disabled.";
    }
    const q = String(args.query || "").trim();
    const hits = searchBrainEntries(q, 10);
    if (hits.length === 0) return q ? `No Universal Brain entries matched "${q}".` : "No entries found in the Universal Brain.";
    return boundOutput(
      hits
        .map(
          (e) =>
            `[${e.category}${e.pinned ? ", pinned" : ""}] ${e.title} (by ${e.authorName}): ${e.content}`
        )
        .join("\n\n")
    );
  },
});

registerBotTool({
  id: "brain_save",
  name: "Save to Universal Brain",
  description: "Propose a shared knowledge note visible to all bots (secret-filtered and approval-gated by default).",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: true,
  parameters: {
    title: { type: "string", description: "Short clear title", required: true },
    content: { type: "string", description: "Concise shared fact, decision, or procedure", required: true },
    category: {
      type: "string",
      description: "fact | decision | preference | procedure | context",
      required: false,
    },
    tags: { type: "string", description: "Comma-separated tags", required: false },
  },
  async execute(args, ctx) {
    const saved = addBrainEntry({
      title: String(args.title || ""),
      content: String(args.content || ""),
      category: String(args.category || "fact") as any,
      tags: String(args.tags || ""),
      authorId: ctx.botId,
      authorName: ctx.botName,
      pinned: false,
    });
    return `Saved to Universal Brain: "${saved.title}" (${saved.category}, id: ${saved.id}).`;
  },
});

// ---------------------------------------------------------------------------
// Unity Game Development Connector tools
// ---------------------------------------------------------------------------

registerBotTool({
  id: "unity_status",
  name: "Unity Connector Status",
  description: "Check which Unity Cloud, Build Automation, LevelPlay, Vivox, and MCP Editor Bridge credentials are configured (secrets remain masked).",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {},
  async execute() {
    return boundOutput(JSON.stringify(getMaskedUnityConfig(), null, 2));
  },
});

registerBotTool({
  id: "unity_list_builds",
  name: "Unity List Builds",
  description: "List recent Unity Build Automation builds across targets or for a specific buildTargetId.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    targetId: { type: "string", description: "Build target ID or _all", required: false },
    perPage: { type: "string", description: "Max builds to return (1-50)", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("builds.list", args);
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "unity_trigger_build",
  name: "Unity Trigger Build",
  description: "Trigger a live Unity Build Automation cloud build for a target (WebGL, Android, iOS, PC).",
  platforms: ["web", "mcp", "cli", "routines"],
  requireApproval: true,
  parameters: {
    targetId: { type: "string", description: "Build target ID", required: true },
    clean: { type: "string", description: "true or false", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("builds.trigger", args, { approved: true });
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "unity_remote_config_get",
  name: "Unity Get Remote Config",
  description: "Read live Unity Remote Config balance keys and feature flags for an environment.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    environmentId: { type: "string", description: "Optional Unity environment ID", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("remoteConfig.get", args);
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "unity_remote_config_update",
  name: "Unity Update Remote Config",
  description: "Update a live Unity Remote Config tuning document (approval-gated).",
  platforms: ["web", "mcp", "cli", "routines"],
  requireApproval: true,
  parameters: {
    configId: { type: "string", description: "Remote Config ID", required: true },
    payload: { type: "string", description: "JSON payload string", required: true },
    environmentId: { type: "string", description: "Optional Unity environment ID", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("remoteConfig.update", args, { approved: true });
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "unity_search_assets",
  name: "Unity Search Cloud Assets",
  description: "Search 3D models, textures, audio, materials, and prefabs in Unity Cloud Asset Manager.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    query: { type: "string", description: "Asset search text", required: false },
    limit: { type: "string", description: "Max assets to return", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("assets.search", args);
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "unity_diagnostics",
  name: "Unity Crash Diagnostics",
  description: "Fetch Unity Cloud Diagnostics crash and exception reports.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    limit: { type: "string", description: "Max reports to fetch", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("diagnostics.listIssues", args);
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "unity_levelplay_report",
  name: "Unity LevelPlay Revenue Report",
  description: "Pull real ad mediation impressions, eCPM, clicks, and revenue from LevelPlay Reporting API.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    startDate: { type: "string", description: "YYYY-MM-DD", required: true },
    endDate: { type: "string", description: "YYYY-MM-DD", required: true },
    metrics: { type: "string", description: "Comma-separated metrics", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("levelplay.getReport", args);
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "unity_editor_commands",
  name: "Unity CLI & MCP Presets",
  description: "Get copy-ready Unity batchmode test/build CLI commands and custom McpToolRegistry C# templates.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {},
  async execute() {
    const res = await runUnityAction("editor.commands");
    return boundOutput(JSON.stringify(res.data, null, 2));
  },
});

registerBotTool({
  id: "unity_editor_call",
  name: "Unity Editor MCP Tool Call",
  description: "Call a live tool on the configured Unity Editor MCP Bridge (Scene, Prefabs, C#, Console, Play Mode).",
  platforms: ["web", "mcp", "cli"],
  requireApproval: true,
  parameters: {
    toolName: { type: "string", description: "MCP tool exposed by Unity Editor bridge", required: true },
    arguments: { type: "string", description: "JSON arguments string", required: false },
  },
  async execute(args) {
    const res = await runUnityAction("editor.invoke", args, { approved: true });
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

// ---------------------------------------------------------------------------
// Unified End-to-End Game Development Connector Tools (39 connectors)
// ---------------------------------------------------------------------------

registerBotTool({
  id: "gamedev_list_connectors",
  name: "List Game Dev Connectors",
  description: "List all 39 additional game-development connectors across planning, engines, 3D/2D art, audio, narrative, localization, backend, CI/CD, QA, publishing, and analytics with live configured status.",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {},
  async execute() {
    return boundOutput(JSON.stringify(listGameDevStatuses(), null, 2));
  },
});

registerBotTool({
  id: "gamedev_polyhaven_search",
  name: "Poly Haven CC0 Asset Search",
  description: "Search free public-domain HDRIs, PBR textures, and 3D models from Poly Haven (no API key required).",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    type: { type: "string", description: "models | textures | hdris | all", required: false },
    category: { type: "string", description: "Optional category filter", required: false },
    limit: { type: "string", description: "Max items (1-50)", required: false },
  },
  async execute(args) {
    const res = await executeGameDevAction("polyhaven", "assets.list", args);
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "gamedev_action",
  name: "Run Game Dev Connector Read Action",
  description: "Execute any read-only action or local validator (Poly Haven, Steamworks, PlayFab, Crowdin, LDtk/Tiled, Ink/Twine, Spine, Machinations, GameCI, etc.).",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: false,
  parameters: {
    connectorId: { type: "string", description: "Connector ID (e.g. steamworks, polyhaven, ink_twine, ldtk_tiled, machinations, gameci)", required: true },
    actionId: { type: "string", description: "Action ID on that connector", required: true },
    argsJson: { type: "string", description: "JSON object of action arguments", required: false },
  },
  async execute(args) {
    let parsed: Record<string, unknown> = {};
    if (args.argsJson) {
      parsed = JSON.parse(String(args.argsJson));
    }
    const res = await executeGameDevAction(String(args.connectorId || ""), String(args.actionId || ""), parsed, { approved: false });
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "gamedev_action_write",
  name: "Run Game Dev Write/Generate Action",
  description: "Execute an approval-gated write, generation, build, or editor action across any game-dev connector (ElevenLabs TTS/SFX, Meshy/Tripo 3D, Scenario, HacknPlan, Miro, PlayFab, Codemagic, Unreal/Godot/Blender MCP).",
  platforms: ["web", "mcp", "cli", "routines"],
  requireApproval: true,
  parameters: {
    connectorId: { type: "string", description: "Connector ID", required: true },
    actionId: { type: "string", description: "Action ID", required: true },
    argsJson: { type: "string", description: "JSON object of action arguments", required: true },
  },
  async execute(args) {
    const parsed = JSON.parse(String(args.argsJson || "{}"));
    const res = await executeGameDevAction(String(args.connectorId || ""), String(args.actionId || ""), parsed, { approved: true });
    return boundOutput(JSON.stringify(res, null, 2));
  },
});

registerBotTool({
  id: "delegate_external_agent",
  name: "Delegate to External Agent (Manus / A2A)",
  description: "Delegate a complex multi-step research or coding task to an external agent network (Manus AI v2 or A2A federated protocol peer).",
  platforms: ["web", "mcp", "cli", "routines", "group_chat"],
  requireApproval: true,
  parameters: {
    agentType: { type: "string", description: "manus or a2a", required: true },
    prompt: { type: "string", description: "Detailed task objective prompt", required: true },
    title: { type: "string", description: "Optional short task title", required: false },
    endpointUrl: { type: "string", description: "Optional remote A2A agent endpoint URL", required: false },
  },
  async execute(args) {
    const agentType = (String(args.agentType || "manus").toLowerCase() === "a2a" ? "a2a" : "manus") as any;
    const prompt = String(args.prompt || "").trim();
    const title = args.title ? String(args.title) : undefined;
    const endpointUrl = args.endpointUrl ? String(args.endpointUrl) : undefined;
    if (!prompt) throw new Error("Prompt is required for external agent delegation.");
    const record = await createExternalAgentTask(agentType, prompt, title, endpointUrl);
    return boundOutput(
      JSON.stringify(
        {
          success: true,
          internalTaskId: record.id,
          externalTaskId: record.externalTaskId,
          agentType: record.agentType,
          status: record.status,
          currentQuestion: record.currentQuestion,
          messagesCount: record.messages.length,
          artifactsCount: record.artifacts.length,
        },
        null,
        2
      )
    );
  },
});

