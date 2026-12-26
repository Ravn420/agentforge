import React from "react";
import type { User } from "firebase/auth";
import type { ChatSession } from "../api";
import type { ProjectSummary } from "../hooks/useFirestoreWorkspace";
import { ICONS } from "./Icons";

export interface SidebarNavItem {
  icon: React.ReactNode;
  label: string;
  group?: string;
  badge?: string;
  action: () => void;
}

interface SidebarDrawerProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  sidebarItems: SidebarNavItem[];
  sidebarSearchQuery: string;
  setSidebarSearchQuery: (q: string) => void;
  view: string;
  openView: (v: string) => void;
  projectsList: ProjectSummary[];
  chatSessions: ChatSession[];
  activeChatId: string | null;
  openChat: (id: string) => void;
  deleteChatSession: (id: string) => void;
  activeProject: ProjectSummary | null;
  setActiveProject: (p: ProjectSummary | null) => void;
  addProject: (name: string) => Promise<ProjectSummary>;
  deleteProject: (id: string) => Promise<void>;
  notify: (msg: string) => void;
}

export const SidebarDrawer: React.FC<SidebarDrawerProps> = ({
  open,
  onClose,
  user,
  authReady,
  authBusy,
  onSignIn,
  onSignOut,
  sidebarItems,
  sidebarSearchQuery,
  setSidebarSearchQuery,
  view,
  openView,
  projectsList,
  chatSessions,
  activeChatId,
  openChat,
  deleteChatSession,
  activeProject,
  setActiveProject,
  addProject,
  deleteProject,
  notify,
}) => {
  const [tasksExpanded, setTasksExpanded] = React.useState(true);
  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const isNavItemActive = (label: string) =>
    (view === "bots" && label === "Bots Studio") ||
    (view === "preview" && label === "Canvas Preview") ||
    (view === "design" && label === "Design Studio") ||
    (view === "android-reforge" && label === "Android Reforge") ||
    (view === "vms" && label === "VM Studio") ||
    (view === "terminal" && label === "Terminal") ||
    (view === "research" && label === "Deep Research") ||
    (view === "crew" && label === "Crew Missions") ||
    (view === "brainstorm" && label === "Brainstorm") ||
    (view === "gateways" && label === "Gateways") ||
    (view === "connectors" && label === "Connectors") ||
    (view === "tasks" && label === "Scheduled tasks") ||
    (view === "claw" && label === "AgentForge Claw") ||
    (view === "history" && label === "Chat history") ||
    (view === "settings" && label === "Settings");

  const groupedItems = React.useMemo(() => {
    const query = sidebarSearchQuery.trim().toLowerCase();
    const filtered = sidebarItems.filter((item) =>
      item.label.toLowerCase().includes(query)
    );
    const groups: { title: string; items: SidebarNavItem[] }[] = [];
    const byTitle = new Map<string, SidebarNavItem[]>();
    for (const item of filtered) {
      const title = item.group || "Tools";
      let bucket = byTitle.get(title);
      if (!bucket) {
        bucket = [];
        byTitle.set(title, bucket);
        groups.push({ title, items: bucket });
      }
      bucket.push(item);
    }
    return groups;
  }, [sidebarItems, sidebarSearchQuery]);

  return (
    <div
      className={`sidebar-drawer-wrapper absolute inset-0 z-[100] ${
        open ? "is-open" : "is-closed"
      }`}
      aria-hidden={!open}
    >
      <div
        className="sidebar-drawer-backdrop absolute inset-0 bg-black/40 backdrop-blur-[2px] cursor-pointer"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="sidebar-drawer-panel absolute top-0 left-0 bottom-0 w-[280px] bg-white shadow-2xl flex flex-col border-r border-gray-200">
        {/* Top Wordmark + Account */}
        <div className="px-5 pt-6 pb-4 border-b border-gray-100 space-y-4">
          <div className="flex items-center justify-between">
            <a
              href="/"
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              AgentForge
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-gray-100 hover:text-slate-900 transition-colors cursor-pointer"
              aria-label="Close sidebar"
            >
              {ICONS.close}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || ""}
                  className="w-8 h-8 rounded-lg border border-gray-200 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center text-white font-semibold text-xs shrink-0">
                  {user ? (user.displayName?.[0] || user.email?.[0] || "U").toUpperCase() : "AF"}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-slate-900 truncate">
                  {user ? user.displayName || "Google User" : "Local Workspace"}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {user ? user.email : "Sign in to sync"}
                </div>
              </div>
            </div>

            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy}
                className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-slate-700 text-[11px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap"
              >
                {authBusy ? "..." : "Sign out"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy || !authReady}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap"
              >
                {authBusy ? "..." : "Sign in"}
              </button>
            )}
          </div>
        </div>

        {/* Navigation Links + Projects */}
        <div className="px-3 py-3 overflow-y-auto flex-1">
          {groupedItems.length > 0 ? (
            <div className="space-y-2.5">
              {groupedItems.map((group, groupIdx) => (
                <div
                  key={group.title}
                  className={groupIdx > 0 ? "pt-2.5 border-t border-gray-100" : ""}
                >
                  <div className="px-3 pb-1 text-[11px] font-medium text-slate-400">
                    {group.title}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const isActive = isNavItemActive(item.label);
                      return (
                        <button
                          type="button"
                          key={item.label}
                          onClick={() => {
                            item.action();
                            onClose();
                          }}
                          className={`w-full min-h-[40px] flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] transition-colors cursor-pointer ${
                            isActive
                              ? "bg-slate-100 text-slate-900 font-semibold"
                              : "text-slate-600 hover:bg-gray-50 hover:text-slate-900 font-medium"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 flex items-center justify-center shrink-0 [&_svg]:w-[18px] [&_svg]:h-[18px] ${
                              isActive ? "text-slate-900" : "text-slate-400"
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="flex-1 text-left truncate whitespace-nowrap">
                            {item.label}
                          </span>
                          {item.badge && (
                            <span
                              className={`text-[10.5px] font-medium shrink-0 whitespace-nowrap ${
                                item.badge === "Active"
                                  ? "text-emerald-600"
                                  : "text-slate-400"
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-3 py-4 text-[12.5px] text-slate-400">
              No matching tools
            </div>
          )}

          <div className="pt-3 border-t border-gray-100 mt-3 space-y-3">
            {/* Expandable Tasks Accordion */}
            <div>
              <div className="flex items-center justify-between px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => setTasksExpanded((v) => !v)}
                  className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
                >
                  <span className={`transition-transform duration-200 text-gray-400 ${tasksExpanded ? "rotate-90" : ""}`}>
                    ▶
                  </span>
                  <span>Tasks ({chatSessions.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    openView("home");
                    onClose();
                  }}
                  className="text-[11.5px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  + New
                </button>
              </div>

              {tasksExpanded && (
                <div className="space-y-0.5 mt-1 pl-1">
                  {chatSessions.map((session) => {
                    const isActive = session.id === activeChatId;
                    return (
                      <div
                        key={session.id}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] transition-colors ${
                          isActive
                            ? "bg-slate-100 text-slate-900 font-medium"
                            : "text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            openChat(session.id);
                            onClose();
                          }}
                          className="flex items-center gap-2.5 flex-1 text-left cursor-pointer min-w-0"
                        >
                          <span className={isActive ? "text-slate-900" : "text-gray-400"}>
                            {ICONS.chatBubble}
                          </span>
                          <span className="truncate">{session.title || "Untitled Task"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteChatSession(session.id);
                          }}
                          className="p-1 rounded text-gray-400 hover:text-red-600 transition-colors cursor-pointer shrink-0"
                          title="Delete task"
                          aria-label="Delete task"
                        >
                          {ICONS.close}
                        </button>
                      </div>
                    );
                  })}
                  {chatSessions.length === 0 && (
                    <div className="px-3 py-2 text-[12px] text-gray-400">
                      No tasks yet
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Projects Section */}
            <div className="pt-2 border-t border-gray-100">
              <div className="flex items-center justify-between px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    openView("project");
                    onClose();
                  }}
                  className="text-[12px] font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
                >
                  Projects ({projectsList.length})
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const name = "Project " + (projectsList.length + 1);
                    const newProj = await addProject(name);
                    setActiveProject(newProj);
                    openView("project");
                    onClose();
                    notify(`Created "${name}"`);
                  }}
                  className="text-[11.5px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  + New
                </button>
              </div>

              <div className="space-y-0.5 mt-1">
                {projectsList.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] transition-colors ${
                      activeProject?.id === p.id
                        ? "bg-blue-50 text-blue-700 font-medium"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProject(p);
                        openView("project");
                        onClose();
                      }}
                      className="flex items-center gap-2.5 flex-1 text-left cursor-pointer min-w-0"
                    >
                      <span className={activeProject?.id === p.id ? "text-blue-600" : "text-gray-400"}>
                        {ICONS.folder}
                      </span>
                      <span className="truncate">{p.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        const pid = p.id;
                        const pname = p.name;
                        await deleteProject(pid);
                        if (activeProject?.id === pid) {
                          setActiveProject(null);
                          openView("home");
                        }
                        notify(`Deleted "${pname}"`);
                      }}
                      className="p-1 rounded text-gray-400 hover:text-red-600 transition-colors cursor-pointer shrink-0"
                      title="Delete project"
                      aria-label="Delete project"
                    >
                      {ICONS.close}
                    </button>
                  </div>
                ))}
                {projectsList.length === 0 && (
                  <div className="px-3 py-2 text-[12px] text-gray-400">
                    No projects yet
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Clean Footer */}
        <div className="border-t border-gray-100 px-4 py-3 space-y-2.5 bg-white">
          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-500 focus-within:border-slate-400 focus-within:bg-white">
            <span>{ICONS.search}</span>
            <input
              value={sidebarSearchQuery}
              onChange={(e) => setSidebarSearchQuery(e.target.value)}
              placeholder="Filter tools..."
              className="flex-1 bg-transparent outline-none text-[12.5px] text-gray-800 placeholder-gray-400"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                openView("home");
                onClose();
              }}
              className="flex-1 py-2 rounded-xl border border-gray-200 text-[12px] font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              New Chat
            </button>
            <button
              type="button"
              onClick={() => {
                openView("settings");
                onClose();
              }}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium transition-colors cursor-pointer"
            >
              Settings
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
