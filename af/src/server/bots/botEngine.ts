import { carnivalTasks } from "../carnivalTasks";
import {
  executeUniversalModelCompletion,
  fetchWithTimeout,
  isAgentRouterModel,
  LLM_PROVIDERS_CONFIG,
} from "../llmService";
import {
  listBotWorkspaceFiles,
  listKanbanItems,
  loadBotsStore,
  makeBotId,
  mutateBotsStore,
  selectRelevantBrainEntries,
} from "./botStore";
import { getSkillById, loadSkillsList } from "./skillLoader";
import {
  boundOutput,
  buildToolPromptSchema,
  computeEffectiveToolIds,
  getRegisteredTool,
} from "./toolRegistry";
import { emitOfficeEvent } from "./officeEvents";
import {
  emitTaskEvent,
  getTurnLiveEvents,
  startTaskTurn,
  updateTaskEvent,
} from "./taskLiveStream";
import type {
  ApprovalRequest,
  BotEvalCase,
  BotGroupChat,
  BotPlatform,
  BotProfile,
  BotRoutine,
  BotRunResult,
  BotRunTrace,
  BotTeam,
  BotTeamRunRecord,
  BotTeamRunStep,
  DelegatedSubtask,
  ManagerDelegationRun,
} from "../../shared/botTypes";

const MAX_PROMPT_CHARS = 12_000;
const MAX_OUTPUT_CHARS = 8_000;
const DEFAULT_TIMEOUT_MS = 45_000;

let routineTimer: ReturnType<typeof setInterval> | null = null;
const runningRoutineIds = new Set<string>();
const runningGroupIds = new Set<string>();
const runningTeamIds = new Set<string>();
const botRunTimestamps = new Map<string, number[]>();

function checkAndRecordBotRateLimit(bot: BotProfile): void {
  const cap = typeof bot.maxRunsPerHour === "number" ? bot.maxRunsPerHour : 60;
  if (cap <= 0) return;
  const now = Date.now();
  const cutoff = now - 60 * 60 * 1000;
  const recent = (botRunTimestamps.get(bot.id) || []).filter((ts) => ts > cutoff);
  if (recent.length >= cap) {
    throw new Error(
      `Rate limit reached for ${bot.name} (${cap} runs/hour). Raise the budget in Runtime settings or wait before retrying.`
    );
  }
  recent.push(now);
  botRunTimestamps.set(bot.id, recent);
}

function recordBotRunTrace(botId: string, trace: BotRunTrace, bumpCount = true): void {
  mutateBotsStore((s) => {
    const b = s.bots.find((x) => x.id === botId);
    if (!b) return;
    b.lastActiveAt = trace.timestamp;
    if (bumpCount) b.runCount = (b.runCount || 0) + 1;
    const prev = Array.isArray(b.recentRuns) ? b.recentRuns : [];
    b.recentRuns = [trace, ...prev].slice(0, 20);
  });
}

export interface ResolvedRuntime {
  provider: string;
  model: string;
  apiMode: string;
  availableProviderCount: number;
}

/**
 * Shared Hermes-style runtime resolver mapping (model) -> (provider, api_mode).
 * Delegates actual credential handling & HTTP transport to llmService.ts so
 * secrets never leave the server.
 */
export function resolveBotRuntime(model?: string): ResolvedRuntime {
  const m = String(model || "gemini-4-hydrogen").trim();
  const providerCount = Object.keys(LLM_PROVIDERS_CONFIG).length + 3; // +gemini, venice, abliteration
  if (isAgentRouterModel(m)) {
    const isAnthropic = /claude/i.test(m);
    return {
      provider: "agentrouter",
      model: m,
      apiMode: isAnthropic ? "anthropic-messages" : "openai-chat",
      availableProviderCount: providerCount,
    };
  }
  if (m === "manus" || m.startsWith("manus-") || m.startsWith("manus:")) {
    return {
      provider: "manus",
      model: m,
      apiMode: "manus-multi-account-pool",
      availableProviderCount: providerCount,
    };
  }
  if (m.startsWith("venice-")) {
    return {
      provider: "venice",
      model: m,
      apiMode: "venice-pool-openai",
      availableProviderCount: providerCount,
    };
  }
  if (m.startsWith("abliteration-")) {
    return {
      provider: "abliteration",
      model: m,
      apiMode: "abliteration-pool-openai",
      availableProviderCount: providerCount,
    };
  }
  if (m.startsWith("copilot-")) {
    return {
      provider: "copilot",
      model: m,
      apiMode: "copilot-oauth-chat",
      availableProviderCount: providerCount,
    };
  }
  if (m.includes("gemini")) {
    return {
      provider: "google-gemini",
      model: m,
      apiMode: "genai-native",
      availableProviderCount: providerCount,
    };
  }
  return {
    provider: "universal-fallback",
    model: m,
    apiMode: "openai-compatible",
    availableProviderCount: providerCount,
  };
}

function buildSystemContext(
  bot: BotProfile,
  platform: BotPlatform,
  turnOrigin: string,
  queryText: string,
  allowedToolsOverride?: string[]
): string {
  const store = loadBotsStore();
  const skills = loadSkillsList(platform).filter((s) => bot.enabledSkills.includes(s.id));
  const wsFiles = listBotWorkspaceFiles(bot.id);
  const effectiveTools = computeEffectiveToolIds(bot.enabledTools, allowedToolsOverride);
  const toolBlock = buildToolPromptSchema(platform, effectiveTools);

  const skillText =
    skills.length > 0
      ? skills
          .map((s) => `### Skill: ${s.name} (v${s.version})\n${s.body}`)
          .join("\n\n")
      : "None attached.";

  const brainEntries = store.brainSettings.enabled
    ? selectRelevantBrainEntries(queryText, store.brainSettings.maxInjectedEntries)
    : [];
  if (brainEntries.length > 0) {
    emitOfficeEvent({
      kind: "brain_read",
      botId: bot.id,
      zone: "brain",
      summary: `${bot.name} read ${brainEntries.length} shared note${brainEntries.length === 1 ? "" : "s"} from Brain`,
    });
  }
  const brainText =
    brainEntries.length > 0
      ? boundOutput(
          brainEntries
            .map(
              (e) =>
                `- [${e.category}${e.pinned ? " · pinned" : ""}] ${e.title}: ${e.content}`
            )
            .join("\n"),
          3500
        )
      : store.brainSettings.enabled
        ? "No shared notes yet."
        : "Disabled.";

  const memoryText =
    bot.memory.length > 0
      ? bot.memory.slice(-20).map((m, i) => `${i + 1}. ${m}`).join("\n")
      : "No saved memory notes yet.";

  const wsText =
    wsFiles.length > 0
      ? wsFiles.slice(0, 20).map((f) => `- ${f.path} (${f.size}B)`).join("\n")
      : "(empty workspace)";

  const identity = bot.identity;
  const identityLines: string[] = [];
  if (identity) {
    identityLines.push(`Handle: @${identity.handle} | Version: ${identity.version} | Owner: ${identity.owner}`);
    if (identity.tagline) identityLines.push(`Tagline: ${identity.tagline}`);
    if (identity.voiceTone) identityLines.push(`Voice & Tone: ${identity.voiceTone}`);
    identityLines.push(
      `Verbosity: ${identity.verbosity} | Preferred Output Format: ${identity.outputFormat}`
    );
    if (identity.principles.length > 0) {
      identityLines.push(
        `Core Principles:\n${identity.principles.map((p) => `- ${p}`).join("\n")}`
      );
    }
    if (identity.boundaries.length > 0) {
      identityLines.push(
        `HARD BOUNDARIES (never violate):\n${identity.boundaries.map((b) => `- ${b}`).join("\n")}`
      );
    }
    if (identity.handoffs.length > 0) {
      identityLines.push(
        `Handoffs / Escalation:\n${identity.handoffs.map((h) => `- ${h}`).join("\n")}`
      );
    }
  }

  return [
    `You are ${bot.name}${identity ? ` (@${identity.handle})` : ""} (${bot.role}), an AgentForge Bot.`,
    bot.systemPrompt,
    identityLines.length > 0 ? `\n## Identity & Soul\n${identityLines.join("\n")}` : "",
    `Turn Origin: ${turnOrigin} | Platform: ${platform} | Require Approval Policy: ${bot.requireApproval ? "ENABLED (fail-closed)" : "CUSTOM"}`,
    `\n## Shared Universal Brain\n${brainText}`,
    `\n## Personal Bot Memory\n${memoryText}`,
    `\n## Isolated Workspace Files\n${wsText}`,
    `\n## Enabled Skills\n${skillText}`,
    `\n## Available Tools (${platform})\n${toolBlock}`,
    `\nIf you need to think through multi-step decisions briefly, you may place concise reasoning inside <thinking>...</thinking> tags before your final reply (this will be shown in the collapsible thinking panel and stripped from your answer).`,
    `\nIf you need to invoke a tool, emit ONE fenced block exactly like:\n\`\`\`tool\n{"tool": "tool_id", "args": {...}, "summary": "Short reason"}\n\`\`\`\nOtherwise answer directly in clear, concise prose. Never fabricate tool results or credentials.`,
  ]
    .filter(Boolean)
    .join("\n");
}

