import type {
  ApprovalPolicy,
  ApprovalRequest,
  BotAgentCard,
  BotCapabilityRecommendation,
  BotEvalCase,
  BotGroupChat,
  BotKanbanItem,
  BotPlatform,
  BotProfile,
  BotRoutine,
  BotRunResult,
  BotSkillManifest,
  BotsSnapshot,
  BotTeam,
  BotTeamMember,
  BotTeamMode,
  BotTeamRunRecord,
  BotWorkspaceFileMeta,
  BrainEntry,
  BrainEntryCategory,
  BrainSettings,
  JanitorBotReport,
  KanbanColumn,
  KanbanTaskDetail,
  LinkPreviewMeta,
  ManagerDelegationRun,
  OfficeEvent,
  OfficePodLayout,
  OfficeRuntimeState,
  OfficeThemeId,
  TeamCapabilityRecommendation,
} from "../shared/botTypes";
import type {
  FinchAdoptTaskResult,
  FinchConnectionStatus,
  FinchMarketItem,
  FinchMarketKind,
  FinchTaskItem,
} from "../shared/finchTypes";

async function botFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "X-Requested-With": "AgentForge",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, { credentials: "include", ...init, headers });
  const text = await res.text();
  let data: any = {};
  if (text.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `HTTP ${res.status}`);
  }
  return data as T;
}

