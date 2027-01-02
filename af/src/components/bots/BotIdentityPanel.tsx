import React, { useEffect, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type { ModelCatalogItem } from "../../data/catalog";
import type {
  BotAgentCard,
  BotEvalCase,
  BotIdentity,
  BotOutputFormat,
  BotProfile,
  BotVerbosity,
} from "../../shared/botTypes";

const ACCENT_SWATCHES = [
  { hex: "#0f172a", label: "Slate" },
  { hex: "#2563eb", label: "Blue" },
  { hex: "#4f46e5", label: "Indigo" },
  { hex: "#7c3aed", label: "Violet" },
  { hex: "#0f766e", label: "Teal" },
  { hex: "#059669", label: "Emerald" },
  { hex: "#d97706", label: "Amber" },
  { hex: "#dc2626", label: "Red" },
];

const DEFAULT_IDENTITY: BotIdentity = {
  handle: "bot",
  accentColor: "#475569",
  tagline: "",
  version: "1.0.0",
  owner: "Workspace owner",
  voiceTone: "Clear, practical, and concise",
  verbosity: "balanced",
  outputFormat: "auto",
  principles: [],
  boundaries: [],
  handoffs: [],
};

interface EditableListProps {
  title: string;
  description: string;
  placeholder: string;
  items: string[];
  onChange: (next: string[]) => void;
}

const EditableListSection: React.FC<EditableListProps> = ({
  title,
  description,
  placeholder,
  items,
  onChange,
}) => {
  const [draft, setDraft] = useState("");
  const addItem = () => {
    const clean = draft.trim();
    if (!clean || items.includes(clean)) return;
    onChange([...items, clean]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <div>
        <div className="text-[13px] font-semibold text-slate-900">{title}</div>
        <div className="text-[12px] text-slate-500">{description}</div>
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
        />
        <button
          type="button"
          onClick={addItem}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Add
        </button>
      </div>
      {items.length > 0 ? (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {items.map((item, idx) => (
            <li
              key={`${idx}-${item}`}
              className="flex items-start justify-between gap-3 px-3 py-2 text-[12.5px] text-slate-700"
            >
              <span className="flex-1 min-w-0">{item}</span>
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                className="text-[11.5px] text-slate-400 hover:text-rose-600 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-slate-400">None configured yet.</p>
      )}
    </div>
  );
};

interface BotIdentityEditorProps {
  bot: BotProfile;
  onPatchBot: (
    patch: Partial<Omit<BotProfile, "enabledTools">> & { enabledTools?: string[] | null },
    msg?: string
  ) => Promise<void>;
  notify: (msg: string) => void;
}

export const BotIdentityEditor: React.FC<BotIdentityEditorProps> = ({
  bot,
  onPatchBot,
  notify,
}) => {
  const [draft, setDraft] = useState<BotIdentity>(bot.identity || { ...DEFAULT_IDENTITY, handle: bot.id });
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setDraft(bot.identity || { ...DEFAULT_IDENTITY, handle: bot.id });
  }, [bot.id, bot.identity]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onPatchBot(
        { identity: draft },
        "Identity saved & synced to IDENTITY.md / SOUL.md"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSyncFiles = async () => {
    setSyncing(true);
    try {
      await botsApi.syncBotIdentity(bot.id);
      notify("Synced IDENTITY.md and SOUL.md to workspace");
    } catch (err: any) {
      notify(err?.message || "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h4 className="text-[13.5px] font-semibold text-slate-900">Identity &amp; Soul</h4>
          <p className="text-[12px] text-slate-500">
            Injected into every turn and automatically synced to <code className="text-[11px] font-mono text-slate-700">IDENTITY.md</code> and <code className="text-[11px] font-mono text-slate-700">SOUL.md</code>.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleSyncFiles()}
            disabled={syncing}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {syncing ? "Syncing..." : "Sync files"}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save identity"}
          </button>
        </div>
      </div>

      {/* Handle, Version, Owner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Handle</label>
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 focus-within:bg-white overflow-hidden">
            <span className="pl-2.5 pr-1 text-[12.5px] text-slate-400 font-mono">@</span>
            <input
              type="text"
              value={draft.handle}
              onChange={(e) => setDraft({ ...draft, handle: e.target.value })}
              maxLength={32}
              className="w-full py-1.5 pr-2.5 bg-transparent text-[12.5px] outline-none font-mono"
            />
          </div>
        </div>
        <div className="space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Version</label>
          <input
            type="text"
            value={draft.version}
            onChange={(e) => setDraft({ ...draft, version: e.target.value })}
            maxLength={24}
            placeholder="1.0.0"
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] font-mono outline-none"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Owner</label>
          <input
            type="text"
            value={draft.owner}
            onChange={(e) => setDraft({ ...draft, owner: e.target.value })}
            maxLength={60}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
          />
        </div>
      </div>

      {/* Tagline & Accent */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-8 space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Tagline</label>
          <input
            type="text"
            value={draft.tagline}
            onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
            maxLength={140}
            placeholder="One crisp line describing what this bot stands for."
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
          />
        </div>
        <div className="sm:col-span-4 space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Accent color</label>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {ACCENT_SWATCHES.map((sw) => {
              const selected = draft.accentColor.toLowerCase() === sw.hex;
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.label}
                  aria-label={`Select ${sw.label} accent color`}
                  onClick={() => setDraft({ ...draft, accentColor: sw.hex })}
                  className={`w-6 h-6 rounded-full cursor-pointer border-2 transition-transform ${
                    selected ? "border-slate-900 scale-110" : "border-transparent hover:scale-105"
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Voice, Verbosity, Output Format */}
      <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-6 space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Voice &amp; tone</label>
          <input
            type="text"
            value={draft.voiceTone}
            onChange={(e) => setDraft({ ...draft, voiceTone: e.target.value })}
            maxLength={160}
            placeholder="e.g. Direct, calm, skeptical, remediation-focused"
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
          />
        </div>
        <div className="sm:col-span-3 space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Verbosity</label>
          <select
            value={draft.verbosity}
            onChange={(e) => setDraft({ ...draft, verbosity: e.target.value as BotVerbosity })}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12.5px] text-slate-800"
          >
            <option value="concise">Concise</option>
            <option value="balanced">Balanced</option>
            <option value="detailed">Detailed</option>
          </select>
        </div>
        <div className="sm:col-span-3 space-y-1">
          <label className="block text-[12px] font-medium text-slate-700">Output format</label>
          <select
            value={draft.outputFormat}
            onChange={(e) => setDraft({ ...draft, outputFormat: e.target.value as BotOutputFormat })}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12.5px] text-slate-800"
          >
            <option value="auto">Auto</option>
            <option value="markdown">Markdown</option>
            <option value="bullets">Bullets</option>
            <option value="prose">Prose</option>
            <option value="json">JSON</option>
          </select>
        </div>
      </div>

      {/* Principles, Boundaries, Handoffs */}
      <div className="pt-4 border-t border-slate-100 space-y-5">
        <EditableListSection
          title="Core principles"
          description="Values and habits guiding how this bot approaches decisions."
          placeholder="e.g. Separate verified facts from assumptions."
          items={draft.principles}
          onChange={(principles) => setDraft({ ...draft, principles })}
        />
        <EditableListSection
          title="Hard boundaries"
          description="Explicit refusals and guardrails this bot must never violate."
          placeholder="e.g. Never fabricate tool output or bypass approval."
          items={draft.boundaries}
          onChange={(boundaries) => setDraft({ ...draft, boundaries })}
        />
        <EditableListSection
          title="Handoffs &amp; escalation"
          description="When to defer to another specialist or the Manager."
          placeholder="e.g. Route security checks to @sentry."
          items={draft.handoffs}
          onChange={(handoffs) => setDraft({ ...draft, handoffs })}
        />
      </div>
    </div>
  );
};

interface BotRuntimePanelProps {
  bot: BotProfile;
  models: ModelCatalogItem[];
  onPatchBot: (
    patch: Partial<Omit<BotProfile, "enabledTools">> & { enabledTools?: string[] | null },
    msg?: string
  ) => Promise<void>;
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export const BotRuntimeAndCardPanel: React.FC<BotRuntimePanelProps> = ({
  bot,
  models,
  onPatchBot,
  onRefresh,
  notify,
}) => {
  const [fallbackDraft, setFallbackDraft] = useState(bot.fallbackModel || "");
  const [tempDraft, setTempDraft] = useState(bot.temperature ?? 0.35);
  const [rateDraft, setRateDraft] = useState(bot.maxRunsPerHour ?? 60);
  const [timeoutDraft, setTimeoutDraft] = useState(bot.timeoutSeconds ?? 45);
  const [outputDraft, setOutputDraft] = useState(bot.maxOutputChars ?? 8000);
  const [savingBudget, setSavingBudget] = useState(false);

  const [newEvalPrompt, setNewEvalPrompt] = useState("");
  const [newEvalExpected, setNewEvalExpected] = useState("");
  const [runningEvalId, setRunningEvalId] = useState<string | null>(null);

  const [agentCard, setAgentCard] = useState<BotAgentCard | null>(null);
  const [cardBusy, setCardBusy] = useState(false);

  useEffect(() => {
    setFallbackDraft(bot.fallbackModel || "");
    setTempDraft(bot.temperature ?? 0.35);
    setRateDraft(bot.maxRunsPerHour ?? 60);
    setTimeoutDraft(bot.timeoutSeconds ?? 45);
    setOutputDraft(bot.maxOutputChars ?? 8000);
    setAgentCard(null);
  }, [bot.id, bot.fallbackModel, bot.temperature, bot.maxRunsPerHour, bot.timeoutSeconds, bot.maxOutputChars]);

  const handleSaveBudget = async () => {
    setSavingBudget(true);
    try {
      await onPatchBot(
        {
          fallbackModel: (fallbackDraft || null) as any,
          temperature: Number(tempDraft),
          maxRunsPerHour: Math.max(0, Math.min(500, Math.round(Number(rateDraft) || 0))),
          timeoutSeconds: Math.max(5, Math.min(180, Math.round(Number(timeoutDraft) || 45))),
          maxOutputChars: Math.max(500, Math.min(16000, Math.round(Number(outputDraft) || 8000))),
        },
        "Runtime budget & fallback saved"
      );
    } finally {
      setSavingBudget(false);
    }
  };

  const evalCases: BotEvalCase[] = bot.evalCases || [];

  const handleAddEval = async () => {
    const prompt = newEvalPrompt.trim();
    if (!prompt) return;
    const next: BotEvalCase[] = [
      ...evalCases,
      {
        id: `eval-${Date.now().toString(36)}`,
        prompt,
        expectedContains: newEvalExpected.trim() || undefined,
      },
    ];
    await onPatchBot({ evalCases: next }, "Added self-test case");
    setNewEvalPrompt("");
    setNewEvalExpected("");
  };

  const handleRemoveEval = async (evalId: string) => {
    await onPatchBot(
      { evalCases: evalCases.filter((e) => e.id !== evalId) },
      "Removed test case"
    );
  };

  const handleRunEval = async (evalId: string) => {
    setRunningEvalId(evalId);
    try {
      const res = await botsApi.runBotEval(bot.id, evalId);
      await onRefresh();
      notify(res.evalCase.lastPassed ? "Self-test passed" : "Self-test did not match expected output");
    } catch (err: any) {
      notify(err?.message || "Self-test failed");
    } finally {
      setRunningEvalId(null);
    }
  };

  const handleLoadCard = async () => {
    setCardBusy(true);
    try {
      const card = await botsApi.getAgentCard(bot.id);
      setAgentCard(card);
    } catch (err: any) {
      notify(err?.message || "Could not load Agent Card");
    } finally {
      setCardBusy(false);
    }
  };

  const handleCopyCard = async () => {
    try {
      const card = agentCard || (await botsApi.getAgentCard(bot.id));
      if (!agentCard) setAgentCard(card);
      await navigator.clipboard.writeText(JSON.stringify(card, null, 2));
      notify("Copied Agent Card JSON");
    } catch (err: any) {
      notify(err?.message || "Could not copy Agent Card");
    }
  };

  const recentRuns = bot.recentRuns || [];

  return (
    <div className="p-5 space-y-6">
      {/* Fallback & Budgets */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[13.5px] font-semibold text-slate-900">Model fallback &amp; budgets</h4>
            <p className="text-[12px] text-slate-500">
              Enforced on every turn to prevent runaway loops, hangs, or provider outages.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveBudget()}
            disabled={savingBudget}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {savingBudget ? "Saving..." : "Save runtime"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-[12px] font-medium text-slate-700">Fallback model</label>
            <select
              value={fallbackDraft}
              onChange={(e) => setFallbackDraft(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12.5px] text-slate-800"
            >
              <option value="">None (fail immediately)</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <label className="font-medium text-slate-700">Temperature</label>
              <span className="font-mono tabular-nums text-slate-500">
                {tempDraft.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={tempDraft}
              onChange={(e) => setTempDraft(Number(e.target.value))}
              className="w-full mt-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="block text-[12px] font-medium text-slate-700">
              Max runs / hour (0 = unlimited)
            </label>
            <input
              type="number"
              min={0}
              max={500}
              value={rateDraft}
              onChange={(e) => setRateDraft(Number(e.target.value))}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] font-mono tabular-nums outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] font-medium text-slate-700">
              Timeout (seconds)
            </label>
            <input
              type="number"
              min={5}
              max={180}
              value={timeoutDraft}
              onChange={(e) => setTimeoutDraft(Number(e.target.value))}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] font-mono tabular-nums outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] font-medium text-slate-700">
              Max reply chars
            </label>
            <input
              type="number"
              min={500}
              max={16000}
              step={500}
              value={outputDraft}
              onChange={(e) => setOutputDraft(Number(e.target.value))}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] font-mono tabular-nums outline-none"
            />
          </div>
        </div>
      </div>

      {/* Self-test / Evals */}
      <div className="pt-5 border-t border-slate-100 space-y-3">
        <div>
          <h4 className="text-[13.5px] font-semibold text-slate-900">
            Self-tests ({evalCases.length})
          </h4>
          <p className="text-[12px] text-slate-500">
            Verify this bot stays in character and follows instructions after editing its identity or model.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={newEvalPrompt}
            onChange={(e) => setNewEvalPrompt(e.target.value)}
            placeholder="Test prompt..."
            className="sm:col-span-7 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
          />
          <input
            type="text"
            value={newEvalExpected}
            onChange={(e) => setNewEvalExpected(e.target.value)}
            placeholder="Must contain (optional)"
            className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
          />
          <button
            type="button"
            onClick={() => void handleAddEval()}
            disabled={!newEvalPrompt.trim()}
            className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add test
          </button>
        </div>
        {evalCases.length > 0 ? (
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {evalCases.map((ev) => (
              <li key={ev.id} className="p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-[12.5px] font-medium text-slate-900">{ev.prompt}</div>
                    <div className="text-[11.5px] text-slate-500">
                      {ev.expectedContains ? `Expects: "${ev.expectedContains}"` : "Expects: non-empty reply"}
                      {ev.lastPassed !== undefined ? (
                        <>
                          {" · "}
                          <span className={ev.lastPassed ? "text-emerald-700 font-medium" : "text-rose-700 font-medium"}>
                            {ev.lastPassed ? "Passed" : "Failed"}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleRunEval(ev.id)}
                      disabled={runningEvalId === ev.id || bot.status === "paused"}
                      className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {runningEvalId === ev.id ? "Running..." : "Run"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveEval(ev.id)}
                      className="px-2 py-1 text-[11.5px] text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
                {ev.lastReplyPreview && (
                  <p className="text-[11.5px] text-slate-500 line-clamp-2">{ev.lastReplyPreview}</p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12px] text-slate-400">No self-tests added yet.</p>
        )}
      </div>

      {/* Recent Runs Trace */}
      <div className="pt-5 border-t border-slate-100 space-y-2.5">
        <h4 className="text-[13.5px] font-semibold text-slate-900">
          Recent runs ({recentRuns.length})
        </h4>
        {recentRuns.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium">Origin</th>
                  <th className="py-2 px-3 font-medium">Model</th>
                  <th className="py-2 px-3 font-medium">Tool</th>
                  <th className="py-2 px-3 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentRuns.slice(0, 10).map((run) => (
                  <tr key={run.id} title={run.summary}>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={
                          run.status === "ok"
                            ? "text-emerald-700 font-medium"
                            : run.status === "approval_pending"
                            ? "text-amber-700 font-medium"
                            : run.status === "fallback"
                            ? "text-blue-700 font-medium"
                            : "text-rose-700 font-medium"
                        }
                      >
                        {run.status === "approval_pending"
                          ? "Approval"
                          : run.status === "fallback"
                          ? "Fallback"
                          : run.status === "error"
                          ? "Error"
                          : "OK"}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600 font-mono text-[11.5px] whitespace-nowrap">
                      {run.origin}
                    </td>
                    <td className="py-2 px-3 text-slate-700 truncate max-w-[160px]">
                      {run.modelUsed}
                    </td>
                    <td className="py-2 px-3 text-slate-500 font-mono text-[11.5px] whitespace-nowrap">
                      {run.toolUsed || "—"}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {(run.durationMs / 1000).toFixed(1)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[12px] text-slate-400">No runs recorded yet.</p>
        )}
      </div>

      {/* A2A Agent Card */}
      <div className="pt-5 border-t border-slate-100 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[13.5px] font-semibold text-slate-900">Agent Card (A2A)</h4>
            <p className="text-[12px] text-slate-500">
              Machine-readable passport describing this bot&apos;s identity, persona, tools, and governance.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleLoadCard()}
              disabled={cardBusy}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {cardBusy ? "Loading..." : agentCard ? "Refresh card" : "Preview JSON"}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCard()}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              Copy JSON
            </button>
          </div>
        </div>
        {agentCard && (
          <pre className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 overflow-x-auto max-h-64">
            {JSON.stringify(agentCard, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
};
