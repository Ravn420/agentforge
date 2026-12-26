import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type {
  VmArtifactMeta,
  VmOs,
  VmOsImageSpec,
  VmProfile,
  VmProviderId,
  VmProviderPublicStatus,
} from "../../shared/vmTypes";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AF_ROOT = path.resolve(__dirname, "../../..");
export const VMS_DATA_DIR = path.join(AF_ROOT, "data", "vms");
export const VMS_STORE_PATH = path.join(VMS_DATA_DIR, "store.json");
export const VMS_BUNDLES_DIR = path.join(VMS_DATA_DIR, "bundles");

export interface StoredProviderConfig {
  id: VmProviderId;
  apiToken?: string;
  endpointUrl?: string;
  meta: Record<string, string>;
  lastCheckAt?: string;
  lastCheckOk?: boolean;
  lastCheckMessage?: string;
}

export interface VmStoreData {
  vms: VmProfile[];
  providers: Record<VmProviderId, StoredProviderConfig>;
}

export const VM_OS_CATALOG: VmOsImageSpec[] = [
  // Linux
  {
    id: "ubuntu-24.04",
    os: "linux",
    label: "Ubuntu 24.04 LTS",
    version: "24.04",
    defaultArch: "x86_64",
    defaultVcpus: 2,
    defaultMemoryMb: 4096,
    defaultDiskGb: 40,
    doSlug: "ubuntu-24-04-x64",
    hetznerImage: "ubuntu-24.04",
    githubRunner: "ubuntu-latest",
    isoNote: "Official cloud image (noble-server-cloudimg-amd64.img)",
  },
  {
    id: "debian-12",
    os: "linux",
    label: "Debian 12 Bookworm",
    version: "12",
    defaultArch: "x86_64",
    defaultVcpus: 2,
    defaultMemoryMb: 2048,
    defaultDiskGb: 25,
    doSlug: "debian-12-x64",
    hetznerImage: "debian-12",
    githubRunner: "ubuntu-latest",
    isoNote: "Official Debian 12 genericcloud image",
  },
  {
    id: "fedora-41",
    os: "linux",
    label: "Fedora 41 Server",
    version: "41",
    defaultArch: "x86_64",
    defaultVcpus: 2,
    defaultMemoryMb: 4096,
    defaultDiskGb: 40,
    doSlug: "fedora-41-x64",
    hetznerImage: "fedora-41",
    githubRunner: "ubuntu-latest",
    isoNote: "Official Fedora Cloud Base image",
  },
  // Windows
  {
    id: "windows-11-pro",
    os: "windows",
    label: "Windows 11 Pro (24H2)",
    version: "11-24H2",
    defaultArch: "x86_64",
    defaultVcpus: 4,
    defaultMemoryMb: 8192,
    defaultDiskGb: 80,
    githubRunner: "windows-latest",
    isoNote: "Requires your licensed Microsoft Windows 11 ISO + VirtIO drivers",
  },
  {
    id: "windows-server-2022",
    os: "windows",
    label: "Windows Server 2022",
    version: "2022",
    defaultArch: "x86_64",
    defaultVcpus: 4,
    defaultMemoryMb: 8192,
    defaultDiskGb: 80,
    githubRunner: "windows-2022",
    isoNote: "Requires your licensed Windows Server 2022 ISO or Proxmox template",
  },
  // macOS (Apple OS)
  {
    id: "macos-15-sequoia",
    os: "macos",
    label: "macOS 15 Sequoia",
    version: "15",
    defaultArch: "arm64",
    defaultVcpus: 4,
    defaultMemoryMb: 8192,
    defaultDiskGb: 64,
    tartImage: "ghcr.io/cirruslabs/macos-sequoia-base:latest",
    githubRunner: "macos-15",
    isoNote: "Requires Apple Silicon host (Tart / Virtualization.framework) or macOS runner",
  },
  {
    id: "macos-14-sonoma",
    os: "macos",
    label: "macOS 14 Sonoma",
    version: "14",
    defaultArch: "arm64",
    defaultVcpus: 4,
    defaultMemoryMb: 8192,
    defaultDiskGb: 64,
    tartImage: "ghcr.io/cirruslabs/macos-sonoma-base:latest",
    githubRunner: "macos-14",
    isoNote: "Requires Apple Silicon host (Tart / Virtualization.framework) or macOS runner",
  },
  // iOS
  {
    id: "ios-18-simulator",
    os: "ios",
    label: "iOS 18 (Simulator / Virtual Device)",
    version: "18.0",
    defaultArch: "arm64",
    defaultVcpus: 4,
    defaultMemoryMb: 6144,
    defaultDiskGb: 40,
    githubRunner: "macos-15",
    corelliumFlavor: "iphone15pm",
    isoNote: "Runs via Xcode Simulator on Apple Silicon / macOS runner or Corellium virtual iPhone",
  },
  {
    id: "ios-17-simulator",
    os: "ios",
    label: "iOS 17 (Simulator / Virtual Device)",
    version: "17.5",
    defaultArch: "arm64",
    defaultVcpus: 4,
    defaultMemoryMb: 6144,
    defaultDiskGb: 40,
    githubRunner: "macos-14",
    corelliumFlavor: "iphone14pm",
    isoNote: "Runs via Xcode Simulator on Apple Silicon / macOS runner or Corellium virtual iPhone",
  },
];

