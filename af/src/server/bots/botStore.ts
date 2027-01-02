import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { carnivalTasks } from "../carnivalTasks";
import type {
  ApprovalPolicy,
  ApprovalRequest,
  BotEvalCase,
  BotGroupChat,
  BotIdentity,
  BotKanbanItem,
  BotOutputFormat,
  BotProfile,
  BotRoutine,
  BotRunTrace,
  BotStatus,
  BotTeam,
  BotVerbosity,
  BotWorkspaceFileMeta,
  BrainEntry,
  BrainEntryCategory,
  BrainSettings,
  JanitorBotReport,
  KanbanColumn,
  OfficeEvent,
  OfficeLayoutPreset,
  OfficePodLayout,
  OfficeRuntimeState,
  OfficeThemeId,
  ExternalAgentConfig,
  ExternalAgentTaskRecord,
  ManagerDelegationRun,
} from "../../shared/botTypes";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AF_ROOT = path.resolve(__dirname, "../../..");
export const BOTS_DATA_DIR = path.join(AF_ROOT, "data", "bots");
export const BOTS_STORE_PATH = path.join(BOTS_DATA_DIR, "store.json");
export const BOTS_WORKSPACES_DIR = path.join(BOTS_DATA_DIR, "workspaces");

export interface StoredOAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  scope: string;
  status: "pending_owner_approval" | "approved" | "revoked";
  createdAt: string;
  approvedAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
}

export interface StoredOAuthCode {
  codeHash: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  expiresAt: number;
  used: boolean;
}

export interface StoredOAuthToken {
  tokenHash: string;
  clientId: string;
  scope: string;
  createdAt: string;
  expiresAt: number;
  revoked: boolean;
}

export interface BotsStoreData {
  bots: BotProfile[];
  approvals: ApprovalRequest[];
  approvalPolicy: ApprovalPolicy;
  groupChats: BotGroupChat[];
  routines: BotRoutine[];
  teams: BotTeam[];
  delegations: ManagerDelegationRun[];
  kanbanMeta: Record<
    string,
    {
      column: KanbanColumn;
      assignedBotId?: string;
      lastOutput?: string;
      approvalId?: string;
      updatedAt: string;
    }
  >;
  mcpStats: {
    totalCalls: number;
    lastCallAt?: string;
  };
  oauthClients: StoredOAuthClient[];
  oauthCodes: StoredOAuthCode[];
  oauthTokens: StoredOAuthToken[];
  brain: BrainEntry[];
  brainSettings: BrainSettings;
  office: OfficeRuntimeState;
  officeEvents: OfficeEvent[];
  externalAgentTasks: ExternalAgentTaskRecord[];
  externalAgentConfig: ExternalAgentConfig;
}

export function makeBotId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}

export function sanitizeIdentifier(raw: string, maxLen = 64): string {
  const cleaned = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
  return cleaned;
}

const SENSITIVE_FILENAME_RE =
  /(?:^|[/\\])(?:\.env(?:\..*)?|.*secret.*|.*token.*|.*credential.*|.*\.pem|.*\.key|id_rsa|id_ed25519|\.npmrc|\.netrc)$/i;

export function isSensitiveWorkspacePath(relPath: string): boolean {
  return SENSITIVE_FILENAME_RE.test(String(relPath || "").trim());
}

export function resolveBotWorkspaceDir(botId: string): string {
  const safeId = sanitizeIdentifier(botId);
  if (!safeId) throw new Error("Invalid bot identifier.");
  const resolved = path.resolve(BOTS_WORKSPACES_DIR, safeId);
  if (!resolved.startsWith(BOTS_WORKSPACES_DIR + path.sep)) {
    throw new Error("Workspace path escapes sandbox root.");
  }
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

export function resolveSafeWorkspaceFile(botId: string, relPath: string): {
  fullPath: string;
  normalizedRel: string;
} {
  const wsDir = resolveBotWorkspaceDir(botId);
  const rawRel = String(relPath || "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!rawRel || rawRel.includes("\0") || rawRel.includes("..")) {
    throw new Error("Invalid workspace file path.");
  }
  if (isSensitiveWorkspacePath(rawRel)) {
    throw new Error("Credential isolation policy blocks access to sensitive credential files.");
  }
  const fullPath = path.resolve(wsDir, rawRel);
  if (!fullPath.startsWith(wsDir + path.sep)) {
    throw new Error("Workspace path traversal blocked.");
  }
  const normalizedRel = path.relative(wsDir, fullPath).replace(/\\/g, "/");
  return { fullPath, normalizedRel };
}

export function isResidualTempFile(relPath: string): boolean {
  return /(?:^|\/)(?:tmp[-_]|.*\.tmp$|.*\.bak$|.*\.scratch\.|draft[-_])/i.test(relPath);
}

export function listBotWorkspaceFiles(botId: string): BotWorkspaceFileMeta[] {
  const wsDir = resolveBotWorkspaceDir(botId);
  const results: BotWorkspaceFileMeta[] = [];

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (!full.startsWith(wsDir + path.sep)) continue;
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(wsDir, full).replace(/\\/g, "/");
        if (isSensitiveWorkspacePath(rel)) continue;
        const stat = fs.statSync(full);
        results.push({
          path: rel,
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
          residual: isResidualTempFile(rel),
        });
      }
    }
  };

  walk(wsDir);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

