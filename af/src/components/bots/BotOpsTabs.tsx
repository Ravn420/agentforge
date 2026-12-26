import React, { useState } from "react";
import { botsApi } from "../../utils/botsApi";
import { KanbanCardDetailModal } from "./KanbanCardDetailModal";
import type {
  ApprovalPolicy,
  ApprovalRequest,
  BotKanbanItem,
  BotProfile,
  BotRoutine,
  KanbanColumn,
} from "../../shared/botTypes";

const KANBAN_COLUMNS: Array<{ id: KanbanColumn; label: string }> = [
  { id: "backlog", label: "Backlog" },
  { id: "queued", label: "Queued" },
  { id: "running", label: "Running" },
  { id: "approval", label: "Approval" },
  { id: "done", label: "Done" },
];

interface KanbanTabProps {
  items: BotKanbanItem[];
  bots: BotProfile[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export const BotKanbanTab: React.FC<KanbanTabProps> = ({
  items,
  bots,
  onRefresh,
  notify,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [assignedBotId, setAssignedBotId] = useState(bots[0]?.id || "atlas");
  const [dispatching, setDispatching] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const selectedItem = items.find((i) => i.id === selectedTaskId) || null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify("Enter a task title");
      return;
    }
    try {
      await botsApi.createKanbanTask({
        title: title.trim(),
        goal: goal.trim() || title.trim(),
        assignedBotId,
        column: "queued",
      });
      setTitle("");
      setGoal("");
      setShowAdd(false);
      await onRefresh();
      notify("Task queued");
    } catch (err: any) {
      notify(err?.message || "Failed to add task");
    }
  };

  const handleMove = async (taskId: string, col: KanbanColumn) => {
    if (col === "running") {
      notify("Use Run next to start queued tasks.");
      return;
    }
    try {
      await botsApi.moveKanbanTask(taskId, col);
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Could not move task");
    }
  };

  const handleDispatch = async () => {
    setDispatching(true);
    try {
      const res = await botsApi.dispatchKanban();
      await onRefresh();
      notify(res.message);
    } catch (err: any) {
      notify(err?.message || "Could not run next task");
    } finally {
      setDispatching(false);
    }
  };

  const queuedCount = items.filter((i) => i.column === "queued").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-slate-500">
          Drag tasks between columns. Only <span className="font-medium text-slate-700">Run next</span> moves work into Running.
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-800 cursor-pointer"
          >
            {showAdd ? "Cancel" : "New task"}
          </button>
          <button
            type="button"
            disabled={dispatching || queuedCount === 0}
            onClick={handleDispatch}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer disabled:opacity-45"
          >
            {dispatching ? "Running..." : "Run next"}
          </button>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="p-4 rounded-xl border border-slate-200 bg-white grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="md:col-span-4 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none"
          />
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Goal or details (optional)"
            className="md:col-span-4 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none"
          />
          <select
            value={assignedBotId}
            onChange={(e) => setAssignedBotId(e.target.value)}
            className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px]"
          >
            {bots.map((b) => (
              <option key={b.id} value={b.id}>
                {b.emoji} {b.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="md:col-span-2 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer"
          >
            Add task
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {KANBAN_COLUMNS.map((col) => {
          const colItems = items.filter((i) => i.column === col.id);
          return (
            <div
              key={col.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragId) {
                  void handleMove(dragId, col.id);
                  setDragId(null);
                }
              }}
              className="rounded-xl bg-slate-100/80 p-3 min-h-[300px] flex flex-col gap-2.5"
            >
              <div className="px-1 flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-slate-900">{col.label}</span>
                <span className="text-[11.5px] font-mono tabular-nums text-slate-500">
                  {colItems.length}
                </span>
              </div>

              <div className="space-y-2 flex-1">
                {colItems.map((item) => {
                  const bot = bots.find((b) => b.id === item.assignedBotId);
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      draggable={col.id !== "running"}
                      onDragStart={() => setDragId(item.id)}
                      onClick={() => setSelectedTaskId(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedTaskId(item.id);
                        }
                      }}
                      className="p-3 rounded-lg bg-white border border-slate-200 hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 space-y-2 cursor-pointer transition-colors"
                    >
                      <div className="text-[12.5px] font-semibold text-slate-900 leading-snug">
                        {item.title}
                      </div>
                      {item.goal && item.goal !== item.title && (
                        <p className="text-[11.5px] text-slate-500 line-clamp-2">{item.goal}</p>
                      )}
                      {item.errorMessage && (
                        <p className="text-[11px] text-rose-700 pt-1 border-t border-rose-100 line-clamp-2">
                          Error: {item.errorMessage}
                        </p>
                      )}
                      {item.lastOutput && !item.errorMessage && (
                        <p className="text-[11px] text-slate-600 pt-1.5 border-t border-slate-100 line-clamp-3">
                          {item.lastOutput}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                        <span className="truncate">
                          {bot ? `${bot.emoji} ${bot.name}` : item.assignedBotId}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {col.id !== "queued" && col.id !== "running" && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMove(item.id, "queued");
                              }}
                              className="text-slate-700 hover:underline font-medium whitespace-nowrap cursor-pointer"
                            >
                              Queue
                            </button>
                          )}
                          <span className="text-slate-400 font-medium whitespace-nowrap">
                            Open →
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {colItems.length === 0 && (
                  <div className="text-[11.5px] text-slate-400 text-center py-8">No tasks</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <KanbanCardDetailModal
        taskId={selectedTaskId}
        initialItem={selectedItem}
        bots={bots}
        onClose={() => setSelectedTaskId(null)}
        onBoardRefresh={onRefresh}
        notify={notify}
      />
    </div>
  );
};

interface RoutinesTabProps {
  routines: BotRoutine[];
  bots: BotProfile[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export const BotRoutinesTab: React.FC<RoutinesTabProps> = ({
  routines,
  bots,
  onRefresh,
  notify,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [botId, setBotId] = useState(bots[0]?.id || "atlas");
  const [handoffBotId, setHandoffBotId] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [prompt, setPrompt] = useState("");
  const [accumulateMemory, setAccumulateMemory] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) {
      notify("Enter a name and instructions");
      return;
    }
    try {
      await botsApi.createRoutine({
        name: name.trim(),
        botId,
        prompt: prompt.trim(),
        intervalMinutes,
        enabled: true,
        handoffBotId: handoffBotId || undefined,
        accumulateMemory,
      });
      setName("");
      setPrompt("");
      setShowAdd(false);
      await onRefresh();
      notify("Routine added");
    } catch (err: any) {
      notify(err?.message || "Failed to add routine");
    }
  };

  const handleRun = async (id: string) => {
    setRunningId(id);
    try {
      await botsApi.runRoutineNow(id);
      await onRefresh();
      notify("Routine finished");
    } catch (err: any) {
      notify(err?.message || "Routine failed");
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12.5px] text-slate-500">
          Scheduled prompts that run automatically and can hand off results to another bot.
        </p>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer shrink-0"
        >
          {showAdd ? "Cancel" : "New routine"}
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Routine name"
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none"
            />
            <select
              value={botId}
              onChange={(e) => setBotId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px]"
            >
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  Bot: {b.name}
                </option>
              ))}
            </select>
            <select
              value={handoffBotId}
              onChange={(e) => setHandoffBotId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px]"
            >
              <option value="">No handoff</option>
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  Then → {b.name}
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="What should the bot do on each run?"
            className="w-full p-3 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-slate-700">
              <label className="flex items-center gap-1.5">
                Every
                <input
                  type="number"
                  min={5}
                  max={10080}
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value) || 60)}
                  className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-[12.5px] font-mono"
                />
                min
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={accumulateMemory}
                  onChange={(e) => setAccumulateMemory(e.target.checked)}
                />
                Save summary to memory
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer"
            >
              Save routine
            </button>
          </div>
        </form>
      )}

      {routines.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {routines.map((r) => {
            const lead = bots.find((b) => b.id === r.botId);
            const handoff = bots.find((b) => b.id === r.handoffBotId);
            return (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-slate-900">{r.name}</div>
                    <div className="text-[12px] text-slate-500">
                      {lead ? `${lead.emoji} ${lead.name}` : r.botId} · every {r.intervalMinutes} min
                      {handoff ? ` → ${handoff.name}` : ""} · {r.runCount} runs
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await botsApi.updateRoutine(r.id, { enabled: !r.enabled });
                        await onRefresh();
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer ${
                        r.enabled
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {r.enabled ? "Active" : "Paused"}
                    </button>
                    <button
                      type="button"
                      disabled={runningId === r.id}
                      onClick={() => handleRun(r.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] font-medium cursor-pointer disabled:opacity-50"
                    >
                      {runningId === r.id ? "Running..." : "Run now"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await botsApi.deleteRoutine(r.id);
                        await onRefresh();
                        notify("Deleted routine");
                      }}
                      className="px-2 py-1 text-slate-400 hover:text-rose-600 text-[12px] cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <p className="text-[12.5px] text-slate-600">{r.prompt}</p>
                {r.lastSummary && (
                  <p className="text-[12px] text-slate-500 pt-1">
                    Last run: {r.lastSummary}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-8 rounded-xl border border-dashed border-slate-200 text-center text-[13px] text-slate-500">
          No scheduled routines yet.
        </div>
      )}
    </div>
  );
};

interface ApprovalsTabProps {
  approvals: ApprovalRequest[];
  policy: ApprovalPolicy;
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export const BotApprovalsTab: React.FC<ApprovalsTabProps> = ({
  approvals,
  policy,
  onRefresh,
  notify,
}) => {
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedArgs, setExpandedArgs] = useState<Record<string, boolean>>({});

  const handleDecide = async (id: string, decision: "approved" | "denied") => {
    setBusyId(id);
    try {
      await botsApi.decideApproval(id, decision, noteById[id]);
      await onRefresh();
      notify(decision === "approved" ? "Approved" : "Denied");
    } catch (err: any) {
      notify(err?.message || "Decision failed");
    } finally {
      setBusyId(null);
    }
  };

  const pending = approvals.filter((a) => a.status === "pending");
  const history = approvals.filter((a) => a.status !== "pending");

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">
            Ask before running actions
          </h3>
          <p className="text-[12px] text-slate-500">
            When enabled, bots pause here before making changes or running sensitive tools.
          </p>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] font-medium text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={policy.requireApprovalDefault}
            onChange={async (e) => {
              await botsApi.updateApprovalPolicy({ requireApprovalDefault: e.target.checked });
              await onRefresh();
              notify("Updated approval preference");
            }}
          />
          Require approval
        </label>
      </div>

      {pending.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-white text-center text-[13px] text-slate-500">
          Nothing waiting for approval right now.
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-white divide-y divide-amber-100 overflow-hidden">
          {pending.map((req) => (
            <div key={req.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-[13.5px] font-semibold text-slate-900">
                    {req.botName} wants to run {req.toolName}
                  </div>
                  <p className="text-[12.5px] text-slate-600 mt-0.5">{req.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedArgs((prev) => ({ ...prev, [req.id]: !prev[req.id] }))
                  }
                  className="text-[12px] text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                >
                  {expandedArgs[req.id] ? "Hide details" : "Details"}
                </button>
              </div>

              {expandedArgs[req.id] && (
                <pre className="text-[11.5px] font-mono bg-slate-50 p-3 rounded-lg border border-slate-200 overflow-x-auto">
                  {JSON.stringify(req.args, null, 2)}
                </pre>
              )}

              <div className="flex flex-wrap gap-2">
                <input
                  value={noteById[req.id] || ""}
                  onChange={(e) =>
                    setNoteById((prev) => ({ ...prev, [req.id]: e.target.value }))
                  }
                  placeholder="Optional note..."
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-200 text-[12.5px]"
                />
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => handleDecide(req.id, "denied")}
                  className="px-3.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-white hover:bg-rose-50 text-[12px] font-medium cursor-pointer"
                >
                  Deny
                </button>
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => handleDecide(req.id, "approved")}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium cursor-pointer"
                >
                  Approve
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-2 pt-2">
          <h4 className="text-[12.5px] font-semibold text-slate-700">Recent decisions</h4>
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
            {history.slice(0, 15).map((req) => (
              <div key={req.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-slate-900 truncate">
                    {req.botName} · {req.toolName}
                  </div>
                  <div className="text-[11.5px] text-slate-500 truncate">{req.summary}</div>
                </div>
                <span
                  className={`text-[12px] font-medium capitalize shrink-0 ${
                    req.status === "approved" ? "text-emerald-700" : "text-rose-600"
                  }`}
                >
                  {req.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
