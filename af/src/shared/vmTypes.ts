export type VmOs = "linux" | "windows" | "macos" | "ios";

export type VmArch = "x86_64" | "arm64";

export type VmProviderId =
  | "local"
  | "proxmox"
  | "digitalocean"
  | "hetzner"
  | "github_actions"
  | "corellium";

export type VmActionType =
  | "provision"
  | "start"
  | "stop"
  | "reboot"
  | "status"
  | "delete_remote";

export interface VmBinaryStatus {
  name: string;
  available: boolean;
  path?: string;
}

export interface VmLocalOsSupport {
  os: VmOs;
  supported: boolean;
  reason: string;
  required: string[];
}

export interface HostCapabilityProbe {
  checkedAt: string;
  platform: string;
  release: string;
  arch: string;
  cpuCount: number;
  totalMemoryGb: number;
  freeMemoryGb: number;
  isGvisor: boolean;
  kvmAvailable: boolean;
  binaries: VmBinaryStatus[];
  localSupport: Record<VmOs, VmLocalOsSupport>;
}

export interface VmProviderPublicStatus {
  id: VmProviderId;
  name: string;
  description: string;
  supportedOs: VmOs[];
  configured: boolean;
  tokenHint?: string;
  endpointHint?: string;
  meta: Record<string, string>;
  lastCheckAt?: string;
  lastCheckOk?: boolean;
  lastCheckMessage?: string;
}

export interface VmOsImageSpec {
  id: string;
  os: VmOs;
  label: string;
  version: string;
  defaultArch: VmArch;
  defaultVcpus: number;
  defaultMemoryMb: number;
  defaultDiskGb: number;
  doSlug?: string;
  hetznerImage?: string;
  tartImage?: string;
  githubRunner?: string;
  corelliumFlavor?: string;
  isoNote?: string;
}

export interface VmArtifactMeta {
  filename: string;
  language: string;
  description: string;
  sizeBytes: number;
}

export interface VmArtifactContent extends VmArtifactMeta {
  content: string;
}

export interface VmRemoteRef {
  providerId: VmProviderId;
  externalId?: string;
  node?: string;
  status?: string;
  ipAddress?: string;
  consoleUrl?: string;
  externalUrl?: string;
  lastSyncedAt?: string;
  lastMessage?: string;
}

export interface VmProfile {
  id: string;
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
  remote?: VmRemoteRef;
  artifacts: VmArtifactMeta[];
  lastBuiltAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VmActionResult {
  ok: boolean;
  action: VmActionType;
  message: string;
  remote?: VmRemoteRef;
  vm?: VmProfile;
  hint?: string;
}

export interface VmSnapshot {
  host: HostCapabilityProbe;
  providers: VmProviderPublicStatus[];
  vms: VmProfile[];
  catalog: VmOsImageSpec[];
}

export interface GitHubWorkflowInstallItem {
  os: VmOs;
  path: string;
  action: "created" | "updated" | "error";
  url?: string;
  error?: string;
}

export interface GitHubRunSummary {
  id: number;
  runNumber: number;
  name: string;
  workflowPath: string;
  status: string;
  conclusion: string | null;
  branch: string;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubRunJobStep {
  number: number;
  name: string;
  status: string;
  conclusion: string | null;
}

export interface GitHubRunJob {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  runnerName: string | null;
  steps: GitHubRunJobStep[];
}