export const VM_PROVIDER_META: Record<
  VmProviderId,
  { name: string; description: string; supportedOs: VmOs[] }
> = {
  local: {
    name: "Local Host Runner",
    description:
      "Runs directly on the server hosting AgentForge (requires /dev/kvm + QEMU for Linux/Windows, or Apple Silicon for macOS/iOS).",
    supportedOs: ["linux", "windows", "macos", "ios"],
  },
  proxmox: {
    name: "Proxmox VE",
    description:
      "Self-hosted KVM hypervisor API for building, cloning, starting, stopping, and console access to Linux and Windows VMs.",
    supportedOs: ["linux", "windows"],
  },
  digitalocean: {
    name: "DigitalOcean",
    description:
      "Cloud Droplets API for launching real Linux VMs with cloud-init provisioning, IPv4, power controls, and deletion.",
    supportedOs: ["linux"],
  },
  hetzner: {
    name: "Hetzner Cloud",
    description:
      "Cloud servers API for real Linux VMs with cloud-init bootstrap scripts, lifecycle controls, and fast provisioning.",
    supportedOs: ["linux"],
  },
  github_actions: {
    name: "GitHub Actions Runners",
    description:
      "Dispatches real cloud runner workflows for Windows, Linux, macOS (Apple Silicon), and iOS Simulator builds.",
    supportedOs: ["linux", "windows", "macos", "ios"],
  },
  corellium: {
    name: "Corellium",
    description:
      "Virtual ARM hardware API for provisioning and controlling real virtual iOS devices in the cloud.",
    supportedOs: ["ios"],
  },
};

export function makeVmId(prefix = "vm"): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}

export function sanitizeVmSlug(raw: string, maxLen = 48): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
}

export function maskSecret(value?: string): string | undefined {
  const s = String(value || "").trim();
  if (!s) return undefined;
  if (s.length <= 4) return "••••";
  return `••••${s.slice(-4)}`;
}

function emptyProviders(): Record<VmProviderId, StoredProviderConfig> {
  return {
    local: { id: "local", meta: {} },
    proxmox: { id: "proxmox", meta: {} },
    digitalocean: { id: "digitalocean", meta: {} },
    hetzner: { id: "hetzner", meta: {} },
    github_actions: { id: "github_actions", meta: {} },
    corellium: { id: "corellium", meta: {} },
  };
}

function ensureDirs(): void {
  if (!fs.existsSync(VMS_DATA_DIR)) fs.mkdirSync(VMS_DATA_DIR, { recursive: true });
  if (!fs.existsSync(VMS_BUNDLES_DIR)) fs.mkdirSync(VMS_BUNDLES_DIR, { recursive: true });
}

export function loadVmStore(): VmStoreData {
  ensureDirs();
  if (!fs.existsSync(VMS_STORE_PATH)) {
    const initial: VmStoreData = {
      vms: [],
      providers: emptyProviders(),
    };
    saveVmStore(initial);
    return initial;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(VMS_STORE_PATH, "utf8")) as Partial<VmStoreData>;
    const defaults = emptyProviders();
    const mergedProviders = { ...defaults };
    if (raw.providers && typeof raw.providers === "object") {
      for (const id of Object.keys(defaults) as VmProviderId[]) {
        const entry = raw.providers[id];
        if (entry && typeof entry === "object") {
          mergedProviders[id] = {
            id,
            apiToken: typeof entry.apiToken === "string" ? entry.apiToken : undefined,
            endpointUrl: typeof entry.endpointUrl === "string" ? entry.endpointUrl : undefined,
            meta: entry.meta && typeof entry.meta === "object" ? { ...entry.meta } : {},
            lastCheckAt: entry.lastCheckAt,
            lastCheckOk: entry.lastCheckOk,
            lastCheckMessage: entry.lastCheckMessage,
          };
        }
      }
    }
    return {
      vms: Array.isArray(raw.vms) ? raw.vms : [],
      providers: mergedProviders,
    };
  } catch {
    return { vms: [], providers: emptyProviders() };
  }
}

