import crypto from "crypto";
import type express from "express";
import { redactLikelySecrets } from "./officeEvents";
import type { TaskLiveEvent, TaskLiveEventKind } from "../../shared/botTypes";

const MAX_EVENTS_PER_TASK = 80;
const MAX_TASK_STREAMS = 200;
const HEARTBEAT_MS = 20_000;

interface TaskLiveChannel {
  turnCounter: number;
  activeStatus: string;
  updatedAt: string;
  events: TaskLiveEvent[];
  clients: Set<express.Response>;
}

const channels = new Map<string, TaskLiveChannel>();
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

export function isValidLiveTaskKey(key: string): boolean {
  return /^(kanban|bot):[a-zA-Z0-9_-]{1,80}$/.test(String(key || "").trim());
}

function getOrCreateChannel(taskKey: string): TaskLiveChannel {
  let ch = channels.get(taskKey);
  if (!ch) {
    if (channels.size >= MAX_TASK_STREAMS) {
      // Drop the oldest idle channel to bound memory
      for (const [k, v] of channels.entries()) {
        if (v.clients.size === 0) {
          channels.delete(k);
          break;
        }
      }
    }
    ch = {
      turnCounter: 0,
      activeStatus: "",
      updatedAt: new Date().toISOString(),
      events: [],
      clients: new Set(),
    };
    channels.set(taskKey, ch);
  }
  return ch;
}

function ensureHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    for (const ch of channels.values()) {
      for (const res of ch.clients) {
        try {
          res.write(`: ping ${Date.now()}\n\n`);
        } catch {
          ch.clients.delete(res);
        }
      }
    }
  }, HEARTBEAT_MS);
  if (typeof heartbeatTimer.unref === "function") {
    heartbeatTimer.unref();
  }
}

function broadcast(ch: TaskLiveChannel, eventName: string, payload: unknown) {
  if (ch.clients.size === 0) return;
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of ch.clients) {
    try {
      res.write(frame);
    } catch {
      ch.clients.delete(res);
    }
  }
}

export function startTaskTurn(taskKey: string, initialStatus: string): number {
  const ch = getOrCreateChannel(taskKey);
  ch.turnCounter += 1;
  ch.activeStatus = redactLikelySecrets(initialStatus, 180);
  ch.updatedAt = new Date().toISOString();
  broadcast(ch, "task_status", { activeStatus: ch.activeStatus, turnIndex: ch.turnCounter });
  return ch.turnCounter;
}

export function emitTaskEvent(
  taskKey: string,
  input: {
    turnIndex: number;
    kind: TaskLiveEventKind;
    title: string;
    detail?: string;
    status: TaskLiveEvent["status"];
    toolId?: string;
    argsPreview?: string;
    durationMs?: number;
  }
): TaskLiveEvent {
  const ch = getOrCreateChannel(taskKey);
  const ev: TaskLiveEvent = {
    id: `tev-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
    turnIndex: input.turnIndex,
    kind: input.kind,
    title: redactLikelySecrets(input.title, 180),
    detail: input.detail ? redactLikelySecrets(input.detail, 1200) : undefined,
    status: input.status,
    toolId: input.toolId ? String(input.toolId).slice(0, 64) : undefined,
    argsPreview: input.argsPreview ? redactLikelySecrets(input.argsPreview, 600) : undefined,
    timestamp: new Date().toISOString(),
    durationMs: input.durationMs,
  };
  ch.events.push(ev);
  if (ch.events.length > MAX_EVENTS_PER_TASK) {
    ch.events = ch.events.slice(ch.events.length - MAX_EVENTS_PER_TASK);
  }
  ch.updatedAt = ev.timestamp;
  if (ev.status === "running") {
    ch.activeStatus = ev.title;
  } else if (ev.kind === "done" || ev.kind === "error" || ev.kind === "approval") {
    ch.activeStatus = ev.kind === "approval" ? ev.title : "";
  }
  broadcast(ch, "task_event", {
    event: ev,
    activeStatus: ch.activeStatus,
  });
  return ev;
}

export function updateTaskEvent(
  taskKey: string,
  eventId: string,
  patch: Partial<Pick<TaskLiveEvent, "title" | "detail" | "status" | "durationMs">>
): TaskLiveEvent | null {
  const ch = channels.get(taskKey);
  if (!ch) return null;
  const ev = ch.events.find((e) => e.id === eventId);
  if (!ev) return null;
  if (patch.title !== undefined) ev.title = redactLikelySecrets(patch.title, 180);
  if (patch.detail !== undefined) ev.detail = redactLikelySecrets(patch.detail, 1200);
  if (patch.status !== undefined) ev.status = patch.status;
  if (patch.durationMs !== undefined) ev.durationMs = patch.durationMs;
  ch.updatedAt = new Date().toISOString();
  if (ev.status === "running") {
    ch.activeStatus = ev.title;
  }
  broadcast(ch, "task_event", {
    event: ev,
    activeStatus: ch.activeStatus,
  });
  return ev;
}

export function getTaskLiveSnapshot(taskKey: string): {
  events: TaskLiveEvent[];
  activeStatus: string;
  updatedAt?: string;
} {
  const ch = channels.get(taskKey);
  if (!ch) return { events: [], activeStatus: "" };
  return {
    events: [...ch.events],
    activeStatus: ch.activeStatus,
    updatedAt: ch.updatedAt,
  };
}

export function getTurnLiveEvents(taskKey: string, turnIndex: number): TaskLiveEvent[] {
  const ch = channels.get(taskKey);
  if (!ch) return [];
  return ch.events.filter((e) => e.turnIndex === turnIndex);
}

export function attachTaskLiveSse(
  req: express.Request,
  res: express.Response,
  taskKey: string
) {
  const ch = getOrCreateChannel(taskKey);
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof (res as any).flushHeaders === "function") {
    (res as any).flushHeaders();
  }

  ch.clients.add(res);
  ensureHeartbeat();

  try {
    res.write(
      `event: init\ndata: ${JSON.stringify({
        taskKey,
        events: ch.events,
        activeStatus: ch.activeStatus,
        updatedAt: ch.updatedAt,
      })}\n\n`
    );
  } catch {
    ch.clients.delete(res);
    return;
  }

  const cleanup = () => {
    ch.clients.delete(res);
  };
  req.on("close", cleanup);
  res.on("close", cleanup);
  res.on("error", cleanup);
}
