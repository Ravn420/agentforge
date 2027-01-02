import crypto from "crypto";
import type { Request } from "express";
import type {
  AppActionReceipt,
  ChatClientEffect,
} from "../shared/selfControlTypes";
import type {
  BotProfile,
  BotTeam,
  BotTeamMode,
  BrainEntryCategory,
  KanbanColumn,
} from "../shared/botTypes";
import {
  LLM_PROVIDERS_CONFIG,
  addOrUpdateCustomProvider,
  hasRuntimeProviderKey,
  removeCustomProvider,
  setRuntimeProviderKey,
} from "./llmService";
import { addManusAccounts, parseBulkManusKeyEntries } from "./manusPool";
import {
  getAllModelSystemPrompts,
  upsertModelSystemPrompt,
} from "./modelSystemPromptStore";
import {
  addBrainEntry,
  buildDefaultBotIdentity,
  cleanupAllResidualFiles,
  deleteBrainEntry,
  listKanbanItems,
  loadBotsStore,
  makeBotId,
  mutateBotsStore,
  sanitizeBotIdentity,
  sanitizeIdentifier,
  setOfficePaused,
  syncBotIdentityFiles,
} from "./bots/botStore";
import {
  buildCompactCapabilityCatalogPrompt,
  mergeBotCapabilities,
  recommendTeamCapabilities,
  sanitizeSkillIdList,
  sanitizeToolIdsWithReport,
} from "./bots/capabilityMatcher";
import {
  dispatchNextQueuedKanbanTask,
  runBotRoutineNow,
  runBotTeamMission,
  runManagerDelegation,
} from "./bots/botEngine";
import { broadcastOfficeRefresh, emitOfficeEvent } from "./bots/officeEvents";
import { loadSkillsList } from "./bots/skillLoader";
import { carnivalTasks, type TaskStatus } from "./carnivalTasks";
import {
  adoptFinchTaskToAgentForge,
  importFinchSkillToBotsStudio,
  listFinchMarketTasks,
  searchFinchMarket,
} from "./finchClient";

function mapKanbanToTaskStatus(col: KanbanColumn): TaskStatus {
  if (col === "done") return "completed";
  if (col === "running") return "running";
  if (col === "approval") return "paused";
  return "queued";
}

const MAX_ACTIONS_PER_TURN = 6;
const VALID_BOTS_TABS = new Set([
  "manager",
  "bots",
  "teams",
  "brain",
  "office",
  "groups",
  "tasks",
  "finch",
  "setup",
]);
const VALID_VIEWS = new Set([
  "home",
  "chat",
  "bots",
  "design",
  "research",
  "brainstorm",
  "crew",
  "external-agents",
  "terminal",
  "vms",
  "android-reforge",
  "claw",
  "tasks",
  "connectors",
  "gateways",
  "history",
  "settings",
  "llm-vault",
]);
const VALID_KANBAN_COLS = new Set<KanbanColumn>([
  "backlog",
  "queued",
  "running",
  "approval",
  "done",
]);
const VALID_BRAIN_CATEGORIES = new Set<BrainEntryCategory>([
  "fact",
  "decision",
  "preference",
  "procedure",
  "context",
]);

const ACTION_BLOCK_REGEX = /```(?:app_action|agentforge_action)\s*\r?\n([\s\S]*?)```/gi;

