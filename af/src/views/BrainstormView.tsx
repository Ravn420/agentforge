import React, { useEffect, useMemo, useState } from "react";
import api, { type BrainstormMessage, type BrainstormEngineResult } from "../api";
import { byId, type ModelCatalogItem } from "../data/catalog";
import { FilePicker, AttachedFilePills, type AttachedFile } from "../FilePicker";
import { ICONS } from "../components/Icons";
import { ModelSelectorMenu } from "../components/ModelSelectorMenu";
import {
  BrainstormTechniqueId,
  IdeaConstellationStage,
  TECHNIQUE_LENSES,
} from "../components/brainstorm/IdeaConstellationStage";
import { ImpactEffortMatrix } from "../components/brainstorm/ImpactEffortMatrix";
import type { ModelSystemPromptMap } from "../shared/modelPromptTypes";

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
  bsTechnique: BrainstormTechniqueId;
  setBsTechnique: (t: BrainstormTechniqueId) => void;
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
  modelSystemPrompts?: ModelSystemPromptMap;
  onEditSystemPrompt?: (modelId: string, label?: string) => void;
}

const STARTER_PROMPTS = [
  "Design a calm personal finance app that predicts cash crunch 30 days early",
  "Turn developer documentation into an interactive onboarding sandbox",
  "Rethink local neighborhood tool sharing so trust happens effortlessly",
];

const SESSION_STAGES = [
  { id: "frame", label: "Frame" },
  { id: "diverge", label: "Diverge" },
  { id: "score", label: "Score" },
  { id: "converge", label: "Converge" },
];

