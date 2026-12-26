import React from "react";
import type { User } from "firebase/auth";
import api from "../api";
import type { CopilotGatewayUIState, ModelCatalogItem } from "../data/catalog";
import { ICONS } from "../components/Icons";
import { StatusBar, SubHeader, Toggle } from "../components/CommonUI";

export interface SettingsViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  handleSignIn: () => void;
  handleSignOut: () => void;
  selfImprovementJob: any;
  selfImprovementHistory: any[];
  directImprovementRequest: string;
  setDirectImprovementRequest: (v: string) => void;
  brainstormRounds: number;
  setShowSelfImprovementModal: (v: boolean) => void;
  setSelfImprovementJob: React.Dispatch<React.SetStateAction<any>>;
  settings: Record<string, boolean>;
  setSettings: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  llmProvidersCount: number;
  modelPromptsCount?: number;
  localModelsCount?: number;
  loadedLocalModelName?: string | null;
  copilotGateway: CopilotGatewayUIState;
  setShowLlmSettings: (v: boolean) => void;
  onOpenSystemPrompts?: () => void;
  onOpenLocalModels?: () => void;
  openView: (v: string, showVault?: boolean) => void;
  engineStatus: any;
  setEngineStatus: React.Dispatch<React.SetStateAction<any>>;
  proxyUrl: string;
  setProxyUrl: (v: string) => void;
  hopping: boolean;
  setHopping: (v: boolean) => void;
  researchModel: string;
  setResearchModel: (v: string) => void;
  models: ModelCatalogItem[];
  appVersion: string;
  patchesCount: number;
  notify: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  onBack,
  onOpenSidebar,
  user,
  authReady,
  authBusy,
  handleSignIn,
  handleSignOut,
  selfImprovementJob,
  selfImprovementHistory,
  directImprovementRequest,
  setDirectImprovementRequest,
  brainstormRounds,
  setShowSelfImprovementModal,
  setSelfImprovementJob,
  settings,
  setSettings,
  llmProvidersCount,
  modelPromptsCount = 0,
  localModelsCount = 0,
  loadedLocalModelName = null,
  copilotGateway,
  setShowLlmSettings,
  onOpenSystemPrompts,
  onOpenLocalModels,
  openView,
  engineStatus,
  setEngineStatus,
  proxyUrl,
  setProxyUrl,
  hopping,
  setHopping,
  researchModel,
  setResearchModel,
  models,
  appVersion,
  patchesCount,
  notify,
}) => {
  const selfImproveStatusLabel =
    selfImprovementJob?.status === "running"
      ? `Running (${selfImprovementJob.progressPercent}%)`
      : selfImprovementJob?.qualityGateStatus === "passed" &&
        selfImprovementJob?.summary?.totalOptimizations > 0
      ? "Patch kept"
      : selfImprovementJob?.qualityGateStatus === "failed"
      ? "Not kept"
      : "Ready";

  const launchSelfImprove = async (promptText?: string) => {
    setShowSelfImprovementModal(true);
    const res = await api.startSelfImprovementMission(brainstormRounds, promptText);
    if (res?.job) setSelfImprovementJob(res.job);
  };

  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader title="Settings" onBack={onBack} onOpenSidebar={onOpenSidebar} />

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* Account & Sync */}
        <div className="rounded-xl border border-gray-200 p-3.5 flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || "User"}
                className="w-9 h-9 rounded-lg border border-gray-200 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-slate-900 text-white font-semibold text-xs flex items-center justify-center shrink-0">
                {user ? (user.displayName?.[0] || user.email?.[0] || "U").toUpperCase() : "AF"}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-gray-900 truncate">
                {user ? user.displayName || "Google Account" : "Sign in with Google"}
              </div>
              <div className="text-[11.5px] text-gray-500 truncate">
                {user ? user.email : "Sync projects & tasks via Firebase"}
              </div>
            </div>
          </div>

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              disabled={authBusy}
              className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 text-[12px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              {authBusy ? "..." : "Sign out"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy || !authReady}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              {authBusy ? "..." : "Sign in"}
            </button>
          )}
        </div>

        {/* Autonomous Self-Improvement */}
        <div className="rounded-xl border border-gray-200 p-4 space-y-3 bg-white">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[13.5px] font-semibold text-gray-900">Self-improvement</h3>
              <p className="text-[11.5px] text-gray-500 mt-0.5">
                Proposes one verified patch gated by type-check, build, and critic.
              </p>
            </div>
            <span
              className={`shrink-0 text-[11px] font-mono tabular-nums font-medium ${
                selfImprovementJob?.status === "running"
                  ? "text-blue-600"
                  : selfImprovementJob?.qualityGateStatus === "passed" &&
                    selfImprovementJob?.summary?.totalOptimizations > 0
                  ? "text-emerald-700"
                  : selfImprovementJob?.qualityGateStatus === "failed"
                  ? "text-rose-600"
                  : "text-gray-500"
              }`}
            >
              {selfImproveStatusLabel}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={directImprovementRequest}
              onChange={(e) => setDirectImprovementRequest(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && directImprovementRequest.trim()) {
                  launchSelfImprove(directImprovementRequest.trim());
                }
              }}
              placeholder="Name target file and desired change…"
              className="flex-1 min-w-0 text-[12.5px] border border-gray-200 rounded-xl px-3 py-2 text-gray-900 placeholder-gray-400 outline-none focus:border-slate-900"
            />
            <button
              type="button"
              onClick={() =>
                directImprovementRequest.trim() && launchSelfImprove(directImprovementRequest.trim())
              }
              disabled={!directImprovementRequest.trim()}
              className="py-2 px-3 bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-white font-medium text-[12px] rounded-xl transition-colors cursor-pointer shrink-0"
            >
              Run
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              "Fix drawer z-index & mobile clipping",
              "Add Dark/Light Theme toggle",
              "Add real-time CSV report exporter",
              "Finish Android APK build pipeline",
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDirectImprovementRequest(preset)}
                className="px-2 py-1 rounded-lg text-[11px] text-gray-600 hover:text-gray-900 bg-gray-50 hover:bg-gray-100 border border-gray-200 transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (selfImprovementJob?.status === "running") {
                  setShowSelfImprovementModal(true);
                } else {
                  launchSelfImprove(directImprovementRequest.trim() || undefined);
                }
              }}
              className="flex-1 py-2 px-3.5 bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium rounded-xl transition-colors cursor-pointer"
            >
              {selfImprovementJob?.status === "running"
                ? "Inspect running job"
                : "Launch self-improvement"}
            </button>
            {selfImprovementHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSelfImprovementModal(true)}
                className="py-2 px-3 border border-gray-200 hover:bg-gray-50 text-gray-700 text-[12px] font-medium rounded-xl transition-colors cursor-pointer"
              >
                History
              </button>
            )}
          </div>
        </div>

        {/* Workspace Preferences */}
        <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
          {[
            { key: "notifications", label: "Notifications", desc: "Task alerts & mentions" },
            { key: "autonomy", label: "Full-auto tasks", desc: "Run steps without confirmation" },
            { key: "streaming", label: "Streaming replies", desc: "Show tokens as they arrive" },
            { key: "sounds", label: "Sound effects", desc: "Completion chimes" },
          ].map((s) => (
            <div key={s.key} className="flex items-center gap-3 px-4 py-3">
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] font-medium text-gray-900">{s.label}</div>
                <div className="text-[11.5px] text-gray-500">{s.desc}</div>
              </div>
              <Toggle
                on={!!settings[s.key]}
                onChange={(v) => setSettings((st) => ({ ...st, [s.key]: v }))}
              />
            </div>
          ))}
        </div>

        {/* AI Engine & Gateways */}
        <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
          <div className="px-4 py-2.5 bg-gray-50/70 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
              AI Engine & API Vault
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowLlmSettings(true)}
            className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <div>
              <div className="text-[13px] font-medium text-gray-900">LLM API Keys & OAuth</div>
              <div className="text-[11px] text-gray-500 tabular-nums">
                Copilot, Venice Pool & {llmProvidersCount || 17} providers
              </div>
            </div>
            <span className="text-gray-400">{ICONS.chevronRight}</span>
          </button>

          {onOpenSystemPrompts && (
            <button
              type="button"
              onClick={onOpenSystemPrompts}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-gray-50 transition-colors cursor-pointer"
            >
              <div>
                <div className="text-[13px] font-medium text-gray-900">Model System Prompts</div>
                <div className="text-[11px] text-gray-500 tabular-nums">
                  {modelPromptsCount > 0
                    ? `${modelPromptsCount} custom · edit any connected model`
                    : "Edit instructions for any connected model or provider"}
                </div>
              </div>
              <span className="text-gray-400">{ICONS.chevronRight}</span>
            </button>
          )}

          {onOpenLocalModels && (
            <button
              type="button"
              onClick={onOpenLocalModels}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-gray-50 transition-colors cursor-pointer"
            >
              <div className="min-w-0 pr-2">
                <div className="text-[13px] font-medium text-gray-900">
                  On-Device Models (Hugging Face)
                </div>
                <div className="text-[11px] text-gray-500 truncate tabular-nums">
                  {loadedLocalModelName
                    ? `Loaded: ${loadedLocalModelName} · running in browser`
                    : localModelsCount > 0
                      ? `${localModelsCount} cached · detect hardware & run locally`
                      : "Detect device hardware & run ONNX models locally"}
                </div>
              </div>
              <span className="text-gray-400 shrink-0">{ICONS.chevronRight}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openView("gateways")}
            className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <div>
              <div className="text-[13px] font-medium text-gray-900">API Gateways</div>
              <div className="text-[11px] text-gray-500">
                OpenAI-compatible bridge ·{" "}
                <span className={copilotGateway.enabled ? "text-emerald-700" : "text-gray-500"}>
                  {copilotGateway.enabled ? "Active" : "Paused"}
                </span>
              </div>
            </div>
            <span className="text-gray-400">{ICONS.chevronRight}</span>
          </button>

          <button
            type="button"
            onClick={() => window.location.assign("/venice-wizard")}
            className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <div>
              <div className="text-[13px] font-medium text-gray-900">Venice Lane Wizard</div>
              <div className="text-[11px] text-gray-500">Guided setup for rotated inference slots</div>
            </div>
            <span className="text-gray-400">{ICONS.chevronRight}</span>
          </button>
        </div>

        {/* Proxy Pool & Identity Rotation */}
        <div className="rounded-xl border border-slate-800 p-4 space-y-3 bg-slate-950 text-white">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold">Proxy & Identity Pool</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Automatic failover to next available slot on cooldown.
              </div>
            </div>
            <span
              className={`shrink-0 text-[11px] font-mono tabular-nums ${
                (engineStatus?.ready ?? 0) > 0 ? "text-emerald-400" : "text-amber-300"
              }`}
            >
              {(engineStatus?.ready ?? 0) > 0 ? `${engineStatus.ready} ready` : "Cooling"}
            </span>
          </div>

          <div className="grid grid-cols-3 border border-slate-800 rounded-lg divide-x divide-slate-800 tabular-nums">
            <div className="p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">Ready</div>
              <div className="text-[14px] font-semibold text-emerald-300 mt-0.5">
                {engineStatus?.ready ?? "—"}
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">Cooling</div>
              <div className="text-[14px] font-semibold text-amber-300 mt-0.5">
                {engineStatus?.cooling ?? "—"}
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">Cache</div>
              <div className="text-[14px] font-semibold text-blue-300 mt-0.5">
                {engineStatus?.hitRate ?? "—"}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5 text-[10.5px] text-slate-400">
              <span className="uppercase tracking-wider font-semibold">Identities</span>
              <span className="font-mono text-slate-500">{engineStatus?.freeModel || "free lane"}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 tabular-nums">
              {(engineStatus?.proxyPool || []).map((node: any, i: number) => {
                const on = node.status === "active";
                const current = node.id === engineStatus?.activeIdentityId;
                return (
                  <div
                    key={node.id}
                    title={`${node.id} · ${on ? "ready" : "cooling"} · ${node.ok || 0} ok`}
                    className={`rounded-lg px-1.5 py-1.5 text-center border ${
                      current
                        ? "border-blue-400 bg-blue-500/20"
                        : on
                        ? "border-emerald-500/30 bg-emerald-500/10"
                        : "border-amber-500/20 bg-amber-500/10"
                    }`}
                  >
                    <div
                      className={`text-[10px] font-mono font-semibold ${
                        current ? "text-blue-200" : on ? "text-emerald-200" : "text-amber-200"
                      }`}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </div>
                    <div className="text-[9px] text-slate-400">{on ? "ready" : "cool"}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10.5px] text-slate-400">
              <span className="uppercase tracking-wider font-semibold">Proxies</span>
              <span className="font-mono tabular-nums">{engineStatus?.proxyReady ?? 0} live</span>
            </div>

            {(engineStatus?.proxies || []).length === 0 ? (
              <div className="text-[11px] text-slate-500">
                No custom proxies configured. Direct identities remain active.
              </div>
            ) : (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg overflow-hidden">
                {(engineStatus?.proxies || []).map((node: any) => (
                  <div
                    key={node.id}
                    className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-mono"
                  >
                    <span className="text-slate-200 truncate">{node.name}</span>
                    <span className={node.status === "active" ? "text-emerald-300" : "text-amber-300"}>
                      {node.id === engineStatus?.activeProxy
                        ? "in use"
                        : node.status === "active"
                        ? "ready"
                        : "cooling"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <form
              className="flex gap-1.5"
              onSubmit={async (e) => {
                e.preventDefault();
                const url = proxyUrl.trim();
                if (!url) return;
                const res = await api.addProxy(url);
                if (!res?.success) {
                  notify(res?.message || "Proxy was not added");
                  return;
                }
                setProxyUrl("");
                const st = await api.getEngineStatus();
                if (st) setEngineStatus(st);
                notify("Proxy added to rotation");
              }}
            >
              <input
                value={proxyUrl}
                onChange={(e) => setProxyUrl(e.target.value)}
                placeholder="socks5://host:port"
                className="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-[11px] font-mono text-slate-100 outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                className="px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-white cursor-pointer"
              >
                Add
              </button>
            </form>
          </div>

          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800">
            <span className="text-slate-400">Active egress</span>
            <span className="font-mono text-blue-300 truncate max-w-[60%]">
              {engineStatus?.activeIdentityId || "—"}
            </span>
          </div>

          <button
            type="button"
            disabled={hopping}
            onClick={async () => {
              setHopping(true);
              const res = await api.rotateIdentity();
              const st = await api.getEngineStatus();
              if (st) setEngineStatus(st);
              setHopping(false);
              if (res?.success === false) {
                notify("Pool did not respond to rotation");
              } else {
                notify(
                  `Switched to ${
                    res?.activeProxy ||
                    res?.activeIdentityId ||
                    st?.activeProxy ||
                    st?.activeIdentityId ||
                    "next slot"
                  }`
                );
              }
            }}
            className="w-full py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-[12px] rounded-lg transition-colors cursor-pointer"
          >
            {hopping
              ? "Rotating…"
              : engineStatus?.proxies?.length
              ? "Rotate proxy"
              : "Hop identity"}
          </button>
        </div>

        {/* Default Model */}
        <div className="rounded-xl border border-gray-200 px-4 py-3 bg-white">
          <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-2">
            Default model
          </div>
          <select
            value={researchModel}
            onChange={(e) => setResearchModel(e.target.value)}
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] text-gray-900 bg-white outline-none focus:border-slate-900"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {m.provider}
              </option>
            ))}
          </select>
        </div>

        <div className="text-center text-[11px] text-gray-400 pt-1 pb-2 tabular-nums">
          AgentForge {appVersion} · {patchesCount} patches recorded
        </div>
      </div>
    </div>
  );
};
