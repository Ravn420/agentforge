import crypto from "crypto";
import type express from "express";
import type { OfficeEvent, OfficeEventKind, OfficeZoneId } from "../../shared/botTypes";

const EVENT_RETENTION_MS = 60 * 60 * 1000; // 60-minute rolling buffer
const MAX_BUFFER_EVENTS = 500;
const HEARTBEAT_MS = 20_000;

const SECRET_SCRUB_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/gi,
  /\b(?:sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z-]{16,}|AKIA[0-9A-Z]{16})\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/-]{20,}/gi,
  /\b((?:API_KEY|SECRET_KEY|ACCESS_TOKEN|PRIVATE_KEY|PASSWORD)\s*[:=]\s*["']?)[^\s"']{6,}/gi,
];

export function redactLikelySecrets(text: string, maxLen = 220): string {
  let out = String(text || "").replace(/\s+/g, " ").trim();
  for (const re of SECRET_SCRUB_PATTERNS) {
    out = out.replace(re, (match, prefix) => {
      if (typeof prefix === "string" && (prefix.startsWith("Bearer") || /[:=]/.test(prefix))) {
        return `${prefix}[redacted]`;
      }
      return "[redacted]";
    });
  }
  return out.slice(0, maxLen);
}

let seqCounter = 0;
let buffer: OfficeEvent[] = [];
const sseClients = new Set<express.Response>();
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let onPersistCallback: ((events: OfficeEvent[]) => void) | null = null;

function pruneBuffer() {
  const cutoff = Date.now() - EVENT_RETENTION_MS;
  buffer = buffer.filter((ev) => {
    const t = Date.parse(ev.timestamp);
    return Number.isFinite(t) && t >= cutoff;
  });
  if (buffer.length > MAX_BUFFER_EVENTS) {
    buffer = buffer.slice(buffer.length - MAX_BUFFER_EVENTS);
  }
}

export function hydrateOfficeEvents(
  initial: OfficeEvent[] | undefined,
  persistFn: (events: OfficeEvent[]) => void
) {
  onPersistCallback = persistFn;
  if (buffer.length === 0 && Array.isArray(initial) && initial.length > 0) {
    buffer = [...initial];
    pruneBuffer();
    seqCounter = buffer.reduce((max, ev) => Math.max(max, Number(ev.seq) || 0), 0);
  }
}

export function getOfficeEvents(sinceSeq?: number): OfficeEvent[] {
  pruneBuffer();
  if (typeof sinceSeq === "number" && Number.isFinite(sinceSeq) && sinceSeq > 0) {
    return buffer.filter((ev) => ev.seq > sinceSeq);
  }
  return [...buffer];
}

function broadcastSse(eventName: string, data: unknown) {
  if (sseClients.size === 0) return;
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

export function emitOfficeEvent(input: {
  kind: OfficeEventKind;
  botId?: string;
  targetBotId?: string;
  zone?: OfficeZoneId;
  summary: string;
  botStates?: Record<string, string>;
  ephemeral?: boolean;
}): OfficeEvent {
  seqCounter += 1;
  const event: OfficeEvent = {
    id: `oev-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
    seq: seqCounter,
    timestamp: new Date().toISOString(),
    kind: input.kind,
    botId: input.botId,
    targetBotId: input.targetBotId,
    zone: input.zone,
    summary: redactLikelySecrets(input.summary, 220),
    botStates: input.botStates,
  };

  if (!input.ephemeral) {
    buffer.push(event);
    pruneBuffer();
    if (onPersistCallback) {
      try {
        onPersistCallback(buffer.slice(-250));
      } catch {
        // non-fatal persistence failure
      }
    }
  }

  broadcastSse("office_event", event);
  return event;
}

export function broadcastOfficeRefresh(reason: string) {
  emitOfficeEvent({
    kind: "snapshot_dirty",
    summary: reason,
    ephemeral: true,
  });
}

function ensureHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    if (sseClients.size === 0) return;
    for (const res of sseClients) {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        sseClients.delete(res);
      }
    }
  }, HEARTBEAT_MS);
  if (typeof heartbeatTimer.unref === "function") {
    heartbeatTimer.unref();
  }
}

export function attachOfficeSseClient(
  req: express.Request,
  res: express.Response,
  initialPayload: unknown
) {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof (res as any).flushHeaders === "function") {
    (res as any).flushHeaders();
  }

  sseClients.add(res);
  ensureHeartbeat();

  try {
    res.write(`event: init\ndata: ${JSON.stringify(initialPayload)}\n\n`);
  } catch {
    sseClients.delete(res);
    return;
  }

  const cleanup = () => {
    sseClients.delete(res);
  };
  req.on("close", cleanup);
  res.on("close", cleanup);
  res.on("error", cleanup);
}

export function getOfficeSseClientCount(): number {
  return sseClients.size;
}
