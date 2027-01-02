import type {
  BotProfile,
  BotsSnapshot,
  KanbanColumn,
  OfficePodLayout,
  OfficeThemeId,
} from "../../../shared/botTypes";

export type CameraPresetId =
  | "overview"
  | "manager"
  | "desks"
  | "kanban"
  | "brain"
  | "standup"
  | "approvals"
  | "mcp"
  | "gym"
  | "janitor"
  | "research"
  | "brainstorm"
  | "development";

export type BotActivityState =
  | "working"
  | "deep_research"
  | "brainstorming"
  | "development"
  | "approval"
  | "standup"
  | "queued"
  | "inspecting_kanban"
  | "brain_read"
  | "brain_write"
  | "skill_gym"
  | "cleanup"
  | "mcp_sync"
  | "coffee"
  | "paused"
  | "idle";

export type LightingMode = "auto" | "day" | "dusk" | "night";
export type ResolvedLightingMood = "day" | "dusk" | "night";

export function resolveLightingMood(
  mode: LightingMode,
  now: Date = new Date()
): ResolvedLightingMood {
  if (mode === "day" || mode === "dusk" || mode === "night") return mode;
  const h = now.getHours();
  if (h >= 7 && h < 18) return "day";
  if (h >= 18 && h < 21) return "dusk";
  return "night";
}

export interface StudioThemePalette {
  id: OfficeThemeId;
  label: string;
  floorTint: number;
  rugColor: number;
  accentHex: number;
  wallColor: number;
  oakColor: number;
}

export const OFFICE_THEMES: Record<OfficeThemeId, StudioThemePalette> = {
  oak: {
    id: "oak",
    label: "Oak",
    floorTint: 0xffffff,
    rugColor: 0xe2e8f0,
    accentHex: 0x0f766e,
    wallColor: 0xf4f2ed,
    oakColor: 0xc8a47b,
  },
  slate: {
    id: "slate",
    label: "Slate",
    floorTint: 0xd8dee6,
    rugColor: 0xcbd5e1,
    accentHex: 0x2563eb,
    wallColor: 0xeef2f6,
    oakColor: 0x94a3b8,
  },
  sand: {
    id: "sand",
    label: "Sand",
    floorTint: 0xf6eee3,
    rugColor: 0xe7dfd3,
    accentHex: 0xb45309,
    wallColor: 0xf7f4ee,
    oakColor: 0xd4b28c,
  },
};

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export interface DeskSlot {
  index: number;
  position: Vec3Tuple;
  rotationY: number;
  seatOffset: Vec3Tuple;
  standOffset: Vec3Tuple;
  facingAngle: number;
}

export const OFFICE_DIMS = {
  width: 24,
  minX: -12,
  maxX: 12,
  centerX: 0,
  depth: 27,
  wallHeight: 4.9,
  halfW: 12,
  halfD: 13.5,
  floorThickness: 0.24,
};

