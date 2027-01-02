import React, { useEffect, useMemo, useRef, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type { LinkPreviewMeta, TaskLiveEvent, TaskLiveEventKind } from "../../shared/botTypes";

const linkPreviewCache = new Map<string, LinkPreviewMeta | null>();

const URL_REGEX = /https?:\/\/[^\s<>)"'`\]]+/gi;

export function extractHttpUrls(text: string): string[] {
  if (!text) return [];
  const matches = text.match(URL_REGEX);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?)]+$/g, "");
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const normalized = parsed.toString();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      out.push(normalized);
      if (out.length >= 4) break;
    } catch {
      continue;
    }
  }
  return out;
}

function getSafeDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, "");
  } catch {
    return rawUrl;
  }
}

export const SafeLinkPreviews: React.FC<{ text: string }> = ({ text }) => {
  const urls = useMemo(() => extractHttpUrls(text), [text]);
  const [metaMap, setMetaMap] = useState<Record<string, LinkPreviewMeta | null>>({});

  useEffect(() => {
    if (urls.length === 0) return;
    let cancelled = false;
    const initial: Record<string, LinkPreviewMeta | null> = {};
    const toFetch: string[] = [];

    for (const u of urls) {
      if (linkPreviewCache.has(u)) {
        initial[u] = linkPreviewCache.get(u) ?? null;
      } else {
        toFetch.push(u);
      }
    }

    if (Object.keys(initial).length > 0) {
      setMetaMap((prev) => ({ ...prev, ...initial }));
    }

    for (const u of toFetch) {
      botsApi
        .getLinkPreview(u)
        .then((res) => {
          const meta = res?.preview ?? null;
          linkPreviewCache.set(u, meta);
          if (!cancelled) {
            setMetaMap((prev) => ({ ...prev, [u]: meta }));
          }
        })
        .catch(() => {
          linkPreviewCache.set(u, null);
          if (!cancelled) {
            setMetaMap((prev) => ({ ...prev, [u]: null }));
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [urls]);

  if (urls.length === 0) return null;

  return (
    <div className="space-y-1.5 pt-1">
      <div className="text-[11px] font-medium text-slate-500">
        Links referenced ({urls.length})
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {urls.map((url) => {
          const meta = metaMap[url];
          const domain = meta?.domain || getSafeDomain(url);
          const title = meta?.title || domain;
          const siteLabel = meta?.siteName || domain;
          const isLoading = !(url in metaMap);

          return (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors px-3 py-2.5 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="truncate font-mono">{siteLabel}</span>
                <span className="shrink-0 text-slate-400">↗</span>
              </div>
              <div className="mt-0.5 text-[12.5px] font-medium text-slate-900 truncate">
                {isLoading ? "Loading preview…" : title}
              </div>
              {meta?.description ? (
                <p className="mt-0.5 text-[11.5px] text-slate-600 line-clamp-2 leading-snug">
                  {meta.description}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-slate-400 truncate font-mono">
                  {url}
                </p>
              )}
            </a>
          );
        })}
      </div>
    </div>
  );
};

function mergeLiveEvents(
  existing: TaskLiveEvent[],
  incoming: TaskLiveEvent[]
): TaskLiveEvent[] {
  if (incoming.length === 0) return existing;
  const byId = new Map<string, TaskLiveEvent>();
  for (const ev of existing) byId.set(ev.id, ev);
  for (const ev of incoming) byId.set(ev.id, ev);
  return Array.from(byId.values())
    .sort((a, b) => {
      if (a.turnIndex !== b.turnIndex) return a.turnIndex - b.turnIndex;
      return a.timestamp.localeCompare(b.timestamp);
    })
    .slice(-80);
}

export function useTaskLiveStream(
  taskKey: string | null,
  initialEvents?: TaskLiveEvent[],
  initialStatus?: string
): {
  events: TaskLiveEvent[];
  activeStatus: string;
  connected: boolean;
} {
  const [events, setEvents] = useState<TaskLiveEvent[]>(initialEvents || []);
  const [activeStatus, setActiveStatus] = useState<string>(initialStatus || "");
  const [connected, setConnected] = useState(false);
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (lastKeyRef.current !== taskKey) {
      lastKeyRef.current = taskKey;
      setEvents(initialEvents || []);
      setActiveStatus(initialStatus || "");
      return;
    }
    if (initialEvents && initialEvents.length > 0) {
      setEvents((prev) => mergeLiveEvents(prev, initialEvents));
    }
    if (initialStatus !== undefined && initialStatus !== "") {
      setActiveStatus(initialStatus);
    }
  }, [taskKey, initialEvents, initialStatus]);

  useEffect(() => {
    if (!taskKey || typeof EventSource === "undefined") {
      setConnected(false);
      return;
    }

    const url = `/api/bots/tasks/${encodeURIComponent(taskKey)}/stream`;
    const es = new EventSource(url);

    const onOpen = () => setConnected(true);
    const onError = () => setConnected(false);

    const onInit = (raw: MessageEvent) => {
      try {
        const data = JSON.parse(raw.data) as {
          events?: TaskLiveEvent[];
          activeStatus?: string;
        };
        if (Array.isArray(data.events)) {
          setEvents((prev) => mergeLiveEvents(prev, data.events || []));
        }
        if (typeof data.activeStatus === "string") {
          setActiveStatus(data.activeStatus);
        }
      } catch {
        // Ignore malformed SSE payloads
      }
    };

    const onTaskEvent = (raw: MessageEvent) => {
      try {
        const data = JSON.parse(raw.data) as {
          event?: TaskLiveEvent;
          activeStatus?: string;
        };
        if (data.event) {
          setEvents((prev) => mergeLiveEvents(prev, [data.event!]));
        }
        if (typeof data.activeStatus === "string") {
          setActiveStatus(data.activeStatus);
        }
      } catch {
        // Ignore malformed SSE payloads
      }
    };

    const onTaskStatus = (raw: MessageEvent) => {
      try {
        const data = JSON.parse(raw.data) as { activeStatus?: string };
        if (typeof data.activeStatus === "string") {
          setActiveStatus(data.activeStatus);
        }
      } catch {
        // Ignore malformed SSE payloads
      }
    };

    es.addEventListener("open", onOpen);
    es.addEventListener("error", onError);
    es.addEventListener("init", onInit as EventListener);
    es.addEventListener("task_event", onTaskEvent as EventListener);
    es.addEventListener("task_status", onTaskStatus as EventListener);

    return () => {
      es.removeEventListener("open", onOpen);
      es.removeEventListener("error", onError);
      es.removeEventListener("init", onInit as EventListener);
      es.removeEventListener("task_event", onTaskEvent as EventListener);
      es.removeEventListener("task_status", onTaskStatus as EventListener);
      es.close();
      setConnected(false);
    };
  }, [taskKey]);

  return { events, activeStatus, connected };
}

function getKindLabel(kind: TaskLiveEventKind): string {
  switch (kind) {
    case "thinking":
      return "Thinking";
    case "tool_call":
      return "Tool";
    case "tool_result":
      return "Result";
    case "memory":
      return "Memory";
    case "approval":
      return "Approval";
    case "fallback":
      return "Fallback";
    case "error":
      return "Error";
    case "done":
      return "Done";
    default:
      return "Status";
  }
}

function getKindTone(kind: TaskLiveEventKind, status: TaskLiveEvent["status"]): string {
  if (status === "error" || kind === "error") return "text-rose-700";
  if (status === "pending" || kind === "approval") return "text-amber-700";
  if (status === "running") return "text-blue-700";
  if (kind === "memory") return "text-violet-700";
  if (kind === "fallback") return "text-amber-700";
  if (kind === "done") return "text-emerald-700";
  if (kind === "thinking") return "text-slate-600";
  return "text-slate-700";
}

function getStatusDot(status: TaskLiveEvent["status"]): string {
  switch (status) {
    case "running":
      return "bg-blue-600 animate-pulse";
    case "pending":
      return "bg-amber-500";
    case "error":
      return "bg-rose-600";
    case "done":
    default:
      return "bg-emerald-600";
  }
}

function formatDuration(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

interface TurnGroup {
  turnIndex: number;
  events: TaskLiveEvent[];
  isFinished: boolean;
  hasRunning: boolean;
  hasError: boolean;
  hasPending: boolean;
  toolCount: number;
  memoryCount: number;
  totalDurationMs: number;
  summaryTitle: string;
}

const LiveEventRow: React.FC<{ ev: TaskLiveEvent }> = ({ ev }) => {
  const hasExpandable = Boolean(ev.detail || ev.argsPreview);
  const [expanded, setExpanded] = useState(
    ev.status === "error" || (ev.kind === "tool_call" && ev.status === "running")
  );

  useEffect(() => {
    if (ev.status === "error") setExpanded(true);
  }, [ev.status]);

  return (
    <div className="px-3.5 py-2 space-y-1.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <span
            className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${getStatusDot(ev.status)}`}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
              <span className={`font-semibold ${getKindTone(ev.kind, ev.status)}`}>
                {getKindLabel(ev.kind)}
              </span>
              {ev.toolId && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[11px] text-slate-600">{ev.toolId}</span>
                </>
              )}
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-800 break-words">{ev.title}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums text-slate-400">
          {ev.durationMs ? <span>{formatDuration(ev.durationMs)}</span> : null}
          {!ev.durationMs && ev.status === "running" ? (
            <span className="text-blue-600 font-sans font-medium">live</span>
          ) : null}
          <span className="hidden sm:inline">{formatClock(ev.timestamp)}</span>
          {hasExpandable && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="font-sans text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {expanded ? "Hide" : "Show"}
            </button>
          )}
        </div>
      </div>

      {hasExpandable && expanded && (
        <div className="pl-3.5 space-y-1.5">
          {ev.argsPreview && (
            <div className="space-y-0.5">
              <div className="text-[10.5px] font-medium uppercase tracking-wide text-slate-400">
                Args
              </div>
              <pre className="text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 overflow-x-auto max-h-36 whitespace-pre-wrap break-words">
                {ev.argsPreview}
              </pre>
            </div>
          )}
          {ev.detail && (
            <div className="space-y-0.5">
              <div className="text-[10.5px] font-medium uppercase tracking-wide text-slate-400">
                {ev.kind === "thinking"
                  ? "Reasoning"
                  : ev.kind === "tool_call"
                  ? "Result"
                  : "Details"}
              </div>
              <pre className="text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 overflow-x-auto max-h-48 whitespace-pre-wrap break-words">
                {ev.detail}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface LiveTaskTimelineProps {
  events: TaskLiveEvent[];
  activeStatus?: string;
  isRunning?: boolean;
  title?: string;
}

export const LiveTaskTimeline: React.FC<LiveTaskTimelineProps> = ({
  events,
  activeStatus = "",
  isRunning = false,
  title = "Live Activity",
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const runStartRef = useRef<number | null>(null);
  const [openTurns, setOpenTurns] = useState<Record<number, boolean>>({});

  const showActiveBanner = Boolean(isRunning || activeStatus);

  useEffect(() => {
    if (!showActiveBanner) {
      runStartRef.current = null;
      setElapsedSec(0);
      return;
    }
    if (runStartRef.current === null) {
      runStartRef.current = Date.now();
    }
    const tick = () => {
      if (runStartRef.current !== null) {
        setElapsedSec(Math.floor((Date.now() - runStartRef.current) / 1000));
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [showActiveBanner]);

  const turns: TurnGroup[] = useMemo(() => {
    const map = new Map<number, TaskLiveEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.turnIndex) || [];
      list.push(ev);
      map.set(ev.turnIndex, list);
    }

    const sortedIndices = Array.from(map.keys()).sort((a, b) => a - b);
    return sortedIndices.map((turnIndex) => {
      const list = map.get(turnIndex) || [];
      const hasRunning = list.some((e) => e.status === "running");
      const hasError = list.some((e) => e.status === "error" || e.kind === "error");
      const hasPending = list.some((e) => e.status === "pending" || e.kind === "approval");
      const hasDone = list.some((e) => e.kind === "done");
      const toolCount = list.filter((e) => e.kind === "tool_call").length;
      const memoryCount = list.filter((e) => e.kind === "memory").length;

      let totalDurationMs = 0;
      const doneEv = [...list].reverse().find((e) => e.kind === "done" && e.durationMs);
      if (doneEv?.durationMs) {
        totalDurationMs = doneEv.durationMs;
      } else if (list.length >= 2) {
        const start = Date.parse(list[0].timestamp);
        const end = Date.parse(list[list.length - 1].timestamp);
        if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
          totalDurationMs = end - start;
        }
      }

      const lastEv = list[list.length - 1];
      const summaryTitle = lastEv?.title || "Turn activity";
      const isFinished = !hasRunning && (hasDone || hasError || hasPending);

      return {
        turnIndex,
        events: list,
        isFinished,
        hasRunning,
        hasError,
        hasPending,
        toolCount,
        memoryCount,
        totalDurationMs,
        summaryTitle,
      };
    });
  }, [events]);

  const latestTurnIndex = turns.length > 0 ? turns[turns.length - 1].turnIndex : null;

  const isTurnExpanded = (turn: TurnGroup): boolean => {
    if (turn.turnIndex in openTurns) {
      return openTurns[turn.turnIndex];
    }
    // Automatically fold finished earlier turns; keep running or latest turn expanded
    if (turn.hasRunning) return true;
    if (turn.turnIndex === latestTurnIndex && !isRunning) return true;
    if (turn.turnIndex === latestTurnIndex && showActiveBanner) return true;
    return false;
  };

  const toggleTurn = (turn: TurnGroup) => {
    const next = !isTurnExpanded(turn);
    setOpenTurns((prev) => ({ ...prev, [turn.turnIndex]: next }));
  };

  const handleFoldAll = () => {
    const next: Record<number, boolean> = {};
    for (const t of turns) next[t.turnIndex] = false;
    setOpenTurns(next);
  };

  const handleExpandAll = () => {
    const next: Record<number, boolean> = {};
    for (const t of turns) next[t.turnIndex] = true;
    setOpenTurns(next);
  };

  if (!showActiveBanner && turns.length === 0) return null;

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[12px] font-semibold text-slate-800">{title}</h3>
          {turns.length > 0 && (
            <span className="text-[11.5px] font-mono tabular-nums text-slate-400">
              {turns.length} {turns.length === 1 ? "turn" : "turns"}
            </span>
          )}
        </div>

        {turns.length > 1 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleFoldAll}
              className="text-[11.5px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Fold all
            </button>
            <span className="text-slate-300 text-[11px]" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={handleExpandAll}
              className="text-[11.5px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Expand all
            </button>
          </div>
        )}
      </div>

      {/* Current live status strip */}
      {showActiveBanner && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full bg-blue-600 animate-pulse shrink-0"
              aria-hidden="true"
            />
            <span className="text-[12.5px] font-medium text-slate-900 truncate">
              {activeStatus || "Working on task…"}
            </span>
          </div>
          <span className="text-[11.5px] font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
            {elapsedSec}s
          </span>
        </div>
      )}

      {/* Turn groups (finished earlier turns auto-fold) */}
      <div className="space-y-2">
        {turns.map((turn) => {
          const expanded = isTurnExpanded(turn);
          const statusLabel = turn.hasRunning
            ? "Running"
            : turn.hasError
            ? "Error"
            : turn.hasPending
            ? "Approval"
            : turn.isFinished
            ? "Finished"
            : "Active";

          const statusCls = turn.hasRunning
            ? "text-blue-700"
            : turn.hasError
            ? "text-rose-700"
            : turn.hasPending
            ? "text-amber-700"
            : "text-emerald-700";

          return (
            <div
              key={turn.turnIndex}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleTurn(turn)}
                aria-expanded={expanded}
                className="w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-[12px]">
                  <span className="font-mono tabular-nums text-slate-400">
                    {expanded ? "▾" : "▸"}
                  </span>
                  <span className="font-semibold text-slate-900">
                    Turn {turn.turnIndex}
                  </span>
                  <span className={`font-medium ${statusCls}`}>{statusLabel}</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    {turn.events.length} {turn.events.length === 1 ? "event" : "events"}
                    {turn.toolCount > 0 ? ` · ${turn.toolCount} tool${turn.toolCount > 1 ? "s" : ""}` : ""}
                    {turn.memoryCount > 0 ? ` · ${turn.memoryCount} memory` : ""}
                  </span>
                  {!expanded && (
                    <>
                      <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-400 truncate max-w-[220px] hidden sm:inline">
                        {turn.summaryTitle}
                      </span>
                    </>
                  )}
                </div>

                <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                  {turn.totalDurationMs > 0 ? formatDuration(turn.totalDurationMs) : ""}
                </span>
              </button>

              {expanded && (
                <div className="border-t border-slate-100 divide-y divide-slate-100">
                  {turn.events.map((ev) => (
                    <LiveEventRow key={ev.id} ev={ev} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