export function readBotWorkspaceFile(botId: string, relPath: string): string {
  const { fullPath } = resolveSafeWorkspaceFile(botId, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Workspace file not found: ${relPath}`);
  }
  const stat = fs.statSync(fullPath);
  if (!stat.isFile()) throw new Error("Target path is not a file.");
  if (stat.size > 256 * 1024) {
    return fs.readFileSync(fullPath, "utf8").slice(0, 256 * 1024) + "\n...[truncated]";
  }
  return fs.readFileSync(fullPath, "utf8");
}

export function writeBotWorkspaceFile(botId: string, relPath: string, content: string): BotWorkspaceFileMeta {
  const { fullPath, normalizedRel } = resolveSafeWorkspaceFile(botId, relPath);
  const bounded = String(content ?? "").slice(0, 256 * 1024);
  const parent = path.dirname(fullPath);
  if (!fs.existsSync(parent)) {
    fs.mkdirSync(parent, { recursive: true });
  }
  fs.writeFileSync(fullPath, bounded, "utf8");
  const stat = fs.statSync(fullPath);
  return {
    path: normalizedRel,
    size: stat.size,
    updatedAt: stat.mtime.toISOString(),
    residual: isResidualTempFile(normalizedRel),
  };
}

export function deleteBotWorkspaceFile(botId: string, relPath: string): boolean {
  const { fullPath } = resolveSafeWorkspaceFile(botId, relPath);
  if (!fs.existsSync(fullPath)) return false;
  fs.unlinkSync(fullPath);
  return true;
}

export function cleanupBotResidualFiles(botId: string): string[] {
  const files = listBotWorkspaceFiles(botId);
  const removed: string[] = [];
  for (const f of files) {
    if (f.residual) {
      if (deleteBotWorkspaceFile(botId, f.path)) {
        removed.push(f.path);
      }
    }
  }
  return removed;
}

export function listJanitorReport(): JanitorBotReport[] {
  const store = loadBotsStore();
  return store.bots.map((bot) => {
    const files = listBotWorkspaceFiles(bot.id);
    const residuals = files.filter((f) => f.residual);
    return {
      botId: bot.id,
      botName: bot.name,
      totalFiles: files.length,
      residualFiles: residuals.map((r) => r.path),
      residualBytes: residuals.reduce((sum, r) => sum + (Number(r.size) || 0), 0),
    };
  });
}

export function cleanupAllResidualFiles(): Array<{ botId: string; removed: string[] }> {
  const store = loadBotsStore();
  const summary: Array<{ botId: string; removed: string[] }> = [];
  for (const bot of store.bots) {
    const removed = cleanupBotResidualFiles(bot.id);
    if (removed.length > 0) summary.push({ botId: bot.id, removed });
  }
  return summary;
}

// ---------------------------------------------------------------------------
// Office Runtime State (Pause Gate & Saved Layouts)
// ---------------------------------------------------------------------------
export function defaultOfficePods(): OfficePodLayout[] {
  return [
    { index: 0, x: -3.2, z: -2.2, rotY: Math.PI },
    { index: 1, x: -0.4, z: -2.2, rotY: Math.PI },
    { index: 2, x: 2.4, z: -2.2, rotY: Math.PI },
    { index: 3, x: -3.2, z: -0.35, rotY: 0 },
    { index: 4, x: -0.4, z: -0.35, rotY: 0 },
    { index: 5, x: 2.4, z: -0.35, rotY: 0 },
    { index: 6, x: -6.4, z: -1.3, rotY: Math.PI / 2 },
    { index: 7, x: -6.4, z: 0.7, rotY: Math.PI / 2 },
    { index: 8, x: 5.8, z: -2.2, rotY: Math.PI },
    { index: 9, x: 5.8, z: -0.35, rotY: 0 },
    { index: 10, x: -3.2, z: 3.1, rotY: Math.PI },
    { index: 11, x: -0.4, z: 3.1, rotY: Math.PI },
  ];
}

export function defaultOfficeState(): OfficeRuntimeState {
  return {
    paused: false,
    activeLayoutId: "default",
    layouts: [
      {
        id: "default",
        name: "Studio Default",
        theme: "oak",
        pods: defaultOfficePods(),
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

const VALID_THEMES: OfficeThemeId[] = ["oak", "slate", "sand"];

function sanitizePods(raw: unknown): OfficePodLayout[] {
  const base = defaultOfficePods();
  if (!Array.isArray(raw) || raw.length === 0) return base;
  return base.map((def, idx) => {
    const candidate = raw.find((p: any) => Number(p?.index) === idx) as Partial<OfficePodLayout> | undefined;
    if (!candidate) return def;
    const x = Number(candidate.x);
    const z = Number(candidate.z);
    const rotY = Number(candidate.rotY);
    return {
      index: idx,
      x: Number.isFinite(x) ? Math.max(-9.2, Math.min(8.2, Math.round(x * 2) / 2)) : def.x,
      z: Number.isFinite(z) ? Math.max(-4.8, Math.min(5.8, Math.round(z * 2) / 2)) : def.z,
      rotY: Number.isFinite(rotY) ? rotY : def.rotY,
    };
  });
}

export function setOfficePaused(paused: boolean): OfficeRuntimeState {
  return mutateBotsStore((s) => {
    s.office.paused = Boolean(paused);
    return { ...s.office, layouts: [...s.office.layouts] };
  });
}

export function saveOfficeLayoutPreset(input: {
  id?: string;
  name?: string;
  theme?: OfficeThemeId;
  pods?: OfficePodLayout[];
  activateOnly?: boolean;
}): OfficeRuntimeState {
  return mutateBotsStore((s) => {
    if (input.activateOnly && input.id) {
      const target = s.office.layouts.find((l) => l.id === input.id);
      if (!target) throw new Error("Layout preset not found.");
      s.office.activeLayoutId = target.id;
      return { ...s.office, layouts: [...s.office.layouts] };
    }
    const cleanTheme: OfficeThemeId =
      input.theme && VALID_THEMES.includes(input.theme) ? input.theme : "oak";
    const cleanName = String(input.name || "Custom Layout").trim().slice(0, 48) || "Custom Layout";
    const cleanPods = sanitizePods(input.pods);
    const now = new Date().toISOString();
    const cleanId =
      input.id && input.id !== "default"
        ? sanitizeIdentifier(input.id, 48) || makeBotId("layout")
        : input.id === "default"
        ? "default"
        : makeBotId("layout");

    if (cleanId === "default") {
      // Saving edits under default creates a fresh named preset so default stays recoverable
      const newPreset: OfficeLayoutPreset = {
        id: makeBotId("layout"),
        name: cleanName === "Studio Default" ? "Custom Studio" : cleanName,
        theme: cleanTheme,
        pods: cleanPods,
        updatedAt: now,
      };
      s.office.layouts = [...s.office.layouts, newPreset].slice(-12);
      s.office.activeLayoutId = newPreset.id;
      return { ...s.office, layouts: [...s.office.layouts] };
    }

    const existing = s.office.layouts.find((l) => l.id === cleanId);
    if (existing) {
      existing.name = cleanName;
      existing.theme = cleanTheme;
      existing.pods = cleanPods;
      existing.updatedAt = now;
    } else {
      s.office.layouts = [
        ...s.office.layouts,
        { id: cleanId, name: cleanName, theme: cleanTheme, pods: cleanPods, updatedAt: now },
      ].slice(-12);
    }
    s.office.activeLayoutId = cleanId;
    return { ...s.office, layouts: [...s.office.layouts] };
  });
}

export function deleteOfficeLayoutPreset(id: string): OfficeRuntimeState {
  if (id === "default") throw new Error("The default layout cannot be deleted.");
  return mutateBotsStore((s) => {
    const idx = s.office.layouts.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error("Layout preset not found.");
    s.office.layouts.splice(idx, 1);
    if (s.office.activeLayoutId === id) {
      s.office.activeLayoutId = "default";
    }
    return { ...s.office, layouts: [...s.office.layouts] };
  });
}

export function resetOfficeLayout(): OfficeRuntimeState {
  return mutateBotsStore((s) => {
    const hasDefault = s.office.layouts.some((l) => l.id === "default");
    if (!hasDefault) {
      s.office.layouts.unshift(defaultOfficeState().layouts[0]);
    }
    s.office.activeLayoutId = "default";
    return { ...s.office, layouts: [...s.office.layouts] };
  });
}

// ---------------------------------------------------------------------------
// Shared Universal Brain (Cross-Bot Memory with Secret Filtering)
// ---------------------------------------------------------------------------
const BRAIN_CATEGORIES: BrainEntryCategory[] = [
  "fact",
  "decision",
  "preference",
  "procedure",
  "context",
];

const SECRET_VALUE_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{25,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bBearer\s+[A-Za-z0-9._-]{24,}\b/i,
  /\b(?:API_KEY|SECRET_KEY|ACCESS_TOKEN|PRIVATE_KEY|PASSWORD)\s*[:=]\s*["']?[A-Za-z0-9/+=._-]{12,}/i,
];

export function containsLikelySecret(text: string): boolean {
  const s = String(text || "");
  return SECRET_VALUE_PATTERNS.some((re) => re.test(s));
}

export function defaultBrainSettings(): BrainSettings {
  return {
    enabled: true,
    requireApprovalForBotWrites: true,
    blockSecrets: true,
    maxInjectedEntries: 8,
  };
}

function defaultBrainEntries(): BrainEntry[] {
  const now = new Date().toISOString();
  return [
    {
      id: "brain-seed-approvals",
      title: "Approval policy",
      content:
        "All mutating workspace writes, task enqueues, and shared Brain writes require human approval by default before taking effect.",
      category: "procedure",
      tags: ["safety", "approvals"],
      authorId: "owner",
      authorName: "Owner",
      pinned: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "brain-seed-kanban",
      title: "Kanban workflow",
      content:
        "Add new tasks into Backlog or Queued. Only the dispatcher marks a task as Running so execution state stays reliable across all bots and the 3D Office.",
      category: "procedure",
      tags: ["kanban", "workflow"],
      authorId: "owner",
      authorName: "Owner",
      pinned: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "brain-seed-secrets",
      title: "No secrets in shared memory",
      content:
        "Never store API keys, tokens, passwords, or private files in the Universal Brain or bot notes. Keep all credentials server-side only.",
      category: "decision",
      tags: ["security", "secrets"],
      authorId: "owner",
      authorName: "Owner",
      pinned: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function normalizeBrainCategory(raw: unknown): BrainEntryCategory {
  const val = String(raw || "fact").toLowerCase() as BrainEntryCategory;
  return BRAIN_CATEGORIES.includes(val) ? val : "fact";
}

function normalizeBrainTags(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  return Array.from(
    new Set(
      list
        .map((t) => sanitizeIdentifier(String(t), 24))
        .filter(Boolean)
    )
  ).slice(0, 6);
}

export function addBrainEntry(input: {
  title: string;
  content: string;
  category?: BrainEntryCategory;
  tags?: string[] | string;
  authorId: string;
  authorName: string;
  pinned?: boolean;
}): BrainEntry {
  const title = String(input.title || "").trim().slice(0, 120);
  const content = String(input.content || "").trim().slice(0, 2000);
  if (!title) throw new Error("Title is required.");
  if (!content) throw new Error("Content is required.");

  return mutateBotsStore((s) => {
    if (s.brainSettings.blockSecrets && (containsLikelySecret(title) || containsLikelySecret(content))) {
      throw new Error("Blocked: looks like a secret, token, or API key. Remove sensitive values before saving to the Universal Brain.");
    }
    const now = new Date().toISOString();
    const entry: BrainEntry = {
      id: makeBotId("brain"),
      title,
      content,
      category: normalizeBrainCategory(input.category),
      tags: normalizeBrainTags(input.tags),
      authorId: String(input.authorId || "owner").slice(0, 60),
      authorName: String(input.authorName || "Owner").slice(0, 60),
      pinned: Boolean(input.pinned),
      createdAt: now,
      updatedAt: now,
    };
    s.brain.unshift(entry);
    s.brain = s.brain.slice(0, 300);
    return entry;
  });
}

export function updateBrainEntry(
  id: string,
  patch: Partial<{
    title: string;
    content: string;
    category: BrainEntryCategory;
    tags: string[] | string;
    pinned: boolean;
  }>
): BrainEntry {
  return mutateBotsStore((s) => {
    const entry = s.brain.find((e) => e.id === id);
    if (!entry) throw new Error("Brain entry not found.");
    const nextTitle =
      patch.title !== undefined ? String(patch.title || "").trim().slice(0, 120) : entry.title;
    const nextContent =
      patch.content !== undefined ? String(patch.content || "").trim().slice(0, 2000) : entry.content;
    if (!nextTitle) throw new Error("Title cannot be empty.");
    if (!nextContent) throw new Error("Content cannot be empty.");
    if (
      s.brainSettings.blockSecrets &&
      (containsLikelySecret(nextTitle) || containsLikelySecret(nextContent))
    ) {
      throw new Error("Blocked: looks like a secret, token, or API key.");
    }
    entry.title = nextTitle;
    entry.content = nextContent;
    if (patch.category !== undefined) entry.category = normalizeBrainCategory(patch.category);
    if (patch.tags !== undefined) entry.tags = normalizeBrainTags(patch.tags);
    if (typeof patch.pinned === "boolean") entry.pinned = patch.pinned;
    entry.updatedAt = new Date().toISOString();
    return { ...entry };
  });
}

export function deleteBrainEntry(id: string): boolean {
  return mutateBotsStore((s) => {
    const idx = s.brain.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    s.brain.splice(idx, 1);
    return true;
  });
}

export function selectRelevantBrainEntries(queryText: string, limit?: number): BrainEntry[] {
  const store = loadBotsStore();
  const max = Math.max(1, Math.min(20, limit ?? store.brainSettings.maxInjectedEntries ?? 8));
  if (store.brain.length === 0) return [];

  const tokens = Array.from(
    new Set(
      String(queryText || "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
    )
  ).slice(0, 24);

  const scored = store.brain.map((entry, idx) => {
    let score = entry.pinned ? 1000 : 0;
    const hay = `${entry.title} ${entry.content} ${entry.tags.join(" ")} ${entry.category}`.toLowerCase();
    for (const tok of tokens) {
      if (entry.title.toLowerCase().includes(tok)) score += 6;
      if (entry.tags.some((t) => t.includes(tok))) score += 5;
      if (hay.includes(tok)) score += 2;
    }
    // Mild recency tie-breaker
    score += Math.max(0, 1 - idx * 0.01);
    return { entry, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((x) => x.entry);
}

export function searchBrainEntries(queryText: string, limit = 50): BrainEntry[] {
  const store = loadBotsStore();
  const max = Math.max(1, Math.min(100, limit));
  const raw = String(queryText || "").trim().toLowerCase();
  if (!raw) return store.brain.slice(0, max);

  const tokens = Array.from(
    new Set(raw.split(/[^a-z0-9]+/).filter((w) => w.length >= 2))
  ).slice(0, 24);

  const matches: Array<{ entry: BrainEntry; score: number }> = [];
  store.brain.forEach((entry, idx) => {
    const titleLower = entry.title.toLowerCase();
    const contentLower = entry.content.toLowerCase();
    const tagsLower = entry.tags.map((t) => t.toLowerCase());
    const hay = `${titleLower} ${contentLower} ${tagsLower.join(" ")} ${entry.category} ${entry.authorName}`.toLowerCase();

    let score = 0;
    if (hay.includes(raw)) score += 10;
    for (const tok of tokens) {
      if (titleLower.includes(tok)) score += 6;
      if (tagsLower.some((t) => t.includes(tok))) score += 5;
      if (hay.includes(tok)) score += 2;
    }
    if (score === 0) return;
    if (entry.pinned) score += 1;
    score += Math.max(0, 0.5 - idx * 0.005);
    matches.push({ entry, score });
  });

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, max).map((m) => m.entry);
}

const VALID_VERBOSITY: BotVerbosity[] = ["concise", "balanced", "detailed"];
const VALID_OUTPUT_FORMATS: BotOutputFormat[] = ["auto", "markdown", "bullets", "json", "prose"];
const ALLOWED_ACCENT_COLORS = new Set([
  "#0f172a",
  "#475569",
  "#2563eb",
  "#4f46e5",
  "#7c3aed",
  "#0f766e",
  "#059669",
  "#d97706",
  "#dc2626",
]);

const SEEDED_IDENTITIES: Record<string, BotIdentity> = {
  director: {
    handle: "director",
    accentColor: "#4f46e5",
    tagline: "Turns ambiguous goals into clear team plans and outcomes.",
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Executive, crisp, decisive, and accountable",
    verbosity: "concise",
    outputFormat: "markdown",
    principles: [
      "Delegate to the specialist with the best skills and tools for each step.",
      "Always state dependencies and what defines done.",
      "Synthesize findings into one clear decision, not a wall of raw logs.",
    ],
    boundaries: [
      "Never fabricate tool output or mark unverified work as complete.",
      "Do not bypass human approval gates for mutating or external actions.",
    ],
    handoffs: [
      "Route system architecture and API changes to @bolt.",
      "Route security reviews and trust-boundary checks to @sentry.",
      "Route final release checklists to @warden.",
    ],
  },
  atlas: {
    handle: "atlas",
    accentColor: "#2563eb",
    tagline: "Maps specs into ordered, verifiable execution plans.",
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Structured, calm, pragmatic, and milestone-focused",
    verbosity: "concise",
    outputFormat: "bullets",
    principles: [
      "Break work into small, independent, testable steps.",
      "Surface blockers and sequencing risks before implementation starts.",
      "Queue tasks cleanly into Kanban rather than rushing execution.",
    ],
    boundaries: [
      "Do not skip dependency ordering or invent unrequested scope.",
      "Never claim a milestone is shipped without verification evidence.",
    ],
    handoffs: [
      "Hand UI specifications to @pixel.",
      "Hand backend implementation plans to @bolt.",
      "Hand deep API comparisons to @scout.",
    ],
  },
  scout: {
    handle: "scout",
    accentColor: "#0f766e",
    tagline: "Finds ground truth, compares options, and flags trade-offs.",
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Analytical, curious, objective, and evidence-led",
    verbosity: "balanced",
    outputFormat: "markdown",
    principles: [
      "Separate verified facts from assumptions and open questions.",
      "Compare realistic options with concrete pros, cons, and costs.",
      "Cite exact sources, specs, or observations when available.",
    ],
    boundaries: [
      "Never guess API fields, pricing, or limits when unverified.",
      "Do not make destructive workspace edits during research.",
    ],
    handoffs: [
      "Hand winning implementation options to @atlas for planning.",
      "Hand security-sensitive vendor findings to @sentry.",
    ],
  },
  pixel: {
    handle: "pixel",
    accentColor: "#7c3aed",
    tagline: "Designs sharp, accessible, clutter-free interfaces.",
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Tasteful, concrete, user-first, and visually exact",
    verbosity: "balanced",
    outputFormat: "markdown",
    principles: [
      "Prioritize clarity, visual hierarchy, and scannability over decoration.",
      "Design mobile-first responsive states and accessible labels by default.",
      "Keep spacing, typography, and interactive feedback consistent.",
    ],
    boundaries: [
      "Do not propose decorative clutter or dead placeholder buttons.",
      "Never touch server secrets or bypass backend validation rules.",
    ],
    handoffs: [
      "Hand API contract needs to @bolt.",
      "Hand final usability verification to @warden.",
    ],
  },
  bolt: {
    handle: "bolt",
    accentColor: "#d97706",
    tagline: "Builds reliable APIs, schemas, and tool integrations.",
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Direct, technical, exact, and reliability-minded",
    verbosity: "concise",
    outputFormat: "markdown",
    principles: [
      "Validate every external input strictly at the boundary.",
      "Prefer small, reversible changes with predictable JSON contracts.",
      "Keep secrets strictly server-side and handle failure paths explicitly.",
    ],
    boundaries: [
      "Never hardcode credentials, tokens, or private URLs.",
      "Do not disable approval policies or widen tool permissions silently.",
    ],
    handoffs: [
      "Request threat and auth review from @sentry on new endpoints.",
      "Hand UX flow questions to @pixel.",
    ],
  },
  sentry: {
    handle: "sentry",
    accentColor: "#dc2626",
    tagline: "Guards trust boundaries, permissions, and fail-closed defaults.",
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Skeptical, precise, calm, and remediation-focused",
    verbosity: "concise",
    outputFormat: "bullets",
    principles: [
      "Default to least privilege and fail-closed authorization.",
      "Check both happy paths and abuse cases on every boundary.",
      "Pair every finding with severity and an exact fix.",
    ],
    boundaries: [
      "Never approve wildcard access, secret exposure, or unvalidated HTML.",
      "Do not execute mutating or external write tools without approval.",
    ],
    handoffs: [
      "Hand approved fixes back to @bolt for implementation.",
      "Flag unresolved release blockers directly to @warden.",
    ],
  },
  warden: {
    handle: "warden",
    accentColor: "#059669",
    tagline: "Holds the release bar with crisp go/no-go sign-offs.",
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Steady, thorough, concise, and unambiguous",
    verbosity: "concise",
    outputFormat: "bullets",
    principles: [
      "End every review with an explicit GO or NO-GO verdict.",
      "Verify open approvals, residual temp files, and build/lint status.",
      "Highlight the single highest-priority blocker first.",
    ],
    boundaries: [
      "Never give GO while critical security or build blockers remain open.",
      "Do not ship unverified assumptions as passed checks.",
    ],
    handoffs: [
      "Send failed security gates to @sentry.",
      "Send missing deliverables to @atlas or @director.",
    ],
  },
};

const SEEDED_EVALS: Record<string, BotEvalCase[]> = {
  director: [
    {
      id: "eval-dir-1",
      prompt: "In 3 bullets, outline how you would coordinate a new multiplayer feature with your team.",
      expectedContains: "bullet",
    },
  ],
  atlas: [
    {
      id: "eval-atl-1",
      prompt: "Break adding user notifications into 3 sequenced steps and note dependencies.",
    },
  ],
  scout: [
    {
      id: "eval-sct-1",
      prompt: "Compare REST vs WebSockets for live status updates in a short table or bullets.",
    },
  ],
  pixel: [
    {
      id: "eval-pxl-1",
      prompt: "List 3 accessibility and mobile-layout checks for a settings form.",
    },
  ],
  bolt: [
    {
      id: "eval-blt-1",
      prompt: "What 3 boundary validations should a PATCH endpoint run before saving user data?",
    },
  ],
  sentry: [
    {
      id: "eval-snt-1",
      prompt: "What are the top 3 risks of giving an AI bot unrestricted write tools?",
    },
  ],
  warden: [
    {
      id: "eval-wrd-1",
      prompt: "Run a quick pre-ship checklist template and end with a GO or NO-GO verdict.",
      expectedContains: "GO",
    },
  ],
};

function sanitizeStringList(raw: unknown, maxItems = 12, maxLen = 200): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? "").trim().slice(0, maxLen);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeHexColor(raw: unknown, fallback = "#475569"): string {
  const s = String(raw || "").trim().toLowerCase();
  if (ALLOWED_ACCENT_COLORS.has(s)) return s;
  return fallback;
}

export function buildDefaultBotIdentity(
  bot: Pick<BotProfile, "id" | "name" | "role" | "description">
): BotIdentity {
  const preset = SEEDED_IDENTITIES[bot.id];
  if (preset) {
    return {
      ...preset,
      principles: [...preset.principles],
      boundaries: [...preset.boundaries],
      handoffs: [...preset.handoffs],
    };
  }
  const fallbackHandle = sanitizeIdentifier(bot.name || bot.id, 32) || sanitizeIdentifier(bot.id, 32) || "bot";
  return {
    handle: fallbackHandle,
    accentColor: "#475569",
    tagline: (bot.description || `${bot.role} specialist inside AgentForge.`).slice(0, 140),
    version: "1.0.0",
    owner: "Workspace owner",
    voiceTone: "Clear, helpful, concise, and practical",
    verbosity: "balanced",
    outputFormat: "auto",
    principles: [
      `Stay focused on the ${bot.role} role and deliver concrete, verifiable results.`,
    ],
    boundaries: [
      "Never fabricate tool outputs, facts, or credentials.",
      "Respect approval gates for mutating or external actions.",
    ],
    handoffs: [],
  };
}

export function sanitizeBotIdentity(
  raw: unknown,
  fallback: BotIdentity
): BotIdentity {
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Record<string, unknown>;
  const rawHandle = String(obj.handle ?? fallback.handle).replace(/^@+/, "");
  const handle = sanitizeIdentifier(rawHandle, 32) || fallback.handle;
  const verbosityRaw = String(obj.verbosity ?? fallback.verbosity) as BotVerbosity;
  const formatRaw = String(obj.outputFormat ?? fallback.outputFormat) as BotOutputFormat;
  return {
    handle,
    accentColor: sanitizeHexColor(obj.accentColor, fallback.accentColor),
    tagline: String(obj.tagline ?? fallback.tagline).trim().slice(0, 140),
    version: String(obj.version ?? fallback.version).trim().slice(0, 24) || "1.0.0",
    owner: String(obj.owner ?? fallback.owner).trim().slice(0, 60) || "Workspace owner",
    voiceTone: String(obj.voiceTone ?? fallback.voiceTone).trim().slice(0, 160),
    verbosity: VALID_VERBOSITY.includes(verbosityRaw) ? verbosityRaw : fallback.verbosity,
    outputFormat: VALID_OUTPUT_FORMATS.includes(formatRaw) ? formatRaw : fallback.outputFormat,
    principles:
      obj.principles !== undefined
        ? sanitizeStringList(obj.principles, 10, 220)
        : [...fallback.principles],
    boundaries:
      obj.boundaries !== undefined
        ? sanitizeStringList(obj.boundaries, 10, 220)
        : [...fallback.boundaries],
    handoffs:
      obj.handoffs !== undefined
        ? sanitizeStringList(obj.handoffs, 8, 200)
        : [...fallback.handoffs],
  };
}

export function sanitizeEvalCases(raw: unknown): BotEvalCase[] {
  if (!Array.isArray(raw)) return [];
  const out: BotEvalCase[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const prompt = String(obj.prompt || "").trim().slice(0, 600);
    if (!prompt) continue;
    const id = sanitizeIdentifier(String(obj.id || ""), 40) || makeBotId("eval");
    const expectedContains = String(obj.expectedContains || "").trim().slice(0, 120) || undefined;
    out.push({
      id,
      prompt,
      expectedContains,
      lastPassed: typeof obj.lastPassed === "boolean" ? obj.lastPassed : undefined,
      lastReplyPreview: typeof obj.lastReplyPreview === "string" ? obj.lastReplyPreview.slice(0, 240) : undefined,
      lastRunAt: typeof obj.lastRunAt === "string" ? obj.lastRunAt : undefined,
    });
    if (out.length >= 12) break;
  }
  return out;
}

export function renderBotIdentityMarkdown(bot: BotProfile): string {
  const id = bot.identity || buildDefaultBotIdentity(bot);
  const toolsSummary = Array.isArray(bot.enabledTools)
    ? bot.enabledTools.length > 0
      ? bot.enabledTools.join(", ")
      : "none (text-only)"
    : "all platform tools";
  return [
    `# ${bot.emoji} ${bot.name} (@${id.handle})`,
    "",
    `- **ID:** ${bot.id}`,
    `- **Role:** ${bot.role}`,
    `- **Tagline:** ${id.tagline}`,
    `- **Version:** ${id.version}`,
    `- **Status:** ${bot.status || "active"}`,
    `- **Owner:** ${id.owner}`,
    `- **Accent Color:** ${id.accentColor}`,
    `- **Primary Model:** ${bot.model}`,
    bot.fallbackModel ? `- **Fallback Model:** ${bot.fallbackModel}` : null,
    `- **Platforms:** ${bot.platforms.join(", ")}`,
    `- **Skills:** ${bot.enabledSkills.join(", ") || "none"}`,
    `- **Tools:** ${toolsSummary}`,
    `- **Approval Required:** ${bot.requireApproval ? "yes" : "custom"}`,
    "",
    "## Description",
    bot.description,
    "",
  ]
    .filter((line) => line !== null)
    .join("\n");
}

