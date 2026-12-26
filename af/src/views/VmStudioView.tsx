import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ICONS } from "../components/Icons";
import { vmApi } from "../utils/vmApi";
import type {
  GitHubRunJob,
  GitHubRunSummary,
  GitHubWorkflowInstallItem,
  VmActionType,
  VmArch,
  VmArtifactContent,
  VmOs,
  VmProfile,
  VmProviderId,
  VmProviderPublicStatus,
  VmSnapshot,
} from "../shared/vmTypes";

type VmTab = "machines" | "providers" | "images";

interface VmStudioViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  notify: (msg: string) => void;
}

const OS_META: Record<VmOs, { label: string; short: string; color: string }> = {
  windows: { label: "Windows", short: "Win", color: "text-sky-700 bg-sky-50 border-sky-200" },
  linux: { label: "Linux", short: "Linux", color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  macos: { label: "macOS (Apple OS)", short: "macOS", color: "text-slate-800 bg-slate-100 border-slate-300" },
  ios: { label: "iOS", short: "iOS", color: "text-indigo-700 bg-indigo-50 border-indigo-200" },
};

const OsIcon: React.FC<{ os: VmOs; className?: string }> = ({ os, className = "w-5 h-5" }) => {
  if (os === "windows") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d="M3 5.5 10.7 4.4v7H3v-5.9zm0 13 7.7 1.1v-7H3v5.9zm8.8 1.2L21 21v-8.4h-9.2v7.1zm0-15.4v7.1H21V3l-9.2 1.3z" />
      </svg>
    );
  }
  if (os === "linux") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3c-2.8 0-4.5 2.4-4.5 5.4 0 2-.9 3.6-2 5.4-.9 1.4-1.2 3.4.3 4.2 1 .5 2.2.3 3.2.8.8.4 1.9.7 3 .7s2.2-.3 3-.7c1-.5 2.2-.3 3.2-.8 1.5-.8 1.2-2.8.3-4.2-1.1-1.8-2-3.4-2-5.4C16.5 5.4 14.8 3 12 3z" />
        <circle cx="10" cy="8.5" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="14" cy="8.5" r="0.8" fill="currentColor" stroke="none" />
        <path d="M10.5 11.2c.9.7 2.1.7 3 0" />
      </svg>
    );
  }
  if (os === "macos") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4.5" width="18" height="12.5" rx="2" />
        <path d="M8.5 20.5h7M12 17v3.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <line x1="10" y1="5.5" x2="14" y2="5.5" />
      <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" />
    </svg>
  );
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatMem(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB`;
  return `${mb} MB`;
}

interface ProviderFieldDef {
  key: string;
  label: string;
  placeholder: string;
  kind: "token" | "endpoint" | "meta";
  required?: boolean;
}

const PROVIDER_FIELDS: Record<Exclude<VmProviderId, "local">, ProviderFieldDef[]> = {
  proxmox: [
    { key: "endpointUrl", label: "Proxmox URL", placeholder: "https://pve.example.com:8006", kind: "endpoint", required: true },
    { key: "apiToken", label: "API Token (user@realm!id=secret)", placeholder: "root@pam!agentforge=...", kind: "token", required: true },
    { key: "node", label: "Default Node", placeholder: "pve", kind: "meta", required: true },
  ],
  digitalocean: [
    { key: "apiToken", label: "API Token (Bearer)", placeholder: "dop_v1_...", kind: "token", required: true },
    { key: "region", label: "Region", placeholder: "nyc3", kind: "meta" },
    { key: "size", label: "Droplet Size", placeholder: "s-2vcpu-4gb", kind: "meta" },
  ],
  hetzner: [
    { key: "apiToken", label: "API Token", placeholder: "Hetzner Cloud project token", kind: "token", required: true },
    { key: "location", label: "Location", placeholder: "nbg1", kind: "meta" },
    { key: "serverType", label: "Server Type", placeholder: "cx22", kind: "meta" },
  ],
  github_actions: [
    { key: "apiToken", label: "GitHub PAT (repo + workflow scope)", placeholder: "ghp_...", kind: "token", required: true },
    { key: "owner", label: "Repo Owner", placeholder: "your-org-or-user", kind: "meta", required: true },
    { key: "repo", label: "Repository Name", placeholder: "vm-runners", kind: "meta", required: true },
    { key: "ref", label: "Branch", placeholder: "main", kind: "meta" },
  ],
  corellium: [
    { key: "endpointUrl", label: "Corellium Domain URL", placeholder: "https://app.corellium.com", kind: "endpoint", required: true },
    { key: "apiToken", label: "API Token", placeholder: "Corellium bearer token", kind: "token", required: true },
    { key: "projectId", label: "Project ID", placeholder: "UUID of your Corellium project", kind: "meta", required: true },
  ],
};

export const VmStudioView: React.FC<VmStudioViewProps> = ({
  onBack,
  onOpenSidebar,
  notify,
}) => {
  const [tab, setTab] = useState<VmTab>("machines");
  const [snapshot, setSnapshot] = useState<VmSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [osFilter, setOsFilter] = useState<"all" | VmOs>("all");

  // Create / Edit modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [osDraft, setOsDraft] = useState<VmOs>("linux");
  const [imageDraft, setImageDraft] = useState("ubuntu-24.04");
  const [archDraft, setArchDraft] = useState<VmArch>("x86_64");
  const [vcpusDraft, setVcpusDraft] = useState(2);
  const [memoryDraft, setMemoryDraft] = useState(4096);
  const [diskDraft, setDiskDraft] = useState(40);
  const [userDraft, setUserDraft] = useState("agentforge");
  const [sshDraft, setSshDraft] = useState("");
  const [bootstrapDraft, setBootstrapDraft] = useState("");
  const [providerDraft, setProviderDraft] = useState<VmProviderId>("local");
  const [proxmoxNodeDraft, setProxmoxNodeDraft] = useState("");
  const [proxmoxTplDraft, setProxmoxTplDraft] = useState("");
  const [savingVm, setSavingVm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inspect / Run modal
  const [inspectVmId, setInspectVmId] = useState<string | null>(null);
  const [artifacts, setArtifacts] = useState<VmArtifactContent[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<string>("");
  const [loadingArtifacts, setLoadingArtifacts] = useState(false);
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<VmActionType | null>(null);
  const [lastActionResult, setLastActionResult] = useState<{
    ok: boolean;
    message: string;
    hint?: string;
  } | null>(null);

  // Provider forms
  const [providerForms, setProviderForms] = useState<Record<string, Record<string, string>>>({});
  const [savingProvId, setSavingProvId] = useState<VmProviderId | null>(null);
  const [testingProvId, setTestingProvId] = useState<VmProviderId | null>(null);

  // GitHub Actions turnkey workflow setup & live runs
  const [installingWf, setInstallingWf] = useState(false);
  const [wfResults, setWfResults] = useState<GitHubWorkflowInstallItem[] | null>(null);
  const [ghRuns, setGhRuns] = useState<GitHubRunSummary[]>([]);
  const [loadingGhRuns, setLoadingGhRuns] = useState(false);
  const [expandedRunJobs, setExpandedRunJobs] = useState<Record<number, GitHubRunJob[]>>({});
  const [loadingJobRunId, setLoadingJobRunId] = useState<number | null>(null);
  const [dispatchCommand, setDispatchCommand] = useState("");
  const [quickSuiteBusy, setQuickSuiteBusy] = useState(false);
  const [inspectJobs, setInspectJobs] = useState<GitHubRunJob[] | null>(null);
  const [loadingInspectJobs, setLoadingInspectJobs] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await vmApi.snapshot();
      setSnapshot(data);
      setError(null);
      setProviderForms((prev) => {
        const next = { ...prev };
        for (const p of data.providers) {
          if (p.id === "local") continue;
          if (!next[p.id]) {
            next[p.id] = {
              endpointUrl: p.endpointHint || "",
              apiToken: "",
              ...p.meta,
            };
          }
        }
        return next;
      });
    } catch (err: any) {
      setError(err?.message || "Failed to load VM Studio");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editorOpen && !savingVm) setEditorOpen(false);
      else if (inspectVmId && !actionBusy) setInspectVmId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editorOpen, savingVm, inspectVmId, actionBusy]);

  const inspectVm = snapshot?.vms.find((v) => v.id === inspectVmId) || null;

  const filteredVms = useMemo(() => {
    const list = snapshot?.vms || [];
    if (osFilter === "all") return list;
    return list.filter((v) => v.os === osFilter);
  }, [snapshot?.vms, osFilter]);

  const imagesForOs = useMemo(
    () => (snapshot?.catalog || []).filter((c) => c.os === osDraft),
    [snapshot?.catalog, osDraft]
  );

  const providersForOs = useMemo(
    () => (snapshot?.providers || []).filter((p) => p.supportedOs.includes(osDraft)),
    [snapshot?.providers, osDraft]
  );

  const applyOsPreset = (nextOs: VmOs) => {
    setOsDraft(nextOs);
    const firstImg = (snapshot?.catalog || []).find((c) => c.os === nextOs);
    if (firstImg) {
      setImageDraft(firstImg.id);
      setArchDraft(firstImg.defaultArch);
      setVcpusDraft(firstImg.defaultVcpus);
      setMemoryDraft(firstImg.defaultMemoryMb);
      setDiskDraft(firstImg.defaultDiskGb);
    }
    setUserDraft(nextOs === "windows" ? "agentuser" : nextOs === "macos" ? "admin" : "agentforge");
    const matching = (snapshot?.providers || []).filter((p) => p.supportedOs.includes(nextOs));
    if (!matching.some((p) => p.id === providerDraft)) {
      const configured = matching.find((p) => p.configured && p.id !== "local");
      setProviderDraft(configured?.id || matching[0]?.id || "local");
    }
  };

  const openNewVm = (presetOs: VmOs = "linux") => {
    setEditingId(null);
    setNameDraft("");
    setSshDraft("");
    setBootstrapDraft("");
    setProxmoxNodeDraft("");
    setProxmoxTplDraft("");
    setFormError(null);
    applyOsPreset(presetOs);
    setEditorOpen(true);
  };

  const openEditVm = (vm: VmProfile) => {
    setEditingId(vm.id);
    setNameDraft(vm.name);
    setOsDraft(vm.os);
    setImageDraft(vm.osImage);
    setArchDraft(vm.arch);
    setVcpusDraft(vm.vcpus);
    setMemoryDraft(vm.memoryMb);
    setDiskDraft(vm.diskGb);
    setUserDraft(vm.username);
    setSshDraft(vm.sshPublicKey || "");
    setBootstrapDraft(vm.bootstrapScript || "");
    setProviderDraft(vm.providerId);
    setProxmoxNodeDraft(vm.proxmoxNode || "");
    setProxmoxTplDraft(vm.proxmoxTemplateId || "");
    setFormError(null);
    setEditorOpen(true);
  };

  const handleSaveVm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!nameDraft.trim()) {
      setFormError("Enter a VM name.");
      return;
    }
    setSavingVm(true);
    try {
      const payload = {
        name: nameDraft.trim(),
        os: osDraft,
        osImage: imageDraft,
        arch: archDraft,
        vcpus: Number(vcpusDraft) || 2,
        memoryMb: Number(memoryDraft) || 4096,
        diskGb: Number(diskDraft) || 40,
        username: userDraft.trim() || "agentforge",
        sshPublicKey: sshDraft.trim(),
        bootstrapScript: bootstrapDraft,
        providerId: providerDraft,
        proxmoxNode: proxmoxNodeDraft.trim(),
        proxmoxTemplateId: proxmoxTplDraft.trim(),
      };
      if (editingId) {
        await vmApi.updateVm(editingId, payload);
        notify(`Updated "${payload.name}" and rebuilt bundle`);
      } else {
        const created = await vmApi.createVm(payload);
        notify(`Created "${created.name}" (${OS_META[created.os].short})`);
      }
      await refresh();
      setEditorOpen(false);
    } catch (err: any) {
      setFormError(err?.message || "Failed to save VM profile.");
    } finally {
      setSavingVm(false);
    }
  };

  const handleDeleteVm = async (vm: VmProfile) => {
    try {
      await vmApi.deleteVm(vm.id);
      setConfirmDeleteId(null);
      if (inspectVmId === vm.id) setInspectVmId(null);
      await refresh();
      notify(`Deleted "${vm.name}"`);
    } catch (err: any) {
      notify(err?.message || "Delete failed");
    }
  };

  const handleBuildBundle = async (vm: VmProfile) => {
    setBuildingId(vm.id);
    try {
      const res = await vmApi.buildBundle(vm.id);
      if (inspectVmId === vm.id) {
        setArtifacts(res.artifacts);
        if (res.artifacts[0] && !res.artifacts.some((a) => a.filename === activeArtifact)) {
          setActiveArtifact(res.artifacts[0].filename);
        }
      }
      await refresh();
      notify(`Built ${res.artifacts.length} files for "${vm.name}"`);
    } catch (err: any) {
      notify(err?.message || "Build failed");
    } finally {
      setBuildingId(null);
    }
  };

  const openInspect = async (vm: VmProfile) => {
    setInspectVmId(vm.id);
    setLastActionResult(null);
    setDispatchCommand(vm.bootstrapScript || "");
    setInspectJobs(null);
    setLoadingArtifacts(true);
    try {
      const res = await vmApi.getArtifacts(vm.id);
      setArtifacts(res.artifacts);
      setActiveArtifact(res.artifacts[0]?.filename || "");
    } catch (err: any) {
      notify(err?.message || "Failed to load artifacts");
      setArtifacts([]);
    } finally {
      setLoadingArtifacts(false);
    }
  };

  const handleVmAction = async (action: VmActionType) => {
    if (!inspectVm || actionBusy) return;
    setActionBusy(action);
    setLastActionResult(null);
    try {
      const passCmd =
        inspectVm.providerId === "github_actions" &&
        (action === "provision" || action === "start" || action === "reboot")
          ? dispatchCommand
          : undefined;
      const res = await vmApi.runAction(inspectVm.id, action, passCmd);
      setLastActionResult({ ok: res.ok, message: res.message, hint: res.hint });
      await refresh();
      notify(res.ok ? res.message : `Action blocked: ${res.message}`);
    } catch (err: any) {
      setLastActionResult({ ok: false, message: err?.message || "Action failed" });
    } finally {
      setActionBusy(null);
    }
  };

  const handleInstallWorkflows = async () => {
    setInstallingWf(true);
    setWfResults(null);
    try {
      const res = await vmApi.installGithubWorkflows();
      setWfResults(res.items);
      notify(
        res.ok
          ? "Installed all 4 OS workflows in your GitHub repo"
          : "Some workflows failed to install — check details below"
      );
    } catch (err: any) {
      notify(err?.message || "Failed to install workflows");
    } finally {
      setInstallingWf(false);
    }
  };

  const handleLoadGithubRuns = async () => {
    setLoadingGhRuns(true);
    try {
      const res = await vmApi.listGithubRuns(10);
      setGhRuns(res.runs);
    } catch (err: any) {
      notify(err?.message || "Could not load workflow runs");
    } finally {
      setLoadingGhRuns(false);
    }
  };

  const handleToggleRunJobs = async (runId: number) => {
    if (expandedRunJobs[runId]) {
      setExpandedRunJobs((prev) => {
        const copy = { ...prev };
        delete copy[runId];
        return copy;
      });
      return;
    }
    setLoadingJobRunId(runId);
    try {
      const res = await vmApi.getGithubRunJobs(runId);
      setExpandedRunJobs((prev) => ({ ...prev, [runId]: res.jobs }));
    } catch (err: any) {
      notify(err?.message || "Could not load job steps");
    } finally {
      setLoadingJobRunId(null);
    }
  };

  const handleLoadInspectJobs = async () => {
    if (!inspectVm?.remote?.externalId) return;
    setLoadingInspectJobs(true);
    try {
      const res = await vmApi.getGithubRunJobs(inspectVm.remote.externalId);
      setInspectJobs(res.jobs);
    } catch (err: any) {
      notify(err?.message || "Could not load live steps");
    } finally {
      setLoadingInspectJobs(false);
    }
  };

  const handleQuickCreateSuite = async () => {
    setQuickSuiteBusy(true);
    try {
      const res = await vmApi.quickCreateSuite("github_actions");
      await refresh();
      notify(
        res.created.length > 0
          ? `Added ${res.created.length} OS runner profile${res.created.length === 1 ? "" : "s"}`
          : "All 4 OS runner profiles already exist"
      );
      setTab("machines");
    } catch (err: any) {
      notify(err?.message || "Failed to create OS suite");
    } finally {
      setQuickSuiteBusy(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard");
    } catch {
      notify("Clipboard unavailable");
    }
  };

  const setProvField = (provId: string, key: string, value: string) => {
    setProviderForms((prev) => ({
      ...prev,
      [provId]: { ...(prev[provId] || {}), [key]: value },
    }));
  };

  const handleSaveProvider = async (prov: VmProviderPublicStatus) => {
    if (prov.id === "local") return;
    const form = providerForms[prov.id] || {};
    const fields = PROVIDER_FIELDS[prov.id];
    const meta: Record<string, string> = {};
    for (const f of fields) {
      if (f.kind === "meta" && form[f.key] !== undefined) {
        meta[f.key] = form[f.key];
      }
    }
    setSavingProvId(prov.id);
    try {
      const res = await vmApi.saveProvider(prov.id, {
        apiToken: form.apiToken?.trim() || undefined,
        endpointUrl: form.endpointUrl?.trim() || undefined,
        meta,
      });
      setSnapshot((s) => (s ? { ...s, providers: res.providers } : s));
      setProvField(prov.id, "apiToken", "");
      notify(`Saved ${prov.name} settings`);
    } catch (err: any) {
      notify(err?.message || "Failed to save provider");
    } finally {
      setSavingProvId(null);
    }
  };

  const handleTestProvider = async (prov: VmProviderPublicStatus) => {
    setTestingProvId(prov.id);
    try {
      const res = await vmApi.testProvider(prov.id);
      setSnapshot((s) => (s ? { ...s, providers: res.providers } : s));
      notify(res.message);
    } catch (err: any) {
      notify(err?.message || "Connection test failed");
    } finally {
      setTestingProvId(null);
    }
  };

  const handleClearProvider = async (prov: VmProviderPublicStatus) => {
    try {
      const res = await vmApi.clearProvider(prov.id);
      setSnapshot((s) => (s ? { ...s, providers: res.providers } : s));
      setProviderForms((prev) => ({ ...prev, [prov.id]: {} }));
      notify(`Disconnected ${prov.name}`);
    } catch (err: any) {
      notify(err?.message || "Failed to disconnect");
    }
  };

  const activeArtObj = artifacts.find((a) => a.filename === activeArtifact) || artifacts[0] || null;

  const providerName = (id: VmProviderId) =>
    snapshot?.providers.find((p) => p.id === id)?.name || id;

  const configuredCloudCount =
    snapshot?.providers.filter((p) => p.id !== "local" && p.configured).length || 0;

  return (
    <div className="flex flex-col h-full w-full bg-slate-50 text-slate-900 overflow-hidden">
      {/* Header */}
      <header className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Open menu"
          >
            {ICONS.menu}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Back to home"
          >
            {ICONS.back}
          </button>
          <h1 className="text-[15px] font-semibold tracking-tight text-slate-900 truncate">
            VM Studio
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openNewVm(osFilter === "all" ? "linux" : osFilter)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap cursor-pointer"
          >
            New VM
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap cursor-pointer"
          >
            Refresh
          </button>
        </div>
      </header>

      {/* Tabs */}
      <nav className="px-4 bg-white border-b border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
        {(
          [
            { id: "machines", label: "Machines", count: snapshot?.vms.length },
            { id: "providers", label: "Host & Providers", count: configuredCloudCount || undefined },
            { id: "images", label: "OS Images", count: snapshot?.catalog.length },
          ] as Array<{ id: VmTab; label: string; count?: number }>
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
                active
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="ml-1.5 text-[11.5px] font-mono tabular-nums text-slate-400">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Content */}
      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 max-w-[1200px] w-full mx-auto space-y-6">
        {loading ? (
          <div className="py-16 flex items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-[12.5px] text-rose-700">
            {error}
          </div>
        ) : snapshot ? (
          <>
            {/* MACHINES TAB */}
            {tab === "machines" && (
              <div className="space-y-6">
                {/* Honest live host status banner */}
                <section className="p-4 rounded-xl border border-slate-200 bg-white flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[13px] font-semibold text-slate-900">
                      Detected server host:{" "}
                      <span className="font-mono text-[12.5px] font-medium">
                        {snapshot.host.platform}/{snapshot.host.arch}
                        {snapshot.host.isGvisor ? " (gVisor sandbox)" : ""}
                      </span>
                    </p>
                    <p className="text-[12.5px] text-slate-500">
                      {snapshot.host.cpuCount} CPUs · {snapshot.host.totalMemoryGb} GB RAM ·{" "}
                      {snapshot.host.kvmAvailable ? "/dev/kvm available" : "No /dev/kvm on host"}.{" "}
                      {configuredCloudCount > 0
                        ? `${configuredCloudCount} remote provider${configuredCloudCount === 1 ? "" : "s"} configured.`
                        : "Build real VM bundles immediately, or connect a provider in Host & Providers to launch live VMs."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("providers")}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
                  >
                    Configure providers
                  </button>
                </section>

                {/* OS quick-create & filter strip */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
                    {(["all", "windows", "linux", "macos", "ios"] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setOsFilter(k)}
                        className={`px-3 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          osFilter === k
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {k === "all" ? "All OS" : OS_META[k].short}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(["windows", "linux", "macos", "ios"] as VmOs[]).map((os) => (
                      <button
                        key={os}
                        type="button"
                        onClick={() => openNewVm(os)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <OsIcon os={os} className="w-3.5 h-3.5" />
                        <span>+ {OS_META[os].short}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* VM Cards */}
                {filteredVms.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-white text-center space-y-2">
                    <p className="text-[14px] font-semibold text-slate-900">
                      {osFilter === "all" ? "No virtual machines yet" : `No ${OS_META[osFilter].label} VMs yet`}
                    </p>
                    <p className="text-[13px] text-slate-500 max-w-md mx-auto">
                      Create a Windows, Linux, macOS, or iOS VM profile to generate real provisioning bundles (Packer, cloud-init, Autounattend.xml, Tart, Xcode Simulator, GitHub Actions) and run them on a real host or cloud provider.
                    </p>
                    <div className="pt-2 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleQuickCreateSuite()}
                        disabled={quickSuiteBusy}
                        className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-[12.5px] font-medium whitespace-nowrap cursor-pointer"
                      >
                        {quickSuiteBusy ? "Creating…" : "Create All 4 OS Runners (GitHub Actions)"}
                      </button>
                      {(["windows", "linux", "macos", "ios"] as VmOs[]).map((os) => (
                        <button
                          key={os}
                          type="button"
                          onClick={() => openNewVm(os)}
                          className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <OsIcon os={os} className="w-4 h-4" />
                          <span>New {OS_META[os].short} VM</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredVms.map((vm) => {
                      const imgLabel =
                        snapshot.catalog.find((c) => c.id === vm.osImage)?.label || vm.osImage;
                      const isDeleting = confirmDeleteId === vm.id;
                      const prov = snapshot.providers.find((p) => p.id === vm.providerId);
                      const localSupported = snapshot.host.localSupport[vm.os].supported;
                      const readyToRun =
                        vm.providerId === "local" ? localSupported : Boolean(prov?.configured);

                      return (
                        <article
                          key={vm.id}
                          className="p-5 rounded-xl border border-slate-200 bg-white flex flex-col gap-3.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <span
                                className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${OS_META[vm.os].color}`}
                              >
                                <OsIcon os={vm.os} className="w-5 h-5" />
                              </span>
                              <div className="min-w-0">
                                <h3 className="text-[14.5px] font-semibold text-slate-900 truncate">
                                  {vm.name}
                                </h3>
                                <p className="text-[12.5px] text-slate-500 truncate mt-0.5">
                                  {imgLabel} · {vm.arch}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500 border-y border-slate-100 py-2 font-mono tabular-nums">
                            <span>{vm.vcpus} vCPU</span>
                            <span className="text-slate-300">·</span>
                            <span>{formatMem(vm.memoryMb)} RAM</span>
                            <span className="text-slate-300">·</span>
                            <span>{vm.diskGb} GB</span>
                            <span className="text-slate-300">·</span>
                            <span className="font-sans">{vm.artifacts.length} files built</span>
                          </div>

                          <div className="text-[12.5px] space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">Backend</span>
                              <span className="font-medium text-slate-800 truncate">
                                {providerName(vm.providerId)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">Status</span>
                              <span
                                className={`font-medium ${
                                  vm.remote?.status
                                    ? "text-slate-900"
                                    : readyToRun
                                    ? "text-emerald-700"
                                    : "text-amber-700"
                                }`}
                              >
                                {vm.remote?.status
                                  ? vm.remote.status
                                  : readyToRun
                                  ? "Ready to provision"
                                  : "Provider setup needed"}
                              </span>
                            </div>
                            {vm.remote?.ipAddress && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500">IP Address</span>
                                <span className="font-mono text-[12px] text-slate-900">
                                  {vm.remote.ipAddress}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 mt-auto flex-wrap">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void openInspect(vm)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap cursor-pointer"
                              >
                                Inspect &amp; Run
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleBuildBundle(vm)}
                                disabled={buildingId === vm.id}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                              >
                                {buildingId === vm.id ? "Building…" : "Rebuild"}
                              </button>
                            </div>
                            {isDeleting ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteVm(vm)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditVm(vm)}
                                  className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(vm.id)}
                                  className="px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* HOST & PROVIDERS TAB */}
            {tab === "providers" && (
              <div className="space-y-6">
                {/* Live Host Capabilities */}
                <section className="p-5 rounded-xl border border-slate-200 bg-white space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h2 className="text-[15px] font-semibold text-slate-900">
                        Live Server Host Probe
                      </h2>
                      <p className="text-[12.5px] text-slate-500 mt-0.5">
                        {snapshot.host.platform} {snapshot.host.release} · {snapshot.host.arch} ·{" "}
                        {snapshot.host.cpuCount} CPUs · {snapshot.host.freeMemoryGb}/{snapshot.host.totalMemoryGb} GB free RAM
                      </p>
                    </div>
                    <span className="text-[12px] font-medium text-slate-600">
                      /dev/kvm: {snapshot.host.kvmAvailable ? "Present" : "Not present"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(["windows", "linux", "macos", "ios"] as VmOs[]).map((os) => {
                      const info = snapshot.host.localSupport[os];
                      return (
                        <div
                          key={os}
                          className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                              <OsIcon os={os} className="w-4 h-4" />
                              {OS_META[os].label}
                            </span>
                            <span
                              className={`text-[11.5px] font-medium ${
                                info.supported ? "text-emerald-700" : "text-amber-700"
                              }`}
                            >
                              {info.supported ? "Local ready" : "Remote required"}
                            </span>
                          </div>
                          <p className="text-[12px] text-slate-600 leading-relaxed">{info.reason}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-[11.5px] font-medium uppercase tracking-wider text-slate-400 mb-2">
                      Probed host binaries
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {snapshot.host.binaries.map((b) => (
                        <span
                          key={b.name}
                          className={`px-2 py-1 rounded-md border text-[11.5px] font-mono ${
                            b.available
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-slate-50 text-slate-400"
                          }`}
                        >
                          {b.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Cloud & Hypervisor Provider Cards */}
                <div className="space-y-4">
                  <h2 className="text-[15px] font-semibold text-slate-900">
                    Connected VM Providers
                  </h2>
                  <p className="text-[12.5px] text-slate-500 -mt-2">
                    Credentials are stored strictly server-side and never sent back to the browser in plaintext.
                  </p>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {[...snapshot.providers]
                      .filter((p) => p.id !== "local")
                      .sort((a, b) => (a.id === "github_actions" ? -1 : b.id === "github_actions" ? 1 : 0))
                      .map((prov) => {
                        const fields = PROVIDER_FIELDS[prov.id as Exclude<VmProviderId, "local">];
                        const form = providerForms[prov.id] || {};
                        const isGh = prov.id === "github_actions";
                        return (
                          <article
                            key={prov.id}
                            className={`p-5 rounded-xl border bg-white space-y-4 ${
                              isGh ? "lg:col-span-2 border-slate-300" : "border-slate-200"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <h3 className="text-[14.5px] font-semibold text-slate-900">
                                  {prov.name}
                                  {isGh && (
                                    <span className="ml-2 text-[11.5px] font-medium text-slate-500">
                                      Recommended — all 4 OSes
                                    </span>
                                  )}
                                </h3>
                                <p className="text-[12px] text-slate-500 mt-0.5">
                                  {prov.description}
                                </p>
                              </div>
                              <span
                                className={`text-[11.5px] font-medium shrink-0 ${
                                  prov.configured ? "text-emerald-700" : "text-slate-400"
                                }`}
                              >
                                {prov.configured ? "Configured" : "Not set"}
                              </span>
                            </div>

                            <div className="text-[11.5px] text-slate-500">
                              Supports:{" "}
                              <span className="font-medium text-slate-700">
                                {prov.supportedOs.map((o) => OS_META[o].short).join(", ")}
                              </span>
                            </div>

                            <div className={`grid gap-2.5 ${isGh ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                              {fields.map((f) => (
                                <div key={f.key} className="space-y-1">
                                  <label className="flex items-center justify-between text-[12px] font-medium text-slate-700">
                                    <span>{f.label}</span>
                                    {f.kind === "token" && prov.tokenHint && (
                                      <span className="font-mono text-[11px] text-slate-400">
                                        Saved: {prov.tokenHint}
                                      </span>
                                    )}
                                  </label>
                                  <input
                                    type={f.kind === "token" ? "password" : "text"}
                                    value={form[f.key] ?? ""}
                                    onChange={(e) => setProvField(prov.id, f.key, e.target.value)}
                                    placeholder={
                                      f.kind === "token" && prov.tokenHint
                                        ? "Leave blank to keep saved token"
                                        : f.placeholder
                                    }
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                                  />
                                </div>
                              ))}
                            </div>

                            {prov.lastCheckMessage && (
                              <p
                                className={`text-[12px] rounded-lg px-3 py-2 border ${
                                  prov.lastCheckOk
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                    : "bg-rose-50 border-rose-200 text-rose-700"
                                }`}
                              >
                                {prov.lastCheckMessage}
                              </p>
                            )}

                            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveProvider(prov)}
                                  disabled={savingProvId === prov.id}
                                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                >
                                  {savingProvId === prov.id ? "Saving…" : "Save"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleTestProvider(prov)}
                                  disabled={testingProvId === prov.id || !prov.configured}
                                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-slate-700 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                >
                                  {testingProvId === prov.id ? "Testing…" : "Test Connection"}
                                </button>
                                {isGh && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void handleInstallWorkflows()}
                                      disabled={installingWf || !prov.configured}
                                      className="px-3 py-1.5 rounded-lg border border-slate-900 bg-white hover:bg-slate-50 disabled:opacity-45 text-slate-900 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                    >
                                      {installingWf ? "Installing…" : "Install All 4 OS Workflows"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleQuickCreateSuite()}
                                      disabled={quickSuiteBusy}
                                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-slate-700 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                    >
                                      {quickSuiteBusy ? "Adding…" : "Add 4 OS Profiles"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleLoadGithubRuns()}
                                      disabled={loadingGhRuns || !prov.configured}
                                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-slate-700 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                    >
                                      {loadingGhRuns ? "Loading runs…" : "Load Recent Runs"}
                                    </button>
                                  </>
                                )}
                              </div>
                              {prov.configured && (
                                <button
                                  type="button"
                                  onClick={() => void handleClearProvider(prov)}
                                  className="px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                                >
                                  Disconnect
                                </button>
                              )}
                            </div>

                            {isGh && wfResults && (
                              <div className="pt-3 border-t border-slate-100 space-y-1.5">
                                <p className="text-[11.5px] font-medium uppercase tracking-wider text-slate-400">
                                  Workflow install results
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {wfResults.map((item) => (
                                    <div
                                      key={item.path}
                                      className={`px-3 py-2 rounded-lg border text-[12px] flex items-center justify-between gap-2 ${
                                        item.action === "error"
                                          ? "bg-rose-50 border-rose-200 text-rose-700"
                                          : "bg-emerald-50 border-emerald-200 text-emerald-800"
                                      }`}
                                    >
                                      <span className="font-mono truncate">{item.path}</span>
                                      {item.action === "error" ? (
                                        <span className="truncate max-w-[45%]">{item.error}</span>
                                      ) : item.url ? (
                                        <a
                                          href={item.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="underline font-medium shrink-0"
                                        >
                                          {item.action}
                                        </a>
                                      ) : (
                                        <span className="font-medium shrink-0">{item.action}</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {isGh && ghRuns.length > 0 && (
                              <div className="pt-3 border-t border-slate-100 space-y-2">
                                <p className="text-[11.5px] font-medium uppercase tracking-wider text-slate-400">
                                  Recent GitHub Actions runs
                                </p>
                                <div className="space-y-2">
                                  {ghRuns.map((run) => {
                                    const jobs = expandedRunJobs[run.id];
                                    return (
                                      <div
                                        key={run.id}
                                        className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2"
                                      >
                                        <div className="flex items-center justify-between gap-2 flex-wrap text-[12px]">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className="font-semibold text-slate-900 truncate">
                                              {run.name}
                                            </span>
                                            <span className="font-mono text-slate-500">#{run.runNumber}</span>
                                            <span
                                              className={`font-medium ${
                                                run.conclusion === "success"
                                                  ? "text-emerald-700"
                                                  : run.conclusion === "failure"
                                                  ? "text-rose-700"
                                                  : "text-slate-600"
                                              }`}
                                            >
                                              {run.conclusion || run.status}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-2 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => void handleToggleRunJobs(run.id)}
                                              className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11.5px] font-medium text-slate-700 cursor-pointer"
                                            >
                                              {loadingJobRunId === run.id
                                                ? "Loading…"
                                                : jobs
                                                ? "Hide steps"
                                                : "View steps"}
                                            </button>
                                            <a
                                              href={run.htmlUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="underline text-slate-700 font-medium"
                                            >
                                              GitHub logs
                                            </a>
                                          </div>
                                        </div>
                                        {jobs && jobs.length > 0 && (
                                          <div className="space-y-1.5 pt-1 border-t border-slate-200">
                                            {jobs.map((job) => (
                                              <div key={job.id} className="space-y-1">
                                                <div className="text-[11.5px] font-medium text-slate-700">
                                                  {job.name}
                                                  {job.runnerName ? ` · ${job.runnerName}` : ""}
                                                </div>
                                                <ul className="space-y-0.5 pl-2">
                                                  {job.steps.map((st) => (
                                                    <li
                                                      key={st.number}
                                                      className="text-[11.5px] flex items-center justify-between gap-2 text-slate-600"
                                                    >
                                                      <span className="truncate">
                                                        {st.number}. {st.name}
                                                      </span>
                                                      <span
                                                        className={`font-mono shrink-0 ${
                                                          st.conclusion === "success"
                                                            ? "text-emerald-700"
                                                            : st.conclusion === "failure"
                                                            ? "text-rose-700"
                                                            : "text-slate-400"
                                                        }`}
                                                      >
                                                        {st.conclusion || st.status}
                                                      </span>
                                                    </li>
                                                  ))}
                                                </ul>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}

            {/* OS IMAGES CATALOG TAB */}
            {tab === "images" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {snapshot.catalog.map((img) => (
                  <article
                    key={img.id}
                    className="p-4 rounded-xl border border-slate-200 bg-white flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${OS_META[img.os].color}`}
                        >
                          <OsIcon os={img.os} className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-[14px] font-semibold text-slate-900 truncate">
                            {img.label}
                          </h3>
                          <p className="text-[12px] text-slate-500 font-mono">
                            {img.defaultArch} · {img.defaultVcpus} vCPU · {formatMem(img.defaultMemoryMb)} · {img.defaultDiskGb} GB
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setOsDraft(img.os);
                          setImageDraft(img.id);
                          setArchDraft(img.defaultArch);
                          setVcpusDraft(img.defaultVcpus);
                          setMemoryDraft(img.defaultMemoryMb);
                          setDiskDraft(img.defaultDiskGb);
                          setUserDraft(img.os === "windows" ? "agentuser" : img.os === "macos" ? "admin" : "agentforge");
                          const matching = snapshot.providers.filter((p) => p.supportedOs.includes(img.os));
                          const configured = matching.find((p) => p.configured && p.id !== "local");
                          setProviderDraft(configured?.id || matching[0]?.id || "local");
                          setNameDraft("");
                          setFormError(null);
                          setEditorOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Use image
                      </button>
                    </div>
                    {img.isoNote && (
                      <p className="text-[12px] text-slate-500 leading-relaxed">{img.isoNote}</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        ) : null}
      </main>

      {/* CREATE / EDIT VM MODAL */}
      {editorOpen && snapshot && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? "Edit VM" : "Create VM"}
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingVm) setEditorOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveVm}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-[15px] font-semibold text-slate-900">
                {editingId ? "Edit virtual machine" : "Build new virtual machine"}
              </h3>
              <button
                type="button"
                onClick={() => !savingVm && setEditorOpen(false)}
                className="px-2.5 py-1 rounded-lg text-[12px] text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[12.5px] text-rose-700">
                  {formError}
                </div>
              )}

              {/* OS Picker */}
              {!editingId && (
                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-slate-700">
                    Operating System
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(["windows", "linux", "macos", "ios"] as VmOs[]).map((os) => (
                      <button
                        key={os}
                        type="button"
                        onClick={() => applyOsPreset(os)}
                        className={`p-3 rounded-lg border flex flex-col items-center gap-1.5 text-[12.5px] font-medium cursor-pointer transition-colors ${
                          osDraft === os
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <OsIcon os={os} className="w-5 h-5" />
                        <span>{OS_META[os].short}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">VM Name</label>
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder={`e.g. dev-${osDraft}-01`}
                    maxLength={64}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">OS Image</label>
                  <select
                    value={imageDraft}
                    onChange={(e) => setImageDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px] focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  >
                    {imagesForOs.map((img) => (
                      <option key={img.id} value={img.id}>
                        {img.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">Arch</label>
                  <select
                    value={archDraft}
                    onChange={(e) => setArchDraft(e.target.value as VmArch)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-[12.5px]"
                  >
                    <option value="x86_64">x86_64</option>
                    <option value="arm64">arm64</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">vCPUs</label>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    value={vcpusDraft}
                    onChange={(e) => setVcpusDraft(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-[12.5px] font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">RAM (MB)</label>
                  <input
                    type="number"
                    min={512}
                    max={131072}
                    step={512}
                    value={memoryDraft}
                    onChange={(e) => setMemoryDraft(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-[12.5px] font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">Disk (GB)</label>
                  <input
                    type="number"
                    min={8}
                    max={2000}
                    value={diskDraft}
                    onChange={(e) => setDiskDraft(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-[12.5px] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">
                    Execution backend
                  </label>
                  <select
                    value={providerDraft}
                    onChange={(e) => setProviderDraft(e.target.value as VmProviderId)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px]"
                  >
                    {providersForOs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.id === "local"
                          ? snapshot.host.localSupport[osDraft].supported
                            ? " (ready)"
                            : " (bundle only on this host)"
                          : p.configured
                          ? " (configured)"
                          : " (not configured)"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">
                    Default username
                  </label>
                  <input
                    type="text"
                    value={userDraft}
                    onChange={(e) => setUserDraft(e.target.value)}
                    maxLength={24}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px]"
                  />
                </div>
              </div>

              {providerDraft === "proxmox" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-slate-700">
                      Proxmox node override
                    </label>
                    <input
                      type="text"
                      value={proxmoxNodeDraft}
                      onChange={(e) => setProxmoxNodeDraft(e.target.value)}
                      placeholder="Uses default node if blank"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-slate-700">
                      Template VMID (optional)
                    </label>
                    <input
                      type="text"
                      value={proxmoxTplDraft}
                      onChange={(e) => setProxmoxTplDraft(e.target.value)}
                      placeholder="e.g. 9000 (clones if set)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] font-mono"
                    />
                  </div>
                </div>
              )}

              {osDraft === "linux" && (
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-slate-700">
                    SSH public key (optional, embedded in cloud-init)
                  </label>
                  <input
                    type="text"
                    value={sshDraft}
                    onChange={(e) => setSshDraft(e.target.value)}
                    placeholder="ssh-ed25519 AAAA..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12px] font-mono"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[12px] font-medium text-slate-700">
                  Bootstrap script (optional)
                </label>
                <textarea
                  value={bootstrapDraft}
                  onChange={(e) => setBootstrapDraft(e.target.value)}
                  rows={3}
                  maxLength={8000}
                  placeholder={
                    osDraft === "windows"
                      ? "PowerShell commands for runner workflow"
                      : "Commands executed on first boot or runner launch"
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] font-mono resize-y"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => !savingVm && setEditorOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingVm}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-[12.5px] font-medium whitespace-nowrap cursor-pointer"
              >
                {savingVm ? "Building…" : editingId ? "Save & Rebuild" : "Create & Build Bundle"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INSPECT / RUN / ARTIFACTS MODAL */}
      {inspectVm && snapshot && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${inspectVm.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget && !actionBusy) setInspectVmId(null);
          }}
        >
          <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${OS_META[inspectVm.os].color}`}
                >
                  <OsIcon os={inspectVm.os} className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                    {inspectVm.name}
                  </h3>
                  <p className="text-[12px] text-slate-500 truncate">
                    {providerName(inspectVm.providerId)} · {inspectVm.osImage} · {inspectVm.vcpus} vCPU /{" "}
                    {formatMem(inspectVm.memoryMb)} / {inspectVm.diskGb} GB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !actionBusy && setInspectVmId(null)}
                className="px-2.5 py-1 rounded-lg text-[12px] text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Live Provider Controls */}
              <section className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-[13px] font-semibold text-slate-900">
                    Live Execution Controls
                  </h4>
                  <div className="flex items-center gap-2 text-[12px]">
                    {inspectVm.remote?.status && (
                      <span className="font-mono text-slate-700">
                        State: {inspectVm.remote.status}
                      </span>
                    )}
                    {inspectVm.remote?.ipAddress && (
                      <span className="font-mono text-slate-700">
                        IP: {inspectVm.remote.ipAddress}
                      </span>
                    )}
                    {inspectVm.remote?.externalUrl && (
                      <a
                        href={inspectVm.remote.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-900 underline font-medium"
                      >
                        Open Console / Run
                      </a>
                    )}
                  </div>
                </div>

                {inspectVm.providerId === "github_actions" && (
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-medium text-slate-700">
                      Command to run on dispatch (optional,{" "}
                      {inspectVm.os === "windows" ? "PowerShell" : "bash"})
                    </label>
                    <textarea
                      value={dispatchCommand}
                      onChange={(e) => setDispatchCommand(e.target.value)}
                      rows={2}
                      maxLength={1500}
                      placeholder={
                        inspectVm.os === "windows"
                          ? "Write-Host 'Hello from Windows runner'"
                          : inspectVm.os === "ios"
                          ? "xcrun simctl list devices booted"
                          : "echo 'Hello from runner' && uname -a"
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[12px] font-mono resize-y"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: "provision", label: inspectVm.providerId === "github_actions" ? "Dispatch Runner" : "Provision" },
                      { id: "status", label: "Refresh Status" },
                      { id: "start", label: "Start" },
                      { id: "stop", label: "Stop" },
                      { id: "reboot", label: "Reboot" },
                      { id: "delete_remote", label: "Destroy Remote" },
                    ] as Array<{ id: VmActionType; label: string }>
                  ).map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => void handleVmAction(act.id)}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                        act.id === "provision"
                          ? "bg-slate-900 hover:bg-slate-800 text-white"
                          : act.id === "delete_remote"
                          ? "border border-rose-200 bg-white hover:bg-rose-50 text-rose-700"
                          : "border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                      }`}
                    >
                      {actionBusy === act.id ? "Working…" : act.label}
                    </button>
                  ))}
                  {inspectVm.providerId === "github_actions" && inspectVm.remote?.externalId && (
                    <button
                      type="button"
                      disabled={loadingInspectJobs}
                      onClick={() => void handleLoadInspectJobs()}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                    >
                      {loadingInspectJobs ? "Loading steps…" : "View Live Steps"}
                    </button>
                  )}
                </div>

                {inspectJobs && inspectJobs.length > 0 && (
                  <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-2">
                    {inspectJobs.map((job) => (
                      <div key={job.id} className="space-y-1">
                        <div className="text-[12px] font-semibold text-slate-900">
                          {job.name}
                          {job.runnerName ? (
                            <span className="ml-2 font-mono font-normal text-slate-500">
                              {job.runnerName}
                            </span>
                          ) : null}
                        </div>
                        <ul className="space-y-0.5 pl-2">
                          {job.steps.map((st) => (
                            <li
                              key={st.number}
                              className="text-[12px] flex items-center justify-between gap-2 text-slate-600"
                            >
                              <span className="truncate">
                                {st.number}. {st.name}
                              </span>
                              <span
                                className={`font-mono shrink-0 ${
                                  st.conclusion === "success"
                                    ? "text-emerald-700"
                                    : st.conclusion === "failure"
                                    ? "text-rose-700"
                                    : "text-slate-400"
                                }`}
                              >
                                {st.conclusion || st.status}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {lastActionResult && (
                  <div
                    className={`p-3 rounded-lg border text-[12.5px] space-y-1 ${
                      lastActionResult.ok
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-amber-50 border-amber-200 text-amber-900"
                    }`}
                  >
                    <p>{lastActionResult.message}</p>
                    {lastActionResult.hint && (
                      <p className="text-[12px] opacity-85">{lastActionResult.hint}</p>
                    )}
                  </div>
                )}
              </section>

              {/* Real Built Artifacts */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-[13px] font-semibold text-slate-900">
                    Built Provisioning Bundle ({artifacts.length} files)
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleBuildBundle(inspectVm)}
                      disabled={buildingId === inspectVm.id}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap cursor-pointer"
                    >
                      {buildingId === inspectVm.id ? "Rebuilding…" : "Rebuild Files"}
                    </button>
                    <a
                      href={`/api/vms/${encodeURIComponent(inspectVm.id)}/bundle.tar.gz`}
                      download
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap"
                    >
                      Download .tar.gz
                    </a>
                  </div>
                </div>

                {loadingArtifacts ? (
                  <div className="py-8 flex justify-center">
                    <div className="w-4 h-4 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                    <div className="flex items-center gap-1 p-2 border-b border-slate-200 bg-slate-50 overflow-x-auto">
                      {artifacts.map((a) => (
                        <button
                          key={a.filename}
                          type="button"
                          onClick={() => setActiveArtifact(a.filename)}
                          className={`px-3 py-1.5 rounded-md text-[12px] font-mono whitespace-nowrap cursor-pointer ${
                            activeArtObj?.filename === a.filename
                              ? "bg-white text-slate-900 border border-slate-200 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {a.filename}
                        </button>
                      ))}
                    </div>

                    {activeArtObj && (
                      <div className="p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-[12px] text-slate-500">
                            {activeArtObj.description}{" "}
                            <span className="font-mono text-slate-400">
                              ({formatBytes(activeArtObj.sizeBytes)})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopy(activeArtObj.content)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700 cursor-pointer"
                            >
                              Copy
                            </button>
                            <a
                              href={`/api/vms/${encodeURIComponent(inspectVm.id)}/download/${encodeURIComponent(activeArtObj.filename)}`}
                              download={activeArtObj.filename}
                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700"
                            >
                              Download file
                            </a>
                          </div>
                        </div>
                        <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-[12px] font-mono leading-relaxed overflow-x-auto max-h-80 overflow-y-auto whitespace-pre">
                          {activeArtObj.content}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