export const ZONE_POSITIONS = {
  kanban: { x: 0.8, y: 0, z: -7.15 },
  kanbanViewpoints: [
    { x: -1.1, z: -5.0 },
    { x: 0.8, z: -4.8 },
    { x: 2.7, z: -5.0 },
  ],
  brain: { x: -5.2, y: 0, z: -7.1 },
  brainSpots: [
    { x: -4.4, z: -5.2 },
    { x: -5.6, z: -5.1 },
  ],
  standup: { x: 4.8, y: 0, z: 2.0 },
  approvals: { x: -7.4, y: 0, z: 3.1 },
  approvalSpots: [
    { x: -6.0, z: 4.65 },
    { x: -7.4, z: 4.95 },
    { x: -8.6, z: 4.6 },
  ],
  mcp: { x: 9.8, y: 0, z: -5.4 },
  mcpSpots: [
    { x: 8.3, z: -4.3 },
    { x: 8.3, z: -5.5 },
  ],
  gym: { x: 9.4, y: 0, z: 4.6 },
  gymSpots: [
    { x: 8.8, z: 4.9 },
    { x: 9.9, z: 4.4 },
  ],
  janitor: { x: -10.4, y: 0, z: 0.5 },
  janitorSpots: [
    { x: -8.9, z: 0.5 },
    { x: -8.9, z: 1.4 },
  ],
  coffee: { x: -9.5, y: 0, z: -5.4 },
  coffeeSpots: [
    { x: -7.8, z: -4.6 },
    { x: -7.8, z: -5.9 },
    { x: -8.7, z: -3.7 },
  ],
  // North Wing — 3 dedicated rooms extending off the back wall
  research: { x: -8.0, y: 0, z: -13.5 },
  researchSpots: [
    { x: -9.5, z: -13.5 },
    { x: -6.5, z: -13.5 },
    { x: -8.0, z: -15.5 },
    { x: -7.0, z: -11.5 },
    { x: -9.0, z: -11.5 },
  ],
  brainstorm: { x: 0.0, y: 0, z: -13.5 },
  brainstormSpots: [
    { x: 0.0, z: -13.5 },
    { x: -1.5, z: -12.5 },
    { x: 1.5, z: -12.5 },
    { x: -1.5, z: -14.5 },
    { x: 1.5, z: -14.5 },
  ],
  development: { x: 8.0, y: 0, z: -13.5 },
  developmentSpots: [
    { x: 6.5, z: -13.5 },
    { x: 9.5, z: -13.5 },
    { x: 8.0, z: -15.5 },
    { x: 7.0, z: -11.5 },
    { x: 9.0, z: -11.5 },
  ],
};

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: "overview",
    label: "Overview",
    position: { x: 0.0, y: 16.4, z: 24.5 },
    target: { x: 0.0, y: 1.0, z: -5.0 },
  },
  {
    id: "manager",
    label: "Manager Desk",
    position: { x: 0.0, y: 3.6, z: -0.6 },
    target: { x: 0.0, y: 1.0, z: -4.2 },
  },
  {
    id: "desks",
    label: "Desks",
    position: { x: -8.2, y: 5.6, z: 4.4 },
    target: { x: -2.2, y: 1.0, z: -1.4 },
  },
  {
    id: "approvals",
    label: "Approvals",
    position: { x: -3.0, y: 3.6, z: 7.2 },
    target: { x: -7.0, y: 1.35, z: 3.1 },
  },
  {
    id: "research",
    label: "Research Room",
    position: { x: -8.0, y: 5.2, z: -7.5 },
    target: { x: -8.0, y: 1.35, z: -13.5 },
  },
  {
    id: "brainstorm",
    label: "Brainstorming Lounge",
    position: { x: 0.0, y: 5.2, z: -7.5 },
    target: { x: 0.0, y: 1.35, z: -13.5 },
  },
  {
    id: "development",
    label: "Development Office",
    position: { x: 8.0, y: 5.2, z: -7.5 },
    target: { x: 8.0, y: 1.35, z: -13.5 },
  },
  {
    id: "kanban",
    label: "Kanban",
    position: { x: 1.1, y: 3.3, z: -0.3 },
    target: { x: 0.8, y: 1.95, z: -7.15 },
  },
  {
    id: "brain",
    label: "Brain",
    position: { x: -3.6, y: 3.5, z: -1.4 },
    target: { x: -5.2, y: 1.65, z: -7.1 },
  },
  {
    id: "standup",
    label: "Standup",
    position: { x: 10.6, y: 4.7, z: 7.8 },
    target: { x: 4.8, y: 1.05, z: 2.0 },
  },
  {
    id: "mcp",
    label: "MCP",
    position: { x: 4.6, y: 3.6, z: -0.7 },
    target: { x: 9.8, y: 1.55, z: -5.4 },
  },
  {
    id: "gym",
    label: "Gym",
    position: { x: 5.4, y: 3.8, z: 9.2 },
    target: { x: 9.4, y: 1.25, z: 4.6 },
  },
  {
    id: "janitor",
    label: "Janitor",
    position: { x: -5.8, y: 3.2, z: 3.2 },
    target: { x: -10.4, y: 1.15, z: 0.5 },
  },
];

