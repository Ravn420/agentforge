import React, { useEffect, useRef, useState } from "react";
import type { ProjectSummary } from "../../hooks/useFirestoreWorkspace";
import type {
  DesignAvailableModel,
  DesignDocument,
  DesignViewport,
  ProjectDesignScanResult,
} from "../../shared/figmaTypes";
import type { DesignCorpusEntry } from "../../utils/figmaLayoutEngine";
import { DesignModelSelect, DesignProjectPicker } from "./DesignProjectPicker";

interface DesignBlankLandingProps {
  onBack: () => void;
  savedDocs: DesignDocument[];
  cloudDocIds?: Set<string>;
  cloudSignedIn?: boolean;
  prompt: string;
  onPromptChange: (value: string) => void;
  viewport: DesignViewport;
  onViewportChange: (vp: DesignViewport) => void;
  selectedProject: ProjectSummary;
  projectsList: ProjectSummary[];
  scanningProject: boolean;
  projectScan: ProjectDesignScanResult | null;
  availableModels: DesignAvailableModel[];
  selectedModel: string;
  aiBusy: boolean;
  onSelectProject: (project: ProjectSummary) => void;
  onRescanProject: () => void;
  onCreateProject?: (name: string) => Promise<void>;
  onSelectModel: (modelId: string) => void;
  onSubmitPrompt: () => void;
  onOpenBlankFrame: () => void;
  onOpenSavedDoc: (doc: DesignDocument) => void;
  onDeleteSavedDoc?: (id: string) => void;
  corpusEntries?: DesignCorpusEntry[];
  onLoadCorpusEntry?: (entry: DesignCorpusEntry) => void;
  onDeleteCorpusEntry?: (id: string) => void;
}

const TrashIcon: React.FC = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
  </svg>
);

