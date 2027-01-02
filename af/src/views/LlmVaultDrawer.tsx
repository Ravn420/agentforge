import React, { useEffect, useRef, useState } from "react";
import type { CopilotAuthState, VenicePoolState } from "../data/catalog";
import { ICONS } from "../components/Icons";
import { StatusBar, SubHeader } from "../components/CommonUI";
import { copyText } from "../utils/clipboard";
import { api } from "../api";
import {
  clearAgentRouterBrowserCache,
  DEFAULT_AGENTROUTER_MODELS,
} from "../utils/agentRouterClient";
import {
  getProviderScopeId,
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";
import { ManusPoolSection } from "../components/ManusPoolSection";

const AGENTROUTER_CF_WORKER_SNIPPET = `export default {
  async fetch(request) {
    const reqHeaders = request.headers.get("Access-Control-Request-Headers");
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Private-Network": "true",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": reqHeaders || "Content-Type, Authorization, x-api-key, anthropic-version, x-app, originator, anthropic-dangerous-direct-browser-access",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const url = new URL(request.url);
      const isClaude = url.pathname.includes("/messages");
      const headers = new Headers();
      for (const key of ["content-type", "accept", "authorization", "x-api-key", "anthropic-version"]) {
        const val = request.headers.get(key);
        if (val) headers.set(key, val);
      }
      headers.set("User-Agent", isClaude ? "claude-cli/2.1.0 (external, cli)" : "codex_cli_rs/0.1.0");
      if (isClaude) headers.set("x-app", "cli");
      else headers.set("originator", "codex_cli_rs");
      const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.text();
      const res = await fetch("https://agentrouter.org" + url.pathname + url.search, {
        method: request.method,
        headers,
        body,
        redirect: "follow",
      });
      const out = new Response(res.body, res);
      Object.entries(cors).forEach(([k, v]) => out.headers.set(k, v));
      return out;
    } catch (err) {
      return new Response(JSON.stringify({ error: { message: err?.message || "Relay upstream failed" } }), {
        status: 502,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
  },
};`;

export interface LlmVaultDrawerProps {
  onClose: () => void;
  onOpenSidebar: () => void;
  copilotAuth: CopilotAuthState;
  setCopilotAuth: React.Dispatch<React.SetStateAction<CopilotAuthState>>;
  handleStartCopilotDeviceFlow: () => void;
  handleVerifyCopilotDeviceFlow: () => void;
  handleVerifyCopilotToken: (token: string) => void;
  handleDisconnectCopilot: () => void;
  venicePool: VenicePoolState;
  setVenicePool: React.Dispatch<React.SetStateAction<VenicePoolState>>;
  handleFillVeniceRoster: () => void;
  handleProvisionVeniceAccount: () => void;
  handleAddCustomVeniceAccount: () => void;
  handleDeleteVeniceAccount: (id: string) => void;
  handleRotateVeniceAccount: () => void;
  handleClearVeniceCooldowns: () => void;
  handleTestVeniceCompletion: () => void;
  llmProviders: any[];
  llmKeys: Record<string, string>;
  setLlmKeys: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  llmTestStatus: Record<
    string,
    {
      testing?: boolean;
      success?: boolean;
      modelCount?: number;
      sampleModels?: string[];
      liveModels?: string[];
      message?: string;
      wafChallengeUrl?: string;
      requiresCliProxy?: boolean;
    }
  >;
  showLlmKey: Record<string, boolean>;
  setShowLlmKey: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  handleTestLlmProvider: (providerId: string) => void;
  onClearLlmKey?: (providerId: string) => void;
  onRemoveCustomProvider?: (providerId: string) => void;
  modelSystemPrompts?: ModelSystemPromptMap;
  onEditSystemPrompt?: (modelId: string, label?: string) => void;
  onNotify?: (msg: string) => void;
  onProvidersRefresh?: () => void;
}

export const LlmVaultDrawer: React.FC<LlmVaultDrawerProps> = ({
  onClose,
  onOpenSidebar,
  copilotAuth,
  setCopilotAuth,
  handleStartCopilotDeviceFlow,
  handleVerifyCopilotDeviceFlow,
  handleVerifyCopilotToken,
  handleDisconnectCopilot,
  venicePool,
  setVenicePool,
  handleFillVeniceRoster,
  handleProvisionVeniceAccount,
  handleAddCustomVeniceAccount,
  handleDeleteVeniceAccount,
  handleRotateVeniceAccount,
  handleClearVeniceCooldowns,
  handleTestVeniceCompletion,
  llmProviders,
  llmKeys,
  setLlmKeys,
  llmTestStatus,
  showLlmKey,
  setShowLlmKey,
  handleTestLlmProvider,
  onClearLlmKey,
  onRemoveCustomProvider,
  modelSystemPrompts = {},
  onEditSystemPrompt,
  onNotify,
  onProvidersRefresh,
}) => {
  const [showRelayGuide, setShowRelayGuide] = useState(false);
  const [relayGuideTab, setRelayGuideTab] = useState<"local" | "worker">(() =>
    /^(?:https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i.test(
      (llmKeys.agentrouter_base_url || "").trim()
    )
      ? "local"
      : "worker"
  );
  const [copiedCommandKey, setCopiedCommandKey] = useState<string | null>(null);
  const [showArTester, setShowArTester] = useState(false);
  const [arTestModel, setArTestModel] = useState("agentrouter:claude-sonnet-4-5-20250929");
  const [arTestPrompt, setArTestPrompt] = useState("Reply with OK and identify your model.");
  const [arTestingSingle, setArTestingSingle] = useState(false);
  const [arTestingAll, setArTestingAll] = useState(false);
  const [arSingleResult, setArSingleResult] = useState<{
    success: boolean;
    model: string;
    modelUsed?: string;
    protocol?: string;
    via?: string;
    latencyMs?: number;
    text?: string;
    error?: string;
  } | null>(null);
  const [arBatchResults, setArBatchResults] = useState<
    Array<{
      model: string;
      status: "pending" | "running" | "ok" | "error";
      protocol?: string;
      via?: string;
      latencyMs?: number;
      text?: string;
      error?: string;
    }>
  >([]);
  const arRequiresProxy = Boolean(llmTestStatus.agentrouter?.requiresCliProxy);
  const isLoopbackRelayInput = /^(?:https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i.test(
    (llmKeys.agentrouter_base_url || "").trim()
  );

  const prevArTestingRef = useRef(false);

  useEffect(() => {
    const isTesting = Boolean(llmTestStatus.agentrouter?.testing);
    if (arRequiresProxy && (!isTesting || prevArTestingRef.current)) {
      setShowRelayGuide(true);
      setRelayGuideTab(isLoopbackRelayInput ? "local" : "worker");
    }
    prevArTestingRef.current = isTesting;
  }, [arRequiresProxy, isLoopbackRelayInput, llmTestStatus.agentrouter?.testing]);

  useEffect(() => {
    if (llmTestStatus.agentrouter?.success) {
      setShowArTester(true);
      setShowRelayGuide(false);
    }
  }, [llmTestStatus.agentrouter?.success]);

  const handleCopyRelayCommand = async (key: string, text: string) => {
    await copyText(text);
    setCopiedCommandKey(key);
    setTimeout(() => setCopiedCommandKey((prev) => (prev === key ? null : prev)), 2200);
  };

  const handleTestSingleArModel = async () => {
    const apiKey = (llmKeys.agentrouter || "").trim();
    const customBaseUrl = (llmKeys.agentrouter_base_url || "").trim();
    const resolved = resolveEffectiveSystemPrompt(arTestModel, modelSystemPrompts);
    setArTestingSingle(true);
    try {
      const res = await api.testAgentRouterModel({
        model: arTestModel,
        prompt: arTestPrompt,
        apiKey,
        customBaseUrl,
        systemPrompt: resolved.hasCustom ? resolved.prompt : undefined,
      });
      setArSingleResult(res);
    } finally {
      setArTestingSingle(false);
    }
  };

  const handleTestAllArModels = async (modelsToTest: string[]) => {
    const apiKey = (llmKeys.agentrouter || "").trim();
    const customBaseUrl = (llmKeys.agentrouter_base_url || "").trim();
    const uniqueModels = Array.from(new Set(modelsToTest)).filter(Boolean);
    if (uniqueModels.length === 0) return;

    setArTestingAll(true);
    setArBatchResults(uniqueModels.map((model) => ({ model, status: "pending" })));

    try {
      for (const model of uniqueModels) {
        setArBatchResults((prev) =>
          prev.map((row) => (row.model === model ? { ...row, status: "running" } : row))
        );
        const resolved = resolveEffectiveSystemPrompt(model, modelSystemPrompts);
        const res = await api.testAgentRouterModel({
          model,
          prompt: arTestPrompt,
          apiKey,
          customBaseUrl,
          systemPrompt: resolved.hasCustom ? resolved.prompt : undefined,
        });
        setArBatchResults((prev) =>
          prev.map((row) =>
            row.model === model
              ? {
                  model,
                  status: res.success ? "ok" : "error",
                  protocol: res.protocol,
                  via: res.via,
                  latencyMs: res.latencyMs,
                  text: res.text,
                  error: res.error,
                }
              : row
          )
        );
      }
    } finally {
      setArTestingAll(false);
    }
  };

  const hostedProviders = llmProviders.filter(
    (p) =>
      p.id !== "githubcopilot" &&
      p.authType !== "device_oauth" &&
      p.id !== "manus" &&
      p.authType !== "multi_key_pool"
  );

  return (
    <div className="absolute inset-0 z-[20] bg-white flex flex-col">
      <StatusBar />
      <SubHeader title="LLM Vault & API Keys" onBack={onClose} onOpenSidebar={onOpenSidebar} />

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* GitHub Copilot Section */}
        <section className="rounded-xl border border-gray-200 p-4 space-y-3 bg-white">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[14px] font-semibold text-gray-900">GitHub Copilot</div>
              <div className="text-[11.5px] text-gray-500">OAuth device flow or personal token</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onEditSystemPrompt && (() => {
                const scopeId = getProviderScopeId("githubcopilot");
                const hasCustom = Boolean(
                  modelSystemPrompts[scopeId]?.enabled &&
                  modelSystemPrompts[scopeId]?.systemPrompt.trim()
                );
                return (
                  <button
                    type="button"
                    onClick={() =>
                      onEditSystemPrompt(scopeId, "GitHub Copilot (All models)")
                    }
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-medium transition-colors cursor-pointer ${
                      hasCustom
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-gray-200 bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                    }`}
                  >
                    {hasCustom ? "Prompt ●" : "System Prompt"}
                  </button>
                );
              })()}
              <span
                className={`text-[11px] font-mono font-medium ${
                  copilotAuth.connected ? "text-emerald-700" : "text-gray-400"
                }`}
              >
                {copilotAuth.connected ? "Connected" : "Disconnected"}
              </span>
            </div>
          </div>

          {copilotAuth.connected ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border border-gray-200 rounded-xl px-3 py-2.5 bg-gray-50/70">
                <div>
                  <div className="text-[13px] font-semibold text-gray-900">@{copilotAuth.username}</div>
                  <div className="text-[11px] text-gray-500">{copilotAuth.plan || "Copilot access"}</div>
                </div>
                <button
                  type="button"
                  onClick={handleDisconnectCopilot}
                  className="text-[11.5px] text-rose-600 font-medium hover:underline cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
              <div className="text-[11.5px] text-gray-500 tabular-nums">
                {copilotAuth.modelCount || 0} Copilot models verified and routed.
              </div>
            </div>
          ) : copilotAuth.stage === "awaiting_auth" ? (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 text-center space-y-3">
              <div className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider">
                Device Authorization
              </div>
              <div className="flex items-center justify-center gap-2">
                {(copilotAuth.userCode?.includes("-")
                  ? copilotAuth.userCode.split("-")
                  : [copilotAuth.userCode || "...."]
                ).map((part: string, i: number) => (
                  <div
                    key={i}
                    className="bg-white border border-blue-200 rounded-lg px-3 py-1.5 font-mono text-[18px] font-bold text-blue-700"
                  >
                    {part}
                  </div>
                ))}
              </div>
              <p className="text-[12px] text-blue-900">
                Authorize at{" "}
                <a
                  href={copilotAuth.verificationUri}
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold"
                >
                  github.com/login/device
                </a>
              </p>
              <button
                type="button"
                onClick={handleVerifyCopilotDeviceFlow}
                disabled={copilotAuth.checking}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white rounded-xl py-2 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {copilotAuth.checking ? "Checking..." : "Verify authorization"}
              </button>
              <div className="text-[11px] text-blue-600 font-mono">Polling every 5s…</div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleStartCopilotDeviceFlow}
                disabled={copilotAuth.checking}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white rounded-xl py-2.5 text-[12.5px] font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {copilotAuth.checking ? "Starting flow..." : "Connect with GitHub Device Flow"}
              </button>

              <button
                type="button"
                onClick={() =>
                  setCopilotAuth((s) => ({ ...s, manualTokenOpen: !s.manualTokenOpen }))
                }
                className="w-full py-1.5 text-[11.5px] font-medium text-gray-500 hover:text-gray-900 cursor-pointer"
              >
                {copilotAuth.manualTokenOpen ? "Hide manual token input" : "Enter GitHub token manually"}
              </button>

              {copilotAuth.manualTokenOpen && (
                <div className="space-y-2 pt-1">
                  <input
                    type="password"
                    value={copilotAuth.manualToken || ""}
                    onChange={(e) =>
                      setCopilotAuth((s) => ({ ...s, manualToken: e.target.value }))
                    }
                    placeholder="gho_... or ghp_..."
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-[12px] font-mono outline-none focus:border-slate-900 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleVerifyCopilotToken(copilotAuth.manualToken || "")}
                    disabled={copilotAuth.checking || !copilotAuth.manualToken}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white rounded-xl py-2 text-[12px] font-medium transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Authenticate token
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Venice.ai Rotating Pool Section */}
        <section className="rounded-xl border border-gray-200 p-4 space-y-3.5 bg-white">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[14px] font-semibold text-gray-900">Venice.ai Identity Pool</div>
              <div className="text-[11.5px] text-gray-500">
                Auto-rotating pool for private completions
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onEditSystemPrompt && (() => {
                const scopeId = getProviderScopeId("venice");
                const hasCustom = Boolean(
                  modelSystemPrompts[scopeId]?.enabled &&
                  modelSystemPrompts[scopeId]?.systemPrompt.trim()
                );
                return (
                  <button
                    type="button"
                    onClick={() =>
                      onEditSystemPrompt(scopeId, "Venice.ai (All models)")
                    }
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-medium transition-colors cursor-pointer ${
                      hasCustom
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-gray-200 bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                    }`}
                  >
                    {hasCustom ? "Prompt ●" : "Prompt"}
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={handleFillVeniceRoster}
                disabled={venicePool.loading}
                className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-800 text-[11.5px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                Refresh slots
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 border border-gray-200 rounded-xl divide-x divide-gray-200 text-center tabular-nums">
            <div className="py-2 px-1">
              <div className="text-[10px] font-medium text-gray-500 uppercase">Slots</div>
              <div className="text-[14px] font-semibold text-gray-900 mt-0.5">
                {venicePool.totalAccounts}
              </div>
            </div>
            <div className="py-2 px-1">
              <div className="text-[10px] font-medium text-gray-500 uppercase">Ready / Cool</div>
              <div className="text-[14px] font-semibold text-gray-900 mt-0.5">
                <span className="text-emerald-700">{venicePool.activeCount}</span>
                <span className="text-gray-300 mx-1">/</span>
                <span className="text-amber-600">{venicePool.coolingCount}</span>
              </div>
            </div>
            <div className="py-2 px-1">
              <div className="text-[10px] font-medium text-gray-500 uppercase">Served</div>
              <div className="text-[14px] font-semibold text-gray-900 mt-0.5">
                {venicePool.totalCompletions}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={handleProvisionVeniceAccount}
              disabled={venicePool.loading}
              className="flex-1 min-w-[100px] bg-slate-900 hover:bg-slate-800 text-white rounded-xl py-2 px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {venicePool.loading ? "Working..." : "Spin up slot"}
            </button>
            <button
              type="button"
              onClick={() =>
                setVenicePool((s) => ({ ...s, showAddCustomModal: !s.showAddCustomModal }))
              }
              className="border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 rounded-xl py-2 px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer"
            >
              + Custom key
            </button>
            <button
              type="button"
              onClick={handleRotateVeniceAccount}
              disabled={venicePool.loading}
              className="border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 rounded-xl py-2 px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              Rotate
            </button>
            <button
              type="button"
              onClick={handleClearVeniceCooldowns}
              disabled={venicePool.loading}
              className="border border-gray-200 bg-white hover:bg-amber-50 text-amber-700 rounded-xl py-2 px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              Reset cooldowns
            </button>
          </div>

          {venicePool.showAddCustomModal && (
            <div className="p-3 rounded-xl border border-gray-200 bg-gray-50 space-y-2">
              <div className="text-[12px] font-semibold text-gray-900">
                Add Venice API Key to Roster
              </div>
              <input
                type="text"
                value={venicePool.customName || ""}
                onChange={(e) => setVenicePool((s) => ({ ...s, customName: e.target.value }))}
                placeholder="Label (e.g. Venice Pro #1)"
                className="w-full bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-[12px] outline-none focus:border-slate-900"
              />
              <input
                type="password"
                value={venicePool.customToken || ""}
                onChange={(e) => setVenicePool((s) => ({ ...s, customToken: e.target.value }))}
                placeholder="Venice API Key (vnc_...)"
                className="w-full bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-[12px] font-mono outline-none focus:border-slate-900"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setVenicePool((s) => ({ ...s, showAddCustomModal: false }))}
                  className="px-3 py-1 text-[11.5px] text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAddCustomVeniceAccount}
                  disabled={!venicePool.customToken?.trim()}
                  className="px-3 py-1 text-[11.5px] font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Add key
                </button>
              </div>
            </div>
          )}

          {venicePool.activeAccount && (
            <div className="rounded-xl border border-gray-200 px-3 py-2 flex items-center justify-between gap-2 text-[11.5px] bg-gray-50/70">
              <div className="min-w-0 truncate">
                <span className="text-gray-500 mr-1.5">Active:</span>
                <span className="font-mono font-medium text-gray-900">
                  {venicePool.activeAccount.name || venicePool.activeAccount.id}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setVenicePool((s) => ({ ...s, showSwapLogs: !s.showSwapLogs }))
                  }
                  className="text-gray-700 hover:text-gray-950 font-medium cursor-pointer tabular-nums"
                >
                  {venicePool.showSwapLogs
                    ? "Hide logs"
                    : `Logs (${venicePool.swapLogs?.length || 0})`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setVenicePool((s) => ({ ...s, showAccounts: !s.showAccounts }))
                  }
                  className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer tabular-nums"
                >
                  {venicePool.showAccounts
                    ? "Hide slots"
                    : `Slots (${venicePool.totalAccounts})`}
                </button>
              </div>
            </div>
          )}

          {venicePool.showSwapLogs && (
            <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 space-y-1.5 text-[11px] font-mono text-slate-300 max-h-[150px] overflow-y-auto">
              {(venicePool.swapLogs || []).length === 0 ? (
                <div className="text-slate-500 text-center py-2">No swaps recorded yet.</div>
              ) : (
                (venicePool.swapLogs || []).map((log: any) => (
                  <div key={log.id} className="border-b border-slate-800 pb-1.5 last:border-0">
                    <div className="flex items-center justify-between text-emerald-400">
                      <span>
                        {log.fromAccount} → {log.toAccount}
                      </span>
                      <span className="text-[10px] text-slate-500 tabular-nums">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {log.reason} ({log.model})
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {venicePool.showAccounts && (
            <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 max-h-[220px] overflow-y-auto">
              {(venicePool.pool || []).map((acc: any, idx: number) => {
                const isActiveSlot = venicePool.activeAccount?.id === acc.id;
                return (
                  <div
                    key={acc.id}
                    className={`px-3 py-2 flex items-center justify-between text-[11.5px] ${
                      isActiveSlot ? "bg-blue-50/60" : "bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10.5px] text-gray-400 tabular-nums">
                        #{String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="font-medium text-gray-900 truncate">{acc.name}</span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                      <span className="text-[10.5px] text-gray-500 font-mono">
                        {acc.completionsCount || 0} reqs
                      </span>
                      <span
                        className={`text-[10.5px] font-mono ${
                          acc.status === "active" ? "text-emerald-700" : "text-amber-600"
                        }`}
                      >
                        {acc.status === "active" ? "Active" : "Cooling"}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteVeniceAccount(acc.id)}
                        className="text-gray-400 hover:text-rose-600 p-0.5 cursor-pointer"
                        aria-label={`Remove slot ${acc.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Completions Tester */}
          <div className="border border-gray-200 rounded-xl p-3 space-y-2.5 bg-gray-50/50">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12px] font-semibold text-gray-900">Completions Tester</div>
              {onEditSystemPrompt && (() => {
                const targetModel = venicePool.testModel || "venice-llama-3.3-70b";
                const eff = resolveEffectiveSystemPrompt(targetModel, modelSystemPrompts);
                return (
                  <button
                    type="button"
                    onClick={() => onEditSystemPrompt(targetModel, targetModel)}
                    className={`text-[10.5px] font-medium cursor-pointer hover:underline ${
                      eff.hasCustom ? "text-emerald-700" : "text-gray-500 hover:text-gray-900"
                    }`}
                  >
                    {eff.hasCustom ? "Edit prompt ●" : "Edit prompt"}
                  </button>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={venicePool.testModel || "venice-llama-3.3-70b"}
                onChange={(e) => setVenicePool((s) => ({ ...s, testModel: e.target.value }))}
                className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-[11.5px] font-mono outline-none focus:border-slate-900"
              >
                <option value="venice-llama-3.3-70b">llama-3.3-70b</option>
                <option value="venice-deepseek-r1">deepseek-r1</option>
                <option value="venice-deepseek-v3">deepseek-v3</option>
                <option value="venice-qwen-2.5-coder-32b">qwen-2.5-coder-32b</option>
                <option value="venice-qwen-2.5-72b">qwen-2.5-72b</option>
                <option value="venice-dolphin-3.0">dolphin-3.0</option>
                <option value="venice-hermes-3-8b">hermes-3-8b</option>
                <option value="venice-mistral-small-3">mistral-small-3</option>
                <option value="venice-mistral-nemo">mistral-nemo</option>
                <option value="venice-llama-3.2-3b">llama-3.2-3b</option>
                <option value="venice-uncensored">venice-uncensored</option>
                <option value="venice-flux-dev">flux-dev</option>
                <option value="venice-flux-schnell">flux-schnell</option>
                <option value="venice-sdxl-turbo">sdxl-turbo</option>
              </select>

              <input
                type="text"
                value={venicePool.testPrompt || ""}
                onChange={(e) => setVenicePool((s) => ({ ...s, testPrompt: e.target.value }))}
                placeholder="Test prompt…"
                className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-[11.5px] outline-none focus:border-slate-900"
              />
            </div>

            <button
              type="button"
              onClick={handleTestVeniceCompletion}
              disabled={venicePool.testing || !venicePool.testPrompt?.trim()}
              className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-[12px] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {venicePool.testing ? "Testing completion..." : "Test Venice Completion"}
            </button>

            {venicePool.testResult && (
              <div className="bg-slate-950 text-slate-100 rounded-xl p-3 space-y-1.5 font-mono text-[11px]">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1 text-[10.5px] tabular-nums">
                  <span className="text-emerald-400">
                    {venicePool.testResult.accountUsed?.name || "Active Slot"}
                  </span>
                  <span className="text-slate-400">{venicePool.testResult.latencyMs ?? 0}ms</span>
                </div>
                <pre className="text-slate-200 whitespace-pre-wrap max-h-36 overflow-y-auto text-[11px]">
                  {venicePool.testResult.text || JSON.stringify(venicePool.testResult, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </section>

        {/* Manus AI Multi-Account Pool Section */}
        <ManusPoolSection
          modelSystemPrompts={modelSystemPrompts}
          onEditSystemPrompt={onEditSystemPrompt}
          onNotify={onNotify}
          onProvidersRefresh={onProvidersRefresh}
        />

        {/* Hosted API Providers Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
              Hosted API Providers
            </h3>
            <span className="text-[11px] text-gray-400 tabular-nums">
              {hostedProviders.length} providers
            </span>
          </div>

          <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
            {hostedProviders.map((p) => {
              const revealed = !!showLlmKey[p.id];
              const status = llmTestStatus[p.id];
              const arRelayVal = llmKeys.agentrouter_base_url || "";
              return (
                <div key={p.id} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[15px] shrink-0">{p.icon || "🤖"}</span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[13px] font-semibold text-gray-900 truncate">
                            {p.name}
                          </span>
                          {p.isCustom && (
                            <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500 tabular-nums truncate">
                          {p.badge || p.desc || "Hosted"} · {p.sampleModels?.length || p.modelCount || 0} models
                          {p.isCustom && p.customBaseUrl && (
                            <span className="font-mono text-[10px] text-gray-400"> · {p.customBaseUrl}</span>
                          )}
                          {p.docsUrl && (
                            <>
                              {" · "}
                              <a
                                href={p.docsUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 hover:underline"
                              >
                                Get token
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {p.isCustom && onRemoveCustomProvider && (
                        <button
                          type="button"
                          onClick={() => onRemoveCustomProvider(p.id)}
                          className="px-2 py-0.5 rounded-lg border border-rose-200 bg-white text-[10.5px] font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      {onEditSystemPrompt && (() => {
                        const scopeId = getProviderScopeId(p.id);
                        const hasCustom = Boolean(
                          modelSystemPrompts[scopeId]?.enabled &&
                          modelSystemPrompts[scopeId]?.systemPrompt.trim()
                        );
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              onEditSystemPrompt(scopeId, `${p.name} (All models)`)
                            }
                            className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-medium transition-colors cursor-pointer ${
                              hasCustom
                                ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                : "border-gray-200 bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                            }`}
                          >
                            {hasCustom ? "Prompt ●" : "Prompt"}
                          </button>
                        );
                      })()}
                      {status?.success && (
                        <span className="text-[11px] font-mono text-emerald-700 shrink-0">
                          Verified
                        </span>
                      )}
                      {!status?.success && p.hasKey && (
                        <span className="text-[11px] font-mono text-emerald-600 shrink-0">
                          Key set
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <div className="flex-1 relative flex items-center">
                      <input
                        type={revealed ? "text" : "password"}
                        value={llmKeys[p.id] || ""}
                        onChange={(e) => setLlmKeys((k) => ({ ...k, [p.id]: e.target.value }))}
                        placeholder={p.id === "agentrouter" ? "sk-..." : `${p.name} API key…`}
                        className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-3 pr-16 py-2 text-[12px] font-mono outline-none focus:border-slate-900 focus:bg-white transition-colors"
                      />
                      <div className="absolute right-2 flex items-center gap-1">
                        {llmKeys[p.id] && (
                          <button
                            type="button"
                            onClick={() =>
                              setShowLlmKey((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                            }
                            className="px-1.5 py-0.5 text-[10.5px] text-gray-500 hover:text-gray-900 cursor-pointer"
                          >
                            {revealed ? "Hide" : "Show"}
                          </button>
                        )}
                        {llmKeys[p.id] && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = { ...llmKeys };
                              delete next[p.id];
                              setLlmKeys(next);
                              try {
                                localStorage.setItem("af_llm_apikeys", JSON.stringify(next));
                              } catch {}
                              onClearLlmKey?.(p.id);
                            }}
                            className="p-0.5 text-gray-400 hover:text-rose-600 cursor-pointer"
                            aria-label={`Clear ${p.name} key`}
                          >
                            {ICONS.close}
                          </button>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTestLlmProvider(p.id)}
                      disabled={status?.testing}
                      className="px-3.5 rounded-xl text-[12px] font-medium bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-white transition-colors cursor-pointer shrink-0"
                    >
                      {status?.testing ? "..." : "Verify"}
                    </button>
                  </div>

                  {p.id === "agentrouter" && (() => {
                    const arModelsList = Array.from(
                      new Set([
                        ...(status?.sampleModels || []),
                        ...(Array.isArray(p.sampleModels) ? p.sampleModels : []),
                        ...DEFAULT_AGENTROUTER_MODELS,
                      ])
                    ).filter(Boolean);
                    const batchPassed = arBatchResults.filter((r) => r.status === "ok").length;
                    const batchFinished = arBatchResults.filter(
                      (r) => r.status === "ok" || r.status === "error"
                    ).length;

                    return (
                      <div className="space-y-1.5">
                        <input
                          type="url"
                          value={arRelayVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLlmKeys((k) => ({ ...k, agentrouter_base_url: val }));
                            try {
                              if (val.trim()) {
                                localStorage.setItem("af_agentrouter_base_url", val.trim());
                              } else {
                                localStorage.removeItem("af_agentrouter_base_url");
                              }
                            } catch {}
                          }}
                          placeholder="CLI relay URL (e.g. http://localhost:8787 or https://...workers.dev)"
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5 text-[11px] font-mono outline-none focus:border-slate-900 focus:bg-white transition-colors text-gray-700"
                        />
                        <div className="flex items-center justify-between flex-wrap gap-2 px-0.5">
                          <div className="flex items-center gap-3 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                if (!showRelayGuide && isLoopbackRelayInput) {
                                  setRelayGuideTab("local");
                                }
                                setShowRelayGuide((v) => !v);
                              }}
                              className="text-left text-[11px] text-blue-600 hover:underline font-medium cursor-pointer"
                            >
                              {showRelayGuide
                                ? "Hide CLI relay guide"
                                : "Need a CLI relay? Local tunnel or Cloudflare Worker"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowArTester((v) => !v)}
                              className="text-left text-[11px] text-slate-700 hover:text-slate-950 hover:underline font-medium cursor-pointer"
                            >
                              {showArTester ? "Hide response tester" : "Test model responses"}
                            </button>
                          </div>
                          {arRelayVal.trim() && (
                            <button
                              type="button"
                              onClick={() => {
                                setLlmKeys((k) => ({ ...k, agentrouter_base_url: "" }));
                                clearAgentRouterBrowserCache();
                                try {
                                  localStorage.removeItem("af_agentrouter_base_url");
                                } catch {}
                                const currentKey = (llmKeys.agentrouter || "").trim();
                                if (currentKey) {
                                  api.syncLlmProviderKey("agentrouter", currentKey, "");
                                }
                              }}
                              className="text-[10.5px] text-gray-500 hover:text-gray-800 cursor-pointer"
                            >
                              Reset URL
                            </button>
                          )}
                        </div>
                        {status?.message && (
                          <div
                            className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                              status.success
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}
                          >
                            <span>{status.message}</span>
                            {status.wafChallengeUrl && (
                              <a
                                href={status.wafChallengeUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="ml-1.5 underline font-semibold whitespace-nowrap"
                              >
                                Open agentrouter.org ↗
                              </a>
                            )}
                            {!status.wafChallengeUrl &&
                              !status.success &&
                              /agentrouter\.org\/console\/token/i.test(status.message) && (
                                <a
                                  href="https://agentrouter.org/console/token"
                                  target="_blank"
                                  rel="noreferrer"
                                  className="ml-1.5 underline font-semibold whitespace-nowrap"
                                >
                                  Open Token Console ↗
                                </a>
                              )}
                          </div>
                        )}
                        {showRelayGuide && (() => {
                          const portMatch = arRelayVal.trim().match(/:(\d{2,5})(?:\/|$)/);
                          const localPort = portMatch ? portMatch[1] : "8787";
                          const bridgePort = localPort === "8788" ? "8789" : "8788";
                          const cloudflaredTermuxCmd = `pkg install tur-repo -y && pkg install cloudflared -y && cloudflared tunnel --url http://127.0.0.1:${localPort}`;
                          const localtunnelCmd = `npx -y localtunnel --port ${localPort}`;
                          const pinggyCmd = `ssh -p 443 -o StrictHostKeyChecking=no -R0:127.0.0.1:${localPort} qr@free.pinggy.io`;
                          const localhostRunCmd = `ssh -o StrictHostKeyChecking=no -R 80:127.0.0.1:${localPort} nokey@localhost.run`;
                          const corsBridgeCmd = `node -e 'require("http").createServer(async(q,s)=>{const h={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Private-Network":"true","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":q.headers["access-control-request-headers"]||"Content-Type,Authorization,x-api-key,anthropic-version"};if(q.method==="OPTIONS"){s.writeHead(204,h);return s.end()}try{const b=q.method==="GET"||q.method==="HEAD"?undefined:await new Promise(r=>{const c=[];q.on("data",d=>c.push(d));q.on("end",()=>r(Buffer.concat(c)))});const{host,"accept-encoding":_ae,...qh}=q.headers;const r=await fetch("http://127.0.0.1:${localPort}"+q.url,{method:q.method,headers:qh,body:b});const rh=Object.fromEntries([...r.headers].filter(([k])=>!/^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k)));s.writeHead(r.status,{...rh,...h});s.end(Buffer.from(await r.arrayBuffer()))}catch(e){s.writeHead(502,{...h,"Content-Type":"application/json"});s.end(JSON.stringify({error:String(e.message||e)}))}}).listen(${bridgePort},"127.0.0.1",()=>console.log("CORS+PNA relay ready: http://127.0.0.1:${bridgePort}"))'`;
                          const isEmbeddedIframe =
                            typeof window !== "undefined" && window.self !== window.top;
                          const standaloneHref =
                            typeof window !== "undefined" ? window.location.href : "";

                          return (
                            <div className="rounded-xl border border-gray-200 bg-gray-50 p-2.5 space-y-2.5">
                              <div className="flex items-center justify-between gap-2 border-b border-gray-200 pb-2 flex-wrap">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setRelayGuideTab("local")}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                                      relayGuideTab === "local"
                                        ? "bg-slate-900 text-white"
                                        : "bg-white border border-gray-200 text-gray-700 hover:bg-gray-100"
                                    }`}
                                  >
                                    Termux Tunnel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRelayGuideTab("worker")}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                                      relayGuideTab === "worker"
                                        ? "bg-slate-900 text-white"
                                        : "bg-white border border-gray-200 text-gray-700 hover:bg-gray-100"
                                    }`}
                                  >
                                    Cloudflare Worker
                                  </button>
                                </div>
                                {isEmbeddedIframe && standaloneHref && (
                                  <a
                                    href={standaloneHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10.5px] font-medium shrink-0"
                                  >
                                    Open in New Tab
                                  </a>
                                )}
                              </div>

                              {relayGuideTab === "local" ? (
                                <div className="space-y-2">
                                  <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[10.5px] text-amber-900 leading-relaxed space-y-1">
                                    <div>
                                      <span className="font-semibold">Step 1:</span> Keep your relay running on port <span className="font-mono">{localPort}</span>, then open a new Termux session and run Option 1 or 2 below.
                                    </div>
                                    <div>
                                      <span className="font-semibold">Step 2:</span> Copy the printed <span className="font-semibold">public domain URL</span> (e.g. <span className="font-mono font-semibold">https://...trycloudflare.com</span> or <span className="font-mono font-semibold">https://...loca.lt</span> — <span className="font-semibold">NOT</span> <span className="font-mono">127.0.0.1</span>), paste it above, and tap Verify.
                                    </div>
                                    <div className="text-[10px] text-amber-800 pt-0.5 border-t border-amber-200/70">
                                      Want zero Termux setup? Switch to the <span className="font-semibold">Cloudflare Worker</span> tab above for a free permanent <span className="font-mono">https://...workers.dev</span> URL.
                                    </div>
                                  </div>

                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-medium text-gray-700">
                                        Option 1 · Cloudflare Tunnel (Termux auto-install + run)
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopyRelayCommand("cloudflared", cloudflaredTermuxCmd)}
                                        className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-medium cursor-pointer shrink-0"
                                      >
                                        {copiedCommandKey === "cloudflared" ? "Copied" : "Copy"}
                                      </button>
                                    </div>
                                    <pre className="bg-slate-950 text-slate-200 rounded-lg p-2 text-[10px] font-mono overflow-x-auto">
                                      {cloudflaredTermuxCmd}
                                    </pre>
                                  </div>

                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-medium text-gray-700">
                                        Option 2 · Localtunnel (Node npx — instant https://)
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopyRelayCommand("localtunnel", localtunnelCmd)}
                                        className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-medium cursor-pointer shrink-0"
                                      >
                                        {copiedCommandKey === "localtunnel" ? "Copied" : "Copy"}
                                      </button>
                                    </div>
                                    <pre className="bg-slate-950 text-slate-200 rounded-lg p-2 text-[10px] font-mono overflow-x-auto">
                                      {localtunnelCmd}
                                    </pre>
                                  </div>

                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-medium text-gray-700">
                                        Option 3 · Pinggy SSH Tunnel (press Enter on password)
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopyRelayCommand("pinggy", pinggyCmd)}
                                        className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-medium cursor-pointer shrink-0"
                                      >
                                        {copiedCommandKey === "pinggy" ? "Copied" : "Copy"}
                                      </button>
                                    </div>
                                    <pre className="bg-slate-950 text-slate-200 rounded-lg p-2 text-[10px] font-mono overflow-x-auto">
                                      {pinggyCmd}
                                    </pre>
                                  </div>

                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-medium text-gray-700">
                                        Option 4 · Localhost.run SSH Tunnel
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopyRelayCommand("ssh", localhostRunCmd)}
                                        className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-medium cursor-pointer shrink-0"
                                      >
                                        {copiedCommandKey === "ssh" ? "Copied" : "Copy"}
                                      </button>
                                    </div>
                                    <pre className="bg-slate-950 text-slate-200 rounded-lg p-2 text-[10px] font-mono overflow-x-auto">
                                      {localhostRunCmd}
                                    </pre>
                                  </div>

                                  <details className="pt-1 border-t border-gray-200/80 text-[10.5px] text-gray-600">
                                    <summary className="cursor-pointer font-medium text-gray-700 select-none">
                                      Advanced · No-tunnel CORS bridge (desktop / New Tab only)
                                    </summary>
                                    <div className="mt-1.5 space-y-1.5">
                                      <p className="text-[10px] text-gray-500">
                                        Only works outside the preview iframe when Chrome permits Local Network Access.
                                      </p>
                                      <div className="flex items-center justify-end gap-1.5">
                                        {!isEmbeddedIframe && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const bridgeUrl = `http://127.0.0.1:${bridgePort}`;
                                              setLlmKeys((k) => ({ ...k, agentrouter_base_url: bridgeUrl }));
                                              try {
                                                localStorage.setItem("af_agentrouter_base_url", bridgeUrl);
                                              } catch {}
                                            }}
                                            className="px-2 py-0.5 rounded-md border border-gray-300 bg-white hover:bg-gray-100 text-gray-800 text-[10px] font-medium cursor-pointer shrink-0"
                                          >
                                            Use :{bridgePort}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => handleCopyRelayCommand("corsbridge", corsBridgeCmd)}
                                          className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-medium cursor-pointer shrink-0"
                                        >
                                          {copiedCommandKey === "corsbridge" ? "Copied" : "Copy"}
                                        </button>
                                      </div>
                                      <pre className="bg-slate-950 text-slate-200 rounded-lg p-2 text-[10px] font-mono overflow-x-auto max-h-20">
                                        {corsBridgeCmd}
                                      </pre>
                                    </div>
                                  </details>
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-gray-800">
                                      Cloudflare Worker CLI Relay (free tier)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyRelayCommand("worker", AGENTROUTER_CF_WORKER_SNIPPET)}
                                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10.5px] font-medium cursor-pointer shrink-0"
                                    >
                                      {copiedCommandKey === "worker" ? "Copied" : "Copy code"}
                                    </button>
                                  </div>
                                  <p className="text-[10.5px] text-gray-600 leading-relaxed">
                                    Deploy a Worker on Cloudflare Workers with the script below, paste its{" "}
                                    <span className="font-mono">https://...workers.dev</span> URL above, then tap Verify.
                                  </p>
                                  <pre className="bg-slate-950 text-slate-200 rounded-lg p-2 text-[10px] font-mono overflow-x-auto max-h-36 leading-relaxed">
                                    {AGENTROUTER_CF_WORKER_SNIPPET}
                                  </pre>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        {showArTester && (
                          <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11.5px] font-semibold text-gray-900">
                                AgentRouter Model Response Tester
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                {onEditSystemPrompt && (() => {
                                  const eff = resolveEffectiveSystemPrompt(arTestModel, modelSystemPrompts);
                                  return (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onEditSystemPrompt(
                                          arTestModel,
                                          arTestModel.replace(/^agentrouter:/, "")
                                        )
                                      }
                                      className={`text-[10.5px] font-medium cursor-pointer hover:underline ${
                                        eff.hasCustom ? "text-emerald-700" : "text-gray-500 hover:text-gray-900"
                                      }`}
                                    >
                                      {eff.hasCustom ? "Edit prompt ●" : "Edit prompt"}
                                    </button>
                                  );
                                })()}
                                <span className="text-[10.5px] font-mono text-gray-500 tabular-nums">
                                  {arModelsList.length} models
                                </span>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              <select
                                value={arModelsList.includes(arTestModel) ? arTestModel : arModelsList[0]}
                                onChange={(e) => setArTestModel(e.target.value)}
                                className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-[11px] font-mono outline-none focus:border-slate-900"
                              >
                                {arModelsList.map((m) => (
                                  <option key={m} value={m}>
                                    {m.replace(/^agentrouter:/, "")}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={arTestPrompt}
                                onChange={(e) => setArTestPrompt(e.target.value)}
                                placeholder="Test prompt…"
                                className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-[11px] outline-none focus:border-slate-900"
                              />
                            </div>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={handleTestSingleArModel}
                                disabled={arTestingSingle || arTestingAll}
                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-medium transition-colors cursor-pointer"
                              >
                                {arTestingSingle ? "Testing model..." : "Test selected model"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTestAllArModels(arModelsList)}
                                disabled={arTestingSingle || arTestingAll}
                                className="flex-1 py-1.5 px-2.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50 text-gray-900 text-[11px] font-medium transition-colors cursor-pointer"
                              >
                                {arTestingAll
                                  ? `Testing (${batchFinished}/${arModelsList.length})...`
                                  : `Test all (${arModelsList.length})`}
                              </button>
                            </div>
                            {arSingleResult && (
                              <div className="bg-slate-950 text-slate-100 rounded-lg p-2.5 space-y-1 font-mono text-[10.5px]">
                                <div className="flex items-center justify-between border-b border-slate-800 pb-1 tabular-nums">
                                  <span className={arSingleResult.success ? "text-emerald-400" : "text-rose-400"}>
                                    {arSingleResult.modelUsed || arSingleResult.model.replace(/^agentrouter:/, "")}
                                    {arSingleResult.protocol ? ` · ${arSingleResult.protocol}` : ""}
                                    {arSingleResult.via ? ` · ${arSingleResult.via}` : ""}
                                  </span>
                                  <span className="text-slate-400">{arSingleResult.latencyMs ?? 0}ms</span>
                                </div>
                                <pre className="text-slate-200 whitespace-pre-wrap max-h-28 overflow-y-auto text-[10.5px]">
                                  {arSingleResult.success
                                    ? arSingleResult.text
                                    : arSingleResult.error || "Request failed"}
                                </pre>
                              </div>
                            )}
                            {arBatchResults.length > 0 && (
                              <div className="rounded-lg border border-gray-200 bg-white divide-y divide-gray-100 max-h-52 overflow-y-auto">
                                <div className="px-2.5 py-1.5 bg-gray-50 flex items-center justify-between text-[10.5px] font-mono text-gray-600 tabular-nums">
                                  <span>Batch Results</span>
                                  <span>
                                    {batchPassed}/{arBatchResults.length} responding
                                  </span>
                                </div>
                                {arBatchResults.map((row) => (
                                  <div key={row.model} className="px-2.5 py-1.5 text-[10.5px] space-y-0.5">
                                    <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                                      <span className="font-medium text-gray-900 truncate">
                                        {row.model.replace(/^agentrouter:/, "")}
                                      </span>
                                      <span
                                        className={`shrink-0 ${
                                          row.status === "ok"
                                            ? "text-emerald-700"
                                            : row.status === "error"
                                              ? "text-rose-600"
                                              : row.status === "running"
                                                ? "text-blue-600"
                                                : "text-gray-400"
                                        }`}
                                      >
                                        {row.status === "ok"
                                          ? `OK · ${row.protocol || "api"} · ${row.latencyMs ?? 0}ms`
                                          : row.status === "error"
                                            ? `FAIL · ${row.latencyMs ?? 0}ms`
                                            : row.status === "running"
                                              ? "Testing..."
                                              : "Queued"}
                                      </span>
                                    </div>
                                    {(row.text || row.error) && (
                                      <div
                                        className={`truncate font-mono text-[10px] ${
                                          row.status === "ok" ? "text-gray-600" : "text-rose-600"
                                        }`}
                                      >
                                        {row.status === "ok" ? row.text : row.error}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {p.id !== "agentrouter" && status?.message && (
                    <div
                      className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                        status.success
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      <span>{status.message}</span>
                      {status.wafChallengeUrl && (
                        <a
                          href={status.wafChallengeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-1.5 underline font-semibold whitespace-nowrap"
                        >
                          Open agentrouter.org ↗
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
