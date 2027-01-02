import React, { useEffect, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type { ModelCatalogItem } from "../../data/catalog";
import type {
  BotCapabilityRecommendation,
  BotGroupChat,
  BotPlatform,
  BotProfile,
  BotRunResult,
  BotSkillManifest,
  BotToolMeta,
  BotWorkspaceFileMeta,
} from "../../shared/botTypes";
import { ToolAssignmentPicker } from "./ToolAssignmentPicker";
import { BotIdentityEditor, BotRuntimeAndCardPanel } from "./BotIdentityPanel";
import { LiveTaskTimeline, SafeLinkPreviews, useTaskLiveStream } from "./LiveTaskTimeline";

const PLATFORM_LABELS: Record<BotPlatform, string> = {
  web: "Web",
  mcp: "MCP",
  cli: "CLI",
  routines: "Routines",
  group_chat: "Group chat",
};

const ALL_PLATFORMS: BotPlatform[] = ["web", "mcp", "cli", "routines", "group_chat"];

type BotDetailTab = "chat" | "identity" | "settings" | "runtime" | "files";

interface BotsTabProps {
  bots: BotProfile[];
  skills: BotSkillManifest[];
  tools: BotToolMeta[];
  models: ModelCatalogItem[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export const BotsRosterTab: React.FC<BotsTabProps> = ({
  bots,
  skills,
  tools,
  models,
  onRefresh,
  notify,
}) => {
  const [selectedId, setSelectedId] = useState<string>(bots[0]?.id || "");
  const [detailTab, setDetailTab] = useState<BotDetailTab>("chat");
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("");
  const [newTaskFocus, setNewTaskFocus] = useState("");
  const [newEmoji, setNewEmoji] = useState("🤖");
  const [newModel, setNewModel] = useState(models[0]?.id || "gemini-4-hydrogen");
  const [previewRec, setPreviewRec] = useState<BotCapabilityRecommendation | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const activeBot = bots.find((b) => b.id === selectedId) || bots[0] || null;

  // Editable bot fields
  const [promptDraft, setPromptDraft] = useState("");
  const [askInput, setAskInput] = useState("");
  const [askBusy, setAskBusy] = useState(false);
  const [lastRun, setLastRun] = useState<BotRunResult | null>(null);
  const [memoryNote, setMemoryNote] = useState("");
  const [wsFiles, setWsFiles] = useState<BotWorkspaceFileMeta[]>([]);
  const [wsFilePath, setWsFilePath] = useState("notes.md");
  const [wsFileContent, setWsFileContent] = useState("");
  const [wsBusy, setWsBusy] = useState(false);
  const [showFileEditor, setShowFileEditor] = useState(false);

  const botLive = useTaskLiveStream(
    activeBot ? `bot:${activeBot.id}` : null,
    lastRun?.liveEvents,
    askBusy ? "Working…" : ""
  );

  useEffect(() => {
    if (!activeBot && bots.length > 0) setSelectedId(bots[0].id);
  }, [activeBot, bots]);

  useEffect(() => {
    if (!activeBot) return;
    setPromptDraft(activeBot.systemPrompt);
    setLastRun(null);
    setShowFileEditor(false);
    botsApi
      .listWorkspace(activeBot.id)
      .then((res) => setWsFiles(res.files || []))
      .catch(() => setWsFiles([]));
  }, [activeBot?.id]);

  const filteredBots = search.trim()
    ? bots.filter((b) =>
        `${b.name} ${b.role}`.toLowerCase().includes(search.trim().toLowerCase())
      )
    : bots;

  const handlePreviewSetup = async () => {
    if (!newName.trim() && !newRole.trim() && !newTaskFocus.trim()) {
      notify("Enter a name, role, or task focus first");
      return;
    }
    setPreviewBusy(true);
    try {
      const res = await botsApi.recommendBotCapabilities({
        name: newName.trim() || "Specialist",
        role: newRole.trim() || "Specialist",
        taskContext: newTaskFocus.trim(),
      });
      setPreviewRec(res.recommendation);
      if (newEmoji.trim() === "🤖" && res.recommendation.emoji) {
        setNewEmoji(res.recommendation.emoji);
      }
    } catch (err: any) {
      notify(err?.message || "Could not preview setup");
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newRole.trim()) {
      notify("Enter both a name and role");
      return;
    }
    try {
      const created = await botsApi.createBot({
        name: newName.trim(),
        role: newRole.trim(),
        emoji: newEmoji.trim() || "🤖",
        model: newModel,
        taskContext: newTaskFocus.trim() || undefined,
        requireApproval: true,
      });
      await onRefresh();
      setSelectedId(created.id);
      setCreating(false);
      setNewName("");
      setNewRole("");
      setNewTaskFocus("");
      setNewEmoji("🤖");
      setPreviewRec(null);
      setDetailTab("chat");
      notify(
        `Created ${created.name} · ${created.enabledTools?.length ?? "all"} tools · ${created.enabledSkills.length} skill(s)`
      );
    } catch (err: any) {
      notify(err?.message || "Failed to create bot");
    }
  };

  const handlePatchBot = async (
    patch: Partial<Omit<BotProfile, "enabledTools">> & { enabledTools?: string[] | null },
    msg?: string
  ) => {
    if (!activeBot) return;
    try {
      await botsApi.updateBot(activeBot.id, patch);
      await onRefresh();
      if (msg) notify(msg);
    } catch (err: any) {
      notify(err?.message || "Update failed");
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBot || !askInput.trim() || askBusy) return;
    setAskBusy(true);
    try {
      const res = await botsApi.askBot(activeBot.id, askInput.trim(), "web");
      setLastRun(res);
      setAskInput("");
      await onRefresh();
      if (res.approvalRequest) {
        notify(`Waiting for approval: ${res.approvalRequest.toolName}`);
      }
    } catch (err: any) {
      notify(err?.message || "Could not get a reply");
    } finally {
      setAskBusy(false);
    }
  };

  const handleLoadWsFile = async (relPath: string) => {
    if (!activeBot) return;
    try {
      const res = await botsApi.readWorkspaceFile(activeBot.id, relPath);
      setWsFilePath(res.path);
      setWsFileContent(res.content);
      setShowFileEditor(true);
    } catch (err: any) {
      notify(err?.message || "Could not open file");
    }
  };

  const handleSaveWsFile = async () => {
    if (!activeBot || !wsFilePath.trim()) return;
    setWsBusy(true);
    try {
      await botsApi.writeWorkspaceFile(activeBot.id, wsFilePath.trim(), wsFileContent);
      const list = await botsApi.listWorkspace(activeBot.id);
      setWsFiles(list.files || []);
      notify(`Saved ${wsFilePath.trim()}`);
    } catch (err: any) {
      notify(err?.message || "Failed to save file");
    } finally {
      setWsBusy(false);
    }
  };

  const handleCleanup = async () => {
    if (!activeBot) return;
    try {
      const res = await botsApi.cleanupWorkspace(activeBot.id);
      const list = await botsApi.listWorkspace(activeBot.id);
      setWsFiles(list.files || []);
      notify(
        res.removed.length > 0
          ? `Removed ${res.removed.length} temporary file(s)`
          : "No temporary files to clean"
      );
    } catch (err: any) {
      notify(err?.message || "Cleanup failed");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Bot List */}
      <aside className="lg:col-span-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-slate-900">Your Bots</h2>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium cursor-pointer whitespace-nowrap"
          >
            {creating ? "Cancel" : "New bot"}
          </button>
        </div>

        {creating && (
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
          >
            <div className="grid grid-cols-5 gap-2">
              <input
                value={newEmoji}
                onChange={(e) => setNewEmoji(e.target.value)}
                aria-label="Bot icon"
                className="col-span-1 px-2 py-2 rounded-lg border border-slate-200 text-center text-base focus:outline-none focus:border-slate-400"
              />
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name"
                className="col-span-4 px-3 py-2 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:border-slate-400"
              />
            </div>
            <input
              value={newRole}
              onChange={(e) => {
                setNewRole(e.target.value);
                setPreviewRec(null);
              }}
              placeholder="Role (e.g. Security Auditor)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:border-slate-400"
            />
            <input
              value={newTaskFocus}
              onChange={(e) => {
                setNewTaskFocus(e.target.value);
                setPreviewRec(null);
              }}
              placeholder="Task focus (optional — improves matching)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] focus:outline-none focus:border-slate-400"
            />
            <select
              value={newModel}
              onChange={(e) => setNewModel(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px] focus:outline-none focus:border-slate-400"
            >
              {models.slice(0, 30).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.provider})
                </option>
              ))}
            </select>
            {previewRec && (
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1 text-[11.5px] text-slate-600">
                <div className="flex items-center gap-1.5 text-slate-900 font-medium">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: previewRec.identity.accentColor }}
                  />
                  <span className="truncate">@{previewRec.identity.handle}</span>
                  <span className="text-slate-400">·</span>
                  <span className="truncate text-slate-600 font-normal">{previewRec.domainLabel}</span>
                </div>
                <p className="text-slate-600 leading-snug">{previewRec.identity.tagline}</p>
                <p className="text-slate-500">
                  {previewRec.enabledTools.length} tools ·{" "}
                  {previewRec.enabledSkills.length > 0
                    ? previewRec.enabledSkills.join(", ")
                    : "no skills"}
                </p>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              Best tools, skills, and identity are auto-assigned for this role.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePreviewSetup}
                disabled={previewBusy}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                {previewBusy ? "Matching…" : "Preview setup"}
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium whitespace-nowrap cursor-pointer"
              >
                Create bot
              </button>
            </div>
          </form>
        )}

        {bots.length > 4 && (
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bots..."
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[12.5px] placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
          />
        )}

        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {filteredBots.map((b) => {
            const active = activeBot?.id === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedId(b.id)}
                className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  active ? "bg-slate-900 text-white" : "hover:bg-slate-50 text-slate-900"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <span className="text-lg">{b.emoji}</span>
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white"
                      style={{
                        backgroundColor:
                          b.status === "paused"
                            ? "#94a3b8"
                            : b.identity?.accentColor || "#475569",
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold truncate">
                      {b.name}
                      {b.isManager && (
                        <span
                          className={`ml-1.5 text-[10.5px] font-medium ${
                            active ? "text-violet-300" : "text-violet-700"
                          }`}
                        >
                          Manager
                        </span>
                      )}
                      {b.status === "paused" && (
                        <span
                          className={`ml-1.5 text-[10.5px] font-medium ${
                            active ? "text-amber-300" : "text-amber-700"
                          }`}
                        >
                          Paused
                        </span>
                      )}
                    </div>
                    <div
                      className={`text-[11.5px] truncate ${
                        active ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      @{b.identity?.handle || b.id} · {b.role}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-mono tabular-nums shrink-0 ${
                    active ? "text-slate-300" : "text-slate-400"
                  }`}
                >
                  {b.runCount}
                </span>
              </button>
            );
          })}
          {filteredBots.length === 0 && (
            <div className="px-4 py-6 text-center text-[12.5px] text-slate-500">
              No bots match "{search}"
            </div>
          )}
        </div>
      </aside>

      {/* Right Focused Bot Panel */}
      {activeBot ? (
        <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {/* Clean Header */}
          <div className="px-5 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center text-2xl shrink-0 border"
                style={{
                  borderColor:
                    activeBot.status === "paused"
                      ? "#cbd5e1"
                      : activeBot.identity?.accentColor || "#e2e8f0",
                }}
              >
                {activeBot.emoji}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-[16px] font-semibold text-slate-900 truncate">
                    {activeBot.name}
                  </h3>
                  <span className="text-[12px] font-mono text-slate-400 shrink-0">
                    @{activeBot.identity?.handle || activeBot.id}
                  </span>
                  {activeBot.status === "paused" && (
                    <span className="text-[11.5px] font-medium text-amber-700 shrink-0">
                      Paused
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-slate-500 truncate tabular-nums">
                  {activeBot.role} · v{activeBot.identity?.version || "1.0.0"} ·{" "}
                  {activeBot.memory.length} notes · {activeBot.enabledSkills.length} skills ·{" "}
                  {Array.isArray(activeBot.enabledTools)
                    ? `${activeBot.enabledTools.length} tools`
                    : `${tools.length} tools (all)`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  handlePatchBot(
                    { status: activeBot.status === "paused" ? "active" : "paused" },
                    activeBot.status === "paused"
                      ? `Resumed ${activeBot.name}`
                      : `Paused ${activeBot.name}`
                  )
                }
                className={`px-2.5 py-1.5 rounded-lg border text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  activeBot.status === "paused"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {activeBot.status === "paused" ? "Resume" : "Pause"}
              </button>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 overflow-x-auto">
                {(
                  [
                    { id: "chat", label: "Chat" },
                    { id: "identity", label: "Identity" },
                    { id: "settings", label: "Settings" },
                    { id: "runtime", label: "Runtime" },
                    { id: "files", label: "Files" },
                  ] as Array<{ id: BotDetailTab; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDetailTab(item.id)}
                    className={`px-2.5 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      detailTab === item.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sub-view 1: Simple Chat / Ask */}
          {detailTab === "chat" && (
            <div className="p-5 space-y-4">
              <form onSubmit={handleAsk} className="space-y-3">
                <textarea
                  value={askInput}
                  onChange={(e) => setAskInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleAsk(e);
                    }
                  }}
                  rows={3}
                  placeholder={`Ask ${activeBot.name} anything...`}
                  className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-[13.5px] leading-relaxed outline-none focus:border-slate-400 resize-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={activeBot.model}
                    onChange={(e) => handlePatchBot({ model: e.target.value }, "Model updated")}
                    aria-label="Model"
                    className="max-w-[260px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-700"
                  >
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={askBusy || !askInput.trim()}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer disabled:opacity-45"
                  >
                    {askBusy ? "Thinking..." : `Ask ${activeBot.name}`}
                  </button>
                </div>
              </form>

              {(askBusy || botLive.events.length > 0 || (botLive.activeStatus && botLive.activeStatus !== "Working…")) && (
                <div className="pt-4 border-t border-slate-100">
                  <LiveTaskTimeline
                    events={botLive.events}
                    activeStatus={askBusy ? botLive.activeStatus : botLive.activeStatus === "Working…" ? "" : botLive.activeStatus}
                    isRunning={askBusy}
                    title="Live Activity"
                  />
                </div>
              )}

              {lastRun ? (
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-[11.5px] text-slate-500">
                    <span className="font-medium text-slate-700">{activeBot.name}</span>
                    <span className="font-mono tabular-nums">
                      {(lastRun.durationMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <div className="text-[13.5px] text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {lastRun.reply}
                  </div>
                  <SafeLinkPreviews text={lastRun.reply} />
                </div>
              ) : (
                <div className="pt-4 border-t border-slate-100 text-[12.5px] text-slate-500">
                  {activeBot.description || `Send a message to start working with ${activeBot.name}.`}
                </div>
              )}
            </div>
          )}

          {/* Sub-view 1.5: Identity & Soul */}
          {detailTab === "identity" && (
            <BotIdentityEditor
              bot={activeBot}
              onPatchBot={handlePatchBot}
              notify={notify}
            />
          )}

          {/* Sub-view 1.8: Runtime, Evals & Agent Card */}
          {detailTab === "runtime" && (
            <BotRuntimeAndCardPanel
              bot={activeBot}
              models={models}
              onPatchBot={handlePatchBot}
              onRefresh={onRefresh}
              notify={notify}
            />
          )}

          {/* Sub-view 2: Settings */}
          {detailTab === "settings" && (
            <div className="p-5 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[13px] font-semibold text-slate-900">
                    Instructions
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      handlePatchBot({ systemPrompt: promptDraft }, "Instructions saved")
                    }
                    className="px-3 py-1 rounded-lg bg-slate-900 text-white text-[12px] font-medium cursor-pointer"
                  >
                    Save
                  </button>
                </div>
                <textarea
                  value={promptDraft}
                  onChange={(e) => setPromptDraft(e.target.value)}
                  rows={4}
                  className="w-full p-3 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] leading-relaxed outline-none resize-none"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-semibold text-slate-900">
                    Ask before running actions
                  </div>
                  <div className="text-[12px] text-slate-500">
                    Pause tool actions until you approve them.
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[12.5px] font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeBot.requireApproval}
                    onChange={(e) =>
                      handlePatchBot(
                        { requireApproval: e.target.checked },
                        e.target.checked ? "Approval required" : "Updated approval setting"
                      )
                    }
                  />
                  Enabled
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-semibold text-slate-900">
                    Manager bot (goal delegation)
                  </div>
                  <div className="text-[12px] text-slate-500">
                    Allow this bot to break down goals and delegate tasks to other bots.
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[12.5px] font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(activeBot.isManager)}
                    onChange={(e) =>
                      handlePatchBot(
                        { isManager: e.target.checked },
                        e.target.checked
                          ? `${activeBot.name} designated as Manager`
                          : `Removed Manager role from ${activeBot.name}`
                      )
                    }
                  />
                  Enabled
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="text-[13px] font-semibold text-slate-900">Available in</div>
                <div className="flex flex-wrap gap-2">
                  {ALL_PLATFORMS.map((p) => {
                    const enabled = activeBot.platforms.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          const next = enabled
                            ? activeBot.platforms.filter((x) => x !== p)
                            : [...activeBot.platforms, p];
                          if (next.length > 0) handlePatchBot({ platforms: next });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer ${
                          enabled
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {PLATFORM_LABELS[p]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div className="text-[13px] font-semibold text-slate-900">Skills</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {skills.map((sk) => {
                    const attached = activeBot.enabledSkills.includes(sk.id);
                    return (
                      <label
                        key={sk.id}
                        className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[12.5px] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={attached}
                          onChange={() => {
                            const next = attached
                              ? activeBot.enabledSkills.filter((x) => x !== sk.id)
                              : [...activeBot.enabledSkills, sk.id];
                            handlePatchBot({ enabledSkills: next });
                          }}
                          className="mt-0.5"
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900">{sk.name}</span>
                          <span className="block text-[11.5px] text-slate-500 line-clamp-1">
                            {sk.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div>
                  <div className="text-[13px] font-semibold text-slate-900">Tools</div>
                  <div className="text-[12px] text-slate-500">
                    Choose which tools {activeBot.name} can call. Unchecked tools are blocked by the server.
                  </div>
                </div>
                <ToolAssignmentPicker
                  tools={tools}
                  selectedToolIds={
                    Array.isArray(activeBot.enabledTools)
                      ? activeBot.enabledTools
                      : tools.map((t) => t.id)
                  }
                  helperText={
                    Array.isArray(activeBot.enabledTools)
                      ? undefined
                      : "All tools enabled by default"
                  }
                  onChange={(nextIds) =>
                    handlePatchBot({ enabledTools: nextIds }, "Updated assigned tools")
                  }
                  onResetToAll={
                    Array.isArray(activeBot.enabledTools)
                      ? () =>
                          handlePatchBot(
                            { enabledTools: null } as any,
                            "Reset to all platform tools"
                          )
                      : undefined
                  }
                />
              </div>

              {bots.length > 1 && (
                <div className="pt-4 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      await botsApi.deleteBot(activeBot.id);
                      await onRefresh();
                      notify(`Removed ${activeBot.name}`);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 text-[12px] font-medium hover:bg-rose-50 cursor-pointer"
                  >
                    Delete bot
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Sub-view 3: Files & Memory */}
          {detailTab === "files" && (
            <div className="p-5 space-y-6">
              {/* Memory Notes */}
              <div className="space-y-3">
                <h4 className="text-[13px] font-semibold text-slate-900">
                  Memory ({activeBot.memory.length})
                </h4>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = memoryNote.trim();
                    if (!clean) return;
                    handlePatchBot({ memory: [...activeBot.memory, clean] }, "Note saved");
                    setMemoryNote("");
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={memoryNote}
                    onChange={(e) => setMemoryNote(e.target.value)}
                    placeholder="Add something this bot should remember..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-[12px] font-medium cursor-pointer"
                  >
                    Add
                  </button>
                </form>

                {activeBot.memory.length > 0 ? (
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                    {activeBot.memory.map((note, idx) => (
                      <li
                        key={idx}
                        className="flex items-start justify-between gap-3 px-3 py-2.5 text-[12.5px] text-slate-700"
                      >
                        <span className="flex-1">{note}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = activeBot.memory.filter((_, i) => i !== idx);
                            handlePatchBot({ memory: next });
                          }}
                          className="text-slate-400 hover:text-rose-600 text-[12px] cursor-pointer shrink-0"
                          aria-label="Remove note"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12.5px] text-slate-500">No saved notes yet.</p>
                )}
              </div>

              {/* Workspace Files */}
              <div className="pt-5 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-[13px] font-semibold text-slate-900">
                      Workspace files ({wsFiles.length})
                    </h4>
                    <p className="text-[11.5px] text-slate-500">
                      Private folder isolated to {activeBot.name}.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFileEditor((v) => !v)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer"
                    >
                      {showFileEditor ? "Hide editor" : "New file"}
                    </button>
                    {wsFiles.some((f) => f.residual) && (
                      <button
                        type="button"
                        onClick={handleCleanup}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer"
                      >
                        Clean temp files
                      </button>
                    )}
                  </div>
                </div>

                {wsFiles.length > 0 ? (
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                    {wsFiles.map((f) => (
                      <li
                        key={f.path}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadWsFile(f.path)}
                          className="truncate text-left text-slate-800 hover:underline font-mono text-[12px] cursor-pointer flex-1"
                        >
                          {f.path}
                          {f.residual ? (
                            <span className="ml-2 text-[11px] font-sans text-slate-400">
                              temporary
                            </span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await botsApi.deleteWorkspaceFile(activeBot.id, f.path);
                            const list = await botsApi.listWorkspace(activeBot.id);
                            setWsFiles(list.files || []);
                            notify(`Deleted ${f.path}`);
                          }}
                          className="text-slate-400 hover:text-rose-600 text-[12px] cursor-pointer shrink-0"
                        >
                          Delete
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12.5px] text-slate-500">No files saved yet.</p>
                )}

                {showFileEditor && (
                  <div className="pt-2 space-y-2.5">
                    <div className="flex gap-2">
                      <input
                        value={wsFilePath}
                        onChange={(e) => setWsFilePath(e.target.value)}
                        placeholder="notes.md"
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] font-mono"
                      />
                      <button
                        type="button"
                        disabled={wsBusy}
                        onClick={handleSaveWsFile}
                        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-[12px] font-medium cursor-pointer disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                    <textarea
                      value={wsFileContent}
                      onChange={(e) => setWsFileContent(e.target.value)}
                      rows={5}
                      placeholder="Write file contents..."
                      className="w-full p-3 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] font-mono outline-none resize-none"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
};

interface GroupChatTabProps {
  bots: BotProfile[];
  rooms: BotGroupChat[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
  initialRoomId?: string;
}

export const BotGroupChatsTab: React.FC<GroupChatTabProps> = ({
  bots,
  rooms,
  onRefresh,
  notify,
  initialRoomId,
}) => {
  const [selectedRoomId, setSelectedRoomId] = useState<string>(initialRoomId || rooms[0]?.id || "");
  const [creating, setCreating] = useState(false);
  const [roomTitle, setRoomTitle] = useState("");
  const [pickedIds, setPickedIds] = useState<string[]>(() =>
    bots.slice(0, 3).map((b) => b.id)
  );
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (initialRoomId) {
      setSelectedRoomId(initialRoomId);
    }
  }, [initialRoomId]);

  const activeRoom = rooms.find((r) => r.id === selectedRoomId) || rooms[0] || null;

  const togglePick = (id: string) => {
    setPickedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 6
          ? [...prev, id]
          : prev
    );
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pickedIds.length < 2 || pickedIds.length > 6) {
      notify("Choose between 2 and 6 bots");
      return;
    }
    try {
      const room = await botsApi.createGroupChat(
        roomTitle.trim() || "New Group Chat",
        pickedIds
      );
      await onRefresh();
      setSelectedRoomId(room.id);
      setCreating(false);
      setRoomTitle("");
      notify(`Created "${room.title}"`);
    } catch (err: any) {
      notify(err?.message || "Failed to create room");
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !draft.trim() || sending) return;
    setSending(true);
    try {
      await botsApi.sendGroupMessage(activeRoom.id, draft.trim());
      setDraft("");
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Could not send message");
    } finally {
      setSending(false);
    }
  };

  const botNameById = (id: string) => bots.find((b) => b.id === id)?.name || id;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Rooms List */}
      <aside className="lg:col-span-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-slate-900">Rooms</h2>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium cursor-pointer"
          >
            {creating ? "Cancel" : "New room"}
          </button>
        </div>

        {creating && (
          <form
            onSubmit={handleCreateRoom}
            className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
          >
            <input
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder="Room name"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:border-slate-400"
            />
            <div className="space-y-1.5">
              <div className="text-[11.5px] text-slate-500">
                Choose 2–6 bots ({pickedIds.length} selected)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {bots.map((b) => {
                  const on = pickedIds.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => togglePick(b.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[12px] cursor-pointer ${
                        on
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {b.emoji} {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer"
            >
              Create room
            </button>
          </form>
        )}

        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {rooms.map((r) => {
            const active = activeRoom?.id === r.id;
            return (
              <div
                key={r.id}
                className={`px-3.5 py-3 flex items-center justify-between gap-2 transition-colors ${
                  active ? "bg-slate-900 text-white" : "hover:bg-slate-50 text-slate-900"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedRoomId(r.id)}
                  className="flex-1 text-left cursor-pointer min-w-0"
                >
                  <div className="text-[13px] font-semibold truncate">{r.title}</div>
                  <div
                    className={`text-[11.5px] truncate ${
                      active ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    {r.botIds.length} bots · {r.messages.length} messages
                  </div>
                </button>
                {rooms.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await botsApi.deleteGroupChat(r.id);
                      await onRefresh();
                      notify(`Deleted "${r.title}"`);
                    }}
                    className={`text-[11.5px] cursor-pointer shrink-0 ${
                      active
                        ? "text-slate-300 hover:text-white"
                        : "text-slate-400 hover:text-rose-600"
                    }`}
                  >
                    Delete
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Active Conversation */}
      <section className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 bg-white min-h-[460px] overflow-hidden">
        {activeRoom ? (
          <>
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                  {activeRoom.title}
                </h3>
                <p className="text-[12px] text-slate-500 truncate">
                  {activeRoom.botIds.map(botNameById).join(" · ")}
                </p>
              </div>
              {sending && (
                <span className="text-[12px] text-slate-500">Bots are replying...</span>
              )}
            </div>

            <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[480px]">
              {activeRoom.messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.role === "user"
                      ? "ml-10 p-3.5 rounded-xl bg-slate-900 text-white text-[13px]"
                      : m.role === "system"
                        ? "p-3 rounded-lg bg-slate-50 text-slate-600 text-[12px]"
                        : "mr-10 space-y-1 text-[13px]"
                  }
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span
                      className={`font-semibold ${
                        m.role === "user" ? "text-slate-200" : "text-slate-900"
                      }`}
                    >
                      {m.senderEmoji} {m.senderName}
                    </span>
                    {m.approvalId && (
                      <span className="text-amber-700 font-medium">Approval needed</span>
                    )}
                  </div>
                  <div
                    className={`whitespace-pre-wrap leading-relaxed ${
                      m.role === "user" ? "mt-1 text-white" : "text-slate-700"
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleSend}
              className="p-4 border-t border-slate-100 flex items-center gap-2"
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a message for the group..."
                className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer disabled:opacity-45"
              >
                {sending ? "Sending..." : "Send"}
              </button>
            </form>
          </>
        ) : (
          <div className="p-8 text-center text-[13px] text-slate-500">
            Create a room to start a group conversation.
          </div>
        )}
      </section>
    </div>
  );
};
