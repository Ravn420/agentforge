import React, { useCallback, useEffect, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type {
  BotKanbanItem,
  BotProfile,
  KanbanColumn,
  KanbanTaskDetail,
} from "../../shared/botTypes";
import { LiveTaskTimeline, SafeLinkPreviews, useTaskLiveStream } from "./LiveTaskTimeline";

interface KanbanCardDetailModalProps {
  taskId: string | null;
  initialItem: BotKanbanItem | null;
  bots: BotProfile[];
  onClose: () => void;
  onBoardRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

const COLUMN_STAGES: Array<{ id: KanbanColumn; label: string }> = [
  { id: "backlog", label: "Backlog" },
  { id: "queued", label: "Queued" },
  { id: "running", label: "Running" },
  { id: "approval", label: "Approval" },
  { id: "done", label: "Done" },
];

function getColumnStatusMeta(column: KanbanColumn): { label: string; textCls: string } {
  switch (column) {
    case "backlog":
      return { label: "In Backlog", textCls: "text-slate-600" };
    case "queued":
      return { label: "Queued for Execution", textCls: "text-slate-800" };
    case "running":
      return { label: "Running Now", textCls: "text-blue-700" };
    case "approval":
      return { label: "Waiting Approval", textCls: "text-amber-700" };
    case "done":
      return { label: "Completed", textCls: "text-emerald-700" };
  }
}

function formatTimestamp(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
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

export const KanbanCardDetailModal: React.FC<KanbanCardDetailModalProps> = ({
  taskId,
  initialItem,
  bots,
  onClose,
  onBoardRefresh,
  notify,
}) => {
  const [detail, setDetail] = useState<KanbanTaskDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editColumn, setEditColumn] = useState<Exclude<KanbanColumn, "running">>("queued");
  const [editBotId, setEditBotId] = useState<string>("atlas");
  const [savingMove, setSavingMove] = useState(false);
  const [dispatchingThis, setDispatchingThis] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [approvalNote, setApprovalNote] = useState("");
  const [decidingApproval, setDecidingApproval] = useState(false);
  const [showApprovalArgs, setShowApprovalArgs] = useState(false);

  const loadDetail = useCallback(async (id: string, quiet = false) => {
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await botsApi.getKanbanTaskDetail(id);
      setDetail(data);
      setError(null);
    } catch (err: any) {
      if (!quiet) {
        setError(err?.message || "Could not load task details.");
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!taskId) {
      setDetail(null);
      setConfirmDelete(false);
      setShowApprovalArgs(false);
      setApprovalNote("");
      return;
    }
    void loadDetail(taskId);
  }, [taskId, loadDetail]);

  const item = detail?.item || initialItem;

  useEffect(() => {
    if (!item) return;
    if (item.column !== "running") {
      setEditColumn(item.column);
    }
    setEditBotId(item.assignedBotId || bots[0]?.id || "atlas");
  }, [item?.id, item?.column, item?.assignedBotId, bots]);

  useEffect(() => {
    if (!taskId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [taskId, onClose]);

  const isRunning = item?.column === "running" || dispatchingThis;

  const liveStream = useTaskLiveStream(
    taskId ? `kanban:${taskId}` : null,
    detail?.liveEvents,
    detail?.liveStatus
  );

  // Poll automatically while this task is actively running
  useEffect(() => {
    if (!taskId || !isRunning) return;
    const timer = setInterval(() => {
      void loadDetail(taskId, true);
      void onBoardRefresh();
    }, 1800);
    return () => clearInterval(timer);
  }, [taskId, isRunning, loadDetail, onBoardRefresh]);

  if (!taskId || !item) return null;

  const assignedBot = bots.find((b) => b.id === item.assignedBotId);
  const statusMeta = getColumnStatusMeta(item.column);
  const stageIdx = COLUMN_STAGES.findIndex((s) => s.id === item.column);
  const hasDirtyAssignment =
    (item.column !== "running" && editColumn !== item.column) ||
    editBotId !== (item.assignedBotId || "atlas");

  const steps = detail?.steps || [];
  const messages = detail?.messages || [];
  const deliverables = detail?.deliverables || [];
  const approval = detail?.approval || null;
  const delegation = detail?.delegation || null;
  const events = detail?.events || [];

  const doneStepsCount = steps.filter((s) => s.status === "done").length;

  const handleSaveChanges = async () => {
    if (item.column === "running") return;
    setSavingMove(true);
    try {
      await botsApi.moveKanbanTask(item.id, editColumn, editBotId);
      await Promise.all([loadDetail(item.id, true), onBoardRefresh()]);
      notify("Updated card status");
    } catch (err: any) {
      notify(err?.message || "Could not update card");
    } finally {
      setSavingMove(false);
    }
  };

  const handleRunTask = async () => {
    setDispatchingThis(true);
    try {
      const res = await botsApi.dispatchKanban(item.id);
      await Promise.all([loadDetail(item.id, true), onBoardRefresh()]);
      notify(res.message);
    } catch (err: any) {
      await Promise.all([loadDetail(item.id, true), onBoardRefresh()]);
      notify(err?.message || "Task execution failed");
    } finally {
      setDispatchingThis(false);
    }
  };

  const handleDeleteTask = async () => {
    setDeleting(true);
    try {
      await botsApi.deleteKanbanTask(item.id);
      await onBoardRefresh();
      notify("Deleted task");
      onClose();
    } catch (err: any) {
      notify(err?.message || "Could not delete task");
    } finally {
      setDeleting(false);
    }
  };

  const handleDecideApproval = async (decision: "approved" | "denied") => {
    if (!approval) return;
    setDecidingApproval(true);
    try {
      await botsApi.decideApproval(approval.id, decision, approvalNote.trim() || undefined);
      await Promise.all([loadDetail(item.id, true), onBoardRefresh()]);
      notify(decision === "approved" ? "Approval granted" : "Approval denied");
    } catch (err: any) {
      notify(err?.message || "Approval decision failed");
    } finally {
      setDecidingApproval(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kanban-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <h2
              id="kanban-detail-title"
              className="text-[16px] font-semibold text-slate-900 leading-snug break-words"
            >
              {item.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500">
              <span className={`font-semibold ${statusMeta.textCls}`}>
                {statusMeta.label}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {assignedBot ? `${assignedBot.emoji} ${assignedBot.name}` : item.assignedBotId || "Unassigned"}
              </span>
              {item.when && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.when}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[11.5px]">
                Updated {formatRelativeTime(item.updatedAt) || formatTimestamp(item.updatedAt)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDetail(item.id)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && !detail && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadDetail(item.id)}
                className="px-3 py-1 rounded-lg border border-rose-200 bg-white text-[12px] font-medium text-rose-700 cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Workflow Stage Progress */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-semibold text-slate-800">Progress & Stage</span>
              <span className="font-mono tabular-nums text-slate-500">
                {steps.length > 0
                  ? `${doneStepsCount} of ${steps.length} steps complete`
                  : `Stage ${Math.max(1, stageIdx + 1)} of ${COLUMN_STAGES.length}`}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {COLUMN_STAGES.map((stage, idx) => {
                const isCurrent = stage.id === item.column;
                const isDoneStage = item.column === "done" || idx < stageIdx;
                // Approval stage is skipped cleanly when going Running -> Done without an approval
                const isSkippedApproval =
                  stage.id === "approval" && item.column === "done" && !approval;

                let barCls = "bg-slate-200";
                let labelCls = "text-slate-400";
                if (isCurrent) {
                  if (stage.id === "running") {
                    barCls = "bg-blue-600";
                    labelCls = "text-blue-700 font-semibold";
                  } else if (stage.id === "approval") {
                    barCls = "bg-amber-500";
                    labelCls = "text-amber-700 font-semibold";
                  } else if (stage.id === "done") {
                    barCls = "bg-emerald-600";
                    labelCls = "text-emerald-700 font-semibold";
                  } else {
                    barCls = "bg-slate-900";
                    labelCls = "text-slate-900 font-semibold";
                  }
                } else if (isDoneStage && !isSkippedApproval) {
                  barCls = "bg-emerald-600";
                  labelCls = "text-slate-700 font-medium";
                }

                return (
                  <div key={stage.id} className="space-y-1">
                    <div className={`h-1.5 rounded-full transition-colors ${barCls}`} />
                    <div className={`text-[11px] truncate ${labelCls}`}>
                      {stage.label}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Stage / Assignee / Dispatch / Delete Controls */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Task stage"
                  disabled={item.column === "running" || savingMove}
                  value={item.column === "running" ? "queued" : editColumn}
                  onChange={(e) =>
                    setEditColumn(e.target.value as Exclude<KanbanColumn, "running">)
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-800 disabled:opacity-50"
                >
                  <option value="backlog">Backlog</option>
                  <option value="queued">Queued</option>
                  <option value="approval">Approval</option>
                  <option value="done">Done</option>
                </select>

                <select
                  aria-label="Assigned bot"
                  disabled={item.column === "running" || savingMove}
                  value={editBotId}
                  onChange={(e) => setEditBotId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-800 disabled:opacity-50"
                >
                  {bots.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.emoji} {b.name}
                    </option>
                  ))}
                </select>

                {hasDirtyAssignment && item.column !== "running" && (
                  <button
                    type="button"
                    disabled={savingMove}
                    onClick={() => void handleSaveChanges()}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {savingMove ? "Saving…" : "Save"}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(item.column === "queued" || item.column === "backlog") && (
                  <button
                    type="button"
                    disabled={dispatchingThis}
                    onClick={() => void handleRunTask()}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {dispatchingThis ? "Running…" : "Run task"}
                  </button>
                )}

                {item.column !== "running" &&
                  (confirmDelete ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void handleDeleteTask()}
                        className="px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {deleting ? "Deleting…" : "Confirm delete"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-rose-200 hover:text-rose-700 text-[12px] font-medium text-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Delete
                    </button>
                  ))}
              </div>
            </div>
          </section>

          {/* Live Thinking, Tool Calls & Memory Updates */}
          {(isRunning || liveStream.events.length > 0 || Boolean(liveStream.activeStatus)) && (
            <section className="pt-4 border-t border-slate-100">
              <LiveTaskTimeline
                events={liveStream.events}
                activeStatus={liveStream.activeStatus}
                isRunning={isRunning}
                title="Live Activity"
              />
            </section>
          )}

          {/* Goal / Prompt */}
          <section className="pt-4 border-t border-slate-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <h3 className="font-semibold text-slate-800">Task Goal</h3>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                Created {formatTimestamp(item.createdAt)}
              </span>
            </div>
            <p className="text-[13px] text-slate-700 whitespace-pre-wrap leading-relaxed">
              {item.goal}
            </p>
          </section>

          {/* Error Notice (if any) */}
          {item.errorMessage && (
            <section className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 space-y-1">
              <div className="text-[12px] font-semibold text-rose-800">
                Latest Execution Error
              </div>
              <p className="text-[12.5px] text-rose-700 whitespace-pre-wrap">
                {item.errorMessage}
              </p>
            </section>
          )}

          {/* Latest Output */}
          {item.lastOutput && (
            <section className="pt-4 border-t border-slate-100 space-y-2">
              <h3 className="text-[12px] font-semibold text-slate-800">Latest Output</h3>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[12.5px] text-slate-800 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                {item.lastOutput}
              </div>
              <SafeLinkPreviews text={item.lastOutput} />
            </section>
          )}

          {/* Linked Approval Gate */}
          {approval && (
            <section className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12px] font-semibold text-slate-800">Approval Request</h3>
                <span
                  className={`text-[12px] font-medium capitalize ${
                    approval.status === "approved"
                      ? "text-emerald-700"
                      : approval.status === "denied"
                      ? "text-rose-700"
                      : "text-amber-700"
                  }`}
                >
                  {approval.status}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[13px] font-medium text-slate-900">
                      {approval.botName} wants to run <span className="font-mono">{approval.toolName}</span>
                    </div>
                    <p className="text-[12px] text-slate-600">{approval.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowApprovalArgs((v) => !v)}
                    className="text-[12px] text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {showApprovalArgs ? "Hide args" : "View args"}
                  </button>
                </div>

                {showApprovalArgs && (
                  <pre className="text-[11px] font-mono bg-slate-50 p-2.5 rounded-lg border border-slate-200 overflow-x-auto">
                    {JSON.stringify(approval.args, null, 2)}
                  </pre>
                )}

                {approval.executionResult && (
                  <div className="text-[12px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 whitespace-pre-wrap">
                    {approval.executionResult}
                  </div>
                )}

                {approval.status === "pending" && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      value={approvalNote}
                      onChange={(e) => setApprovalNote(e.target.value)}
                      placeholder="Optional note..."
                      className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg border border-slate-200 text-[12px]"
                    />
                    <button
                      type="button"
                      disabled={decidingApproval}
                      onClick={() => void handleDecideApproval("denied")}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-[12px] font-medium text-rose-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Deny
                    </button>
                    <button
                      type="button"
                      disabled={decidingApproval}
                      onClick={() => void handleDecideApproval("approved")}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Approve
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Linked Manager Delegation Context */}
          {delegation && (
            <section className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <h3 className="font-semibold text-slate-800">
                  Delegated by {delegation.managerBotEmoji} {delegation.managerBotName}
                </h3>
                <span className="font-mono tabular-nums text-slate-500">
                  {delegation.subtask.modelUsed || ""}
                  {delegation.subtask.durationMs
                    ? `${delegation.subtask.modelUsed ? " · " : ""}${(
                        delegation.subtask.durationMs / 1000
                      ).toFixed(1)}s`
                    : ""}
                </span>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 space-y-1.5 text-[12px]">
                <div className="text-slate-800">
                  <span className="font-medium">Goal:</span> {delegation.goal}
                </div>
                <div className="text-slate-600">
                  <span className="font-medium text-slate-700">Reason:</span>{" "}
                  {delegation.subtask.reason}
                </div>
                {delegation.subtask.dependsOn.length > 0 && (
                  <div className="text-slate-500 font-mono text-[11px]">
                    Depends on: {delegation.subtask.dependsOn.join(", ")}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Execution Steps */}
          {steps.length > 0 && (
            <section className="pt-4 border-t border-slate-100 space-y-2">
              <h3 className="text-[12px] font-semibold text-slate-800">
                Execution Steps ({steps.length})
              </h3>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                {steps.map((step, idx) => (
                  <div key={step.id} className="px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="font-medium text-slate-900">
                        <span className="font-mono tabular-nums text-slate-400 mr-1.5">
                          {String(idx + 1).padStart(2, "0")}.
                        </span>
                        {step.title}
                      </div>
                      <span
                        className={`text-[11px] font-medium capitalize shrink-0 ${
                          step.status === "done"
                            ? "text-emerald-700"
                            : step.status === "running"
                            ? "text-blue-700"
                            : step.status === "failed"
                            ? "text-rose-700"
                            : "text-slate-500"
                        }`}
                      >
                        {step.status}
                      </span>
                    </div>
                    {step.description && (
                      <p className="text-[11.5px] text-slate-600">{step.description}</p>
                    )}
                    {step.completed_at && (
                      <div className="text-[10.5px] font-mono tabular-nums text-slate-400">
                        Completed {formatTimestamp(step.completed_at)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Deliverables */}
          {deliverables.length > 0 && (
            <section className="pt-4 border-t border-slate-100 space-y-2">
              <h3 className="text-[12px] font-semibold text-slate-800">
                Deliverables ({deliverables.length})
              </h3>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                {deliverables.map((del) => (
                  <div key={del.id} className="px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-medium text-slate-900">{del.name}</span>
                      <span className="text-[11px] font-mono text-slate-400">{del.file_type}</span>
                    </div>
                    {del.content && (
                      <pre className="text-[11px] font-mono text-slate-700 bg-slate-50 p-2 rounded-lg overflow-x-auto max-h-40">
                        {del.content}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Chronological Progress & Activity Timeline */}
          <section className="pt-4 border-t border-slate-100 space-y-2">
            <h3 className="text-[12px] font-semibold text-slate-800">Progress Log</h3>
            {loading && !detail ? (
              <div className="py-4 text-[12px] text-slate-400">Loading activity…</div>
            ) : messages.length === 0 && events.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-4 text-[12px] text-slate-500">
                No execution logs recorded yet. Move this task to Queued and click Run task to begin.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                {messages.map((m) => (
                  <div key={m.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[11px] font-medium text-slate-500">
                        {m.role === "agent"
                          ? `${assignedBot?.name || "Bot"} output`
                          : m.role === "user"
                          ? "User"
                          : "Progress update"}
                      </div>
                      <p className="text-[12px] text-slate-800 whitespace-pre-wrap break-words">
                        {m.content}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                      {formatTimestamp(m.created_at)}
                    </span>
                  </div>
                ))}
                {messages.length === 0 &&
                  events.map((ev) => (
                    <div key={ev.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                      <p className="text-[12px] text-slate-700">{ev.summary}</p>
                      <span className="text-[10.5px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                        {formatTimestamp(ev.timestamp)}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