function extractThinkingBlock(raw: string): { thinking?: string; cleaned: string } {
  const match = raw.match(/<thinking>([\s\S]*?)<\/thinking>/i);
  if (!match) return { cleaned: raw };
  const thinking = match[1].trim().slice(0, 1200) || undefined;
  const cleaned = raw.replace(match[0], "").trim();
  return { thinking, cleaned: cleaned || raw };
}

function parseToolCall(reply: string): {
  toolId: string;
  args: Record<string, unknown>;
  summary: string;
  cleanedReply: string;
} | null {
  const match = reply.match(/```tool\s*([\s\S]*?)```/i);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1].trim());
    const toolId = String(parsed?.tool || parsed?.name || "").trim();
    if (!toolId) return null;
    const args = parsed?.args && typeof parsed.args === "object" ? parsed.args : {};
    const summary = String(parsed?.summary || `Invoke ${toolId}`).trim().slice(0, 240);
    const cleanedReply = reply.replace(match[0], "").trim();
    return { toolId, args, summary, cleanedReply };
  } catch {
    return null;
  }
}

function shouldRequireApproval(bot: BotProfile, toolId: string, toolDefault: boolean): "approve" | "auto" | "deny" {
  const store = loadBotsStore();
  if (store.approvalPolicy.alwaysDenyTools.includes(toolId)) return "deny";
  if (toolId === "brain_save" && store.brainSettings.requireApprovalForBotWrites) {
    return "approve";
  }
  if (toolId === "brain_search" && store.brainSettings.enabled) {
    return "auto";
  }
  if (store.approvalPolicy.alwaysApproveTools.includes(toolId)) return "auto";
  if (toolDefault || bot.requireApproval || store.approvalPolicy.requireApprovalDefault) {
    return "approve";
  }
  return "auto";
}

export async function runBotTurn(params: {
  botId: string;
  prompt: string;
  platform?: BotPlatform;
  turnOrigin?: string;
  historyContext?: string;
  timeoutMs?: number;
  forceSkillId?: string;
  allowedToolsOverride?: string[];
}): Promise<BotRunResult> {
  const start = Date.now();
  const store = loadBotsStore();
  const bot = store.bots.find((b) => b.id === params.botId);
  if (!bot) throw new Error(`Bot not found: ${params.botId}`);

  if (bot.status === "paused") {
    throw new Error(`Bot "${bot.name}" is currently paused. Resume it in its header to run tasks.`);
  }

  const platform: BotPlatform = params.platform || "web";
  if (!bot.platforms.includes(platform)) {
    throw new Error(`Bot "${bot.name}" is not enabled on platform "${platform}".`);
  }

  const turnOrigin = params.turnOrigin || platform;
  const boundedPrompt = String(params.prompt || "").trim().slice(0, MAX_PROMPT_CHARS);
  if (!boundedPrompt) throw new Error("Prompt cannot be empty.");

  checkAndRecordBotRateLimit(bot);

  const effectiveTools = computeEffectiveToolIds(
    bot.enabledTools,
    params.allowedToolsOverride
  );
  const effectiveTemp =
    typeof bot.temperature === "number" && Number.isFinite(bot.temperature)
      ? Math.min(1, Math.max(0, bot.temperature))
      : 0.35;
  const effectiveTimeoutMs =
    params.timeoutMs ||
    (typeof bot.timeoutSeconds === "number" && bot.timeoutSeconds >= 5
      ? bot.timeoutSeconds * 1000
      : DEFAULT_TIMEOUT_MS);
  const effectiveMaxOutput =
    typeof bot.maxOutputChars === "number" && bot.maxOutputChars >= 500
      ? Math.min(16_000, bot.maxOutputChars)
      : MAX_OUTPUT_CHARS;
  let activeModel = bot.model;
  let usedFallback = false;
  let runtime = resolveBotRuntime(activeModel);
  const liveTaskKey = turnOrigin.startsWith("kanban_dispatch:")
    ? `kanban:${turnOrigin.slice("kanban_dispatch:".length)}`
    : `bot:${bot.id}`;
  const turnIndex = startTaskTurn(liveTaskKey, `${bot.name} starting turn...`);

  const brainLoadedCount = store.brainSettings.enabled
    ? selectRelevantBrainEntries(
        `${boundedPrompt} ${params.historyContext || ""}`,
        store.brainSettings.maxInjectedEntries
      ).length
    : 0;
  emitTaskEvent(liveTaskKey, {
    turnIndex,
    kind: "memory",
    title: "Loaded memory & workspace context",
    detail: `${bot.memory.length} personal notes · ${brainLoadedCount} shared Brain notes · ${listBotWorkspaceFiles(bot.id).length} workspace files`,
    status: "done",
  });

  emitOfficeEvent({
    kind: "run_start",
    botId: bot.id,
    zone: params.forceSkillId
      ? "gym"
      : platform === "group_chat"
      ? "standup"
      : platform === "mcp"
      ? "mcp"
      : "desks",
    summary: params.forceSkillId
      ? `${bot.name} started skill training (${params.forceSkillId})`
      : `${bot.name} started: ${boundedPrompt.slice(0, 72)}`,
  });

  let systemPrompt = buildSystemContext(
    bot,
    platform,
    turnOrigin,
    `${boundedPrompt} ${params.historyContext || ""}`,
    params.allowedToolsOverride
  );

  if (params.forceSkillId) {
    const skill = getSkillById(params.forceSkillId);
    if (skill) {
      systemPrompt += `\n\n## Active Plugin Fork Skill: ${skill.name}\n${skill.body}`;
    }
  }

  const fullPrompt = [
    systemPrompt,
    params.historyContext ? `\n## Shared Context\n${params.historyContext.slice(-6000)}` : "",
    `\n## User / Task Input\n${boundedPrompt}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const thinkingStart = Date.now();
  const thinkingEvent = emitTaskEvent(liveTaskKey, {
    turnIndex,
    kind: "thinking",
    title: `Thinking with ${runtime.model}...`,
    status: "running",
  });

  let rawReply: string;
  try {
    rawReply = await fetchWithTimeout(
      executeUniversalModelCompletion({
        model: activeModel,
        prompt: fullPrompt,
        temperature: effectiveTemp,
      }),
      effectiveTimeoutMs
    );
  } catch (primaryErr: any) {
    if (bot.fallbackModel && bot.fallbackModel !== bot.model) {
      activeModel = bot.fallbackModel;
      runtime = resolveBotRuntime(activeModel);
      usedFallback = true;
      emitTaskEvent(liveTaskKey, {
        turnIndex,
        kind: "fallback",
        title: `Primary model failed — switching to ${runtime.model}`,
        detail: String(primaryErr?.message || "Primary model unavailable").slice(0, 220),
        status: "done",
      });
      try {
        rawReply = await fetchWithTimeout(
          executeUniversalModelCompletion({
            model: activeModel,
            prompt: fullPrompt,
            temperature: effectiveTemp,
          }),
          effectiveTimeoutMs
        );
      } catch (fallbackErr: any) {
        updateTaskEvent(liveTaskKey, thinkingEvent.id, {
          status: "error",
          title: `Model call failed (${runtime.model})`,
          detail: String(fallbackErr?.message || "Failed"),
          durationMs: Date.now() - thinkingStart,
        });
        emitTaskEvent(liveTaskKey, {
          turnIndex,
          kind: "error",
          title: "Turn failed",
          detail: String(fallbackErr?.message || "Primary & fallback models failed"),
          status: "error",
        });
        recordBotRunTrace(bot.id, {
          id: makeBotId("run"),
          origin: turnOrigin,
          modelUsed: runtime.model,
          durationMs: Date.now() - start,
          status: "error",
          timestamp: new Date().toISOString(),
          summary: String(fallbackErr?.message || "Primary & fallback models failed").slice(0, 140),
        });
        throw fallbackErr;
      }
    } else {
      updateTaskEvent(liveTaskKey, thinkingEvent.id, {
        status: "error",
        title: `Model call failed (${runtime.model})`,
        detail: String(primaryErr?.message || "Failed"),
        durationMs: Date.now() - thinkingStart,
      });
      emitTaskEvent(liveTaskKey, {
        turnIndex,
        kind: "error",
        title: "Turn failed",
        detail: String(primaryErr?.message || "Model call failed"),
        status: "error",
      });
      recordBotRunTrace(bot.id, {
        id: makeBotId("run"),
        origin: turnOrigin,
        modelUsed: runtime.model,
        durationMs: Date.now() - start,
        status: "error",
        timestamp: new Date().toISOString(),
        summary: String(primaryErr?.message || "Model call failed").slice(0, 140),
      });
      throw primaryErr;
    }
  }

  const parsedThought = extractThinkingBlock(rawReply || "");
  updateTaskEvent(liveTaskKey, thinkingEvent.id, {
    status: "done",
    title: parsedThought.thinking
      ? `Thought with ${runtime.model}`
      : `Reasoned with ${runtime.model}`,
    detail: parsedThought.thinking,
    durationMs: Date.now() - thinkingStart,
  });

  let replyText = boundOutput(
    parsedThought.cleaned || "(No response returned by model.)",
    effectiveMaxOutput
  );
  let toolUsed: string | undefined;
  let toolResult: string | undefined;
  let approvalRequest: ApprovalRequest | undefined;
  let memoryUpdated = false;

  // Check if the bot requested a tool call
  const call = parseToolCall(replyText);
  if (call) {
    const tool = getRegisteredTool(call.toolId);
    if (tool && tool.platforms.includes(platform)) {
      toolUsed = tool.id;
      const toolAllowed =
        effectiveTools === undefined || effectiveTools.includes(tool.id);
      const toolEvent = emitTaskEvent(liveTaskKey, {
        turnIndex,
        kind: "tool_call",
        title: `Calling ${tool.name}`,
        toolId: tool.id,
        argsPreview: JSON.stringify(call.args || {}).slice(0, 500),
        status: "running",
      });
      if (!toolAllowed) {
        toolResult = `Blocked: tool "${tool.id}" is not assigned to this bot or team.`;
        updateTaskEvent(liveTaskKey, toolEvent.id, {
          status: "error",
          title: `Blocked ${tool.name}`,
          detail: toolResult,
        });
        replyText = `${call.cleanedReply}\n\n[Tool blocked: ${tool.id} is not assigned to this bot/team.]`.trim();
      } else {
      const decision = shouldRequireApproval(bot, tool.id, tool.requireApproval);
      if (decision === "deny") {
        toolResult = `Blocked by ToolPolicy deny list (${tool.id}).`;
        updateTaskEvent(liveTaskKey, toolEvent.id, {
          status: "error",
          title: `Denied ${tool.name}`,
          detail: toolResult,
        });
        replyText = `${call.cleanedReply}\n\n[Tool blocked: ${tool.id} is on the deny list.]`.trim();
      } else if (decision === "approve") {
        approvalRequest = mutateBotsStore((s) => {
          const req: ApprovalRequest = {
            id: makeBotId("appr"),
            botId: bot.id,
            botName: bot.name,
            toolId: tool.id,
            toolName: tool.name,
            origin: turnOrigin,
            summary: call.summary,
            args: call.args,
            status: "pending",
            createdAt: new Date().toISOString(),
          };
          s.approvals.push(req);
          return req;
        });
        updateTaskEvent(liveTaskKey, toolEvent.id, {
          status: "pending",
          title: `Approval needed: ${tool.name}`,
          detail: call.summary,
        });
        emitTaskEvent(liveTaskKey, {
          turnIndex,
          kind: "approval",
          title: `Paused for approval (${tool.name})`,
          detail: call.summary,
          toolId: tool.id,
          status: "pending",
        });
        emitOfficeEvent({
          kind: tool.id === "brain_save" ? "brain_write_pending" : "approval_created",
          botId: bot.id,
          zone: "approvals",
          summary: `${bot.name} awaiting approval: ${tool.name} — ${call.summary}`,
        });
        replyText =
          (call.cleanedReply ? `${call.cleanedReply}\n\n` : "") +
          `Approval required before running **${tool.name}** (\`${tool.id}\`): ${call.summary}. Review in the Approvals tab.`;
      } else {
        const toolStart = Date.now();
        emitOfficeEvent({
          kind: tool.id === "brain_search" ? "brain_read" : "tool_call",
          botId: bot.id,
          zone: tool.id.startsWith("brain_") ? "brain" : "desks",
          summary: `${bot.name} ran ${tool.name}`,
        });
        try {
          toolResult = await tool.execute(call.args, {
            botId: bot.id,
            botName: bot.name,
            platform,
            turnOrigin,
          });
          updateTaskEvent(liveTaskKey, toolEvent.id, {
            status: "done",
            title: `Ran ${tool.name}`,
            detail: toolResult.slice(0, 900),
            durationMs: Date.now() - toolStart,
          });
          if (tool.id === "memory_append" || tool.id === "brain_save") {
            memoryUpdated = true;
            emitTaskEvent(liveTaskKey, {
              turnIndex,
              kind: "memory",
              title:
                tool.id === "brain_save"
                  ? "Saved note to Shared Brain"
                  : `Updated ${bot.name}'s memory`,
              detail: call.summary || toolResult.slice(0, 300),
              status: "done",
            });
          }
          replyText =
            (call.cleanedReply ? `${call.cleanedReply}\n\n` : "") +
            `Tool \`${tool.id}\` result:\n${toolResult}`;
        } catch (err: any) {
          toolResult = `Tool error: ${err?.message || "Failed"}`;
          updateTaskEvent(liveTaskKey, toolEvent.id, {
            status: "error",
            title: `${tool.name} failed`,
            detail: toolResult,
            durationMs: Date.now() - toolStart,
          });
          replyText = `${call.cleanedReply}\n\nTool \`${tool.id}\` error: ${err?.message || "Failed"}`.trim();
        }
      }
      }
    }
  }

  const durationMs = Date.now() - start;
  recordBotRunTrace(bot.id, {
    id: makeBotId("run"),
    origin: turnOrigin,
    modelUsed: runtime.model,
    durationMs,
    status: approvalRequest ? "approval_pending" : usedFallback ? "fallback" : "ok",
    toolUsed,
    timestamp: new Date().toISOString(),
    summary: boundedPrompt.replace(/\s+/g, " ").slice(0, 120),
  });

  emitTaskEvent(liveTaskKey, {
    turnIndex,
    kind: "done",
    title: approvalRequest
      ? `Turn paused for approval (${(durationMs / 1000).toFixed(1)}s)`
      : `Completed turn in ${(durationMs / 1000).toFixed(1)}s`,
    detail: `Model: ${runtime.model}${toolUsed ? ` · Tool: ${toolUsed}` : ""}${memoryUpdated ? " · Memory updated" : ""}`,
    status: approvalRequest ? "pending" : "done",
    durationMs,
  });

  emitOfficeEvent({
    kind: "run_done",
    botId: bot.id,
    zone: approvalRequest ? "approvals" : params.forceSkillId ? "gym" : "desks",
    summary: approvalRequest
      ? `${bot.name} paused for approval`
      : `${bot.name} finished in ${(durationMs / 1000).toFixed(1)}s`,
  });

  return {
    reply: replyText,
    modelUsed: runtime.model,
    apiMode: runtime.apiMode,
    turnOrigin,
    toolUsed,
    toolResult,
    approvalRequest,
    memoryUpdated,
    durationMs,
    thinking: parsedThought.thinking,
    liveEvents: getTurnLiveEvents(liveTaskKey, turnIndex),
  };
}