export const COLUMN_META: Record<
  KanbanColumn,
  { label: string; colorHex: string; headerBg: string; tint: number }
> = {
  backlog: {
    label: "Backlog",
    colorHex: "#64748b",
    headerBg: "#e2e8f0",
    tint: 0x64748b,
  },
  queued: {
    label: "Queued",
    colorHex: "#0284c7",
    headerBg: "#dbeafe",
    tint: 0x0284c7,
  },
  running: {
    label: "Running",
    colorHex: "#0f766e",
    headerBg: "#ccfbf1",
    tint: 0x0f766e,
  },
  approval: {
    label: "Approval",
    colorHex: "#b45309",
    headerBg: "#fef3c7",
    tint: 0xd97706,
  },
  done: {
    label: "Done",
    colorHex: "#15803d",
    headerBg: "#dcfce7",
    tint: 0x16a34a,
  },
};

export const ACTIVITY_META: Record<
  BotActivityState,
  { label: string; colorHex: string; visorHex: number }
> = {
  working: { label: "Running", colorHex: "#0f766e", visorHex: 0x14b8a6 },
  deep_research: { label: "Researching", colorHex: "#0f766e", visorHex: 0x0d9488 },
  brainstorming: { label: "Brainstorming", colorHex: "#4f46e5", visorHex: 0x6366f1 },
  development: { label: "Developing", colorHex: "#2563eb", visorHex: 0x3b82f6 },
  approval: { label: "Approval", colorHex: "#b45309", visorHex: 0xf59e0b },
  standup: { label: "Standup", colorHex: "#4338ca", visorHex: 0x6366f1 },
  queued: { label: "Queued", colorHex: "#0369a1", visorHex: 0x38bdf8 },
  inspecting_kanban: { label: "Kanban", colorHex: "#334155", visorHex: 0x60a5fa },
  brain_read: { label: "Brain", colorHex: "#0369a1", visorHex: 0x38bdf8 },
  brain_write: { label: "Saving note", colorHex: "#b45309", visorHex: 0xf59e0b },
  skill_gym: { label: "Training", colorHex: "#6d28d9", visorHex: 0x8b5cf6 },
  cleanup: { label: "Cleanup", colorHex: "#475569", visorHex: 0x94a3b8 },
  mcp_sync: { label: "MCP", colorHex: "#0f766e", visorHex: 0x2dd4bf },
  coffee: { label: "Break", colorHex: "#78716c", visorHex: 0xa8a29e },
  paused: { label: "Paused", colorHex: "#be123c", visorHex: 0xf43f5e },
  idle: { label: "Ready", colorHex: "#475569", visorHex: 0x7dd3fc },
};

const BOT_PALETTE = [
  0x2563eb,
  0x0f766e,
  0x4f46e5,
  0xb45309,
  0x334155,
  0x059669,
  0xbe123c,
  0x6d28d9,
];

export function getBotAccentColor(bot: BotProfile, index: number): number {
  const key = `${bot.id}:${bot.role}`.toLowerCase();
  if (bot.isManager || key.includes("director") || key.includes("manager")) return 0x6d28d9;
  if (key.includes("sentry") || key.includes("security") || key.includes("audit")) return 0xb45309;
  if (key.includes("warden") || key.includes("ops") || key.includes("release")) return 0x0f766e;
  if (key.includes("scout") || key.includes("research")) return 0x0284c7;
  if (key.includes("pixel") || key.includes("design") || key.includes("ui")) return 0x4f46e5;
  if (key.includes("bolt") || key.includes("build") || key.includes("fast")) return 0x059669;
  if (key.includes("atlas") || key.includes("lead") || key.includes("arch")) return 0x1e3a8a;
  return BOT_PALETTE[index % BOT_PALETTE.length];
}

