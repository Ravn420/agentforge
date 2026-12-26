import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ConnectorIcon } from "../../ConnectorIcon";
import { copyText } from "../../utils/clipboard";
import type {
  UnityActionResult,
  UnityCapability,
  UnityCapabilityGroup,
  UnityCommandPreset,
  UnityMaskedConfig,
  UnitySqlTemplate,
  UnityTestResult,
} from "../../shared/unityTypes";

type StudioTab = "Overview" | UnityCapabilityGroup | "Settings";

const TABS: StudioTab[] = [
  "Overview",
  "DevOps",
  "Live-Ops",
  "Assets & Design",
  "Multiplayer & Voice",
  "Analytics & Ads",
  "Editor & CLI",
  "Settings",
];

interface UnityConnectorPanelProps {
  open: boolean;
  onClose: () => void;
  onConnectionChange: (connected: boolean) => void;
  notify: (msg: string) => void;
}

const EMPTY_FORM = {
  organizationId: "",
  projectId: "",
  environmentId: "",
  environmentName: "production",
  serviceAccountKeyId: "",
  serviceAccountSecretKey: "",
  buildApiKey: "",
  plasticOrg: "",
  plasticServerUrl: "",
  levelPlaySecretKey: "",
  levelPlayRefreshToken: "",
  vivoxDomain: "",
  vivoxIssuer: "",
  vivoxSecret: "",
  mcpBridgeUrl: "",
  mcpToken: "",
};

