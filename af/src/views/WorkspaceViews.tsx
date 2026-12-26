import React, { useCallback, useEffect, useState } from "react";
import api, { type ChatSession, type ClawFile, type TaskItem } from "../api";
import { botsApi } from "../utils/botsApi";
import type { BotsSnapshot } from "../shared/botTypes";
import type { FinchConnectionStatus } from "../shared/finchTypes";
import { ConnectorIcon } from "../ConnectorIcon";
import { CONNECTOR_GROUPS, type AuthTarget } from "../data/catalog";
import { ICONS } from "../components/Icons";
import { StatusBar, SubHeader, Toggle } from "../components/CommonUI";
import { UnityConnectorPanel } from "../components/connectors/UnityConnectorPanel";
import { GameConnectorPanel } from "../components/connectors/GameConnectorPanel";
import {
  ConnectorsMcpsTab,
  ConnectorsSkillsTab,
} from "../components/connectors/ConnectorsExtraTabs";

const GAME_DEV_GROUPS = new Set([
  "Game & 3D",
  "Game Art & Audio",
  "Game Narrative & Planning",
  "Game Backend & Shipping",
]);

/* ================= CONNECTORS VIEW ================= */
export interface ConnectorsViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  connectorState: Record<string, boolean>;
  setConnectorState: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  connectedCount: number;
  setAuthTarget: React.Dispatch<React.SetStateAction<AuthTarget | null>>;
  setAuthStage: React.Dispatch<React.SetStateAction<string>>;
  setAuthFields: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onOpenFinchMarket?: () => void;
  notify: (msg: string) => void;
}

type ConnectorsTab = "connectors" | "skills" | "mcps";