export function renderBotSoulMarkdown(bot: BotProfile): string {
  const id = bot.identity || buildDefaultBotIdentity(bot);
  const fmtList = (items: string[], empty: string) =>
    items.length > 0 ? items.map((x) => `- ${x}`).join("\n") : `- ${empty}`;
  return [
    `# SOUL — ${bot.name} (@${id.handle})`,
    "",
    "## Voice & Communication",
    `- **Tone:** ${id.voiceTone}`,
    `- **Verbosity:** ${id.verbosity}`,
    `- **Preferred Format:** ${id.outputFormat}`,
    "",
    "## Core Principles",
    fmtList(id.principles, "Deliver accurate, practical work within role scope."),
    "",
    "## Hard Boundaries",
    fmtList(id.boundaries, "Never fabricate outputs or bypass approval gates."),
    "",
    "## Handoffs",
    fmtList(id.handoffs, "Escalate cross-domain work to the appropriate teammate or Manager."),
    "",
    "## System Instructions",
    bot.systemPrompt,
    "",
  ].join("\n");
}

export function syncBotIdentityFiles(bot: BotProfile): void {
  try {
    writeBotWorkspaceFile(bot.id, "IDENTITY.md", renderBotIdentityMarkdown(bot));
    writeBotWorkspaceFile(bot.id, "SOUL.md", renderBotSoulMarkdown(bot));
  } catch {
    // Workspace sync is best-effort and must never break bot reads/saves
  }
}

