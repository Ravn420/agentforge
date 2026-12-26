import React, { Suspense, lazy } from "react";
import { AGENTS, CREW_PRESETS, buildCrewFor, type Agent, type CrewMissionState, type ModelCatalogItem } from "../data/catalog";
import type { MissionStepInfo } from "../AgentMissionOrbit";
import { FilePicker, AttachedFilePills, type AttachedFile } from "../FilePicker";
import { StatusBar, SubHeader, StatusPill } from "../components/CommonUI";
import { ModelSelectorMenu } from "../components/ModelSelectorMenu";
import { copyText } from "../utils/clipboard";
import type { ModelSystemPromptMap } from "../shared/modelPromptTypes";

const AgentMissionOrbit = lazy(() =>
  import("../AgentMissionOrbit").then((m) => ({ default: m.AgentMissionOrbit }))
);
const MissionAnalytics = lazy(() =>
  import("../MissionAnalytics").then((m) => ({ default: m.MissionAnalytics }))
);

interface CrewViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  mission: CrewMissionState | null;
  crewGoal: string;
  setCrewGoal: (g: string) => void;
  crewAttachedFiles: AttachedFile[];
  setCrewAttachedFiles: React.Dispatch<React.SetStateAction<AttachedFile[]>>;
  crewTab: "missions" | "crew" | "analytics";
  setCrewTab: (tab: "missions" | "crew" | "analytics") => void;
  crewPreset: string;
  setCrewPreset: (preset: string) => void;
  missionRoster: Agent[] | null;
  setMissionRoster: (roster: Agent[] | null) => void;
  crewStatuses: string[];
  crewAgentSteps: Record<string, MissionStepInfo>;
  crewDefaultModel: string;
  setCrewDefaultModel: (m: string) => void;
  agentModels: Record<string, string>;
  setAgentModels: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  getAgentModel: (agentId: string) => string;
  activeModelPickerAgentId: string | null;
  setActiveModelPickerAgentId: (id: string | null) => void;
  showCrewGlobalModelPicker: boolean;
  setShowCrewGlobalModelPicker: (v: boolean) => void;
  crewAutoSelectBest: boolean;
  setCrewAutoSelectBest: React.Dispatch<React.SetStateAction<boolean>>;
  crewDomainName: string;
  crewReasoning: string;
  crewMissionRound: number;
  crewSuccessScore: number;
  showCrewOrbit: boolean;
  setShowCrewOrbit: React.Dispatch<React.SetStateAction<boolean>>;
  expandedMissionAgent: string | null;
  setExpandedMissionAgent: (id: string | null) => void;
  selectBestCrewForTask: (goal: string) => { crew: Agent[]; reasoning: string; domain: string };
  kickoffCrew: (goalArg?: string, rosterArg?: Agent[], startRound?: number) => void;
  stopCrewMission: () => void;
  resumeCrewMission: () => void;
  selfImprove: boolean;
  setSelfImprove: React.Dispatch<React.SetStateAction<boolean>>;
  appVersion: string;
  patches: Array<{ icon: string; title: string; version: string; n: number }>;
  models: ModelCatalogItem[];
  onUploadProgress: (filename: string, percent: number) => void;
  sendChatMessage: (text?: string) => void;
  notify: (msg: string) => void;
  modelSystemPrompts?: ModelSystemPromptMap;
  onEditSystemPrompt?: (modelId: string, label?: string) => void;
}