export const ConnectorsView: React.FC<ConnectorsViewProps> = ({
  onBack,
  onOpenSidebar,
  connectorState,
  setConnectorState,
  connectedCount,
  setAuthTarget,
  setAuthStage,
  setAuthFields,
  onOpenFinchMarket,
  notify,
}) => {
  const [activeTab, setActiveTab] = useState<ConnectorsTab>("connectors");
  const [filter, setFilter] = useState("");
  const [unityStudioOpen, setUnityStudioOpen] = useState(false);
  const [activeGameConnector, setActiveGameConnector] = useState<string | null>(null);
  const [botsSnapshot, setBotsSnapshot] = useState<BotsSnapshot | null>(null);
  const [finchStatus, setFinchStatus] = useState<FinchConnectionStatus | null>(null);
  const [extrasLoading, setExtrasLoading] = useState(false);
  const [extrasError, setExtrasError] = useState<string | null>(null);

  const loadExtras = useCallback(async () => {
    setExtrasLoading(true);
    setExtrasError(null);
    const [snapshotRes, finchRes] = await Promise.allSettled([
      botsApi.snapshot(),
      botsApi.finchStatus(),
    ]);
    if (snapshotRes.status === "fulfilled") {
      setBotsSnapshot(snapshotRes.value);
    } else {
      setExtrasError(snapshotRes.reason?.message || "Failed to load skills and MCP gateway.");
    }
    if (finchRes.status === "fulfilled") {
      setFinchStatus(finchRes.value);
    }
    setExtrasLoading(false);
  }, []);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  const catalogCount = CONNECTOR_GROUPS.reduce((sum, g) => sum + g.items.length, 0);
  const totalCount = Object.keys(connectorState).length || catalogCount;
  const query = filter.trim().toLowerCase();

  const filteredGroups = CONNECTOR_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (c) =>
        !query ||
        c.name.toLowerCase().includes(query) ||
        c.desc.toLowerCase().includes(query) ||
        g.group.toLowerCase().includes(query)
    ),
  })).filter((g) => g.items.length > 0);

  const tabItems: Array<{ id: ConnectorsTab; label: string; count?: number }> = [
    { id: "connectors", label: "Connectors", count: catalogCount },
    { id: "skills", label: "Skills", count: botsSnapshot?.skills.length },
    {
      id: "mcps",
      label: "MCPs",
      count: botsSnapshot ? 4 + botsSnapshot.mcpStatus.clients.length : undefined,
    },
  ];

  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader title="Connectors" onBack={onBack} onOpenSidebar={onOpenSidebar} />

      <nav
        aria-label="Connectors sections"
        className="px-4 flex items-center gap-1 border-b border-gray-200 bg-white overflow-x-auto shrink-0"
      >
        {tabItems.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
                active
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="ml-1.5 font-mono text-[11.5px] tabular-nums text-slate-400">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {activeTab === "connectors" ? (
        <>

      <div className="px-4 pt-3 pb-2 space-y-2.5 border-b border-gray-100 shrink-0">
        <div className="flex items-center justify-between text-[12px] text-gray-600 tabular-nums">
          <div className="flex items-center gap-2">
            <span className="text-slate-700">{ICONS.plug}</span>
            <span>
              <strong className="font-semibold text-gray-900">{connectedCount}</strong> of{" "}
              {totalCount} active
            </span>
          </div>
          {connectedCount > 0 && (
            <span className="text-[11px] text-emerald-700 font-medium">Synced</span>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 focus-within:bg-white focus-within:border-slate-900 transition-colors">
          <span className="text-gray-400">{ICONS.search}</span>
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter connectors..."
            className="flex-1 bg-transparent text-[13px] text-gray-900 placeholder-gray-400 outline-none"
          />
          {filter && (
            <button
              type="button"
              onClick={() => setFilter("")}
              className="text-[11px] text-gray-400 hover:text-gray-700 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-4">
        {filteredGroups.map((g) => (
          <section key={g.group} className="pt-3">
            <h3 className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1.5 px-0.5">
              {g.group}
            </h3>
            <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
              {g.items.map((c) => {
                const isOn = !!connectorState[c.name];
                const isGameGroup = GAME_DEV_GROUPS.has(g.group);
                return (
                  <div key={c.name} className="flex items-center gap-3 px-3.5 py-2.5">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                        isOn ? "bg-slate-50 border-slate-300" : "bg-gray-50 border-gray-200"
                      }`}
                    >
                      <ConnectorIcon name={c.name} size={19} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13.5px] font-medium text-gray-900 truncate">
                        {c.name}
                      </div>
                      <div className="text-[11.5px] text-gray-500 truncate">{c.desc}</div>
                    </div>
                    {c.name === "Finch Market" ? (
                      <button
                        type="button"
                        onClick={() => onOpenFinchMarket?.()}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11.5px] font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Market
                      </button>
                    ) : (
                      <>
                        {isGameGroup && (
                          <button
                            type="button"
                            onClick={() =>
                              c.name === "Unity"
                                ? setUnityStudioOpen(true)
                                : setActiveGameConnector(c.name)
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11.5px] font-medium text-slate-800 hover:bg-gray-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Open Studio
                          </button>
                        )}
                        <Toggle
                          on={isOn}
                          onChange={async (v) => {
                            if (c.name !== "Unity" && isGameGroup) {
                              if (v) {
                                setActiveGameConnector(c.name);
                              } else {
                                try {
                                  await api.authenticateConnector(c.name, false);
                                  setConnectorState((s) => ({ ...s, [c.name]: false }));
                                  notify("Disconnected " + c.name);
                                } catch (err: any) {
                                  notify(err?.message || `Failed to disconnect ${c.name}`);
                                }
                              }
                              return;
                            }
                            if (v) {
                              setAuthTarget({
                                name: c.name,
                                desc: c.desc,
                                auth: c.auth || "oauth",
                                fields: c.fields || [],
                                hint: c.hint || "",
                              });
                              setAuthStage("consent");
                              setAuthFields({});
                            } else {
                              try {
                                await api.authenticateConnector(c.name, false);
                                setConnectorState((s) => ({ ...s, [c.name]: false }));
                                notify("Disconnected " + c.name);
                              } catch (err: any) {
                                notify(err?.message || `Failed to disconnect ${c.name}`);
                              }
                            }
                          }}
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        {filteredGroups.length === 0 && (
          <div className="py-12 text-center text-[13px] text-gray-400">
            No matching connectors for "{filter}"
          </div>
        )}
      </div>
        </>
      ) : activeTab === "skills" ? (
        <ConnectorsSkillsTab
          snapshot={botsSnapshot}
          loading={extrasLoading}
          error={extrasError}
          onRefresh={loadExtras}
          onOpenFinchMarket={onOpenFinchMarket}
          notify={notify}
        />
      ) : (
        <ConnectorsMcpsTab
          snapshot={botsSnapshot}
          finchStatus={finchStatus}
          loading={extrasLoading}
          error={extrasError}
          connectorState={connectorState}
          onRefresh={loadExtras}
          onOpenGameBridge={(name) => setActiveGameConnector(name)}
          onOpenFinchMarket={onOpenFinchMarket}
          notify={notify}
        />
      )}

      <UnityConnectorPanel
        open={unityStudioOpen}
        onClose={() => setUnityStudioOpen(false)}
        onConnectionChange={(connected) =>
          setConnectorState((s) => ({ ...s, Unity: connected }))
        }
        notify={notify}
      />

      <GameConnectorPanel
        connectorName={activeGameConnector}
        onClose={() => setActiveGameConnector(null)}
        onConnectionChange={(name, connected) =>
          setConnectorState((s) => ({ ...s, [name]: connected }))
        }
        notify={notify}
      />
    </div>
  );
};

/* ================= SCHEDULED TASKS VIEW ================= */
export interface TasksViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  tasks: TaskItem[];
  taskDraft: string;
  setTaskDraft: (v: string) => void;
  taskBusy: boolean;
  addTask: () => void;
  removeTask: (id: string | number) => void;
}

export const TasksView: React.FC<TasksViewProps> = ({
  onBack,
  onOpenSidebar,
  tasks,
  taskDraft,
  setTaskDraft,
  taskBusy,
  addTask,
  removeTask,
}) => {
  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader title="Scheduled tasks" onBack={onBack} onOpenSidebar={onOpenSidebar} />

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {tasks.length > 0 ? (
          <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
            {tasks.map((t) => (
              <div key={t.id} className="px-3.5 py-3 flex items-center gap-3">
                <span className="text-[16px] shrink-0">{t.emoji}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-medium text-gray-900 truncate">{t.name}</div>
                  <div className="text-[11.5px] text-gray-500 tabular-nums">
                    {t.when} · {t.status}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeTask(t.id)}
                  className="p-2 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                  aria-label={`Remove task ${t.name}`}
                >
                  {ICONS.close}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-12 text-center border border-dashed border-gray-200 rounded-xl text-[13px] text-gray-400">
            No scheduled tasks
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <input
            value={taskDraft}
            onChange={(e) => setTaskDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addTask();
            }}
            placeholder="New recurring task…"
            className="flex-1 min-w-0 border border-gray-200 rounded-xl px-3.5 py-2.5 text-[13px] text-gray-900 placeholder-gray-400 outline-none focus:border-slate-900"
          />
          <button
            type="button"
            onClick={addTask}
            disabled={taskBusy || !taskDraft.trim()}
            aria-label="Add task"
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-white transition-colors cursor-pointer shrink-0"
          >
            {ICONS.plus}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ================= AGENTFORGE CLAW VIEW ================= */
export interface ClawViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  clawFileInputRef: React.RefObject<HTMLInputElement | null>;
  handleClawUploadFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  clawUploading: boolean;
  scanClaw: () => void;
  clawScanning: boolean;
  uploadProgress: Record<string, number>;
  clawFiles: ClawFile[] | null;
  openClawFilePreview: (filePath: string) => void;
  analysisProgress: Record<string, number>;
  notify: (msg: string) => void;
}

export const ClawView: React.FC<ClawViewProps> = ({
  onBack,
  onOpenSidebar,
  clawFileInputRef,
  handleClawUploadFile,
  clawUploading,
  scanClaw,
  clawScanning,
  uploadProgress,
  clawFiles,
  openClawFilePreview,
  analysisProgress,
  notify,
}) => {
  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader title="AgentForge Claw" onBack={onBack} onOpenSidebar={onOpenSidebar} />

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        <input
          ref={clawFileInputRef}
          type="file"
          multiple
          accept="*"
          onChange={handleClawUploadFile}
          className="hidden"
        />

        <div className="rounded-xl border border-gray-200 p-4 space-y-3 bg-gray-50/60">
          <div>
            <h3 className="text-[13.5px] font-semibold text-gray-900">
              File Grabber & Artifact Workspace
            </h3>
            <p className="text-[12px] text-gray-500 mt-1 leading-relaxed">
              Stream APKs, DEX bytecode, native libraries, archives, or source files directly to disk for inspection.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => clawFileInputRef.current?.click()}
              disabled={clawUploading}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-[12px] transition-colors cursor-pointer disabled:opacity-50"
            >
              {clawUploading ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Uploading…</span>
                </>
              ) : (
                <span>Upload File</span>
              )}
            </button>

            <button
              type="button"
              onClick={scanClaw}
              disabled={clawScanning}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 font-medium text-[12px] transition-colors cursor-pointer disabled:opacity-50"
            >
              {clawScanning ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-slate-600 border-t-transparent rounded-full animate-spin" />
                  <span>Scanning…</span>
                </>
              ) : (
                <span>Rescan Workspace</span>
              )}
            </button>
          </div>

          {Object.keys(uploadProgress).length > 0 && (
            <div className="space-y-2 pt-1 border-t border-gray-200/80">
              {Object.entries(uploadProgress).map(([filename, percent]) => (
                <div key={filename} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-gray-800 truncate">{filename}</span>
                    <span className="text-blue-600 font-semibold shrink-0">{percent}%</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-blue-600 h-full transition-all duration-200"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {clawFiles && clawFiles.length > 0 ? (
          <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
            {clawFiles.map((f) => {
              const lower = f.name.toLowerCase();
              const isApk = lower.endsWith(".apk") || f.isApk;
              const isArchive =
                lower.endsWith(".zip") ||
                lower.endsWith(".jar") ||
                lower.endsWith(".tar") ||
                lower.endsWith(".gz") ||
                f.isArchive;
              const isBinary =
                lower.endsWith(".so") ||
                lower.endsWith(".dex") ||
                lower.endsWith(".bin") ||
                lower.endsWith(".exe") ||
                f.isBinary;
              const typeTag = isApk ? "APK" : isBinary ? "BIN" : isArchive ? "ARC" : "FILE";

              return (
                <div key={f.name} className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openClawFilePreview(f.name)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-semibold text-slate-500 shrink-0">
                        [{typeTag}]
                      </span>
                      <span className="text-[13px] font-medium text-gray-900 truncate font-mono">
                        {f.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-500 font-mono mt-0.5 tabular-nums">
                      {f.source} · {f.size}
                    </div>
                    {analysisProgress[f.name] !== undefined && (
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center justify-between text-[10.5px] text-purple-700 font-mono tabular-nums">
                          <span>Ghidra Analysis</span>
                          <span>{Math.round(analysisProgress[f.name])}%</span>
                        </div>
                        <div className="w-full bg-purple-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="h-full bg-purple-600 transition-all duration-200"
                            style={{ width: `${analysisProgress[f.name]}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openClawFilePreview(f.name)}
                      className="text-gray-700 hover:text-gray-950 text-[11.5px] font-medium px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      {isApk ? "Inspect" : isBinary ? "Inspect" : "View"}
                    </button>
                    <button
                      type="button"
                      onClick={() => notify(`Imported ${f.name} to AgentForge workspace`)}
                      className="text-blue-700 text-[11.5px] font-medium px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer"
                    >
                      Import
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-10 text-center border border-dashed border-gray-200 rounded-xl text-[12.5px] text-gray-400">
            {clawFiles === null
              ? "Tap Rescan Workspace or Upload File to inspect workspace artifacts."
              : "No files found in Claw workspace."}
          </div>
        )}
      </div>
    </div>
  );
};

/* ================= CHAT HISTORY VIEW ================= */
export interface HistoryViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  chatSessions: ChatSession[];
  activeChatId: string | null;
  openChat: (id: string) => void;
  deleteChatSession: (id: string) => void;
  onNewTask: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  onBack,
  onOpenSidebar,
  chatSessions,
  activeChatId,
  openChat,
  deleteChatSession,
  onNewTask,
}) => {
  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader
        title="Chat history"
        onBack={onBack}
        onOpenSidebar={onOpenSidebar}
        action={
          <button
            type="button"
            onClick={onNewTask}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            + New
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {chatSessions.length > 0 ? (
          <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
            {chatSessions.map((session) => {
              const isActive = session.id === activeChatId;
              return (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-gray-50 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => openChat(session.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-medium text-gray-900 truncate">
                        {session.title || "Untitled Task"}
                      </span>
                      {isActive && (
                        <span className="text-[10.5px] font-medium text-blue-600 shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-gray-500 mt-0.5 tabular-nums">
                      {session.messages.length} {session.messages.length === 1 ? "message" : "messages"}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteChatSession(session.id)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                    aria-label={`Delete ${session.title}`}
                  >
                    {ICONS.close}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-12 text-center border border-dashed border-gray-200 rounded-xl text-[13px] text-gray-400">
            No saved conversations yet
          </div>
        )}
      </div>
    </div>
  );
};
