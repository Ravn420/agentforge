import React, { useCallback, useEffect, useState } from "react";
import { ICONS } from "../components/Icons";
import { botsApi } from "../utils/botsApi";
import type { ModelCatalogItem } from "../data/catalog";
import type { BotsSnapshot } from "../shared/botTypes";
import { BotGroupChatsTab, BotsRosterTab } from "../components/bots/BotWorkspaceTabs";
import { BotApprovalsTab, BotKanbanTab, BotRoutinesTab } from "../components/bots/BotOpsTabs";
import { BotMcpGatewayTab, BotSkillsAndToolsTab } from "../components/bots/BotGatewayAndSkillsTabs";
import { BotBrainTab } from "../components/bots/BotBrainTab";
import { BotTeamsTab } from "../components/bots/TeamsTab";
import { ManagerTab } from "../components/bots/ManagerTab";
import { FinchMarketTab } from "../components/bots/FinchMarketTab";
import type { OfficeNavigateTarget } from "../components/bots/office/Office3DTab";

const Office3DTab = React.lazy(() =>
  import("../components/bots/office/Office3DTab").then((m) => ({
    default: m.Office3DTab,
  }))
);

export type BotsPrimaryTab =
  | "manager"
  | "bots"
  | "teams"
  | "brain"
  | "office"
  | "groups"
  | "tasks"
  | "finch"
  | "setup";
type TasksSubTab = "kanban" | "routines" | "approvals";
type SetupSubTab = "skills" | "tools" | "mcp";

interface BotsViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  models: ModelCatalogItem[];
  notify: (msg: string) => void;
  initialTab?: BotsPrimaryTab;
  onOpenAppView?: (view: "research" | "brainstorm" | "terminal" | "design") => void;
}

