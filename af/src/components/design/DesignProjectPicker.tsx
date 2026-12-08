import React, { useEffect, useRef, useState } from "react";
import type { ProjectSummary } from "../../hooks/useFirestoreWorkspace";
import type { DesignAvailableModel, ProjectDesignScanResult } from "../../shared/figmaTypes";

interface DesignProjectPickerProps {
  selectedProject: ProjectSummary;
  projectsList: ProjectSummary[];
  scanningProject: boolean;
  projectScan: ProjectDesignScanResult | null;
  align?: "left" | "right";
  onSelectProject: (project: ProjectSummary) => void;
  onRescan: () => void;
  onCreateProject?: (name: string) => Promise<void>;
}

export const DesignProjectPicker: React.FC<DesignProjectPickerProps> = ({
  selectedProject,
  projectsList,
  scanningProject,
  projectScan,
  align = "left",
  onSelectProject,
  onRescan,
  onCreateProject,
}) => {
  const [open, setOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const projectOptions = [
    { id: "workspace-app", name: "AgentForge Workspace" },
    ...projectsList.filter((p) => p.id !== "workspace-app"),
  ];

  const handleCreate = async () => {
    const clean = newProjectName.trim();
    if (!clean || !onCreateProject || creating) return;
    setCreating(true);
    try {
      await onCreateProject(clean);
      setNewProjectName("");
      setOpen(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="min-h-[38px] flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[12px] font-medium text-slate-800 cursor-pointer transition-colors max-w-[210px] sm:max-w-[250px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 focus-visible:border-sky-500"
        title={
          projectScan
            ? `${projectScan.architectureSummary} (${projectScan.scannedFilesCount} files scanned)`
            : "Select target project to scan and design for"
        }
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-slate-500 shrink-0"
          aria-hidden="true"
        >
          <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
        </svg>
        <span className="truncate">{selectedProject.name}</span>
        {scanningProject ? (
          <span className="text-[11px] text-sky-600 font-mono shrink-0">Scanning…</span>
        ) : projectScan && projectScan.projectId === selectedProject.id ? (
          <span className="hidden sm:inline text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
            · {projectScan.scannedFilesCount} files
          </span>
        ) : null}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`text-slate-400 shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          className={`absolute ${
            align === "right" ? "right-0" : "left-0"
          } top-full mt-2 w-72 sm:w-80 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 p-3 space-y-2.5 text-left`}
        >
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11.5px] font-semibold text-slate-500">
              Target Project
            </span>
            <button
              type="button"
              disabled={scanningProject}
              onClick={onRescan}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-sky-600 hover:text-sky-800 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed rounded-md px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={scanningProject ? "animate-spin" : ""}
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
              <span>{scanningProject ? "Scanning…" : "Rescan codebase"}</span>
            </button>
          </div>

          <div className="max-h-44 overflow-y-auto space-y-1">
            {projectOptions.map((proj) => {
              const isSel = proj.id === selectedProject.id;
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => {
                    onSelectProject(proj);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-xl text-[12.5px] flex items-center justify-between gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${
                    isSel
                      ? "bg-slate-900 text-white font-semibold"
                      : "hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <span className="truncate">{proj.name}</span>
                  {isSel && <span className="text-[11px] opacity-80 shrink-0">Active</span>}
                </button>
              );
            })}
          </div>

          {onCreateProject && (
            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
              <input
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleCreate();
                  }
                }}
                placeholder="New project name…"
                aria-label="New project name"
                className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[12px] outline-none focus:bg-white focus:border-slate-900 transition-colors"
              />
              <button
                type="button"
                disabled={!newProjectName.trim() || creating}
                onClick={() => void handleCreate()}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
              >
                {creating ? "Creating…" : "Create"}
              </button>
            </div>
          )}

          {projectScan && (
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 space-y-1 text-[11px] text-slate-600">
              <div className="font-semibold text-slate-800 tabular-nums">
                {projectScan.framework} · {projectScan.scannedFilesCount} files
              </div>
              <div className="leading-snug">{projectScan.architectureSummary}</div>
              {projectScan.components.length > 0 && (
                <div className="text-[10.5px] text-slate-500 truncate">
                  Components: {projectScan.components.slice(0, 6).join(", ")}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface DesignModelSelectProps {
  value: string;
  models: DesignAvailableModel[];
  compact?: boolean;
  onChange: (modelId: string) => void;
}

export const DesignModelSelect: React.FC<DesignModelSelectProps> = ({
  value,
  models,
  compact = false,
  onChange,
}) => (
  <div className={`relative inline-flex items-center ${compact ? "max-w-[175px] sm:max-w-[215px]" : "max-w-[235px]"}`}>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="GUI Design Model"
      title={models.find((m) => m.id === value)?.reason || "Available GUI design model"}
      className="w-full min-h-[38px] appearance-none pl-3 pr-8 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[12px] font-medium text-slate-800 cursor-pointer transition-colors truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 focus-visible:border-sky-500"
    >
      {models.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name} ({m.badge})
        </option>
      ))}
    </select>
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="pointer-events-none absolute right-2.5 text-slate-400"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </div>
);
