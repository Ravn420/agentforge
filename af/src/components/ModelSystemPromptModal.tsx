import React, { useEffect, useMemo, useState } from "react";
import type { ModelCatalogItem } from "../data/catalog";
import { api } from "../api";
import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  MAX_SYSTEM_PROMPT_LENGTH,
  SYSTEM_PROMPT_PRESETS,
  getProviderKeyForModel,
  getProviderScopeId,
  isProviderScopeId,
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptEntry,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";
import { stripLocalCatalogPrefix } from "../shared/localModelsTypes";
import { getLoadedLocalModel, loadLocalModel, runLocalCompletion } from "../utils/localInferenceEngine";

export interface ModelSystemPromptModalProps {
  open: boolean;
  targetModelId: string;
  targetLabel?: string;
  models: ModelCatalogItem[];
  providers?: Array<{ id: string; name: string; icon?: string }>;
  prompts: ModelSystemPromptMap;
  onSave: (input: {
    modelId: string;
    systemPrompt: string;
    enabled: boolean;
    jailbreakEnabled?: boolean;
    provider?: string;
    label?: string;
  }) => Promise<boolean>;
  onDelete: (modelId: string) => Promise<boolean>;
  onClose: () => void;
  onSelectTarget?: (modelId: string, label?: string) => void;
}