export const BotsView: React.FC<BotsViewProps> = ({
  onBack,
  onOpenSidebar,
  models,
  notify,
  initialTab,
  onOpenAppView,
}) => {
  const [tab, setTab] = useState<BotsPrimaryTab>(initialTab || "manager");
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);
  const [tasksTab, setTasksTab] = useState<TasksSubTab>("kanban");
  const [setupTab, setSetupTab] = useState<SetupSubTab>("skills");
  const [snapshot, setSnapshot] = useState<BotsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeGroupRoomId, setActiveGroupRoomId] = useState<string | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const data = await botsApi.snapshot();
      setSnapshot(data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Failed to load Bots studio");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleOfficeNavigate = useCallback(
    (target: OfficeNavigateTarget) => {
      if (target === "bots") setTab("bots");
      else if (target === "brain") setTab("brain");
      else if (target === "groups") setTab("groups");
      else if (target === "kanban" || target === "routines" || target === "approvals") {
        setTasksTab(target);
        setTab("tasks");
      } else if (target === "skills" || target === "mcp") {
        setSetupTab(target);
        setTab("setup");
      } else if (
        target === "research" ||
        target === "brainstorm" ||
        target === "terminal" ||
        target === "design"
      ) {
        onOpenAppView?.(target);
      }
    },
    [onOpenAppView]
  );

  const pendingApprovals =
    snapshot?.approvals.filter((a) => a.status === "pending").length || 0;
  const queuedKanban = snapshot?.kanban.filter((k) => k.column === "queued").length || 0;
  const tasksBadge = pendingApprovals + queuedKanban;

  const handleOpenGroupChat = useCallback((roomId: string) => {
    setActiveGroupRoomId(roomId);
    setTab("groups");
  }, []);

  const tabs: Array<{ id: BotsPrimaryTab; label: string; count?: number; alert?: boolean }> = [
    { id: "manager", label: "Manager", count: snapshot?.delegations?.length || undefined },
    { id: "bots", label: "Bots", count: snapshot?.bots.length },
    { id: "teams", label: "Teams", count: snapshot?.teams?.length },
    { id: "brain", label: "Brain", count: snapshot?.brain.length },
    { id: "office", label: "3D Office" },
    { id: "groups", label: "Chat", count: snapshot?.groupChats.length },
    { id: "tasks", label: "Tasks", count: tasksBadge || undefined, alert: pendingApprovals > 0 },
    { id: "finch", label: "Finch Market" },
    { id: "setup", label: "Setup" },
  ];

  return (
    <div className="flex flex-col h-full w-full bg-slate-50 text-slate-900 overflow-hidden">
      {/* Clean Header */}
      <header className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Open menu"
          >
            {ICONS.menu}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Back to home"
          >
            {ICONS.back}
          </button>
          <h1 className="text-[15px] font-semibold tracking-tight text-slate-900 truncate">
            Bots
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer shrink-0"
        >
          Refresh
        </button>
      </header>

      {/* Simplified Tab Navigation */}
      <nav className="px-4 bg-white border-b border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
                active
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              {t.label}
              {t.count !== undefined ? (
                <span
                  className={`ml-1.5 text-[11.5px] font-mono tabular-nums ${
                    t.alert ? "text-amber-700 font-semibold" : "text-slate-400"
                  }`}
                >
                  {t.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Content */}
      <main
        className={
          tab === "office"
            ? "flex-1 relative w-full min-h-0 overflow-hidden"
            : "flex-1 overflow-y-auto px-4 py-6 sm:px-6 max-w-[1200px] w-full mx-auto"
        }
      >
        {loading ? (
          <div className="py-16 flex items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-[12.5px] text-rose-700">
            {error}
          </div>
        ) : snapshot ? (
          <>
            {tab === "manager" && (
              <ManagerTab
                bots={snapshot.bots}
                delegations={snapshot.delegations || []}
                onRefresh={refresh}
                onOpenKanban={() => {
                  setTasksTab("kanban");
                  setTab("tasks");
                }}
                onOpenApprovals={() => {
                  setTasksTab("approvals");
                  setTab("tasks");
                }}
                notify={notify}
              />
            )}

            {tab === "bots" && (
              <BotsRosterTab
                bots={snapshot.bots}
                skills={snapshot.skills}
                tools={snapshot.tools}
                models={models}
                onRefresh={refresh}
                notify={notify}
              />
            )}

            {tab === "teams" && (
              <BotTeamsTab
                bots={snapshot.bots}
                teams={snapshot.teams || []}
                tools={snapshot.tools}
                onRefresh={refresh}
                onOpenGroupChat={handleOpenGroupChat}
                notify={notify}
              />
            )}

            {tab === "brain" && (
              <BotBrainTab
                entries={snapshot.brain}
                settings={snapshot.brainSettings}
                onRefresh={refresh}
                notify={notify}
              />
            )}

            {tab === "office" && (
              <React.Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center bg-[#dce5ef] text-[12.5px] text-slate-600">
                    Loading 3D office…
                  </div>
                }
              >
                <Office3DTab
                  snapshot={snapshot}
                  onRefresh={refresh}
                  onNavigateTab={handleOfficeNavigate}
                  notify={notify}
                />
              </React.Suspense>
            )}

            {tab === "groups" && (
              <BotGroupChatsTab
                bots={snapshot.bots}
                rooms={snapshot.groupChats}
                onRefresh={refresh}
                notify={notify}
                initialRoomId={activeGroupRoomId}
              />
            )}

            {tab === "tasks" && (
              <div className="space-y-5">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(
                    [
                      { id: "kanban", label: "Board", count: queuedKanban || undefined },
                      { id: "routines", label: "Routines", count: snapshot.routines.length || undefined },
                      { id: "approvals", label: "Approvals", count: pendingApprovals || undefined },
                    ] as Array<{ id: TasksSubTab; label: string; count?: number }>
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setTasksTab(sub.id)}
                      className={`px-3.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        tasksTab === sub.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {sub.label}
                      {sub.count !== undefined ? (
                        <span
                          className={`ml-1.5 text-[11px] font-mono tabular-nums ${
                            sub.id === "approvals" && pendingApprovals > 0
                              ? "text-amber-700 font-semibold"
                              : "text-slate-400"
                          }`}
                        >
                          {sub.count}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>

                {tasksTab === "kanban" && (
                  <BotKanbanTab
                    items={snapshot.kanban}
                    bots={snapshot.bots}
                    onRefresh={refresh}
                    notify={notify}
                  />
                )}
                {tasksTab === "routines" && (
                  <BotRoutinesTab
                    routines={snapshot.routines}
                    bots={snapshot.bots}
                    onRefresh={refresh}
                    notify={notify}
                  />
                )}
                {tasksTab === "approvals" && (
                  <BotApprovalsTab
                    approvals={snapshot.approvals}
                    policy={snapshot.approvalPolicy}
                    onRefresh={refresh}
                    notify={notify}
                  />
                )}
              </div>
            )}

            {tab === "finch" && (
              <FinchMarketTab
                onRefresh={refresh}
                onOpenManager={() => setTab("manager")}
                onOpenKanban={() => {
                  setTasksTab("kanban");
                  setTab("tasks");
                }}
                onOpenApprovals={() => {
                  setTasksTab("approvals");
                  setTab("tasks");
                }}
                onOpenSkills={() => {
                  setSetupTab("skills");
                  setTab("setup");
                }}
                notify={notify}
              />
            )}

            {tab === "setup" && (
              <div className="space-y-5">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(
                    [
                      { id: "skills", label: "Skills", count: snapshot.skills.length },
                      { id: "tools", label: "Tools", count: snapshot.tools.length },
                      { id: "mcp", label: "Connections" },
                    ] as Array<{ id: SetupSubTab; label: string; count?: number }>
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSetupTab(sub.id)}
                      className={`px-3.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        setupTab === sub.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {sub.label}
                      {sub.count !== undefined ? (
                        <span className="ml-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                          {sub.count}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>

                {(setupTab === "skills" || setupTab === "tools") && (
                  <BotSkillsAndToolsTab
                    skills={snapshot.skills}
                    tools={snapshot.tools}
                    bots={snapshot.bots}
                    onRefresh={refresh}
                    notify={notify}
                    section={setupTab}
                  />
                )}
                {setupTab === "mcp" && (
                  <BotMcpGatewayTab
                    status={snapshot.mcpStatus}
                    onRefresh={refresh}
                    notify={notify}
                  />
                )}
              </div>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
};