export const DesignBlankLanding: React.FC<DesignBlankLandingProps> = ({
  onBack,
  savedDocs,
  cloudDocIds,
  cloudSignedIn = false,
  prompt,
  onPromptChange,
  viewport,
  onViewportChange,
  selectedProject,
  projectsList,
  scanningProject,
  projectScan,
  availableModels,
  selectedModel,
  aiBusy,
  onSelectProject,
  onRescanProject,
  onCreateProject,
  onSelectModel,
  onSubmitPrompt,
  onOpenBlankFrame,
  onOpenSavedDoc,
  onDeleteSavedDoc,
  corpusEntries = [],
  onLoadCorpusEntry,
  onDeleteCorpusEntry,
}) => {
  const [savedOpen, setSavedOpen] = useState(false);
  const [corpusOpen, setCorpusOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmCorpusId, setConfirmCorpusId] = useState<string | null>(null);
  const savedMenuRef = useRef<HTMLDivElement | null>(null);
  const corpusMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!savedOpen && !corpusOpen) {
      setConfirmDeleteId(null);
      setConfirmCorpusId(null);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (savedMenuRef.current && !savedMenuRef.current.contains(e.target as Node)) {
        setSavedOpen(false);
      }
      if (corpusMenuRef.current && !corpusMenuRef.current.contains(e.target as Node)) {
        setCorpusOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSavedOpen(false);
        setCorpusOpen(false);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [savedOpen, corpusOpen]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!confirmCorpusId) return;
    const t = window.setTimeout(() => setConfirmCorpusId(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmCorpusId]);

  const handleRequestDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onDeleteSavedDoc) return;
    if (confirmDeleteId === id) {
      onDeleteSavedDoc(id);
      setConfirmDeleteId(null);
    } else {
      setConfirmDeleteId(id);
    }
  };

  const handleRequestCorpusDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onDeleteCorpusEntry) return;
    if (confirmCorpusId === id) {
      onDeleteCorpusEntry(id);
      setConfirmCorpusId(null);
    } else {
      setConfirmCorpusId(id);
    }
  };

  const canSubmit = Boolean(prompt.trim()) && !aiBusy && !scanningProject;
  const recentDocs = savedDocs.slice(0, 6);

  return (
    <div className="absolute inset-0 z-20 bg-[#fafafa] flex flex-col overflow-hidden text-slate-900">
      <header className="min-h-[56px] bg-white px-3 sm:px-6 py-2 flex items-center justify-between gap-2 sm:gap-4 shrink-0 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[42px] min-w-[42px] sm:min-h-[38px] sm:min-w-[38px] px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-700 hover:text-slate-900 text-base sm:text-sm font-semibold flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
            title="Back to Home"
            aria-label="Back to Home"
          >
            ←
          </button>
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 whitespace-nowrap truncate">
            GUI Studio
          </span>
          <span
            className={`hidden md:inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold shrink-0 ${
              cloudSignedIn ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
            }`}
          >
            {cloudSignedIn ? "Cloud + Local Sync" : "Local Storage"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {corpusEntries.length > 0 && onLoadCorpusEntry && (
            <div ref={corpusMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={corpusOpen}
                onClick={() => {
                  setSavedOpen(false);
                  setCorpusOpen((v) => !v);
                }}
                className="min-h-[42px] sm:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-[12px] font-medium text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
              >
                <span className="hidden sm:inline">Corpus ({corpusEntries.length})</span>
                <span className="sm:hidden">Ref ({corpusEntries.length})</span>
              </button>
              {corpusOpen && (
                <>
                  <div
                    className="sm:hidden fixed inset-0 z-40 bg-black/25"
                    onClick={() => setCorpusOpen(false)}
                  />
                  <div className="fixed inset-x-3 top-16 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-80 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 p-2.5 space-y-1.5 max-h-[70dvh] flex flex-col">
                    <div className="px-2 py-1 flex items-center justify-between text-[12px] font-semibold text-slate-600 shrink-0">
                      <span>Verified Corpus ({corpusEntries.length})</span>
                      <button
                        type="button"
                        onClick={() => setCorpusOpen(false)}
                        className="sm:hidden w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold"
                        aria-label="Close corpus menu"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="overflow-y-auto space-y-1 flex-1 min-h-0">
                      {corpusEntries.map((entry) => {
                        const confirming = confirmCorpusId === entry.id;
                        return (
                          <div
                            key={entry.id}
                            className="flex items-center gap-1 rounded-xl hover:bg-slate-50 pr-1"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setCorpusOpen(false);
                                onLoadCorpusEntry(entry);
                              }}
                              className="flex-1 min-w-0 min-h-[44px] text-left px-2.5 py-2 text-[12.5px] text-slate-700 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium text-slate-900">{entry.title}</div>
                                <div className="truncate text-[11px] text-slate-500">{entry.prompt}</div>
                              </div>
                              <span className="text-[10.5px] font-mono tabular-nums text-slate-500 shrink-0">
                                {entry.integrityPct}%
                              </span>
                            </button>
                            {onDeleteCorpusEntry && (
                              <button
                                type="button"
                                title={confirming ? "Tap again to delete" : "Delete corpus entry"}
                                aria-label={confirming ? `Confirm delete ${entry.title}` : `Delete ${entry.title}`}
                                onClick={(e) => handleRequestCorpusDelete(entry.id, e)}
                                className={`min-h-[38px] shrink-0 rounded-lg flex items-center justify-center px-2 text-[11px] font-semibold cursor-pointer transition-colors ${
                                  confirming
                                    ? "bg-rose-600 text-white"
                                    : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                }`}
                              >
                                {confirming ? "Delete?" : <TrashIcon />}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {savedDocs.length > 0 && (
            <div ref={savedMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={savedOpen}
                onClick={() => {
                  setCorpusOpen(false);
                  setSavedOpen((v) => !v);
                }}
                className="min-h-[42px] sm:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-[12px] font-medium text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
              >
                Saved ({savedDocs.length})
              </button>
              {savedOpen && (
                <>
                  <div
                    className="sm:hidden fixed inset-0 z-40 bg-black/25"
                    onClick={() => setSavedOpen(false)}
                  />
                  <div className="fixed inset-x-3 top-16 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-80 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 p-2.5 space-y-1.5 max-h-[70dvh] flex flex-col">
                    <div className="px-2 py-1 flex items-center justify-between text-[12px] font-semibold text-slate-600 shrink-0">
                      <span>Saved Designs ({savedDocs.length})</span>
                      <button
                        type="button"
                        onClick={() => setSavedOpen(false)}
                        className="sm:hidden w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold"
                        aria-label="Close saved designs"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="overflow-y-auto space-y-1 flex-1 min-h-0">
                      {savedDocs.map((d) => {
                        const inCloud = Boolean(cloudDocIds?.has(d.id));
                        const confirming = confirmDeleteId === d.id;
                        return (
                          <div
                            key={d.id}
                            className="flex items-center gap-1 rounded-xl hover:bg-slate-50 pr-1 border border-transparent hover:border-slate-200/70 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSavedOpen(false);
                                onOpenSavedDoc(d);
                              }}
                              className="flex-1 min-w-0 min-h-[44px] text-left px-2.5 py-2 text-[13px] sm:text-[12px] text-slate-700 flex items-center justify-between gap-2 cursor-pointer transition-colors focus-visible:outline-none"
                            >
                              <span className="truncate font-medium text-slate-900">{d.name}</span>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                {inCloud ? "Cloud" : "Local"}
                              </span>
                            </button>
                            {onDeleteSavedDoc && (
                              <button
                                type="button"
                                title={confirming ? "Tap again to delete" : "Delete design"}
                                aria-label={confirming ? `Confirm delete ${d.name}` : `Delete ${d.name}`}
                                onClick={(e) => handleRequestDelete(d.id, e)}
                                className={`min-h-[40px] min-w-[40px] px-2 rounded-lg flex items-center justify-center text-[11px] font-semibold cursor-pointer shrink-0 transition-colors ${
                                  confirming
                                    ? "bg-rose-600 text-white"
                                    : "text-slate-400 hover:text-rose-600 hover:bg-rose-50 active:bg-rose-100"
                                }`}
                              >
                                {confirming ? "Delete?" : <TrashIcon />}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenBlankFrame}
            className="min-h-[42px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-[12px] font-medium text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
          >
            <span className="hidden sm:inline">Blank frame</span>
            <span className="sm:hidden">+ Blank</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-start sm:justify-center px-3.5 sm:px-6 pt-6 sm:pt-8 pb-[max(28px,env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain">
        <div className="w-full max-w-[740px]">
          <div className="text-center mb-5 sm:mb-6">
            <h1 className="text-[22px] sm:text-[28px] font-semibold tracking-tight text-slate-900 text-balance">
              Design a GUI for your project
            </h1>
            <p className="text-[13px] sm:text-[13.5px] text-slate-500 mt-1.5 max-w-lg mx-auto">
              Pick a project and model below, then describe the screen to create.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canSubmit) onSubmitPrompt();
            }}
            className="bg-white border border-slate-200 rounded-2xl shadow-[0_12px_32px_rgba(15,23,42,0.06)] p-3.5 sm:p-5 focus-within:border-sky-500/70 focus-within:ring-4 focus-within:ring-sky-500/10 transition-all duration-150"
          >
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (canSubmit) onSubmitPrompt();
                }
              }}
              aria-label="GUI design prompt"
              placeholder={`Describe the interface to design for ${selectedProject.name}…`}
              className="w-full bg-transparent text-[16px] sm:text-[14.5px] text-slate-900 placeholder:text-slate-400 outline-none resize-none leading-relaxed"
            />

            <div className="pt-3 mt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <DesignProjectPicker
                  selectedProject={selectedProject}
                  projectsList={projectsList}
                  scanningProject={scanningProject}
                  projectScan={projectScan}
                  align="left"
                  onSelectProject={onSelectProject}
                  onRescan={onRescanProject}
                  onCreateProject={onCreateProject}
                />

                <DesignModelSelect
                  value={selectedModel}
                  models={availableModels}
                  onChange={onSelectModel}
                />

                <div
                  role="group"
                  aria-label="Target viewport"
                  className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/70"
                >
                  <button
                    type="button"
                    onClick={() => onViewportChange("desktop")}
                    className={`min-h-[38px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-[12px] sm:text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${
                      viewport === "desktop"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewportChange("mobile")}
                    className={`min-h-[38px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-[12px] sm:text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${
                      viewport === "mobile"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Mobile
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full sm:w-auto min-h-[46px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-[#0d99ff] hover:bg-sky-600 active:bg-sky-700 text-white text-[14px] sm:text-[13px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50"
              >
                {aiBusy ? "Designing…" : scanningProject ? "Scanning…" : "Generate Design"}
              </button>
            </div>
          </form>

          <div className="mt-3 px-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500">
            <span className="truncate tabular-nums">
              {scanningProject
                ? `Scanning ${selectedProject.name}…`
                : projectScan && projectScan.projectId === selectedProject.id
                  ? `${selectedProject.name} · ${projectScan.framework} · ${projectScan.scannedFilesCount} files scanned${corpusEntries.length > 0 ? ` · ${corpusEntries.length} corpus anchors` : ""}`
                  : `${selectedProject.name} ready${corpusEntries.length > 0 ? ` · ${corpusEntries.length} corpus anchors` : ""}`}
            </span>
            <span className="hidden sm:inline text-slate-400">
              Press Enter to generate Skele-Code in a new tab
            </span>
          </div>

          {recentDocs.length > 0 && (
            <section className="mt-6" aria-label="Recent saved designs">
              <div className="flex items-center justify-between px-1 mb-2.5">
                <h2 className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                  Saved Designs ({savedDocs.length})
                </h2>
                {savedDocs.length > recentDocs.length && (
                  <button
                    type="button"
                    onClick={() => setSavedOpen(true)}
                    className="text-[12px] font-medium text-sky-600 hover:text-sky-800 cursor-pointer"
                  >
                    View all
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {recentDocs.map((d) => {
                  const inCloud = Boolean(cloudDocIds?.has(d.id));
                  const confirming = confirmDeleteId === d.id;
                  const vp = d.pages?.[0]?.viewport || "desktop";
                  return (
                    <div
                      key={d.id}
                      className="bg-white border border-slate-200 rounded-2xl p-2 pl-3 flex items-center gap-2 hover:border-slate-300 shadow-2xs transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenSavedDoc(d)}
                        className="flex-1 min-w-0 min-h-[44px] text-left flex flex-col justify-center cursor-pointer"
                      >
                        <span className="text-[13.5px] font-semibold text-slate-900 truncate">
                          {d.name}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate tabular-nums">
                          {vp === "mobile" ? "Mobile 390px" : vp === "tablet" ? "Tablet 768px" : "Desktop 1200px"} · {inCloud ? "Cloud" : "Local"}
                        </span>
                      </button>
                      {onDeleteSavedDoc && (
                        <button
                          type="button"
                          title={confirming ? "Tap again to permanently delete" : "Delete design"}
                          aria-label={confirming ? `Confirm delete ${d.name}` : `Delete ${d.name}`}
                          onClick={(e) => handleRequestDelete(d.id, e)}
                          className={`min-h-[42px] min-w-[42px] px-2.5 rounded-xl flex items-center justify-center text-[11.5px] font-semibold cursor-pointer shrink-0 transition-colors ${
                            confirming
                              ? "bg-rose-600 text-white shadow-xs"
                              : "bg-slate-50 text-slate-500 hover:bg-rose-50 hover:text-rose-600 active:bg-rose-100"
                          }`}
                        >
                          {confirming ? "Delete?" : <TrashIcon />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