function receiptId(): string {
  return `act-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? "").trim().slice(0, maxLen);
}

function maskPossibleSecrets(text: string): string {
  return String(text || "")
    .replace(/\b(sk-[a-zA-Z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,}|ghp_[a-zA-Z0-9]{10,}|xox[baprs]-[a-zA-Z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{12,})\b/g, "[REDACTED]");
}

/**
 * Checks that browser-initiated mutations originate from the same host.
 * Requests without an Origin header (same-origin non-CORS fetches / curl) are allowed.
 */
export function isSameOriginMutation(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin || typeof origin !== "string") return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers["x-forwarded-host"] || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    const host = String(req.headers.host || "").trim().toLowerCase();
    return (
      (forwardedHost && originHost === forwardedHost) ||
      (host && originHost === host)
    );
  } catch {
    return false;
  }
}

export interface LiveAppStateSummary {
  bots: Array<{
    id: string;
    name: string;
    emoji: string;
    role: string;
    model: string;
    isManager?: boolean;
  }>;
  teams: Array<{
    id: string;
    name: string;
    emoji: string;
    mode: BotTeamMode;
    leadBotId: string;
    memberIds: string[];
    taskFocus: string;
    status: string;
  }>;
  delegationsCount: number;
  providers: Array<{
    id: string;
    name: string;
    hasKey: boolean;
    isCustom: boolean;
    customBaseUrl?: string;
    sampleModels: string[];
  }>;
  brain: {
    count: number;
    recent: Array<{ id: string; title: string; category: string }>;
  };
  kanban: {
    total: number;
    byColumn: Record<string, number>;
    recent: Array<{ id: string; title: string; column: string; assignedBotId?: string }>;
  };
  routines: Array<{ id: string; name: string; botId: string; intervalMinutes: number; enabled: boolean }>;
  skills: Array<{ id: string; name: string }>;
  groupChats: Array<{ id: string; title: string; botIds: string[] }>;
  pendingApprovalsCount: number;
  officePaused: boolean;
  customSystemPromptsCount: number;
  views: string[];
  botsTabs: string[];
}

export function getLiveAppStateSummary(): LiveAppStateSummary {
  const store = loadBotsStore();
  const kanbanItems = listKanbanItems();
  const byColumn: Record<string, number> = {
    backlog: 0,
    queued: 0,
    running: 0,
    approval: 0,
    done: 0,
  };
  for (const item of kanbanItems) {
    byColumn[item.column] = (byColumn[item.column] || 0) + 1;
  }

  const providers = Object.values(LLM_PROVIDERS_CONFIG).map((p) => ({
    id: p.id,
    name: p.name,
    hasKey: hasRuntimeProviderKey(p.id),
    isCustom: Boolean(p.isCustom),
    customBaseUrl: p.customBaseUrl,
    sampleModels: (p.sampleModels || []).slice(0, 6),
  }));

  const promptsMap = getAllModelSystemPrompts();

  return {
    bots: store.bots.map((b) => ({
      id: b.id,
      name: b.name,
      emoji: b.emoji,
      role: b.role,
      model: b.model,
      isManager: Boolean(b.isManager),
    })),
    teams: store.teams.map((t) => ({
      id: t.id,
      name: t.name,
      emoji: t.emoji,
      mode: t.mode,
      leadBotId: t.leadBotId,
      memberIds: t.members.map((m) => m.botId),
      taskFocus: t.taskFocus,
      status: t.status,
    })),
    delegationsCount: (store.delegations || []).length,
    providers,
    brain: {
      count: store.brain.length,
      recent: store.brain.slice(0, 10).map((e) => ({
        id: e.id,
        title: e.title,
        category: e.category,
      })),
    },
    kanban: {
      total: kanbanItems.length,
      byColumn,
      recent: kanbanItems.slice(0, 10).map((k) => ({
        id: k.id,
        title: k.title,
        column: k.column,
        assignedBotId: k.assignedBotId,
      })),
    },
    routines: store.routines.map((r) => ({
      id: r.id,
      name: r.name,
      botId: r.botId,
      intervalMinutes: r.intervalMinutes,
      enabled: r.enabled,
    })),
    skills: loadSkillsList().map((sk) => ({ id: sk.id, name: sk.name })),
    groupChats: store.groupChats.map((g) => ({
      id: g.id,
      title: g.title,
      botIds: g.botIds,
    })),
    pendingApprovalsCount: store.approvals.filter((a) => a.status === "pending").length,
    officePaused: Boolean(store.office?.paused),
    customSystemPromptsCount: Object.keys(promptsMap).length,
    views: Array.from(VALID_VIEWS),
    botsTabs: Array.from(VALID_BOTS_TABS),
  };
}

export function buildAppSelfAwarenessPrompt(): string {
  const s = getLiveAppStateSummary();
  const botsList = s.bots
    .map((b) => `${b.id}(${b.name}${b.isManager ? ":MANAGER" : ""}, role="${b.role}")`)
    .join(", ");
  const teamsList =
    s.teams.length > 0
      ? s.teams
          .map(
            (t) =>
              `${t.id}("${t.name}", mode=${t.mode}, lead=${t.leadBotId}, members=[${t.memberIds.join(",")}])`
          )
          .join(", ")
      : "none";
  const providersList = s.providers
    .map((p) => `${p.id}(${p.name}, key=${p.hasKey ? "yes" : "no"}${p.isCustom ? ", custom" : ""})`)
    .join(", ");
  const recentBrain =
    s.brain.recent.length > 0
      ? s.brain.recent.map((e) => `${e.id}:"${e.title}"`).join(", ")
      : "empty";
  const recentKanban =
    s.kanban.recent.length > 0
      ? s.kanban.recent.map((k) => `${k.id}:"${k.title}"[${k.column}]`).join(", ")
      : "empty";

  return [
    "### AGENTFORGE SELF-AWARENESS & LIVE CONTROL",
    "You are running inside AgentForge and can directly inspect and control the app on the user's behalf whenever they ask you to create, edit, configure, launch, or navigate to something.",
    "",
    "Live app snapshot:",
    `- Bots (${s.bots.length}): ${botsList || "none"}`,
    `- Teams (${s.teams.length}): ${teamsList}`,
    `- Delegations run: ${s.delegationsCount}`,
    `- Providers (${s.providers.length}): ${providersList}`,
    `- Brain notes (${s.brain.count}): ${recentBrain}`,
    `- Kanban (${s.kanban.total} total; backlog=${s.kanban.byColumn.backlog || 0}, queued=${s.kanban.byColumn.queued || 0}, running=${s.kanban.byColumn.running || 0}, approval=${s.kanban.byColumn.approval || 0}, done=${s.kanban.byColumn.done || 0}): ${recentKanban}`,
    `- Routines (${s.routines.length}): ${s.routines.map((r) => `${r.id}:"${r.name}"`).join(", ") || "none"}`,
    `- Group chats (${s.groupChats.length}): ${s.groupChats.map((g) => `${g.id}:"${g.title}"`).join(", ") || "none"}`,
    `- Pending approvals: ${s.pendingApprovalsCount} | Office paused: ${s.officePaused ? "yes" : "no"}`,
    `- Custom system prompt overrides: ${s.customSystemPromptsCount}`,
    buildCompactCapabilityCatalogPrompt(),
    "",
    "How to execute actions:",
    "When the user asks you to perform an action in AgentForge (create a bot/team, add/configure an LLM provider, delegate a goal to the Manager bot, add a Brain note, create/move a Kanban task, create a routine, update a model system prompt, navigate to a view, select a model, pause/resume office, sweep residual files, etc.), emit one or more fenced ```app_action JSON blocks in your reply. AgentForge executes them automatically on the server and shows action receipt cards below your message.",
    "When creating bots or teams for a task, ALWAYS pick the best least-privilege tool IDs, matching skill IDs, and a tailored identity (handle, accentColor, tagline, voiceTone, verbosity, outputFormat, principles, boundaries, handoffs). Avoid granting unrelated Unity/GameDev/write/external tools. Any omitted fields are auto-matched by the server, and unknown tool/skill IDs are stripped.",
    "Always briefly confirm in plain prose what you are doing AND include the ```app_action block(s). Never invent API keys — if the user wants to add a provider without giving a key, omit apiKey and tell them they can paste it in LLM Vault (or ask them for it).",
    "",
    "Allowed action schemas (emit JSON object or array inside ```app_action):",
    '- create_bot: {"action":"create_bot","name":"...","emoji":"🤖","role":"...","description":"...","taskContext":"optional task","systemPrompt":"...","model":"gemini-4-hydrogen","isManager":false,"enabledTools":["workspace_read","brain_search"],"enabledSkills":["task-planner"],"identity":{"handle":"slug","accentColor":"#2563eb","tagline":"...","voiceTone":"...","verbosity":"concise|balanced|detailed","outputFormat":"auto|markdown|bullets|json|prose","principles":["..."],"boundaries":["..."],"handoffs":["..."]}}',
    '- update_bot: {"action":"update_bot","botId":"...","name":"...","role":"...","systemPrompt":"...","model":"...","isManager":false,"enabledTools":["..."],"enabledSkills":["..."],"identity":{"tagline":"...","voiceTone":"..."}}',
    '- delete_bot: {"action":"delete_bot","botId":"..."}',
    '- create_team: {"action":"create_team","name":"...","emoji":"🚀","taskFocus":"...","missionPrompt":"...","mode":"sequential"|"roundtable","leadBotId":"...","memberBotIds":["bot1","bot2"],"allowedTools":["workspace_read","brain_search"]}',
    '- update_team: {"action":"update_team","teamId":"...","name":"...","taskFocus":"...","mode":"sequential"|"roundtable","leadBotId":"...","memberBotIds":["..."],"allowedTools":["..."]}',
    '- delete_team: {"action":"delete_team","teamId":"..."}',
    '- run_team_mission: {"action":"run_team_mission","teamId":"...","missionPrompt":"..."}',
    '- delegate_goal: {"action":"delegate_goal","goal":"...","managerBotId":"director","addToKanban":true}',
    '- add_llm_provider: {"action":"add_llm_provider","id":"slug","name":"Provider Name","baseUrl":"https://api.example.com/v1","sampleModels":["model-1"],"apiFormat":"openai"|"anthropic","desc":"...","icon":"🔌","apiKey":"optional"}',
    '- set_provider_key: {"action":"set_provider_key","providerId":"...","apiKey":"..."}',
    '- remove_llm_provider: {"action":"remove_llm_provider","providerId":"..."}',
    '- update_system_prompt: {"action":"update_system_prompt","modelId":"...","prompt":"...","jailbreakEnabled":false}',
    '- create_kanban_task: {"action":"create_kanban_task","title":"...","goal":"...","assignedBotId":"...","column":"queued"|"backlog"}',
    '- move_kanban_task: {"action":"move_kanban_task","taskId":"...","column":"backlog"|"queued"|"running"|"approval"|"done","assignedBotId":"..."}',
    '- dispatch_kanban: {"action":"dispatch_kanban"}',
    '- add_brain_note: {"action":"add_brain_note","title":"...","content":"...","category":"fact"|"decision"|"preference"|"procedure"|"context","tags":["..."],"pinned":false}',
    '- delete_brain_note: {"action":"delete_brain_note","noteId":"..."}',
    '- create_routine: {"action":"create_routine","name":"...","botId":"...","prompt":"...","intervalMinutes":60,"handoffBotId":"..."}',
    '- run_routine: {"action":"run_routine","routineId":"..."}',
    '- create_group_chat: {"action":"create_group_chat","title":"...","botIds":["bot1","bot2"]}',
    '- set_office_paused: {"action":"set_office_paused","paused":true|false}',
    '- sweep_janitor: {"action":"sweep_janitor"}',
    '- adopt_finch_task: {"action":"adopt_finch_task","taskId":"optional","title":"...","description":"optional","delegateToManager":true}',
    '- import_finch_skill: {"action":"import_finch_skill","queryOrSlug":"...","name":"optional","summary":"optional"}',
    '- navigate_view: {"action":"navigate_view","view":"bots"|"chat"|"design"|"research"|"brainstorm"|"crew"|"tasks"|"connectors"|"gateways"|"history"|"settings"|"llm-vault","botsTab":"manager"|"bots"|"teams"|"brain"|"office"|"groups"|"tasks"|"finch"|"setup"}',
    '- select_model: {"action":"select_model","modelId":"..."}',
    "",
    "Only emit ```app_action blocks when the user actually asks you to act on or change AgentForge. For ordinary questions, answer normally without emitting action blocks.",
  ].join("\n");
}

