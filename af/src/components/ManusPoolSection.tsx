import React, { useCallback, useEffect, useState } from "react";
import type { ManusAccountPublic, ManusPoolStatusResponse } from "../data/catalog";
import { api } from "../api";
import {
  getProviderScopeId,
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";

interface ManusPoolSectionProps {
  modelSystemPrompts?: ModelSystemPromptMap;
  onEditSystemPrompt?: (modelId: string, label?: string) => void;
  onNotify?: (msg: string) => void;
  onProvidersRefresh?: () => void;
}

interface FanOutResultRow {
  accountId: string;
  label: string;
  maskedKey: string;
  success: boolean;
  latencyMs: number;
  text?: string;
  taskId?: string;
  error?: string;
}

export const ManusPoolSection: React.FC<ManusPoolSectionProps> = ({
  modelSystemPrompts = {},
  onEditSystemPrompt,
  onNotify,
  onProvidersRefresh,
}) => {
  const [poolState, setPoolState] = useState<ManusPoolStatusResponse>({
    success: true,
    pool: [],
    activeAccount: null,
    totalAccounts: 0,
    enabledCount: 0,
    activeCount: 0,
    coolingCount: 0,
    inFlightTotal: 0,
    totalCompletions: 0,
  });
  const [busy, setBusy] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [labelPrefix, setLabelPrefix] = useState("");
  const [keysInput, setKeysInput] = useState("");
  const [verifyBeforeSave, setVerifyBeforeSave] = useState(true);
  const [addFeedback, setAddFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [testModel, setTestModel] = useState("manus-1.6");
  const [testPrompt, setTestPrompt] = useState("Reply with one concise sentence confirming your Manus account status.");
  const [runningMode, setRunningMode] = useState<null | "pool" | "all">(null);
  const [singleResult, setSingleResult] = useState<{
    success: boolean;
    accountLabel?: string;
    maskedKey?: string;
    latencyMs?: number;
    text?: string;
    error?: string;
  } | null>(null);
  const [fanOutResults, setFanOutResults] = useState<FanOutResultRow[] | null>(null);

  const refreshPool = useCallback(async () => {
    const res = await api.getManusPoolStatus();
    if (res && typeof res.totalAccounts === "number") {
      setPoolState(res);
    }
  }, []);

  useEffect(() => {
    void refreshPool();
    const timer = setInterval(() => {
      void refreshPool();
    }, 4500);
    return () => clearInterval(timer);
  }, [refreshPool]);

  const notify = (msg: string) => {
    onNotify?.(msg);
  };

  const handleAddKeys = async () => {
    if (!keysInput.trim()) {
      notify("Paste one or more Manus API keys first.");
      return;
    }
    setBusy(true);
    setAddFeedback(null);
    try {
      const res = await api.addManusAccounts({
        label: labelPrefix.trim() || undefined,
        apiKey: keysInput,
        verify: verifyBeforeSave,
      });
      if (res?.success) {
        setAddFeedback({ ok: true, text: res.message || "Manus accounts updated." });
        setKeysInput("");
        setLabelPrefix("");
        await refreshPool();
        onProvidersRefresh?.();
        notify(res.message || "Manus account(s) added");
      } else {
        setAddFeedback({ ok: false, text: res?.message || "Failed to add Manus API key(s)." });
        notify(res?.message || "Failed to add Manus API key(s).");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAccount = async (acc: ManusAccountPublic) => {
    setBusy(true);
    try {
      const res = await api.updateManusAccount(acc.id, {
        enabled: !acc.enabled,
        resetStatus: !acc.enabled,
      });
      await refreshPool();
      onProvidersRefresh?.();
      if (res?.message) notify(res.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (acc: ManusAccountPublic) => {
    setBusy(true);
    try {
      const res = await api.deleteManusAccount(acc.id);
      await refreshPool();
      onProvidersRefresh?.();
      notify(res?.message || `Removed ${acc.label}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRotate = async () => {
    setBusy(true);
    try {
      const res = await api.rotateManusAccount();
      await refreshPool();
      notify(res?.message || "Rotated Manus cursor");
    } finally {
      setBusy(false);
    }
  };

  const handleResetCooldowns = async () => {
    setBusy(true);
    try {
      const res = await api.clearManusCooldowns();
      await refreshPool();
      notify(res?.message || "Reset Manus account cooldowns");
    } finally {
      setBusy(false);
    }
  };

  const handleRunPrompt = async (mode: "pool" | "all") => {
    if (!testPrompt.trim()) {
      notify("Enter a prompt first.");
      return;
    }
    setRunningMode(mode);
    setSingleResult(null);
    setFanOutResults(null);
    try {
      const eff = resolveEffectiveSystemPrompt(testModel, modelSystemPrompts);
      const res = await api.callManusCompletion({
        model: testModel,
        prompt: testPrompt.trim(),
        mode,
        ...(eff.hasCustom ? { systemPrompt: eff.prompt } : {}),
      });
      await refreshPool();
      if (mode === "all") {
        if (Array.isArray(res?.results)) {
          setFanOutResults(res.results);
          notify(`Ran across ${res.totalAccountsRun} Manus accounts (${res.successCount} succeeded)`);
        } else {
          setSingleResult({
            success: false,
            error: res?.error || "Could not run across all accounts.",
          });
        }
      } else if (res?.success) {
        setSingleResult({
          success: true,
          accountLabel: res.accountUsed?.label || "Manus Account",
          maskedKey: res.accountUsed?.maskedKey,
          latencyMs: res.latencyMs,
          text: res.text,
        });
        notify(`Served by ${res.accountUsed?.label || "Manus pool"}`);
      } else {
        setSingleResult({
          success: false,
          error: res?.error || "Manus completion failed.",
        });
        notify(res?.error || "Manus completion failed.");
      }
    } finally {
      setRunningMode(null);
    }
  };

  const manusScopeId = getProviderScopeId("manus");
  const hasCustomPrompt = Boolean(
    modelSystemPrompts[manusScopeId]?.enabled &&
      modelSystemPrompts[manusScopeId]?.systemPrompt.trim()
  );

  return (
    <section className="rounded-xl border border-gray-200 p-4 space-y-3.5 bg-white">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[15px] shrink-0">🦾</span>
            <span className="text-[14px] font-semibold text-gray-900">
              Manus AI Multi-Account Pool
            </span>
          </div>
          <div className="text-[11.5px] text-gray-500 mt-0.5">
            Connect multiple Manus API keys — auto-balances concurrent requests or fans out across all accounts at once ·{" "}
            <a
              href="https://manus.im/app?show_settings=integrations&settings_tab=api"
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 hover:underline"
            >
              Get API keys
            </a>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onEditSystemPrompt && (
            <button
              type="button"
              onClick={() => onEditSystemPrompt(manusScopeId, "Manus AI (All models)")}
              className={`px-2 py-1 rounded-lg border text-[10.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                hasCustomPrompt
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "border-gray-200 bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50"
              }`}
            >
              {hasCustomPrompt ? "Prompt ●" : "Prompt"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void refreshPool()}
            disabled={busy}
            className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-800 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-3 border border-gray-200 rounded-xl divide-x divide-gray-200 text-center tabular-nums">
        <div className="py-2 px-1">
          <div className="text-[10.5px] font-medium text-gray-500">Accounts</div>
          <div className="text-[14px] font-semibold text-gray-900 mt-0.5">
            {poolState.totalAccounts}
          </div>
        </div>
        <div className="py-2 px-1">
          <div className="text-[10.5px] font-medium text-gray-500">Ready / Cool</div>
          <div className="text-[14px] font-semibold text-gray-900 mt-0.5">
            <span className="text-emerald-700">{poolState.activeCount}</span>
            <span className="text-gray-300 mx-1">/</span>
            <span className="text-amber-600">{poolState.coolingCount}</span>
          </div>
        </div>
        <div className="py-2 px-1">
          <div className="text-[10.5px] font-medium text-gray-500">In-Flight / Total</div>
          <div className="text-[14px] font-semibold text-gray-900 mt-0.5">
            <span className="text-blue-600">{poolState.inFlightTotal}</span>
            <span className="text-gray-300 mx-1">/</span>
            <span>{poolState.totalCompletions}</span>
          </div>
        </div>
      </div>

      {/* Pool Action Controls */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="flex-1 min-w-[130px] bg-slate-900 hover:bg-slate-800 text-white rounded-xl py-2 px-3 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          {showAddForm ? "Close Key Import" : "+ Add Manus Key(s)"}
        </button>
        <button
          type="button"
          onClick={handleRotate}
          disabled={busy || poolState.activeCount < 2}
          className="border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 rounded-xl py-2 px-2.5 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
        >
          Rotate Cursor
        </button>
        <button
          type="button"
          onClick={handleResetCooldowns}
          disabled={busy || poolState.totalAccounts === 0}
          className="border border-gray-200 bg-white hover:bg-amber-50 text-amber-700 rounded-xl py-2 px-2.5 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
        >
          Reset Cooldowns
        </button>
      </div>

      {/* Multi-Key Importer */}
      {showAddForm && (
        <div className="p-3 rounded-xl border border-gray-200 bg-gray-50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12px] font-semibold text-gray-900">
              Add One or Multiple Manus API Keys
            </div>
            <span className="text-[10.5px] text-gray-500">One per line or comma-separated</span>
          </div>
          <input
            type="text"
            value={labelPrefix}
            onChange={(e) => setLabelPrefix(e.target.value)}
            placeholder="Account label or prefix (optional, e.g. Work Manus)"
            className="w-full bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-[12px] outline-none focus:border-slate-900"
          />
          <textarea
            rows={3}
            value={keysInput}
            onChange={(e) => setKeysInput(e.target.value)}
            placeholder={"Paste 1 key or multiple keys at once:\nsk-manus-account1...\nTeam Account | sk-manus-account2..."}
            className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-[11.5px] font-mono outline-none focus:border-slate-900 resize-y"
          />
          <div className="flex items-center justify-between flex-wrap gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={verifyBeforeSave}
                onChange={(e) => setVerifyBeforeSave(e.target.checked)}
                className="rounded border-gray-300 text-slate-900 focus:ring-0"
              />
              Verify keys live with api.manus.ai before saving
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setAddFeedback(null);
                }}
                className="px-3 py-1 text-[11.5px] text-gray-600 hover:bg-gray-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleAddKeys()}
                disabled={busy || !keysInput.trim()}
                className="px-3 py-1 text-[11.5px] font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {busy ? "Saving..." : "Save to Pool"}
              </button>
            </div>
          </div>
          {addFeedback && (
            <div
              className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                addFeedback.ok
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              {addFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* Connected Accounts Roster */}
      {poolState.pool.length > 0 ? (
        <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 max-h-[240px] overflow-y-auto">
          {poolState.pool.map((acc, idx) => {
            const isCursor = poolState.activeAccount?.id === acc.id;
            return (
              <div
                key={acc.id}
                className={`px-3 py-2 flex items-center justify-between gap-2 text-[11.5px] ${
                  isCursor ? "bg-blue-50/50" : "bg-white"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10.5px] text-gray-400 tabular-nums shrink-0">
                      #{String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="font-medium text-gray-900 truncate">{acc.label}</span>
                    <span className="font-mono text-[10.5px] text-gray-500 shrink-0">
                      {acc.maskedKey}
                    </span>
                  </div>
                  {acc.lastError && (
                    <div className="text-[10.5px] text-rose-600 truncate mt-0.5">
                      {acc.lastError}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                  {acc.activeTasks > 0 && (
                    <span className="text-[10.5px] font-mono text-blue-600">
                      {acc.activeTasks} live
                    </span>
                  )}
                  <span className="text-[10.5px] text-gray-500 font-mono">
                    {acc.completionsCount} reqs
                  </span>
                  <span
                    className={`text-[10.5px] font-mono ${
                      !acc.enabled
                        ? "text-gray-400"
                        : acc.status === "active"
                          ? "text-emerald-700"
                          : acc.status === "cooling"
                            ? "text-amber-600"
                            : "text-rose-600"
                    }`}
                  >
                    {!acc.enabled
                      ? "Paused"
                      : acc.status === "active"
                        ? "Active"
                        : acc.status === "cooling"
                          ? "Cooling"
                          : "Auth Err"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleToggleAccount(acc)}
                    disabled={busy}
                    className="text-[10.5px] font-medium text-gray-600 hover:text-gray-950 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {acc.enabled ? "Pause" : "Enable"}
                  </button>
                  {acc.source === "vault" && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteAccount(acc)}
                      disabled={busy}
                      className="text-gray-400 hover:text-rose-600 p-0.5 cursor-pointer"
                      aria-label={`Remove ${acc.label}`}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-gray-200 px-3 py-3 text-[11.5px] text-gray-500 text-center">
          No Manus accounts connected yet. Click <span className="font-medium text-gray-800">+ Add Manus Key(s)</span> to connect multiple accounts.
        </div>
      )}

      {/* Multi-Account Runner / Parallel Fan-Out Tester */}
      <div className="border border-gray-200 rounded-xl p-3 space-y-2.5 bg-gray-50/50">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[12px] font-semibold text-gray-900">
            Manus Multi-Account Runner
          </div>
          {onEditSystemPrompt && (() => {
            const eff = resolveEffectiveSystemPrompt(testModel, modelSystemPrompts);
            return (
              <button
                type="button"
                onClick={() => onEditSystemPrompt(testModel, testModel)}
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
            value={testModel}
            onChange={(e) => setTestModel(e.target.value)}
            className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-[11.5px] font-mono outline-none focus:border-slate-900"
          >
            <option value="manus-1.6">manus-1.6 (Balanced)</option>
            <option value="manus-1.6-lite">manus-1.6-lite (Fast)</option>
            <option value="manus-1.6-max">manus-1.6-max (Deep Agent)</option>
            <option value="manus-agent">manus-agent (Autonomous)</option>
          </select>

          <input
            type="text"
            value={testPrompt}
            onChange={(e) => setTestPrompt(e.target.value)}
            placeholder="Prompt to dispatch to Manus..."
            className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-[11.5px] outline-none focus:border-slate-900"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleRunPrompt("pool")}
            disabled={runningMode !== null || poolState.activeCount === 0 || !testPrompt.trim()}
            className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white font-medium text-[11.5px] rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            {runningMode === "pool" ? "Running Auto-Balanced..." : "Run Auto-Balanced Pool"}
          </button>
          <button
            type="button"
            onClick={() => void handleRunPrompt("all")}
            disabled={runningMode !== null || poolState.activeCount === 0 || !testPrompt.trim()}
            className="w-full py-2 px-3 border border-slate-900 bg-white hover:bg-slate-50 text-slate-900 font-medium text-[11.5px] rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 tabular-nums"
          >
            {runningMode === "all"
              ? `Running All (${poolState.activeCount})...`
              : `Run All Accounts at Once (${poolState.activeCount})`}
          </button>
        </div>

        {singleResult && (
          <div className="bg-slate-950 text-slate-100 rounded-xl p-3 space-y-1.5 font-mono text-[11px]">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1 text-[10.5px] tabular-nums">
              <span className={singleResult.success ? "text-emerald-400" : "text-rose-400"}>
                {singleResult.success
                  ? `${singleResult.accountLabel}${singleResult.maskedKey ? ` · ${singleResult.maskedKey}` : ""}`
                  : "Error"}
              </span>
              {singleResult.latencyMs !== undefined && (
                <span className="text-slate-400">{singleResult.latencyMs}ms</span>
              )}
            </div>
            <pre className="text-slate-200 whitespace-pre-wrap max-h-36 overflow-y-auto text-[11px]">
              {singleResult.text || singleResult.error}
            </pre>
          </div>
        )}

        {fanOutResults && (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {fanOutResults.map((row) => (
              <div
                key={row.accountId}
                className="bg-slate-950 text-slate-100 rounded-xl p-2.5 space-y-1 font-mono text-[11px]"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-1 text-[10.5px] tabular-nums">
                  <span className={row.success ? "text-emerald-400" : "text-rose-400"}>
                    {row.label} · {row.maskedKey}
                  </span>
                  <span className="text-slate-400">{row.latencyMs}ms</span>
                </div>
                <pre className="text-slate-200 whitespace-pre-wrap max-h-28 overflow-y-auto text-[11px]">
                  {row.text || row.error}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
