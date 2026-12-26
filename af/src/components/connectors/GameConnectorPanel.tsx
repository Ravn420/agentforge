import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ConnectorIcon } from "../../ConnectorIcon";
import { copyText } from "../../utils/clipboard";
import type {
  GameDevActionDef,
  GameDevActionResult,
  GameDevConnectorSpec,
  GameDevMaskedConfig,
} from "../../shared/gameDevTypes";

type PanelTab = "Actions" | "Presets" | "Settings";

interface GameConnectorPanelProps {
  connectorName: string | null;
  onClose: () => void;
  onConnectionChange: (name: string, connected: boolean) => void;
  notify: (msg: string) => void;
}

export const GameConnectorPanel: React.FC<GameConnectorPanelProps> = ({
  connectorName,
  onClose,
  onConnectionChange,
  notify,
}) => {
  const [loading, setLoading] = useState(false);
  const [spec, setSpec] = useState<GameDevConnectorSpec | null>(null);
  const [config, setConfig] = useState<GameDevMaskedConfig | null>(null);
  const [tab, setTab] = useState<PanelTab>("Actions");

  const [selectedActionId, setSelectedActionId] = useState<string>("");
  const [args, setArgs] = useState<Record<string, string>>({});
  const [confirmActionId, setConfirmActionId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<GameDevActionResult | null>(null);

  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    if (!connectorName) return;
    setLoading(true);
    setResult(null);
    setConfirmActionId(null);
    setConfirmClear(false);
    try {
      const res = await fetch(`/api/gamedev/connectors/${encodeURIComponent(connectorName)}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        notify(err?.error || `Could not load ${connectorName}`);
        return;
      }
      const data = await res.json();
      const loadedSpec: GameDevConnectorSpec = data.spec;
      const loadedCfg: GameDevMaskedConfig = data.config;
      setSpec(loadedSpec);
      setConfig(loadedCfg);
      setTab(
        loadedSpec.requiresKey && !loadedCfg.configured && loadedSpec.fields.length > 0
          ? "Settings"
          : "Actions"
      );
      const firstAction = loadedSpec.actions[0];
      setSelectedActionId(firstAction?.id || "");
      const defaults: Record<string, string> = {};
      if (firstAction) {
        for (const p of firstAction.params) {
          if (p.defaultValue !== undefined) defaults[p.name] = p.defaultValue;
          else if (p.type === "select" && p.options?.[0]) defaults[p.name] = p.options[0];
        }
      }
      setArgs(defaults);
      const initForm: Record<string, string> = {};
      for (const f of loadedSpec.fields) {
        initForm[f.key] = f.secret ? "" : loadedCfg.values[f.key] || "";
      }
      setFormValues(initForm);
    } catch (err: any) {
      notify(err?.message || `Failed to load ${connectorName}`);
    } finally {
      setLoading(false);
    }
  }, [connectorName, notify]);

  useEffect(() => {
    if (connectorName) load();
  }, [connectorName, load]);

  const selectedAction = useMemo(
    () => spec?.actions.find((a) => a.id === selectedActionId) || null,
    [spec, selectedActionId]
  );

  if (!connectorName) return null;

  const selectAction = (action: GameDevActionDef) => {
    setSelectedActionId(action.id);
    setConfirmActionId(null);
    setResult(null);
    const defaults: Record<string, string> = {};
    for (const p of action.params) {
      if (p.defaultValue !== undefined) defaults[p.name] = p.defaultValue;
      else if (p.type === "select" && p.options?.[0]) defaults[p.name] = p.options[0];
    }
    setArgs(defaults);
  };

  const runAction = async (action: GameDevActionDef, approved: boolean) => {
    if (!spec) return;
    if (action.requiresApproval && !approved) {
      setConfirmActionId(action.id);
      return;
    }
    setConfirmActionId(null);
    setRunning(true);
    setResult(null);
    try {
      const res = await fetch(`/api/gamedev/connectors/${encodeURIComponent(spec.id)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: action.id, args, approved }),
      });
      const json: GameDevActionResult = await res.json();
      setResult(json);
      if (json.ok) notify(`${action.name} completed (${json.durationMs} ms)`);
      else notify(json.error || `${action.name} failed`);
    } catch (err: any) {
      setResult({
        ok: false,
        connectorId: spec.id,
        actionId: action.id,
        durationMs: 0,
        error: err?.message || "Network error calling connector.",
      });
    } finally {
      setRunning(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spec) return;
    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      for (const f of spec.fields) {
        const val = (formValues[f.key] || "").trim();
        if (f.secret && !val) continue; // keep existing stored secret
        payload[f.key] = val;
      }
      const res = await fetch(`/api/gamedev/connectors/${encodeURIComponent(spec.id)}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        notify(json.error || "Failed to save configuration.");
        return;
      }
      setConfig(json.config);
      onConnectionChange(spec.name, Boolean(json.config?.configured));
      const clearedSecrets: Record<string, string> = { ...formValues };
      for (const f of spec.fields) {
        if (f.secret) clearedSecrets[f.key] = "";
      }
      setFormValues(clearedSecrets);
      notify(`${spec.name} settings saved on server`);
      setTab("Actions");
    } catch (err: any) {
      notify(err?.message || "Failed to save configuration.");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!spec) return;
    const res = await fetch(`/api/gamedev/connectors/${encodeURIComponent(spec.id)}/config`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (res.ok && json.ok) {
      setConfig(json.config);
      setConfirmClear(false);
      const empty: Record<string, string> = {};
      for (const f of spec.fields) empty[f.key] = "";
      setFormValues(empty);
      onConnectionChange(spec.name, Boolean(json.config?.configured));
      notify(`Cleared ${spec.name} credentials`);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await copyText(text);
      notify(`Copied ${label}`);
    } catch {
      notify("Could not copy to clipboard");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[90vh] sm:h-[84vh] bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-gray-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-gray-200 bg-gray-50 flex items-center justify-center shrink-0">
              <ConnectorIcon name={connectorName} size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold text-gray-900 truncate">
                  {spec?.name || connectorName}
                </h2>
                {spec && (
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      config?.ready ? "text-emerald-700" : "text-gray-500"
                    }`}
                  >
                    {config?.ready ? (spec.requiresKey ? "Configured" : "Ready (no key)") : "Needs setup"}
                  </span>
                )}
              </div>
              <p className="text-[12px] text-gray-500 truncate">
                {spec ? `${spec.category} · ${spec.architectureLabel}` : "Loading..."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-gray-500 hover:text-gray-900 hover:bg-gray-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 sm:px-6 border-b border-gray-200 bg-gray-50/60 flex items-center gap-1 shrink-0">
          {(["Actions", "Presets", "Settings"] as PanelTab[]).map((t) => {
            if (t === "Presets" && (!spec || spec.presets.length === 0)) return null;
            if (t === "Settings" && (!spec || spec.fields.length === 0)) return null;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  tab === t
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                {t}
                {t === "Actions" && spec ? ` (${spec.actions.length})` : ""}
                {t === "Presets" && spec ? ` (${spec.presets.length})` : ""}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading || !spec ? (
            <div className="py-12 text-center text-[13px] text-gray-500">
              Loading {connectorName} studio...
            </div>
          ) : (
            <div className="space-y-4">
              {spec.notes && spec.notes.length > 0 && (
                <div className="space-y-1.5">
                  {spec.notes.map((n, i) => (
                    <div
                      key={i}
                      className="text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2"
                    >
                      {n}
                    </div>
                  ))}
                </div>
              )}

              {tab === "Actions" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5 rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden h-fit">
                    {spec.actions.map((a) => {
                      const active = selectedActionId === a.id;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => selectAction(a)}
                          className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer ${
                            active ? "bg-slate-900 text-white" : "bg-white hover:bg-gray-50 text-gray-900"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium truncate">{a.name}</span>
                            {a.requiresApproval && (
                              <span
                                className={`text-[10.5px] font-medium shrink-0 ${
                                  active ? "text-amber-300" : "text-amber-700"
                                }`}
                              >
                                Approval
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11.5px] mt-0.5 line-clamp-2 ${
                              active ? "text-slate-300" : "text-gray-500"
                            }`}
                          >
                            {a.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="lg:col-span-7 space-y-4">
                    {selectedAction && (
                      <div className="rounded-xl border border-gray-200 p-4 space-y-4">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-[14px] font-semibold text-gray-900">
                              {selectedAction.name}
                            </h3>
                            <span className="text-[11px] font-mono text-gray-500">
                              {selectedAction.id}
                            </span>
                          </div>
                          <p className="text-[12.5px] text-gray-600 mt-1">
                            {selectedAction.description}
                          </p>
                        </div>

                        {selectedAction.params.length > 0 && (
                          <div className="space-y-3">
                            {selectedAction.params.map((p) => (
                              <label key={p.name} className="block">
                                <span className="text-[11.5px] font-medium text-gray-700">
                                  {p.label}
                                  {p.required ? " *" : ""}
                                </span>
                                {p.type === "select" ? (
                                  <select
                                    value={args[p.name] ?? p.options?.[0] ?? ""}
                                    onChange={(e) =>
                                      setArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                    }
                                    className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] bg-white outline-none focus:border-slate-900"
                                  >
                                    {(p.options || []).map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                ) : p.type === "textarea" || p.type === "json" ? (
                                  <textarea
                                    rows={p.type === "textarea" ? 5 : 4}
                                    value={args[p.name] ?? ""}
                                    onChange={(e) =>
                                      setArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                    }
                                    placeholder={p.placeholder}
                                    className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-mono outline-none focus:border-slate-900"
                                  />
                                ) : (
                                  <input
                                    type={p.type === "number" ? "number" : "text"}
                                    value={args[p.name] ?? ""}
                                    onChange={(e) =>
                                      setArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                    }
                                    placeholder={p.placeholder}
                                    className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                                  />
                                )}
                              </label>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {confirmActionId === selectedAction.id ? (
                            <>
                              <span className="text-[12px] text-amber-800">
                                This may modify live state or spend provider credits. Proceed?
                              </span>
                              <button
                                type="button"
                                onClick={() => runAction(selectedAction, true)}
                                disabled={running}
                                className="px-3.5 py-2 rounded-lg bg-amber-600 text-white text-[12.5px] font-medium hover:bg-amber-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                {running ? "Running..." : "Confirm & run"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmActionId(null)}
                                className="px-3 py-2 rounded-lg border border-gray-200 text-[12.5px] text-gray-600 hover:bg-gray-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => runAction(selectedAction, false)}
                              disabled={running}
                              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-[12.5px] font-medium hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              {running
                                ? "Running..."
                                : selectedAction.requiresApproval
                                ? "Review & run"
                                : "Run action"}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {result && (
                      <div className="rounded-xl border border-gray-200 overflow-hidden">
                        <div
                          className={`px-3.5 py-2 flex items-center justify-between text-[12px] border-b border-gray-200 ${
                            result.ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900"
                          }`}
                        >
                          <span className="font-medium tabular-nums">
                            {result.ok ? "Success" : "Failed"}
                            {result.upstreamStatus ? ` · HTTP ${result.upstreamStatus}` : ""}
                            {` · ${result.durationMs} ms`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                typeof result.data === "string"
                                  ? result.data
                                  : JSON.stringify(result.ok ? result.data : result, null, 2),
                                "output"
                              )
                            }
                            className="text-[11.5px] underline cursor-pointer"
                          >
                            Copy
                          </button>
                        </div>

                        {result.error && (
                          <div className="px-3.5 py-2.5 text-[12.5px] text-rose-800 bg-white border-b border-gray-100">
                            {result.error}
                          </div>
                        )}

                        {result.audioBase64 && (
                          <div className="p-3.5 bg-white border-b border-gray-100 space-y-2">
                            <div className="text-[12px] font-medium text-gray-800">
                              Generated Audio Preview
                            </div>
                            <audio
                              controls
                              className="w-full"
                              src={`data:${result.audioMime || "audio/mpeg"};base64,${result.audioBase64}`}
                            />
                          </div>
                        )}

                        {result.data !== undefined && (
                          <pre className="p-3.5 text-[11.5px] font-mono text-gray-800 bg-gray-50 overflow-x-auto max-h-96 whitespace-pre-wrap break-words">
                            {typeof result.data === "string"
                              ? result.data
                              : JSON.stringify(result.data, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === "Presets" && (
                <div className="space-y-3">
                  {spec.presets.map((p) => (
                    <div key={p.id} className="rounded-xl border border-gray-200 overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-gray-900 truncate">
                            {p.title} · <span className="font-normal text-gray-500">{p.category}</span>
                          </div>
                          <div className="text-[11.5px] text-gray-500 truncate">{p.description}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(p.content, p.title)}
                          className="text-[11.5px] font-medium text-slate-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Copy
                        </button>
                      </div>
                      <pre className="p-3.5 text-[11.5px] font-mono text-gray-800 overflow-x-auto bg-white whitespace-pre-wrap break-all">
                        {p.content}
                      </pre>
                    </div>
                  ))}
                </div>
              )}

              {tab === "Settings" && (
                <form onSubmit={handleSave} className="space-y-4 max-w-2xl">
                  <div className="text-[12.5px] text-gray-600">
                    {spec.authHint}. Secrets are stored strictly on the server and never returned to the browser.
                  </div>
                  <div className="space-y-3">
                    {spec.fields.map((f) => {
                      const savedSecret = f.secret ? config?.secretFlags[f.key] : null;
                      return (
                        <label key={f.key} className="block">
                          <span className="text-[12px] font-medium text-gray-700">
                            {f.label}
                            {f.required ? " *" : ""}
                            {savedSecret?.saved ? ` (saved: ${savedSecret.preview})` : ""}
                          </span>
                          {f.multiline ? (
                            <textarea
                              rows={5}
                              value={formValues[f.key] || ""}
                              onChange={(e) =>
                                setFormValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                              }
                              placeholder={
                                savedSecret?.saved
                                  ? "Leave blank to keep saved secret"
                                  : f.placeholder || ""
                              }
                              className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-mono outline-none focus:border-slate-900"
                            />
                          ) : (
                            <input
                              type={f.secret ? "password" : "text"}
                              value={formValues[f.key] || ""}
                              onChange={(e) =>
                                setFormValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                              }
                              placeholder={
                                savedSecret?.saved
                                  ? "Leave blank to keep saved secret"
                                  : f.placeholder || ""
                              }
                              autoComplete="off"
                              className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white text-[13px] font-medium hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save settings"}
                    </button>

                    {!confirmClear ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClear(true)}
                        className="px-3.5 py-2 rounded-xl border border-gray-200 text-[12.5px] font-medium text-rose-600 hover:bg-rose-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Clear credentials
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-[12px] text-rose-700">Delete saved keys?</span>
                        <button
                          type="button"
                          onClick={handleClear}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[12px] font-medium cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClear(false)}
                          className="px-3 py-1.5 rounded-lg border border-gray-200 text-[12px] text-gray-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