export const DEFAULT_POD_COORDS: OfficePodLayout[] = [
  { index: 0, x: 0.0, z: -4.2, rotY: 0 },
  { index: 1, x: -4.8, z: -2.2, rotY: Math.PI },
  { index: 2, x: -2.0, z: -2.2, rotY: Math.PI },
  { index: 3, x: 2.0, z: -2.2, rotY: Math.PI },
  { index: 4, x: 4.8, z: -2.2, rotY: Math.PI },
  { index: 5, x: -4.8, z: -0.35, rotY: 0 },
  { index: 6, x: -2.0, z: -0.35, rotY: 0 },
  { index: 7, x: 2.0, z: -0.35, rotY: 0 },
  { index: 8, x: 4.8, z: -0.35, rotY: 0 },
  { index: 9, x: -5.8, z: -1.3, rotY: Math.PI / 2 },
  { index: 10, x: 5.8, z: -1.3, rotY: -Math.PI / 2 },
  { index: 11, x: 0.0, z: 2.5, rotY: Math.PI },
];

export function getDeskSlots(count: number, customPods?: OfficePodLayout[]): DeskSlot[] {
  const slots: DeskSlot[] = [];
  const total = Math.max(6, Math.min(count, DEFAULT_POD_COORDS.length));
  for (let i = 0; i < total; i++) {
    const c =
      customPods?.find((p) => p.index === i) || DEFAULT_POD_COORDS[i];
    const sin = Math.sin(c.rotY);
    const cos = Math.cos(c.rotY);
    const seatLocalZ = 0.78;
    const standLocalZ = 1.48;
    slots.push({
      index: i,
      position: { x: c.x, y: 0, z: c.z },
      rotationY: c.rotY,
      seatOffset: {
        x: c.x + sin * seatLocalZ,
        y: 0,
        z: c.z + cos * seatLocalZ,
      },
      standOffset: {
        x: c.x + sin * standLocalZ,
        y: 0,
        z: c.z + cos * standLocalZ,
      },
      facingAngle: c.rotY + Math.PI,
    });
  }
  return slots;
}

export function getStandupSeat(index: number, total: number): {
  x: number;
  z: number;
  facingAngle: number;
} {
  const n = Math.max(total, 1);
  const angle = (index / n) * Math.PI * 2 + 0.35;
  const rx = 2.55;
  const rz = 1.95;
  const x = ZONE_POSITIONS.standup.x + Math.cos(angle) * rx;
  const z = ZONE_POSITIONS.standup.z + Math.sin(angle) * rz;
  const facingAngle = Math.atan2(
    ZONE_POSITIONS.standup.x - x,
    ZONE_POSITIONS.standup.z - z
  );
  return { x, z, facingAngle };
}