export const UnityConnectorPanel: React.FC<UnityConnectorPanelProps> = ({
  open,
  onClose,
  onConnectionChange,
  notify,
}) => {
  const [tab, setTab] = useState<StudioTab>("Overview");
  const [loading, setLoading] = useState(false);
  const [config, setConfig] = useState<UnityMaskedConfig | null>(null);
  const [capabilities, setCapabilities] = useState<UnityCapability[]>([]);
  const [sqlTemplates, setSqlTemplates] = useState<UnitySqlTemplate[]>([]);
  const [commandPresets, setCommandPresets] = useState<UnityCommandPreset[]>([]);
  const [notices, setNotices] = useState<string[]>([]);

  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<UnityTestResult | null>(null);

  const [selectedActionId, setSelectedActionId] = useState<string>("builds.listTargets");
  const [actionArgs, setActionArgs] = useState<Record<string, string>>({});
  const [confirmActionId, setConfirmActionId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [actionResult, setActionResult] = useState<UnityActionResult | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, capRes] = await Promise.all([
        fetch("/api/unity/config"),
        fetch("/api/unity/capabilities"),
      ]);
      if (cfgRes.ok) {
        const cfg: UnityMaskedConfig = await cfgRes.json();
        setConfig(cfg);
        onConnectionChange(cfg.connected);
        setForm((prev) => ({
          ...prev,
          organizationId: cfg.organizationId || "",
          projectId: cfg.projectId || "",
          environmentId: cfg.environmentId || "",
          environmentName: cfg.environmentName || "production",
          plasticOrg: cfg.plasticOrg || "",
          plasticServerUrl: cfg.plasticServerUrl || "",
          vivoxDomain: cfg.vivoxDomain || "",
          vivoxIssuer: cfg.vivoxIssuer || "",
          mcpBridgeUrl: cfg.mcpBridgeUrl || "",
          serviceAccountKeyId: "",
          serviceAccountSecretKey: "",
          buildApiKey: "",
          levelPlaySecretKey: "",
          levelPlayRefreshToken: "",
          vivoxSecret: "",
          mcpToken: "",
        }));
      }
      if (capRes.ok) {
        const caps = await capRes.json();
        setCapabilities(Array.isArray(caps.capabilities) ? caps.capabilities : []);
        setSqlTemplates(Array.isArray(caps.sqlTemplates) ? caps.sqlTemplates : []);
        setCommandPresets(Array.isArray(caps.commandPresets) ? caps.commandPresets : []);
        setNotices(Array.isArray(caps.notices) ? caps.notices : []);
      }
    } catch (err: any) {
      notify(err?.message || "Failed to load Unity connector details.");
    } finally {
      setLoading(false);
    }
  }, [notify, onConnectionChange]);

  useEffect(() => {
    if (open) {
      loadData();
      setConfirmActionId(null);
      setConfirmClear(false);
    }
  }, [open, loadData]);

  const groupCaps = useMemo(() => {
    if (tab === "Overview" || tab === "Settings") return [];
    return capabilities.filter((c) => c.group === tab);
  }, [capabilities, tab]);

  useEffect(() => {
    if (groupCaps.length > 0 && !groupCaps.some((c) => c.id === selectedActionId)) {
      setSelectedActionId(groupCaps[0].id);
      setActionArgs({});
      setConfirmActionId(null);
      setActionResult(null);
    }
  }, [groupCaps, selectedActionId]);

  const selectedCap = useMemo(
    () => capabilities.find((c) => c.id === selectedActionId) || null,
    [capabilities, selectedActionId]
  );

  if (!open) return null;

  const runAction = async (cap: UnityCapability, approved: boolean) => {
    if (cap.requiresApproval && !approved) {
      setConfirmActionId(cap.id);
      return;
    }
    setConfirmActionId(null);
    setRunning(true);
    setActionResult(null);
    try {
      const res = await fetch("/api/unity/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: cap.id,
          args: actionArgs,
          approved,
        }),
      });
      const json: UnityActionResult = await res.json();
      setActionResult(json);
      if (json.ok) {
        notify(`${cap.name} completed (${json.durationMs} ms)`);
      } else {
        notify(json.error || `${cap.name} failed`);
      }
    } catch (err: any) {
      setActionResult({
        ok: false,
        action: cap.id,
        durationMs: 0,
        error: err?.message || "Network error calling Unity connector.",
      });
    } finally {
      setRunning(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, string> = {
        organizationId: form.organizationId,
        projectId: form.projectId,
        environmentId: form.environmentId,
        environmentName: form.environmentName,
        plasticOrg: form.plasticOrg,
        plasticServerUrl: form.plasticServerUrl,
        vivoxDomain: form.vivoxDomain,
        vivoxIssuer: form.vivoxIssuer,
        mcpBridgeUrl: form.mcpBridgeUrl,
      };
      // Only transmit non-empty secret inputs so existing stored keys stay intact
      if (form.serviceAccountKeyId.trim()) payload.serviceAccountKeyId = form.serviceAccountKeyId.trim();
      if (form.serviceAccountSecretKey.trim()) payload.serviceAccountSecretKey = form.serviceAccountSecretKey.trim();
      if (form.buildApiKey.trim()) payload.buildApiKey = form.buildApiKey.trim();
      if (form.levelPlaySecretKey.trim()) payload.levelPlaySecretKey = form.levelPlaySecretKey.trim();
      if (form.levelPlayRefreshToken.trim()) payload.levelPlayRefreshToken = form.levelPlayRefreshToken.trim();
      if (form.vivoxSecret.trim()) payload.vivoxSecret = form.vivoxSecret.trim();
      if (form.mcpToken.trim()) payload.mcpToken = form.mcpToken.trim();

      const res = await fetch("/api/unity/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        notify(json.error || "Failed to save Unity settings.");
        return;
      }
      setConfig(json.config);
      onConnectionChange(Boolean(json.config?.connected));
      setForm((prev) => ({
        ...prev,
        serviceAccountKeyId: "",
        serviceAccountSecretKey: "",
        buildApiKey: "",
        levelPlaySecretKey: "",
        levelPlayRefreshToken: "",
        vivoxSecret: "",
        mcpToken: "",
      }));
      notify("Unity connector settings saved on server");
    } catch (err: any) {
      notify(err?.message || "Failed to save Unity settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearConfig = async () => {
    try {
      const res = await fetch("/api/unity/config", { method: "DELETE" });
      const json = await res.json();
      if (res.ok && json.ok) {
        setConfig(json.config);
        setForm(EMPTY_FORM);
        setTestResult(null);
        setConfirmClear(false);
        onConnectionChange(false);
        notify("Disconnected Unity and cleared saved credentials");
      }
    } catch (err: any) {
      notify(err?.message || "Failed to clear Unity settings.");
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/unity/test", { method: "POST" });
      const json: UnityTestResult = await res.json();
      setTestResult(json);
      notify(json.ok ? "Unity live check passed" : "No Unity services authenticated yet");
    } catch (err: any) {
      notify(err?.message || "Connectivity check failed.");
    } finally {
      setTesting(false);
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

  const statusRows = [
    {
      label: "Unity Cloud Service Account",
      detail: config?.hasServiceAccount
        ? `Key ${config.serviceAccountKeyIdMasked} · Remote Config, Cloud Code, Economy, Cloud Save, Leaderboards, CCD, Assets, Matchmaker, Lobby, Diagnostics`
        : "Required for most Unity Gaming Services APIs",
      ready: Boolean(config?.hasServiceAccount),
    },
    {
      label: "Build Automation API Key",
      detail: config?.hasBuildApiKey
        ? "Configured · Cloud builds, targets, logs, and cancellations"
        : "Optional · Unity Cloud → DevOps → Settings",
      ready: Boolean(config?.hasBuildApiKey),
    },
    {
      label: "LevelPlay Ads Reporting",
      detail: config?.hasLevelPlay
        ? "Configured · Mediation revenue, impressions, and eCPM"
        : "Optional · Separate Refresh Token & Secret Key",
      ready: Boolean(config?.hasLevelPlay),
    },
    {
      label: "Vivox Voice Token Signing",
      detail: config?.hasVivoxSecret && config?.vivoxIssuer && config?.vivoxDomain
        ? `Configured · ${config.vivoxDomain}`
        : "Optional · Real server-side HS256 JWT token signer",
      ready: Boolean(config?.hasVivoxSecret && config?.vivoxIssuer && config?.vivoxDomain),
    },
    {
      label: "Unity Editor MCP Bridge",
      detail: config?.mcpBridgeUrl
        ? `Endpoint: ${config.mcpBridgeUrl}`
        : "Optional · Scene, Prefabs, C# scripts, Console & Play Mode bridge",
      ready: Boolean(config?.mcpBridgeUrl),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[92vh] sm:h-[86vh] bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-gray-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-gray-200 bg-gray-50 flex items-center justify-center shrink-0">
              <ConnectorIcon name="Unity" size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold text-gray-900 truncate">
                  Unity Game Studio
                </h2>
                <span
                  className={`text-[11px] font-medium whitespace-nowrap ${
                    config?.connected ? "text-emerald-700" : "text-gray-500"
                  }`}
                >
                  {config?.connected ? "Connected" : "Setup needed"}
                </span>
              </div>
              <p className="text-[12px] text-gray-500 truncate">
                {capabilities.length} live game-development capabilities across DevOps, Live-Ops, Assets, Multiplayer, Analytics & Editor Bridge
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-[12px] font-medium text-gray-800 hover:bg-gray-50 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {testing ? "Testing..." : "Test connection"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-gray-500 hover:text-gray-900 hover:bg-gray-100 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Close Unity Game Studio"
            >
              Close
            </button>
          </div>
        </div>

        {/* Tab Strip */}
        <div className="px-4 sm:px-6 border-b border-gray-200 bg-gray-50/60 flex items-center gap-1 overflow-x-auto shrink-0">
          {TABS.map((t) => {
            const active = tab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-white">
          {loading && !config ? (
            <div className="py-12 text-center text-[13px] text-gray-500">
              Loading Unity connector...
            </div>
          ) : tab === "Overview" ? (
            <div className="space-y-5 max-w-4xl">
              <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
                {statusRows.map((row) => (
                  <div
                    key={row.label}
                    className="px-4 py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-gray-900">{row.label}</div>
                      <div className="text-[12px] text-gray-500 truncate">{row.detail}</div>
                    </div>
                    <span
                      className={`text-[12px] font-medium whitespace-nowrap shrink-0 tabular-nums ${
                        row.ready ? "text-emerald-700" : "text-gray-400"
                      }`}
                    >
                      {row.ready ? "Ready" : "Not set"}
                    </span>
                  </div>
                ))}
              </div>

              {testResult && (
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-gray-900">
                      Live Connectivity Check
                    </span>
                    <span className="text-gray-500 tabular-nums">
                      {new Date(testResult.checkedAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="divide-y divide-gray-200/70">
                    {testResult.checks.map((c) => (
                      <div key={c.service} className="py-2 flex items-start justify-between gap-3 text-[12px]">
                        <div>
                          <div className="font-medium text-gray-900">{c.service}</div>
                          <div className="text-gray-600">{c.message}</div>
                        </div>
                        <span
                          className={`font-medium whitespace-nowrap shrink-0 tabular-nums ${
                            c.ok ? "text-emerald-700" : c.configured ? "text-rose-600" : "text-gray-400"
                          }`}
                        >
                          {c.ok ? `OK${c.status ? ` (${c.status})` : ""}` : c.configured ? "Failed" : "Skipped"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    ["DevOps", "Build Automation, CCD buckets & releases, Plastic SCM repos/branches/changesets"],
                    ["Live-Ops", "Remote Config, Cloud Code, Economy, Cloud Save, Leaderboards, Player Auth"],
                    ["Assets & Design", "Cloud Asset Manager search/create and localization configuration audits"],
                    ["Multiplayer & Voice", "Matchmaker queues, Lobby queries, and server-signed Vivox JWT tokens"],
                    ["Analytics & Ads", "Cloud Diagnostics crashes, Analytics collect events, SQL templates, LevelPlay revenue"],
                    ["Editor & CLI", "Unity MCP Bridge proxy (Scene, C#, Prefabs, Play Mode) & batchmode CLI presets"],
                  ] as Array<[StudioTab, string]>
                ).map(([label, desc]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setTab(label)}
                    className="text-left p-3.5 rounded-xl border border-gray-200 hover:border-slate-400 hover:bg-gray-50 transition-colors cursor-pointer"
                  >
                    <div className="text-[13px] font-semibold text-gray-900">{label}</div>
                    <div className="text-[12px] text-gray-500 mt-1 leading-relaxed">{desc}</div>
                  </button>
                ))}
              </div>

              {notices.map((n, idx) => (
                <div
                  key={idx}
                  className="text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5"
                >
                  {n}
                </div>
              ))}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTab("Settings")}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-[12.5px] font-medium hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Configure credentials
                </button>
                <button
                  type="button"
                  onClick={() => setTab("Editor & CLI")}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-gray-800 text-[12.5px] font-medium hover:bg-gray-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View CLI & MCP templates
                </button>
              </div>
            </div>
          ) : tab === "Settings" ? (
            <form onSubmit={handleSaveSettings} className="space-y-5 max-w-3xl">
              <div className="text-[12.5px] text-gray-600">
                Credentials are saved strictly on the server and never returned to the browser. Leave secret inputs blank to keep existing saved values.
              </div>

              <div className="rounded-xl border border-gray-200 p-4 space-y-3">
                <h3 className="text-[13px] font-semibold text-gray-900">Unity Cloud Core & Service Account</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Organization ID</span>
                    <input
                      value={form.organizationId}
                      onChange={(e) => setForm((f) => ({ ...f, organizationId: e.target.value }))}
                      placeholder="1234567890"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Project ID</span>
                    <input
                      value={form.projectId}
                      onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}
                      placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Default Environment ID</span>
                    <input
                      value={form.environmentId}
                      onChange={(e) => setForm((f) => ({ ...f, environmentId: e.target.value }))}
                      placeholder="Required for UGS Live-Ops APIs"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Environment Name</span>
                    <input
                      value={form.environmentName}
                      onChange={(e) => setForm((f) => ({ ...f, environmentName: e.target.value }))}
                      placeholder="production"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">
                      Service Account Key ID {config?.hasServiceAccount ? `(saved: ${config.serviceAccountKeyIdMasked})` : ""}
                    </span>
                    <input
                      value={form.serviceAccountKeyId}
                      onChange={(e) => setForm((f) => ({ ...f, serviceAccountKeyId: e.target.value }))}
                      placeholder={config?.hasServiceAccount ? "Leave blank to keep saved" : "Key ID"}
                      autoComplete="off"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">
                      Service Account Secret Key {config?.hasServiceAccount ? "(saved)" : ""}
                    </span>
                    <input
                      type="password"
                      value={form.serviceAccountSecretKey}
                      onChange={(e) => setForm((f) => ({ ...f, serviceAccountSecretKey: e.target.value }))}
                      placeholder={config?.hasServiceAccount ? "Leave blank to keep saved" : "Secret Key"}
                      autoComplete="off"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-4 space-y-3">
                <h3 className="text-[13px] font-semibold text-gray-900">DevOps: Build Automation & Version Control</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block sm:col-span-2">
                    <span className="text-[11.5px] font-medium text-gray-600">
                      Build Automation API Key {config?.hasBuildApiKey ? "(saved)" : ""}
                    </span>
                    <input
                      type="password"
                      value={form.buildApiKey}
                      onChange={(e) => setForm((f) => ({ ...f, buildApiKey: e.target.value }))}
                      placeholder={config?.hasBuildApiKey ? "Leave blank to keep saved" : "Unity Cloud → DevOps → Settings → API Key"}
                      autoComplete="off"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Plastic SCM Org (optional)</span>
                    <input
                      value={form.plasticOrg}
                      onChange={(e) => setForm((f) => ({ ...f, plasticOrg: e.target.value }))}
                      placeholder="Defaults to Organization ID"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Plastic SCM Server URL (optional https)</span>
                    <input
                      value={form.plasticServerUrl}
                      onChange={(e) => setForm((f) => ({ ...f, plasticServerUrl: e.target.value }))}
                      placeholder="https://cloud.plasticscm.com/..."
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-4 space-y-3">
                <h3 className="text-[13px] font-semibold text-gray-900">LevelPlay Ads Reporting & Vivox Voice</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">
                      LevelPlay Secret Key {config?.hasLevelPlay ? "(saved)" : ""}
                    </span>
                    <input
                      type="password"
                      value={form.levelPlaySecretKey}
                      onChange={(e) => setForm((f) => ({ ...f, levelPlaySecretKey: e.target.value }))}
                      placeholder={config?.hasLevelPlay ? "Leave blank to keep saved" : "Secret Key"}
                      autoComplete="off"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">
                      LevelPlay Refresh Token {config?.hasLevelPlay ? "(saved)" : ""}
                    </span>
                    <input
                      type="password"
                      value={form.levelPlayRefreshToken}
                      onChange={(e) => setForm((f) => ({ ...f, levelPlayRefreshToken: e.target.value }))}
                      placeholder={config?.hasLevelPlay ? "Leave blank to keep saved" : "Refresh Token"}
                      autoComplete="off"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Vivox Domain</span>
                    <input
                      value={form.vivoxDomain}
                      onChange={(e) => setForm((f) => ({ ...f, vivoxDomain: e.target.value }))}
                      placeholder="mtu1xp.vivox.com"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">Vivox Issuer</span>
                    <input
                      value={form.vivoxIssuer}
                      onChange={(e) => setForm((f) => ({ ...f, vivoxIssuer: e.target.value }))}
                      placeholder="issuer-name"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-[11.5px] font-medium text-gray-600">
                      Vivox Secret Key {config?.hasVivoxSecret ? "(saved)" : ""}
                    </span>
                    <input
                      type="password"
                      value={form.vivoxSecret}
                      onChange={(e) => setForm((f) => ({ ...f, vivoxSecret: e.target.value }))}
                      placeholder={config?.hasVivoxSecret ? "Leave blank to keep saved" : "Token signing key"}
                      autoComplete="off"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-4 space-y-3">
                <h3 className="text-[13px] font-semibold text-gray-900">Unity Editor MCP Bridge (optional)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">MCP Bridge URL</span>
                    <input
                      value={form.mcpBridgeUrl}
                      onChange={(e) => setForm((f) => ({ ...f, mcpBridgeUrl: e.target.value }))}
                      placeholder="https://your-tunnel.example/mcp"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-gray-600">
                      Bearer Token {config?.hasMcpToken ? "(saved)" : "(optional)"}
                    </span>
                    <input
                      type="password"
                      value={form.mcpToken}
                      onChange={(e) => setForm((f) => ({ ...f, mcpToken: e.target.value }))}
                      placeholder={config?.hasMcpToken ? "Leave blank to keep saved" : "Optional auth token"}
                      autoComplete="off"
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-slate-900"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
                    <span className="text-[12px] text-rose-700">Delete saved Unity keys?</span>
                    <button
                      type="button"
                      onClick={handleClearConfig}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[12px] font-medium hover:bg-rose-700 cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 text-[12px] text-gray-600 hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Action list */}
                <div className="lg:col-span-5 rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden h-fit">
                  {groupCaps.map((cap) => {
                    const active = selectedActionId === cap.id;
                    return (
                      <button
                        key={cap.id}
                        type="button"
                        onClick={() => {
                          setSelectedActionId(cap.id);
                          setActionArgs({});
                          setConfirmActionId(null);
                          setActionResult(null);
                        }}
                        className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer ${
                          active ? "bg-slate-900 text-white" : "bg-white hover:bg-gray-50 text-gray-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-medium truncate">{cap.name}</span>
                          {cap.requiresApproval && (
                            <span
                              className={`text-[10.5px] font-medium whitespace-nowrap shrink-0 ${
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
                          {cap.description}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Action Runner */}
                <div className="lg:col-span-7 space-y-4">
                  {selectedCap && (
                    <div className="rounded-xl border border-gray-200 p-4 space-y-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[14px] font-semibold text-gray-900">
                            {selectedCap.name}
                          </h3>
                          <span className="text-[11px] font-mono text-gray-500">
                            {selectedCap.id}
                          </span>
                        </div>
                        <p className="text-[12.5px] text-gray-600 mt-1">
                          {selectedCap.description}
                        </p>
                      </div>

                      {selectedCap.params.length > 0 && (
                        <div className="space-y-3">
                          {selectedCap.params.map((p) => (
                            <label key={p.name} className="block">
                              <span className="text-[11.5px] font-medium text-gray-700">
                                {p.label}
                                {p.required ? " *" : ""}
                              </span>
                              {p.type === "select" ? (
                                <select
                                  value={actionArgs[p.name] ?? p.options?.[0] ?? ""}
                                  onChange={(e) =>
                                    setActionArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                  }
                                  className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] bg-white outline-none focus:border-slate-900"
                                >
                                  {(p.options || []).map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : p.type === "json" ? (
                                <textarea
                                  rows={4}
                                  value={actionArgs[p.name] ?? ""}
                                  onChange={(e) =>
                                    setActionArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                  }
                                  placeholder={p.placeholder}
                                  className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-mono outline-none focus:border-slate-900"
                                />
                              ) : (
                                <input
                                  type="text"
                                  value={actionArgs[p.name] ?? ""}
                                  onChange={(e) =>
                                    setActionArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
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
                        {confirmActionId === selectedCap.id ? (
                          <>
                            <span className="text-[12px] text-amber-800">
                              This modifies live Unity state. Continue?
                            </span>
                            <button
                              type="button"
                              onClick={() => runAction(selectedCap, true)}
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
                            onClick={() => runAction(selectedCap, false)}
                            disabled={running}
                            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-[12.5px] font-medium hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {running
                              ? "Running..."
                              : selectedCap.requiresApproval
                              ? "Review & run"
                              : "Run action"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {actionResult && (
                    <div className="rounded-xl border border-gray-200 overflow-hidden">
                      <div
                        className={`px-3.5 py-2 flex items-center justify-between text-[12px] border-b border-gray-200 ${
                          actionResult.ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900"
                        }`}
                      >
                        <span className="font-medium tabular-nums">
                          {actionResult.ok ? "Success" : "Failed"}
                          {actionResult.upstreamStatus ? ` · HTTP ${actionResult.upstreamStatus}` : ""}
                          {` · ${actionResult.durationMs} ms`}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              typeof actionResult.data === "string"
                                ? actionResult.data
                                : JSON.stringify(actionResult.ok ? actionResult.data : actionResult, null, 2),
                              "output"
                            )
                          }
                          className="text-[11.5px] underline cursor-pointer"
                        >
                          Copy
                        </button>
                      </div>
                      {actionResult.error && (
                        <div className="px-3.5 py-2.5 text-[12.5px] text-rose-800 bg-white border-b border-gray-100">
                          <div>{actionResult.error}</div>
                          {actionResult.hint && (
                            <div className="text-[11.5px] text-gray-500 mt-1">{actionResult.hint}</div>
                          )}
                        </div>
                      )}
                      {actionResult.data !== undefined && (
                        <pre className="p-3.5 text-[11.5px] font-mono text-gray-800 bg-gray-50 overflow-x-auto max-h-80 whitespace-pre-wrap break-words">
                          {typeof actionResult.data === "string"
                            ? actionResult.data
                            : JSON.stringify(actionResult.data, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Extra Reference Panels */}
              {tab === "Analytics & Ads" && sqlTemplates.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-gray-100">
                  <h3 className="text-[13px] font-semibold text-gray-900">
                    UGS Data Explorer SQL Templates
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {sqlTemplates.map((tpl) => (
                      <div key={tpl.id} className="rounded-xl border border-gray-200 overflow-hidden">
                        <div className="px-3.5 py-2.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-semibold text-gray-900 truncate">{tpl.title}</div>
                            <div className="text-[11px] text-gray-500 truncate">{tpl.description}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(tpl.sql, tpl.title)}
                            className="text-[11.5px] font-medium text-slate-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Copy SQL
                          </button>
                        </div>
                        <pre className="p-3 text-[11px] font-mono text-gray-700 overflow-x-auto max-h-40 bg-white">
                          {tpl.sql}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === "Editor & CLI" && commandPresets.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-gray-100">
                  <h3 className="text-[13px] font-semibold text-gray-900">
                    Unity CLI Batchmode & Custom McpToolRegistry Templates
                  </h3>
                  <div className="space-y-3">
                    {commandPresets.map((preset) => (
                      <div key={preset.id} className="rounded-xl border border-gray-200 overflow-hidden">
                        <div className="px-3.5 py-2.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-semibold text-gray-900 truncate">
                              {preset.title} · <span className="font-normal text-gray-500">{preset.category}</span>
                            </div>
                            <div className="text-[11px] text-gray-500 truncate">{preset.description}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(preset.command, preset.title)}
                            className="text-[11.5px] font-medium text-slate-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Copy
                          </button>
                        </div>
                        <pre className="p-3 text-[11px] font-mono text-gray-800 overflow-x-auto bg-white whitespace-pre-wrap break-all">
                          {preset.command}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
