import React from "react";
import type { User } from "firebase/auth";
import type { ProjectSummary } from "../hooks/useFirestoreWorkspace";
import { ICONS } from "./Icons";

export interface SidebarNavItem {
  icon: React.ReactNode;
  label: string;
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
  activeProject,
  setActiveProject,
  addProject,
  deleteProject,
  notify,
}) => {
  if (!open) return null;

  const isNavItemActive = (label: string) =>
    (view === "android-reforge" && label === "Android Reforge") ||
    (view === "research" && label === "Deep Research") ||
    (view === "crew" && label === "Crew Missions") ||
    (view === "brainstorm" && label === "Brainstorm") ||
    (view === "gateways" && label === "Gateways") ||
    (view === "connectors" && label === "Connectors") ||
    (view === "tasks" && label === "Scheduled tasks") ||
    (view === "claw" && label === "AgentForge Claw") ||
    (view === "history" && label === "Chat history") ||
    (view === "settings" && label === "Settings");

  return (
    <>
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px] z-[90] transition-opacity"
        onClick={onClose}
      />
      <aside className="absolute top-0 left-0 bottom-0 w-[280px] bg-white z-[100] shadow-2xl flex flex-col border-r border-gray-200">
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
        <div className="px-3 py-3 space-y-1 overflow-y-auto flex-1">
          {sidebarItems
            .filter((item) =>
              item.label.toLowerCase().includes(sidebarSearchQuery.trim().toLowerCase())
            )
            .map((item) => {
              const isActive = isNavItemActive(item.label);
              return (
                <button
                  type="button"
                  key={item.label}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] transition-colors cursor-pointer ${
                    isActive
                      ? "bg-slate-100 text-slate-900 font-semibold"
                      : "text-slate-600 hover:bg-gray-50 hover:text-slate-900"
                  }`}
                >
                  <span className={isActive ? "text-slate-900" : "text-slate-400"}>{item.icon}</span>
                  <span className="flex-1 text-left truncate whitespace-nowrap">{item.label}</span>
                  {item.badge && (
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}

          <div className="pt-3 border-t border-gray-100 mt-3">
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
    </>
  );
};