export async function runBotEvalCase(
  botId: string,
  evalId: string
): Promise<{ evalCase: BotEvalCase; run: BotRunResult }> {
  const store = loadBotsStore();
  const bot = store.bots.find((b) => b.id === botId);
  if (!bot) throw new Error("Bot not found.");
  const target = (bot.evalCases || []).find((e) => e.id === evalId);
  if (!target) throw new Error("Test case not found.");

  const run = await runBotTurn({
    botId: bot.id,
    prompt: target.prompt,
    platform: bot.platforms.includes("web") ? "web" : bot.platforms[0] || "web",
    turnOrigin: `eval:${evalId}`,
  });

  const expected = (target.expectedContains || "").trim().toLowerCase();
  const passed = expected
    ? run.reply.toLowerCase().includes(expected)
    : run.reply.trim().length > 0 && !run.reply.startsWith("(No response");
  const now = new Date().toISOString();
  const preview = run.reply.replace(/\s+/g, " ").slice(0, 220);

  const updatedEval = mutateBotsStore((s) => {
    const b = s.bots.find((x) => x.id === botId);
    if (!b) throw new Error("Bot disappeared.");
    const list = Array.isArray(b.evalCases) ? b.evalCases : [];
    const ev = list.find((e) => e.id === evalId);
    if (!ev) throw new Error("Test case disappeared.");
    ev.lastPassed = passed;
    ev.lastReplyPreview = preview;
    ev.lastRunAt = now;
    return { ...ev };
  });

  return { evalCase: updatedEval, run };
}

export async function decideApprovalRequest(params: {
  approvalId: string;
  decision: "approved" | "denied";
  note?: string;
}): Promise<ApprovalRequest> {
  const store = loadBotsStore();
  const target = store.approvals.find((a) => a.id === params.approvalId);
  if (!target) throw new Error("Approval request not found.");
  if (target.status !== "pending") {
    throw new Error(`Approval request already ${target.status}.`);
  }

  let executionResult: string | undefined;
  if (params.decision === "approved") {
    const tool = getRegisteredTool(target.toolId);
    const bot = store.bots.find((b) => b.id === target.botId);
    const teamMatch = target.origin.startsWith("team:")
      ? target.origin.split(":")[1]
      : undefined;
    const team = teamMatch ? store.teams.find((t) => t.id === teamMatch) : undefined;
    const effectiveTools = bot
      ? computeEffectiveToolIds(bot.enabledTools, team?.allowedTools)
      : [];
    if (!tool) {
      executionResult = `Tool "${target.toolId}" is no longer registered.`;
    } else if (!bot) {
      executionResult = `Blocked: bot "${target.botId}" no longer exists.`;
    } else if (effectiveTools !== undefined && !effectiveTools.includes(tool.id)) {
      executionResult = `Blocked: tool "${target.toolId}" is no longer assigned to ${bot.name}${team ? ` or team "${team.name}"` : ""}.`;
    } else {
      try {
        executionResult = await tool.execute(target.args || {}, {
          botId: target.botId,
          botName: target.botName,
          platform: target.origin.startsWith("mcp") ? "mcp" : "web",
          turnOrigin: `${target.origin}:approved`,
        });
      } catch (err: any) {
        executionResult = `Execution failed: ${err?.message || "Unknown error"}`;
      }
    }
  }

  const updated = mutateBotsStore((s) => {
    const req = s.approvals.find((a) => a.id === params.approvalId);
    if (!req) throw new Error("Approval request disappeared.");
    req.status = params.decision;
    req.decidedAt = new Date().toISOString();
    req.decisionNote = String(params.note || "").trim().slice(0, 300) || undefined;
    req.executionResult = executionResult;
    // Update linked kanban item if any
    for (const [taskId, meta] of Object.entries(s.kanbanMeta)) {
      if (meta.approvalId === req.id) {
        meta.column = params.decision === "approved" ? "done" : "backlog";
        meta.lastOutput = executionResult || `Approval ${params.decision}`;
        meta.updatedAt = new Date().toISOString();
        try {
          carnivalTasks.update(taskId, {
            status: params.decision === "approved" ? "completed" : "queued",
            final_summary: meta.lastOutput,
          });
          carnivalTasks.addMessage(
            taskId,
            "system",
            `Approval ${params.decision}${req.decisionNote ? `: ${req.decisionNote}` : ""}.`
          );
        } catch {}
      }
    }
    return { ...req };
  });
  emitOfficeEvent({
    kind: "approval_decided",
    botId: target.botId,
    zone: "approvals",
    summary: `${params.decision === "approved" ? "Approved" : "Denied"} ${target.botName}: ${target.toolName}`,
  });
  return updated;
}

