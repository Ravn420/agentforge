import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  BotsSnapshot,
  JanitorBotReport,
  KanbanColumn,
  OfficeEvent,
  OfficePodLayout,
  OfficeThemeId,
} from "../../../shared/botTypes";
import { botsApi } from "../../../utils/botsApi";
import {
  ACTIVITY_META,
  BotActivityState,
  CAMERA_PRESETS,
  COLUMN_META,
  CameraPresetId,
  DEFAULT_POD_COORDS,
  LightingMode,
  OFFICE_THEMES,
  WalkabilityGrid,
  ZONE_POSITIONS,
  buildWalkabilityGrid,
  findOfficePath,
  getBotAccentColor,
  getDeskSlots,
  getOrderedBots,
  getStandupSeat,
  resolveBotActivity,
  resolveLightingMood,
} from "./officeLayout";
import {
  OfficeLightingRig,
  OfficeSceneHandles,
  buildOfficeArchitecture,
  setupOfficeLighting,
} from "./officeArchitecture";
import {
  BotCharacterRig,
  SharedBotAssets,
  assignBotPath,
  createBotCharacterRig,
  createSharedBotAssets,
  disposeBotCharacterRig,
  disposeSharedBotAssets,
  updateBotCharacterRig,
} from "./botCharacter";
import { createContactShadowTexture } from "./officeTextures";
import { FloorplanSelection, Office2DFloorplan } from "./Office2DFloorplan";
import {
  disposeOfficeAudio,
  playApprovalChime,
  playBrainChime,
  playHandoffBlip,
  playKanbanClick,
  setOfficeAudioEnabled,
  updateMcpRackHum,
} from "./officeAudio";

export type OfficeNavigateTarget =
  | "bots"
  | "brain"
  | "groups"
  | "kanban"
  | "routines"
  | "approvals"
  | "skills"
  | "mcp"
  | "research"
  | "brainstorm"
  | "terminal"
  | "design";

type SelectedObject = FloorplanSelection;

interface OfficePrefs {
  viewMode: "3d" | "2d";
  lightingMode: LightingMode;
  audioEnabled: boolean;
  mobileBannerDismissed: boolean;
}

const PREFS_KEY = "agentforge.office.prefs";

function loadOfficePrefs(): OfficePrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OfficePrefs>;
      return {
        viewMode: parsed.viewMode === "2d" ? "2d" : "3d",
        lightingMode:
          parsed.lightingMode === "day" ||
          parsed.lightingMode === "dusk" ||
          parsed.lightingMode === "night" ||
          parsed.lightingMode === "auto"
            ? parsed.lightingMode
            : "auto",
        audioEnabled: false, // Always start muted per explicit preference
        mobileBannerDismissed: Boolean(parsed.mobileBannerDismissed),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    viewMode: "3d",
    lightingMode: "auto",
    audioEnabled: false,
    mobileBannerDismissed: false,
  };
}

function saveOfficePrefs(prefs: OfficePrefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

interface Office3DTabProps {
  snapshot: BotsSnapshot;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: OfficeNavigateTarget) => void;
  notify: (msg: string) => void;
}

interface EphemeralBotState {
  state: BotActivityState;
  reason: string;
  expiresAt: number;
}

interface MicroBubble {
  text: string;
  expiresAt: number;
}