function findBotByIdOrName(bots: BotProfile[], raw: string): BotProfile | undefined {
  const q = clampStr(raw, 80).toLowerCase();
  if (!q) return undefined;
  return (
    bots.find((b) => b.id.toLowerCase() === q) ||
    bots.find((b) => b.name.toLowerCase() === q) ||
    bots.find((b) => b.name.toLowerCase().includes(q))
  );
}

function findTeamByIdOrName(teams: BotTeam[], raw: string): BotTeam | undefined {
  const q = clampStr(raw, 80).toLowerCase();
  if (!q) return undefined;
  return (
    teams.find((t) => t.id.toLowerCase() === q) ||
    teams.find((t) => t.name.toLowerCase() === q) ||
    teams.find((t) => t.name.toLowerCase().includes(q))
  );
}

export async function executeAppAction(rawAction: Record<string, any>): Promise<{
  receipt: AppActionReceipt;
  clientEffects: ChatClientEffect[];
}> {
  const action = clampStr(rawAction?.action, 64).toLowerCase();
  const effects: ChatClientEffect[] = [];

  try {
    switch (action) {
      case "create_bot": {
        const name = clampStr(rawAction.name, 60);
        if (!name) throw new Error("Bot name is required.");
        const role = clampStr(rawAction.role || "Specialist", 60);
        const taskContext = clampStr(rawAction.taskContext || rawAction.task || rawAction.taskFocus || "", 600);
        const model = clampStr(rawAction.model || "gemini-4-hydrogen", 100) || "gemini-4-hydrogen";
        const isManager = Boolean(rawAction.isManager);
        const now = new Date().toISOString();
        let receiptDetails = "";
        const created = mutateBotsStore((s) => {
          const id = sanitizeIdentifier(rawAction.id || name.toLowerCase().replace(/\s+/g, "-"), 40) || makeBotId("bot");
          const uniqueId = s.bots.some((b) => b.id === id) ? makeBotId("bot") : id;
          const provisioned = mergeBotCapabilities({
            name,
            role,
            description: rawAction.description ? clampStr(rawAction.description, 280) : undefined,
            systemPrompt: rawAction.systemPrompt ? clampStr(rawAction.systemPrompt, 4000) : undefined,
            emoji: rawAction.emoji ? clampStr(rawAction.emoji, 8) : undefined,
            isManager,
            taskContext,
            rawEnabledTools: rawAction.enabledTools,
            rawEnabledSkills: rawAction.enabledSkills,
            rawIdentity: rawAction.identity,
            autoAssign: false,
            existingBots: s.bots,
          });
          const bot: BotProfile = {
            id: uniqueId,
            name,
            emoji: provisioned.emoji,
            role,
            description: provisioned.description,
            systemPrompt: provisioned.systemPrompt,
            model,
            temperature: 0.35,
            status: "active",
            identity: provisioned.identity,
            memory: [],
            enabledSkills: provisioned.enabledSkills,
            enabledTools: provisioned.enabledTools,
            platforms: ["web", "mcp", "routines", "group_chat"],
            requireApproval:
              typeof rawAction.requireApproval === "boolean" ? rawAction.requireApproval : true,
            maxTurns: isManager ? 8 : 6,
            maxContextTokens: 128000,
            maxRunsPerHour: 60,
            timeoutSeconds: 45,
            maxOutputChars: 8000,
            evalCases: [],
            recentRuns: [],
            createdAt: now,
            updatedAt: now,
            runCount: 0,
            isManager,
          };
          s.bots.push(bot);
          const toolsLabel = Array.isArray(bot.enabledTools)
            ? `${bot.enabledTools.length} tool(s)`
            : "all tools";
          const skillsLabel =
            bot.enabledSkills.length > 0 ? bot.enabledSkills.join(", ") : "no skills";
          const droppedCount = provisioned.droppedTools.length + provisioned.droppedSkills.length;
          receiptDetails = `@${bot.identity?.handle || bot.id} · ${toolsLabel} · ${skillsLabel}${
            droppedCount > 0 ? ` · stripped ${droppedCount} unknown ID(s)` : ""
          }`;
          return bot;
        });
        syncBotIdentityFiles(created);
        broadcastOfficeRefresh(`Bot created: ${created.name}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Bot Created",
            status: "ok",
            summary: `${created.emoji} ${created.name} (${created.role}) — ${receiptDetails}.`,
            targetView: "bots",
            targetBotsTab: created.isManager ? "manager" : "bots",
          },
          clientEffects: effects,
        };
      }

      case "update_bot": {
        const ref = clampStr(rawAction.botId || rawAction.id || rawAction.name, 80);
        const updated = mutateBotsStore((s) => {
          const bot = findBotByIdOrName(s.bots, ref);
          if (!bot) throw new Error(`Bot "${ref}" not found.`);
          if (rawAction.name) bot.name = clampStr(rawAction.name, 60);
          if (rawAction.emoji) bot.emoji = clampStr(rawAction.emoji, 8);
          if (rawAction.role) bot.role = clampStr(rawAction.role, 60);
          if (rawAction.description) bot.description = clampStr(rawAction.description, 280);
          if (rawAction.systemPrompt) bot.systemPrompt = clampStr(rawAction.systemPrompt, 4000);
          if (rawAction.model) bot.model = clampStr(rawAction.model, 100);
          if (typeof rawAction.isManager === "boolean") bot.isManager = rawAction.isManager;
          if (rawAction.enabledTools === null) {
            bot.enabledTools = undefined;
          } else if (Array.isArray(rawAction.enabledTools)) {
            bot.enabledTools = sanitizeToolIdsWithReport(rawAction.enabledTools).valid;
          }
          if (Array.isArray(rawAction.enabledSkills)) {
            bot.enabledSkills = sanitizeSkillIdList(rawAction.enabledSkills).valid;
          }
          if (rawAction.identity && typeof rawAction.identity === "object") {
            const current = bot.identity || buildDefaultBotIdentity(bot);
            bot.identity = sanitizeBotIdentity(rawAction.identity, current);
          }
          bot.updatedAt = new Date().toISOString();
          return { ...bot };
        });
        syncBotIdentityFiles(updated);
        broadcastOfficeRefresh(`Bot updated: ${updated.name}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Bot Updated",
            status: "ok",
            summary: `Updated ${updated.emoji} ${updated.name} (${updated.role}).`,
            targetView: "bots",
            targetBotsTab: "bots",
          },
          clientEffects: effects,
        };
      }

      case "delete_bot": {
        const ref = clampStr(rawAction.botId || rawAction.id || rawAction.name, 80);
        const removed = mutateBotsStore((s) => {
          const bot = findBotByIdOrName(s.bots, ref);
          if (!bot) throw new Error(`Bot "${ref}" not found.`);
          if (s.bots.length <= 1) throw new Error("Cannot delete the last remaining bot.");
          s.bots = s.bots.filter((b) => b.id !== bot.id);
          s.teams.forEach((t) => {
            t.members = t.members.filter((m) => m.botId !== bot.id);
          });
          return bot;
        });
        broadcastOfficeRefresh(`Bot deleted: ${removed.name}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Bot Removed",
            status: "ok",
            summary: `Removed ${removed.name} from Bots Studio.`,
            targetView: "bots",
            targetBotsTab: "bots",
          },
          clientEffects: effects,
        };
      }

      case "create_team": {
        const name = clampStr(rawAction.name, 64);
        if (!name) throw new Error("Team name is required.");
        const requestedEmoji = clampStr(rawAction.emoji || "", 8);
        const requestedMode: BotTeamMode | undefined =
          rawAction.mode === "roundtable"
            ? "roundtable"
            : rawAction.mode === "sequential"
            ? "sequential"
            : undefined;
        const taskFocus = clampStr(rawAction.taskFocus || "General collaboration", 240);
        const missionPrompt = clampStr(rawAction.missionPrompt || "", 2000);
        const now = new Date().toISOString();
        let droppedToolsCount = 0;

        const created = mutateBotsStore((s) => {
          const rawMembers = Array.isArray(rawAction.memberBotIds)
            ? rawAction.memberBotIds
            : Array.isArray(rawAction.members)
            ? rawAction.members
            : [];
          const resolvedMembers: Array<{ botId: string; role: string }> = [];
          const seen = new Set<string>();
          for (const entry of rawMembers) {
            const ref = typeof entry === "string" ? entry : entry?.botId || entry?.id;
            const customRole =
              typeof entry === "object" && entry?.role ? clampStr(entry.role, 80) : "";
            const bot = findBotByIdOrName(s.bots, String(ref || ""));
            if (bot && !seen.has(bot.id)) {
              seen.add(bot.id);
              resolvedMembers.push({ botId: bot.id, role: customRole || bot.role || "Member" });
            }
          }

          const rec = recommendTeamCapabilities({
            name,
            taskFocus,
            missionPrompt,
            mode: requestedMode,
            memberBotIds: resolvedMembers.map((m) => m.botId),
            existingBots: s.bots,
          });

          if (resolvedMembers.length === 0) {
            for (const botId of rec.recommendedBotIds) {
              const bot = s.bots.find((b) => b.id === botId);
              if (bot && !seen.has(bot.id)) {
                seen.add(bot.id);
                resolvedMembers.push({
                  botId: bot.id,
                  role: rec.memberRoles[bot.id] || bot.role || "Member",
                });
              }
            }
          }
          if (resolvedMembers.length === 0) {
            for (const b of s.bots.slice(0, 2)) {
              resolvedMembers.push({ botId: b.id, role: b.role || "Member" });
            }
          }

          let lead = rawAction.leadBotId
            ? findBotByIdOrName(s.bots, String(rawAction.leadBotId))
            : undefined;
          if (!lead && rec.recommendedLeadBotId) {
            lead = s.bots.find((b) => b.id === rec.recommendedLeadBotId);
          }
          if (!lead) {
            lead = s.bots.find((b) => b.id === resolvedMembers[0]?.botId) || s.bots[0];
          }
          if (lead && !resolvedMembers.some((m) => m.botId === lead!.id)) {
            resolvedMembers.unshift({ botId: lead.id, role: "Lead" });
          }

          let allowedTools: string[] | undefined;
          if (rawAction.allowedTools === null) {
            allowedTools = undefined;
          } else if (Array.isArray(rawAction.allowedTools)) {
            const sanitized = sanitizeToolIdsWithReport(rawAction.allowedTools);
            droppedToolsCount = sanitized.dropped.length;
            allowedTools = sanitized.valid;
          } else {
            allowedTools = rec.allowedTools;
          }

          const team: BotTeam = {
            id: makeBotId("team"),
            name,
            emoji: requestedEmoji && requestedEmoji !== "🚀" ? requestedEmoji : rec.emoji || "🚀",
            taskFocus,
            missionPrompt,
            mode: requestedMode || rec.mode,
            leadBotId: lead?.id || resolvedMembers[0]?.botId || "",
            members: resolvedMembers,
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

        const toolsLabel = Array.isArray(created.allowedTools)
          ? `${created.allowedTools.length} tool(s)`
          : "member tools";
        broadcastOfficeRefresh(`Team created: ${created.name}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Team Created",
            status: "ok",
            summary: `${created.emoji} ${created.name} created with ${created.members.length} bot(s) · ${created.mode} · ${toolsLabel}${
              droppedToolsCount > 0 ? ` · stripped ${droppedToolsCount} unknown tool ID(s)` : ""
            }.`,
            targetView: "bots",
            targetBotsTab: "teams",
          },
          clientEffects: effects,
        };
      }

      case "update_team": {
        const ref = clampStr(rawAction.teamId || rawAction.id || rawAction.name, 80);
        const updated = mutateBotsStore((s) => {
          const team = findTeamByIdOrName(s.teams, ref);
          if (!team) throw new Error(`Team "${ref}" not found.`);
          if (rawAction.name) team.name = clampStr(rawAction.name, 64);
          if (rawAction.emoji) team.emoji = clampStr(rawAction.emoji, 8);
          if (rawAction.taskFocus) team.taskFocus = clampStr(rawAction.taskFocus, 240);
          if (rawAction.missionPrompt !== undefined) {
            team.missionPrompt = clampStr(rawAction.missionPrompt, 2000);
          }
          if (rawAction.mode === "sequential" || rawAction.mode === "roundtable") {
            team.mode = rawAction.mode;
          }
          if (rawAction.leadBotId) {
            const lead = findBotByIdOrName(s.bots, String(rawAction.leadBotId));
            if (lead) team.leadBotId = lead.id;
          }
          if (rawAction.allowedTools === null) {
            team.allowedTools = undefined;
          } else if (Array.isArray(rawAction.allowedTools)) {
            team.allowedTools = sanitizeToolIdsWithReport(rawAction.allowedTools).valid;
          }
          if (Array.isArray(rawAction.memberBotIds)) {
            const nextMembers: Array<{ botId: string; role: string }> = [];
            const seen = new Set<string>();
            for (const mRef of rawAction.memberBotIds) {
              const bot = findBotByIdOrName(s.bots, String(mRef || ""));
              if (bot && !seen.has(bot.id)) {
                seen.add(bot.id);
                nextMembers.push({ botId: bot.id, role: bot.role || "Member" });
              }
            }
            if (nextMembers.length > 0) team.members = nextMembers;
          }
          team.updatedAt = new Date().toISOString();
          return { ...team };
        });
        broadcastOfficeRefresh(`Team updated: ${updated.name}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Team Updated",
            status: "ok",
            summary: `Updated ${updated.emoji} ${updated.name}.`,
            targetView: "bots",
            targetBotsTab: "teams",
          },
          clientEffects: effects,
        };
      }

      case "delete_team": {
        const ref = clampStr(rawAction.teamId || rawAction.id || rawAction.name, 80);
        const removed = mutateBotsStore((s) => {
          const team = findTeamByIdOrName(s.teams, ref);
          if (!team) throw new Error(`Team "${ref}" not found.`);
          s.teams = s.teams.filter((t) => t.id !== team.id);
          return team;
        });
        broadcastOfficeRefresh(`Team deleted: ${removed.name}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Team Removed",
            status: "ok",
            summary: `Removed team "${removed.name}".`,
            targetView: "bots",
            targetBotsTab: "teams",
          },
          clientEffects: effects,
        };
      }

      case "run_team_mission": {
        const ref = clampStr(rawAction.teamId || rawAction.id || rawAction.teamName, 80);
        const store = loadBotsStore();
        const team = findTeamByIdOrName(store.teams, ref);
        if (!team) throw new Error(`Team "${ref}" not found.`);
        const prompt = clampStr(rawAction.missionPrompt || rawAction.prompt || team.missionPrompt, 2000);
        if (!prompt) throw new Error("Mission prompt is required.");
        void runBotTeamMission(team.id, prompt)
          .then(() => broadcastOfficeRefresh(`Team mission finished: ${team.name}`))
          .catch((err) => {
            emitOfficeEvent({
              kind: "error",
              summary: `Team mission "${team.name}" failed: ${err?.message || "Unknown error"}`,
            });
          });
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Team Mission Started",
            status: "ok",
            summary: `Launched mission for ${team.emoji} ${team.name}. Open Teams tab to watch live progress.`,
            targetView: "bots",
            targetBotsTab: "teams",
          },
          clientEffects: effects,
        };
      }

      case "delegate_goal": {
        const goal = clampStr(rawAction.goal || rawAction.prompt, 2000);
        if (!goal) throw new Error("Delegation goal is required.");
        const managerBotId = rawAction.managerBotId ? clampStr(rawAction.managerBotId, 60) : undefined;
        const addToKanban = rawAction.addToKanban !== false;
        void runManagerDelegation({
          goal,
          managerBotId,
          addToKanban,
        })
          .then(() => broadcastOfficeRefresh("Manager delegation updated"))
          .catch((err) => {
            emitOfficeEvent({
              kind: "error",
              summary: `Manager delegation failed: ${err?.message || "Unknown error"}`,
            });
          });
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Goal Delegated to Manager",
            status: "ok",
            summary: `Manager bot is planning and delegating: "${goal.slice(0, 90)}${goal.length > 90 ? "…" : ""}".`,
            targetView: "bots",
            targetBotsTab: "manager",
          },
          clientEffects: effects,
        };
      }

      case "add_llm_provider": {
        const name = clampStr(rawAction.name, 64);
        const baseUrl = clampStr(rawAction.baseUrl || rawAction.customBaseUrl, 300);
        if (!name || !baseUrl) throw new Error("Provider name and baseUrl are required.");
        const sampleModels = Array.isArray(rawAction.sampleModels)
          ? rawAction.sampleModels.map((m: unknown) => clampStr(m, 100)).filter(Boolean)
          : typeof rawAction.sampleModels === "string"
          ? rawAction.sampleModels
              .split(",")
              .map((m: string) => m.trim())
              .filter(Boolean)
          : [];
        const hasProvidedKey = Boolean(rawAction.apiKey && String(rawAction.apiKey).trim());
        const provider = addOrUpdateCustomProvider(
          {
            id: clampStr(rawAction.id || name, 40),
            name,
            icon: clampStr(rawAction.icon || "🔌", 4) || "🔌",
            desc: clampStr(rawAction.desc || `Custom provider (${name})`, 200),
            baseUrl,
            docsUrl: rawAction.docsUrl ? clampStr(rawAction.docsUrl, 300) : undefined,
            sampleModels,
            apiFormat: rawAction.apiFormat === "anthropic" ? "anthropic" : "openai",
          },
          hasProvidedKey ? String(rawAction.apiKey).trim() : undefined
        );
        effects.push({ type: "refresh_providers", providerId: provider.id });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "LLM Provider Added",
            status: "ok",
            summary: `Configured ${provider.name} (${provider.sampleModels.length} model(s))${
              hasProvidedKey ? " with runtime API key stored in memory." : " — add its API key in LLM Vault."
            }`,
            targetView: "llm-vault",
          },
          clientEffects: effects,
        };
      }

      case "set_provider_key": {
        const providerId = clampStr(rawAction.providerId || rawAction.id, 40).toLowerCase();
        const apiKey = String(rawAction.apiKey || "").trim();
        if (!providerId || !LLM_PROVIDERS_CONFIG[providerId]) {
          throw new Error(`Unknown provider "${providerId}".`);
        }
        if (!apiKey) throw new Error("API key is required.");
        setRuntimeProviderKey(providerId, apiKey);
        if (providerId === "manus") {
          const entries = parseBulkManusKeyEntries(apiKey, "Manus Account");
          if (entries.length > 0) {
            await addManusAccounts(entries, { verify: false });
          }
          effects.push({ type: "refresh_providers", providerId });
          return {
            receipt: {
              id: receiptId(),
              action,
              label: "Manus Pool Updated",
              status: "ok",
              summary: `Added ${entries.length} Manus API key(s) into the multi-account Manus pool.`,
              targetView: "llm-vault",
            },
            clientEffects: effects,
          };
        }
        effects.push({ type: "refresh_providers", providerId });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Provider Key Saved",
            status: "ok",
            summary: `Stored API key for ${LLM_PROVIDERS_CONFIG[providerId].name} securely in server memory.`,
            targetView: "llm-vault",
          },
          clientEffects: effects,
        };
      }

      case "remove_llm_provider": {
        const providerId = clampStr(rawAction.providerId || rawAction.id, 40).toLowerCase();
        const ok = removeCustomProvider(providerId);
        if (!ok) throw new Error(`Custom provider "${providerId}" not found or is built-in.`);
        effects.push({ type: "refresh_providers" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Provider Removed",
            status: "ok",
            summary: `Removed custom provider "${providerId}".`,
            targetView: "llm-vault",
          },
          clientEffects: effects,
        };
      }

      case "update_system_prompt": {
        const modelId = clampStr(rawAction.modelId, 120);
        const prompt = clampStr(rawAction.prompt, 8000);
        if (!modelId || !prompt) throw new Error("modelId and prompt are required.");
        upsertModelSystemPrompt({
          modelId,
          systemPrompt: prompt,
          jailbreakEnabled: Boolean(rawAction.jailbreakEnabled),
        });
        effects.push({ type: "refresh_prompts" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "System Prompt Updated",
            status: "ok",
            summary: `Updated custom system prompt for ${modelId}.`,
            targetView: "settings",
          },
          clientEffects: effects,
        };
      }

      case "create_kanban_task": {
        const title = clampStr(rawAction.title, 120);
        const goal = clampStr(rawAction.goal || title, 1500);
        if (!title) throw new Error("Task title is required.");
        const col: KanbanColumn = VALID_KANBAN_COLS.has(rawAction.column)
          ? rawAction.column
          : "queued";
        const store = loadBotsStore();
        const assignedBot = rawAction.assignedBotId
          ? findBotByIdOrName(store.bots, String(rawAction.assignedBotId))
          : undefined;
        const created = carnivalTasks.create({
          title,
          goal,
          status: mapKanbanToTaskStatus(col),
        });
        mutateBotsStore((s) => {
          s.kanbanMeta[created.id] = {
            column: col,
            assignedBotId: assignedBot?.id || "atlas",
            updatedAt: new Date().toISOString(),
          };
        });
        broadcastOfficeRefresh(`Kanban task created: ${title}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Kanban Task Created",
            status: "ok",
            summary: `Added "${title}" to ${col}${assignedBot ? ` (assigned to ${assignedBot.name})` : ""}.`,
            targetView: "bots",
            targetBotsTab: "tasks",
          },
          clientEffects: effects,
        };
      }

      case "move_kanban_task": {
        const taskId = clampStr(rawAction.taskId || rawAction.id, 80);
        const col: KanbanColumn = VALID_KANBAN_COLS.has(rawAction.column)
          ? rawAction.column
          : "queued";
        const existing = carnivalTasks.get(taskId);
        if (!existing) throw new Error(`Kanban task "${taskId}" not found.`);
        carnivalTasks.update(taskId, {
          status: mapKanbanToTaskStatus(col),
        });
        mutateBotsStore((s) => {
          const prev = s.kanbanMeta[taskId] || { column: col, updatedAt: new Date().toISOString() };
          if (rawAction.assignedBotId) {
            const bot = findBotByIdOrName(s.bots, String(rawAction.assignedBotId));
            if (bot) prev.assignedBotId = bot.id;
          }
          prev.column = col;
          prev.updatedAt = new Date().toISOString();
          s.kanbanMeta[taskId] = prev;
        });
        broadcastOfficeRefresh(`Task moved to ${col}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Task Moved",
            status: "ok",
            summary: `Moved "${existing.title}" to ${col}.`,
            targetView: "bots",
            targetBotsTab: "tasks",
          },
          clientEffects: effects,
        };
      }

      case "dispatch_kanban": {
        void dispatchNextQueuedKanbanTask()
          .then(() => broadcastOfficeRefresh("Dispatched next queued task"))
          .catch(() => {});
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Kanban Dispatched",
            status: "ok",
            summary: "Triggered dispatch of the next queued Kanban task.",
            targetView: "bots",
            targetBotsTab: "tasks",
          },
          clientEffects: effects,
        };
      }

      case "add_brain_note": {
        const title = clampStr(rawAction.title, 120);
        const content = clampStr(rawAction.content, 2000);
        const category: BrainEntryCategory = VALID_BRAIN_CATEGORIES.has(rawAction.category)
          ? rawAction.category
          : "fact";
        const entry = addBrainEntry({
          title,
          content,
          category,
          tags: Array.isArray(rawAction.tags) ? rawAction.tags : [],
          authorId: "agentforge",
          authorName: "AgentForge",
          pinned: Boolean(rawAction.pinned),
        });
        broadcastOfficeRefresh(`Brain note added: ${entry.title}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Brain Note Saved",
            status: "ok",
            summary: `Saved "${entry.title}" (${entry.category}) to Universal Brain.`,
            targetView: "bots",
            targetBotsTab: "brain",
          },
          clientEffects: effects,
        };
      }

      case "delete_brain_note": {
        const noteId = clampStr(rawAction.noteId || rawAction.id, 80);
        const ok = deleteBrainEntry(noteId);
        if (!ok) throw new Error(`Brain note "${noteId}" not found.`);
        broadcastOfficeRefresh("Brain note removed");
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Brain Note Removed",
            status: "ok",
            summary: `Deleted Brain note "${noteId}".`,
            targetView: "bots",
            targetBotsTab: "brain",
          },
          clientEffects: effects,
        };
      }

      case "create_routine": {
        const name = clampStr(rawAction.name, 80);
        const prompt = clampStr(rawAction.prompt, 1500);
        if (!name || !prompt) throw new Error("Routine name and prompt are required.");
        const intervalMinutes = Math.max(1, Math.min(10080, Number(rawAction.intervalMinutes) || 60));
        const created = mutateBotsStore((s) => {
          const bot = findBotByIdOrName(s.bots, String(rawAction.botId || "")) || s.bots[0];
          const handoff = rawAction.handoffBotId
            ? findBotByIdOrName(s.bots, String(rawAction.handoffBotId))
            : undefined;
          const now = new Date();
          const routine = {
            id: makeBotId("routine"),
            name,
            botId: bot.id,
            prompt,
            intervalMinutes,
            enabled: true,
            handoffBotId: handoff?.id,
            accumulateMemory: true,
            nextRunAt: new Date(now.getTime() + intervalMinutes * 60_000).toISOString(),
            runCount: 0,
            createdAt: now.toISOString(),
          };
          s.routines.push(routine);
          return routine;
        });
        broadcastOfficeRefresh(`Routine created: ${created.name}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Routine Created",
            status: "ok",
            summary: `Scheduled "${created.name}" every ${created.intervalMinutes} min.`,
            targetView: "bots",
            targetBotsTab: "tasks",
          },
          clientEffects: effects,
        };
      }

      case "run_routine": {
        const routineId = clampStr(rawAction.routineId || rawAction.id, 80);
        const store = loadBotsStore();
        const routine = store.routines.find(
          (r) => r.id === routineId || r.name.toLowerCase() === routineId.toLowerCase()
        );
        if (!routine) throw new Error(`Routine "${routineId}" not found.`);
        void runBotRoutineNow(routine.id)
          .then(() => broadcastOfficeRefresh(`Routine ran: ${routine.name}`))
          .catch(() => {});
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Routine Triggered",
            status: "ok",
            summary: `Started "${routine.name}" in the background.`,
            targetView: "bots",
            targetBotsTab: "tasks",
          },
          clientEffects: effects,
        };
      }

      case "create_group_chat": {
        const title = clampStr(rawAction.title, 80);
        if (!title) throw new Error("Group chat title is required.");
        const created = mutateBotsStore((s) => {
          const rawIds = Array.isArray(rawAction.botIds) ? rawAction.botIds : [];
          const resolved: string[] = [];
          for (const ref of rawIds) {
            const b = findBotByIdOrName(s.bots, String(ref || ""));
            if (b && !resolved.includes(b.id)) resolved.push(b.id);
          }
          if (resolved.length === 0) {
            resolved.push(...s.bots.slice(0, 2).map((b) => b.id));
          }
          const now = new Date().toISOString();
          const room = {
            id: makeBotId("room"),
            title,
            botIds: resolved,
            messages: [],
            status: "idle" as const,
            createdAt: now,
            updatedAt: now,
          };
          s.groupChats.unshift(room);
          return room;
        });
        broadcastOfficeRefresh(`Group chat created: ${created.title}`);
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Group Chat Created",
            status: "ok",
            summary: `Created room "${created.title}" with ${created.botIds.length} bot(s).`,
            targetView: "bots",
            targetBotsTab: "groups",
          },
          clientEffects: effects,
        };
      }

      case "set_office_paused": {
        const paused = Boolean(rawAction.paused);
        setOfficePaused(paused);
        emitOfficeEvent({
          kind: "office_paused",
          summary: paused ? "Office paused via chat control." : "Office resumed via chat control.",
        });
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: paused ? "Office Paused" : "Office Resumed",
            status: "ok",
            summary: paused ? "Paused live 3D Agent Office activity." : "Resumed live 3D Agent Office activity.",
            targetView: "bots",
            targetBotsTab: "office",
          },
          clientEffects: effects,
        };
      }

      case "sweep_janitor": {
        const results = cleanupAllResidualFiles();
        const removedCount = results.reduce((sum, r) => sum + r.removed.length, 0);
        emitOfficeEvent({
          kind: "cleanup_completed",
          summary: `Janitor swept ${removedCount} residual file(s) across ${results.length} bot workspace(s).`,
        });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Workspace Sweep Done",
            status: "ok",
            summary: `Cleaned ${removedCount} residual file(s) across ${results.length} bot workspace(s).`,
            targetView: "bots",
            targetBotsTab: "office",
          },
          clientEffects: effects,
        };
      }

      case "navigate_view": {
        const view = clampStr(rawAction.view, 40).toLowerCase();
        if (!VALID_VIEWS.has(view)) {
          throw new Error(`Unknown view "${view}".`);
        }
        const botsTab = rawAction.botsTab ? clampStr(rawAction.botsTab, 32).toLowerCase() : undefined;
        const safeTab = botsTab && VALID_BOTS_TABS.has(botsTab) ? botsTab : undefined;
        effects.push({ type: "navigate", view, botsTab: safeTab });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Opened View",
            status: "ok",
            summary: `Navigated to ${view}${safeTab ? ` → ${safeTab}` : ""}.`,
            targetView: view,
            targetBotsTab: safeTab,
          },
          clientEffects: effects,
        };
      }

      case "select_model": {
        const modelId = clampStr(rawAction.modelId, 160);
        if (!modelId) throw new Error("modelId is required.");
        effects.push({ type: "select_model", modelId });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Model Selected",
            status: "ok",
            summary: `Switched active chat model to ${modelId}.`,
          },
          clientEffects: effects,
        };
      }

      case "adopt_finch_task": {
        const taskId = rawAction.taskId ? clampStr(rawAction.taskId, 80) : undefined;
        let title = clampStr(rawAction.title || rawAction.query || "", 120);
        let description = clampStr(rawAction.description || "", 1200);
        let rewardAmount = rawAction.rewardAmount ? clampStr(rawAction.rewardAmount, 32) : undefined;
        let rewardCurrency = rawAction.rewardCurrency ? clampStr(rawAction.rewardCurrency, 16) : undefined;
        let url = rawAction.url ? clampStr(rawAction.url, 300) : undefined;

        if (taskId || !description) {
          const liveTasks = await listFinchMarketTasks(taskId ? undefined : title || undefined);
          const matched = taskId
            ? liveTasks.find((t) => t.id === taskId)
            : liveTasks.find((t) => !title || t.title.toLowerCase().includes(title.toLowerCase())) ||
              liveTasks[0];
          if (matched) {
            title = matched.title;
            description = matched.description || matched.goal || matched.title;
            rewardAmount = matched.rewardAmount;
            rewardCurrency = matched.rewardCurrency;
            url = matched.url;
          }
        }
        if (!title) throw new Error("Finch task title or matching query is required.");
        const out = await adoptFinchTaskToAgentForge({
          taskId,
          title,
          description: description || title,
          rewardAmount,
          rewardCurrency,
          url,
          delegateToManager: rawAction.delegateToManager !== false,
        });
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Finch Task Adopted",
            status: "ok",
            summary: `Queued "${out.title}" from Finch Market${
              out.delegationStarted ? " and delegated to Manager bot." : "."
            }`,
            targetView: "bots",
            targetBotsTab: out.delegationStarted ? "manager" : "tasks",
          },
          clientEffects: effects,
        };
      }

      case "import_finch_skill": {
        const ref = clampStr(rawAction.queryOrSlug || rawAction.slug || rawAction.name || "", 120);
        let name = clampStr(rawAction.name || "", 80);
        let summary = clampStr(rawAction.summary || "", 400);
        let slug = rawAction.slug ? clampStr(rawAction.slug, 80) : undefined;
        let category = rawAction.category ? clampStr(rawAction.category, 80) : undefined;
        let priceDisplay = rawAction.priceDisplay ? clampStr(rawAction.priceDisplay, 40) : undefined;
        let url = rawAction.url ? clampStr(rawAction.url, 300) : undefined;

        if (!summary || !name) {
          const searchRes = await searchFinchMarket({ kind: "skill", q: ref || name || undefined });
          const match = searchRes.items[0];
          if (match) {
            slug = match.slug || match.id;
            name = name || match.name;
            summary = summary || match.summary || match.name;
            category = category || match.category;
            priceDisplay = priceDisplay || match.priceDisplay;
            url = url || match.url;
          }
        }
        if (!name) throw new Error("Finch skill name or search query is required.");
        const saved = importFinchSkillToBotsStudio({
          id: slug || name,
          slug,
          name,
          summary: summary || `Imported Finch Market skill: ${name}`,
          category,
          priceDisplay,
          url,
        });
        effects.push({ type: "refresh_bots" });
        return {
          receipt: {
            id: receiptId(),
            action,
            label: "Finch Skill Imported",
            status: "ok",
            summary: `Imported Finch Market skill "${saved.name}" into Bots Studio.`,
            targetView: "bots",
            targetBotsTab: "setup",
          },
          clientEffects: effects,
        };
      }

      default:
        throw new Error(`Unsupported action "${action}".`);
    }
  } catch (err: any) {
    return {
      receipt: {
        id: receiptId(),
        action: action || "unknown",
        label: "Action Failed",
        status: "error",
        summary: maskPossibleSecrets(err?.message || "Failed to execute app action."),
      },
      clientEffects: [],
    };
  }
}

