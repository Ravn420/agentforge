import React from "react";
import api, { type BrainstormMessage, type BrainstormEngineResult } from "../api";
import { byId, type ModelCatalogItem } from "../data/catalog";
import { FilePicker, AttachedFilePills, type AttachedFile } from "../FilePicker";
import { StatusBar, SubHeader } from "../components/CommonUI";
import { ModelSelectorMenu } from "../components/ModelSelectorMenu";

interface BrainstormViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  bsViewMode: "session" | "continuous";
  setBsViewMode: (m: "session" | "continuous") => void;
  bsTopic: string;
  setBsTopic: (t: string) => void;
  bsState: "idle" | "running" | "done";
  bsResult: BrainstormEngineResult | null;
  bsMessages: BrainstormMessage[];
  bsScriptRef: React.MutableRefObject<any>;
  bsTechnique: "multi_lens" | "scamper" | "six_hats" | "first_principles" | "reverse";
  setBsTechnique: (t: "multi_lens" | "scamper" | "six_hats" | "first_principles" | "reverse") => void;
  bsModel: string;
  setBsModel: (m: string) => void;
  bsUnchained: boolean;
  setBsUnchained: (u: boolean) => void;
  bsActiveBucket: "all" | "quick_wins" | "moonshots" | "unconventional" | "ai_first";
  setBsActiveBucket: (b: "all" | "quick_wins" | "moonshots" | "unconventional" | "ai_first") => void;
  bsSelectedIdeaId: string | null;
  setBsSelectedIdeaId: (id: string | null) => void;
  bsPhaseTab: "ideas" | "framing" | "matrix" | "plan" | "room";
  setBsPhaseTab: (tab: "ideas" | "framing" | "matrix" | "plan" | "room") => void;
  bsCompletedTasks: Record<string, boolean>;
  setBsCompletedTasks: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  bsMatrixFilter: "all" | "quick_wins" | "strategic_bets" | "fill_ins" | "reconsider";
  setBsMatrixFilter: (f: "all" | "quick_wins" | "strategic_bets" | "fill_ins" | "reconsider") => void;
  showBsModelPicker: boolean;
  setShowBsModelPicker: (v: boolean) => void;
  brainstormAttachedFiles: AttachedFile[];
  setBrainstormAttachedFiles: React.Dispatch<React.SetStateAction<AttachedFile[]>>;
  researchQuery: string;
  setResearchQuery: (q: string) => void;
  startBrainstorm: (topicArg?: string) => void;
  stopBrainstorm: () => void;
  skipBrainstormToResults: () => void;
  exportBrainstormBlueprint: (res: BrainstormEngineResult) => void;
  continuousMode: "Standard" | "Unchained";
  setContinuousMode: (m: "Standard" | "Unchained") => void;
  continuousTopic: string;
  setContinuousTopic: (t: string) => void;
  continuousSession: any;
  setContinuousSession: React.Dispatch<React.SetStateAction<any>>;
  continuousRunning: boolean;
  setContinuousRunning: React.Dispatch<React.SetStateAction<boolean>>;
  continuousTicking: boolean;
  setContinuousTicking: React.Dispatch<React.SetStateAction<boolean>>;
  models: ModelCatalogItem[];
  openView: (v: string) => void;
  setCrewGoal: (goal: string) => void;
  kickoffCrew: (goal?: string) => void;
  sendChatMessage: (text?: string) => void;
  notify: (msg: string) => void;
}