export function resolveBotActivity(
  bot: BotProfile,
  snapshot: BotsSnapshot,
  standupMode: boolean,
  ephemeralOverride?: { state: BotActivityState; reason: string; expiresAt: number }
): { state: BotActivityState; reason: string; taskTitle?: string } {
  const pendingApproval = snapshot.approvals.find(
    (a) => a.status === "pending" && a.botId === bot.id
  );
  if (pendingApproval) {
    return {
      state: "approval",
      reason: `Waiting for approval: ${pendingApproval.toolName}`,
      taskTitle: pendingApproval.summary,
    };
  }

  if (ephemeralOverride && ephemeralOverride.expiresAt > Date.now()) {
    return {
      state: ephemeralOverride.state,
      reason: ephemeralOverride.reason,
    };
  }

  const runningTask = snapshot.kanban.find(
    (k) => k.column === "running" && k.assignedBotId === bot.id
  );
  if (runningTask) {
    const text = `${runningTask.title} ${runningTask.goal || ""} ${bot.role}`.toLowerCase();
    if (/(deep[\s-]?research|research|scout|analyst|citation|investigat)/.test(text)) {
      return {
        state: "deep_research",
        reason: "Running deep research task",
        taskTitle: runningTask.title,
      };
    }
    if (/(brainstorm|ideat|design|pixel|\bux\b|\bui\b|concept|storyboard|wireframe)/.test(text)) {
      return {
        state: "brainstorming",
        reason: "Brainstorming in studio",
        taskTitle: runningTask.title,
      };
    }
    if (/(develop|\bdev\b|code|build|\bapi\b|backend|frontend|engineer|bolt|\bfix\b|\bbug\b|test|deploy|unity|refactor|compile)/.test(text)) {
      return {
        state: "development",
        reason: "Building in dev workshop",
        taskTitle: runningTask.title,
      };
    }
    return {
      state: "working",
      reason: "Running Kanban task",
      taskTitle: runningTask.title,
    };
  }

  const activeGroup = snapshot.groupChats.find(
    (g) => g.status === "running" && g.botIds.includes(bot.id)
  );
  if (activeGroup || standupMode) {
    return {
      state: "standup",
      reason: activeGroup ? `In group chat: ${activeGroup.title}` : "Gathered for standup review",
      taskTitle: activeGroup?.title,
    };
  }

  if (snapshot.office?.paused) {
    return { state: "paused", reason: "Office paused" };
  }

  const queuedTask = snapshot.kanban.find(
    (k) => k.column === "queued" && k.assignedBotId === bot.id
  );
  if (queuedTask) {
    return {
      state: "queued",
      reason: "Task queued at Kanban desk",
      taskTitle: queuedTask.title,
    };
  }

  const approvalTask = snapshot.kanban.find(
    (k) => k.column === "approval" && k.assignedBotId === bot.id
  );
  if (approvalTask) {
    return {
      state: "approval",
      reason: "Task paused for review",
      taskTitle: approvalTask.title,
    };
  }

  if (snapshot.mcpStatus.activeConcurrent > 0 && bot.platforms.includes("mcp")) {
    return {
      state: "mcp_sync",
      reason: "Handling active MCP gateway call",
    };
  }

  return { state: "idle", reason: "At workstation" };
}

// ---------------------------------------------------------------------------
// Lightweight 2D Grid A* Pathfinding (0.5m cells)
// ---------------------------------------------------------------------------
export const GRID_STEP = 0.5;
const GRID_MIN_X = -12.0;
const GRID_MAX_X = 12.0;
const GRID_MIN_Z = -19.0;
const GRID_MAX_Z = 8.5;
const GRID_W = Math.round((GRID_MAX_X - GRID_MIN_X) / GRID_STEP) + 1;
const GRID_H = Math.round((GRID_MAX_Z - GRID_MIN_Z) / GRID_STEP) + 1;

export interface WalkabilityGrid {
  blocked: Uint8Array;
  w: number;
  h: number;
}

function worldToGrid(x: number, z: number): { gx: number; gz: number } {
  const gx = Math.max(0, Math.min(GRID_W - 1, Math.round((x - GRID_MIN_X) / GRID_STEP)));
  const gz = Math.max(0, Math.min(GRID_H - 1, Math.round((z - GRID_MIN_Z) / GRID_STEP)));
  return { gx, gz };
}

function gridToWorld(gx: number, gz: number): Vec2 {
  return {
    x: GRID_MIN_X + gx * GRID_STEP,
    z: GRID_MIN_Z + gz * GRID_STEP,
  };
}

function markRect(blocked: Uint8Array, minX: number, maxX: number, minZ: number, maxZ: number) {
  const a = worldToGrid(minX, minZ);
  const b = worldToGrid(maxX, maxZ);
  for (let gz = a.gz; gz <= b.gz; gz++) {
    for (let gx = a.gx; gx <= b.gx; gx++) {
      blocked[gz * GRID_W + gx] = 1;
    }
  }
}