export async function runGroupChatTurn(roomId: string, userMessage: string): Promise<BotGroupChat> {
  if (runningGroupIds.has(roomId)) {
    throw new Error("This group chat is already processing a turn.");
  }
  const cleanMsg = String(userMessage || "").trim().slice(0, MAX_PROMPT_CHARS);
  if (!cleanMsg) throw new Error("Message cannot be empty.");

  const initial = mutateBotsStore((s) => {
    const room = s.groupChats.find((r) => r.id === roomId);
    if (!room) throw new Error("Group chat not found.");
    room.status = "running";
    room.messages.push({
      id: makeBotId("gmsg"),
      role: "user",
      senderId: "user",
      senderName: "You",
      senderEmoji: "👤",
      content: cleanMsg,
      turnOrigin: "group_chat",
      timestamp: new Date().toISOString(),
    });
    room.updatedAt = new Date().toISOString();
    return { ...room, botIds: [...room.botIds] };
  });

  runningGroupIds.add(roomId);
  try {
    const storeSnapshot = loadBotsStore();
    const roomBots = initial.botIds
      .map((id) => storeSnapshot.bots.find((b) => b.id === id))
      .filter((b): b is BotProfile => Boolean(b))
      .slice(0, 6);

    let prevBot: BotProfile | null = null;
    for (const bot of roomBots) {
      const currentRoom = loadBotsStore().groupChats.find((r) => r.id === roomId);
      const transcript = (currentRoom?.messages || [])
        .slice(-10)
        .map((m) => `${m.senderName} (${m.role}): ${m.content.slice(0, 700)}`)
        .join("\n\n");

      if (prevBot) {
        emitOfficeEvent({
          kind: "handoff",
          botId: prevBot.id,
          targetBotId: bot.id,
          zone: "standup",
          summary: `${prevBot.name} handed off to ${bot.name} in ${initial.title}`,
        });
      }
      prevBot = bot;

      const prompt = `Respond as ${bot.name} (${bot.role}) in this multi-bot collaboration room (${roomBots.map((x) => `${x.name}: ${x.role}`).join(", ")}). Focus specifically on your role and build on previous teammates' notes concisely.`;

      try {
        const res = await runBotTurn({
          botId: bot.id,
          prompt,
          platform: "group_chat",
          turnOrigin: `group_chat:${roomId}`,
          historyContext: transcript,
          timeoutMs: 35_000,
        });
        mutateBotsStore((s) => {
          const r = s.groupChats.find((x) => x.id === roomId);
          if (!r) return;
          r.messages.push({
            id: makeBotId("gmsg"),
            role: "bot",
            senderId: bot.id,
            senderName: bot.name,
            senderEmoji: bot.emoji,
            content: res.reply,
            turnOrigin: res.turnOrigin,
            timestamp: new Date().toISOString(),
            modelUsed: res.modelUsed,
            approvalId: res.approvalRequest?.id,
            toolInvoked: res.toolUsed,
          });
          r.messages = r.messages.slice(-120);
          r.updatedAt = new Date().toISOString();
        });
      } catch (err: any) {
        mutateBotsStore((s) => {
          const r = s.groupChats.find((x) => x.id === roomId);
          if (!r) return;
          r.messages.push({
            id: makeBotId("gmsg"),
            role: "system",
            senderId: bot.id,
            senderName: bot.name,
            senderEmoji: "⚠️",
            content: `${bot.name} could not respond: ${err?.message || "Unknown error"}`,
            turnOrigin: `group_chat:${roomId}`,
            timestamp: new Date().toISOString(),
          });
        });
      }
    }
  } finally {
    runningGroupIds.delete(roomId);
    mutateBotsStore((s) => {
      const r = s.groupChats.find((x) => x.id === roomId);
      if (r) {
        r.status = "idle";
        r.updatedAt = new Date().toISOString();
      }
    });
  }

  const finalRoom = loadBotsStore().groupChats.find((r) => r.id === roomId);
  if (!finalRoom) throw new Error("Group chat not found.");
  return finalRoom;
}