interface HandoffLine2D {
  id: string;
  fromBotId: string;
  toBotId: string;
  expiresAt: number;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _projVec = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();

interface WebGLProbeResult {
  supported: boolean;
  isSoftwareGl: boolean;
  reason?: string;
}

function probeWebGL2Support(): WebGLProbeResult {
  if (typeof document === "undefined") {
    return { supported: false, isSoftwareGl: true, reason: "No DOM available" };
  }
  const canvas = document.createElement("canvas");
  let reason: string | undefined;
  const onCreationError = (e: Event) => {
    e.preventDefault();
    const msg = (e as { statusMessage?: string }).statusMessage;
    if (msg) reason = msg;
  };
  canvas.addEventListener("webglcontextcreationerror", onCreationError);
  try {
    const gl = canvas.getContext("webgl2", {
      powerPreference: "default",
      failIfMajorPerformanceCaveat: false,
    }) as WebGL2RenderingContext | null;
    if (!gl) {
      return { supported: false, isSoftwareGl: true, reason };
    }
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch (err: any) {
    return { supported: false, isSoftwareGl: true, reason: err?.message || reason };
  } finally {
    canvas.removeEventListener("webglcontextcreationerror", onCreationError);
  }
}

function formatTimeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function truncateArgsPreview(args: unknown): string {
  try {
    const text = JSON.stringify(args ?? {}, null, 2);
    return text.length > 600 ? `${text.slice(0, 600)}\n…` : text;
  } catch {
    return "{}";
  }
}

const MAX_RETAINED_EVENTS = 500;
const REPLAY_WINDOW_MS = 60 * 60 * 1000;

export const Office3DTab: React.FC<Office3DTabProps> = ({
  snapshot,
  onRefresh,
  onNavigateTab,
  notify,
}) => {
  const initialPrefs = useMemo(() => loadOfficePrefs(), []);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const labelNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const snapshotRef = useRef<BotsSnapshot>(snapshot);
  const standupModeRef = useRef(false);
  const selectedRef = useRef<SelectedObject>(null);
  const followBotIdRef = useRef<string | null>(null);
  const cameraGoalRef = useRef<{
    pos: { x: number; y: number; z: number };
    target: { x: number; y: number; z: number };
  } | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const lightingRigRef = useRef<OfficeLightingRig | null>(null);
  const sceneHandlesRef = useRef<OfficeSceneHandles | null>(null);
  const sharedBotAssetsRef = useRef<SharedBotAssets | null>(null);
  const rigsRef = useRef<Map<string, BotCharacterRig>>(new Map());
  const botsGroupRef = useRef<THREE.Group | null>(null);
  const botShadowTexRef = useRef<THREE.Texture | null>(null);
  const walkGridRef = useRef<WalkabilityGrid>(buildWalkabilityGrid(getDeskSlots(6)));
  const seenSeqRef = useRef<Set<number>>(new Set());
  const lastRefreshAtRef = useRef<number>(0);

  const ephemeralRef = useRef<Record<string, EphemeralBotState>>({});
  const bubblesRef = useRef<Record<string, MicroBubble>>({});
  const sseConnectedRef = useRef(false);
  const activePodsRef = useRef<OfficePodLayout[]>(DEFAULT_POD_COORDS);

  const [prefs, setPrefs] = useState<OfficePrefs>(initialPrefs);
  const [activePreset, setActivePreset] = useState<CameraPresetId>("overview");
  const [standupMode, setStandupMode] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [selected, setSelected] = useState<SelectedObject>(null);
  const [followBotId, setFollowBotId] = useState<string | null>(null);
  const [webglProbe] = useState<WebGLProbeResult>(() => probeWebGL2Support());
  const [webglSupported, setWebglSupported] = useState<boolean>(() => webglProbe.supported);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const activeViewMode: "3d" | "2d" =
    webglSupported && !webglError ? prefs.viewMode : "2d";
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );

  // Live SSE events & ephemeral visual state
  const [events, setEvents] = useState<OfficeEvent[]>(() => snapshot.officeEvents || []);
  const [ephemeralStates, setEphemeralStates] = useState<Record<string, EphemeralBotState>>({});
  const [bubbles, setBubbles] = useState<Record<string, MicroBubble>>({});
  const [handoffLines, setHandoffLines] = useState<HandoffLine2D[]>([]);
  const [sseLive, setSseLive] = useState(false);

  // Panels inside dock
  const [showTimeline, setShowTimeline] = useState(false);
  const [replayOffsetMs, setReplayOffsetMs] = useState<number>(0); // 0 = live
  const [showLayoutEditor, setShowLayoutEditor] = useState(false);

  // Inspector states
  const [quickPrompt, setQuickPrompt] = useState("");
  const [quickReply, setQuickReply] = useState<string | null>(null);
  const [approvalIndex, setApprovalIndex] = useState(0);
  const [autoApprove, setAutoApprove] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("agentforge_auto_approve") === "true";
    } catch {
      return false;
    }
  });
  const [brainQuery, setBrainQuery] = useState("");
  const [cardColumn, setCardColumn] = useState<Exclude<KanbanColumn, "running">>("backlog");
  const [cardAssignee, setCardAssignee] = useState<string>("");
  const [gymSkillId, setGymSkillId] = useState<string>(snapshot.skills[0]?.id || "");
  const [gymBotId, setGymBotId] = useState<string>(snapshot.bots[0]?.id || "");
  const [gymPrompt, setGymPrompt] = useState("");
  const [gymReply, setGymReply] = useState<string | null>(null);
  const [janitorReport, setJanitorReport] = useState<JanitorBotReport[]>([]);
  const [roomBotId, setRoomBotId] = useState<string>(snapshot.bots[0]?.id || "");

  // Layout editor draft state
  const activeLayout = useMemo(() => {
    const office = snapshot.office;
    const found = office?.layouts?.find((l) => l.id === office.activeLayoutId);
    return found || office?.layouts?.[0] || {
      id: "default",
      name: "Studio Default",
      theme: "oak" as OfficeThemeId,
      pods: DEFAULT_POD_COORDS,
      updatedAt: "",
    };
  }, [snapshot.office]);

  const [draftPods, setDraftPods] = useState<OfficePodLayout[]>(activeLayout.pods);
  const [draftTheme, setDraftTheme] = useState<OfficeThemeId>(activeLayout.theme);
  const [draftPresetName, setDraftPresetName] = useState("");
  const [selectedPodIdx, setSelectedPodIdx] = useState(0);

  const effectivePods = showLayoutEditor ? draftPods : activeLayout.pods;
  const effectiveTheme = showLayoutEditor ? draftTheme : activeLayout.theme;
  const resolvedMood = useMemo(
    () => resolveLightingMood(prefs.lightingMode),
    [prefs.lightingMode]
  );

  // Keep refs in sync without re-mounting WebGL
  snapshotRef.current = snapshot;
  standupModeRef.current = standupMode;
  selectedRef.current = selected;
  followBotIdRef.current = followBotId;
  activePodsRef.current = effectivePods;

  const updatePrefs = useCallback((patch: Partial<OfficePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveOfficePrefs(next);
      return next;
    });
  }, []);

  // Track mobile width
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Reset layout draft whenever active layout changes externally while editor is closed
  useEffect(() => {
    if (!showLayoutEditor) {
      setDraftPods(activeLayout.pods);
      setDraftTheme(activeLayout.theme);
    }
  }, [activeLayout, showLayoutEditor]);

  // Keep Gym defaults valid when skills/bots change
  useEffect(() => {
    if (!gymSkillId && snapshot.skills[0]) setGymSkillId(snapshot.skills[0].id);
    if (!gymBotId && snapshot.bots[0]) setGymBotId(snapshot.bots[0].id);
    if (!roomBotId && snapshot.bots[0]) setRoomBotId(snapshot.bots[0].id);
  }, [snapshot.skills, snapshot.bots, gymSkillId, gymBotId, roomBotId]);

  // Load initial Janitor report
  const refreshJanitor = useCallback(async () => {
    try {
      const res = await botsApi.getJanitorReport();
      setJanitorReport(res.report || []);
    } catch {
      // silent fallback
    }
  }, []);

  useEffect(() => {
    void refreshJanitor();
  }, [refreshJanitor]);

  const residualTotal = useMemo(
    () => janitorReport.reduce((sum, r) => sum + r.residualFiles.length, 0),
    [janitorReport]
  );

  // Sync card editor draft when selecting a kanban card
  useEffect(() => {
    if (selected?.kind === "kanban_card") {
      const item = snapshot.kanban.find((k) => k.id === selected.taskId);
      if (item) {
        setCardColumn(item.column === "running" || item.column === "approval" ? "queued" : item.column);
        setCardAssignee(item.assignedBotId || "");
      }
    }
  }, [selected, snapshot.kanban]);

  const pendingApprovals = useMemo(
    () => snapshot.approvals.filter((a) => a.status === "pending"),
    [snapshot.approvals]
  );

  useEffect(() => {
    if (approvalIndex >= pendingApprovals.length && pendingApprovals.length > 0) {
      setApprovalIndex(pendingApprovals.length - 1);
    }
  }, [approvalIndex, pendingApprovals.length]);

  // Synchronize dynamic 3D Approvals screen texture whenever pending approvals or auto-approve toggle changes
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    if (!handles) return;
    const activeItem = pendingApprovals[approvalIndex] || pendingApprovals[0];
    handles.updateApprovalsBadge(
      pendingApprovals.length,
      autoApprove,
      activeItem?.summary || "",
      activeItem?.botName || "",
      activeItem?.toolName || ""
    );
  }, [autoApprove, pendingApprovals, approvalIndex]);

  // Autonomous approvals loop: when autoApprove is active, automatically approve incoming pending requests
  useEffect(() => {
    if (!autoApprove || pendingApprovals.length === 0 || busyAction) return;
    let cancelled = false;
    const executeAutoApprovals = async () => {
      for (const req of pendingApprovals) {
        if (cancelled) break;
        try {
          await botsApi.decideApproval(req.id, "approved", "Auto-approved by policy toggle");
        } catch (err) {
          console.error("Auto-approval failed for request", req.id, err);
        }
      }
      if (!cancelled) {
        void onRefresh();
      }
    };
    void executeAutoApprovals();
    return () => {
      cancelled = true;
    };
  }, [autoApprove, pendingApprovals, busyAction, onRefresh]);

  const focusPreset = useCallback((id: CameraPresetId) => {
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActivePreset(id);
    setFollowBotId(null);
    cameraGoalRef.current = {
      pos: { ...preset.position },
      target: { ...preset.target },
    };
  }, []);

  const routeRigTo = useCallback(
    (rig: BotCharacterRig, dest: { x: number; z: number }) => {
      const d = Math.hypot(dest.x - rig.targetPos.x, dest.z - rig.targetPos.z);
      if (d < 0.18 && rig.waypoints.length > 0) return;
      if (d < 0.18 && Math.hypot(dest.x - rig.group.position.x, dest.z - rig.group.position.z) < 0.35) {
        return;
      }
      const cur = { x: rig.group.position.x, z: rig.group.position.z };
      const path = findOfficePath(walkGridRef.current, cur, dest);
      assignBotPath(rig, dest, path);
    },
    []
  );

  // Replay projection: overlay historical events onto ephemeral state when scrubbing
  const isReplaying = replayOffsetMs > 0;
  const replayCutoffMs = isReplaying ? Date.now() - replayOffsetMs : Date.now();
  const visibleEvents = useMemo(() => {
    if (!isReplaying) return events;
    return events.filter((ev) => new Date(ev.timestamp).getTime() <= replayCutoffMs);
  }, [events, isReplaying, replayCutoffMs]);

  const replayEphemeralMap = useMemo<Record<string, EphemeralBotState>>(() => {
    if (!isReplaying) return ephemeralStates;
    const out: Record<string, EphemeralBotState> = {};
    const recent = visibleEvents.filter(
      (ev) => replayCutoffMs - new Date(ev.timestamp).getTime() < 90_000
    );
    recent.forEach((ev) => {
      if (!ev.botId) return;
      let st: BotActivityState | null = null;
      if (ev.kind === "brain_read") st = "brain_read";
      else if (ev.kind === "brain_write_pending") st = "brain_write";
      else if (ev.kind === "skill_fork") st = "skill_gym";
      else if (ev.kind === "cleanup_completed") st = "cleanup";
      else if (ev.kind === "run_start" || ev.kind === "tool_call") st = "working";
      if (st) {
        out[ev.botId] = {
          state: st,
          reason: ev.summary,
          expiresAt: Date.now() + 60_000,
        };
      }
    });
    return out;
  }, [isReplaying, ephemeralStates, visibleEvents, replayCutoffMs]);

  const syncBotsToScene = useCallback(
    (
      snap: BotsSnapshot,
      isStandup: boolean,
      pods: OfficePodLayout[],
      ephMap: Record<string, EphemeralBotState>,
      residualCount: number
    ) => {
      const handles = sceneHandlesRef.current;
      const botsGroup = botsGroupRef.current;
      const sharedAssets = sharedBotAssetsRef.current;
      if (!handles || !botsGroup || !sharedAssets) return;

      const orderedBots = getOrderedBots(snap.bots);
      const slots = getDeskSlots(orderedBots.length, pods);
      walkGridRef.current = buildWalkabilityGrid(slots);
      handles.syncDesksForBots(orderedBots, slots);
      handles.applyPodPositions(slots);
      handles.updateKanban(snap.kanban, snap.bots);
      handles.updateBrainArchive(snap.brain);
      handles.updateStandupScreen(snap);
      handles.updateResearchBoard(snap.brain.length);
      handles.updateDevBoard(
        snap.kanban.filter((k) => k.column === "running").length,
        snap.kanban.filter((k) => k.column === "queued").length
      );
      handles.updateMcpStatus(snap.mcpStatus.healthy, snap.mcpStatus.activeConcurrent);
      const pendingItems = snap.approvals.filter((a) => a.status === "pending");
      const activePending = pendingItems[approvalIndex] || pendingItems[0];
      handles.updateApprovalsBadge(
        pendingItems.length,
        autoApprove,
        activePending?.summary || "",
        activePending?.botName || "",
        activePending?.toolName || ""
      );
      handles.updateJanitorBadge(residualCount);

      const gymActive = snap.bots.some(
        (b) => ephMap[b.id]?.state === "skill_gym" && ephMap[b.id].expiresAt > Date.now()
      );
      handles.updateGymActive(gymActive);

      const activeIds = new Set(snap.bots.map((b) => b.id));
      for (const [id, rig] of rigsRef.current.entries()) {
        if (!activeIds.has(id)) {
          botsGroup.remove(rig.group);
          disposeBotCharacterRig(rig);
          rigsRef.current.delete(id);
        }
      }

      let approvalIdx = 0;
      let kanbanIdx = 0;
      let mcpIdx = 0;
      let brainIdx = 0;
      let gymIdx = 0;
      let resIdx = 0;
      let bsIdx = 0;
      let devIdx = 0;
      const standupBots = snap.bots.filter(
        (b) => resolveBotActivity(b, snap, isStandup, ephMap[b.id]).state === "standup"
      );

      orderedBots.forEach((bot, idx) => {
        const isManager = idx === 0;
        const slot = slots[isManager ? 0 : (idx % slots.length)];
        let rig = rigsRef.current.get(bot.id);
        if (!rig) {
          const accent = getBotAccentColor(bot, idx);
          rig = createBotCharacterRig(
            bot,
            accent,
            sharedAssets,
            { x: slot.seatOffset.x, z: slot.seatOffset.z },
            slot.facingAngle,
            idx * 0.9
          );
          botsGroup.add(rig.group);
          rigsRef.current.set(bot.id, rig);
        }
        rig.name = bot.name;

        const activity = resolveBotActivity(bot, snap, isStandup, ephMap[bot.id]);
        rig.state = activity.state;
        rig.reason = activity.reason;
        rig.taskTitle = activity.taskTitle;

        if (isManager) {
          rig.seated = true;
          rig.wanderMode = "desk";
          const mgrSlot = slots[0];
          routeRigTo(rig, { x: mgrSlot.seatOffset.x, z: mgrSlot.seatOffset.z });
          rig.targetFacing = mgrSlot.facingAngle;
          rig.state = activity.state === "approval" ? "approval" : "working";
          rig.reason = activity.state === "approval" ? activity.reason : "Managing task delegation & orchestrating workflows";
          if (activity.taskTitle) rig.taskTitle = activity.taskTitle;
        } else if (activity.state === "approval") {
          const spot =
            ZONE_POSITIONS.approvalSpots[approvalIdx++ % ZONE_POSITIONS.approvalSpots.length];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.atan2(
            ZONE_POSITIONS.approvals.x - spot.x,
            ZONE_POSITIONS.approvals.z - spot.z
          );
        } else if (activity.state === "standup") {
          const sIdx = Math.max(0, standupBots.findIndex((b) => b.id === bot.id));
          const seat = getStandupSeat(sIdx, standupBots.length);
          rig.seated = false;
          routeRigTo(rig, { x: seat.x, z: seat.z });
          rig.targetFacing = seat.facingAngle;
        } else if (activity.state === "queued") {
          const spot =
            ZONE_POSITIONS.kanbanViewpoints[
              kanbanIdx++ % ZONE_POSITIONS.kanbanViewpoints.length
            ];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.PI;
        } else if (activity.state === "brain_read" || activity.state === "brain_write") {
          const spot =
            ZONE_POSITIONS.brainSpots[brainIdx++ % ZONE_POSITIONS.brainSpots.length];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.PI;
        } else if (activity.state === "skill_gym") {
          const spot = ZONE_POSITIONS.gymSpots[gymIdx++ % ZONE_POSITIONS.gymSpots.length];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.atan2(
            ZONE_POSITIONS.gym.x - spot.x,
            ZONE_POSITIONS.gym.z - spot.z
          );
        } else if (activity.state === "cleanup") {
          const spot = ZONE_POSITIONS.janitorSpots[0];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = -Math.PI / 2;
        } else if (activity.state === "mcp_sync") {
          const spot = ZONE_POSITIONS.mcpSpots[mcpIdx++ % ZONE_POSITIONS.mcpSpots.length];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.PI / 2;
        } else if (activity.state === "deep_research") {
          const spot =
            ZONE_POSITIONS.researchSpots[resIdx++ % ZONE_POSITIONS.researchSpots.length];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.PI / 2;
        } else if (activity.state === "brainstorming") {
          const spot =
            ZONE_POSITIONS.brainstormSpots[bsIdx++ % ZONE_POSITIONS.brainstormSpots.length];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.PI / 2;
        } else if (activity.state === "development") {
          const spot =
            ZONE_POSITIONS.developmentSpots[devIdx++ % ZONE_POSITIONS.developmentSpots.length];
          rig.seated = false;
          routeRigTo(rig, spot);
          rig.targetFacing = Math.PI / 2;
        } else if (activity.state === "working" || activity.state === "paused") {
          rig.seated = true;
          rig.wanderMode = "desk";
          routeRigTo(rig, { x: slot.seatOffset.x, z: slot.seatOffset.z });
          rig.targetFacing = slot.facingAngle;
        } else if (rig.wanderMode === "desk") {
          rig.seated = true;
          routeRigTo(rig, { x: slot.seatOffset.x, z: slot.seatOffset.z });
          rig.targetFacing = slot.facingAngle;
        }
      });
    },
    [routeRigTo]
  );

  // Trigger a live office event into animations, bubbles, arcs, and optional audio
  const handleIncomingEvent = useCallback(
    (ev: OfficeEvent, isInit = false) => {
      if (seenSeqRef.current.has(ev.seq)) return;
      seenSeqRef.current.add(ev.seq);
      if (seenSeqRef.current.size > 1000) {
        const sorted = Array.from(seenSeqRef.current).sort((a, b) => a - b);
        seenSeqRef.current = new Set(sorted.slice(-600));
      }

      if (!isInit) {
        setEvents((prev) => {
          const cutoff = Date.now() - REPLAY_WINDOW_MS;
          const next = [...prev, ev].filter(
            (e) => new Date(e.timestamp).getTime() >= cutoff
          );
          return next.slice(-MAX_RETAINED_EVENTS);
        });

        const now = Date.now();
        // Micro-bubble for crisp 1-line live feedback
        if (ev.botId && ev.summary) {
          const bubbleText = ev.summary.length > 52 ? `${ev.summary.slice(0, 50)}…` : ev.summary;
          bubblesRef.current = {
            ...bubblesRef.current,
            [ev.botId]: { text: bubbleText, expiresAt: now + 6200 },
          };
          setBubbles({ ...bubblesRef.current });
        }

        // Ephemeral zone visits
        let eph: BotActivityState | null = null;
        if (ev.kind === "brain_read") eph = "brain_read";
        else if (ev.kind === "brain_write_pending") eph = "brain_write";
        else if (ev.kind === "skill_fork") eph = "skill_gym";
        else if (ev.kind === "cleanup_completed") eph = "cleanup";

        if (eph && ev.botId) {
          ephemeralRef.current = {
            ...ephemeralRef.current,
            [ev.botId]: { state: eph, reason: ev.summary, expiresAt: now + 7500 },
          };
          setEphemeralStates({ ...ephemeralRef.current });
        }

        // Handoff arcs in both 3D and 2D
        if (ev.kind === "handoff" && ev.botId && ev.targetBotId) {
          const fromRig = rigsRef.current.get(ev.botId);
          const toRig = rigsRef.current.get(ev.targetBotId);
          if (fromRig && toRig && sceneHandlesRef.current) {
            sceneHandlesRef.current.spawnHandoffArc(
              { x: fromRig.group.position.x, z: fromRig.group.position.z },
              { x: toRig.group.position.x, z: toRig.group.position.z },
              0x38bdf8
            );
          }
          setHandoffLines((prev) => [
            ...prev.filter((l) => l.expiresAt > now),
            {
              id: ev.id,
              fromBotId: ev.botId!,
              toBotId: ev.targetBotId!,
              expiresAt: now + 3800,
            },
          ]);
        }

        // Subtle opt-in procedural audio cues (no-op unless user enabled Audio)
        if (ev.kind === "approval_created" || ev.kind === "brain_write_pending") {
          playApprovalChime();
        } else if (ev.kind === "kanban_moved") {
          playKanbanClick();
        } else if (ev.kind === "handoff") {
          playHandoffBlip();
        } else if (ev.kind === "brain_read") {
          playBrainChime();
        }

        // Debounced snapshot refresh on meaningful structural events
        if (
          ev.kind === "approval_created" ||
          ev.kind === "approval_decided" ||
          ev.kind === "kanban_moved" ||
          ev.kind === "run_done" ||
          ev.kind === "office_paused" ||
          ev.kind === "snapshot_dirty" ||
          ev.kind === "cleanup_completed"
        ) {
          if (now - lastRefreshAtRef.current > 700) {
            lastRefreshAtRef.current = now;
            void onRefresh();
            if (ev.kind === "cleanup_completed") void refreshJanitor();
          }
        }
      }
    },
    [onRefresh, refreshJanitor]
  );

  // Connect live SSE stream with graceful fallback poll when disconnected
  useEffect(() => {
    let closed = false;
    let source: EventSource | null = null;

    if (typeof EventSource !== "undefined") {
      try {
        source = new EventSource("/api/bots/office/stream");
        source.onopen = () => {
          if (closed) return;
          sseConnectedRef.current = true;
          setSseLive(true);
        };
        source.addEventListener("init", (e: MessageEvent) => {
          if (closed) return;
          try {
            const payload = JSON.parse(e.data) as {
              events?: OfficeEvent[];
            };
            if (Array.isArray(payload.events)) {
              payload.events.forEach((ev) => handleIncomingEvent(ev, true));
              setEvents(payload.events.slice(-MAX_RETAINED_EVENTS));
            }
          } catch {
            // ignore malformed init frame
          }
        });
        source.addEventListener("office_event", (e: MessageEvent) => {
          if (closed) return;
          try {
            const ev = JSON.parse(e.data) as OfficeEvent;
            handleIncomingEvent(ev, false);
          } catch {
            // ignore malformed event frame
          }
        });
        source.onerror = () => {
          if (closed) return;
          sseConnectedRef.current = false;
          setSseLive(false);
        };
      } catch {
        sseConnectedRef.current = false;
        setSseLive(false);
      }
    }

    const fallbackPoll = window.setInterval(() => {
      if (!sseConnectedRef.current && document.visibilityState === "visible") {
        void onRefresh();
      }
    }, 12000);

    return () => {
      closed = true;
      window.clearInterval(fallbackPoll);
      if (source) source.close();
      sseConnectedRef.current = false;
    };
  }, [handleIncomingEvent, onRefresh]);

  // Prune expired bubbles, handoff lines, and ephemeral bot states every second
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      let bubbleChanged = false;
      const nextBubbles: Record<string, MicroBubble> = {};
      Object.entries(bubblesRef.current).forEach(([k, v]) => {
        if (v.expiresAt > now) nextBubbles[k] = v;
        else bubbleChanged = true;
      });
      if (bubbleChanged) {
        bubblesRef.current = nextBubbles;
        setBubbles(nextBubbles);
      }

      let ephChanged = false;
      const nextEph: Record<string, EphemeralBotState> = {};
      Object.entries(ephemeralRef.current).forEach(([k, v]) => {
        if (v.expiresAt > now) nextEph[k] = v;
        else ephChanged = true;
      });
      if (ephChanged) {
        ephemeralRef.current = nextEph;
        setEphemeralStates(nextEph);
      }

      setHandoffLines((prev) => {
        const filtered = prev.filter((l) => l.expiresAt > now);
        return filtered.length === prev.length ? prev : filtered;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Audio rack hum synced gently to MCP activity (muted when disabled)
  useEffect(() => {
    setOfficeAudioEnabled(prefs.audioEnabled);
    if (prefs.audioEnabled) {
      updateMcpRackHum(Math.min(1, snapshot.mcpStatus.activeConcurrent * 0.5));
    }
  }, [prefs.audioEnabled, snapshot.mcpStatus.activeConcurrent]);

  useEffect(() => {
    return () => {
      disposeOfficeAudio();
    };
  }, []);

  // Keyboard shortcuts: H dock toggle, F follow selected bot, Escape clear selection/follow
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (e.key === "h" || e.key === "H") {
        setDockOpen((prev) => !prev);
      } else if (e.key === "f" || e.key === "F") {
        if (selectedRef.current?.kind === "bot") {
          const id = selectedRef.current.botId;
          setFollowBotId((prev) => (prev === id ? null : id));
        }
      } else if (e.key === "Escape") {
        setSelected(null);
        setFollowBotId(null);
        setQuickReply(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Mount Three.js scene ONCE when in 3D viewMode
  useEffect(() => {
    if (activeViewMode !== "3d") return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const probe = probeWebGL2Support();
    if (!probe.supported) {
      setWebglSupported(false);
      return;
    }

    const isSoftwareGl = probe.isSoftwareGl;
    const targetCanvas = document.createElement("canvas");
    const onPreCreationError = (e: Event) => {
      e.preventDefault();
    };
    targetCanvas.addEventListener("webglcontextcreationerror", onPreCreationError);
    const contextAttrs: WebGLContextAttributes = {
      alpha: false,
      antialias: !isSoftwareGl,
      powerPreference: isSoftwareGl ? "default" : "high-performance",
      failIfMajorPerformanceCaveat: false,
    };
    const preContext =
      (targetCanvas.getContext("webgl2", contextAttrs) as WebGL2RenderingContext | null) ||
      (targetCanvas.getContext("webgl2") as WebGL2RenderingContext | null);
    targetCanvas.removeEventListener("webglcontextcreationerror", onPreCreationError);

    if (!preContext) {
      setWebglSupported(false);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: targetCanvas,
        context: preContext as unknown as WebGLRenderingContext,
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? "default" : "high-performance",
      });
    } catch {
      setWebglSupported(false);
      setWebglError("WebGL rendering is unavailable in this browser.");
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(mount.clientWidth || 800, mount.clientHeight || 520);
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const width = mount.clientWidth || 800;
    const height = mount.clientHeight || 520;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 120);
    const initialPreset = CAMERA_PRESETS[0];
    camera.position.set(
      initialPreset.position.x,
      initialPreset.position.y,
      initialPreset.position.z
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(
      initialPreset.target.x,
      initialPreset.target.y,
      initialPreset.target.z
    );
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 5.5;
    controls.maxDistance = 46;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minPolarAngle = 0.18;
    controls.update();

    const onControlsStart = () => {
      cameraGoalRef.current = null;
      if (followBotIdRef.current) {
        followBotIdRef.current = null;
        setFollowBotId(null);
      }
    };
    controls.addEventListener("start", onControlsStart);

    const lightingRig = setupOfficeLighting(scene, renderer, isSoftwareGl);
    lightingRigRef.current = lightingRig;

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const initialSlots = getDeskSlots(
      snapshotRef.current.bots.length,
      activePodsRef.current
    );
    const handles = buildOfficeArchitecture(initialSlots, maxAniso, snapshotRef.current.teams || []);
    scene.add(handles.root);
    sceneHandlesRef.current = handles;

    handles.applyStudioTheme(effectiveTheme);
    handles.applyLightingMood(resolveLightingMood(prefs.lightingMode), scene, lightingRig);

    const botsGroup = new THREE.Group();
    scene.add(botsGroup);
    botsGroupRef.current = botsGroup;

    const botShadowTex = createContactShadowTexture();
    botShadowTexRef.current = botShadowTex;

    const sharedBotAssets = createSharedBotAssets(botShadowTex);
    sharedBotAssetsRef.current = sharedBotAssets;

    syncBotsToScene(
      snapshotRef.current,
      standupModeRef.current,
      activePodsRef.current,
      ephemeralRef.current,
      0
    );

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting strictly on layer 1 (includes clickable Kanban cards)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    let hoveredBotId: string | null = null;
    let lastHoverCheck = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const getRaycastTargets = () => {
      const targets: THREE.Object3D[] = [
        ...handles.getCardProxies(),
        ...handles.clickProxies,
      ];
      rigsRef.current.forEach((rig) => targets.push(rig.proxy));
      return targets;
    };

    const setPointerRay = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayMouse, camera);
    };

    const pickHit = (
      hits: THREE.Intersection[]
    ): { kind?: string; botId?: string; taskId?: string } | undefined => {
      const cardHit = hits.find(
        (h) => (h.object.userData as { kind?: string })?.kind === "kanban_card"
      );
      if (cardHit) {
        return cardHit.object.userData as { kind?: string; botId?: string; taskId?: string };
      }
      return hits[0]?.object.userData as
        | { kind?: string; botId?: string; taskId?: string }
        | undefined;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      setPointerRay(e);
      const hitData = pickHit(raycaster.intersectObjects(getRaycastTargets(), false));
      hoveredBotId = hitData?.kind === "bot" && hitData.botId ? hitData.botId : null;
      renderer.domElement.style.cursor =
        hitData?.kind && hitData.kind !== "desk" ? "pointer" : "grab";
    };

    const onPointerUp = (e: PointerEvent) => {
      const moveDist = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (moveDist > 6) return;
      setPointerRay(e);
      const hitData = pickHit(raycaster.intersectObjects(getRaycastTargets(), false));
      if (!hitData?.kind) {
        setSelected(null);
        setQuickReply(null);
        return;
      }
      if (hitData.kind === "bot" && hitData.botId) {
        setSelected({ kind: "bot", botId: hitData.botId });
        setQuickReply(null);
        setDockOpen(true);
      } else if (hitData.kind === "kanban_card" && hitData.taskId) {
        setSelected({ kind: "kanban_card", taskId: hitData.taskId });
        setDockOpen(true);
      } else if (
        hitData.kind === "kanban" ||
        hitData.kind === "brain" ||
        hitData.kind === "standup" ||
        hitData.kind === "approvals" ||
        hitData.kind === "mcp" ||
        hitData.kind === "gym" ||
        hitData.kind === "janitor" ||
        hitData.kind === "research" ||
        hitData.kind === "brainstorm" ||
        hitData.kind === "development"
      ) {
        setSelected({ kind: hitData.kind });
        setDockOpen(true);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!mount) return;
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(mount);

    let disposed = false;
    let frameId = 0;
    let prevTime = performance.now();
    let elapsed = 0;
    let labelFrameCounter = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateProjectedLabels() {
      const w = renderer.domElement.clientWidth || 1;
      const h = renderer.domElement.clientHeight || 1;
      const selBotId = selectedRef.current?.kind === "bot" ? selectedRef.current.botId : null;
      const placed: Array<{ botId: string; sx: number; sy: number; node: HTMLDivElement; priority: number }> = [];

      rigsRef.current.forEach((rig, botId) => {
        const node = labelNodesRef.current.get(botId);
        if (!node) return;
        const distToCam = camera.position.distanceTo(rig.group.position);
        const hasBubble = Boolean(
          bubblesRef.current[botId] && bubblesRef.current[botId].expiresAt > Date.now()
        );
        const isPriority =
          botId === selBotId ||
          botId === hoveredBotId ||
          rig.state === "approval" ||
          hasBubble;

        if (distToCam > 27 && !isPriority) {
          node.style.opacity = "0";
          return;
        }

        _projVec.set(
          rig.group.position.x,
          rig.seated ? 1.72 : 1.94,
          rig.group.position.z
        );
        _projVec.project(camera);
        if (_projVec.z > 1 || _projVec.z < -1) {
          node.style.opacity = "0";
          return;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        placed.push({ botId, sx, sy, node, priority: isPriority ? 1 : 0 });
      });

      // Vertical repulsion pass so standup clusters don't stack directly over each other
      placed.sort((a, b) => b.priority - a.priority || a.sy - b.sy);
      const boxes: Array<{ x: number; y: number }> = [];
      for (const item of placed) {
        let y = item.sy;
        for (let iter = 0; iter < 4; iter++) {
          const hit = boxes.find(
            (b) => Math.abs(b.x - item.sx) < 92 && Math.abs(b.y - y) < 26
          );
          if (!hit) break;
          y = hit.y - 28;
        }
        boxes.push({ x: item.sx, y });
        item.node.style.opacity = "1";
        item.node.style.transform = `translate3d(${item.sx}px, ${y}px, 0) translate(-50%, -100%)`;
      }
    }

    function tick() {
      if (disposed) return;

      // Adaptive idle skip while tab is backgrounded
      if (!isSoftwareGl && document.hidden) {
        frameId = window.setTimeout(() => {
          if (!disposed) frameId = requestAnimationFrame(tick);
        }, 300);
        return;
      }

      const now = performance.now();
      const dt = Math.min((now - prevTime) / 1000, 0.08);
      prevTime = now;
      elapsed += dt;

      // Follow-bot camera mode
      const fId = followBotIdRef.current;
      if (fId) {
        const targetRig = rigsRef.current.get(fId);
        if (targetRig) {
          const tx = targetRig.group.position.x;
          const tz = targetRig.group.position.z;
          const angle = targetRig.group.rotation.y;
          const desiredCamX = tx - Math.sin(angle) * 5.2 + 1.4;
          const desiredCamZ = tz - Math.cos(angle) * 5.2 + 2.2;
          controls.target.x = THREE.MathUtils.damp(controls.target.x, tx, 4.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, 1.05, 4.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, tz, 4.5, dt);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamX, 3.8, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, 3.9, 3.8, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamZ, 3.8, dt);
        }
      } else {
        const goal = cameraGoalRef.current;
        if (goal) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, 5.2, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, 5.2, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, 5.2, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.target.x, 5.2, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.target.y, 5.2, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.target.z, 5.2, dt);

          const posErr = Math.hypot(
            camera.position.x - goal.pos.x,
            camera.position.y - goal.pos.y,
            camera.position.z - goal.pos.z
          );
          const tgtErr = Math.hypot(
            controls.target.x - goal.target.x,
            controls.target.y - goal.target.y,
            controls.target.z - goal.target.z
          );
          if (posErr < 0.04 && tgtErr < 0.04) cameraGoalRef.current = null;
        }
      }

      const bots = snapshotRef.current.bots;
      const slots = getDeskSlots(bots.length, activePodsRef.current);
      const selBotId =
        selectedRef.current?.kind === "bot" ? selectedRef.current.botId : null;
      const isPaused = Boolean(snapshotRef.current.office?.paused);

      let rigIdx = 0;
      const allRigs = Array.from(rigsRef.current.values());
      rigsRef.current.forEach((rig) => {
        const isIdle = rig.state === "idle" && !standupModeRef.current && !isPaused;
        if (isIdle) {
          rig.wanderTimer -= dt;
          if (rig.wanderTimer <= 0) {
            const slot = slots[rigIdx % slots.length];
            if (rig.wanderMode === "desk") {
              const mod = (rigIdx + Math.floor(elapsed)) % 3;
              if (mod === 0) {
                const kp =
                  ZONE_POSITIONS.kanbanViewpoints[
                    rigIdx % ZONE_POSITIONS.kanbanViewpoints.length
                  ];
                rig.wanderMode = "kanban";
                rig.seated = false;
                assignBotPath(
                  rig,
                  kp,
                  findOfficePath(
                    walkGridRef.current,
                    { x: rig.group.position.x, z: rig.group.position.z },
                    kp
                  )
                );
                rig.targetFacing = Math.PI;
                rig.wanderTimer = 9 + (rigIdx % 3) * 2.5;
              } else if (mod === 1) {
                const bp =
                  ZONE_POSITIONS.brainSpots[rigIdx % ZONE_POSITIONS.brainSpots.length];
                rig.wanderMode = "brain";
                rig.seated = false;
                assignBotPath(
                  rig,
                  bp,
                  findOfficePath(
                    walkGridRef.current,
                    { x: rig.group.position.x, z: rig.group.position.z },
                    bp
                  )
                );
                rig.targetFacing = Math.PI;
                rig.wanderTimer = 8.5 + (rigIdx % 3) * 2;
              } else {
                const cp =
                  ZONE_POSITIONS.coffeeSpots[rigIdx % ZONE_POSITIONS.coffeeSpots.length];
                rig.wanderMode = "coffee";
                rig.seated = false;
                assignBotPath(
                  rig,
                  cp,
                  findOfficePath(
                    walkGridRef.current,
                    { x: rig.group.position.x, z: rig.group.position.z },
                    cp
                  )
                );
                rig.targetFacing = -Math.PI / 2;
                rig.wanderTimer = 8 + (rigIdx % 3) * 2.0;
              }
            } else {
              rig.wanderMode = "desk";
              rig.seated = true;
              const dest = { x: slot.seatOffset.x, z: slot.seatOffset.z };
              assignBotPath(
                rig,
                dest,
                findOfficePath(
                  walkGridRef.current,
                  { x: rig.group.position.x, z: rig.group.position.z },
                  dest
                )
              );
              rig.targetFacing = slot.facingAngle;
              rig.wanderTimer = 14 + (rigIdx % 4) * 3.5;
            }
          }
        }
        rig.ringMesh.visible = rig.botId === selBotId || rig.botId === hoveredBotId;
        updateBotCharacterRig(rig, dt, elapsed, allRigs);
        handles.setChairPulledOut(rigIdx, !rig.seated || rig.isMoving, dt);
        rigIdx++;
      });

      handles.updateTransientEffects(dt);
      controls.update();
      renderer.render(scene, camera);

      labelFrameCounter++;
      if (labelFrameCounter % 2 === 0 || isSoftwareGl) {
        updateProjectedLabels();
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", onControlsStart);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);

      rigsRef.current.forEach((rig) => disposeBotCharacterRig(rig));
      rigsRef.current.clear();
      disposeSharedBotAssets(sharedBotAssets);
      handles.dispose();
      botShadowTex.dispose();
      lightingRig.envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      rendererRef.current = null;
      lightingRigRef.current = null;
      sceneHandlesRef.current = null;
      sharedBotAssetsRef.current = null;
      botsGroupRef.current = null;
      botShadowTexRef.current = null;
    };
    // Intentionally remount only when switching between 2D and 3D views
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeViewMode]);

  // Sync live snapshot, standup, pods, replay overrides, and janitor lamp into 3D scene
  useEffect(() => {
    syncBotsToScene(snapshot, standupMode, effectivePods, replayEphemeralMap, residualTotal);
  }, [snapshot, standupMode, effectivePods, replayEphemeralMap, residualTotal, syncBotsToScene]);

  // Apply studio theme live
  useEffect(() => {
    sceneHandlesRef.current?.applyStudioTheme(effectiveTheme);
  }, [effectiveTheme]);

  // Rebuild office architecture when teams change (adding new team rooms or second story)
  useEffect(() => {
    if (!sceneRef.current || !rendererRef.current) return;
    const handles = sceneHandlesRef.current;
    if (handles && handles.root) {
      sceneRef.current.remove(handles.root);
    }
    const slots = getDeskSlots(snapshot.bots.length, effectivePods);
    const maxAniso = rendererRef.current.capabilities.getMaxAnisotropy();
    const newHandles = buildOfficeArchitecture(slots, maxAniso, snapshot.teams || []);
    sceneRef.current.add(newHandles.root);
    sceneHandlesRef.current = newHandles;
    newHandles.applyStudioTheme(effectiveTheme);
    if (lightingRigRef.current && sceneRef.current) {
      newHandles.applyLightingMood(resolveLightingMood(prefs.lightingMode), sceneRef.current, lightingRigRef.current);
    }
  }, [snapshot.teams?.length, effectiveTheme, effectivePods, prefs.lightingMode]);

  // Apply edit-layout snap grid visibility
  useEffect(() => {
    sceneHandlesRef.current?.setEditGridVisible(showLayoutEditor);
  }, [showLayoutEditor]);

  // Apply lighting mood live & update every 5 minutes when in "auto"
  useEffect(() => {
    const apply = () => {
      if (sceneHandlesRef.current && sceneRef.current && lightingRigRef.current) {
        sceneHandlesRef.current.applyLightingMood(
          resolveLightingMood(prefs.lightingMode),
          sceneRef.current,
          lightingRigRef.current
        );
      }
    };
    apply();
    if (prefs.lightingMode !== "auto") return;
    const t = window.setInterval(apply, 5 * 60 * 1000);
    return () => window.clearInterval(t);
  }, [prefs.lightingMode, activeViewMode]);

  const counts = useMemo(() => {
    const byCol: Record<KanbanColumn, number> = {
      backlog: 0,
      queued: 0,
      running: 0,
      approval: 0,
      done: 0,
    };
    snapshot.kanban.forEach((k) => {
      byCol[k.column] = (byCol[k.column] || 0) + 1;
    });
    return byCol;
  }, [snapshot.kanban]);

  const selectedBot =
    selected?.kind === "bot"
      ? snapshot.bots.find((b) => b.id === selected.botId) || null
      : null;
  const selectedBotActivity = selectedBot
    ? resolveBotActivity(selectedBot, snapshot, standupMode, replayEphemeralMap[selectedBot.id])
    : null;
  const selectedTask =
    selected?.kind === "kanban_card"
      ? snapshot.kanban.find((k) => k.id === selected.taskId) || null
      : null;
  const activeApproval = pendingApprovals[approvalIndex] || null;
  const filteredBrain = useMemo(() => {
    const q = brainQuery.trim().toLowerCase();
    if (!q) return snapshot.brain.slice(0, 6);
    return snapshot.brain
      .filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.content.toLowerCase().includes(q) ||
          e.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [brainQuery, snapshot.brain]);

  const isPaused = Boolean(snapshot.office?.paused);

  // Actions
  const handleTogglePause = async () => {
    setBusyAction(true);
    try {
      await botsApi.setOfficePaused(!isPaused);
      notify(!isPaused ? "Office paused" : "Office resumed");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to update office pause state");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDispatchNext = async () => {
    setBusyAction(true);
    try {
      const res = await botsApi.dispatchKanban();
      notify(res.message);
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to dispatch Kanban task");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveCard = async () => {
    if (!selectedTask) return;
    setBusyAction(true);
    try {
      await botsApi.moveKanbanTask(
        selectedTask.id,
        cardColumn,
        cardAssignee || undefined
      );
      notify("Card updated");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to update card");
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBot || !quickPrompt.trim()) return;
    setBusyAction(true);
    try {
      const res = await botsApi.askBot(selectedBot.id, quickPrompt.trim(), "web");
      setQuickReply(
        res.approvalRequest
          ? `Paused for approval: ${res.approvalRequest.summary}`
          : res.reply.slice(0, 260)
      );
      setQuickPrompt("");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Bot run failed");
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickApproval = async (id: string, decision: "approved" | "denied") => {
    setBusyAction(true);
    try {
      await botsApi.decideApproval(id, decision);
      notify(decision === "approved" ? "Approval granted" : "Approval denied");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to update approval");
    } finally {
      setBusyAction(false);
    }
  };

  const handleApproveAll = async () => {
    if (pendingApprovals.length === 0) return;
    setBusyAction(true);
    try {
      for (const item of pendingApprovals) {
        await botsApi.decideApproval(item.id, "approved", "Bulk-approved from approvals screen");
      }
      notify(`Approved ${pendingApprovals.length} action request${pendingApprovals.length > 1 ? "s" : ""}`);
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to approve all requests");
    } finally {
      setBusyAction(false);
    }
  };

  const toggleAutoApprove = useCallback(
    async (nextVal: boolean) => {
      setAutoApprove(nextVal);
      try {
        window.localStorage.setItem("agentforge_auto_approve", nextVal ? "true" : "false");
      } catch {
        // ignore storage errors
      }
      if (nextVal) {
        notify("Auto-approval enabled: Bot actions will run without waiting for authorization.");
        if (pendingApprovals.length > 0) {
          setBusyAction(true);
          try {
            for (const item of pendingApprovals) {
              await botsApi.decideApproval(item.id, "approved", "Auto-approved by policy toggle");
            }
            notify(`Auto-approved ${pendingApprovals.length} pending request${pendingApprovals.length > 1 ? "s" : ""}`);
            await onRefresh();
          } catch (err: any) {
            notify(err?.message || "Failed to auto-approve requests");
          } finally {
            setBusyAction(false);
          }
        }
      } else {
        notify("Auto-approval disabled: Manual human review required for each action.");
      }
    },
    [notify, onRefresh, pendingApprovals]
  );

  const handleRunGymFork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gymSkillId || !gymBotId || !gymPrompt.trim()) return;
    setBusyAction(true);
    try {
      const res = await botsApi.forkSkill(gymSkillId, gymBotId, gymPrompt.trim());
      setGymReply(
        res.approvalRequest
          ? `Waiting for approval: ${res.approvalRequest.summary}`
          : res.reply.slice(0, 240)
      );
      setGymPrompt("");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Skill run failed");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSweepJanitor = async (botId?: string) => {
    setBusyAction(true);
    try {
      const res = await botsApi.sweepJanitor(botId);
      const total = res.removed.reduce((s, r) => s + r.removed.length, 0);
      setJanitorReport(res.report || []);
      notify(total > 0 ? `Cleaned ${total} temp file(s)` : "Workspaces already clean");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Cleanup failed");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendBotToRoom = (
    state: "deep_research" | "brainstorming" | "development",
    label: string
  ) => {
    const bot = snapshot.bots.find((b) => b.id === roomBotId) || snapshot.bots[0];
    if (!bot) return;
    const now = Date.now();
    ephemeralRef.current = {
      ...ephemeralRef.current,
      [bot.id]: {
        state,
        reason: `Sent to ${label}`,
        expiresAt: now + 90_000,
      },
    };
    setEphemeralStates({ ...ephemeralRef.current });
    bubblesRef.current = {
      ...bubblesRef.current,
      [bot.id]: { text: `Heading to ${label}`, expiresAt: now + 5000 },
    };
    setBubbles({ ...bubblesRef.current });
    notify(`${bot.name} heading to ${label}`);
  };

  // Layout Editor helpers
  const nudgePod = (dx: number, dz: number, dRot = 0) => {
    setDraftPods((prev) =>
      prev.map((p) =>
        p.index === selectedPodIdx
          ? {
              ...p,
              x: Math.max(-10, Math.min(10, Number((p.x + dx).toFixed(2)))),
              z: Math.max(-6, Math.min(6, Number((p.z + dz).toFixed(2)))),
              rotY: p.rotY + dRot,
            }
          : p
      )
    );
  };

  const handleSaveLayout = async () => {
    setBusyAction(true);
    try {
      const name = draftPresetName.trim() || `${activeLayout.name} Copy`;
      await botsApi.saveOfficeLayout({
        name,
        theme: draftTheme,
        pods: draftPods,
      });
      setDraftPresetName("");
      notify(`Saved layout "${name}"`);
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to save layout");
    } finally {
      setBusyAction(false);
    }
  };

  const handleActivateLayout = async (id: string) => {
    setBusyAction(true);
    try {
      await botsApi.saveOfficeLayout({ id, activateOnly: true });
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to load layout");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteLayout = async (id: string) => {
    if (id === "default") return;
    setBusyAction(true);
    try {
      await botsApi.deleteOfficeLayout(id);
      notify("Layout deleted");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to delete layout");
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetLayout = async () => {
    setBusyAction(true);
    try {
      await botsApi.resetOfficeLayout();
      setDraftPods(DEFAULT_POD_COORDS);
      setDraftTheme("oak");
      notify("Layout reset to Studio Default");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Failed to reset layout");
    } finally {
      setBusyAction(false);
    }
  };

  const activePodDraft = draftPods.find((p) => p.index === selectedPodIdx) || draftPods[0];
  const nightTone = resolvedMood === "night";

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${
        nightTone ? "bg-[#161f2e]" : resolvedMood === "dusk" ? "bg-[#524c63]" : "bg-[#dce5ef]"
      }`}
    >
      {/* Dedicated WebGL container or lightweight 2D Floorplan */}
      {activeViewMode === "3d" ? (
        <>
          <div ref={canvasMountRef} className="absolute inset-0" />
          {/* Projected 2D bot nameplates + micro-bubbles */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-[5]">
            {snapshot.bots.map((bot) => {
              const act = resolveBotActivity(
                bot,
                snapshot,
                standupMode,
                replayEphemeralMap[bot.id]
              );
              const meta = ACTIVITY_META[act.state];
              const isSelected = selected?.kind === "bot" && selected.botId === bot.id;
              const bubble = !isReplaying ? bubbles[bot.id] : undefined;
              return (
                <div
                  key={bot.id}
                  ref={(el) => {
                    if (el) labelNodesRef.current.set(bot.id, el);
                    else labelNodesRef.current.delete(bot.id);
                  }}
                  className="absolute top-0 left-0 flex flex-col items-center gap-0.5 transition-opacity duration-150"
                  style={{ opacity: 0, willChange: "transform" }}
                >
                  {bubble && (
                    <div className="max-w-[180px] truncate px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] leading-tight border border-slate-700">
                      {bubble.text}
                    </div>
                  )}
                  <div
                    className={`px-2 py-0.5 rounded-md border text-[11px] leading-tight whitespace-nowrap ${
                      isSelected
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white/95 text-slate-900 border-slate-300"
                    }`}
                  >
                    <span className="font-semibold">{bot.name}</span>
                    <span
                      className={`mx-1 ${isSelected ? "text-slate-400" : "text-slate-300"}`}
                    >
                      ·
                    </span>
                    <span
                      className="font-medium"
                      style={{ color: isSelected ? "#e2e8f0" : meta.colorHex }}
                    >
                      {meta.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <Office2DFloorplan
          snapshot={snapshot}
          customPods={effectivePods}
          standupMode={standupMode}
          selected={selected}
          onSelect={(sel) => {
            setSelected(sel);
            setDockOpen(true);
            setQuickReply(null);
          }}
          ephemeralStates={replayEphemeralMap}
          handoffLines={handoffLines}
          residualTotal={residualTotal}
          nightTone={nightTone}
        />
      )}

      {/* Minimal Top-Left Unboxed Spec Summary */}
      <div
        className={`absolute top-3 left-3 z-10 border rounded-lg px-3 py-1.5 text-[11.5px] flex items-center gap-1.5 shadow-sm ${
          nightTone
            ? "bg-slate-900/90 border-slate-700 text-slate-200"
            : "bg-white/92 border-slate-200 text-slate-700"
        }`}
      >
        <span className={`font-semibold ${nightTone ? "text-white" : "text-slate-900"}`}>
          Office
        </span>
        <span className="opacity-40">·</span>
        <span className="font-mono tabular-nums">{snapshot.bots.length}</span> bots
        <span className="opacity-40">·</span>
        <span className="font-mono tabular-nums">{counts.queued}</span> queued
        <span className="opacity-40">·</span>
        <button
          type="button"
          onClick={() => {
            setSelected({ kind: "approvals" });
            focusPreset("approvals");
            setDockOpen(true);
          }}
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
            pendingApprovals.length > 0
              ? "bg-amber-100 text-amber-900 font-semibold hover:bg-amber-200"
              : autoApprove
              ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
              : "hover:bg-slate-100"
          }`}
          title="Click to open Approvals Screen & Governance toggle"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              pendingApprovals.length > 0
                ? "bg-amber-500 animate-pulse"
                : autoApprove
                ? "bg-emerald-500"
                : "bg-slate-400"
            }`}
          />
          <span className="font-mono tabular-nums">{pendingApprovals.length}</span> approvals
          {autoApprove && (
            <span className="text-[9.5px] font-bold text-emerald-700 uppercase tracking-wider ml-0.5">
              AUTO
            </span>
          )}
        </button>
        {isPaused && (
          <>
            <span className="opacity-40">·</span>
            <span className="font-semibold text-rose-600">Paused</span>
          </>
        )}
        {!sseLive && (
          <>
            <span className="opacity-40">·</span>
            <span className="text-amber-600">Sync poll</span>
          </>
        )}
        {!webglSupported && (
          <>
            <span className="opacity-40">·</span>
            <span className="text-slate-500">2D fallback</span>
          </>
        )}
      </div>

      {/* Replay mode banner */}
      {isReplaying && (
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white border border-slate-700 text-[11.5px]">
          <span>Replay · {formatTimeShort(new Date(replayCutoffMs).toISOString())}</span>
          <button
            type="button"
            onClick={() => setReplayOffsetMs(0)}
            className="px-2 py-0.5 rounded bg-white text-slate-900 font-medium cursor-pointer"
          >
            Live
          </button>
        </div>
      )}

      {/* Mobile auto-suggest banner for 2D floorplan (never force-switches) */}
      {isMobile && activeViewMode === "3d" && !prefs.mobileBannerDismissed && !isReplaying && (
        <div className="absolute top-12 left-3 right-3 z-10 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-[11.5px] text-slate-700 shadow-sm">
          <span>Tip: Try 2D view for smoother mobile browsing.</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => updatePrefs({ viewMode: "2d" })}
              className="px-2.5 py-1 rounded-md bg-slate-900 text-white font-medium cursor-pointer"
            >
              Use 2D
            </button>
            <button
              type="button"
              onClick={() => updatePrefs({ mobileBannerDismissed: true })}
              className="px-1.5 py-1 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Graceful WebGL context-loss fallback */}
      {activeViewMode === "3d" && contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-100/95 p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-5 text-center space-y-2">
            <h2 className="text-[14px] font-semibold text-slate-900">
              {webglError ? "3D view unavailable" : "3D context paused"}
            </h2>
            <p className="text-[12.5px] text-slate-600">
              {webglError ||
                "Your browser temporarily paused WebGL. Switch to 2D view or use the standard tabs."}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setWebglError(null);
                  setContextLost(false);
                  updatePrefs({ viewMode: "2d" });
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] font-medium cursor-pointer"
              >
                Switch to 2D
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab("bots")}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[12px] font-medium cursor-pointer"
              >
                Open Bots
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (solid/semi-opaque, zero backdrop-blur) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(1040px,96vw)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1 px-3 py-1 rounded-t-lg rounded-b-md bg-white/95 border border-slate-200 text-[11px] font-medium text-slate-700 hover:text-slate-900 hover:bg-white cursor-pointer"
          aria-expanded={dockOpen}
        >
          {dockOpen ? "Hide controls" : "Show controls"}
        </button>

        {dockOpen && (
          <div className="w-full bg-white/98 border border-slate-200 rounded-xl shadow-md overflow-hidden max-h-[58vh] flex flex-col">
            {/* Activity Timeline & 60m Replay Scrubber Drawer */}
            {showTimeline && (
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 space-y-2 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <span className="font-semibold text-slate-900">
                    Activity Timeline · {visibleEvents.length} events
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">
                      {isReplaying
                        ? `-${Math.round(replayOffsetMs / 60000)}m`
                        : "Live"}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={REPLAY_WINDOW_MS}
                      step={30000}
                      value={replayOffsetMs}
                      onChange={(e) => setReplayOffsetMs(Number(e.target.value))}
                      className="w-32 sm:w-44 accent-slate-900 cursor-pointer"
                      aria-label="Replay past 60 minutes"
                    />
                    {isReplaying && (
                      <button
                        type="button"
                        onClick={() => setReplayOffsetMs(0)}
                        className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-800 cursor-pointer"
                      >
                        Return to live
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-24 overflow-y-auto space-y-1 pr-1 text-[11.5px]">
                  {visibleEvents.length === 0 ? (
                    <p className="text-slate-500">No recent office events recorded yet.</p>
                  ) : (
                    [...visibleEvents]
                      .reverse()
                      .slice(0, 12)
                      .map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center gap-2 text-slate-700 truncate"
                        >
                          <span className="font-mono text-[10.5px] text-slate-400 shrink-0">
                            {formatTimeShort(ev.timestamp)}
                          </span>
                          <span className="truncate">{ev.summary}</span>
                        </div>
                      ))
                  )}
                </div>
              </div>
            )}

            {/* Layout Editor Drawer */}
            {showLayoutEditor && (
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 space-y-2 shrink-0 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">Edit Layout</span>
                    <select
                      value={activeLayout.id}
                      onChange={(e) => void handleActivateLayout(e.target.value)}
                      className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                    >
                      {(snapshot.office?.layouts || [activeLayout]).map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      {(["oak", "slate", "sand"] as OfficeThemeId[]).map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => setDraftTheme(tid)}
                          className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                            draftTheme === tid
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200"
                          }`}
                        >
                          {OFFICE_THEMES[tid].label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {activeLayout.id !== "default" && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleDeleteLayout(activeLayout.id)}
                        className="px-2 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 text-[11.5px] cursor-pointer"
                      >
                        Delete
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleResetLayout()}
                      className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-700 text-[11.5px] cursor-pointer"
                    >
                      Reset default
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedPodIdx}
                    onChange={(e) => setSelectedPodIdx(Number(e.target.value))}
                    className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                  >
                    {draftPods.slice(0, Math.max(6, snapshot.bots.length)).map((p) => (
                      <option key={p.index} value={p.index}>
                        Pod {p.index + 1} ({p.x}, {p.z})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => nudgePod(-0.5, 0)}
                    className="px-2 py-1 rounded border border-slate-200 bg-white text-[11.5px] cursor-pointer"
                  >
                    X -0.5
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgePod(0.5, 0)}
                    className="px-2 py-1 rounded border border-slate-200 bg-white text-[11.5px] cursor-pointer"
                  >
                    X +0.5
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgePod(0, -0.5)}
                    className="px-2 py-1 rounded border border-slate-200 bg-white text-[11.5px] cursor-pointer"
                  >
                    Z -0.5
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgePod(0, 0.5)}
                    className="px-2 py-1 rounded border border-slate-200 bg-white text-[11.5px] cursor-pointer"
                  >
                    Z +0.5
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgePod(0, 0, Math.PI / 2)}
                    className="px-2 py-1 rounded border border-slate-200 bg-white text-[11.5px] cursor-pointer"
                  >
                    Rotate 90°
                  </button>
                  {activePodDraft && (
                    <span className="text-[11px] text-slate-500 font-mono">
                      ({activePodDraft.x}, {activePodDraft.z})
                    </span>
                  )}
                  <input
                    type="text"
                    value={draftPresetName}
                    onChange={(e) => setDraftPresetName(e.target.value)}
                    placeholder="Preset name"
                    className="ml-auto px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] w-36"
                  />
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleSaveLayout()}
                    className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium cursor-pointer"
                  >
                    Save layout
                  </button>
                </div>
              </div>
            )}

            {/* Contextual Zone / Bot / Card Inspector */}
            {selected && (
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/90 flex flex-col gap-2 overflow-y-auto">
                {selected.kind === "bot" && selectedBot && selectedBotActivity && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 text-[12px]">
                        <span className="font-semibold text-slate-900">
                          {selectedBot.name}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-slate-600">{selectedBot.role}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span
                          className="font-medium"
                          style={{
                            color: ACTIVITY_META[selectedBotActivity.state].colorHex,
                          }}
                        >
                          {selectedBotActivity.reason}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeViewMode === "3d" && (
                          <button
                            type="button"
                            onClick={() =>
                              setFollowBotId((prev) =>
                                prev === selectedBot.id ? null : selectedBot.id
                              )
                            }
                            className={`px-2.5 py-1 rounded-md border text-[11.5px] font-medium cursor-pointer whitespace-nowrap ${
                              followBotId === selectedBot.id
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {followBotId === selectedBot.id ? "Unfollow" : "Follow (F)"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onNavigateTab("bots")}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(null);
                            setQuickReply(null);
                          }}
                          className="px-2 py-1 rounded-md text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <form onSubmit={handleQuickAsk} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={quickPrompt}
                        onChange={(e) => setQuickPrompt(e.target.value)}
                        placeholder={`Send a quick prompt to ${selectedBot.name}`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-900 focus:outline-none focus:border-slate-400"
                      />
                      <button
                        type="submit"
                        disabled={busyAction || !quickPrompt.trim()}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] font-medium disabled:opacity-45 cursor-pointer whitespace-nowrap"
                      >
                        Send
                      </button>
                    </form>
                    {quickReply && (
                      <p className="text-[11.5px] text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 line-clamp-2">
                        {quickReply}
                      </p>
                    )}
                  </>
                )}

                {selected.kind === "kanban_card" && selectedTask && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">
                          {selectedTask.title}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-slate-500">
                          {COLUMN_META[selectedTask.column].label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelected(null)}
                        className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <p className="text-[11.5px] text-slate-600 line-clamp-2">
                      {selectedTask.goal}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={cardColumn}
                        onChange={(e) =>
                          setCardColumn(e.target.value as Exclude<KanbanColumn, "running">)
                        }
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      >
                        <option value="backlog">Backlog</option>
                        <option value="queued">Queued</option>
                        <option value="done">Done</option>
                      </select>
                      <select
                        value={cardAssignee}
                        onChange={(e) => setCardAssignee(e.target.value)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      >
                        <option value="">Unassigned</option>
                        {snapshot.bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleSaveCard()}
                        className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium cursor-pointer"
                      >
                        Save card
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateTab("kanban")}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer"
                      >
                        Open Kanban
                      </button>
                    </div>
                  </div>
                )}

                {selected.kind === "kanban" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-700">
                      <span className="font-semibold text-slate-900">Kanban Desk</span>
                      {(
                        ["backlog", "queued", "running", "approval", "done"] as KanbanColumn[]
                      ).map((c) => (
                        <span key={c} className="whitespace-nowrap">
                          {COLUMN_META[c].label}{" "}
                          <span className="font-mono tabular-nums font-semibold">
                            {counts[c]}
                          </span>
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyAction || counts.queued === 0 || isPaused}
                        onClick={() => void handleDispatchNext()}
                        className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        Run next
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateTab("kanban")}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer whitespace-nowrap"
                      >
                        Open Kanban
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelected(null)}
                        className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}

                {selected.kind === "approvals" && (
                  <div className="space-y-3 text-[12px]">
                    {/* Top Command Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-slate-200">
                      <div className="flex items-center gap-2">
                        <span className="flex items-center justify-center w-6 h-6 rounded-md bg-amber-500/10 text-amber-600 font-bold text-[13px]">
                          🛡️
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 text-[13px]">
                              Governance & Approvals Screen
                            </span>
                            <span
                              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                autoApprove
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                  : pendingApprovals.length > 0
                                  ? "bg-amber-100 text-amber-800 border border-amber-300 animate-pulse"
                                  : "bg-slate-100 text-slate-600 border border-slate-200"
                              }`}
                            >
                              {autoApprove ? "⚡ Auto-Approve Policy ON" : "● Manual Review Mode"}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 leading-tight">
                            Live 3D office display station · Authorize sensitive agent actions & tool execution
                          </p>
                        </div>
                      </div>

                      {/* Header Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => focusPreset("approvals")}
                          className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          title="Center camera on the 3D Approvals Station screen"
                        >
                          Focus 3D Screen
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateTab("approvals")}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Full Approvals Tab
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(null)}
                          className="px-2 py-1 text-[11.5px] text-slate-400 hover:text-slate-800 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>

                    {/* Policy Mode Switch & Bulk Actions Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="flex items-center gap-3">
                        {/* Interactive Toggle Switch */}
                        <button
                          type="button"
                          onClick={() => void toggleAutoApprove(!autoApprove)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            autoApprove ? "bg-emerald-600" : "bg-slate-300"
                          }`}
                          role="switch"
                          aria-checked={autoApprove}
                          title={autoApprove ? "Click to require manual approvals" : "Click to enable autonomous approvals"}
                        >
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              autoApprove ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                        <div>
                          <div className="flex items-center gap-1.5 font-medium text-slate-800 text-[11.5px]">
                            <span>Approve automatically</span>
                            <span className={`text-[10.5px] font-semibold ${autoApprove ? "text-emerald-700" : "text-slate-500"}`}>
                              ({autoApprove ? "Active" : "Disabled"})
                            </span>
                          </div>
                          <p className="text-[10.5px] text-slate-500">
                            {autoApprove
                              ? "Requests are approved immediately without pausing bots."
                              : "Bots pause at their desks until each tool request is confirmed."}
                          </p>
                        </div>
                      </div>

                      {/* Bulk actions */}
                      <div className="flex items-center gap-1.5">
                        {pendingApprovals.length > 0 && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleApproveAll()}
                            className="px-3 py-1 rounded-md bg-emerald-600 text-white font-medium text-[11.5px] hover:bg-emerald-700 disabled:opacity-50 cursor-pointer transition-colors shadow-sm"
                          >
                            ✓ Approve All ({pendingApprovals.length})
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Current Pending Item or Clear Zero-State */}
                    {activeApproval ? (
                      <div className="rounded-lg border border-amber-200/80 bg-amber-50/40 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-semibold text-[11px]">
                              {activeApproval.botName}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-mono text-[11px] border border-amber-200">
                              tool: {activeApproval.toolName}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Request {approvalIndex + 1} of {pendingApprovals.length}
                            </span>
                          </div>

                          {/* Individual Item Action Buttons */}
                          <div className="flex items-center gap-1.5">
                            {pendingApprovals.length > 1 && (
                              <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden text-[11px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setApprovalIndex((i) =>
                                      i === 0 ? pendingApprovals.length - 1 : i - 1
                                    )
                                  }
                                  className="px-2 py-1 hover:bg-slate-100 text-slate-700 cursor-pointer"
                                  title="Previous request"
                                >
                                  Prev
                                </button>
                                <span className="px-1 text-slate-300">|</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setApprovalIndex((i) => (i + 1) % pendingApprovals.length)
                                  }
                                  className="px-2 py-1 hover:bg-slate-100 text-slate-700 cursor-pointer"
                                  title="Next request"
                                >
                                  Next
                                </button>
                              </div>
                            )}
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleQuickApproval(activeApproval.id, "approved")}
                              className="px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11.5px] font-semibold disabled:opacity-50 cursor-pointer transition-colors"
                            >
                              ✓ Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleQuickApproval(activeApproval.id, "denied")}
                              className="px-3 py-1 rounded-md border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11.5px] font-medium disabled:opacity-50 cursor-pointer transition-colors"
                            >
                              ✕ Deny
                            </button>
                          </div>
                        </div>

                        {/* Summary & Args */}
                        <div className="text-[12px] font-medium text-slate-800 bg-white/80 p-2 rounded border border-amber-200/50">
                          {activeApproval.summary}
                        </div>
                        <pre className="max-h-32 overflow-auto rounded-lg border border-slate-200 bg-slate-900 text-slate-100 p-2.5 text-[10.5px] font-mono whitespace-pre-wrap leading-relaxed">
                          {truncateArgsPreview(activeApproval.args)}
                        </pre>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between p-3.5 rounded-lg border border-emerald-200 bg-emerald-50/50">
                        <div className="flex items-center gap-2.5">
                          <span className="flex items-center justify-center w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[14px]">
                            ✓
                          </span>
                          <div>
                            <div className="font-semibold text-emerald-950 text-[12px]">
                              Governance Queue Clear · No Actions Waiting
                            </div>
                            <div className="text-[11px] text-emerald-800/80">
                              {autoApprove
                                ? "Auto-approve toggle is active — future bot tool calls will proceed without pausing."
                                : "Manual review mode is standing by — any protected bot tool calls will appear on screen."}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigateTab("approvals")}
                          className="px-2.5 py-1 rounded-md border border-emerald-300 bg-white text-emerald-800 text-[11px] font-medium hover:bg-emerald-50 cursor-pointer shrink-0"
                        >
                          View Approval History
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {selected.kind === "brain" && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-slate-700">
                        <span className="font-semibold text-slate-900">Brain Archive</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono tabular-nums">
                          {snapshot.brain.length}
                        </span>{" "}
                        notes
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono tabular-nums">
                          {snapshot.brain.filter((b) => b.pinned).length}
                        </span>{" "}
                        pinned
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onNavigateTab("brain")}
                          className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium cursor-pointer"
                        >
                          Open Brain
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(null)}
                          className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={brainQuery}
                      onChange={(e) => setBrainQuery(e.target.value)}
                      placeholder="Quick search shared brain notes…"
                      className="w-full px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {filteredBrain.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => onNavigateTab("brain")}
                          className="px-2 py-0.5 rounded border border-slate-200 bg-white text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {e.pinned ? "★ " : ""}
                          {e.title}
                        </button>
                      ))}
                      {filteredBrain.length === 0 && (
                        <span className="text-[11px] text-slate-500">No matching notes.</span>
                      )}
                    </div>
                  </div>
                )}

                {selected.kind === "gym" && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-slate-700">
                        <span className="font-semibold text-slate-900">Skill Gym</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        Run a live skill fork in the training booth
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onNavigateTab("skills")}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer"
                        >
                          Open Skills
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(null)}
                          className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <form onSubmit={handleRunGymFork} className="flex flex-wrap items-center gap-2">
                      <select
                        value={gymSkillId}
                        onChange={(e) => setGymSkillId(e.target.value)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      >
                        {snapshot.skills.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={gymBotId}
                        onChange={(e) => setGymBotId(e.target.value)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      >
                        {snapshot.bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={gymPrompt}
                        onChange={(e) => setGymPrompt(e.target.value)}
                        placeholder="Task prompt for skill run…"
                        className="flex-1 min-w-[160px] px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      />
                      <button
                        type="submit"
                        disabled={busyAction || !gymPrompt.trim() || !gymSkillId || !gymBotId}
                        className="px-3 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium disabled:opacity-45 cursor-pointer"
                      >
                        Run skill
                      </button>
                    </form>
                    {gymReply && (
                      <p className="text-[11.5px] text-slate-700 bg-white border border-slate-200 rounded-md px-2.5 py-1 line-clamp-2">
                        {gymReply}
                      </p>
                    )}
                  </div>
                )}

                {selected.kind === "janitor" && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-slate-700">
                        <span className="font-semibold text-slate-900">Janitor Station</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono tabular-nums">{residualTotal}</span> temp
                        file(s)
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleSweepJanitor()}
                          className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium cursor-pointer"
                        >
                          Sweep all
                        </button>
                        <button
                          type="button"
                          onClick={() => void refreshJanitor()}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] text-slate-700 cursor-pointer"
                        >
                          Rescan
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(null)}
                          className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {janitorReport.map((r) => (
                        <button
                          key={r.botId}
                          type="button"
                          disabled={busyAction || r.residualFiles.length === 0}
                          onClick={() => void handleSweepJanitor(r.botId)}
                          className={`px-2 py-1 rounded border text-[11px] ${
                            r.residualFiles.length > 0
                              ? "bg-amber-50 border-amber-300 text-amber-800 cursor-pointer"
                              : "bg-white border-slate-200 text-slate-500 cursor-default"
                          }`}
                        >
                          {r.botName}: {r.residualFiles.length} ({formatBytes(r.residualBytes)})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selected.kind === "standup" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="text-slate-700">
                      <span className="font-semibold text-slate-900">Standup Lounge</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono tabular-nums">
                        {snapshot.groupChats.length}
                      </span>{" "}
                      group rooms
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono tabular-nums">
                        {snapshot.routines.length}
                      </span>{" "}
                      routines
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onNavigateTab("groups")}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer"
                      >
                        Open Group Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelected(null)}
                        className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}

                {selected.kind === "mcp" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="text-slate-700">
                      <span className="font-semibold text-slate-900">MCP Gateway</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      {snapshot.mcpStatus.healthy ? "Healthy" : "Check required"}
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono tabular-nums">
                        {snapshot.mcpStatus.totalCalls}
                      </span>{" "}
                      calls
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono tabular-nums">
                        {snapshot.mcpStatus.activeConcurrent}
                      </span>{" "}
                      active
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onNavigateTab("mcp")}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer"
                      >
                        Open MCP
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelected(null)}
                        className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}

                {selected.kind === "research" && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-slate-700">
                        <span className="font-semibold text-teal-800">Research Room</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono tabular-nums">{snapshot.brain.length}</span> notes
                        <span className="mx-1.5 text-slate-300">·</span>
                        Citations & evidence synthesis
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onNavigateTab("research")}
                          className="px-2.5 py-1 rounded-md bg-teal-700 text-white text-[11.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Open Research
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateTab("brain")}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Brain
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(null)}
                          className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={roomBotId}
                        onChange={(e) => setRoomBotId(e.target.value)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      >
                        {snapshot.bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!snapshot.bots.length}
                        onClick={() => handleSendBotToRoom("deep_research", "Research Room")}
                        className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Send bot
                      </button>
                    </div>
                  </div>
                )}

                {selected.kind === "brainstorm" && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-slate-700">
                        <span className="font-semibold text-indigo-800">Brainstorming Lounge</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono tabular-nums">{snapshot.groupChats.length}</span> rooms
                        <span className="mx-1.5 text-slate-300">·</span>
                        Ideation, clustering & architecture
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onNavigateTab("brainstorm")}
                          className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Open Brainstorm
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateTab("groups")}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Group Chat
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(null)}
                          className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={roomBotId}
                        onChange={(e) => setRoomBotId(e.target.value)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      >
                        {snapshot.bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!snapshot.bots.length}
                        onClick={() => handleSendBotToRoom("brainstorming", "Brainstorming Lounge")}
                        className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Send bot
                      </button>
                    </div>
                  </div>
                )}

                {selected.kind === "development" && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-slate-700">
                        <span className="font-semibold text-blue-800">Development Office</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono tabular-nums">{counts.running}</span> running
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono tabular-nums">{counts.queued}</span> queued
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onNavigateTab("terminal")}
                          className="px-2.5 py-1 rounded-md bg-blue-600 text-white text-[11.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Open Terminal
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateTab("design")}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Design Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(null)}
                          className="px-2 py-1 text-[11.5px] text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={roomBotId}
                        onChange={(e) => setRoomBotId(e.target.value)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px]"
                      >
                        {snapshot.bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!snapshot.bots.length}
                        onClick={() => handleSendBotToRoom("development", "Development Office")}
                        className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11.5px] font-medium disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Send bot
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Main Compact Control Row */}
            <div className="px-2.5 py-2 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
              {activeViewMode === "3d" ? (
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0">
                  {CAMERA_PRESETS.map((preset) => {
                    const active = activePreset === preset.id && !followBotId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => focusPreset(preset.id)}
                        className={`px-2 py-1 rounded-md text-[11.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[12px] font-medium text-slate-600 px-2 shrink-0">
                  2D Floorplan
                </span>
              )}

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!webglSupported) {
                      notify("3D WebGL is unavailable in this browser — using interactive 2D Floorplan.");
                      return;
                    }
                    setWebglError(null);
                    setContextLost(false);
                    updatePrefs({ viewMode: activeViewMode === "3d" ? "2d" : "3d" });
                  }}
                  title={
                    webglSupported
                      ? "Switch between 2D Floorplan and 3D Office"
                      : "3D WebGL is unavailable in this browser"
                  }
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                    !webglSupported
                      ? "border-slate-200 bg-slate-100 text-slate-400"
                      : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  {!webglSupported ? "2D only" : activeViewMode === "3d" ? "2D" : "3D"}
                </button>
                <select
                  value={prefs.lightingMode}
                  onChange={(e) =>
                    updatePrefs({ lightingMode: e.target.value as LightingMode })
                  }
                  aria-label="Lighting mode"
                  className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11.5px] font-medium text-slate-700 cursor-pointer"
                >
                  <option value="auto">Auto ({resolvedMood})</option>
                  <option value="day">Day</option>
                  <option value="dusk">Dusk</option>
                  <option value="night">Night</option>
                </select>
                <button
                  type="button"
                  onClick={() => updatePrefs({ audioEnabled: !prefs.audioEnabled })}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                    prefs.audioEnabled
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {prefs.audioEnabled ? "Audio on" : "Audio off"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTimeline((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                    showTimeline
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Timeline
                </button>
                <button
                  type="button"
                  onClick={() => setShowLayoutEditor((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium whitespace-nowrap cursor-pointer ${
                    showLayoutEditor
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Layout
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !standupMode;
                    setStandupMode(next);
                    if (next && activeViewMode === "3d") focusPreset("standup");
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                    standupMode
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {standupMode ? "End standup" : "Standup"}
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleTogglePause()}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                    isPaused
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {isPaused ? "Resume" : "Pause"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