export function buildWalkabilityGrid(slots: DeskSlot[]): WalkabilityGrid {
  const blocked = new Uint8Array(GRID_W * GRID_H);

  // Desk footprints (padded slightly so bots skirt edges cleanly without clipping)
  for (const s of slots) {
    const isEastWest = Math.abs(Math.sin(s.rotationY)) > 0.7;
    const hw = isEastWest ? 0.65 : 1.05;
    const hd = isEastWest ? 1.05 : 0.65;
    markRect(blocked, s.position.x - hw, s.position.x + hw, s.position.z - hd, s.position.z + hd);
  }

  // Fixed station obstacles
  markRect(blocked, ZONE_POSITIONS.kanban.x - 3.3, ZONE_POSITIONS.kanban.x + 3.3, -8.0, -6.1);
  markRect(blocked, ZONE_POSITIONS.brain.x - 1.9, ZONE_POSITIONS.brain.x + 1.9, -8.0, -6.2);
  markRect(blocked, ZONE_POSITIONS.standup.x - 2.1, ZONE_POSITIONS.standup.x + 2.1, ZONE_POSITIONS.standup.z - 1.35, ZONE_POSITIONS.standup.z + 1.35);
  markRect(blocked, ZONE_POSITIONS.approvals.x - 1.8, ZONE_POSITIONS.approvals.x + 1.8, ZONE_POSITIONS.approvals.z - 0.85, ZONE_POSITIONS.approvals.z + 0.85);
  markRect(blocked, ZONE_POSITIONS.mcp.x - 1.1, ZONE_POSITIONS.mcp.x + 1.6, ZONE_POSITIONS.mcp.z - 1.6, ZONE_POSITIONS.mcp.z + 1.6);
  markRect(blocked, ZONE_POSITIONS.coffee.x - 1.0, ZONE_POSITIONS.coffee.x + 0.9, ZONE_POSITIONS.coffee.z - 1.6, ZONE_POSITIONS.coffee.z + 1.6);
  markRect(blocked, ZONE_POSITIONS.janitor.x - 0.9, ZONE_POSITIONS.janitor.x + 0.8, ZONE_POSITIONS.janitor.z - 1.1, ZONE_POSITIONS.janitor.z + 1.1);

  // North Wing back wall partition (z = -8.5) with 3 wide open 2.2m doorways:
  //   Deep Research door: x -9.5 .. -6.5
  //   Brainstorming door: x -1.5 .. +1.5
  //   Development door:   x +6.5 .. +9.5
  markRect(blocked, -12.0, -9.5, -8.75, -8.25);
  markRect(blocked, -6.5, -1.5, -8.75, -8.25);
  markRect(blocked, 1.5, 6.5, -8.75, -8.25);
  markRect(blocked, 9.5, 12.0, -8.75, -8.25);

  // North Wing side room dividers (x = -4.0 and x = +4.0)
  markRect(blocked, -4.2, -3.8, -18.5, -8.5);
  markRect(blocked, 3.8, 4.2, -18.5, -8.5);

  // Deep Research Lab furniture footprints (5 seats & PCs)
  markRect(blocked, -10.5, -5.5, -16.5, -14.5);
  markRect(blocked, -11.0, -5.0, -18.5, -18.0);

  // Brainstorming Studio furniture footprints (5 seats)
  markRect(blocked, -2.5, 2.5, -15.0, -12.0);
  markRect(blocked, -3.5, 3.5, -18.5, -18.0);

  // Development Workshop furniture footprints (5 PC workstations)
  markRect(blocked, 5.5, 10.5, -16.5, -14.5);
  markRect(blocked, 5.0, 11.0, -18.5, -18.0);

  return { blocked, w: GRID_W, h: GRID_H };
}

function findNearestWalkable(grid: WalkabilityGrid, gx: number, gz: number): { gx: number; gz: number } {
  if (!grid.blocked[gz * grid.w + gx]) return { gx, gz };
  for (let r = 1; r <= 8; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx >= 0 && nx < grid.w && nz >= 0 && nz < grid.h && !grid.blocked[nz * grid.w + nx]) {
          return { gx: nx, gz: nz };
        }
      }
    }
  }
  return { gx, gz };
}

function isSegmentClear(grid: WalkabilityGrid, a: Vec2, b: Vec2): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(dist / (GRID_STEP * 0.6)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const g = worldToGrid(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
    if (grid.blocked[g.gz * grid.w + g.gx]) return false;
  }
  return true;
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
];