export function saveVmStore(data: VmStoreData): void {
  ensureDirs();
  data.vms = data.vms.slice(0, 100);
  const tmpPath = `${VMS_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, VMS_STORE_PATH);
}

export function mutateVmStore<T>(fn: (store: VmStoreData) => T): T {
  const store = loadVmStore();
  const result = fn(store);
  saveVmStore(store);
  return result;
}

export function resolveVmBundleDir(vmId: string): string {
  ensureDirs();
  const safeId = sanitizeVmSlug(vmId, 64);
  if (!safeId) throw new Error("Invalid VM identifier.");
  const resolved = path.resolve(VMS_BUNDLES_DIR, safeId);
  if (!resolved.startsWith(VMS_BUNDLES_DIR + path.sep)) {
    throw new Error("Bundle path escapes VM directory.");
  }
  return resolved;
}

export function resolveSafeBundleFile(vmId: string, filename: string): {
  dir: string;
  fullPath: string;
  safeName: string;
} {
  const dir = resolveVmBundleDir(vmId);
  const raw = String(filename || "").trim().replace(/\\/g, "/");
  if (!raw || raw.includes("..") || raw.includes("\0") || raw.startsWith("/")) {
    throw new Error("Invalid artifact filename.");
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(raw)) {
    throw new Error("Artifact filename contains unsupported characters.");
  }
  const fullPath = path.resolve(dir, raw);
  if (!fullPath.startsWith(dir + path.sep)) {
    throw new Error("Artifact path traversal blocked.");
  }
  return { dir, fullPath, safeName: raw };
}

export function deleteVmBundleDir(vmId: string): void {
  try {
    const dir = resolveVmBundleDir(vmId);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {
    // ignore cleanup errors
  }
}

export function isProviderConfigured(cfg: StoredProviderConfig): boolean {
  switch (cfg.id) {
    case "local":
      return false; // Determined dynamically by real host capability probe
    case "proxmox":
      return Boolean(cfg.endpointUrl && cfg.apiToken && cfg.meta.node);
    case "digitalocean":
      return Boolean(cfg.apiToken);
    case "hetzner":
      return Boolean(cfg.apiToken);
    case "github_actions":
      return Boolean(cfg.apiToken && cfg.meta.owner && cfg.meta.repo);
    case "corellium":
      return Boolean(cfg.endpointUrl && cfg.apiToken);
    default:
      return false;
  }
}

export function toPublicProviderStatuses(
  store: VmStoreData,
  localAnySupported: boolean
): VmProviderPublicStatus[] {
  return (Object.keys(VM_PROVIDER_META) as VmProviderId[]).map((id) => {
    const metaInfo = VM_PROVIDER_META[id];
    const cfg = store.providers[id];
    let endpointHint: string | undefined;
    if (cfg?.endpointUrl) {
      try {
        const u = new URL(cfg.endpointUrl);
        endpointHint = u.origin;
      } catch {
        endpointHint = cfg.endpointUrl.slice(0, 48);
      }
    }
    return {
      id,
      name: metaInfo.name,
      description: metaInfo.description,
      supportedOs: metaInfo.supportedOs,
      configured: id === "local" ? localAnySupported : isProviderConfigured(cfg),
      tokenHint: maskSecret(cfg?.apiToken),
      endpointHint,
      meta: cfg?.meta ? { ...cfg.meta } : {},
      lastCheckAt: cfg?.lastCheckAt,
      lastCheckOk: cfg?.lastCheckOk,
      lastCheckMessage: cfg?.lastCheckMessage,
    };
  });
}

export function updateVmArtifactsMeta(vmId: string, artifacts: VmArtifactMeta[]): VmProfile {
  return mutateVmStore((s) => {
    const vm = s.vms.find((x) => x.id === vmId);
    if (!vm) throw new Error("VM profile not found.");
    const now = new Date().toISOString();
    vm.artifacts = artifacts;
    vm.lastBuiltAt = now;
    vm.updatedAt = now;
    return { ...vm };
  });
}
