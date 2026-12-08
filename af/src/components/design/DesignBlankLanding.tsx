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
}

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
}) => {
  const [savedOpen, setSavedOpen] = useState(false);
  const [corpusOpen, setCorpusOpen] = useState(false);
  const savedMenuRef = useRef<HTMLDivElement | null>(null);
  const corpusMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!savedOpen && !corpusOpen) return;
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

  const canSubmit = Boolean(prompt.trim()) && !aiBusy && !scanningProject;

  return (
    <div className="absolute inset-0 z-20 bg-[#fafafa] flex flex-col overflow-hidden text-slate-900">
      <header className="h-14 bg-white px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[38px] min-w-[38px] px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 text-sm font-semibold flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
            title="Back to Home"
            aria-label="Back to Home"
          >
            ←
          </button>
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            GUI Studio
          </span>
          <span
            className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${
              cloudSignedIn ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
            }`}
          >
            {cloudSignedIn ? "Cloud + Local Sync" : "Local Storage"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {corpusEntries.length > 0 && onLoadCorpusEntry && (
            <div ref={corpusMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={corpusOpen}
                onClick={() => setCorpusOpen((v) => !v)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
              >
                Corpus ({corpusEntries.length})
              </button>
              {corpusOpen && (
                <div className="absolute right-0 top-full mt-2 w-76 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 p-2 space-y-1">
                  <div className="px-2.5 py-1 text-[11.5px] font-semibold text-slate-500">
                    Verified Skele-Code Corpus
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {corpusEntries.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => {
                          setCorpusOpen(false);
                          onLoadCorpusEntry(entry);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-50 text-[12px] text-slate-700 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900">{entry.title}</div>
                          <div className="truncate text-[10.5px] text-slate-500">{entry.prompt}</div>
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 shrink-0">
                          {entry.integrityPct}%
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {savedDocs.length > 0 && (
            <div ref={savedMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={savedOpen}
                onClick={() => setSavedOpen((v) => !v)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
              >
                Saved ({savedDocs.length})
              </button>
              {savedOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 p-2 space-y-1">
                  <div className="px-2.5 py-1 text-[11.5px] font-semibold text-slate-500">
                    Open Saved Design
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {savedDocs.map((d) => {
                      const inCloud = Boolean(cloudDocIds?.has(d.id));
                      return (
                        <div
                          key={d.id}
                          className="group flex items-center gap-1 rounded-xl hover:bg-slate-50 pr-1"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSavedOpen(false);
                              onOpenSavedDoc(d);
                            }}
                            className="flex-1 min-w-0 text-left px-2.5 py-2 text-[12px] text-slate-700 flex items-center justify-between gap-2 cursor-pointer transition-colors focus-visible:outline-none"
                          >
                            <span className="truncate font-medium">{d.name}</span>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {inCloud ? "Cloud" : "Local"}
                            </span>
                          </button>
                          {onDeleteSavedDoc && (
                            <button
                              type="button"
                              title="Delete design"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteSavedDoc(d.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center text-[11px] cursor-pointer shrink-0"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenBlankFrame}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
          >
            Blank frame
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8 overflow-y-auto">
        <div className="w-full max-w-[740px]">
          <div className="text-center mb-6">
            <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-tight text-slate-900 text-balance">
              Design a GUI for your project
            </h1>
            <p className="text-[13.5px] text-slate-500 mt-1.5 max-w-lg mx-auto">
              Pick a project to scan and a GUI model below, then describe the screen to create.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canSubmit) onSubmitPrompt();
            }}
            className="bg-white border border-slate-200 rounded-2xl shadow-[0_12px_32px_rgba(15,23,42,0.06)] p-4 sm:p-5 focus-within:border-sky-500/70 focus-within:ring-4 focus-within:ring-sky-500/10 transition-all duration-150"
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
              className="w-full bg-transparent text-[14.5px] text-slate-900 placeholder:text-slate-400 outline-none resize-none leading-relaxed"
            />

            <div className="pt-3.5 mt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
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
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${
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
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${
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
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0d99ff] hover:bg-sky-600 text-white text-[13px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50"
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
        </div>
      </main>
    </div>
  );
};