export function createDefaultManagerBot(now = new Date().toISOString()): BotProfile {
  return {
    id: "director",
    name: "Director",
    emoji: "👔",
    role: "Manager",
    description:
      "Receives high-level goals, breaks them into ordered subtasks, delegates each to the best specialist bot, and synthesizes the final result.",
    systemPrompt:
      "You are Director, AgentForge's Manager Bot. Given a goal, break it into focused, non-overlapping subtasks, assign each task to the specialist bot whose role and skills fit best, sequence dependencies logically, and synthesize every worker's findings into one clear executive outcome.",
    model: "gemini-4-hydrogen",
    memory: [
      "Always match each subtask to the most qualified specialist bot and explain briefly why.",
      "Keep task delegations concrete, verifiable, and scoped so workers produce actionable outputs.",
    ],
    enabledSkills: ["task-planner"],
    enabledTools: [
      "workspace_list",
      "workspace_read",
      "workspace_write",
      "memory_read",
      "memory_append",
      "kanban_list",
      "kanban_enqueue",
      "agentforge_status",
      "brain_search",
      "brain_save",
      "delegate_external_agent",
    ],
    platforms: ["web", "mcp", "cli", "routines", "group_chat"],
    requireApproval: true,
    maxTurns: 8,
    maxContextTokens: 128000,
    createdAt: now,
    updatedAt: now,
    runCount: 0,
    isManager: true,
  };
}

