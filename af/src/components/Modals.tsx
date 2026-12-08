import React from "react";
import api from "../api";
import { ConnectorIcon } from "../ConnectorIcon";
import type { AuthTarget } from "../data/catalog";
import { ICONS } from "./Icons";
import { copyText } from "../utils/clipboard";

/* ================= CONNECTOR AUTH MODAL ================= */
export interface ConnectorAuthModalProps {
  authTarget: AuthTarget | null;
  authStage: string;
  authFields: Record<string, string>;
  setAuthFields: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  beginAuth: () => void;
  closeAuth: () => void;
}

export const ConnectorAuthModal: React.FC<ConnectorAuthModalProps> = ({
  authTarget,
  authStage,
  authFields,
  setAuthFields,
  beginAuth,
  closeAuth,
}) => {
  if (!authTarget) return null;

  return (
    <div
      className="absolute inset-0 z-[55] bg-black/40 flex items-center justify-center px-5"
      onClick={authStage === "redirect" ? undefined : closeAuth}
    >
      <div
        className="w-full max-w-[330px] bg-white rounded-2xl border border-gray-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {authStage === "consent" && (
          <>
            <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center shrink-0">
                  <ConnectorIcon name={authTarget.name} size={20} />
                </div>
                <span className="text-[14px] font-semibold text-gray-900">{authTarget.name}</span>
              </div>
              <button
                type="button"
                onClick={closeAuth}
                className="p-1 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
                aria-label="Close"
              >
                {ICONS.close}
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              {authTarget.auth === "oauth" ? (
                <>
                  <div>
                    <h3 className="text-[15px] font-semibold text-gray-900">
                      Connect {authTarget.name}
                    </h3>
                    <p className="text-[12px] text-gray-500 mt-1">
                      Grant access to {authTarget.desc.toLowerCase()} within your sessions.
                    </p>
                  </div>

                  <ul className="space-y-1.5 text-[12px] text-gray-700 border-t border-b border-gray-100 py-3">
                    <li>· View {authTarget.desc.toLowerCase()}</li>
                    <li>· Search and read authorized items</li>
                    <li>· Disconnect at any time in Connectors</li>
                  </ul>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={closeAuth}
                      className="flex-1 rounded-xl border border-gray-200 py-2 text-[12.5px] font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={beginAuth}
                      className="flex-1 rounded-xl bg-slate-900 py-2 text-[12.5px] font-medium text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Continue
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <h3 className="text-[15px] font-semibold text-gray-900">
                      {authTarget.auth === "apikey"
                        ? `${authTarget.name} API Key`
                        : `Sign in to ${authTarget.name}`}
                    </h3>
                    {authTarget.hint && (
                      <p className="text-[11.5px] text-gray-500 mt-0.5">
                        Find credentials at {authTarget.hint}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {authTarget.fields.map((f) => (
                      <div key={f.label}>
                        <label className="block text-[11px] font-medium text-gray-600 mb-1">
                          {f.label}
                        </label>
                        <input
                          type={f.type === "password" ? "password" : "text"}
                          value={authFields[f.label] || ""}
                          onChange={(e) =>
                            setAuthFields((s) => ({ ...s, [f.label]: e.target.value }))
                          }
                          onKeyDown={(e) => e.key === "Enter" && beginAuth()}
                          autoComplete="off"
                          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900 transition-colors"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={closeAuth}
                      className="flex-1 rounded-xl border border-gray-200 py-2 text-[12.5px] font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={beginAuth}
                      className="flex-1 rounded-xl bg-slate-900 py-2 text-[12.5px] font-medium text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Connect
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {authStage === "redirect" && (
          <div className="px-5 py-10 flex flex-col items-center text-center">
            <div className="w-8 h-8 rounded-full border-2 border-gray-200 border-t-slate-900 animate-spin" />
            <div className="mt-4 text-[14px] font-medium text-gray-900">
              Connecting to {authTarget.name}…
            </div>
            <div className="text-[12px] text-gray-500 mt-1">
              Verifying credentials
            </div>
          </div>
        )}

        {authStage === "success" && (
          <div className="px-5 py-8 flex flex-col items-center text-center">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-lg">
              ✓
            </div>
            <div className="mt-3 text-[15px] font-semibold text-gray-900">
              {authTarget.name} connected
            </div>
            <div className="text-[12px] text-gray-500 mt-1">
              Available across all agents and workflows.
            </div>
            <button
              type="button"
              onClick={closeAuth}
              className="mt-4 w-full rounded-xl bg-slate-900 py-2 text-[13px] font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ================= SELF-IMPROVEMENT MODAL ================= */
export interface SelfImprovementModalProps {
  open: boolean;
  onClose: () => void;
  job: any;
  setJob: React.Dispatch<React.SetStateAction<any>>;
  history?: any[];
  setHistory?: React.Dispatch<React.SetStateAction<any[]>>;
  tab: "logs" | "brainstorm" | "research" | "fixes" | "diff" | "summary";
  setTab: (tab: "logs" | "brainstorm" | "research" | "fixes" | "diff" | "summary") => void;
  brainstormRounds: number;
  directRequest: string;
  setDirectRequest: (val: string) => void;
  notify: (msg: string) => void;
}

export const SelfImprovementModal: React.FC<SelfImprovementModalProps> = ({
  open,
  onClose,
  job,
  setJob,
  history = [],
  setHistory,
  tab,
  setTab,
  brainstormRounds,
  directRequest,
  setDirectRequest,
  notify,
}) => {
  if (!open) return null;

  const displayJob = job || history[0] || null;

  const stages = [
    { id: "research", label: "Analysis" },
    { id: "brainstorm_1", label: "Brainstorm" },
    { id: "brainstorm_2", label: "Select" },
    { id: "implement", label: "Patch" },
    { id: "verify", label: "Checks" },
    { id: "completed", label: "Critic" },
  ];
  const stageOrder = stages.map((s) => s.id);
  const currIdx = stageOrder.indexOf(displayJob?.currentStage || "research");

  const startMission = async (promptText?: string) => {
    const res = await api.startSelfImprovementMission(brainstormRounds, promptText);
    if (res?.job) setJob(res.job);
    notify("Self-improvement started");
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white text-gray-900 rounded-2xl shadow-2xl overflow-hidden border border-gray-200 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[16px] font-semibold text-gray-900">Self-Improvement</h2>
              <span className="text-[11px] font-mono tabular-nums text-gray-500">
                {displayJob?.status === "running"
                  ? `Running (${displayJob.progressPercent}%)`
                  : displayJob?.qualityGateStatus === "passed" && displayJob?.summary?.totalOptimizations > 0
                  ? "Patch kept"
                  : displayJob?.status === "done"
                  ? "Not kept"
                  : "Idle"}
              </span>
            </div>
            <p className="text-[12px] text-gray-500 mt-0.5 truncate">
              {displayJob?.currentMessage || "One patch verified by type-check, build, and critic."}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {displayJob?.status === "running" ? (
              <button
                type="button"
                onClick={async () => {
                  await api.cancelSelfImprovementMission();
                  notify("Cancellation requested");
                }}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-medium rounded-lg transition-colors cursor-pointer"
              >
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startMission(directRequest.trim() || undefined)}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium rounded-lg transition-colors cursor-pointer"
              >
                Run
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-800 transition-colors cursor-pointer"
              aria-label="Close"
            >
              {ICONS.close}
            </button>
          </div>
        </div>

        {/* Directive Input */}
        <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 flex items-center gap-2">
          <input
            type="text"
            value={directRequest}
            onChange={(e) => setDirectRequest(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && directRequest.trim() && displayJob?.status !== "running") {
                startMission(directRequest.trim());
              }
            }}
            placeholder="Describe the fix or target file..."
            className="flex-1 bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-[12.5px] text-gray-900 outline-none focus:border-slate-900"
          />
          <button
            type="button"
            onClick={() => directRequest.trim() && startMission(directRequest.trim())}
            disabled={!directRequest.trim() || displayJob?.status === "running"}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-white text-[12px] font-medium rounded-lg cursor-pointer shrink-0"
          >
            Execute
          </button>
        </div>

        {/* History Run Switcher */}
        {history.length > 0 && (
          <div className="px-5 py-1.5 bg-white border-b border-gray-100 flex items-center gap-2 overflow-x-auto text-[11px]">
            <span className="text-gray-400 font-medium shrink-0">Runs:</span>
            {history.slice(0, 8).map((h: any) => {
              const active = displayJob?.id === h.id;
              const kept = (h.summary?.totalOptimizations || 0) > 0;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setJob(h)}
                  className={`px-2 py-0.5 rounded-md border whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? "bg-slate-900 text-white border-slate-900 font-medium"
                      : "bg-gray-50 hover:bg-gray-100 text-gray-600 border-gray-200"
                  }`}
                >
                  {kept ? "✓ " : ""}{(h.userPrompt || h.id).slice(0, 28)}
                </button>
              );
            })}
          </div>
        )}

        {/* Stage Progress Strip */}
        <div className="px-5 py-2.5 bg-white border-b border-gray-100 flex items-center justify-between gap-2 overflow-x-auto text-[11.5px] tabular-nums">
          {stages.map((stg, idx) => {
            const finished = displayJob?.status === "done" || displayJob?.status === "error" || displayJob?.status === "cancelled";
            const passed = displayJob?.qualityGateStatus === "passed";
            const isDone = (finished || idx < currIdx) && (!finished || passed);
            const isActive = displayJob?.status === "running" && idx === currIdx;
            return (
              <div key={stg.id} className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`font-mono text-[11px] ${
                    isDone ? "text-emerald-600 font-semibold" : isActive ? "text-blue-600 font-semibold" : "text-gray-400"
                  }`}
                >
                  {isDone ? "✓" : `${idx + 1}.`}
                </span>
                <span className={isActive ? "font-semibold text-gray-900" : isDone ? "text-gray-700" : "text-gray-400"}>
                  {stg.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between px-5 py-2 border-b border-gray-100 bg-gray-50/60 overflow-x-auto">
          <div className="flex items-center gap-1">
            {[
              { id: "logs", label: "Log", count: displayJob?.logs?.length },
              { id: "brainstorm", label: "Approaches", count: displayJob?.brainstormRounds?.length },
              { id: "research", label: "Proposal", count: displayJob?.researchFindings?.length },
              { id: "fixes", label: "Checks", count: displayJob?.verificationResults?.length },
              { id: "diff", label: "Diff", count: displayJob?.codeDiffs?.length },
              { id: "summary", label: "Result" },
            ].map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => setTab(t.id as any)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  tab === t.id ? "bg-slate-900 text-white" : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                {t.label}
                {t.count !== undefined && t.count > 0 ? ` (${t.count})` : ""}
              </button>
            ))}
          </div>
          {displayJob?.id && (
            <span className="text-[11px] text-gray-400 font-mono hidden sm:inline">{displayJob.id}</span>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === "logs" && (
            <div className="bg-slate-950 text-slate-200 p-4 rounded-xl font-mono text-[11.5px] space-y-1.5 max-h-[380px] overflow-y-auto">
              {!displayJob?.logs?.length ? (
                <div className="text-slate-500 py-8 text-center">No run recorded yet.</div>
              ) : (
                displayJob.logs.map((log: any, idx: number) => (
                  <div key={idx} className="flex items-start gap-2.5 py-1 border-b border-slate-900 last:border-0">
                    <span className="text-slate-500 shrink-0 tabular-nums">
                      {new Date(log.time).toLocaleTimeString()}
                    </span>
                    <span className="text-blue-400 shrink-0">{log.agent}</span>
                    <span className="text-slate-200 flex-1">{log.message}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "brainstorm" && (
            <div className="divide-y divide-gray-100">
              {!displayJob?.brainstormRounds?.length ? (
                <div className="py-10 text-center text-[12.5px] text-gray-400">
                  Candidate approaches appear after analysis completes.
                </div>
              ) : (
                displayJob.brainstormRounds.map((rnd: any) => (
                  <div key={rnd.round} className="py-3 space-y-2.5">
                    <div className="text-[13px] font-semibold text-gray-900">
                      Round #{rnd.round} · {rnd.topic}
                    </div>
                    <div className="space-y-1 text-[12px] text-gray-700">
                      {(rnd.dialogue || []).map((d: any, dIdx: number) => (
                        <div key={dIdx}>
                          <span className="font-semibold text-gray-900">{d.agent}: </span>
                          {d.text}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                      {(rnd.ideas || []).map((idea: any, iIdx: number) => (
                        <div key={iIdx} className="p-3 rounded-xl border border-gray-200 bg-gray-50/50 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-semibold text-gray-900">{idea.title}</span>
                            <span className="text-[10.5px] text-gray-500">{idea.impact}</span>
                          </div>
                          <p className="text-[11.5px] text-gray-600">{idea.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "research" && (
            <div>
              {!displayJob?.researchFindings?.length ? (
                <div className="py-10 text-center text-[12.5px] text-gray-400">No proposal findings yet.</div>
              ) : (
                <div className="rounded-xl border border-gray-200 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[12px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-medium">
                        <th className="py-2.5 px-3">Target</th>
                        <th className="py-2.5 px-3">Finding</th>
                        <th className="py-2.5 px-3">Before</th>
                        <th className="py-2.5 px-3">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {displayJob.researchFindings.map((rf: any, idx: number) => (
                        <tr key={idx}>
                          <td className="py-2.5 px-3 font-medium text-gray-900">{rf.category}</td>
                          <td className="py-2.5 px-3 text-gray-700">{rf.finding}</td>
                          <td className="py-2.5 px-3 font-mono text-gray-500">{rf.metricBefore}</td>
                          <td className="py-2.5 px-3 font-mono text-emerald-700">{rf.targetAfter}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "fixes" && (
            <div className="space-y-4">
              <div className="divide-y divide-gray-100 border-t border-b border-gray-100">
                {!displayJob?.appliedFixes?.length ? (
                  <div className="py-6 text-center text-[12.5px] text-gray-400">No patches applied yet.</div>
                ) : (
                  displayJob.appliedFixes.map((fix: any, idx: number) => (
                    <div key={idx} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between text-[11.5px] font-mono">
                        <span className="text-gray-800">{fix.file}</span>
                        <span className={fix.status === "applied" || fix.status === "verified" ? "text-emerald-700" : "text-gray-500"}>
                          {fix.status}
                        </span>
                      </div>
                      <p className="text-[12.5px] text-gray-800">{fix.description}</p>
                    </div>
                  ))
                )}
              </div>

              {(displayJob?.verificationResults || []).length > 0 && (
                <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                  {displayJob.verificationResults.map((v: any, idx: number) => (
                    <div key={idx} className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-[12px]">
                      <div>
                        <div className="font-medium text-gray-900">{v.check}</div>
                        <div className="text-[11.5px] text-gray-500 whitespace-pre-wrap mt-0.5">{v.details}</div>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          v.status === "passed" ? "text-emerald-700" : v.status === "failed" ? "text-rose-600" : "text-gray-400"
                        }`}
                      >
                        {v.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "diff" && (
            <div className="space-y-4">
              {displayJob?.criticAudit?.verdict && (
                <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50 text-[12px] space-y-1">
                  <div className="font-semibold text-gray-900">Critic verdict: {displayJob.criticAudit.verdict}</div>
                  {(displayJob.criticAudit.reviewers || []).map((r: any) => (
                    <div key={r.model} className="text-gray-600">
                      {r.model}: {r.verdict} — {r.text}
                    </div>
                  ))}
                </div>
              )}

              {!displayJob?.codeDiffs?.length ? (
                <div className="py-10 text-center text-[12.5px] text-gray-400">
                  No file changes recorded for this run.
                </div>
              ) : (
                displayJob.codeDiffs.map((diff: any, idx: number) => {
                  const isRolledBack = diff.status === "rolled_back";
                  return (
                    <div key={idx} className="rounded-xl border border-gray-200 overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-mono truncate">{diff.file}</span>
                        <button
                          type="button"
                          disabled={isRolledBack}
                          onClick={async () => {
                            const res = await api.rollbackSelfImprovementFix(displayJob.id, diff.file);
                            if (res.success) {
                              notify(res.message || `Restored ${diff.file}`);
                              const statusRes = await api.getSelfImprovementMissionStatus();
                              const updated =
                                statusRes.activeJob?.id === displayJob.id
                                  ? statusRes.activeJob
                                  : statusRes.history?.find((h: any) => h.id === displayJob.id);
                              if (updated) setJob(updated);
                              if (setHistory && Array.isArray(statusRes.history)) {
                                setHistory(statusRes.history);
                              }
                            } else {
                              notify(res.message || "Rollback failed");
                            }
                          }}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-800 disabled:text-slate-500 rounded-md text-[11px] font-medium cursor-pointer shrink-0"
                        >
                          {isRolledBack ? "Restored" : "Restore"}
                        </button>
                      </div>
                      <div className="p-3 bg-slate-950 font-mono text-[11px] space-y-2 overflow-x-auto text-slate-200">
                        <pre className="text-red-300 whitespace-pre overflow-x-auto">- {diff.beforeSnippet}</pre>
                        <pre className="text-emerald-300 whitespace-pre overflow-x-auto">+ {diff.afterSnippet}</pre>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "summary" && (
            <div className="space-y-4">
              <div className="text-[13px] text-gray-700">{displayJob?.currentMessage || "No run completed yet."}</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 border border-gray-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-gray-200 tabular-nums">
                <div className="p-3">
                  <div className="text-[11px] text-gray-500">Kept</div>
                  <div className="text-[15px] font-semibold text-gray-900 mt-0.5">{displayJob?.summary?.totalOptimizations ?? 0}</div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-gray-500">Type-check</div>
                  <div className="text-[13px] font-medium text-gray-900 mt-0.5">{displayJob?.summary?.lintScore || "not run"}</div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-gray-500">Build</div>
                  <div className="text-[13px] font-medium text-gray-900 mt-0.5">{displayJob?.summary?.buildStatus || "not run"}</div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-gray-500">Gate</div>
                  <div className="text-[13px] font-medium text-gray-900 mt-0.5">{displayJob?.qualityGateStatus || "not run"}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ================= SYSTEM AUDIT MODAL ================= */
export interface AuditReportData {
  geminiConfigured: boolean;
  venicePoolCount: number;
  copilotConnected: boolean;
  copilotUsername: string;
  firestoreRulesPresent: boolean;
  agentsCount: number;
  presetsCount: number;
  activeConnectorsCount: number;
  pwaConfigured: boolean;
  gatewayEnabled: boolean;
  gatewayCalls: number;
  timestamp: string;
}

export const SystemAuditModal: React.FC<{
  open: boolean;
  onClose: () => void;
  loading: boolean;
  error: string | null;
  report: AuditReportData | null;
}> = ({ open, onClose, loading, error, report }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-200 flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-[15px] text-gray-900">System Audit</h3>
            <p className="text-[11.5px] text-gray-500">Live runtime configuration check</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
            aria-label="Close"
          >
            {ICONS.close}
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {loading ? (
            <div className="py-10 text-center text-[12.5px] text-gray-500">Running system checks...</div>
          ) : error ? (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-[12px] text-rose-700">
              Audit error: {error}
            </div>
          ) : (
            report && (
              <>
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                  <div>
                    <div className="text-[14px] font-semibold text-gray-900">
                      {report.geminiConfigured ? "Core AI Engine Ready" : "Gemini API Key Missing"}
                    </div>
                    <div className="text-[11.5px] text-gray-500 tabular-nums">
                      Checked {new Date(report.timestamp).toLocaleTimeString()}
                    </div>
                  </div>
                  <span
                    className={`text-[11.5px] font-mono font-semibold ${
                      report.geminiConfigured ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {report.geminiConfigured ? "Online" : "Degraded"}
                  </span>
                </div>

                <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden text-[12.5px] tabular-nums">
                  {[
                    {
                      label: "Gemini SDK",
                      detail: report.geminiConfigured ? "Configured for live inference" : "GEMINI_API_KEY not set",
                      ok: report.geminiConfigured,
                    },
                    {
                      label: "Firestore Rules",
                      detail: report.firestoreRulesPresent ? "firestore.rules present" : "Not found",
                      ok: report.firestoreRulesPresent,
                    },
                    {
                      label: "Agent Roster",
                      detail: `${report.agentsCount} agents · ${report.presetsCount} presets`,
                      ok: true,
                    },
                    {
                      label: "Connectors",
                      detail: `${report.activeConnectorsCount} authenticated`,
                      ok: true,
                    },
                    {
                      label: "PWA",
                      detail: report.pwaConfigured ? "Manifest present" : "Not configured",
                      ok: report.pwaConfigured,
                    },
                    {
                      label: "Copilot Gateway",
                      detail: report.gatewayEnabled ? `Enabled (${report.gatewayCalls} calls)` : "Paused",
                      ok: report.gatewayEnabled,
                    },
                    {
                      label: "Upstream Pool",
                      detail: `${report.venicePoolCount} Venice slots · ${
                        report.copilotConnected ? `@${report.copilotUsername}` : "Copilot disconnected"
                      }`,
                      ok: report.venicePoolCount > 0 || report.copilotConnected,
                    },
                  ].map((row) => (
                    <div key={row.label} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="font-medium text-gray-900">{row.label}</span>
                      <span className={`text-[12px] ${row.ok ? "text-gray-600" : "text-amber-700"}`}>
                        {row.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )
          )}
        </div>

        <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-[12.5px] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

/* ================= FILE PREVIEW MODAL ================= */
export interface FilePreviewModalProps {
  previewFile: { path: string; content: string; ghidraResult?: string } | null;
  setPreviewFile: React.Dispatch<
    React.SetStateAction<{ path: string; content: string; ghidraResult?: string } | null>
  >;
  analysisProgress: Record<string, number>;
  setAnalysisProgress: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  notify: (msg: string) => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  previewFile,
  setPreviewFile,
  analysisProgress,
  setAnalysisProgress,
  notify,
}) => {
  if (!previewFile) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setPreviewFile(null)}
    >
      <div
        className="w-full max-w-4xl bg-slate-900 text-slate-100 rounded-2xl shadow-2xl overflow-hidden border border-slate-800 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 bg-slate-800/80 border-b border-slate-700/80 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-blue-400 font-mono text-[13px] truncate">{previewFile.path}</span>
            <span className="text-[11px] text-slate-400 font-mono shrink-0 tabular-nums">
              {(previewFile.content.length / 1024).toFixed(1)} KB
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {previewFile.path.toLowerCase().endsWith(".apk") && (
              <button
                type="button"
                disabled={!!analysisProgress[previewFile.path]}
                onClick={async () => {
                  try {
                    notify("Starting APK disassembly (Ghidra)...");
                    const { jobId } = await api.analyzeGhidra(previewFile.path);
                    setAnalysisProgress((prev) => ({ ...prev, [previewFile.path]: 1 }));

                    const poll = async () => {
                      const status = await api.getGhidraStatus(jobId);
                      if (status.status === "completed") {
                        setPreviewFile((cur) =>
                          cur ? { ...cur, ghidraResult: status.result } : cur
                        );
                        setAnalysisProgress((prev) => {
                          const next = { ...prev };
                          delete next[previewFile.path];
                          return next;
                        });
                        notify("APK Disassembly complete");
                      } else if (status.status === "failed") {
                        setAnalysisProgress((prev) => {
                          const next = { ...prev };
                          delete next[previewFile.path];
                          return next;
                        });
                        notify(`APK Disassembly failed: ${status.error}`);
                      } else {
                        setAnalysisProgress((prev) => ({
                          ...prev,
                          [previewFile.path]: status.progress,
                        }));
                        setTimeout(poll, 1000);
                      }
                    };
                    poll();
                  } catch (err: any) {
                    notify(`Failed to start disassembly: ${err.message}`);
                  }
                }}
                className={`px-2.5 py-1 text-white text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                  analysisProgress[previewFile.path]
                    ? "bg-purple-900 opacity-50 cursor-not-allowed"
                    : "bg-purple-700 hover:bg-purple-600"
                }`}
              >
                {analysisProgress[previewFile.path]
                  ? `Analyzing (${Math.round(analysisProgress[previewFile.path])}%)`
                  : "Inspect binary (Ghidra)"}
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await copyText(previewFile.content);
                notify(`Copied ${previewFile.path}`);
              }}
              className="px-2.5 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] font-medium rounded-lg transition-colors cursor-pointer"
            >
              Copy
            </button>
            <button
              type="button"
              onClick={() => setPreviewFile(null)}
              className="p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
              aria-label="Close"
            >
              {ICONS.close}
            </button>
          </div>
        </div>

        {analysisProgress[previewFile.path] && (
          <div className="h-1 bg-slate-800 w-full">
            <div
              className="h-full bg-purple-500 transition-all duration-300"
              style={{ width: `${analysisProgress[previewFile.path]}%` }}
            />
          </div>
        )}

        <div className="p-4 overflow-y-auto font-mono text-[12px] leading-relaxed text-slate-300 whitespace-pre bg-slate-950/90 select-text flex flex-col gap-4">
          {previewFile.content}
          {previewFile.ghidraResult && (
            <div className="border-t border-slate-700 pt-4 mt-2">
              <h3 className="font-bold text-purple-400 mb-2">Ghidra Decompiler Results</h3>
              <div className="whitespace-pre-wrap bg-slate-900 p-3 rounded-lg border border-slate-800 font-mono text-[11px] text-slate-400">
                {previewFile.ghidraResult}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