export async function runBotTeamMission(
  teamId: string,
  missionInput: string
): Promise<{ team: BotTeam; run: BotTeamRunRecord }> {
  if (runningTeamIds.has(teamId)) {
    throw new Error("This team is already running a mission.");
  }
  const cleanPrompt = String(missionInput || "").trim().slice(0, MAX_PROMPT_CHARS);
  if (!cleanPrompt) throw new Error("Mission prompt cannot be empty.");

  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();

  const teamSnapshot = mutateBotsStore((s) => {
    const t = s.teams.find((x) => x.id === teamId);
    if (!t) throw new Error("Team not found.");
    t.status = "running";
    t.updatedAt = startedAt;
    return {
      ...t,
      members: t.members.map((m) => ({ ...m })),
    };
  });

  runningTeamIds.add(teamId);
  const steps: BotTeamRunStep[] = [];
  let approvalPending = false;
  let anySucceeded = false;

  try {
    const store = loadBotsStore();
    const resolvedMembers = teamSnapshot.members
      .map((member) => {
        const bot = store.bots.find((b) => b.id === member.botId);
        return bot ? { bot, teamRole: member.role || bot.role } : null;
      })
      .filter((x): x is { bot: BotProfile; teamRole: string } => Boolean(x))
      .slice(0, 8);

    if (resolvedMembers.length === 0) {
      throw new Error("This team has no valid member bots left. Edit the team to assign bots.");
    }

    const rosterSummary = resolvedMembers
      .map((m) => `- ${m.bot.name} (${m.teamRole})`)
      .join("\n");

    const pickPlatform = (bot: BotProfile): BotPlatform => {
      if (bot.platforms.includes("web")) return "web";
      if (bot.platforms.includes("group_chat")) return "group_chat";
      return bot.platforms[0] || "web";
    };

    const leadEntry =
      resolvedMembers.find((m) => m.bot.id === teamSnapshot.leadBotId) || resolvedMembers[0];

    emitOfficeEvent({
      kind: "run_start",
      botId: leadEntry.bot.id,
      zone: "standup",
      summary: `Team "${teamSnapshot.name}" started mission: ${cleanPrompt.slice(0, 72)}`,
    });

    if (teamSnapshot.mode === "sequential") {
      let prevBot: BotProfile | null = null;
      let rollingContext = "";

      for (let i = 0; i < resolvedMembers.length; i++) {
        const { bot, teamRole } = resolvedMembers[i];
        if (prevBot) {
          emitOfficeEvent({
            kind: "handoff",
            botId: prevBot.id,
            targetBotId: bot.id,
            zone: "standup",
            summary: `${teamSnapshot.name}: ${prevBot.name} handed off to ${bot.name}`,
          });
        }
        prevBot = bot;

        const stepPrompt = [
          `You are operating as part of the dedicated Bot Team "${teamSnapshot.name}".`,
          teamSnapshot.taskFocus ? `Team focus: ${teamSnapshot.taskFocus}` : "",
          teamSnapshot.missionPrompt ? `Team instructions: ${teamSnapshot.missionPrompt}` : "",
          `Your assigned team role: ${teamRole} (step ${i + 1} of ${resolvedMembers.length}).`,
          `Team roster:\n${rosterSummary}`,
          `Mission task:\n${cleanPrompt}`,
          i === resolvedMembers.length - 1
            ? "Provide your specialist contribution and wrap up with clear, concrete next actions."
            : "Deliver your specialist contribution clearly so the next teammate can build directly on it.",
        ]
          .filter(Boolean)
          .join("\n\n");

        try {
          const res = await runBotTurn({
            botId: bot.id,
            prompt: stepPrompt,
            platform: pickPlatform(bot),
            turnOrigin: `team:${teamSnapshot.id}`,
            historyContext: rollingContext ? rollingContext.slice(-5500) : undefined,
            timeoutMs: 40_000,
            allowedToolsOverride: teamSnapshot.allowedTools,
          });
          anySucceeded = true;
          if (res.approvalRequest) approvalPending = true;
          steps.push({
            botId: bot.id,
            botName: bot.name,
            botEmoji: bot.emoji,
            teamRole,
            output: res.reply.slice(0, 3000),
            modelUsed: res.modelUsed,
            durationMs: res.durationMs,
            toolUsed: res.toolUsed,
            approvalId: res.approvalRequest?.id,
          });
          rollingContext += `\n\n### ${bot.name} (${teamRole})\n${res.reply.slice(0, 1600)}`;
        } catch (err: any) {
          steps.push({
            botId: bot.id,
            botName: bot.name,
            botEmoji: bot.emoji,
            teamRole,
            output: "",
            error: err?.message || "Member turn failed",
          });
        }
      }

      // If lead wasn't the final sequential speaker and we have multiple successful contributions, run a synthesis wrap-up
      const lastMember = resolvedMembers[resolvedMembers.length - 1];
      const successSteps = steps.filter((st) => !st.error && st.output.trim());
      if (
        successSteps.length >= 2 &&
        leadEntry.bot.id !== lastMember.bot.id &&
        !approvalPending
      ) {
        emitOfficeEvent({
          kind: "handoff",
          botId: lastMember.bot.id,
          targetBotId: leadEntry.bot.id,
          zone: "standup",
          summary: `${teamSnapshot.name}: ${leadEntry.bot.name} synthesizing final deliverable`,
        });
        try {
          const synth = await runBotTurn({
            botId: leadEntry.bot.id,
            prompt: [
              `You are the Lead (${leadEntry.teamRole}) of Bot Team "${teamSnapshot.name}".`,
              teamSnapshot.taskFocus ? `Team focus: ${teamSnapshot.taskFocus}` : "",
              `Synthesize your team's sequential outputs below into ONE concise, cohesive final deliverable for the mission:\n${cleanPrompt}`,
            ]
              .filter(Boolean)
              .join("\n\n"),
            platform: pickPlatform(leadEntry.bot),
            turnOrigin: `team:${teamSnapshot.id}:synthesis`,
            historyContext: rollingContext.slice(-5500),
            timeoutMs: 40_000,
            allowedToolsOverride: teamSnapshot.allowedTools,
          });
          if (synth.approvalRequest) approvalPending = true;
          steps.push({
            botId: leadEntry.bot.id,
            botName: leadEntry.bot.name,
            botEmoji: leadEntry.bot.emoji,
            teamRole: leadEntry.teamRole,
            output: synth.reply.slice(0, 3500),
            modelUsed: synth.modelUsed,
            durationMs: synth.durationMs,
            toolUsed: synth.toolUsed,
            approvalId: synth.approvalRequest?.id,
            isSynthesis: true,
          });
        } catch (err: any) {
          steps.push({
            botId: leadEntry.bot.id,
            botName: leadEntry.bot.name,
            botEmoji: leadEntry.bot.emoji,
            teamRole: leadEntry.teamRole,
            output: "",
            isSynthesis: true,
            error: `Synthesis failed: ${err?.message || "Unknown error"}`,
          });
        }
      }
    } else {
      // Roundtable mode: each member responds independently to the mission, then Lead synthesizes
      for (const { bot, teamRole } of resolvedMembers) {
        const roundPrompt = [
          `You are participating in a roundtable for Bot Team "${teamSnapshot.name}".`,
          teamSnapshot.taskFocus ? `Team focus: ${teamSnapshot.taskFocus}` : "",
          teamSnapshot.missionPrompt ? `Team instructions: ${teamSnapshot.missionPrompt}` : "",
          `Your assigned team role: ${teamRole}.`,
          `Give your independent specialist perspective, concrete recommendations, risks, and action items for this mission:\n${cleanPrompt}`,
        ]
          .filter(Boolean)
          .join("\n\n");

        try {
          const res = await runBotTurn({
            botId: bot.id,
            prompt: roundPrompt,
            platform: pickPlatform(bot),
            turnOrigin: `team:${teamSnapshot.id}`,
            timeoutMs: 40_000,
            allowedToolsOverride: teamSnapshot.allowedTools,
          });
          anySucceeded = true;
          if (res.approvalRequest) approvalPending = true;
          steps.push({
            botId: bot.id,
            botName: bot.name,
            botEmoji: bot.emoji,
            teamRole,
            output: res.reply.slice(0, 3000),
            modelUsed: res.modelUsed,
            durationMs: res.durationMs,
            toolUsed: res.toolUsed,
            approvalId: res.approvalRequest?.id,
          });
        } catch (err: any) {
          steps.push({
            botId: bot.id,
            botName: bot.name,
            botEmoji: bot.emoji,
            teamRole,
            output: "",
            error: err?.message || "Member turn failed",
          });
        }
      }

      const successSteps = steps.filter((st) => !st.error && st.output.trim());
      if (successSteps.length >= 2) {
        const roundContext = successSteps
          .map((st) => `### ${st.botName} (${st.teamRole})\n${st.output.slice(0, 1500)}`)
          .join("\n\n");
        emitOfficeEvent({
          kind: "handoff",
          botId: successSteps[successSteps.length - 1].botId,
          targetBotId: leadEntry.bot.id,
          zone: "standup",
          summary: `${teamSnapshot.name}: ${leadEntry.bot.name} synthesizing roundtable`,
        });
        try {
          const synth = await runBotTurn({
            botId: leadEntry.bot.id,
            prompt: [
              `You are the Lead (${leadEntry.teamRole}) of Bot Team "${teamSnapshot.name}".`,
              teamSnapshot.taskFocus ? `Team focus: ${teamSnapshot.taskFocus}` : "",
              `Synthesize all roundtable perspectives below into ONE unified final recommendation, highlighting agreements, key trade-offs, and prioritized next steps for the mission:\n${cleanPrompt}`,
            ]
              .filter(Boolean)
              .join("\n\n"),
            platform: pickPlatform(leadEntry.bot),
            turnOrigin: `team:${teamSnapshot.id}:synthesis`,
            historyContext: roundContext.slice(-5500),
            timeoutMs: 40_000,
            allowedToolsOverride: teamSnapshot.allowedTools,
          });
          if (synth.approvalRequest) approvalPending = true;
          steps.push({
            botId: leadEntry.bot.id,
            botName: leadEntry.bot.name,
            botEmoji: leadEntry.bot.emoji,
            teamRole: leadEntry.teamRole,
            output: synth.reply.slice(0, 3500),
            modelUsed: synth.modelUsed,
            durationMs: synth.durationMs,
            toolUsed: synth.toolUsed,
            approvalId: synth.approvalRequest?.id,
            isSynthesis: true,
          });
        } catch (err: any) {
          steps.push({
            botId: leadEntry.bot.id,
            botName: leadEntry.bot.name,
            botEmoji: leadEntry.bot.emoji,
            teamRole: leadEntry.teamRole,
            output: "",
            isSynthesis: true,
            error: `Synthesis failed: ${err?.message || "Unknown error"}`,
          });
        }
      }
    }

    const completedMs = Date.now();
    const synthSuccess = [...steps].reverse().find((s) => s.isSynthesis && !s.error && s.output.trim());
    const lastSuccess = [...steps].reverse().find((s) => !s.error && s.output.trim());
    const finalOutput = (
      synthSuccess?.output ||
      lastSuccess?.output ||
      steps.map((s) => (s.error ? `${s.botName}: ${s.error}` : "")).filter(Boolean).join("\n") ||
      "No team member produced a response."
    ).slice(0, 4000);

    const status: BotTeamRunRecord["status"] = approvalPending
      ? "approval_pending"
      : anySucceeded
      ? "ok"
      : "error";

    const run: BotTeamRunRecord = {
      id: makeBotId("trun"),
      prompt: cleanPrompt,
      status,
      steps,
      finalOutput,
      startedAt,
      completedAt: new Date(completedMs).toISOString(),
      durationMs: completedMs - startedMs,
    };

    const updatedTeam = mutateBotsStore((s) => {
      const t = s.teams.find((x) => x.id === teamId);
      if (!t) throw new Error("Team not found.");
      t.status = "idle";
      t.runCount = (t.runCount || 0) + 1;
      t.lastRunAt = run.completedAt;
      t.lastStatus = status;
      t.lastSummary = finalOutput.replace(/\s+/g, " ").slice(0, 220);
      t.runHistory = [run, ...(Array.isArray(t.runHistory) ? t.runHistory : [])].slice(0, 10);
      t.updatedAt = run.completedAt;
      return { ...t };
    });

    emitOfficeEvent({
      kind: status === "error" ? "error" : "run_done",
      botId: leadEntry.bot.id,
      zone: approvalPending ? "approvals" : "standup",
      summary:
        status === "approval_pending"
          ? `Team "${teamSnapshot.name}" paused for approval`
          : status === "error"
          ? `Team "${teamSnapshot.name}" mission failed`
          : `Team "${teamSnapshot.name}" finished mission in ${(run.durationMs / 1000).toFixed(1)}s`,
    });

    return { team: updatedTeam, run };
  } catch (err: any) {
    mutateBotsStore((s) => {
      const t = s.teams.find((x) => x.id === teamId);
      if (t) {
        t.status = "idle";
        t.lastStatus = "error";
        t.lastSummary = `Error: ${err?.message || "Mission failed"}`.slice(0, 220);
        t.updatedAt = new Date().toISOString();
      }
    });
    throw err;
  } finally {
    runningTeamIds.delete(teamId);
  }
}

