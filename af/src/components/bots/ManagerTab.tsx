import React, { useEffect, useMemo, useRef, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type {
  BotProfile,
  DelegatedSubtaskStatus,
  ManagerDelegationRun,
  ManagerDelegationStatus,
} from "../../shared/botTypes";

interface ManagerTabProps {
  bots: BotProfile[];
  delegations: ManagerDelegationRun[];
  onRefresh: () => Promise<void>;
  onOpenKanban: () => void;
  onOpenApprovals: () => void;
  notify: (msg: string) => void;
}

const EXAMPLE_GOALS = [
  "Plan a clean user onboarding flow with UI specs, API endpoints, and a security checklist",
  "Audit our backend API design for reliability, auth gaps, and release readiness",
  "Research real-time collaboration approaches and recommend an implementation roadmap",
];

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return "";
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function getRunStatusMeta(status: ManagerDelegationStatus) {
  switch (status) {
    case "planning":
      return { label: "Planning subtasks…", cls: "text-violet-700", bar: "bg-violet-600" };
    case "delegating":
      return { label: "Delegating to bots…", cls: "text-blue-700", bar: "bg-blue-600" };
    case "synthesizing":
      return { label: "Synthesizing results…", cls: "text-violet-700", bar: "bg-violet-600" };
    case "completed":
      return { label: "Completed", cls: "text-emerald-700", bar: "bg-emerald-600" };
    case "approval_pending":
      return { label: "Approval pending", cls: "text-amber-700", bar: "bg-amber-500" };
    case "error":
      return { label: "Failed", cls: "text-rose-700", bar: "bg-rose-600" };
  }
}

function getSubtaskStatusMeta(status: DelegatedSubtaskStatus) {
  switch (status) {
    case "running":
      return { label: "Running…", cls: "text-blue-700" };
    case "done":
      return { label: "Done", cls: "text-emerald-700" };
    case "approval_pending":
      return { label: "Approval pending", cls: "text-amber-700" };
    case "error":
      return { label: "Error", cls: "text-rose-700" };
    case "skipped":
      return { label: "Skipped", cls: "text-slate-400" };
    default:
      return { label: "Queued", cls: "text-slate-500" };
  }
}

export const ManagerTab: React.FC<ManagerTabProps> = ({
  bots,
  delegations,
  onRefresh,
  onOpenKanban,
  onOpenApprovals,
  notify,
}) => {
  const defaultManager = useMemo(
    () =>
      bots.find((b) => b.isManager) ||
      bots.find((b) => b.id === "director") ||
      bots[0] ||
      null,
    [bots]
  );

  const [managerBotId, setManagerBotId] = useState<string>(defaultManager?.id || "");
  const [goal, setGoal] = useState("");
  const [addToKanban, setAddToKanban] = useState(true);
  const [showOptions, setShowOptions] = useState(false);
  const [excludedBotIds, setExcludedBotIds] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [liveRuns, setLiveRuns] = useState<ManagerDelegationRun[]>(delegations);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(delegations[0]?.id || null);
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setLiveRuns(delegations);
    if (!selectedRunId && delegations[0]?.id) {
      setSelectedRunId(delegations[0].id);
    }
  }, [delegations, selectedRunId]);

  useEffect(() => {
    if (!managerBotId && defaultManager?.id) {
      setManagerBotId(defaultManager.id);
    } else if (managerBotId && !bots.some((b) => b.id === managerBotId)) {
      setManagerBotId(defaultManager?.id || "");
    }
  }, [bots, managerBotId, defaultManager]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const activeManager =
    bots.find((b) => b.id === managerBotId) || defaultManager || null;

  const eligibleWorkers = useMemo(
    () => bots.filter((b) => b.id !== activeManager?.id),
    [bots, activeManager?.id]
  );

  const selectedWorkers = useMemo(
    () => eligibleWorkers.filter((w) => !excludedBotIds.includes(w.id)),
    [eligibleWorkers, excludedBotIds]
  );

  const activeRun =
    liveRuns.find((r) => r.id === selectedRunId) || liveRuns[0] || null;

  const isRunInFlight =
    submitting ||
    activeRun?.status === "planning" ||
    activeRun?.status === "delegating" ||
    activeRun?.status === "synthesizing";

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const startPolling = (beforeIds: Set<string>) => {
    stopPolling();
    pollTimerRef.current = setInterval(async () => {
      try {
        const res = await botsApi.listDelegations();
        const list = Array.isArray(res?.delegations) ? res.delegations : [];
        if (list.length > 0) {
          setLiveRuns(list);
          const newest = list.find((d) => !beforeIds.has(d.id)) || list[0];
          if (newest) setSelectedRunId(newest.id);
        }
      } catch {
        // Ignore transient poll errors while delegation POST completes
      }
    }, 1200);
  };

  const toggleWorker = (botId: string) => {
    setExcludedBotIds((prev) =>
      prev.includes(botId) ? prev.filter((id) => id !== botId) : [...prev, botId]
    );
  };

  const handleDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanGoal = goal.trim();
    if (!cleanGoal || submitting) return;
    if (selectedWorkers.length === 0) {
      setSubmitError("Enable at least one specialist bot to delegate tasks to.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    const beforeIds = new Set(liveRuns.map((r) => r.id));
    startPolling(beforeIds);

    try {
      const result = await botsApi.delegateGoal({
        goal: cleanGoal,
        managerBotId: activeManager?.id,
        candidateBotIds: selectedWorkers.map((w) => w.id),
        addToKanban,
      });
      setGoal("");
      setSelectedRunId(result.id);
      setLiveRuns((prev) => [result, ...prev.filter((r) => r.id !== result.id)]);
      await onRefresh();
      if (result.status === "approval_pending") {
        notify("Delegation paused — review approval in Tasks → Approvals");
      } else if (result.status === "error") {
        notify("Delegation finished with errors");
      } else {
        notify(
          `${result.managerBotName} delegated ${result.subtasks.length} tasks and synthesized results`
        );
      }
    } catch (err: any) {
      setSubmitError(err?.message || "Goal delegation failed.");
      await onRefresh();
    } finally {
      stopPolling();
      setSubmitting(false);
    }
  };

  const handleDeleteRun = async (id: string) => {
    try {
      await botsApi.deleteDelegation(id);
      setConfirmDeleteId(null);
      setLiveRuns((prev) => prev.filter((r) => r.id !== id));
      if (selectedRunId === id) {
        const next = liveRuns.find((r) => r.id !== id);
        setSelectedRunId(next?.id || null);
      }
      await onRefresh();
      notify("Deleted delegation record");
    } catch (err: any) {
      notify(err?.message || "Could not delete record");
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard");
    } catch {
      notify("Copy unavailable in this browser");
    }
  };

  const progressPercent = useMemo(() => {
    if (!activeRun) return 0;
    if (activeRun.status === "planning") return 15;
    if (activeRun.status === "delegating") {
      const total = Math.max(1, activeRun.subtasks.length);
      const finished = activeRun.subtasks.filter(
        (s) => s.status !== "pending" && s.status !== "running"
      ).length;
      return Math.min(85, 20 + Math.round((finished / total) * 65));
    }
    if (activeRun.status === "synthesizing") return 92;
    return 100;
  }, [activeRun]);

  const completedSubtasks = activeRun
    ? activeRun.subtasks.filter((s) => s.status === "done" || s.status === "approval_pending")
        .length
    : 0;

  return (
    <div className="space-y-6">
      {/* Header & Manager Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-tight text-slate-900">
            Manager Delegation
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Give the Manager bot a goal. It breaks down the work, delegates subtasks to the right specialists, and delivers one final summary.
          </p>
        </div>

        {bots.length > 0 && (
          <label className="flex items-center gap-2 text-[12px] text-slate-600 shrink-0 self-start sm:self-auto">
            <span className="font-medium">Manager</span>
            <select
              value={activeManager?.id || ""}
              onChange={(e) => setManagerBotId(e.target.value)}
              disabled={submitting}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/15"
            >
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.emoji} {b.name} ({b.role})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Goal Composer Card */}
      <form
        onSubmit={handleDelegate}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-violet-50 border border-violet-200 flex items-center justify-center text-[18px] shrink-0">
              {activeManager?.emoji || "👔"}
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-slate-900 truncate">
                Assign a goal to {activeManager?.name || "Manager"}
              </div>
              <div className="text-[12px] text-slate-500 tabular-nums truncate">
                Will delegate across {selectedWorkers.length} of {eligibleWorkers.length} specialist{" "}
                {eligibleWorkers.length === 1 ? "bot" : "bots"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="text-[12px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
          >
            {showOptions ? "Hide options" : "Options"}
          </button>
        </div>

        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          rows={3}
          maxLength={12000}
          disabled={submitting}
          placeholder="Describe your goal (e.g., Plan a new feature with research, UI design, backend API contract, and a security audit)…"
          className="w-full rounded-lg border border-slate-200 bg-slate-50 focus:bg-white px-3.5 py-2.5 text-[13px] text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-slate-900/15 resize-y"
        />

        {/* Quick Example Goals */}
        {!goal.trim() && !submitting && (
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_GOALS.map((ex, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setGoal(ex)}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11.5px] text-slate-600 text-left cursor-pointer transition-colors"
              >
                {ex.slice(0, 62)}…
              </button>
            ))}
          </div>
        )}

        {/* Expandable Delegation Options */}
        {showOptions && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <label className="flex items-center gap-2.5 text-[12.5px] text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={addToKanban}
                onChange={(e) => setAddToKanban(e.target.checked)}
                disabled={submitting}
              />
              <span>
                <span className="font-medium">Sync delegated subtasks to Kanban Board</span>
                <span className="block text-[11.5px] text-slate-500">
                  Tracks each bot’s task live in Tasks → Board.
                </span>
              </span>
            </label>

            <div className="space-y-1.5 pt-2 border-t border-slate-200">
              <div className="text-[12px] font-medium text-slate-700">
                Available specialist bots ({selectedWorkers.length}/{eligibleWorkers.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {eligibleWorkers.map((w) => {
                  const enabled = !excludedBotIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => toggleWorker(w.id)}
                      className={`px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        enabled
                          ? "border-slate-900 bg-white text-slate-900"
                          : "border-slate-200 bg-slate-100 text-slate-400"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="text-[14px] shrink-0">{w.emoji}</span>
                        <span className="min-w-0">
                          <span className="block text-[12px] font-medium truncate">{w.name}</span>
                          <span className="block text-[10.5px] truncate">{w.role}</span>
                        </span>
                      </span>
                      <span className="text-[11px] font-medium shrink-0">
                        {enabled ? "On" : "Off"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {submitError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[12.5px] text-rose-700">
            {submitError}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
          <p className="text-[12px] text-slate-500">
            Each specialist runs with their own role, skills, Brain context, and approval policy.
          </p>
          <button
            type="submit"
            disabled={submitting || !goal.trim() || !activeManager || selectedWorkers.length === 0}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-[12.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
          >
            {submitting && (
              <span className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
            )}
            <span>{submitting ? "Delegating goal…" : "Delegate Goal"}</span>
          </button>
        </div>
      </form>

      {/* Active / Selected Delegation + History */}
      {liveRuns.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-white text-center space-y-1.5">
          <p className="text-[14px] font-semibold text-slate-900">No delegated goals yet</p>
          <p className="text-[13px] text-slate-500 max-w-md mx-auto">
            Enter a goal above and {activeManager?.name || "the Manager bot"} will decompose it into tasks, assign the right bots, and summarize the outcome.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Active Delegation Detail */}
          {activeRun && (
            <section className="lg:col-span-8 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap text-[12px]">
                      <span className="font-semibold text-slate-900">
                        {activeRun.managerBotEmoji} {activeRun.managerBotName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className={`font-medium ${getRunStatusMeta(activeRun.status).cls}`}>
                        {getRunStatusMeta(activeRun.status).label}
                      </span>
                      {activeRun.durationMs ? (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {formatDuration(activeRun.durationMs)}
                          </span>
                        </>
                      ) : null}
                      {activeRun.startedAt && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-400">
                            {formatRelativeTime(activeRun.startedAt)}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-[14.5px] font-semibold text-slate-900 break-words">
                      {activeRun.goal}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeRun.addToKanban && (
                      <button
                        type="button"
                        onClick={onOpenKanban}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700 cursor-pointer"
                      >
                        View Board
                      </button>
                    )}
                    {activeRun.status === "approval_pending" && (
                      <button
                        type="button"
                        onClick={onOpenApprovals}
                        className="px-2.5 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[11.5px] font-medium text-amber-800 cursor-pointer"
                      >
                        Review Approvals
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px] text-slate-500 tabular-nums">
                    <span>{activeRun.planSummary}</span>
                    <span className="font-mono shrink-0 ml-2">
                      {activeRun.subtasks.length > 0
                        ? `${completedSubtasks}/${activeRun.subtasks.length} tasks`
                        : `${progressPercent}%`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        getRunStatusMeta(activeRun.status).bar
                      } ${isRunInFlight ? "animate-pulse" : ""}`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>

                {activeRun.error && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[12.5px] text-rose-700">
                    {activeRun.error}
                  </div>
                )}

                {/* Executive Summary */}
                {activeRun.finalSummary && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                        Manager Summary
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(activeRun.finalSummary)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11.5px] font-medium text-slate-700 cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-slate-900 bg-white border border-slate-200 rounded-lg p-3.5 max-h-80 overflow-y-auto">
                      {activeRun.finalSummary}
                    </pre>
                  </div>
                )}
              </div>

              {/* Delegated Subtasks */}
              <div className="space-y-2.5">
                <h4 className="text-[12px] font-medium uppercase tracking-wider text-slate-400">
                  Delegated Subtasks ({activeRun.subtasks.length})
                </h4>

                {activeRun.subtasks.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 text-[12.5px] text-slate-500 flex items-center gap-2.5">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-violet-600 animate-spin shrink-0" />
                    <span>{activeRun.managerBotName} is assigning tasks to your bots…</span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeRun.subtasks.map((task, idx) => {
                      const stMeta = getSubtaskStatusMeta(task.status);
                      const isExpanded =
                        expandedTaskIds[task.id] !== undefined
                          ? expandedTaskIds[task.id]
                          : task.status === "error" || task.status === "approval_pending";
                      return (
                        <article
                          key={`${activeRun.id}-${task.id}-${idx}`}
                          className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                  {idx + 1}.
                                </span>
                                <span className="text-[13.5px] font-semibold text-slate-900">
                                  {task.title}
                                </span>
                                <span className={`text-[11.5px] font-medium ${stMeta.cls}`}>
                                  {stMeta.label}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 flex-wrap text-[12px] text-slate-500">
                                <span className="font-medium text-slate-700">
                                  {task.assignedBotEmoji} {task.assignedBotName}
                                </span>
                                <span>({task.assignedBotRole})</span>
                                {task.dependsOn.length > 0 && (
                                  <span className="text-slate-400 font-mono text-[11px]">
                                    after {task.dependsOn.join(", ")}
                                  </span>
                                )}
                                {task.durationMs ? (
                                  <span className="text-slate-400 font-mono text-[11px] tabular-nums">
                                    {formatDuration(task.durationMs)}
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            {(task.output || task.error) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTaskIds((prev) => ({
                                    ...prev,
                                    [task.id]: !isExpanded,
                                  }))
                                }
                                className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-600 cursor-pointer shrink-0"
                              >
                                {isExpanded ? "Hide" : "Output"}
                              </button>
                            )}
                          </div>

                          <p className="text-[12px] text-slate-500 leading-snug">
                            <span className="font-medium text-slate-600">Why assigned:</span>{" "}
                            {task.reason}
                          </p>

                          {task.status === "running" && (
                            <div className="flex items-center gap-2 text-[12px] text-blue-700">
                              <span className="w-3 h-3 rounded-full border-2 border-blue-200 border-t-blue-700 animate-spin" />
                              <span>{task.assignedBotName} is working on this subtask…</span>
                            </div>
                          )}

                          {task.approvalId && (
                            <p className="text-[12px] text-amber-700">
                              Paused awaiting approval ({task.toolUsed || "tool action"}). Review in Tasks → Approvals.
                            </p>
                          )}

                          {isExpanded && task.error && (
                            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[12.5px] text-rose-700">
                              {task.error}
                            </div>
                          )}

                          {isExpanded && task.output && (
                            <pre className="whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-64 overflow-y-auto">
                              {task.output}
                            </pre>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Delegation History Rail */}
          <aside className="lg:col-span-4 space-y-2.5">
            <h4 className="text-[12px] font-medium uppercase tracking-wider text-slate-400">
              Recent Goals ({liveRuns.length})
            </h4>
            <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
              {liveRuns.map((run) => {
                const isSelected = activeRun?.id === run.id;
                const statusMeta = getRunStatusMeta(run.status);
                const isDeleting = confirmDeleteId === run.id;

                return (
                  <div
                    key={run.id}
                    className={`p-3.5 space-y-1.5 transition-colors ${
                      isSelected ? "bg-slate-50" : "hover:bg-slate-50/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedRunId(run.id)}
                      className="w-full text-left cursor-pointer space-y-1"
                    >
                      <div className="text-[12.5px] font-semibold text-slate-900 line-clamp-2">
                        {run.goal}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 flex-wrap tabular-nums">
                        <span>
                          {run.managerBotEmoji} {run.managerBotName}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className={statusMeta.cls}>{statusMeta.label}</span>
                        <span className="text-slate-300">·</span>
                        <span>{run.subtasks.length} tasks</span>
                        {run.startedAt && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-400">
                              {formatRelativeTime(run.startedAt)}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center justify-end gap-1">
                      {isDeleting ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDeleteRun(run.id)}
                            className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-medium cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-0.5 rounded border border-slate-200 text-slate-600 text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(run.id)}
                          className="text-[11px] text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
