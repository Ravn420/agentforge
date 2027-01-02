export type BotPlatform = "web" | "mcp" | "cli" | "routines" | "group_chat";

export type ApprovalStatus = "pending" | "approved" | "denied";

export type KanbanColumn = "backlog" | "queued" | "running" | "approval" | "done";

export type BrainEntryCategory = "fact" | "decision" | "preference" | "procedure" | "context";

export interface BrainEntry {
  id: string;
  title: string;
  content: string;
  category: BrainEntryCategory;
  tags: string[];
  authorId: string;
  authorName: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BrainSettings {
  enabled: boolean;
  requireApprovalForBotWrites: boolean;
  blockSecrets: boolean;
  maxInjectedEntries: number;
}

export interface BotWorkspaceFileMeta {
  path: string;
  size: number;
  updatedAt: string;
  residual: boolean;
}

export type BotStatus = "active" | "paused";

export type BotVerbosity = "concise" | "balanced" | "detailed";

export type BotOutputFormat = "auto" | "markdown" | "bullets" | "json" | "prose";

export interface BotIdentity {
  handle: string;
  accentColor: string;
  tagline: string;
  version: string;
  owner: string;
  voiceTone: string;
  verbosity: BotVerbosity;
  outputFormat: BotOutputFormat;
  principles: string[];
  boundaries: string[];
  handoffs: string[];
}

export interface BotEvalCase {
  id: string;
  prompt: string;
  expectedContains?: string;
  lastPassed?: boolean;
  lastReplyPreview?: string;
  lastRunAt?: string;
}

export interface BotRunTrace {
  id: string;
  origin: string;
  modelUsed: string;
  durationMs: number;
  status: "ok" | "approval_pending" | "fallback" | "error";
  toolUsed?: string;
  timestamp: string;
  summary: string;
}

export interface BotAgentCard {
  schemaVersion: string;
  id: string;
  handle: string;
  name: string;
  emoji: string;
  role: string;
  version: string;
  status: BotStatus;
  owner: string;
  description: string;
  tagline: string;
  accentColor: string;
  capabilities: {
    skills: string[];
    tools: string[];
    toolsMode: "all" | "restricted";
    platforms: BotPlatform[];
    isManager: boolean;
    streaming: boolean;
  };
  persona: {
    voiceTone: string;
    verbosity: BotVerbosity;
    outputFormat: BotOutputFormat;
    principles: string[];
    boundaries: string[];
    handoffs: string[];
  };
  governance: {
    requireApproval: boolean;
    maxTurns: number;
    maxContextTokens: number;
    maxRunsPerHour: number;
    timeoutSeconds: number;
    maxOutputChars: number;
    fallbackModel?: string;
  };
  endpoints: {
    ask: string;
    agentCard: string;
    mcp: string;
  };
}

export interface BotProfile {
  id: string;
  name: string;
  emoji: string;
  role: string;
  description: string;
  systemPrompt: string;
  model: string;
  fallbackModel?: string;
  temperature?: number;
  status?: BotStatus;
  identity?: BotIdentity;
  memory: string[];
  enabledSkills: string[];
  enabledTools?: string[];
  platforms: BotPlatform[];
  requireApproval: boolean;
  maxTurns: number;
  maxContextTokens: number;
  maxRunsPerHour?: number;
  timeoutSeconds?: number;
  maxOutputChars?: number;
  evalCases?: BotEvalCase[];
  recentRuns?: BotRunTrace[];
  createdAt: string;
  updatedAt: string;
  lastActiveAt?: string;
  runCount: number;
  isManager?: boolean;
}

export interface BotSkillManifest {
  id: string;
  name: string;
  description: string;
  version: string;
  platforms: BotPlatform[];
  tools: string[];
  body: string;
  sourcePath: string;
  updatedAt: string;
}

export interface BotToolParameter {
  type: "string" | "number" | "boolean" | "object";
  description: string;
  required?: boolean;
}

export interface BotToolMeta {
  id: string;
  name: string;
  description: string;
  platforms: BotPlatform[];
  requireApproval: boolean;
  parameters: Record<string, BotToolParameter>;
  registeredAt: string;
}

export interface ApprovalRequest {
  id: string;
  botId: string;
  botName: string;
  toolId: string;
  toolName: string;
  origin: string;
  summary: string;
  args: Record<string, unknown>;
  status: ApprovalStatus;
  createdAt: string;
  decidedAt?: string;
  decisionNote?: string;
  executionResult?: string;
}

export interface ApprovalPolicy {
  requireApprovalDefault: boolean;
  alwaysApproveTools: string[];
  alwaysDenyTools: string[];
}

export interface BotGroupMessage {
  id: string;
  role: "user" | "bot" | "system";
  senderId: string;
  senderName: string;
  senderEmoji: string;
  content: string;
  turnOrigin: string;
  timestamp: string;
  modelUsed?: string;
  approvalId?: string;
  toolInvoked?: string;
}

export interface BotGroupChat {
  id: string;
  title: string;
  botIds: string[];
  messages: BotGroupMessage[];
  status: "idle" | "running";
  createdAt: string;
  updatedAt: string;
}

export interface BotRoutine {
  id: string;
  name: string;
  botId: string;
  prompt: string;
  intervalMinutes: number;
  enabled: boolean;
  handoffBotId?: string;
  accumulateMemory: boolean;
  lastRunAt?: string;
  nextRunAt: string;
  lastSummary?: string;
  lastStatus?: "ok" | "approval_pending" | "error";
  runCount: number;
  createdAt: string;
}

export interface BotKanbanItem {
  id: string;
  title: string;
  goal: string;
  column: KanbanColumn;
  rawStatus: string;
  assignedBotId?: string;
  source: "carnival" | "bot";
  when?: string;
  lastOutput?: string;
  errorMessage?: string;
  updatedAt: string;
  createdAt: string;
  approvalId?: string;
}

export interface KanbanStepRecord {
  id: string;
  task_id: string;
  order_index: number;
  title: string;
  description?: string;
  status: "pending" | "running" | "done" | "failed" | "skipped";
  output?: string;
  retry_count: number;
  started_at?: string;
  completed_at?: string;
}

export interface KanbanMessageRecord {
  id: string;
  task_id: string;
  role: "user" | "agent" | "system";
  content: string;
  created_at: string;
}

export interface KanbanDeliverableRecord {
  id: string;
  task_id: string;
  name: string;
  file_type: string;
  content?: string;
  storage_url?: string;
  size_bytes?: number;
  created_at: string;
}

export interface KanbanTaskDetail {
  item: BotKanbanItem;
  steps: KanbanStepRecord[];
  messages: KanbanMessageRecord[];
  deliverables: KanbanDeliverableRecord[];
  approval: ApprovalRequest | null;
  delegation: {
    runId: string;
    goal: string;
    managerBotName: string;
    managerBotEmoji: string;
    planSummary: string;
    runStatus: ManagerDelegationStatus;
    subtask: DelegatedSubtask;
  } | null;
  events: OfficeEvent[];
  liveEvents?: TaskLiveEvent[];
  liveStatus?: string;
}

export interface McpStartupCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface OAuthClientSummary {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  scope: string;
  status: "pending_owner_approval" | "approved" | "revoked";
  createdAt: string;
  approvedAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
  tokenCount: number;
}

export interface McpGatewayLimits {
  maxPromptChars: number;
  maxOutputChars: number;
  maxTurns: number;
  timeoutMs: number;
  maxPayloadBytes: number;
  rateLimitPerMinute: number;
  maxConcurrent: number;
}

export interface McpGatewayStatus {
  healthy: boolean;
  failClosed: boolean;
  activeConcurrent: number;
  totalCalls: number;
  lastCallAt?: string;
  endpointPath: string;
  discoveryPath: string;
  startupChecks: McpStartupCheck[];
  limits: McpGatewayLimits;
  clients: OAuthClientSummary[];
  tools: Array<{ name: string; description: string }>;
}

export type TaskLiveEventKind =
  | "status"
  | "thinking"
  | "tool_call"
  | "tool_result"
  | "memory"
  | "approval"
  | "fallback"
  | "error"
  | "done";

export interface TaskLiveEvent {
  id: string;
  turnIndex: number;
  kind: TaskLiveEventKind;
  title: string;
  detail?: string;
  status: "running" | "done" | "pending" | "error";
  toolId?: string;
  argsPreview?: string;
  timestamp: string;
  durationMs?: number;
}

export interface LinkPreviewMeta {
  url: string;
  domain: string;
  title: string;
  description?: string;
  siteName?: string;
}

export interface BotRunResult {
  reply: string;
  modelUsed: string;
  apiMode: string;
  turnOrigin: string;
  toolUsed?: string;
  toolResult?: string;
  approvalRequest?: ApprovalRequest;
  memoryUpdated?: boolean;
  durationMs: number;
  thinking?: string;
  liveEvents?: TaskLiveEvent[];
}

export type OfficeEventKind =
  | "run_start"
  | "tool_call"
  | "brain_read"
  | "brain_write_pending"
  | "approval_created"
  | "approval_decided"
  | "handoff"
  | "kanban_moved"
  | "skill_fork"
  | "cleanup_completed"
  | "office_paused"
  | "run_done"
  | "error"
  | "snapshot_dirty";

export type OfficeZoneId =
  | "desks"
  | "kanban"
  | "standup"
  | "brain"
  | "approvals"
  | "mcp"
  | "gym"
  | "janitor"
  | "coffee";

export interface OfficeEvent {
  id: string;
  seq: number;
  timestamp: string;
  kind: OfficeEventKind;
  botId?: string;
  targetBotId?: string;
  zone?: OfficeZoneId;
  summary: string;
  botStates?: Record<string, string>;
}

export type OfficeThemeId = "oak" | "slate" | "sand";

export interface OfficePodLayout {
  index: number;
  x: number;
  z: number;
  rotY: number;
}

export interface OfficeLayoutPreset {
  id: string;
  name: string;
  theme: OfficeThemeId;
  pods: OfficePodLayout[];
  updatedAt: string;
}

export interface OfficeRuntimeState {
  paused: boolean;
  activeLayoutId: string;
  layouts: OfficeLayoutPreset[];
}

export interface JanitorBotReport {
  botId: string;
  botName: string;
  totalFiles: number;
  residualFiles: string[];
  residualBytes: number;
}

export type BotTeamMode = "sequential" | "roundtable";

export interface BotTeamMember {
  botId: string;
  role: string;
}

export interface BotTeamRunStep {
  botId: string;
  botName: string;
  botEmoji: string;
  teamRole: string;
  output: string;
  modelUsed?: string;
  durationMs?: number;
  toolUsed?: string;
  approvalId?: string;
  isSynthesis?: boolean;
  error?: string;
}

export interface BotTeamRunRecord {
  id: string;
  prompt: string;
  status: "ok" | "approval_pending" | "error";
  steps: BotTeamRunStep[];
  finalOutput: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
}

export interface BotTeam {
  id: string;
  name: string;
  emoji: string;
  taskFocus: string;
  missionPrompt: string;
  mode: BotTeamMode;
  leadBotId: string;
  members: BotTeamMember[];
  allowedTools?: string[];
  status: "idle" | "running";
  runCount: number;
  lastRunAt?: string;
  lastStatus?: "ok" | "approval_pending" | "error";
  lastSummary?: string;
  runHistory: BotTeamRunRecord[];
  createdAt: string;
  updatedAt: string;
}

export type DelegatedSubtaskStatus =
  | "pending"
  | "running"
  | "done"
  | "approval_pending"
  | "error"
  | "skipped";

export interface DelegatedSubtask {
  id: string;
  title: string;
  instructions: string;
  assignedBotId: string;
  assignedBotName: string;
  assignedBotEmoji: string;
  assignedBotRole: string;
  dependsOn: string[];
  reason: string;
  kanbanTaskId?: string;
  status: DelegatedSubtaskStatus;
  output?: string;
  modelUsed?: string;
  durationMs?: number;
  toolUsed?: string;
  approvalId?: string;
  error?: string;
}

export type ManagerDelegationStatus =
  | "planning"
  | "delegating"
  | "synthesizing"
  | "completed"
  | "approval_pending"
  | "error";

export interface ManagerDelegationRun {
  id: string;
  managerBotId: string;
  managerBotName: string;
  managerBotEmoji: string;
  goal: string;
  planSummary: string;
  status: ManagerDelegationStatus;
  subtasks: DelegatedSubtask[];
  finalSummary: string;
  addToKanban: boolean;
  modelUsed?: string;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  error?: string;
}

export type ExternalAgentType = "manus" | "grok" | "openai" | "anthropic" | "gemini" | "deepseek" | "mistral" | "a2a";

export type ExternalAgentTaskStatus = "queued" | "running" | "needs_input" | "completed" | "failed";

export interface ExternalAgentMessage {
  id: string;
  role: "user" | "agent" | "system";
  content: string;
  timestamp: string;
}

export interface ExternalAgentArtifact {
  id: string;
  name: string;
  type: string;
  url?: string;
  content?: string;
  size?: number;
}

export interface ExternalAgentTaskRecord {
  id: string;
  agentType: ExternalAgentType;
  externalTaskId: string;
  title: string;
  prompt: string;
  status: ExternalAgentTaskStatus;
  currentQuestion?: string;
  endpointUrl?: string;
  messages: ExternalAgentMessage[];
  artifacts: ExternalAgentArtifact[];
  createdAt: string;
  updatedAt: string;
}

export interface ExternalAgentConfig {
  manusApiKeyMasked?: string;
  manusEnabled: boolean;
  grokApiKeyMasked?: string;
  grokEnabled: boolean;
  openaiApiKeyMasked?: string;
  openaiEnabled: boolean;
  anthropicApiKeyMasked?: string;
  anthropicEnabled: boolean;
  geminiApiKeyMasked?: string;
  geminiEnabled: boolean;
  deepseekApiKeyMasked?: string;
  deepseekEnabled: boolean;
  mistralApiKeyMasked?: string;
  mistralEnabled: boolean;
  a2aEnabled: boolean;
}

export interface BotsSnapshot {
  bots: BotProfile[];
  teams: BotTeam[];
  delegations: ManagerDelegationRun[];
  skills: BotSkillManifest[];
  tools: BotToolMeta[];
  approvals: ApprovalRequest[];
  approvalPolicy: ApprovalPolicy;
  groupChats: BotGroupChat[];
  routines: BotRoutine[];
  kanban: BotKanbanItem[];
  brain: BrainEntry[];
  brainSettings: BrainSettings;
  office: OfficeRuntimeState;
  officeEvents: OfficeEvent[];
  mcpStatus: McpGatewayStatus;
  externalAgentTasks: ExternalAgentTaskRecord[];
  externalAgentConfig: ExternalAgentConfig;
  runtimeResolverCount: number;
}

export interface BotCapabilityRecommendation {
  domain: string;
  domainLabel: string;
  secondaryDomains: string[];
  emoji: string;
  enabledTools: string[];
  enabledSkills: string[];
  identity: BotIdentity;
  systemPrompt: string;
  description: string;
  reasons: {
    tools: string[];
    skills: string[];
    identity: string;
  };
}

export interface TeamCapabilityRecommendation {
  domain: string;
  domainLabel: string;
  secondaryDomains: string[];
  emoji: string;
  mode: BotTeamMode;
  allowedTools: string[];
  recommendedBotIds: string[];
  recommendedLeadBotId: string;
  memberRoles: Record<string, string>;
  reasons: {
    tools: string[];
    mode: string;
    members: string[];
  };
}