export function findOfficePath(grid: WalkabilityGrid, from: Vec2, to: Vec2): Vec2[] {
  if (Math.hypot(to.x - from.x, to.z - from.z) < 0.7) {
    return [{ x: to.x, z: to.z }];
  }
  if (isSegmentClear(grid, from, to)) {
    return [{ x: to.x, z: to.z }];
  }

  const rawStart = worldToGrid(from.x, from.z);
  const rawGoal = worldToGrid(to.x, to.z);
  const start = findNearestWalkable(grid, rawStart.gx, rawStart.gz);
  const goal = findNearestWalkable(grid, rawGoal.gx, rawGoal.gz);

  const startIdx = start.gz * grid.w + start.gx;
  const goalIdx = goal.gz * grid.w + goal.gx;
  if (startIdx === goalIdx) return [{ x: to.x, z: to.z }];

  const total = grid.w * grid.h;
  const gScore = new Float32Array(total);
  gScore.fill(1e9);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const open: number[] = [startIdx];
  gScore[startIdx] = 0;

  let iter = 0;
  let reached = false;
  while (open.length > 0 && iter < 1600) {
    iter++;
    // Pick lowest f = g + h
    let bestPos = 0;
    let bestF = 1e9;
    for (let i = 0; i < open.length; i++) {
      const idx = open[i];
      const cx = idx % grid.w;
      const cz = Math.floor(idx / grid.w);
      const f = gScore[idx] + Math.hypot(goal.gx - cx, goal.gz - cz);
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }
    const curr = open.splice(bestPos, 1)[0];
    if (curr === goalIdx) {
      reached = true;
      break;
    }
    if (closed[curr]) continue;
    closed[curr] = 1;

    const cx = curr % grid.w;
    const cz = Math.floor(curr / grid.w);
    for (const [dx, dz, cost] of DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= grid.w || nz < 0 || nz >= grid.h) continue;
      const nIdx = nz * grid.w + nx;
      if (closed[nIdx] || grid.blocked[nIdx]) continue;
      // Prevent corner clipping diagonally through blocked sides
      if (dx !== 0 && dz !== 0) {
        if (grid.blocked[cz * grid.w + nx] || grid.blocked[nz * grid.w + cx]) continue;
      }
      const tentG = gScore[curr] + cost;
      if (tentG < gScore[nIdx]) {
        cameFrom[nIdx] = curr;
        gScore[nIdx] = tentG;
        if (!open.includes(nIdx)) open.push(nIdx);
      }
    }
  }

  if (!reached) return [{ x: to.x, z: to.z }];

  const rawPts: Vec2[] = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    rawPts.push(gridToWorld(trace % grid.w, Math.floor(trace / grid.w)));
    trace = cameFrom[trace];
  }
  rawPts.reverse();
  rawPts.push({ x: to.x, z: to.z });

  // String-pull smoothing so bots glide along natural straight aisles
  const smoothed: Vec2[] = [];
  let anchor = from;
  let i = 0;
  while (i < rawPts.length) {
    let furthest = i;
    for (let j = rawPts.length - 1; j > i; j--) {
      if (isSegmentClear(grid, anchor, rawPts[j])) {
        furthest = j;
        break;
      }
    }
    smoothed.push(rawPts[furthest]);
    anchor = rawPts[furthest];
    i = furthest + 1;
  }
  return smoothed;
}

export function getOrderedBots(bots: BotProfile[]): BotProfile[] {
  const mgrIdx = bots.findIndex(
    (b) =>
      b.isManager ||
      b.id === "director" ||
      b.role.toLowerCase().includes("manager") ||
      b.role.toLowerCase().includes("director") ||
      b.description.toLowerCase().includes("delegat")
  );
  if (mgrIdx <= 0) return bots;
  const copy = [...bots];
  const [mgr] = copy.splice(mgrIdx, 1);
  return [mgr, ...copy];
}