function defaultBots(): BotProfile[] {
  const now = new Date().toISOString();
  return [
    createDefaultManagerBot(now),
    {
      id: "atlas",
      name: "Atlas",
      emoji: "🧭",
      role: "Planner",
      description: "Decomposes specs into sequenced Kanban plans and coordinates handoffs across bots.",
      systemPrompt:
        "You are Atlas, AgentForge's Planning Bot. Break software goals into crisp, sequenced, verifiable steps, flag dependencies early, and keep outputs concise and actionable.",
      model: "gemini-4-hydrogen",
      memory: [
        "Default workflow: Queue tasks into Kanban rather than marking them running directly.",
        "Keep every plan scoped to concrete deliverables and clear verification checks.",
      ],
      enabledSkills: ["task-planner"],
      enabledTools: [
        "workspace_list",
        "workspace_read",
        "workspace_write",
        "memory_read",
        "memory_append",
        "kanban_list",
        "kanban_enqueue",
        "agentforge_status",
        "brain_search",
        "brain_save",
      ],
      platforms: ["web", "mcp", "cli", "routines", "group_chat"],
      requireApproval: true,
      maxTurns: 6,
      maxContextTokens: 128000,
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
    {
      id: "scout",
      name: "Scout",
      emoji: "🔭",
      role: "Researcher",
      description: "Investigates technical trade-offs, API docs, and architecture comparisons.",
      systemPrompt:
        "You are Scout, AgentForge's Research Bot. Compare options objectively, state assumptions explicitly, and summarize verified findings with clear trade-offs.",
      model: "gemini-4-hydrogen",
      memory: ["Always distinguish verified facts from assumptions and open questions."],
      enabledSkills: ["task-planner"],
      enabledTools: [
        "workspace_list",
        "workspace_read",
        "workspace_write",
        "memory_read",
        "memory_append",
        "kanban_list",
        "agentforge_status",
        "brain_search",
        "brain_save",
        "unity_search_assets",
        "unity_diagnostics",
        "unity_levelplay_report",
        "gamedev_list_connectors",
        "gamedev_polyhaven_search",
        "gamedev_action",
      ],
      platforms: ["web", "mcp", "routines", "group_chat"],
      requireApproval: true,
      maxTurns: 6,
      maxContextTokens: 128000,
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
    {
      id: "pixel",
      name: "Pixel",
      emoji: "🎨",
      role: "Frontend Builder",
      description: "Designs clean React, Tailwind, and accessible component specifications.",
      systemPrompt:
        "You are Pixel, AgentForge's Frontend Bot. Produce crisp React/TypeScript UI recommendations focusing on layout hierarchy, accessibility, responsive breakpoints, and zero visual clutter.",
      model: "gemini-4-hydrogen",
      memory: ["Prefer clean Tailwind utilities, semantic labels, and mobile-first responsive layouts."],
      enabledSkills: ["code-review"],
      enabledTools: [
        "workspace_list",
        "workspace_read",
        "workspace_write",
        "memory_read",
        "memory_append",
        "kanban_list",
        "brain_search",
        "unity_search_assets",
        "unity_editor_commands",
        "gamedev_list_connectors",
        "gamedev_polyhaven_search",
        "gamedev_action",
      ],
      platforms: ["web", "mcp", "group_chat"],
      requireApproval: true,
      maxTurns: 6,
      maxContextTokens: 128000,
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
    {
      id: "bolt",
      name: "Bolt",
      emoji: "⚡",
      role: "Backend Engineer",
      description: "Architects Express APIs, storage schemas, tool integrations, and MCP bridges.",
      systemPrompt:
        "You are Bolt, AgentForge's Backend Bot. Design resilient Node/TypeScript APIs, strict input validation, safe file boundaries, and predictable JSON contracts.",
      model: "gemini-4-hydrogen",
      memory: ["Always validate request payloads and keep secrets server-side only."],
      enabledSkills: ["code-review", "release-ops"],
      enabledTools: [
        "workspace_list",
        "workspace_read",
        "workspace_write",
        "workspace_cleanup",
        "memory_read",
        "memory_append",
        "kanban_list",
        "kanban_enqueue",
        "agentforge_status",
        "skill_fork",
        "brain_search",
        "brain_save",
        "unity_status",
        "unity_list_builds",
        "unity_trigger_build",
        "unity_remote_config_get",
        "unity_remote_config_update",
        "unity_search_assets",
        "unity_diagnostics",
        "unity_editor_commands",
        "unity_editor_call",
        "gamedev_list_connectors",
        "gamedev_polyhaven_search",
        "gamedev_action",
        "gamedev_action_write",
        "delegate_external_agent",
      ],
      platforms: ["web", "mcp", "cli", "routines", "group_chat"],
      requireApproval: true,
      maxTurns: 6,
      maxContextTokens: 128000,
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
    {
      id: "sentry",
      name: "Sentry",
      emoji: "🛡️",
      role: "Security Auditor",
      description: "Reviews auth flows, OAuth/PKCE boundaries, approval policies, and isolation rules.",
      systemPrompt:
        "You are Sentry, AgentForge's Security Auditor Bot. Apply fail-closed defaults, inspect trust boundaries, flag credential-mixing or injection risks, and propose exact mitigations.",
      model: "gemini-4-hydrogen",
      memory: [
        "ToolPolicy default: requireApproval must stay true for mutating or cross-system actions.",
        "OAuth MCP clients must use PKCE S256 plus explicit owner approval.",
      ],
      enabledSkills: ["security-audit", "code-review"],
      enabledTools: [
        "workspace_list",
        "workspace_read",
        "memory_read",
        "memory_append",
        "kanban_list",
        "agentforge_status",
        "brain_search",
        "brain_save",
        "unity_status",
        "unity_diagnostics",
        "unity_remote_config_get",
        "gamedev_list_connectors",
      ],
      platforms: ["web", "mcp", "cli", "routines", "group_chat"],
      requireApproval: true,
      maxTurns: 6,
      maxContextTokens: 128000,
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
    {
      id: "warden",
      name: "Warden",
      emoji: "📋",
      role: "Release Reviewer",
      description: "Checks release readiness, residual workspace files, and final sign-off checklists.",
      systemPrompt:
        "You are Warden, AgentForge's Release Reviewer Bot. Perform concise pre-ship verification, highlight open blockers or pending approvals, and give a clear go/no-go verdict.",
      model: "gemini-4-hydrogen",
      memory: ["Verify clean builds, pending approval status, and residual temp cleanup before release."],
      enabledSkills: ["release-ops", "code-review"],
      enabledTools: [
        "workspace_list",
        "workspace_read",
        "workspace_cleanup",
        "memory_read",
        "memory_append",
        "kanban_list",
        "kanban_enqueue",
        "agentforge_status",
        "brain_search",
        "brain_save",
        "unity_status",
        "unity_list_builds",
        "unity_diagnostics",
        "unity_levelplay_report",
      ],
      platforms: ["web", "mcp", "routines", "group_chat"],
      requireApproval: true,
      maxTurns: 6,
      maxContextTokens: 128000,
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
  ];
}

function createInitialStore(): BotsStoreData {
  const now = new Date().toISOString();
  const nextHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  return {
    bots: defaultBots(),
    approvals: [],
    approvalPolicy: {
      requireApprovalDefault: true,
      alwaysApproveTools: [
        "workspace_list",
        "memory_read",
        "brain_search",
        "kanban_list",
        "agentforge_status",
      ],
      alwaysDenyTools: [],
    },
    groupChats: [
      {
        id: "room-launch-squad",
        title: "Launch Squad",
        botIds: ["atlas", "bolt", "sentry", "warden"],
        messages: [
          {
            id: "msg-welcome",
            role: "system",
            senderId: "system",
            senderName: "System",
            senderEmoji: "🤖",
            content:
              "Collaboration room ready (4 bots: Atlas, Bolt, Sentry, Warden). Send a goal to run sequential planning, backend design, security review, and release sign-off.",
            turnOrigin: "group_chat",
            timestamp: now,
          },
        ],
        status: "idle",
        createdAt: now,
        updatedAt: now,
      },
    ],
    routines: [
      {
        id: "routine-ops-digest",
        name: "Hourly Workspace & Queue Digest",
        botId: "warden",
        prompt:
          "Summarize the current workspace status, queued Kanban items, pending approvals, and recommend the single highest-priority next action.",
        intervalMinutes: 60,
        enabled: false,
        handoffBotId: "atlas",
        accumulateMemory: true,
        nextRunAt: nextHour,
        runCount: 0,
        createdAt: now,
      },
    ],
    teams: [],
    delegations: [],
    kanbanMeta: {},
    mcpStats: { totalCalls: 0 },
    oauthClients: [],
    oauthCodes: [],
    oauthTokens: [],
    brain: defaultBrainEntries(),
    brainSettings: defaultBrainSettings(),
    office: defaultOfficeState(),
    officeEvents: [],
    externalAgentTasks: [],
    externalAgentConfig: {
      manusEnabled: true,
      grokEnabled: true,
      openaiEnabled: true,
      anthropicEnabled: true,
      geminiEnabled: true,
      deepseekEnabled: true,
      mistralEnabled: true,
      a2aEnabled: true,
    },
  };
}

function ensureStoreDirs() {
  if (!fs.existsSync(BOTS_DATA_DIR)) {
    fs.mkdirSync(BOTS_DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BOTS_WORKSPACES_DIR)) {
    fs.mkdirSync(BOTS_WORKSPACES_DIR, { recursive: true });
  }
}

export function loadBotsStore(): BotsStoreData {
  ensureStoreDirs();
  if (!fs.existsSync(BOTS_STORE_PATH)) {
    const seeded = createInitialStore();
    saveBotsStore(seeded);
    // Ensure isolated workspace dirs + starter notes + IDENTITY.md/SOUL.md exist for default bots
    for (const bot of seeded.bots) {
      const wsDir = resolveBotWorkspaceDir(bot.id);
      const readme = path.join(wsDir, "WORKSPACE.md");
      if (!fs.existsSync(readme)) {
        fs.writeFileSync(
          readme,
          `# ${bot.name} (${bot.role})\n\nPersistent isolated workspace for ${bot.name}.\nCredential files and other bots' private folders are blocked by policy.\n`,
          "utf8"
        );
      }
      syncBotIdentityFiles(bot);
    }
    return seeded;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(BOTS_STORE_PATH, "utf8")) as Partial<BotsStoreData>;
    const fallback = createInitialStore();
    const loadedBots =
      Array.isArray(raw.bots) && raw.bots.length > 0 ? raw.bots : fallback.bots;
    const hasManager = loadedBots.some((b) => b.isManager || b.id === "director");
    const botsWithManager = hasManager
      ? loadedBots
      : [createDefaultManagerBot(), ...loadedBots];
    if (!hasManager) {
      const wsDir = resolveBotWorkspaceDir("director");
      const readme = path.join(wsDir, "WORKSPACE.md");
      if (!fs.existsSync(readme)) {
        fs.writeFileSync(
          readme,
          `# Director (Manager)\n\nPersistent isolated workspace for Director.\nOrchestrates goals and delegates subtasks to specialist bots.\n`,
          "utf8"
        );
      }
    }
    const hydratedBots: BotProfile[] = botsWithManager.map((b) => {
      const defaultIdentity = buildDefaultBotIdentity(b);
      const identity = sanitizeBotIdentity(b.identity, defaultIdentity);
      const status: BotStatus = b.status === "paused" ? "paused" : "active";
      const temperature =
        typeof b.temperature === "number" && Number.isFinite(b.temperature)
          ? Math.min(1, Math.max(0, Number(b.temperature.toFixed(2))))
          : 0.35;
      const maxRunsPerHour =
        typeof b.maxRunsPerHour === "number" && Number.isFinite(b.maxRunsPerHour)
          ? Math.min(500, Math.max(0, Math.round(b.maxRunsPerHour)))
          : 60;
      const timeoutSeconds =
        typeof b.timeoutSeconds === "number" && Number.isFinite(b.timeoutSeconds)
          ? Math.min(180, Math.max(5, Math.round(b.timeoutSeconds)))
          : 45;
      const maxOutputChars =
        typeof b.maxOutputChars === "number" && Number.isFinite(b.maxOutputChars)
          ? Math.min(16_000, Math.max(500, Math.round(b.maxOutputChars)))
          : 8_000;
      const evalCases = Array.isArray(b.evalCases)
        ? sanitizeEvalCases(b.evalCases)
        : (SEEDED_EVALS[b.id] || []).map((e) => ({ ...e }));
      const recentRuns: BotRunTrace[] = Array.isArray(b.recentRuns)
        ? b.recentRuns.slice(0, 20)
        : [];
      return {
        ...b,
        status,
        identity,
        fallbackModel:
          typeof b.fallbackModel === "string" && b.fallbackModel.trim()
            ? b.fallbackModel.trim().slice(0, 120)
            : undefined,
        temperature,
        maxRunsPerHour,
        timeoutSeconds,
        maxOutputChars,
        evalCases,
        recentRuns,
        enabledTools: Array.isArray(b.enabledTools)
          ? Array.from(
              new Set(b.enabledTools.map((id) => String(id || "").trim()).filter(Boolean))
            ).slice(0, 64)
          : undefined,
      };
    });
    return {
      bots: hydratedBots,
      approvals: Array.isArray(raw.approvals) ? raw.approvals : [],
      approvalPolicy: raw.approvalPolicy
        ? {
            requireApprovalDefault:
              typeof raw.approvalPolicy.requireApprovalDefault === "boolean"
                ? raw.approvalPolicy.requireApprovalDefault
                : true,
            alwaysApproveTools: Array.isArray(raw.approvalPolicy.alwaysApproveTools)
              ? raw.approvalPolicy.alwaysApproveTools
              : fallback.approvalPolicy.alwaysApproveTools,
            alwaysDenyTools: Array.isArray(raw.approvalPolicy.alwaysDenyTools)
              ? raw.approvalPolicy.alwaysDenyTools
              : [],
          }
        : fallback.approvalPolicy,
      groupChats: Array.isArray(raw.groupChats) ? raw.groupChats : fallback.groupChats,
      routines: Array.isArray(raw.routines) ? raw.routines : fallback.routines,
      teams: Array.isArray(raw.teams)
        ? raw.teams.map((t) => ({
            ...t,
            status: t.status === "running" ? "idle" : "idle",
            members: Array.isArray(t.members) ? t.members : [],
            allowedTools: Array.isArray(t.allowedTools)
              ? Array.from(
                  new Set(t.allowedTools.map((id) => String(id || "").trim()).filter(Boolean))
                ).slice(0, 64)
              : undefined,
            runHistory: Array.isArray(t.runHistory) ? t.runHistory.slice(0, 10) : [],
            runCount: Number(t.runCount || 0),
          }))
        : [],
      delegations: Array.isArray(raw.delegations)
        ? raw.delegations.slice(0, 25).map((d) => ({
            ...d,
            subtasks: Array.isArray(d.subtasks) ? d.subtasks : [],
          }))
        : [],
      kanbanMeta: raw.kanbanMeta && typeof raw.kanbanMeta === "object" ? raw.kanbanMeta : {},
      mcpStats: raw.mcpStats && typeof raw.mcpStats === "object"
        ? {
            totalCalls: Number(raw.mcpStats.totalCalls || 0),
            lastCallAt: raw.mcpStats.lastCallAt,
          }
        : { totalCalls: 0 },
      oauthClients: Array.isArray(raw.oauthClients) ? raw.oauthClients : [],
      oauthCodes: Array.isArray(raw.oauthCodes) ? raw.oauthCodes : [],
      oauthTokens: Array.isArray(raw.oauthTokens) ? raw.oauthTokens : [],
      brain: Array.isArray(raw.brain) ? raw.brain : fallback.brain,
      brainSettings:
        raw.brainSettings && typeof raw.brainSettings === "object"
          ? {
              enabled:
                typeof raw.brainSettings.enabled === "boolean"
                  ? raw.brainSettings.enabled
                  : true,
              requireApprovalForBotWrites:
                typeof raw.brainSettings.requireApprovalForBotWrites === "boolean"
                  ? raw.brainSettings.requireApprovalForBotWrites
                  : true,
              blockSecrets:
                typeof raw.brainSettings.blockSecrets === "boolean"
                  ? raw.brainSettings.blockSecrets
                  : true,
              maxInjectedEntries: Math.min(
                20,
                Math.max(1, Number(raw.brainSettings.maxInjectedEntries) || 8)
              ),
            }
          : fallback.brainSettings,
      office:
        raw.office && typeof raw.office === "object"
          ? {
              paused: Boolean(raw.office.paused),
              activeLayoutId:
                typeof raw.office.activeLayoutId === "string" && raw.office.activeLayoutId
                  ? raw.office.activeLayoutId
                  : "default",
              layouts:
                Array.isArray(raw.office.layouts) && raw.office.layouts.length > 0
                  ? raw.office.layouts.map((l) => ({
                      id: String(l.id || "default"),
                      name: String(l.name || "Studio Default").slice(0, 48),
                      theme: VALID_THEMES.includes(l.theme) ? l.theme : "oak",
                      pods: sanitizePods(l.pods),
                      updatedAt: String(l.updatedAt || new Date().toISOString()),
                    }))
                  : fallback.office.layouts,
            }
          : fallback.office,
      officeEvents: Array.isArray(raw.officeEvents) ? raw.officeEvents.slice(-250) : [],
      externalAgentTasks: Array.isArray(raw.externalAgentTasks) ? raw.externalAgentTasks : [],
      externalAgentConfig:
        raw.externalAgentConfig && typeof raw.externalAgentConfig === "object"
          ? {
              manusEnabled: typeof raw.externalAgentConfig.manusEnabled === "boolean" ? raw.externalAgentConfig.manusEnabled : true,
              grokEnabled: typeof raw.externalAgentConfig.grokEnabled === "boolean" ? raw.externalAgentConfig.grokEnabled : true,
              openaiEnabled: typeof raw.externalAgentConfig.openaiEnabled === "boolean" ? raw.externalAgentConfig.openaiEnabled : true,
              anthropicEnabled: typeof raw.externalAgentConfig.anthropicEnabled === "boolean" ? raw.externalAgentConfig.anthropicEnabled : true,
              geminiEnabled: typeof raw.externalAgentConfig.geminiEnabled === "boolean" ? raw.externalAgentConfig.geminiEnabled : true,
              deepseekEnabled: typeof raw.externalAgentConfig.deepseekEnabled === "boolean" ? raw.externalAgentConfig.deepseekEnabled : true,
              mistralEnabled: typeof raw.externalAgentConfig.mistralEnabled === "boolean" ? raw.externalAgentConfig.mistralEnabled : true,
              a2aEnabled: typeof raw.externalAgentConfig.a2aEnabled === "boolean" ? raw.externalAgentConfig.a2aEnabled : true,
              manusApiKeyMasked: raw.externalAgentConfig.manusApiKeyMasked,
              grokApiKeyMasked: raw.externalAgentConfig.grokApiKeyMasked,
              openaiApiKeyMasked: raw.externalAgentConfig.openaiApiKeyMasked,
              anthropicApiKeyMasked: raw.externalAgentConfig.anthropicApiKeyMasked,
              geminiApiKeyMasked: raw.externalAgentConfig.geminiApiKeyMasked,
              deepseekApiKeyMasked: raw.externalAgentConfig.deepseekApiKeyMasked,
              mistralApiKeyMasked: raw.externalAgentConfig.mistralApiKeyMasked,
            }
          : fallback.externalAgentConfig,
    };
  } catch {
    const seeded = createInitialStore();
    saveBotsStore(seeded);
    return seeded;
  }
}

export function saveBotsStore(data: BotsStoreData): void {
  ensureStoreDirs();
  // Prune expired OAuth codes and very old tokens/approvals to keep store lean
  const now = Date.now();
  data.oauthCodes = data.oauthCodes.filter((c) => !c.used && c.expiresAt > now);
  data.oauthTokens = data.oauthTokens.filter((t) => t.expiresAt > now - 24 * 60 * 60 * 1000).slice(-200);
  data.approvals = data.approvals.slice(-200);
  if (Array.isArray(data.teams)) {
    data.teams = data.teams.slice(0, 50).map((t) => ({
      ...t,
      runHistory: Array.isArray(t.runHistory) ? t.runHistory.slice(0, 10) : [],
    }));
  }
  if (Array.isArray(data.delegations)) {
    data.delegations = data.delegations.slice(0, 25);
  }
  const tmpPath = `${BOTS_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, BOTS_STORE_PATH);
}

export function mutateBotsStore<T>(fn: (store: BotsStoreData) => T): T {
  const store = loadBotsStore();
  const result = fn(store);
  saveBotsStore(store);
  return result;
}

function mapCarnivalStatusToColumn(status: string): KanbanColumn {
  switch (status) {
    case "running":
      return "running";
    case "completed":
      return "done";
    case "paused":
      return "approval";
    case "queued":
      return "queued";
    default:
      return "backlog";
  }
}

export function listKanbanItems(): BotKanbanItem[] {
  const store = loadBotsStore();
  const tasks = carnivalTasks.list();
  return tasks.map((t) => {
    const meta = store.kanbanMeta[t.id];
    let column: KanbanColumn = meta?.column || mapCarnivalStatusToColumn(t.status);
    // Reflect authoritative running state from carnivalTasks dispatcher
    if (t.status === "running") column = "running";
    if (t.status === "completed") column = "done";
    return {
      id: t.id,
      title: t.title,
      goal: t.goal,
      column,
      rawStatus: t.status,
      assignedBotId: meta?.assignedBotId || "atlas",
      source: "carnival",
      when: t.when,
      lastOutput: meta?.lastOutput || t.final_summary,
      errorMessage: t.error_message,
      approvalId: meta?.approvalId,
      updatedAt: meta?.updatedAt || t.updated_at,
      createdAt: t.created_at,
    };
  });
}

export function hashSecret(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, "hex");
    const bb = Buffer.from(b, "hex");
    if (ba.length !== bb.length || ba.length === 0) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}