const TECHNIQUE_ORDER: BrainstormTechniqueId[] = [
  "multi_lens",
  "scamper",
  "six_hats",
  "first_principles",
  "reverse",
];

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
  modelSystemPrompts,
  onEditSystemPrompt,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showComposerOnDone, setShowComposerOnDone] = useState(false);

  useEffect(() => {
    if (bsState !== "running") {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [bsState]);

  useEffect(() => {
    if (bsState === "running") {
      setShowComposerOnDone(false);
    }
  }, [bsState]);

  const activeModelName =
    models.find((m) => m.id === bsModel)?.name || bsModel;

  // Map real message count to active stage index while session is running
  const activeStageIndex = useMemo(() => {
    if (bsState === "done") return 3;
    if (bsMessages.length === 0) return 0;
    if (bsMessages.length < 3) return 1;
    if (bsMessages.length < 6) return 2;
    return 3;
  }, [bsState, bsMessages.length]);

  const lastMessage = bsMessages.length > 0 ? bsMessages[bsMessages.length - 1] : null;
  const lastSpeaker = lastMessage ? byId(lastMessage.a)?.name || lastMessage.a : undefined;
  const lastSnippet = lastMessage ? lastMessage.text.slice(0, 96) : undefined;

  const continuousRows = Array.isArray(continuousSession?.rows) ? continuousSession.rows : [];
  const lastContinuousRow =
    continuousRows.length > 0 ? continuousRows[continuousRows.length - 1] : null;

  const allIdeas = useMemo(() => {
    if (!bsResult?.phase2_ideaGeneration?.buckets) return [];
    return bsResult.phase2_ideaGeneration.buckets.flatMap((b) =>
      b.ideas.map((idea) => ({
        ...idea,
        bucketId: b.id,
        bucketLabel: b.label.replace(/^[\p{Emoji}\s]+/u, ""),
      }))
    );
  }, [bsResult]);

  const accentBtnClass = bsUnchained
    ? "bg-amber-700 hover:bg-amber-800 text-white"
    : "bg-slate-900 hover:bg-slate-800 text-white";

  const exportContinuousCsv = () => {
    if (!continuousRows.length) return;
    const csv = [
      "Timestamp,Mode,Category,Idea Name,Mechanism,Risk,Actionable Step",
      ...continuousRows.map((r: any) =>
        [
          r.timestamp,
          r.mode,
          r.category,
          r.ideaName,
          r.mechanism,
          r.riskFeasibility,
          r.actionableStep,
        ]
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
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#f7f7f5] text-slate-900 overflow-hidden">
      {/* Clean Three-Zone Studio Top Bar */}
      <header className="px-4 sm:px-6 py-3 bg-white border-b border-[#e3e3de] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
            aria-label="Open menu"
          >
            {ICONS.menu}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
            aria-label="Back to home"
          >
            {ICONS.back}
          </button>
          <h1 className="text-[16px] font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Brainstorm
          </h1>
        </div>

        {/* Mode Switch */}
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setBsViewMode("session")}
            className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              bsViewMode === "session"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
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
            className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              bsViewMode === "continuous"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Continuous{continuousRunning ? " · On" : ""}
          </button>
        </div>

        {/* Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          {bsViewMode === "session" && bsResult && bsState !== "running" ? (
            <button
              type="button"
              onClick={() => exportBrainstormBlueprint(bsResult)}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Export
            </button>
          ) : bsViewMode === "continuous" && continuousRows.length > 0 ? (
            <button
              type="button"
              onClick={exportContinuousCsv}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Export CSV
            </button>
          ) : (
            <div className="w-[62px] hidden sm:block" aria-hidden="true" />
          )}
        </div>
      </header>

      {/* Main Content Viewport */}
      {bsViewMode === "session" ? (
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-[1220px] mx-auto px-4 py-6 sm:px-8 sm:py-8">
            {/* IDLE / COMPOSER STUDIO */}
            {bsState === "idle" && !bsResult && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                {/* Left Column: Composer & Lens Selector */}
                <div className="lg:col-span-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h2 className="text-[28px] sm:text-[34px] font-semibold tracking-tight leading-[1.15] text-slate-900">
                      Shape raw sparks into concrete direction.
                    </h2>
                    <p className="text-[14.5px] text-slate-600 leading-relaxed max-w-[54ch]">
                      Frame a challenge, pick a thinking lens, and watch structured perspectives
                      converge into prioritized ideas and an executable plan.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#e3e3de] bg-white p-5 space-y-4">
                    <AttachedFilePills
                      attachedFiles={brainstormAttachedFiles}
                      onRemoveFile={(id) =>
                        setBrainstormAttachedFiles((f) => f.filter((x) => x.id !== id))
                      }
                    />

                    <div className="space-y-2">
                      <label
                        htmlFor="brainstorm-topic-input"
                        className="block text-[12px] font-medium text-slate-600"
                      >
                        Challenge or idea prompt
                      </label>
                      <textarea
                        id="brainstorm-topic-input"
                        rows={3}
                        value={bsTopic}
                        onChange={(e) => setBsTopic(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
                            e.preventDefault();
                            startBrainstorm();
                          }
                        }}
                        placeholder="What problem, product concept, or strategy should we break open?"
                        className="w-full resize-none rounded-xl border border-[#deded8] bg-[#fcfcfa] px-4 py-3 text-[14px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-900 focus:bg-white transition-colors"
                      />
                    </div>

                    {/* Technique Selector Grid */}
                    <div className="space-y-2">
                      <div className="text-[12px] font-medium text-slate-600">
                        Thinking lens
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {TECHNIQUE_ORDER.map((id) => {
                          const info = TECHNIQUE_LENSES[id];
                          const active = bsTechnique === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setBsTechnique(id)}
                              className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                                active
                                  ? bsUnchained
                                    ? "bg-amber-50 border-amber-600 text-amber-950"
                                    : "bg-teal-50/70 border-teal-700 text-slate-900"
                                  : "bg-white border-[#e4e4de] text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <div className="text-[12.5px] font-semibold truncate">
                                {info.name}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {info.nodes.length} angles
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Controls Bar */}
                    <div className="pt-2 border-t border-[#ecece7] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <FilePicker
                          attachedFiles={brainstormAttachedFiles}
                          onAddFiles={(files) =>
                            setBrainstormAttachedFiles((f) => [...f, ...files])
                          }
                          onRemoveFile={(id) =>
                            setBrainstormAttachedFiles((f) => f.filter((x) => x.id !== id))
                          }
                          onProgress={() => {}}
                          compact={true}
                        />
                        <button
                          type="button"
                          onClick={() => setShowBsModelPicker(true)}
                          className="px-3 py-1.5 rounded-lg border border-[#e3e3de] bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 truncate max-w-[170px] cursor-pointer transition-colors whitespace-nowrap"
                          title="Select model"
                        >
                          {activeModelName}
                        </button>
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
                          className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                            bsUnchained
                              ? "bg-amber-50 text-amber-900 border-amber-400"
                              : "bg-white text-slate-600 border-[#e3e3de] hover:bg-slate-50"
                          }`}
                        >
                          {bsUnchained ? "Unchained: On" : "Unchained"}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => startBrainstorm()}
                        className={`px-5 py-2 rounded-xl text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${accentBtnClass}`}
                      >
                        Start Session
                      </button>
                    </div>
                  </div>

                  {/* Starter Seeds */}
                  <div className="space-y-2">
                    <div className="text-[11.5px] font-medium text-slate-500">
                      {researchQuery ? "Quick launch" : "Try a starting prompt"}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {researchQuery && (
                        <button
                          type="button"
                          onClick={() => startBrainstorm(researchQuery)}
                          className="text-left px-3 py-2 rounded-lg border border-teal-200 bg-teal-50/60 hover:bg-teal-50 text-[12px] font-medium text-teal-900 transition-colors cursor-pointer max-w-full truncate"
                        >
                          From research: {researchQuery.slice(0, 56)}
                          {researchQuery.length > 56 ? "…" : ""}
                        </button>
                      )}
                      {STARTER_PROMPTS.map((seed) => (
                        <button
                          key={seed}
                          type="button"
                          onClick={() => setBsTopic(seed)}
                          className="text-left px-3 py-2 rounded-lg border border-[#e3e3de] bg-white hover:bg-slate-50 text-[12px] text-slate-700 transition-colors cursor-pointer"
                        >
                          {seed}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Column: Interactive Orbital Lens Preview */}
                <div className="lg:col-span-5 flex flex-col justify-center">
                  <IdeaConstellationStage
                    topic={bsTopic}
                    technique={bsTechnique}
                    active={false}
                    unchained={bsUnchained}
                    signalCount={0}
                  />
                </div>
              </div>
            )}

            {/* RUNNING STATE: Signature Constellation Reactor + Live Stream */}
            {bsState === "running" && (
              <div className="space-y-6">
                {/* Active Stage Header & Track */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[12px] text-slate-500 font-mono tabular-nums">
                      {TECHNIQUE_LENSES[bsTechnique].name} · {elapsedSec}s elapsed ·{" "}
                      {bsMessages.length} thoughts
                    </div>
                    <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-slate-900 truncate">
                      {bsTopic.trim() || "Active brainstorm session"}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {bsScriptRef.current && (
                      <button
                        type="button"
                        onClick={skipBrainstormToResults}
                        className="px-3.5 py-2 rounded-lg border border-[#e3e3de] bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Skip to results
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={stopBrainstorm}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Stop
                    </button>
                  </div>
                </div>

                {/* 4-Stage Linear Track */}
                <div className="grid grid-cols-4 gap-2">
                  {SESSION_STAGES.map((st, idx) => {
                    const reached = idx <= activeStageIndex;
                    const current = idx === activeStageIndex;
                    return (
                      <div key={st.id} className="space-y-1.5">
                        <div className="h-1 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              reached
                                ? bsUnchained
                                  ? "bg-amber-600"
                                  : "bg-teal-700"
                                : "bg-transparent"
                            }`}
                            style={{ width: reached ? "100%" : "0%" }}
                          />
                        </div>
                        <div
                          className={`text-[11.5px] font-medium ${
                            current
                              ? "text-slate-900"
                              : reached
                              ? "text-slate-600"
                              : "text-slate-400"
                          }`}
                        >
                          {idx + 1}. {st.label}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Split: Constellation Canvas + Real-Time Thought Feed */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7">
                    <IdeaConstellationStage
                      topic={bsTopic}
                      technique={bsTechnique}
                      active={true}
                      unchained={bsUnchained}
                      signalCount={bsMessages.length}
                      latestSpeaker={lastSpeaker}
                      latestSnippet={lastSnippet}
                    />
                  </div>

                  <div className="lg:col-span-5 rounded-2xl border border-[#e3e3de] bg-white overflow-hidden flex flex-col max-h-[410px]">
                    <div className="px-4 py-3 border-b border-[#ecece7] flex items-center justify-between text-[12px]">
                      <span className="font-semibold text-slate-900">Live discussion</span>
                      <span className="text-slate-500 font-mono tabular-nums">
                        {bsMessages.length}
                      </span>
                    </div>
                    <div className="flex-1 overflow-y-auto px-4 divide-y divide-slate-100">
                      {bsMessages.length === 0 ? (
                        <div className="py-12 text-center space-y-1">
                          <div className="text-[13px] font-medium text-slate-800">
                            Mapping perspectives…
                          </div>
                          <p className="text-[12px] text-slate-500">
                            Ideas appear here as each lens finishes analyzing your topic.
                          </p>
                        </div>
                      ) : (
                        bsMessages.map((m, i) => {
                          const a = byId(m.a);
                          return (
                            <div key={i} className="py-3 space-y-1">
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="font-semibold text-slate-900">
                                  {a?.name || m.a}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{a?.role || m.kind}</span>
                              </div>
                              <p className="text-[12.5px] text-slate-700 leading-relaxed">
                                {m.text}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* RESULTS WORKSPACE */}
            {bsResult && bsState !== "running" && (
              <div className="space-y-6">
                {/* Summary Header */}
                <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#e3e3de]">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="text-[12px] text-slate-500 tabular-nums">
                      {TECHNIQUE_LENSES[bsTechnique].name} ·{" "}
                      {bsResult.phase2_ideaGeneration?.totalIdeas || allIdeas.length} ideas ·{" "}
                      {bsResult.phase3_matrix?.quadrants?.quickWinsCount || 0} quick wins
                    </div>
                    <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-slate-900 leading-snug">
                      {bsResult.topic}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowComposerOnDone((v) => !v)}
                      className="px-3.5 py-2 rounded-lg border border-[#e3e3de] bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      {showComposerOnDone ? "Hide prompt" : "New prompt"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sendChatMessage(
                          `Brainstorm Summary for "${bsResult.topic}":\n\n` +
                            `Starting Point: ${bsResult.phase4_convergence.recommendedStartingPoint.title}\n` +
                            `${bsResult.phase4_convergence.recommendedStartingPoint.reason}\n\n` +
                            `Next Steps:\n` +
                            bsResult.phase4_convergence.actionableNextSteps
                              .map((s, i) => `${i + 1}. ${s.task} (${s.timeframe})`)
                              .join("\n")
                        );
                        notify("Sent summary to Chat");
                      }}
                      className={`px-3.5 py-2 rounded-lg text-[12px] font-medium cursor-pointer whitespace-nowrap ${accentBtnClass}`}
                    >
                      Send to Chat
                    </button>
                  </div>
                </div>

                {/* Expandable New Prompt Bar */}
                {showComposerOnDone && (
                  <div className="rounded-2xl border border-[#e3e3de] bg-white p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <input
                      value={bsTopic}
                      onChange={(e) => setBsTopic(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && startBrainstorm()}
                      placeholder="Enter a follow-up or new brainstorm topic…"
                      className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-[#deded8] bg-[#fcfcfa] text-[13px] text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                    />
                    <select
                      value={bsTechnique}
                      onChange={(e) => setBsTechnique(e.target.value as BrainstormTechniqueId)}
                      aria-label="Brainstorm technique"
                      className="px-3 py-2 rounded-xl border border-[#e3e3de] bg-white text-[12px] font-medium text-slate-700 cursor-pointer"
                    >
                      {TECHNIQUE_ORDER.map((id) => (
                        <option key={id} value={id}>
                          {TECHNIQUE_LENSES[id].name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => startBrainstorm()}
                      className={`px-4 py-2 rounded-xl text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${accentBtnClass}`}
                    >
                      Run again
                    </button>
                  </div>
                )}

                {/* Phase Tabs */}
                <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-xl w-fit max-w-full overflow-x-auto">
                  {[
                    { id: "ideas", label: `Ideas (${allIdeas.length})` },
                    { id: "matrix", label: "Matrix" },
                    { id: "plan", label: "Plan" },
                    { id: "framing", label: "Framing" },
                    { id: "room", label: `Discussion (${bsMessages.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBsPhaseTab(tab.id as any)}
                      className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        bsPhaseTab === tab.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* IDEAS TAB */}
                {bsPhaseTab === "ideas" && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setBsActiveBucket("all")}
                        className={`px-3 py-1 rounded-lg text-[12px] font-medium whitespace-nowrap cursor-pointer border ${
                          bsActiveBucket === "all"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-600 border-[#e3e3de] hover:bg-slate-50"
                        }`}
                      >
                        All ({allIdeas.length})
                      </button>
                      {bsResult.phase2_ideaGeneration.buckets.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setBsActiveBucket(b.id)}
                          className={`px-3 py-1 rounded-lg text-[12px] font-medium whitespace-nowrap cursor-pointer border ${
                            bsActiveBucket === b.id
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-600 border-[#e3e3de] hover:bg-slate-50"
                          }`}
                        >
                          {b.label.replace(/^[\p{Emoji}\s]+/u, "")} ({b.ideas.length})
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {allIdeas
                        .filter((idea) => bsActiveBucket === "all" || bsActiveBucket === idea.bucketId)
                        .map((idea) => {
                          const isSelected = bsSelectedIdeaId === idea.id;
                          return (
                            <div
                              key={idea.id}
                              onClick={() =>
                                setBsSelectedIdeaId(isSelected ? null : idea.id || null)
                              }
                              className={`rounded-2xl border bg-white p-5 space-y-2.5 cursor-pointer transition-colors ${
                                isSelected
                                  ? "border-teal-700"
                                  : "border-[#e3e3de] hover:border-slate-300"
                              }`}
                            >
                              <div className="text-[15px] font-semibold text-slate-900 leading-snug">
                                {idea.title}
                              </div>
                              <div className="text-[11.5px] text-slate-500 tabular-nums flex flex-wrap items-center gap-1.5">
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
                              <p className="text-[13px] text-slate-700 leading-relaxed">
                                {idea.mechanism}
                              </p>
                              {idea.advantage && (
                                <p className="text-[12.5px] text-teal-800 leading-relaxed">
                                  Edge: {idea.advantage}
                                </p>
                              )}

                              {isSelected &&
                                (idea.firstStep ||
                                  (idea.chainedRoadmap && idea.chainedRoadmap.length > 0)) && (
                                  <div className="pt-3 border-t border-slate-100 space-y-2 text-[12px] text-slate-600">
                                    {idea.firstStep && (
                                      <div>
                                        <span className="font-semibold text-slate-900">
                                          First step:{" "}
                                        </span>
                                        {idea.firstStep}
                                      </div>
                                    )}
                                    {Array.isArray(idea.chainedRoadmap) &&
                                      idea.chainedRoadmap.length > 0 && (
                                        <div className="space-y-1">
                                          {idea.chainedRoadmap.map((step: any, sIdx: number) => (
                                            <div key={sIdx}>
                                              <span className="font-mono font-medium text-slate-800 tabular-nums">
                                                {step.stepNumber || sIdx + 1}.
                                              </span>{" "}
                                              {step.action}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                  </div>
                                )}

                              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[12px] font-medium">
                                <span className="text-[11px] text-slate-400">
                                  {isSelected ? "Collapse roadmap" : "Click for roadmap"}
                                </span>
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setResearchQuery(`${idea.title}: ${idea.mechanism}`);
                                      openView("research");
                                      notify(`Opened "${idea.title}" in Research`);
                                    }}
                                    className="text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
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
                                    className="text-teal-700 hover:text-teal-800 cursor-pointer whitespace-nowrap"
                                  >
                                    Send to Crew
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* MATRIX TAB */}
                {bsPhaseTab === "matrix" && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-6">
                      <ImpactEffortMatrix
                        ideas={allIdeas}
                        onLaunchIdea={(idea) => {
                          const goal = idea.mechanism
                            ? `Execute: ${idea.title} — ${idea.mechanism}`
                            : `Execute: ${idea.title}`;
                          setCrewGoal(goal);
                          openView("crew");
                          kickoffCrew(goal);
                        }}
                      />
                    </div>
                    <div className="lg:col-span-6 space-y-3">
                      <p className="text-[13px] text-slate-600 leading-relaxed">
                        {bsResult.phase3_matrix.summary}
                      </p>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {[
                          { id: "all", label: "All" },
                          {
                            id: "quick_wins",
                            label: `Quick Wins (${bsResult.phase3_matrix.quadrants.quickWinsCount})`,
                          },
                          {
                            id: "strategic_bets",
                            label: `Strategic Bets (${bsResult.phase3_matrix.quadrants.strategicBetsCount})`,
                          },
                          {
                            id: "fill_ins",
                            label: `Fill-Ins (${bsResult.phase3_matrix.quadrants.fillInsCount})`,
                          },
                          {
                            id: "reconsider",
                            label: `Reconsider (${bsResult.phase3_matrix.quadrants.reconsiderCount})`,
                          },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setBsMatrixFilter(f.id as any)}
                            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap cursor-pointer border ${
                              bsMatrixFilter === f.id
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-600 border-[#e3e3de] hover:bg-slate-50"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      <div className="rounded-2xl border border-[#e3e3de] bg-white divide-y divide-slate-100">
                        {allIdeas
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
                            <div
                              key={idea.id || idx}
                              className="px-4 py-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-[13px] font-medium text-slate-900 truncate">
                                  <span className="text-slate-400 font-mono text-[11.5px] mr-1.5 tabular-nums">
                                    {idx + 1}.
                                  </span>
                                  {idea.title}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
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
                                className="px-3 py-1.5 rounded-lg border border-[#e3e3de] bg-white hover:bg-slate-50 text-slate-800 text-[11.5px] font-medium cursor-pointer shrink-0 whitespace-nowrap"
                              >
                                Kickoff
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* PLAN TAB */}
                {bsPhaseTab === "plan" && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-5 space-y-4">
                      <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5 space-y-3">
                        <div className="text-[11.5px] font-semibold text-teal-800">
                          Recommended starting point
                        </div>
                        <div className="text-[17px] font-semibold text-slate-900 leading-snug">
                          {bsResult.phase4_convergence.recommendedStartingPoint.title}
                        </div>
                        <p className="text-[13px] text-slate-700 leading-relaxed">
                          {bsResult.phase4_convergence.recommendedStartingPoint.reason}
                        </p>
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const goal = `Execute Quick Win: ${bsResult.phase4_convergence.recommendedStartingPoint.title}`;
                              setCrewGoal(goal);
                              openView("crew");
                              kickoffCrew(goal);
                              notify("Launched Crew mission");
                            }}
                            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            Launch Crew
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResearchQuery(
                                bsResult.phase4_convergence.recommendedStartingPoint.title
                              );
                              openView("research");
                            }}
                            className="px-3.5 py-2 rounded-lg bg-white border border-[#d6e4e2] text-slate-800 hover:bg-slate-50 text-[12px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            Deep Research
                          </button>
                          <button
                            type="button"
                            onClick={() => exportBrainstormBlueprint(bsResult)}
                            className="px-3.5 py-2 rounded-lg bg-white border border-[#d6e4e2] text-slate-700 hover:bg-slate-50 text-[12px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            Copy Blueprint
                          </button>
                        </div>
                      </div>

                      {bsResult.phase4_convergence.probingQuestions?.length > 0 && (
                        <div className="rounded-2xl border border-[#e3e3de] bg-white p-5 space-y-2.5">
                          <h3 className="text-[13px] font-semibold text-slate-900">
                            Open questions
                          </h3>
                          <ul className="space-y-2 text-[12.5px] text-slate-600 leading-relaxed">
                            {bsResult.phase4_convergence.probingQuestions.map((q, idx) => (
                              <li key={idx}>· {q}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-7 rounded-2xl border border-[#e3e3de] bg-white overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-[#ecece7] flex items-center justify-between">
                        <h3 className="text-[13.5px] font-semibold text-slate-900">
                          Actionable next steps
                        </h3>
                        <span className="text-[11.5px] font-mono tabular-nums text-slate-500">
                          {
                            bsResult.phase4_convergence.actionableNextSteps.filter(
                              (_, i) => bsCompletedTasks[`task_${i}`]
                            ).length
                          }
                          /{bsResult.phase4_convergence.actionableNextSteps.length} done
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {bsResult.phase4_convergence.actionableNextSteps.map((step, idx) => {
                          const isDone = Boolean(bsCompletedTasks[`task_${idx}`]);
                          return (
                            <label
                              key={idx}
                              className="px-5 py-3.5 flex items-start gap-3 cursor-pointer hover:bg-slate-50/60 transition-colors"
                            >
                              <input
                                type="checkbox"
                                checked={isDone}
                                onChange={() =>
                                  setBsCompletedTasks((prev) => ({
                                    ...prev,
                                    [`task_${idx}`]: !prev[`task_${idx}`],
                                  }))
                                }
                                className="mt-1 rounded text-slate-900 focus:ring-0 cursor-pointer"
                              />
                              <div className={`flex-1 min-w-0 ${isDone ? "opacity-55" : ""}`}>
                                <div
                                  className={`text-[13.5px] font-medium ${
                                    isDone ? "line-through text-slate-500" : "text-slate-900"
                                  }`}
                                >
                                  {step.task}
                                </div>
                                <div className="text-[11.5px] text-slate-500 mt-0.5">
                                  {step.timeframe} · {step.method}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* FRAMING TAB */}
                {bsPhaseTab === "framing" && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-7 space-y-6">
                      <div className="rounded-2xl border border-[#e3e3de] bg-white p-5 space-y-2">
                        <div className="text-[11.5px] font-medium text-slate-500">
                          Core challenge
                        </div>
                        <p className="text-[17px] font-semibold text-slate-900 leading-snug">
                          {bsResult.phase1_problemDeconstruction.coreChallenge}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#e3e3de] bg-white divide-y divide-slate-100">
                        <div className="px-5 py-3 text-[12.5px] font-semibold text-slate-900">
                          Perspective reframings
                        </div>
                        {bsResult.phase1_problemDeconstruction.perspectives.map((p, idx) => (
                          <div key={idx} className="px-5 py-3.5 space-y-1">
                            <div className="text-[13.5px] font-semibold text-slate-900">
                              {p.label}
                            </div>
                            <p className="text-[13px] text-slate-600 leading-relaxed">
                              {p.reframing}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-5 space-y-4">
                      <div className="rounded-2xl border border-[#e3e3de] bg-white p-5 space-y-2.5">
                        <div className="text-[13px] font-semibold text-slate-900">
                          Underlying constraints
                        </div>
                        <ul className="space-y-2 text-[12.5px] text-slate-700 leading-relaxed">
                          {bsResult.phase1_problemDeconstruction.underlyingConstraints.map(
                            (c, i) => (
                              <li key={i}>· {c}</li>
                            )
                          )}
                        </ul>
                      </div>

                      <div className="rounded-2xl border border-[#e3e3de] bg-white p-5 space-y-2.5">
                        <div className="text-[13px] font-semibold text-slate-900">
                          Missing variables
                        </div>
                        <ul className="space-y-2 text-[12.5px] text-slate-700 leading-relaxed">
                          {bsResult.phase1_problemDeconstruction.missingVariables.map((v, i) => (
                            <li key={i}>· {v}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {/* DISCUSSION TAB */}
                {bsPhaseTab === "room" && (
                  <div className="rounded-2xl border border-[#e3e3de] bg-white divide-y divide-slate-100">
                    {bsMessages.length > 0 ? (
                      bsMessages.map((m, i) => {
                        const a = byId(m.a);
                        return (
                          <div key={i} className="px-5 py-4 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500">
                              <span className="font-semibold text-slate-900">
                                {a?.name || m.a}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{a?.role || m.kind}</span>
                            </div>
                            <p className="text-[13.5px] text-slate-700 leading-relaxed max-w-[74ch]">
                              {m.text}
                            </p>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-12 text-center text-[13px] text-slate-500">
                        No agent discussion recorded for this session.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      ) : (
        /* CONTINUOUS MODE */
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-[1220px] mx-auto px-4 py-6 sm:px-8 sm:py-8 space-y-6">
            <div className="rounded-2xl border border-[#e3e3de] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-semibold text-slate-900">
                    Continuous ideation stream
                  </h2>
                  <p className="text-[12.5px] text-slate-500">
                    Generate waves of structured ideas automatically on a single theme.
                  </p>
                </div>
                <div className="text-[12px] font-mono tabular-nums text-slate-600">
                  {continuousRunning ? "Streaming" : "Idle"} · {continuousRows.length} ideas
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  type="text"
                  value={continuousTopic}
                  onChange={(e) => setContinuousTopic(e.target.value)}
                  disabled={continuousRunning}
                  placeholder="Topic for continuous ideation…"
                  className="flex-1 min-w-0 px-3.5 py-2 border border-[#deded8] rounded-xl text-[13.5px] text-slate-900 bg-[#fcfcfa] focus:outline-none focus:border-slate-900 focus:bg-white disabled:bg-slate-50 disabled:text-slate-500"
                />

                <div className="flex items-center p-0.5 bg-slate-100 rounded-lg shrink-0">
                  <button
                    type="button"
                    disabled={continuousRunning}
                    onClick={() => setContinuousMode("Standard")}
                    className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                      continuousMode === "Standard"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Standard
                  </button>
                  <button
                    type="button"
                    disabled={continuousRunning}
                    onClick={() => setContinuousMode("Unchained")}
                    className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                      continuousMode === "Unchained"
                        ? "bg-white text-amber-800 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Unchained
                  </button>
                </div>

                {!continuousRunning ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const topicToUse = (continuousTopic || "Autonomous Innovation").trim();
                        const res = await api.startContinuousBrainstorm(
                          topicToUse,
                          continuousMode
                        );
                        if (res.success && res.session) {
                          setContinuousSession(res.session);
                          setContinuousRunning(true);
                          notify("Continuous loop started");
                        } else {
                          throw new Error(
                            res?.message || "Failed to start continuous brainstorm"
                          );
                        }
                      } catch (err: any) {
                        notify(err?.message || "Failed to start continuous brainstorm");
                      }
                    }}
                    className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Start Loop
                  </button>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={continuousTicking}
                      onClick={async () => {
                        if (!continuousSession?.sessionId || continuousTicking) return;
                        setContinuousTicking(true);
                        try {
                          const res = await api.tickContinuousBrainstorm(
                            continuousSession.sessionId
                          );
                          if (res.success && res.session) {
                            setContinuousSession(res.session);
                          }
                        } catch (err: any) {
                          notify(err?.message || "Iteration failed");
                        } finally {
                          setContinuousTicking(false);
                        }
                      }}
                      className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 disabled:opacity-50 rounded-xl text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {continuousTicking ? "Generating…" : "Next"}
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
                      className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Stop
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Compact Live Constellation Strip while streaming */}
            {(continuousRunning || continuousRows.length > 0) && (
              <IdeaConstellationStage
                topic={continuousTopic || continuousSession?.topic || ""}
                technique={bsTechnique}
                active={continuousRunning}
                unchained={continuousMode === "Unchained"}
                signalCount={continuousRows.length}
                latestSpeaker={lastContinuousRow?.category}
                latestSnippet={lastContinuousRow?.ideaName}
                compact={true}
              />
            )}

            {continuousRows.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {continuousRows.map((r: any, idx: number) => (
                  <div
                    key={r.id || idx}
                    className="bg-white rounded-2xl border border-[#e3e3de] p-4 space-y-2 flex flex-col"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>
                        {r.category} · {r.score}/10
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-400">
                        {r.timestamp}
                      </span>
                    </div>
                    <div className="text-[14px] font-semibold text-slate-900 leading-snug">
                      {r.ideaName}
                    </div>
                    <p className="text-[12.5px] text-slate-700 leading-relaxed flex-1">
                      {r.mechanism}
                    </p>
                    {r.actionableStep && (
                      <div className="pt-2 border-t border-slate-100 text-[12px] text-slate-600">
                        <span className="font-semibold text-slate-900">Next: </span>
                        {r.actionableStep}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#e3e3de] bg-white py-16 px-4 text-center space-y-1.5">
                <div className="text-[14px] font-semibold text-slate-900">
                  {continuousRunning ? "Generating initial ideas…" : "No active stream"}
                </div>
                <p className="text-[12.5px] text-slate-500 max-w-[320px] mx-auto leading-relaxed">
                  {continuousRunning
                    ? "New ideas appear automatically as they are synthesized."
                    : "Enter a topic and click Start Loop to stream ideas continuously."}
                </p>
              </div>
            )}
          </div>
        </main>
      )}

      {/* Model Selector Modal */}
      {showBsModelPicker && (
        <div
          className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowBsModelPicker(false)}
        >
          <div
            className="w-full max-w-[380px] bg-white rounded-2xl shadow-2xl overflow-hidden relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold truncate">Select Model</div>
                <div className="text-[11px] text-slate-400 truncate">
                  Brainstorm reasoning engine
                </div>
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
                modelSystemPrompts={modelSystemPrompts}
                onEditSystemPrompt={onEditSystemPrompt}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