export const botsApi = {
  snapshot: () => botFetch<BotsSnapshot>("/api/bots/snapshot"),

  createBot: (
    payload: Partial<BotProfile> & { name: string; role: string; taskContext?: string; autoAssign?: boolean }
  ) =>
    botFetch<BotProfile>("/api/bots", { method: "POST", body: JSON.stringify(payload) }),

  recommendBotCapabilities: (payload: {
    name?: string;
    role?: string;
    description?: string;
    taskContext?: string;
    isManager?: boolean;
  }) =>
    botFetch<{ type: "bot"; recommendation: BotCapabilityRecommendation }>(
      "/api/bots/recommend-capabilities",
      { method: "POST", body: JSON.stringify({ type: "bot", ...payload }) }
    ),

  recommendTeamCapabilities: (payload: {
    name?: string;
    taskFocus?: string;
    missionPrompt?: string;
    mode?: BotTeamMode;
    memberBotIds?: string[];
  }) =>
    botFetch<{ type: "team"; recommendation: TeamCapabilityRecommendation }>(
      "/api/bots/recommend-capabilities",
      { method: "POST", body: JSON.stringify({ type: "team", ...payload }) }
    ),

  updateBot: (
    id: string,
    patch: Partial<Omit<BotProfile, "enabledTools">> & { enabledTools?: string[] | null }
  ) =>
    botFetch<BotProfile>(`/api/bots/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  deleteBot: (id: string) =>
    botFetch<{ success: boolean }>(`/api/bots/${encodeURIComponent(id)}`, { method: "DELETE" }),

  askBot: (id: string, prompt: string, platform: BotPlatform = "web") =>
    botFetch<BotRunResult>(`/api/bots/${encodeURIComponent(id)}/ask`, {
      method: "POST",
      body: JSON.stringify({ prompt, platform }),
    }),

  getAgentCard: (id: string) =>
    botFetch<BotAgentCard>(`/api/bots/${encodeURIComponent(id)}/agent-card`),

  syncBotIdentity: (id: string) =>
    botFetch<{ success: boolean; files: string[] }>(
      `/api/bots/${encodeURIComponent(id)}/sync-identity`,
      { method: "POST" }
    ),

  runBotEval: (botId: string, evalId: string) =>
    botFetch<{ evalCase: BotEvalCase; run: BotRunResult }>(
      `/api/bots/${encodeURIComponent(botId)}/evals/${encodeURIComponent(evalId)}/run`,
      { method: "POST" }
    ),

  getLinkPreview: (url: string) =>
    botFetch<{ preview: LinkPreviewMeta }>(
      `/api/bots/link-preview?url=${encodeURIComponent(url)}`
    ),

  listWorkspace: (botId: string) =>
    botFetch<{ files: BotWorkspaceFileMeta[] }>(`/api/bots/${encodeURIComponent(botId)}/workspace`),

  readWorkspaceFile: (botId: string, relPath: string) =>
    botFetch<{ path: string; content: string }>(
      `/api/bots/${encodeURIComponent(botId)}/workspace/file?path=${encodeURIComponent(relPath)}`
    ),

  writeWorkspaceFile: (botId: string, relPath: string, content: string) =>
    botFetch<{ file: BotWorkspaceFileMeta }>(`/api/bots/${encodeURIComponent(botId)}/workspace/file`, {
      method: "POST",
      body: JSON.stringify({ path: relPath, content }),
    }),

  deleteWorkspaceFile: (botId: string, relPath: string) =>
    botFetch<{ success: boolean }>(
      `/api/bots/${encodeURIComponent(botId)}/workspace/file?path=${encodeURIComponent(relPath)}`,
      { method: "DELETE" }
    ),

  cleanupWorkspace: (botId: string) =>
    botFetch<{ removed: string[] }>(`/api/bots/${encodeURIComponent(botId)}/workspace/cleanup`, {
      method: "POST",
    }),

  saveSkill: (payload: {
    id: string;
    name: string;
    description: string;
    version?: string;
    platforms?: BotPlatform[];
    tools?: string[];
    body: string;
  }) =>
    botFetch<BotSkillManifest>("/api/bots/skills", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteSkill: (id: string) =>
    botFetch<{ success: boolean }>(`/api/bots/skills/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  forkSkill: (skillId: string, botId: string, prompt: string) =>
    botFetch<BotRunResult>(`/api/bots/skills/${encodeURIComponent(skillId)}/fork`, {
      method: "POST",
      body: JSON.stringify({ botId, prompt }),
    }),

  decideApproval: (id: string, decision: "approved" | "denied", note?: string) =>
    botFetch<ApprovalRequest>(`/api/bots/approvals/${encodeURIComponent(id)}/decide`, {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    }),

  updateApprovalPolicy: (patch: Partial<ApprovalPolicy>) =>
    botFetch<ApprovalPolicy>("/api/bots/approvals/policy", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  createGroupChat: (title: string, botIds: string[]) =>
    botFetch<BotGroupChat>("/api/bots/groups", {
      method: "POST",
      body: JSON.stringify({ title, botIds }),
    }),

  deleteGroupChat: (id: string) =>
    botFetch<{ success: boolean }>(`/api/bots/groups/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  sendGroupMessage: (roomId: string, message: string) =>
    botFetch<BotGroupChat>(`/api/bots/groups/${encodeURIComponent(roomId)}/send`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),

  listTeams: () => botFetch<{ teams: BotTeam[] }>("/api/bots/teams"),

  createTeam: (payload: {
    name: string;
    emoji?: string;
    taskFocus?: string;
    missionPrompt?: string;
    mode: BotTeamMode;
    leadBotId?: string;
    members: BotTeamMember[];
    allowedTools?: string[] | null;
  }) =>
    botFetch<BotTeam>("/api/bots/teams", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTeam: (
    id: string,
    patch: Partial<{
      name: string;
      emoji: string;
      taskFocus: string;
      missionPrompt: string;
      mode: BotTeamMode;
      leadBotId: string;
      members: BotTeamMember[];
      allowedTools: string[] | null;
    }>
  ) =>
    botFetch<BotTeam>(`/api/bots/teams/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(patch),
    }),

  deleteTeam: (id: string) =>
    botFetch<{ success: boolean }>(`/api/bots/teams/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  runTeamMission: (id: string, prompt: string) =>
    botFetch<{ team: BotTeam; run: BotTeamRunRecord }>(
      `/api/bots/teams/${encodeURIComponent(id)}/run`,
      {
        method: "POST",
        body: JSON.stringify({ prompt }),
      }
    ),

  openTeamChat: (id: string) =>
    botFetch<BotGroupChat>(`/api/bots/teams/${encodeURIComponent(id)}/open-chat`, {
      method: "POST",
    }),

  listDelegations: () =>
    botFetch<{ delegations: ManagerDelegationRun[] }>("/api/bots/delegations"),

  delegateGoal: (payload: {
    goal: string;
    managerBotId?: string;
    candidateBotIds?: string[];
    addToKanban?: boolean;
  }) =>
    botFetch<ManagerDelegationRun>("/api/bots/delegate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteDelegation: (id: string) =>
    botFetch<{ success: boolean }>(`/api/bots/delegations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  createRoutine: (payload: {
    name: string;
    botId: string;
    prompt: string;
    intervalMinutes: number;
    enabled: boolean;
    handoffBotId?: string;
    accumulateMemory: boolean;
  }) =>
    botFetch<BotRoutine>("/api/bots/routines", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateRoutine: (id: string, patch: Partial<BotRoutine>) =>
    botFetch<BotRoutine>(`/api/bots/routines/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  deleteRoutine: (id: string) =>
    botFetch<{ success: boolean }>(`/api/bots/routines/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  runRoutineNow: (id: string) =>
    botFetch<BotRoutine>(`/api/bots/routines/${encodeURIComponent(id)}/run`, {
      method: "POST",
    }),

  getKanbanTaskDetail: (id: string) =>
    botFetch<KanbanTaskDetail>(`/api/bots/kanban/${encodeURIComponent(id)}`),

  createKanbanTask: (payload: {
    title: string;
    goal: string;
    assignedBotId?: string;
    column?: Exclude<KanbanColumn, "running">;
  }) =>
    botFetch<BotKanbanItem>("/api/bots/kanban", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  moveKanbanTask: (id: string, column: Exclude<KanbanColumn, "running">, assignedBotId?: string) =>
    botFetch<BotKanbanItem>(`/api/bots/kanban/${encodeURIComponent(id)}/move`, {
      method: "PATCH",
      body: JSON.stringify({ column, assignedBotId }),
    }),

  deleteKanbanTask: (id: string) =>
    botFetch<{ success: boolean; id: string }>(`/api/bots/kanban/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  dispatchKanban: (taskId?: string) =>
    botFetch<{ dispatched: boolean; item?: BotKanbanItem; message: string; kanban: BotKanbanItem[] }>(
      "/api/bots/kanban/dispatch",
      {
        method: "POST",
        body: JSON.stringify(taskId ? { taskId } : {}),
      }
    ),

  registerOAuthClient: (payload: { client_name: string; redirect_uris: string[]; scope?: string }) =>
    botFetch<any>("/api/mcp/oauth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  approveOAuthClient: (clientId: string) =>
    botFetch<any>(`/api/mcp/oauth/clients/${encodeURIComponent(clientId)}/approve`, {
      method: "POST",
    }),

  revokeOAuthClient: (clientId: string) =>
    botFetch<any>(`/api/mcp/oauth/clients/${encodeURIComponent(clientId)}/revoke`, {
      method: "POST",
    }),

  oauthDiscovery: () => botFetch<any>("/api/mcp/oauth/discovery"),

  listBrain: (q?: string) =>
    botFetch<{ entries: BrainEntry[]; settings: BrainSettings }>(
      `/api/bots/brain${q ? `?q=${encodeURIComponent(q)}` : ""}`
    ),

  addBrainEntry: (payload: {
    title: string;
    content: string;
    category?: BrainEntryCategory;
    tags?: string[] | string;
    pinned?: boolean;
  }) =>
    botFetch<BrainEntry>("/api/bots/brain", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateBrainEntry: (
    id: string,
    patch: Partial<{
      title: string;
      content: string;
      category: BrainEntryCategory;
      tags: string[] | string;
      pinned: boolean;
    }>
  ) =>
    botFetch<BrainEntry>(`/api/bots/brain/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  deleteBrainEntry: (id: string) =>
    botFetch<{ success: boolean }>(`/api/bots/brain/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  updateBrainSettings: (patch: Partial<BrainSettings>) =>
    botFetch<BrainSettings>("/api/bots/brain/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  testMcpLocal: (rpcBody: { jsonrpc: "2.0"; id: number; method: string; params?: Record<string, unknown> }) =>
    botFetch<any>("/api/mcp/local-test", {
      method: "POST",
      body: JSON.stringify(rpcBody),
    }),

  getOfficeEvents: (since?: number) =>
    botFetch<{ events: OfficeEvent[] }>(
      `/api/bots/office/events${since !== undefined ? `?since=${encodeURIComponent(String(since))}` : ""}`
    ),

  setOfficePaused: (paused: boolean) =>
    botFetch<OfficeRuntimeState>("/api/bots/office/pause", {
      method: "POST",
      body: JSON.stringify({ paused }),
    }),

  getJanitorReport: () =>
    botFetch<{ report: JanitorBotReport[] }>("/api/bots/office/janitor"),

  sweepJanitor: (botId?: string) =>
    botFetch<{ removed: Array<{ botId: string; removed: string[] }>; report: JanitorBotReport[] }>(
      "/api/bots/office/janitor/sweep",
      { method: "POST", body: JSON.stringify(botId ? { botId } : {}) }
    ),

  saveOfficeLayout: (payload: {
    id?: string;
    name?: string;
    theme?: OfficeThemeId;
    pods?: OfficePodLayout[];
    activateOnly?: boolean;
  }) =>
    botFetch<OfficeRuntimeState>("/api/bots/office/layouts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteOfficeLayout: (id: string) =>
    botFetch<OfficeRuntimeState>(`/api/bots/office/layouts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  resetOfficeLayout: () =>
    botFetch<OfficeRuntimeState>("/api/bots/office/layouts/reset", { method: "POST" }),

  finchStatus: () => botFetch<FinchConnectionStatus>("/api/finch/status"),

  finchAuthUrl: () => botFetch<{ url: string }>("/api/finch/auth/url"),

  finchConnectBearer: (token: string) =>
    botFetch<FinchConnectionStatus>("/api/finch/auth/token", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),

  finchDisconnect: () =>
    botFetch<FinchConnectionStatus>("/api/finch/auth/disconnect", { method: "POST" }),

  finchRefreshMcp: () =>
    botFetch<FinchConnectionStatus>("/api/finch/mcp/refresh", { method: "POST" }),

  finchCallTool: (toolName: string, args?: Record<string, unknown>, confirmSpendOrWrite?: boolean) =>
    botFetch<{
      status: "ok" | "approval_queued";
      result?: any;
      approvalId?: string;
      summary: string;
    }>("/api/finch/mcp/call", {
      method: "POST",
      body: JSON.stringify({ toolName, args: args || {}, confirmSpendOrWrite: Boolean(confirmSpendOrWrite) }),
    }),

  finchMarketSearch: (params: {
    kind?: FinchMarketKind;
    q?: string;
    category?: string;
    price?: "any" | "free" | "paid";
    sort?: "relevance" | "recent" | "price";
    cursor?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.kind) qs.set("kind", params.kind);
    if (params.q) qs.set("q", params.q);
    if (params.category) qs.set("category", params.category);
    if (params.price) qs.set("price", params.price);
    if (params.sort) qs.set("sort", params.sort);
    if (params.cursor) qs.set("cursor", params.cursor);
    return botFetch<{ items: FinchMarketItem[]; nextCursor?: string | null }>(
      `/api/finch/market/search?${qs.toString()}`
    );
  },

  finchAgentCatalog: (q?: string) =>
    botFetch<{ items: FinchMarketItem[] }>(
      `/api/finch/market/services${q ? `?q=${encodeURIComponent(q)}` : ""}`
    ),

  finchTasks: (q?: string) =>
    botFetch<{ items: FinchTaskItem[] }>(
      `/api/finch/market/tasks${q ? `?q=${encodeURIComponent(q)}` : ""}`
    ),

  finchImportSkill: (payload: {
    id?: string;
    slug?: string;
    name: string;
    summary: string;
    category?: string;
    priceDisplay?: string;
    url?: string;
  }) =>
    botFetch<{ skill: BotSkillManifest }>("/api/finch/skills/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  finchAdoptTask: (payload: {
    taskId?: string;
    title: string;
    description: string;
    rewardAmount?: string;
    rewardCurrency?: string;
    url?: string;
    delegateToManager?: boolean;
  }) =>
    botFetch<FinchAdoptTaskResult>("/api/finch/tasks/adopt", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