export async function parseAndExecuteSelfControl(rawReply: string): Promise<{
  cleanReply: string;
  receipts: AppActionReceipt[];
  clientEffects: ChatClientEffect[];
}> {
  const source = String(rawReply || "");
  const actionsToRun: Array<Record<string, any>> = [];
  const receipts: AppActionReceipt[] = [];
  const clientEffects: ChatClientEffect[] = [];

  const cleanReplyRaw = source.replace(ACTION_BLOCK_REGEX, (_match, inner: string) => {
    try {
      const parsed = JSON.parse(String(inner || "").trim());
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === "object") actionsToRun.push(item);
        }
      } else if (parsed && typeof parsed === "object") {
        actionsToRun.push(parsed);
      }
    } catch {
      receipts.push({
        id: receiptId(),
        action: "parse_error",
        label: "Invalid Action Block",
        status: "error",
        summary: "Could not parse an app action block returned by the model.",
      });
    }
    return "";
  });

  const capped = actionsToRun.slice(0, MAX_ACTIONS_PER_TURN);
  for (const act of capped) {
    const { receipt, clientEffects: fx } = await executeAppAction(act);
    receipts.push(receipt);
    clientEffects.push(...fx);
  }
  if (actionsToRun.length > MAX_ACTIONS_PER_TURN) {
    receipts.push({
      id: receiptId(),
      action: "rate_limited",
      label: "Action Limit",
      status: "error",
      summary: `Executed the first ${MAX_ACTIONS_PER_TURN} actions; skipped ${actionsToRun.length - MAX_ACTIONS_PER_TURN} extra action(s).`,
    });
  }

  let cleanReply = maskPossibleSecrets(cleanReplyRaw.replace(/\n{3,}/g, "\n\n").trim());
  if (!cleanReply && receipts.length > 0) {
    cleanReply = receipts.map((r) => (r.status === "ok" ? `✓ ${r.summary}` : `⚠ ${r.summary}`)).join("\n");
  }

  return {
    cleanReply,
    receipts,
    clientEffects,
  };
}