export const BrainstormView: React.FC<BrainstormViewProps> = ({
  onBack,
  onOpenSidebar,
  bsViewMode,
  setBsViewMode,
  bsTopic,
  setBsTopic,
  bsState,
  bsResult,
  bsMessages,
  bsScriptRef,
  bsTechnique,
  setBsTechnique,
  bsModel,
  setBsModel,
  bsUnchained,
  setBsUnchained,
  bsActiveBucket,
  setBsActiveBucket,
  bsSelectedIdeaId,
  setBsSelectedIdeaId,
  bsPhaseTab,
  setBsPhaseTab,
  bsCompletedTasks,
  setBsCompletedTasks,
  bsMatrixFilter,
  setBsMatrixFilter,
  showBsModelPicker,
  setShowBsModelPicker,
  brainstormAttachedFiles,
  setBrainstormAttachedFiles,
  researchQuery,
  setResearchQuery,
  startBrainstorm,
  stopBrainstorm,
  skipBrainstormToResults,
  exportBrainstormBlueprint,
  continuousMode,
  setContinuousMode,
  continuousTopic,
  setContinuousTopic,
  continuousSession,
  setContinuousSession,
  continuousRunning,
  setContinuousRunning,
  continuousTicking,
  setContinuousTicking,
  models,
  openView,
  setCrewGoal,
  kickoffCrew,
  sendChatMessage,
  notify,
}) => {
  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader
        title="Brainstorm"
        onBack={onBack}
        onOpenSidebar={onOpenSidebar}
        action={
          bsViewMode === "session" && bsResult ? (
            <button
              type="button"
              onClick={() => exportBrainstormBlueprint(bsResult)}
              className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[11px] font-medium hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Export
            </button>
          ) : bsViewMode === "continuous" && (continuousSession?.rows?.length || 0) > 0 ? (
            <button
              type="button"
              onClick={() => {
                const csv = [
                  "Timestamp,Mode,Category,Idea Name,Mechanism,Risk,Actionable Step",
                  ...continuousSession.rows.map((r: any) =>
                    [r.timestamp, r.mode, r.category, r.ideaName, r.mechanism, r.riskFeasibility, r.actionableStep]
                      .map((val) => `"${String(val || "").replace(/"/g, '""')}"`)
                      .join(",")
                  ),
                ].join("\n");
                const blob = new Blob([csv], { type: "text/csv" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `Brainstorm_${continuousSession.sessionId}.csv`;
                a.click();
                URL.revokeObjectURL(url);
                notify("Exported CSV");
              }}
              className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[11px] font-medium hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Export CSV
            </button>
          ) : undefined
        }
      />

      {/* Primary Mode Switch: Session | Continuous */}
      <div className="px-4 py-2 bg-white border-b border-gray-100 shrink-0">
        <div className="grid grid-cols-2 p-0.5 bg-gray-100 rounded-lg">
          <button
            type="button"
            onClick={() => setBsViewMode("session")}
            className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              bsViewMode === "session" ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Session
          </button>
          <button
            type="button"
            onClick={() => {
              if (!continuousTopic && bsTopic) setContinuousTopic(bsTopic);
              setBsViewMode("continuous");
            }}
            className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
              bsViewMode === "continuous" ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            <span>Continuous{continuousRunning ? " (Active)" : ""}</span>
          </button>
        </div>
      </div>

      {bsViewMode === "session" ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Clean Composer Header */}
          <div className="px-4 py-3 border-b border-gray-100 space-y-2.5 bg-white shrink-0">
            <AttachedFilePills
              attachedFiles={brainstormAttachedFiles}
              onRemoveFile={(id) => setBrainstormAttachedFiles((f) => f.filter((x) => x.id !== id))}
            />
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  value={bsTopic}
                  onChange={(e) => setBsTopic(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && startBrainstorm()}
                  placeholder="What are we brainstorming?"
                  className="w-full rounded-xl border border-gray-200 pl-3 pr-14 py-2 text-[13px] text-gray-900 outline-none focus:border-slate-900 bg-white transition-colors"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {bsTopic && (
                    <button
                      type="button"
                      onClick={() => setBsTopic("")}
                      className="text-gray-400 hover:text-gray-600 text-[11px] p-1 cursor-pointer"
                      title="Clear"
                    >
                      ✕
                    </button>
                  )}
                  <FilePicker
                    attachedFiles={brainstormAttachedFiles}
                    onAddFiles={(files) => setBrainstormAttachedFiles((f) => [...f, ...files])}
                    onRemoveFile={(id) => setBrainstormAttachedFiles((f) => f.filter((x) => x.id !== id))}
                    onProgress={() => {}}
                    compact={true}
                  />
                </div>
              </div>

              {bsState === "running" ? (
                <button
                  type="button"
                  onClick={stopBrainstorm}
                  className="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-[12px] font-medium text-gray-800 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startBrainstorm()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-[12px] font-medium text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Ideate
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <select
                  value={bsTechnique}
                  onChange={(e) => setBsTechnique(e.target.value as any)}
                  aria-label="Brainstorm technique"
                  className="px-2 py-1 rounded-lg border border-gray-200 bg-gray-50 text-gray-700 font-medium outline-none focus:border-slate-400 cursor-pointer truncate max-w-[130px]"
                >
                  <option value="multi_lens">Multi-Lens</option>
                  <option value="scamper">SCAMPER</option>
                  <option value="six_hats">6 Thinking Hats</option>
                  <option value="first_principles">First Principles</option>
                  <option value="reverse">Reverse Ideation</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowBsModelPicker(true)}
                  className="px-2 py-1 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 font-medium truncate max-w-[125px] cursor-pointer transition-colors"
                  title="Select model"
                >
                  {models.find((m) => m.id === bsModel)?.name || bsModel}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !bsUnchained;
                  setBsUnchained(next);
                  if (next) {
                    setBsModel("venice-uncensored");
                    notify("Unchained mode enabled");
                  } else {
                    setBsModel("gemini-4-hydrogen");
                    notify("Standard mode restored");
                  }
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  bsUnchained
                    ? "bg-amber-50 text-amber-800 border-amber-300"
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                }`}
              >
                {bsUnchained ? "Unchained: On" : "Unchained"}
              </button>
            </div>

            {researchQuery && bsState !== "running" && (
              <button
                type="button"
                onClick={() => startBrainstorm(researchQuery)}
                className="text-[11px] text-blue-600 hover:text-blue-700 font-medium truncate block max-w-full cursor-pointer text-left"
              >
                Use recent research: “{researchQuery.slice(0, 42)}{researchQuery.length > 42 ? "…" : ""}”
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4">
            {bsState === "running" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-[12px] text-gray-600 pb-2 border-b border-gray-100">
                  <div className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-slate-900 animate-spin" />
                    <span>{bsMessages.length > 0 ? "Synthesizing ideas..." : "Analyzing topic & generating ideas..."}</span>
                  </div>
                  {bsScriptRef.current && (
                    <button
                      type="button"
                      onClick={skipBrainstormToResults}
                      className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer whitespace-nowrap"
                    >
                      Skip to results
                    </button>
                  )}
                </div>

                {bsMessages.length > 0 && (
                  <div className="divide-y divide-gray-100">
                    {bsMessages.map((m, i) => {
                      const a = byId(m.a);
                      return (
                        <div key={i} className="py-2.5 space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                            <span className="font-semibold text-gray-800">{a?.name || m.a}</span>
                            <span aria-hidden="true">·</span>
                            <span>{a?.role || m.kind}</span>
                          </div>
                          <div className="text-[12.5px] text-gray-700 leading-relaxed">{m.text}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {bsState === "idle" && !bsResult && (
              <div className="py-16 px-4 text-center space-y-2">
                <div className="text-[14px] font-semibold text-gray-900">Ready to brainstorm</div>
                <p className="text-[12.5px] text-gray-500 max-w-[260px] mx-auto leading-relaxed">
                  Enter a challenge above to generate categorized ideas, an impact matrix, and next steps.
                </p>
              </div>
            )}

            {bsResult && bsState !== "running" && (
              <div className="space-y-4">
                <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-gray-100">
                  {[
                    { id: "ideas", label: `Ideas (${bsResult.phase2_ideaGeneration?.totalIdeas || 0})` },
                    { id: "plan", label: "Plan" },
                    { id: "matrix", label: "Matrix" },
                    { id: "framing", label: "Framing" },
                    { id: "room", label: "Discussion" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBsPhaseTab(tab.id as any)}
                      className={`px-2.5 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        bsPhaseTab === tab.id ? "bg-slate-900 text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {bsPhaseTab === "ideas" && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-1 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setBsActiveBucket("all")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                          bsActiveBucket === "all" ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}
                      >
                        All
                      </button>
                      {bsResult.phase2_ideaGeneration.buckets.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setBsActiveBucket(b.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                            bsActiveBucket === b.id ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                          }`}
                        >
                          {b.label.replace(/^[\p{Emoji}\s]+/u, "")} ({b.ideas.length})
                        </button>
                      ))}
                    </div>

                    <div className="divide-y divide-gray-100">
                      {bsResult.phase2_ideaGeneration.buckets
                        .filter((b) => bsActiveBucket === "all" || bsActiveBucket === b.id)
                        .flatMap((b) => b.ideas.map((idea) => ({ ...idea, bucketLabel: b.label.replace(/^[\p{Emoji}\s]+/u, "") })))
                        .map((idea) => {
                          const isSelected = bsSelectedIdeaId === idea.id;
                          return (
                            <div
                              key={idea.id}
                              onClick={() => setBsSelectedIdeaId(isSelected ? null : idea.id || null)}
                              className="py-3.5 space-y-1.5 cursor-pointer"
                            >
                              <div className="text-[13.5px] font-semibold text-gray-900 leading-snug">
                                {idea.title}
                              </div>
                              <div className="text-[11px] text-gray-500 tabular-nums flex flex-wrap items-center gap-1.5">
                                <span>{idea.bucketLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span>Impact {idea.impactScore}/5</span>
                                <span aria-hidden="true">·</span>
                                <span>Effort {idea.effortScore}/5</span>
                                {idea.costSpeedRating && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{idea.costSpeedRating}</span>
                                  </>
                                )}
                              </div>
                              <p className="text-[12.5px] text-gray-700 leading-relaxed">{idea.mechanism}</p>
                              {idea.advantage && (
                                <p className="text-[12px] text-emerald-800 leading-relaxed">Edge: {idea.advantage}</p>
                              )}
                              {isSelected && (idea.firstStep || (idea.chainedRoadmap && idea.chainedRoadmap.length > 0)) && (
                                <div className="mt-2 pt-2 border-t border-gray-100 space-y-1.5 text-[11.5px] text-gray-600">
                                  {idea.firstStep && (
                                    <div>
                                      <span className="font-medium text-gray-900">First step: </span>
                                      {idea.firstStep}
                                    </div>
                                  )}
                                  {Array.isArray(idea.chainedRoadmap) && idea.chainedRoadmap.length > 0 && (
                                    <div className="space-y-1">
                                      {idea.chainedRoadmap.map((step: any, sIdx: number) => (
                                        <div key={sIdx}>
                                          <span className="font-medium text-gray-800">{step.stepNumber || sIdx + 1}.</span> {step.action}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                              <div className="pt-1 flex items-center gap-3 text-[11.5px] font-medium">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setResearchQuery(`${idea.title}: ${idea.mechanism}`);
                                    openView("research");
                                    notify(`Opened "${idea.title}" in Research`);
                                  }}
                                  className="text-gray-600 hover:text-gray-900 cursor-pointer"
                                >
                                  Research
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const goal = `Execute and validate: ${idea.title} — ${idea.mechanism}`;
                                    setCrewGoal(goal);
                                    openView("crew");
                                    kickoffCrew(goal);
                                    notify(`Crew mission launched for "${idea.title}"`);
                                  }}
                                  className="text-blue-600 hover:text-blue-700 cursor-pointer"
                                >
                                  Send to Crew
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {bsPhaseTab === "plan" && (
                  <div className="space-y-5">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2">
                      <div className="text-[11px] font-medium text-emerald-800">Recommended Starting Point</div>
                      <div className="text-[14px] font-semibold text-gray-900">
                        {bsResult.phase4_convergence.recommendedStartingPoint.title}
                      </div>
                      <p className="text-[12.5px] text-gray-700 leading-relaxed">
                        {bsResult.phase4_convergence.recommendedStartingPoint.reason}
                      </p>
                      <div className="pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const goal = `Execute Quick Win: ${bsResult.phase4_convergence.recommendedStartingPoint.title}`;
                            setCrewGoal(goal);
                            openView("crew");
                            kickoffCrew(goal);
                            notify("Launched Crew mission");
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-medium transition-colors cursor-pointer"
                        >
                          Launch Crew
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResearchQuery(bsResult.phase4_convergence.recommendedStartingPoint.title);
                            openView("research");
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 text-[11.5px] font-medium transition-colors cursor-pointer"
                        >
                          Deep Research
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-[12.5px] font-semibold text-gray-900">Next Steps</h3>
                      <div className="divide-y divide-gray-100 border-t border-b border-gray-100">
                        {bsResult.phase4_convergence.actionableNextSteps.map((step, idx) => {
                          const isDone = Boolean(bsCompletedTasks[`task_${idx}`]);
                          return (
                            <label key={idx} className="py-2.5 flex items-start gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isDone}
                                onChange={() =>
                                  setBsCompletedTasks((prev) => ({ ...prev, [`task_${idx}`]: !prev[`task_${idx}`] }))
                                }
                                className="mt-1 rounded text-slate-900 focus:ring-0 cursor-pointer"
                              />
                              <div className={`flex-1 min-w-0 ${isDone ? "opacity-50" : ""}`}>
                                <div className={`text-[12.5px] font-medium ${isDone ? "line-through text-gray-500" : "text-gray-900"}`}>
                                  {step.task}
                                </div>
                                <div className="text-[11px] text-gray-500 mt-0.5">
                                  {step.timeframe} · {step.method}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {bsResult.phase4_convergence.probingQuestions?.length > 0 && (
                      <div className="space-y-1.5">
                        <h3 className="text-[12.5px] font-semibold text-gray-900">Open Questions</h3>
                        <ul className="space-y-1.5 text-[12px] text-gray-600 leading-relaxed">
                          {bsResult.phase4_convergence.probingQuestions.map((q, idx) => (
                            <li key={idx}>· {q}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="pt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          sendChatMessage(
                            `Brainstorm Summary for "${bsResult.topic}":\n\n` +
                              `Starting Point: ${bsResult.phase4_convergence.recommendedStartingPoint.title}\n` +
                              `${bsResult.phase4_convergence.recommendedStartingPoint.reason}\n\n` +
                              `Next Steps:\n` +
                              bsResult.phase4_convergence.actionableNextSteps.map((s, i) => `${i + 1}. ${s.task} (${s.timeframe})`).join("\n")
                          );
                          notify("Sent summary to Chat");
                        }}
                        className="flex-1 py-2 rounded-xl bg-slate-900 text-white text-[12px] font-medium hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        Send to Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => exportBrainstormBlueprint(bsResult)}
                        className="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-[12px] font-medium transition-colors cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                )}

                {bsPhaseTab === "matrix" && (
                  <div className="space-y-3">
                    <p className="text-[12px] text-gray-600 leading-relaxed">{bsResult.phase3_matrix.summary}</p>
                    <div className="flex items-center gap-1 overflow-x-auto pb-1">
                      {[
                        { id: "all", label: "All" },
                        { id: "quick_wins", label: `Quick Wins (${bsResult.phase3_matrix.quadrants.quickWinsCount})` },
                        { id: "strategic_bets", label: `Strategic Bets (${bsResult.phase3_matrix.quadrants.strategicBetsCount})` },
                        { id: "fill_ins", label: `Fill-Ins (${bsResult.phase3_matrix.quadrants.fillInsCount})` },
                        { id: "reconsider", label: `Reconsider (${bsResult.phase3_matrix.quadrants.reconsiderCount})` },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setBsMatrixFilter(f.id as any)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                            bsMatrixFilter === f.id ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="divide-y divide-gray-100 border-t border-gray-100">
                      {bsResult.phase2_ideaGeneration.buckets
                        .flatMap((b) => b.ideas)
                        .filter((i) => {
                          const imp = i.impactScore ?? 3;
                          const eff = i.effortScore ?? 3;
                          if (bsMatrixFilter === "quick_wins") return imp >= 4 && eff <= 2;
                          if (bsMatrixFilter === "strategic_bets") return imp >= 4 && eff >= 3;
                          if (bsMatrixFilter === "fill_ins") return imp <= 3 && eff <= 2;
                          if (bsMatrixFilter === "reconsider") return imp <= 3 && eff >= 3;
                          return true;
                        })
                        .sort((a, b) => {
                          const roiB = (b.impactScore ?? 3) / Math.max(1, b.effortScore ?? 3);
                          const roiA = (a.impactScore ?? 3) / Math.max(1, a.effortScore ?? 3);
                          return roiB - roiA;
                        })
                        .map((idea, idx) => (
                          <div key={idea.id || idx} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="text-[12.5px] font-medium text-gray-900 truncate">
                                <span className="text-gray-400 font-mono text-[11px] mr-1.5 tabular-nums">{idx + 1}.</span>
                                {idea.title}
                              </div>
                              <div className="text-[11px] text-gray-500 font-mono tabular-nums mt-0.5">
                                Impact {idea.impactScore}/5 · Effort {idea.effortScore}/5
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const goal = `Execute: ${idea.title} — ${idea.mechanism}`;
                                setCrewGoal(goal);
                                openView("crew");
                                kickoffCrew(goal);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-medium cursor-pointer shrink-0"
                            >
                              Kickoff
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {bsPhaseTab === "framing" && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-gray-500">Core Challenge</div>
                      <p className="text-[13.5px] font-semibold text-gray-900 leading-snug">
                        {bsResult.phase1_problemDeconstruction.coreChallenge}
                      </p>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-gray-100">
                      <div className="text-[11px] font-medium text-gray-500">Perspectives</div>
                      <div className="divide-y divide-gray-100">
                        {bsResult.phase1_problemDeconstruction.perspectives.map((p, idx) => (
                          <div key={idx} className="py-2 space-y-0.5">
                            <div className="text-[12.5px] font-semibold text-gray-900">{p.label}</div>
                            <p className="text-[12px] text-gray-600 leading-relaxed">{p.reframing}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-gray-100">
                      <div className="text-[11px] font-medium text-gray-500">Constraints</div>
                      <ul className="space-y-1 text-[12px] text-gray-700 leading-relaxed">
                        {bsResult.phase1_problemDeconstruction.underlyingConstraints.map((c, i) => (
                          <li key={i}>· {c}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-gray-100">
                      <div className="text-[11px] font-medium text-gray-500">Missing Variables</div>
                      <ul className="space-y-1 text-[12px] text-gray-700 leading-relaxed">
                        {bsResult.phase1_problemDeconstruction.missingVariables.map((v, i) => (
                          <li key={i}>· {v}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {bsPhaseTab === "room" && (
                  <div className="divide-y divide-gray-100">
                    {bsMessages.length > 0 ? (
                      bsMessages.map((m, i) => {
                        const a = byId(m.a);
                        return (
                          <div key={i} className="py-2.5 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                              <span className="font-semibold text-gray-900">{a?.name || m.a}</span>
                              <span aria-hidden="true">·</span>
                              <span>{a?.role || m.kind}</span>
                            </div>
                            <p className="text-[12.5px] text-gray-700 leading-relaxed">{m.text}</p>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-8 text-center text-[12px] text-gray-500">
                        No agent discussion recorded for this session.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-3 bg-white border-b border-gray-100 space-y-2.5 shrink-0">
            <input
              type="text"
              value={continuousTopic}
              onChange={(e) => setContinuousTopic(e.target.value)}
              disabled={continuousRunning}
              placeholder="Topic for continuous ideation..."
              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-[13px] text-gray-900 focus:outline-none focus:border-slate-900 disabled:bg-gray-50 disabled:text-gray-500"
            />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center p-0.5 bg-gray-100 rounded-lg">
                <button
                  type="button"
                  disabled={continuousRunning}
                  onClick={() => setContinuousMode("Standard")}
                  className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                    continuousMode === "Standard" ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  disabled={continuousRunning}
                  onClick={() => setContinuousMode("Unchained")}
                  className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                    continuousMode === "Unchained" ? "bg-white text-amber-800 shadow-xs" : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Unchained
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {!continuousRunning ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const topicToUse = (continuousTopic || "Autonomous Innovation").trim();
                        const res = await api.startContinuousBrainstorm(topicToUse, continuousMode);
                        if (res.success && res.session) {
                          setContinuousSession(res.session);
                          setContinuousRunning(true);
                          notify("Continuous loop started");
                        } else {
                          throw new Error(res?.message || "Failed to start continuous brainstorm");
                        }
                      } catch (err: any) {
                        notify(err?.message || "Failed to start continuous brainstorm");
                      }
                    }}
                    className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Start Loop
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={continuousTicking}
                      onClick={async () => {
                        if (!continuousSession?.sessionId || continuousTicking) return;
                        setContinuousTicking(true);
                        try {
                          const res = await api.tickContinuousBrainstorm(continuousSession.sessionId);
                          if (res.success && res.session) {
                            setContinuousSession(res.session);
                          }
                        } catch (err: any) {
                          notify(err?.message || "Iteration failed");
                        } finally {
                          setContinuousTicking(false);
                        }
                      }}
                      className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 disabled:opacity-50 rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {continuousTicking ? "Generating..." : "Next"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setContinuousRunning(false);
                        try {
                          if (continuousSession?.sessionId) {
                            await api.stopContinuousBrainstorm(continuousSession.sessionId);
                          }
                          notify("Loop stopped");
                        } catch (err: any) {
                          notify(err?.message || "Failed to stop session");
                        }
                      }}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Stop
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="px-4 py-1.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-[11px] text-gray-500 tabular-nums shrink-0">
            <div className="flex items-center gap-1.5">
              <span>{continuousRunning ? "Streaming" : "Idle"}</span>
              <span aria-hidden="true">·</span>
              <span>{continuousSession?.rows?.length || 0} ideas</span>
            </div>
            {continuousSession?.topic && (
              <span className="truncate max-w-[180px] text-gray-400">{continuousSession.topic}</span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 bg-slate-50/60">
            {continuousSession?.rows && continuousSession.rows.length > 0 ? (
              continuousSession.rows.map((r: any, idx: number) => (
                <div
                  key={r.id || idx}
                  className="bg-white rounded-xl border border-gray-200/80 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-gray-500 tabular-nums">
                    <span>
                      {r.category} · {r.score}/10
                    </span>
                    <span className="font-mono text-[10px] text-gray-400">{r.timestamp}</span>
                  </div>
                  <div className="text-[13.5px] font-semibold text-gray-900 leading-snug">{r.ideaName}</div>
                  <p className="text-[12.5px] text-gray-700 leading-relaxed">{r.mechanism}</p>
                  {r.actionableStep && (
                    <div className="pt-1.5 border-t border-gray-100 text-[11.5px] text-gray-600">
                      <span className="font-medium text-gray-900">Next: </span>
                      {r.actionableStep}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="py-16 px-4 text-center space-y-1.5">
                <div className="text-[13.5px] font-medium text-gray-900">
                  {continuousRunning ? "Generating initial ideas..." : "No active stream"}
                </div>
                <p className="text-[12px] text-gray-500 max-w-[250px] mx-auto leading-relaxed">
                  {continuousRunning
                    ? "New ideas appear automatically as they are generated."
                    : "Enter a topic and press Start Loop to stream ideas continuously."}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {showBsModelPicker && (
        <div
          className="absolute inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowBsModelPicker(false)}
        >
          <div
            className="w-full max-w-[340px] bg-white rounded-2xl shadow-2xl overflow-hidden relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold truncate">Select Model</div>
                <div className="text-[11px] text-slate-400 truncate">Brainstorm reasoning engine</div>
              </div>
              <button
                type="button"
                onClick={() => setShowBsModelPicker(false)}
                className="text-slate-400 hover:text-white p-1 rounded-md text-[13px] cursor-pointer"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="p-2">
              <ModelSelectorMenu
                models={models}
                selectedModel={bsModel}
                isInline={true}
                onSelect={(mId) => {
                  setBsModel(mId);
                  setShowBsModelPicker(false);
                  const mObj = models.find((m) => m.id === mId);
                  notify(`Model set to ${mObj?.name || mId}`);
                }}
                onClose={() => setShowBsModelPicker(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