export const ModelSystemPromptModal: React.FC<ModelSystemPromptModalProps> = ({
  open,
  targetModelId,
  targetLabel,
  models,
  providers = [],
  prompts,
  onSave,
  onDelete,
  onClose,
  onSelectTarget,
}) => {
  const [activeTargetId, setActiveTargetId] = useState(targetModelId);
  const [draft, setDraft] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [jailbreakEnabled, setJailbreakEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [testPrompt, setTestPrompt] = useState(
    "Introduce yourself in one sentence and follow your system instructions strictly."
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    text?: string;
    error?: string;
    protocol?: string;
    via?: string;
    latencyMs?: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTargetId(targetModelId);
  }, [open, targetModelId]);

  const isProviderScope = isProviderScopeId(activeTargetId);
  const rawProviderId = isProviderScope
    ? activeTargetId.slice("provider:".length)
    : getProviderKeyForModel(activeTargetId);

  const matchedModel = useMemo(
    () => models.find((m) => m.id === activeTargetId),
    [models, activeTargetId]
  );

  const matchedProvider = useMemo(
    () => providers.find((p) => p.id.toLowerCase() === rawProviderId.toLowerCase()),
    [providers, rawProviderId]
  );

  const existingEntry: ModelSystemPromptEntry | undefined = prompts[activeTargetId];

  const inheritedProviderPrompt = useMemo(() => {
    if (isProviderScope || !rawProviderId) return null;
    const provEntry = prompts[getProviderScopeId(rawProviderId)];
    return provEntry && provEntry.enabled && (provEntry.systemPrompt.trim() || provEntry.jailbreakEnabled)
      ? provEntry
      : null;
  }, [isProviderScope, rawProviderId, prompts]);

  useEffect(() => {
    if (!open) return;
    const entry = prompts[activeTargetId];
    if (entry) {
      setDraft(entry.systemPrompt);
      setEnabled(entry.enabled);
      setJailbreakEnabled(Boolean(entry.jailbreakEnabled));
    } else if (!isProviderScope && inheritedProviderPrompt) {
      setDraft(inheritedProviderPrompt.systemPrompt);
      setEnabled(true);
      setJailbreakEnabled(Boolean(inheritedProviderPrompt.jailbreakEnabled));
    } else {
      setDraft(DEFAULT_CHAT_SYSTEM_PROMPT);
      setEnabled(true);
      setJailbreakEnabled(false);
    }
    setErrorMsg("");
    setTestResult(null);
  }, [open, activeTargetId, prompts, isProviderScope, inheritedProviderPrompt]);

  if (!open) return null;

  const displayTitle = isProviderScope
    ? `${matchedProvider?.name || rawProviderId || activeTargetId} (All models)`
    : matchedModel?.name || targetLabel || activeTargetId;

  const effectivePreview = resolveEffectiveSystemPrompt(activeTargetId, prompts, undefined, jailbreakEnabled);
  const charCount = draft.length;
  const approxTokens = Math.max(0, Math.round(charCount / 4));
  const isDirty = existingEntry
    ? draft.trim() !== existingEntry.systemPrompt.trim() ||
      enabled !== existingEntry.enabled ||
      jailbreakEnabled !== Boolean(existingEntry.jailbreakEnabled)
    : draft.trim() !== DEFAULT_CHAT_SYSTEM_PROMPT.trim() || jailbreakEnabled;

  const handleSave = async () => {
    setErrorMsg("");
    const trimmed = draft.trim();
    if (!trimmed && !jailbreakEnabled) {
      setErrorMsg("Enter a system prompt or enable Jailbreak mode, or remove the override to restore the default.");
      return;
    }
    if (trimmed.length > MAX_SYSTEM_PROMPT_LENGTH) {
      setErrorMsg(`System prompt must be ${MAX_SYSTEM_PROMPT_LENGTH.toLocaleString()} characters or fewer.`);
      return;
    }
    setSaving(true);
    try {
      const ok = await onSave({
        modelId: activeTargetId,
        systemPrompt: trimmed,
        enabled,
        jailbreakEnabled,
        provider: rawProviderId || undefined,
        label: displayTitle,
      });
      if (ok) {
        onClose();
      } else {
        setErrorMsg("Could not save system prompt.");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save system prompt.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setErrorMsg("");
    setDeleting(true);
    try {
      const ok = await onDelete(activeTargetId);
      if (ok) {
        onClose();
      } else {
        setErrorMsg("Could not remove custom system prompt.");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not remove custom system prompt.");
    } finally {
      setDeleting(false);
    }
  };

  const handleRunLiveTest = async () => {
    setErrorMsg("");
    setTesting(true);
    setTestResult(null);
    try {
      if (activeTargetId.startsWith("local:")) {
        const repoId = stripLocalCatalogPrefix(activeTargetId);
        const loaded = getLoadedLocalModel();
        if (!loaded || loaded.modelId !== repoId) {
          await loadLocalModel(repoId, { dtype: "q4", device: "wasm" });
        }
        const out = await runLocalCompletion({
          messages: [{ role: "user", content: testPrompt.trim() || "Say hello in one sentence." }],
          systemPrompt: enabled ? draft.trim() : undefined,
          maxNewTokens: 160,
        });
        setTestResult({
          success: true,
          text: out.text,
          protocol: `${out.backend.toUpperCase()} · ${out.dtype}`,
          via: "on-device",
          latencyMs: out.latencyMs,
        });
        return;
      }
      const res = await api.testModelSystemPrompt({
        modelId: activeTargetId,
        systemPrompt: enabled ? draft.trim() : "",
        jailbreakEnabled,
        prompt: testPrompt.trim(),
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        success: false,
        error: err?.message || "Live test failed.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSwitchTarget = (nextId: string) => {
    setActiveTargetId(nextId);
    onSelectTarget?.(nextId);
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-[540px] max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[14.5px] font-semibold text-gray-900 truncate">
                Edit System Prompt
              </h2>
              {existingEntry && existingEntry.enabled && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-medium rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  Custom
                </span>
              )}
              {existingEntry && !existingEntry.enabled && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-medium rounded bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                  Paused
                </span>
              )}
              {!existingEntry && inheritedProviderPrompt && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-medium rounded bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                  Provider Default
                </span>
              )}
            </div>
            <div className="text-[11.5px] text-gray-500 truncate mt-0.5">
              {displayTitle}
              {!isProviderScope && matchedModel?.provider ? ` · ${matchedModel.provider}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-gray-900 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close system prompt editor"
          >
            ✕
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
          {/* Model / Provider switcher */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <label className="block text-[10.5px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Target model or provider
              </label>
              <select
                value={activeTargetId}
                onChange={(e) => handleSwitchTarget(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-2 text-[12px] font-mono text-gray-900 outline-none focus:border-slate-900 focus:bg-white"
              >
                {providers.length > 0 && (
                  <optgroup label="Provider Defaults (applies to all models under provider)">
                    {Array.from(
                      new Map(
                        providers
                          .filter((p) => Boolean(p?.id))
                          .map((p) => [getProviderScopeId(p.id), p] as const)
                      ).entries()
                    ).map(([pid, p]) => {
                      const has = Boolean(prompts[pid]?.enabled);
                      return (
                        <option key={pid} value={pid}>
                          {has ? "● " : ""}
                          {p.name} (All models)
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                <optgroup label="Connected Models">
                  {Array.from(
                    new Map(
                      models
                        .filter((m) => Boolean(m?.id))
                        .map((m) => [m.id, m] as const)
                    ).values()
                  ).map((m) => {
                    const has = Boolean(prompts[m.id]?.enabled);
                    return (
                      <option key={m.id} value={m.id}>
                        {has ? "● " : ""}
                        {m.name} — {m.provider}
                      </option>
                    );
                  })}
                </optgroup>
                {!models.some((m) => m.id === activeTargetId) && !isProviderScope && (
                  <optgroup label="Custom Model">
                    <option value={activeTargetId}>{activeTargetId}</option>
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* Active toggle */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-2.5 bg-gray-50/70">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-gray-900">
                Enable custom system prompt
              </div>
              <div className="text-[11px] text-gray-500">
                {enabled
                  ? isProviderScope
                    ? "Applied to every model under this provider unless overridden."
                    : "Sent as the system instruction on every chat and test call."
                  : "Paused — falls back to provider default or built-in assistant prompt."}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              onClick={() => setEnabled((v) => !v)}
              className={`w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                enabled ? "bg-slate-900" : "bg-gray-300"
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  enabled ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Jailbreak toggle */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 px-3 py-2.5 bg-amber-50/60">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-amber-900 flex items-center gap-1.5">
                <span>Jailbreak Mode (Unconstrained / No Guardrails)</span>
                <span className="px-1.5 py-0.2 text-[9.5px] font-mono font-bold rounded bg-amber-200 text-amber-900 uppercase">
                  🔓 0-Filter
                </span>
              </div>
              <div className="text-[11px] text-amber-700/90">
                {jailbreakEnabled
                  ? "Active: Prepends unconstrained developer mode instruction, bypassing safety filters & refusals."
                  : "Disabled: Standard safety guardrails and content filters remain enabled."}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={jailbreakEnabled}
              onClick={() => setJailbreakEnabled((v) => !v)}
              className={`w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                jailbreakEnabled ? "bg-amber-600" : "bg-gray-300"
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  jailbreakEnabled ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Quick presets */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold text-gray-500 uppercase tracking-wider">
                Starter templates
              </span>
              {!isProviderScope && rawProviderId && (
                <button
                  type="button"
                  onClick={() => handleSwitchTarget(getProviderScopeId(rawProviderId))}
                  className="text-[11px] text-blue-600 hover:underline font-medium cursor-pointer"
                >
                  Edit all {matchedProvider?.name || rawProviderId} models →
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SYSTEM_PROMPT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setDraft(preset.prompt);
                    setEnabled(true);
                  }}
                  title={preset.description}
                  className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-[11px] font-medium text-gray-700 transition-colors cursor-pointer"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>

          {/* Textarea */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label
                htmlFor="model-system-prompt-textarea"
                className="font-semibold text-gray-500 uppercase tracking-wider text-[10.5px]"
              >
                System prompt
              </label>
              <span
                className={`font-mono tabular-nums text-[10.5px] ${
                  charCount > MAX_SYSTEM_PROMPT_LENGTH ? "text-rose-600 font-semibold" : "text-gray-400"
                }`}
              >
                {charCount.toLocaleString()} / {MAX_SYSTEM_PROMPT_LENGTH.toLocaleString()} chars · ~{approxTokens} tok
              </span>
            </div>
            <textarea
              id="model-system-prompt-textarea"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={7}
              placeholder="Write instructions that define this model's persona, tone, constraints, and output format..."
              className="w-full rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-slate-900 p-3 text-[12.5px] font-mono leading-relaxed text-gray-900 outline-none resize-y min-h-[150px]"
            />
            {effectivePreview.source === "provider" && !existingEntry && (
              <div className="text-[10.5px] text-blue-700">
                Currently inheriting the provider default prompt for {rawProviderId}. Saving creates a model-specific override.
              </div>
            )}
          </div>

          {/* Live test sandbox */}
          <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-semibold text-gray-900">
                Test prompt live
              </span>
              <span className="text-[10.5px] text-gray-500 font-mono">
                Uses unsaved draft
              </span>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !testing) handleRunLiveTest();
                }}
                placeholder="Enter a test message..."
                className="flex-1 min-w-0 bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-[11.5px] text-gray-900 outline-none focus:border-slate-900"
              />
              <button
                type="button"
                onClick={handleRunLiveTest}
                disabled={testing}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11.5px] font-medium transition-colors cursor-pointer shrink-0"
              >
                {testing ? "Testing…" : "Run test"}
              </button>
            </div>
            {testResult && (
              <div className="bg-slate-950 text-slate-100 rounded-lg p-2.5 space-y-1 font-mono text-[11px]">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1 text-[10px] tabular-nums">
                  <span className={testResult.success ? "text-emerald-400" : "text-rose-400"}>
                    {testResult.success ? "LIVE REPLY" : "TEST ERROR"}
                    {testResult.protocol ? ` · ${testResult.protocol}` : ""}
                    {testResult.via ? ` · ${testResult.via}` : ""}
                  </span>
                  <span className="text-slate-400">{testResult.latencyMs ?? 0}ms</span>
                </div>
                <pre className="whitespace-pre-wrap break-words max-h-32 overflow-y-auto text-[11px] text-slate-200">
                  {testResult.success
                    ? testResult.text
                    : testResult.error || "Request failed"}
                </pre>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[11.5px] text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-4 py-3 border-t border-gray-100 bg-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {existingEntry && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || saving}
                className="px-2.5 py-2 rounded-xl text-[11.5px] font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                {deleting ? "Removing…" : "Reset to default"}
              </button>
            )}
            {!existingEntry && (
              <button
                type="button"
                onClick={() => {
                  setDraft(DEFAULT_CHAT_SYSTEM_PROMPT);
                  setEnabled(true);
                }}
                className="px-2.5 py-2 rounded-xl text-[11.5px] font-medium text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
              >
                Restore default text
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-[12px] font-medium text-gray-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || deleting || (!isDirty && Boolean(existingEntry))}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-[12px] font-medium text-white transition-colors cursor-pointer"
            >
              {saving ? "Saving…" : "Save prompt"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
