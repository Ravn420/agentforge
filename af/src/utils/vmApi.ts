import type {
  GitHubRunJob,
  GitHubRunSummary,
  GitHubWorkflowInstallItem,
  HostCapabilityProbe,
  VmActionResult,
  VmActionType,
  VmArch,
  VmArtifactContent,
  VmOs,
  VmProfile,
  VmProviderId,
  VmProviderPublicStatus,
  VmSnapshot,
} from "../shared/vmTypes";

async function vmFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "X-Requested-With": "AgentForge",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let data: any = {};
  if (text.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `HTTP ${res.status}`);
  }
  return data as T;
}

export const vmApi = {
  snapshot: () => vmFetch<VmSnapshot>("/api/vms/snapshot"),
  probeHost: () => vmFetch<{ host: HostCapabilityProbe }>("/api/vms/host"),

  saveProvider: (
    id: VmProviderId,
    payload: { apiToken?: string; endpointUrl?: string; meta?: Record<string, string> }
  ) =>
    vmFetch<{ provider: VmProviderPublicStatus; providers: VmProviderPublicStatus[] }>(
      `/api/vms/providers/${encodeURIComponent(id)}`,
      { method: "PUT", body: JSON.stringify(payload) }
    ),

  clearProvider: (id: VmProviderId) =>
    vmFetch<{ providers: VmProviderPublicStatus[] }>(
      `/api/vms/providers/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),

  testProvider: (id: VmProviderId) =>
    vmFetch<{ ok: boolean; message: string; providers: VmProviderPublicStatus[] }>(
      `/api/vms/providers/${encodeURIComponent(id)}/test`,
      { method: "POST" }
    ),

  createVm: (payload: {
    name: string;
    os: VmOs;
    osImage: string;
    arch: VmArch;
    vcpus: number;
    memoryMb: number;
    diskGb: number;
    username: string;
    sshPublicKey?: string;
    bootstrapScript?: string;
    providerId: VmProviderId;
    proxmoxNode?: string;
    proxmoxTemplateId?: string;
  }) =>
    vmFetch<VmProfile>("/api/vms", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateVm: (
    id: string,
    patch: Partial<{
      name: string;
      osImage: string;
      arch: VmArch;
      vcpus: number;
      memoryMb: number;
      diskGb: number;
      username: string;
      sshPublicKey: string;
      bootstrapScript: string;
      providerId: VmProviderId;
      proxmoxNode: string;
      proxmoxTemplateId: string;
    }>
  ) =>
    vmFetch<VmProfile>(`/api/vms/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(patch),
    }),

  deleteVm: (id: string) =>
    vmFetch<{ success: boolean }>(`/api/vms/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  buildBundle: (id: string) =>
    vmFetch<{ vm: VmProfile; artifacts: VmArtifactContent[] }>(
      `/api/vms/${encodeURIComponent(id)}/build`,
      { method: "POST" }
    ),

  getArtifacts: (id: string) =>
    vmFetch<{ vmId: string; artifacts: VmArtifactContent[] }>(
      `/api/vms/${encodeURIComponent(id)}/artifacts`
    ),

  runAction: (id: string, action: VmActionType, taskCommand?: string) =>
    vmFetch<VmActionResult>(`/api/vms/${encodeURIComponent(id)}/action`, {
      method: "POST",
      body: JSON.stringify({ action, ...(taskCommand !== undefined ? { taskCommand } : {}) }),
    }),

  installGithubWorkflows: () =>
    vmFetch<{ ok: boolean; items: GitHubWorkflowInstallItem[] }>(
      "/api/vms/providers/github_actions/install-workflows",
      { method: "POST" }
    ),

  listGithubRuns: (limit = 12) =>
    vmFetch<{ runs: GitHubRunSummary[] }>(
      `/api/vms/providers/github_actions/runs?limit=${encodeURIComponent(String(limit))}`
    ),

  getGithubRunJobs: (runId: number | string) =>
    vmFetch<{ jobs: GitHubRunJob[] }>(
      `/api/vms/providers/github_actions/runs/${encodeURIComponent(String(runId))}/jobs`
    ),

  quickCreateSuite: (providerId: VmProviderId = "github_actions") =>
    vmFetch<{ created: VmProfile[]; vms: VmProfile[] }>("/api/vms/quick-create-suite", {
      method: "POST",
      body: JSON.stringify({ providerId }),
    }),
};