// ---------------------------------------------------------------------------
// Manager Bot Goal Delegation Orchestrator
// ---------------------------------------------------------------------------
const activeDelegationIds = new Set<string>();

interface ParsedDelegationPlan {
  planSummary: string;
  subtasks: Array<{
    id: string;
    title: string;
    assignedBotId: string;
    instructions: string;
    dependsOn: string[];
    reason: string;
  }>;
}

function extractJsonObject(raw: string): any | null {
  const text = String(raw || "").trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function matchWorkerBot(rawId: string, workers: BotProfile[]): BotProfile {
  const needle = String(rawId || "").trim().toLowerCase();
  const exact = workers.find(
    (w) => w.id.toLowerCase() === needle || w.name.toLowerCase() === needle
  );
  if (exact) return exact;
  const fuzzy = workers.find(
    (w) =>
      needle &&
      (w.id.toLowerCase().includes(needle) ||
        w.name.toLowerCase().includes(needle) ||
        w.role.toLowerCase().includes(needle))
  );
  return fuzzy || workers[0];
}

function orderSubtasksTopologically(subtasks: DelegatedSubtask[]): DelegatedSubtask[] {
  const byId = new Map(subtasks.map((s) => [s.id, s]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: DelegatedSubtask[] = [];

  const visit = (task: DelegatedSubtask) => {
    if (visited.has(task.id) || visiting.has(task.id)) return;
    visiting.add(task.id);
    for (const depId of task.dependsOn) {
      const dep = byId.get(depId);
      if (dep) visit(dep);
    }
    visiting.delete(task.id);
    visited.add(task.id);
    ordered.push(task);
  };

  for (const s of subtasks) visit(s);
  return ordered;
}

function buildParsedPlan(
  rawReply: string,
  goal: string,
  workers: BotProfile[]
): ParsedDelegationPlan {
  const parsed = extractJsonObject(rawReply);
  if (parsed && Array.isArray(parsed.subtasks) && parsed.subtasks.length > 0) {
    const cleanSubtasks = parsed.subtasks.slice(0, 6).map((item: any, idx: number) => {
      const worker = matchWorkerBot(
        String(item?.assignedBotId || item?.botId || item?.bot || ""),
        workers
      );
      const id = String(item?.id || `t${idx + 1}`)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 20) || `t${idx + 1}`;
      return {
        id,
        title: String(item?.title || `Subtask ${idx + 1}`).trim().slice(0, 120),
        assignedBotId: worker.id,
        instructions: String(item?.instructions || item?.task || goal).trim().slice(0, 2000),
        dependsOn: Array.isArray(item?.dependsOn)
          ? item.dependsOn.map((d: any) => String(d || "").trim()).filter(Boolean)
          : [],
        reason: String(item?.reason || `Matched to ${worker.role}`).trim().slice(0, 240),
      };
    });
    const validIds = new Set(cleanSubtasks.map((s: any) => s.id));
    for (const st of cleanSubtasks) {
      st.dependsOn = Array.from(new Set(st.dependsOn.filter((d: string) => validIds.has(d) && d !== st.id)));
    }
    return {
      planSummary: String(parsed.planSummary || "Delegated goal across specialist bots.")
        .trim()
        .slice(0, 600),
      subtasks: cleanSubtasks,
    };
  }

  // Fallback if model returned plain text instead of strict JSON:
  // still use the real specialist bots to execute the goal cleanly.
  const firstWorker = workers[0];
  return {
    planSummary:
      rawReply.replace(/\s+/g, " ").trim().slice(0, 320) ||
      `Assigned goal to ${firstWorker.name} (${firstWorker.role}).`,
    subtasks: [
      {
        id: "t1",
        title: goal.slice(0, 90),
        assignedBotId: firstWorker.id,
        instructions: goal,
        dependsOn: [],
        reason: `Primary specialist fallback (${firstWorker.role})`,
      },
    ],
  };
}

function updateDelegationRun(
  runId: string,
  updater: (run: ManagerDelegationRun) => void
): ManagerDelegationRun | null {
  return mutateBotsStore((s) => {
    const found = s.delegations.find((d) => d.id === runId);
    if (!found) return null;
    updater(found);
    return {
      ...found,
      subtasks: found.subtasks.map((st) => ({ ...st, dependsOn: [...st.dependsOn] })),
    };
  });
}

export async function runManagerDelegation(params: {
  goal: string;
  managerBotId?: string;
  candidateBotIds?: string[];
  addToKanban?: boolean;
}): Promise<ManagerDelegationRun> {
  const cleanGoal = String(params.goal || "").trim().slice(0, MAX_PROMPT_CHARS);
  if (!cleanGoal) throw new Error("Goal cannot be empty.");

  const store = loadBotsStore();
  const manager =
    (params.managerBotId && store.bots.find((b) => b.id === params.managerBotId)) ||
    store.bots.find((b) => b.isManager) ||
    store.bots.find((b) => b.id === "director") ||
    store.bots[0];
  if (!manager) throw new Error("No manager bot available.");

  const candidateFilter =
    Array.isArray(params.candidateBotIds) && params.candidateBotIds.length > 0
      ? new Set(params.candidateBotIds)
      : null;

  const workers = store.bots
    .filter(
      (b) =>
        b.id !== manager.id &&
        b.status !== "paused" &&
        (!candidateFilter || candidateFilter.has(b.id))
    )
    .slice(0, 8);
  if (workers.length === 0) {
    throw new Error("At least one active specialist bot is required to delegate tasks to.");
  }

  const pickPlatform = (bot: BotProfile): BotPlatform => {
    if (bot.platforms.includes("web")) return "web";
    if (bot.platforms.includes("group_chat")) return "group_chat";
    return bot.platforms[0] || "web";
  };

  const startedMs = Date.now();
  const runId = makeBotId("delg");
  const addToKanban = Boolean(params.addToKanban);
  const initialRun: ManagerDelegationRun = {
    id: runId,
    managerBotId: manager.id,
    managerBotName: manager.name,
    managerBotEmoji: manager.emoji,
    goal: cleanGoal,
    planSummary: "Breaking goal into specialist subtasks…",
    status: "planning",
    subtasks: [],
    finalSummary: "",
    addToKanban,
    modelUsed: resolveBotRuntime(manager.model).model,
    startedAt: new Date(startedMs).toISOString(),
  };

  mutateBotsStore((s) => {
    s.delegations.unshift(initialRun);
    s.delegations = s.delegations.slice(0, 25);
  });
  activeDelegationIds.add(runId);

  emitOfficeEvent({
    kind: "run_start",
    botId: manager.id,
    zone: "standup",
    summary: `${manager.name} planning goal: ${cleanGoal.slice(0, 72)}`,
  });

  try {
    const workerRoster = workers
      .map(
        (w) =>
          `- id: "${w.id}" | handle: "@${w.identity?.handle || w.id}" | name: "${w.name}" | role: "${w.role}" | tagline: ${w.identity?.tagline || w.description} | skills: ${w.enabledSkills.join(", ") || "general"} | tools: ${Array.isArray(w.enabledTools) ? w.enabledTools.join(", ") || "none" : "all"}`
      )
      .join("\n");

    const planningPrompt = [
      `You are ${manager.name} (${manager.role}), the Manager Bot orchestrating a team of specialist bots.`,
      manager.systemPrompt,
      `Available specialist bots you can delegate subtasks to:\n${workerRoster}`,
      `User Goal:\n${cleanGoal}`,
      `Decompose this goal into 2 to 5 focused, concrete subtasks (use fewer if the goal is simple; max 6). Assign each subtask to the best-fitting specialist bot ID from the list above. Use "dependsOn" with earlier subtask IDs only when a later task genuinely needs an earlier task's output.`,
      `Respond with ONLY valid JSON matching this exact schema (no extra commentary):\n{\n  "planSummary": "1-2 sentence overview of your delegation strategy",\n  "subtasks": [\n    {\n      "id": "t1",\n      "title": "Short actionable task title",\n      "assignedBotId": "exact_bot_id_from_list",\n      "instructions": "Exact instructions and expected deliverable for this bot",\n      "dependsOn": [],\n      "reason": "Brief reason this bot is the right owner"\n    }\n  ]\n}`,
    ].join("\n\n");

    const planRaw = await fetchWithTimeout(
      executeUniversalModelCompletion({
        model: manager.model,
        prompt: planningPrompt,
        temperature: 0.25,
      }),
      DEFAULT_TIMEOUT_MS
    );

    const parsedPlan = buildParsedPlan(planRaw, cleanGoal, workers);
    const workerById = new Map(workers.map((w) => [w.id, w]));

    const rawSubtasks: DelegatedSubtask[] = parsedPlan.subtasks.map((st) => {
      const worker = workerById.get(st.assignedBotId) || workers[0];
      let kanbanTaskId: string | undefined;
      if (addToKanban) {
        const createdTask = carnivalTasks.create({
          title: `[${worker.name}] ${st.title}`.slice(0, 140),
          goal: st.instructions.slice(0, 1200),
          autonomy_level: "confirm_each_step",
          emoji: worker.emoji || "📋",
          when: `Delegated by ${manager.name}`,
        });
        carnivalTasks.update(createdTask.id, { status: "queued" });
        carnivalTasks.addMessage(
          createdTask.id,
          "system",
          `${manager.name} queued subtask for ${worker.name}: ${st.reason}`
        );
        kanbanTaskId = createdTask.id;
        mutateBotsStore((s) => {
          s.kanbanMeta[createdTask.id] = {
            column: "queued",
            assignedBotId: worker.id,
            updatedAt: new Date().toISOString(),
          };
        });
        emitOfficeEvent({
          kind: "kanban_moved",
          botId: worker.id,
          zone: "kanban",
          summary: `${manager.name} queued "${st.title}" for ${worker.name}`,
        });
      }
      return {
        id: st.id,
        title: st.title,
        instructions: st.instructions,
        assignedBotId: worker.id,
        assignedBotName: worker.name,
        assignedBotEmoji: worker.emoji,
        assignedBotRole: worker.role,
        dependsOn: st.dependsOn,
        reason: st.reason,
        kanbanTaskId,
        status: "pending",
      };
    });

    const orderedSubtasks = orderSubtasksTopologically(rawSubtasks);

    updateDelegationRun(runId, (r) => {
      r.planSummary = parsedPlan.planSummary;
      r.status = "delegating";
      r.subtasks = orderedSubtasks;
    });

    const completedById = new Map<string, DelegatedSubtask>();
    let approvalPending = false;
    let anySucceeded = false;

    for (const subtask of orderedSubtasks) {
      const worker = workerById.get(subtask.assignedBotId);
      if (!worker) continue;

      updateDelegationRun(runId, (r) => {
        const target = r.subtasks.find((s) => s.id === subtask.id);
        if (target) target.status = "running";
      });
      if (subtask.kanbanTaskId) {
        carnivalTasks.update(subtask.kanbanTaskId, { status: "running" });
        carnivalTasks.addMessage(
          subtask.kanbanTaskId,
          "system",
          `${worker.name} started delegated execution.`
        );
        mutateBotsStore((s) => {
          s.kanbanMeta[subtask.kanbanTaskId!] = {
            column: "running",
            assignedBotId: worker.id,
            updatedAt: new Date().toISOString(),
          };
        });
      }

      emitOfficeEvent({
        kind: "handoff",
        botId: manager.id,
        targetBotId: worker.id,
        zone: "standup",
        summary: `${manager.name} delegated "${subtask.title}" to ${worker.name}`,
      });

      const upstreamContext = subtask.dependsOn
        .map((depId) => completedById.get(depId))
        .filter((d): d is DelegatedSubtask => Boolean(d && d.output))
        .map(
          (d) =>
            `### Upstream deliverable: ${d.title} (${d.assignedBotName} · ${d.assignedBotRole})\n${(d.output || "").slice(0, 1800)}`
        )
        .join("\n\n");

      const workerPrompt = [
        `You have been delegated a subtask by ${manager.name} (${manager.role}).`,
        `Overall Goal: ${cleanGoal}`,
        `Your Subtask: ${subtask.title}`,
        `Instructions:\n${subtask.instructions}`,
        `Deliver a concise, concrete, ready-to-use result focused strictly on your assigned task.`,
      ].join("\n\n");

      try {
        const res = await runBotTurn({
          botId: worker.id,
          prompt: workerPrompt,
          platform: pickPlatform(worker),
          turnOrigin: `manager:${manager.id}:${runId}`,
          historyContext: upstreamContext || undefined,
          timeoutMs: 40_000,
        });
        anySucceeded = true;
        const stStatus: DelegatedSubtask["status"] = res.approvalRequest
          ? "approval_pending"
          : "done";
        if (res.approvalRequest) approvalPending = true;
        const output = res.reply.slice(0, 3000);

        updateDelegationRun(runId, (r) => {
          const target = r.subtasks.find((s) => s.id === subtask.id);
          if (target) {
            target.status = stStatus;
            target.output = output;
            target.modelUsed = res.modelUsed;
            target.durationMs = res.durationMs;
            target.toolUsed = res.toolUsed;
            target.approvalId = res.approvalRequest?.id;
          }
        });
        if (subtask.kanbanTaskId) {
          carnivalTasks.update(subtask.kanbanTaskId, {
            status: res.approvalRequest ? "paused" : "completed",
            final_summary: output.slice(0, 1200),
          });
          carnivalTasks.addMessage(
            subtask.kanbanTaskId,
            "agent",
            res.approvalRequest
              ? `Paused for human approval (${res.approvalRequest.toolName}): ${res.approvalRequest.summary}`
              : output.slice(0, 1200)
          );
          mutateBotsStore((s) => {
            s.kanbanMeta[subtask.kanbanTaskId!] = {
              column: res.approvalRequest ? "approval" : "done",
              assignedBotId: worker.id,
              lastOutput: output.slice(0, 1200),
              approvalId: res.approvalRequest?.id,
              updatedAt: new Date().toISOString(),
            };
          });
        }
        completedById.set(subtask.id, { ...subtask, status: stStatus, output });
      } catch (err: any) {
        const errMsg = err?.message || "Delegated bot failed.";
        updateDelegationRun(runId, (r) => {
          const target = r.subtasks.find((s) => s.id === subtask.id);
          if (target) {
            target.status = "error";
            target.error = errMsg;
          }
        });
        if (subtask.kanbanTaskId) {
          carnivalTasks.update(subtask.kanbanTaskId, {
            status: "queued",
            error_message: errMsg,
          });
          carnivalTasks.addMessage(
            subtask.kanbanTaskId,
            "system",
            `Delegation error (returned to Queued): ${errMsg}`
          );
          mutateBotsStore((s) => {
            s.kanbanMeta[subtask.kanbanTaskId!] = {
              column: "queued",
              assignedBotId: worker.id,
              lastOutput: `Delegation error: ${errMsg}`,
              updatedAt: new Date().toISOString(),
            };
          });
        }
      }
    }

    // Manager final synthesis
    updateDelegationRun(runId, (r) => {
      r.status = "synthesizing";
    });

    const latestRun = loadBotsStore().delegations.find((d) => d.id === runId);
    const subtaskDigest = (latestRun?.subtasks || [])
      .map((s) => {
        if (s.error) {
          return `### ${s.title} — ${s.assignedBotName} (${s.assignedBotRole}) [ERROR]\n${s.error}`;
        }
        const badge = s.status === "approval_pending" ? " [APPROVAL PENDING]" : " [DONE]";
        return `### ${s.title} — ${s.assignedBotName} (${s.assignedBotRole})${badge}\n${(s.output || "(no output)").slice(0, 1800)}`;
      })
      .join("\n\n");

    let finalSummary = "";
    try {
      const synthRaw = await fetchWithTimeout(
        executeUniversalModelCompletion({
          model: manager.model,
          prompt: [
            `You are ${manager.name} (${manager.role}), summarizing the results of tasks you delegated to your specialist bots.`,
            `Original Goal:\n${cleanGoal}`,
            `Delegation Plan:\n${parsedPlan.planSummary}`,
            `Worker Outputs:\n${subtaskDigest}`,
            `Write ONE clear, concise executive summary covering: (1) completed deliverables & key findings, (2) any blockers or pending approvals, and (3) concrete recommended next actions. Do not repeat raw boilerplate.`,
          ].join("\n\n"),
          temperature: 0.3,
        }),
        DEFAULT_TIMEOUT_MS
      );
      finalSummary = boundOutput(synthRaw || "", 4500);
    } catch (err: any) {
      finalSummary = anySucceeded
        ? `Delegated tasks finished, but final manager summary failed: ${err?.message || "Unknown error"}`
        : "No delegated tasks completed successfully.";
    }

    const completedMs = Date.now();
    const finalStatus: ManagerDelegationRun["status"] = approvalPending
      ? "approval_pending"
      : anySucceeded
      ? "completed"
      : "error";

    mutateBotsStore((s) => {
      const m = s.bots.find((b) => b.id === manager.id);
      if (m) {
        m.lastActiveAt = new Date(completedMs).toISOString();
        m.runCount = (m.runCount || 0) + 1;
      }
    });

    const finished = updateDelegationRun(runId, (r) => {
      r.status = finalStatus;
      r.finalSummary = finalSummary;
      r.completedAt = new Date(completedMs).toISOString();
      r.durationMs = completedMs - startedMs;
    });

    emitOfficeEvent({
      kind: finalStatus === "error" ? "error" : "run_done",
      botId: manager.id,
      zone: approvalPending ? "approvals" : "standup",
      summary:
        finalStatus === "approval_pending"
          ? `${manager.name}: goal paused for human approval`
          : finalStatus === "error"
          ? `${manager.name}: goal delegation failed`
          : `${manager.name} completed goal (${orderedSubtasks.length} tasks delegated)`,
    });

    if (!finished) throw new Error("Delegation run record disappeared.");
    return finished;
  } catch (err: any) {
    const errMsg = err?.message || "Goal delegation failed.";
    updateDelegationRun(runId, (r) => {
      r.status = "error";
      r.error = errMsg;
      r.completedAt = new Date().toISOString();
      r.durationMs = Date.now() - startedMs;
    });
    emitOfficeEvent({
      kind: "error",
      botId: manager.id,
      zone: "standup",
      summary: `${manager.name} delegation error: ${errMsg.slice(0, 72)}`,
    });
    throw err;
  } finally {
    activeDelegationIds.delete(runId);
  }
}

export async function runBotRoutineNow(routineId: string): Promise<BotRoutine> {
  if (runningRoutineIds.has(routineId)) {
    throw new Error("Routine is already running.");
  }
  const routine = loadBotsStore().routines.find((r) => r.id === routineId);
  if (!routine) throw new Error("Routine not found.");

  runningRoutineIds.add(routineId);
  try {
    const res = await runBotTurn({
      botId: routine.botId,
      prompt: routine.prompt,
      platform: "routines",
      turnOrigin: `routine:${routine.id}`,
      timeoutMs: 40_000,
    });

    let combinedSummary = res.reply.slice(0, 600);
    let lastStatus: BotRoutine["lastStatus"] = res.approvalRequest ? "approval_pending" : "ok";

    if (routine.accumulateMemory && !res.approvalRequest) {
      mutateBotsStore((s) => {
        const b = s.bots.find((x) => x.id === routine.botId);
        if (b) {
          b.memory = [
            ...b.memory.slice(-49),
            `[Routine: ${routine.name}] ${res.reply.replace(/\s+/g, " ").slice(0, 220)}`,
          ];
          b.updatedAt = new Date().toISOString();
        }
      });
    }

    if (routine.handoffBotId && routine.handoffBotId !== routine.botId && !res.approvalRequest) {
      emitOfficeEvent({
        kind: "handoff",
        botId: routine.botId,
        targetBotId: routine.handoffBotId,
        zone: "standup",
        summary: `Routine "${routine.name}" handed off to ${routine.handoffBotId}`,
      });
      try {
        const handoff = await runBotTurn({
          botId: routine.handoffBotId,
          prompt: `Handoff from routine "${routine.name}". Review and note the key next action:\n\n${res.reply.slice(0, 2500)}`,
          platform: "routines",
          turnOrigin: `routine_handoff:${routine.id}`,
          timeoutMs: 35_000,
        });
        combinedSummary = `${combinedSummary}\n\n[Handoff → ${routine.handoffBotId}]: ${handoff.reply.slice(0, 400)}`;
        if (handoff.approvalRequest) lastStatus = "approval_pending";
      } catch (err: any) {
        combinedSummary = `${combinedSummary}\n\n[Handoff warning]: ${err?.message || "Failed"}`;
      }
    }

    return mutateBotsStore((s) => {
      const r = s.routines.find((x) => x.id === routineId);
      if (!r) throw new Error("Routine not found.");
      const now = Date.now();
      r.lastRunAt = new Date(now).toISOString();
      r.nextRunAt = new Date(now + Math.max(5, r.intervalMinutes) * 60 * 1000).toISOString();
      r.lastSummary = combinedSummary;
      r.lastStatus = lastStatus;
      r.runCount = (r.runCount || 0) + 1;
      return { ...r };
    });
  } catch (err: any) {
    return mutateBotsStore((s) => {
      const r = s.routines.find((x) => x.id === routineId);
      if (!r) throw new Error("Routine not found.");
      const now = Date.now();
      r.lastRunAt = new Date(now).toISOString();
      r.nextRunAt = new Date(now + Math.max(5, r.intervalMinutes) * 60 * 1000).toISOString();
      r.lastSummary = `Error: ${err?.message || "Unknown failure"}`;
      r.lastStatus = "error";
      r.runCount = (r.runCount || 0) + 1;
      return { ...r };
    });
  } finally {
    runningRoutineIds.delete(routineId);
  }
}

const runningKanbanTaskIds = new Set<string>();

export async function dispatchNextQueuedKanbanTask(targetTaskId?: string): Promise<{
  dispatched: boolean;
  item?: ReturnType<typeof listKanbanItems>[number];
  message: string;
}> {
  if (loadBotsStore().office.paused) {
    return {
      dispatched: false,
      message: "Office is paused. Resume before running queued Kanban tasks.",
    };
  }
  const items = listKanbanItems();
  const next = targetTaskId
    ? items.find((i) => i.id === targetTaskId)
    : items.find((i) => i.column === "queued");
  if (!next) {
    return {
      dispatched: false,
      message: targetTaskId
        ? "Selected Kanban task was not found."
        : "No queued tasks waiting for the dispatcher.",
    };
  }
  if (next.column === "running" || runningKanbanTaskIds.has(next.id)) {
    return {
      dispatched: false,
      item: next,
      message: `Task "${next.title}" is already running.`,
    };
  }
  if (targetTaskId && next.column !== "queued" && next.column !== "backlog") {
    return {
      dispatched: false,
      item: next,
      message: `Move "${next.title}" to Queued or Backlog before running it.`,
    };
  }
  const botId = next.assignedBotId || "atlas";
  const nowIso = new Date().toISOString();

  runningKanbanTaskIds.add(next.id);
  try {
    // Dispatcher-only transition to "running"
    carnivalTasks.update(next.id, { status: "running", error_message: undefined });
    const existingSteps = carnivalTasks.steps(next.id);
    const dispatchStep = carnivalTasks.addStep(next.id, {
      order_index: existingSteps.length,
      title: `Dispatch to ${botId}`,
      description: `Running "${next.title}"`,
      status: "running",
      started_at: nowIso,
    });
    carnivalTasks.addMessage(next.id, "system", `Dispatched task to ${botId}.`);

    mutateBotsStore((s) => {
      s.kanbanMeta[next.id] = {
        column: "running",
        assignedBotId: botId,
        lastOutput: s.kanbanMeta[next.id]?.lastOutput,
        updatedAt: nowIso,
      };
    });
    emitOfficeEvent({
      kind: "kanban_moved",
      botId,
      zone: "kanban",
      summary: `Dispatched "${next.title}" to ${botId}`,
    });

    try {
      const res = await runBotTurn({
        botId,
        prompt: `Execute Kanban task: ${next.title}\n\nGoal: ${next.goal}`,
        platform: "web",
        turnOrigin: `kanban_dispatch:${next.id}`,
        timeoutMs: 45_000,
      });

      const targetCol = res.approvalRequest ? "approval" : "done";
      const finishedAt = new Date().toISOString();
      carnivalTasks.update(next.id, {
        status: res.approvalRequest ? "paused" : "completed",
        final_summary: res.reply.slice(0, 1200),
      });
      carnivalTasks.addStep(next.id, {
        order_index: existingSteps.length + 1,
        title: res.approvalRequest ? `Paused for approval (${res.approvalRequest.toolName})` : `${botId} finished`,
        description: res.approvalRequest ? res.approvalRequest.summary : `Completed in ${(res.durationMs / 1000).toFixed(1)}s using ${res.modelUsed}`,
        status: res.approvalRequest ? "pending" : "done",
        output: res.reply.slice(0, 1200),
        started_at: dispatchStep.started_at,
        completed_at: finishedAt,
      });
      carnivalTasks.addMessage(
        next.id,
        "agent",
        res.approvalRequest
          ? `Approval required (${res.approvalRequest.toolName}): ${res.approvalRequest.summary}`
          : res.reply.slice(0, 1500)
      );
      mutateBotsStore((s) => {
        s.kanbanMeta[next.id] = {
          column: targetCol,
          assignedBotId: botId,
          lastOutput: res.reply.slice(0, 1200),
          approvalId: res.approvalRequest?.id,
          updatedAt: finishedAt,
        };
      });

      const updated = listKanbanItems().find((i) => i.id === next.id);
      return {
        dispatched: true,
        item: updated,
        message: res.approvalRequest
          ? `Task "${next.title}" paused for human approval.`
          : `Dispatcher completed "${next.title}" with ${botId}.`,
      };
    } catch (err: any) {
      const errMsg = err?.message || "Dispatch failed";
      carnivalTasks.update(next.id, {
        status: "queued",
        error_message: errMsg,
      });
      carnivalTasks.addStep(next.id, {
        order_index: existingSteps.length + 1,
        title: "Dispatch error",
        description: errMsg,
        status: "failed",
        completed_at: new Date().toISOString(),
      });
      carnivalTasks.addMessage(next.id, "system", `Dispatch error (returned to Queued): ${errMsg}`);
      mutateBotsStore((s) => {
        s.kanbanMeta[next.id] = {
          column: "queued",
          assignedBotId: botId,
          lastOutput: `Dispatch error: ${errMsg}`,
          updatedAt: new Date().toISOString(),
        };
      });
      throw err;
    }
  } finally {
    runningKanbanTaskIds.delete(next.id);
  }
}

export async function runPluginFork(skillId: string, botId: string, prompt: string): Promise<BotRunResult> {
  const skill = getSkillById(skillId);
  if (!skill) throw new Error(`Skill not found: ${skillId}`);
  emitOfficeEvent({
    kind: "skill_fork",
    botId,
    zone: "gym",
    summary: `Skill Gym: ${botId} training "${skill.name}"`,
  });
  return runBotTurn({
    botId,
    prompt,
    platform: "web",
    turnOrigin: `plugin_fork:${skill.id}`,
    forceSkillId: skill.id,
  });
}

export function startBotRoutineScheduler(): void {
  if (routineTimer) return;
  routineTimer = setInterval(() => {
    const store = loadBotsStore();
    if (store.office.paused) return;
    const now = Date.now();
    for (const r of store.routines) {
      if (!r.enabled || runningRoutineIds.has(r.id)) continue;
      const due = Date.parse(r.nextRunAt || "");
      if (Number.isFinite(due) && due <= now) {
        void runBotRoutineNow(r.id).catch(() => {});
      }
    }
  }, 60_000);
  if (typeof routineTimer.unref === "function") {
    routineTimer.unref();
  }
}