export const CrewView: React.FC<CrewViewProps> = ({
  onBack,
  onOpenSidebar,
  mission,
  crewGoal,
  setCrewGoal,
  crewAttachedFiles,
  setCrewAttachedFiles,
  crewTab,
  setCrewTab,
  crewPreset,
  setCrewPreset,
  missionRoster,
  setMissionRoster,
  crewStatuses,
  crewAgentSteps,
  crewDefaultModel,
  setCrewDefaultModel,
  agentModels,
  setAgentModels,
  getAgentModel,
  activeModelPickerAgentId,
  setActiveModelPickerAgentId,
  showCrewGlobalModelPicker,
  setShowCrewGlobalModelPicker,
  crewAutoSelectBest,
  setCrewAutoSelectBest,
  crewDomainName,
  crewReasoning,
  crewMissionRound,
  crewSuccessScore,
  showCrewOrbit,
  setShowCrewOrbit,
  expandedMissionAgent,
  setExpandedMissionAgent,
  selectBestCrewForTask,
  kickoffCrew,
  stopCrewMission,
  resumeCrewMission,
  selfImprove,
  setSelfImprove,
  appVersion,
  patches,
  models,
  onUploadProgress,
  sendChatMessage,
  notify,
  modelSystemPrompts,
  onEditSystemPrompt,
}) => {
  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader
        title="Crew Missions"
        onBack={onBack}
        onOpenSidebar={onOpenSidebar}
        action={
          mission?.deliverable ? (
            <button
              type="button"
              onClick={async () => {
                const ok = await copyText(mission.deliverable!);
                notify(ok ? "Deliverable copied" : "Failed to copy");
              }}
              className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[11px] font-medium hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Copy
            </button>
          ) : undefined
        }
      />

      {/* Primary 3-Tab Switcher: Mission | Crew | Analytics */}
      <div className="px-4 py-2 bg-white border-b border-gray-100 shrink-0">
        <div className="grid grid-cols-3 p-0.5 bg-gray-100 rounded-lg">
          {[
            { id: "missions", label: "Mission" },
            { id: "crew", label: "Crew" },
            { id: "analytics", label: "Analytics" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCrewTab(tab.id as any)}
              className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                crewTab === tab.id ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {crewTab === "analytics" ? (
        <div className="flex-1 overflow-y-auto px-4 py-3 bg-gray-50/50 relative">
          <Suspense fallback={<div className="py-12 text-center text-[12px] text-gray-400">Loading analytics…</div>}>
            <MissionAnalytics
              currentMission={mission}
              notify={notify}
              onLaunchMissionWithGoal={(targetGoal) => {
                setCrewGoal(targetGoal);
                setCrewTab("missions");
                kickoffCrew(targetGoal);
              }}
            />
          </Suspense>
        </div>
      ) : crewTab === "crew" ? (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 bg-white">
          {/* Baseline Model & Optimization */}
          <div className="space-y-2.5 pb-4 border-b border-gray-100">
            <div className="flex items-center justify-between">
              <div className="text-[12.5px] font-semibold text-gray-900">Baseline Model</div>
              <button
                type="button"
                onClick={() => {
                  const next = { ...agentModels };
                  AGENTS.forEach((a) => {
                    if (a.role.includes("Dev") || a.skill.includes("code") || a.tags.includes("backend")) {
                      next[a.id] = "venice-qwen-2.5-coder-32b";
                    } else if (a.role.includes("Planner") || a.role.includes("Architect") || a.role.includes("Synthesist")) {
                      next[a.id] = "venice-deepseek-r1";
                    } else if (a.role.includes("Security") || a.role.includes("Reviewer")) {
                      next[a.id] = "venice-llama-3.3-70b";
                    } else if (a.role.includes("Researcher") || a.tags.includes("deepresearch")) {
                      next[a.id] = "gemini-4-hydrogen";
                    } else {
                      next[a.id] = "venice-llama-3.3-70b";
                    }
                  });
                  setAgentModels(next);
                  notify("Optimized models by agent role");
                }}
                className="text-[11.5px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Auto-optimize
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCrewGlobalModelPicker(true)}
                className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-left text-[12px] font-medium text-gray-900 truncate cursor-pointer transition-colors"
              >
                {models.find((m) => m.id === crewDefaultModel)?.name || crewDefaultModel}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = { ...agentModels };
                  buildCrewFor(crewPreset).forEach((a) => {
                    next[a.id] = crewDefaultModel;
                  });
                  setAgentModels(next);
                  const mObj = models.find((m) => m.id === crewDefaultModel);
                  notify(`Applied ${mObj?.name || crewDefaultModel} to preset roster`);
                }}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-medium cursor-pointer shrink-0 whitespace-nowrap transition-colors"
              >
                Apply to All
              </button>
            </div>
          </div>

          {/* Preset Roster */}
          <div className="space-y-2 pb-4 border-b border-gray-100">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12.5px] font-semibold text-gray-900">Preset Roster</div>
              <select
                value={crewPreset}
                onChange={(e) => {
                  setCrewPreset(e.target.value);
                  setMissionRoster(null);
                }}
                aria-label="Crew preset"
                className="px-2.5 py-1 rounded-lg border border-gray-200 bg-gray-50 text-[11.5px] font-medium text-gray-800 outline-none cursor-pointer"
              >
                {CREW_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label.replace(/^[\p{Emoji}\s]+/u, "")}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-gray-100">
              {buildCrewFor(crewPreset).map((a) => {
                const aModelId = getAgentModel(a.id);
                const aModelObj = models.find((m) => m.id === aModelId);
                return (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-gray-900 truncate">
                        {a.name} · <span className="text-gray-500 font-normal">{a.role}</span>
                      </div>
                      <div className="text-[11px] text-gray-500 truncate mt-0.5">{a.goal}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveModelPickerAgentId(a.id)}
                      className="px-2 py-1 rounded-lg bg-gray-50 hover:bg-gray-100 border border-gray-200 text-[11px] font-medium text-gray-700 truncate max-w-[115px] cursor-pointer shrink-0"
                      title="Change agent model"
                    >
                      {aModelObj?.name || aModelId}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Self-Improvement */}
          <div className="space-y-2 pb-4 border-b border-gray-100">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[12.5px] font-semibold text-gray-900">Self-Improvement</div>
                <div className="text-[11px] text-gray-500 tabular-nums">
                  {selfImprove ? "Running" : "Paused"} · {appVersion} · {patches.length} patches
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelfImprove((s) => !s)}
                className="px-3 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[11.5px] font-medium text-gray-700 cursor-pointer"
              >
                {selfImprove ? "Pause" : "Resume"}
              </button>
            </div>

            {patches.length > 0 && (
              <div className="divide-y divide-gray-100 pt-1">
                {[...patches].reverse().map((p) => (
                  <div key={p.n} className="py-2 flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="text-gray-800 truncate">{p.title}</span>
                    <span className="text-gray-400 font-mono text-[10.5px] shrink-0">{p.version}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Full Agent Library */}
          <div className="space-y-2">
            <div className="text-[12.5px] font-semibold text-gray-900">All Agents ({AGENTS.length})</div>
            <div className="divide-y divide-gray-100">
              {AGENTS.map((a) => {
                const aModelId = getAgentModel(a.id);
                const aModelObj = models.find((m) => m.id === aModelId);
                return (
                  <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium text-gray-900 truncate">
                        {a.name} · <span className="text-gray-500 font-normal">{a.role}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveModelPickerAgentId(a.id)}
                      className="text-[11px] text-blue-600 hover:text-blue-700 font-medium truncate max-w-[125px] cursor-pointer shrink-0"
                    >
                      {aModelObj?.name || aModelId}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-3 border-b border-gray-100 space-y-2.5 bg-white shrink-0">
            <AttachedFilePills
              attachedFiles={crewAttachedFiles}
              onRemoveFile={(id) => setCrewAttachedFiles((f) => f.filter((x) => x.id !== id))}
            />
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  value={crewGoal}
                  onChange={(e) => setCrewGoal(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && kickoffCrew()}
                  placeholder="What should the crew accomplish?"
                  className="w-full rounded-xl border border-gray-200 pl-3 pr-14 py-2 text-[13px] text-gray-900 outline-none focus:border-slate-900 bg-white transition-colors"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {crewGoal && (
                    <button
                      type="button"
                      onClick={() => setCrewGoal("")}
                      className="text-gray-400 hover:text-gray-600 text-[11px] p-1 cursor-pointer"
                      title="Clear"
                    >
                      ✕
                    </button>
                  )}
                  <FilePicker
                    attachedFiles={crewAttachedFiles}
                    onAddFiles={(files) => setCrewAttachedFiles((f) => [...f, ...files])}
                    onRemoveFile={(id) => setCrewAttachedFiles((f) => f.filter((x) => x.id !== id))}
                    onProgress={onUploadProgress}
                    compact={true}
                  />
                </div>
              </div>

              {mission && mission.state === "running" ? (
                <button
                  type="button"
                  onClick={stopCrewMission}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-[12px] font-medium text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => kickoffCrew()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-[12px] font-medium text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Launch
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <select
                  value={crewPreset}
                  onChange={(e) => {
                    setCrewPreset(e.target.value);
                    setMissionRoster(null);
                  }}
                  aria-label="Mission preset"
                  className="px-2 py-1 rounded-lg border border-gray-200 bg-gray-50 text-gray-700 font-medium outline-none cursor-pointer truncate max-w-[125px]"
                >
                  {CREW_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label.replace(/^[\p{Emoji}\s]+/u, "")}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowCrewGlobalModelPicker(true)}
                  className="px-2 py-1 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 font-medium truncate max-w-[120px] cursor-pointer transition-colors"
                  title="Baseline crew model"
                >
                  {models.find((m) => m.id === crewDefaultModel)?.name || crewDefaultModel}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCrewAutoSelectBest((v) => !v)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  crewAutoSelectBest
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                }`}
              >
                {crewAutoSelectBest ? "Auto-Crew: On" : "Auto-Crew"}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-white">
            {!mission ? (
              <div className="py-14 px-4 text-center space-y-2">
                <div className="text-[14px] font-semibold text-gray-900">Ready to dispatch</div>
                <p className="text-[12.5px] text-gray-500 max-w-[270px] mx-auto leading-relaxed">
                  {crewAutoSelectBest
                    ? "Enter a goal above to auto-assemble the right agent roster and execute."
                    : `${(CREW_PRESETS.find((p) => p.id === crewPreset) || CREW_PRESETS[0]).label.replace(/^[\p{Emoji}\s]+/u, "")} preset ready with ${buildCrewFor(crewPreset).length} agents.`}
                </p>
                <div className="pt-2 text-[11px] text-gray-400">
                  {(missionRoster || (crewAutoSelectBest && crewGoal.trim() ? selectBestCrewForTask(crewGoal).crew : buildCrewFor(crewPreset)))
                    .map((a) => a.name)
                    .join(" · ")}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="pb-3 border-b border-gray-100 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold text-gray-900 leading-snug">{mission.goal}</div>
                      <div className="text-[11px] text-gray-500 mt-0.5 tabular-nums">
                        {mission.domain || crewDomainName} · Round {mission.round || crewMissionRound} ·{" "}
                        <span
                          className={
                            mission.state === "running"
                              ? "text-blue-600 font-medium"
                              : mission.state === "stopped"
                              ? "text-amber-700 font-medium"
                              : "text-emerald-700 font-medium"
                          }
                        >
                          {mission.state === "running" ? "Running" : mission.state === "stopped" ? "Stopped" : "Complete"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowCrewOrbit((v) => !v)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                          showCrewOrbit
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                        }`}
                      >
                        Orbit
                      </button>
                      {mission.state === "stopped" && (
                        <button
                          type="button"
                          onClick={resumeCrewMission}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium cursor-pointer transition-colors"
                        >
                          Resume
                        </button>
                      )}
                    </div>
                  </div>

                  {crewReasoning && crewAutoSelectBest && (
                    <p className="text-[11.5px] text-gray-500 leading-relaxed">{crewReasoning}</p>
                  )}
                </div>

                {showCrewOrbit && (
                  <Suspense fallback={<div className="py-8 text-center text-[12px] text-gray-400">Loading orbit…</div>}>
                    <AgentMissionOrbit
                      roster={missionRoster || buildCrewFor(crewPreset)}
                      statuses={crewStatuses}
                      agentSteps={crewAgentSteps}
                      missionGoal={mission.goal}
                      missionState={mission.state}
                      missionRound={mission.round || crewMissionRound}
                      successScore={mission.successScore || crewSuccessScore}
                      domainName={mission.domain || crewDomainName}
                      agentOutputs={mission.agentOutputs || []}
                      getAgentModel={getAgentModel}
                      getModelName={(mid) => models.find((m) => m.id === mid)?.name || mid}
                      onOpenModelPicker={(agentId) => setActiveModelPickerAgentId(agentId)}
                      onStopMission={stopCrewMission}
                      onResumeMission={resumeCrewMission}
                    />
                  </Suspense>
                )}

                <div className="divide-y divide-gray-100">
                  {(missionRoster || buildCrewFor(crewPreset)).map((a, i) => {
                    const st = crewStatuses[i] || "idle";
                    const step = crewAgentSteps[a.id];
                    const aModelId = getAgentModel(a.id);
                    const aModelObj = models.find((m) => m.id === aModelId);
                    return (
                      <div key={a.id} className="py-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[12.5px] font-medium text-gray-900 truncate">
                            {a.name} · <span className="text-gray-500 font-normal">{a.role}</span>
                          </div>
                          <StatusPill st={st} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500">
                          <span className="truncate">{st === "working" && step?.stepName ? step.stepName : a.goal}</span>
                          <button
                            type="button"
                            onClick={() => setActiveModelPickerAgentId(a.id)}
                            className="text-blue-600 hover:text-blue-700 font-medium shrink-0 cursor-pointer"
                          >
                            {aModelObj?.name || aModelId}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {mission.state === "done" && (
                  <div className="pt-4 border-t border-gray-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[13px] font-semibold text-gray-900">
                        Deliverable ({mission.agentOutputs?.length || 0})
                      </h3>
                      <div className="flex items-center gap-3 text-[11.5px] font-medium">
                        {mission.deliverable && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await copyText(mission.deliverable!);
                              notify(ok ? "Deliverable copied" : "Failed to copy");
                            }}
                            className="text-gray-600 hover:text-gray-900 cursor-pointer"
                          >
                            Copy
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            sendChatMessage(`Crew deliverable for "${mission.goal}":\n\n${mission.deliverable || ""}`);
                            notify("Sent deliverable to Chat");
                          }}
                          className="text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          Send to Chat
                        </button>
                      </div>
                    </div>

                    {mission.agentOutputs && mission.agentOutputs.length > 0 && (
                      <div className="divide-y divide-gray-100 border-t border-b border-gray-100">
                        {mission.agentOutputs.map((item) => {
                          const isExpanded = expandedMissionAgent === item.agentId;
                          return (
                            <div
                              key={item.agentId}
                              onClick={() => setExpandedMissionAgent(isExpanded ? null : item.agentId)}
                              className="py-2.5 space-y-1 cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-[12.5px] font-medium text-gray-900 truncate">
                                  {item.agentName} · <span className="text-gray-500 font-normal">{item.agentRole}</span>
                                </div>
                                <span className="text-[10.5px] text-gray-400 shrink-0">{isExpanded ? "Hide" : "View"}</span>
                              </div>
                              {isExpanded ? (
                                <div className="pt-1.5 text-[12px] text-gray-700 leading-relaxed whitespace-pre-wrap">
                                  {item.output}
                                </div>
                              ) : (
                                <div className="text-[11.5px] text-gray-500 truncate">{item.output}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {(activeModelPickerAgentId || showCrewGlobalModelPicker) && (
        <div
          className="absolute inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
          onClick={() => {
            setActiveModelPickerAgentId(null);
            setShowCrewGlobalModelPicker(false);
          }}
        >
          <div
            className="w-full max-w-[340px] bg-white rounded-2xl shadow-2xl overflow-hidden relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold truncate">
                  {showCrewGlobalModelPicker
                    ? "Baseline Model"
                    : `Model: ${AGENTS.find((a) => a.id === activeModelPickerAgentId)?.name || "Agent"}`}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {showCrewGlobalModelPicker
                    ? "Default engine for mission agents"
                    : AGENTS.find((a) => a.id === activeModelPickerAgentId)?.role}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveModelPickerAgentId(null);
                  setShowCrewGlobalModelPicker(false);
                }}
                className="text-slate-400 hover:text-white p-1 rounded-md text-[13px] cursor-pointer"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="p-2">
              <ModelSelectorMenu
                models={models}
                selectedModel={
                  showCrewGlobalModelPicker
                    ? crewDefaultModel
                    : activeModelPickerAgentId
                    ? getAgentModel(activeModelPickerAgentId)
                    : crewDefaultModel
                }
                isInline={true}
                modelSystemPrompts={modelSystemPrompts}
                onEditSystemPrompt={onEditSystemPrompt}
                onSelect={(mId) => {
                  if (showCrewGlobalModelPicker) {
                    setCrewDefaultModel(mId);
                    setShowCrewGlobalModelPicker(false);
                    const mObj = models.find((m) => m.id === mId);
                    notify(`Baseline model set to ${mObj?.name || mId}`);
                  } else if (activeModelPickerAgentId) {
                    const agent = AGENTS.find((a) => a.id === activeModelPickerAgentId);
                    setAgentModels((prev) => ({ ...prev, [activeModelPickerAgentId]: mId }));
                    setActiveModelPickerAgentId(null);
                    const mObj = models.find((m) => m.id === mId);
                    notify(`Assigned ${mObj?.name || mId} to ${agent?.name || "agent"}`);
                  }
                }}
                onClose={() => {
                  setActiveModelPickerAgentId(null);
                  setShowCrewGlobalModelPicker(false);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
