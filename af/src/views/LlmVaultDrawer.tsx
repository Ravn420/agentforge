import React from "react";
import type { CopilotAuthState, VenicePoolState } from "../data/catalog";
import { ICONS } from "../components/Icons";
import { StatusBar, SubHeader } from "../components/CommonUI";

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
    { testing?: boolean; success?: boolean; modelCount?: number; sampleModels?: string[]; message?: string }
  >;
  showLlmKey: Record<string, boolean>;
  setShowLlmKey: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  handleTestLlmProvider: (providerId: string) => void;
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
}) => {
  const hostedProviders = llmProviders.filter(
    (p) => p.id !== "githubcopilot" && p.authType !== "device_oauth"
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
            <span
              className={`text-[11px] font-mono font-medium ${
                copilotAuth.connected ? "text-emerald-700" : "text-gray-400"
              }`}
            >
              {copilotAuth.connected ? "Connected" : "Disconnected"}
            </span>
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
            <button
              type="button"
              onClick={handleFillVeniceRoster}
              disabled={venicePool.loading}
              className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-800 text-[11.5px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              Refresh slots
            </button>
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
            <div className="text-[12px] font-semibold text-gray-900">Completions Tester</div>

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
              return (
                <div key={p.id} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[15px] shrink-0">{p.icon || "🤖"}</span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-gray-900 truncate">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-gray-500 tabular-nums">
                          {p.badge} · {p.models?.length || 0} models
                        </div>
                      </div>
                    </div>
                    {status?.success && (
                      <span className="text-[11px] font-mono text-emerald-700 shrink-0">
                        Verified
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <div className="flex-1 relative flex items-center">
                      <input
                        type={revealed ? "text" : "password"}
                        value={llmKeys[p.id] || ""}
                        onChange={(e) => setLlmKeys((k) => ({ ...k, [p.id]: e.target.value }))}
                        placeholder={`${p.name} API key…`}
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

                  {status?.message && (
                    <div
                      className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                        status.success
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {status.message}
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
