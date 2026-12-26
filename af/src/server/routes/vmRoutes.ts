import express from "express";
import fs from "fs";
import {
  buildAndSaveVmBundle,
  createVmBundleArchive,
  readVmArtifacts,
} from "../vms/vmBuilder";
import { probeHostCapabilities } from "../vms/vmHostProbe";
import {
  executeVmProviderAction,
  getGithubRunJobs,
  installGithubOsWorkflows,
  listGithubWorkflowRuns,
  testVmProviderConnection,
  validateExternalHttpsUrl,
} from "../vms/vmProviders";
import {
  deleteVmBundleDir,
  loadVmStore,
  makeVmId,
  mutateVmStore,
  resolveSafeBundleFile,
  sanitizeVmSlug,
  toPublicProviderStatuses,
  updateVmArtifactsMeta,
  VM_OS_CATALOG,
  VM_PROVIDER_META,
} from "../vms/vmStore";
import type {
  VmActionType,
  VmArch,
  VmOs,
  VmProfile,
  VmProviderId,
} from "../../shared/vmTypes";

export const vmRouter = express.Router();

const VALID_OS: VmOs[] = ["linux", "windows", "macos", "ios"];
const VALID_ARCH: VmArch[] = ["x86_64", "arm64"];
const VALID_PROVIDERS: VmProviderId[] = [
  "local",
  "proxmox",
  "digitalocean",
  "hetzner",
  "github_actions",
  "corellium",
];
const VALID_ACTIONS: VmActionType[] = [
  "provision",
  "start",
  "stop",
  "reboot",
  "status",
  "delete_remote",
];

function isSameOriginOwnerRequest(req: express.Request): boolean {
  const origin = String(req.headers.origin || "");
  if (origin) {
    try {
      const oHost = new URL(origin).host;
      const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
        .split(",")[0]
        .trim();
      return Boolean(host && oHost === host);
    } catch {
      return false;
    }
  }
  return true;
}

function requireOwnerMutation(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (!isSameOriginOwnerRequest(req)) {
    res.status(403).json({ error: "Cross-origin VM mutation blocked." });
    return;
  }
  next();
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeMeta(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(k)) continue;
    const val = String(v ?? "").trim().slice(0, 160);
    if (val) out[k] = val;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Snapshot & Real Host Capability Probe
// ---------------------------------------------------------------------------
vmRouter.get("/api/vms/snapshot", async (_req, res) => {
  try {
    const host = await probeHostCapabilities();
    const store = loadVmStore();
    const localAny = Object.values(host.localSupport).some((s) => s.supported);
    res.json({
      host,
      providers: toPublicProviderStatuses(store, localAny),
      vms: store.vms,
      catalog: VM_OS_CATALOG,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load VM snapshot." });
  }
});

vmRouter.get("/api/vms/host", async (_req, res) => {
  try {
    res.json({ host: await probeHostCapabilities() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Host probe failed." });
  }
});

// ---------------------------------------------------------------------------
// Provider Configuration & Live Connection Tests (Server-Side Secret Storage)
// ---------------------------------------------------------------------------
vmRouter.put("/api/vms/providers/:id", requireOwnerMutation, async (req, res) => {
  try {
    const id = req.params.id as VmProviderId;
    if (!VALID_PROVIDERS.includes(id) || id === "local") {
      return res.status(400).json({ error: "Invalid configurable provider ID." });
    }
    const body = req.body || {};
    const apiToken = typeof body.apiToken === "string" ? body.apiToken.trim() : undefined;
    let endpointUrl: string | undefined;
    if (body.endpointUrl !== undefined && String(body.endpointUrl).trim()) {
      endpointUrl = validateExternalHttpsUrl(String(body.endpointUrl), id === "proxmox");
    }
    const metaPatch = sanitizeMeta(body.meta);

    mutateVmStore((s) => {
      const target = s.providers[id];
      if (apiToken) target.apiToken = apiToken.slice(0, 512);
      if (body.endpointUrl !== undefined) {
        target.endpointUrl = endpointUrl;
      }
      target.meta = { ...target.meta, ...metaPatch };
      // Clear stale test status after edit
      target.lastCheckAt = undefined;
      target.lastCheckOk = undefined;
      target.lastCheckMessage = undefined;
    });

    const host = await probeHostCapabilities();
    const localAny = Object.values(host.localSupport).some((s) => s.supported);
    const providers = toPublicProviderStatuses(loadVmStore(), localAny);
    res.json({ provider: providers.find((p) => p.id === id), providers });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to save provider settings." });
  }
});

vmRouter.delete("/api/vms/providers/:id", requireOwnerMutation, async (req, res) => {
  const id = req.params.id as VmProviderId;
  if (!VALID_PROVIDERS.includes(id) || id === "local") {
    return res.status(400).json({ error: "Invalid provider ID." });
  }
  mutateVmStore((s) => {
    s.providers[id] = { id, meta: {} };
  });
  const host = await probeHostCapabilities();
  const localAny = Object.values(host.localSupport).some((s) => s.supported);
  res.json({ providers: toPublicProviderStatuses(loadVmStore(), localAny) });
});

vmRouter.post("/api/vms/providers/:id/test", requireOwnerMutation, async (req, res) => {
  const id = req.params.id as VmProviderId;
  if (!VALID_PROVIDERS.includes(id)) {
    return res.status(400).json({ error: "Invalid provider ID." });
  }
  const result = await testVmProviderConnection(id);
  const now = new Date().toISOString();
  mutateVmStore((s) => {
    if (s.providers[id]) {
      s.providers[id].lastCheckAt = now;
      s.providers[id].lastCheckOk = result.ok;
      s.providers[id].lastCheckMessage = result.message;
    }
  });
  const host = await probeHostCapabilities();
  const localAny = Object.values(host.localSupport).some((s) => s.supported);
  res.json({ ...result, providers: toPublicProviderStatuses(loadVmStore(), localAny) });
});

// ---------------------------------------------------------------------------
// VM Profiles CRUD
// ---------------------------------------------------------------------------
vmRouter.post("/api/vms", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || "").trim().slice(0, 64);
    if (!name) return res.status(400).json({ error: "VM name is required." });

    const osVal = String(body.os || "").trim().toLowerCase() as VmOs;
    if (!VALID_OS.includes(osVal)) {
      return res.status(400).json({ error: "OS must be linux, windows, macos, or ios." });
    }

    const imageSpec =
      VM_OS_CATALOG.find((x) => x.id === String(body.osImage || "")) ||
      VM_OS_CATALOG.find((x) => x.os === osVal)!;

    const archRaw = String(body.arch || imageSpec.defaultArch).trim().toLowerCase() as VmArch;
    const arch: VmArch = VALID_ARCH.includes(archRaw) ? archRaw : imageSpec.defaultArch;

    const providerRaw = String(body.providerId || "local").trim() as VmProviderId;
    if (!VALID_PROVIDERS.includes(providerRaw)) {
      return res.status(400).json({ error: "Invalid providerId." });
    }
    if (!VM_PROVIDER_META[providerRaw].supportedOs.includes(osVal)) {
      return res.status(400).json({
        error: `${VM_PROVIDER_META[providerRaw].name} does not support ${osVal.toUpperCase()} VMs.`,
      });
    }

    const now = new Date().toISOString();
    const vm: VmProfile = {
      id: makeVmId(osVal),
      name,
      os: osVal,
      osImage: imageSpec.id,
      arch,
      vcpus: clampInt(body.vcpus, imageSpec.defaultVcpus, 1, 64),
      memoryMb: clampInt(body.memoryMb, imageSpec.defaultMemoryMb, 512, 131072),
      diskGb: clampInt(body.diskGb, imageSpec.defaultDiskGb, 8, 2000),
      username: sanitizeVmSlug(String(body.username || (osVal === "windows" ? "agentuser" : "agentforge")), 24) || "agentforge",
      sshPublicKey: body.sshPublicKey ? String(body.sshPublicKey).trim().slice(0, 2000) : undefined,
      bootstrapScript: body.bootstrapScript ? String(body.bootstrapScript).slice(0, 8000) : undefined,
      providerId: providerRaw,
      proxmoxNode: body.proxmoxNode ? String(body.proxmoxNode).trim().slice(0, 64) : undefined,
      proxmoxTemplateId:
        body.proxmoxTemplateId && /^\d+$/.test(String(body.proxmoxTemplateId).trim())
          ? String(body.proxmoxTemplateId).trim()
          : undefined,
      artifacts: [],
      createdAt: now,
      updatedAt: now,
    };

    // Build initial real provisioning bundle right on creation
    vm.artifacts = buildAndSaveVmBundle(vm);
    vm.lastBuiltAt = now;

    mutateVmStore((s) => {
      s.vms.unshift(vm);
    });
    res.status(201).json(vm);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create VM profile." });
  }
});

vmRouter.put("/api/vms/:id", requireOwnerMutation, (req, res) => {
  try {
    const body = req.body || {};
    const updated = mutateVmStore((s) => {
      const vm = s.vms.find((x) => x.id === req.params.id);
      if (!vm) throw new Error("VM profile not found.");

      if (body.name !== undefined) {
        const clean = String(body.name || "").trim().slice(0, 64);
        if (!clean) throw new Error("VM name cannot be empty.");
        vm.name = clean;
      }
      if (body.osImage !== undefined) {
        const spec = VM_OS_CATALOG.find((x) => x.id === String(body.osImage) && x.os === vm.os);
        if (spec) vm.osImage = spec.id;
      }
      if (body.arch !== undefined && VALID_ARCH.includes(body.arch)) {
        vm.arch = body.arch;
      }
      if (body.vcpus !== undefined) vm.vcpus = clampInt(body.vcpus, vm.vcpus, 1, 64);
      if (body.memoryMb !== undefined) vm.memoryMb = clampInt(body.memoryMb, vm.memoryMb, 512, 131072);
      if (body.diskGb !== undefined) vm.diskGb = clampInt(body.diskGb, vm.diskGb, 8, 2000);
      if (body.username !== undefined) {
        vm.username = sanitizeVmSlug(String(body.username), 24) || vm.username;
      }
      if (body.sshPublicKey !== undefined) {
        vm.sshPublicKey = String(body.sshPublicKey || "").trim().slice(0, 2000) || undefined;
      }
      if (body.bootstrapScript !== undefined) {
        vm.bootstrapScript = String(body.bootstrapScript || "").slice(0, 8000) || undefined;
      }
      if (body.providerId !== undefined) {
        const nextProv = String(body.providerId) as VmProviderId;
        if (!VALID_PROVIDERS.includes(nextProv)) throw new Error("Invalid provider.");
        if (!VM_PROVIDER_META[nextProv].supportedOs.includes(vm.os)) {
          throw new Error(`${VM_PROVIDER_META[nextProv].name} does not support ${vm.os.toUpperCase()} VMs.`);
        }
        if (nextProv !== vm.providerId) {
          vm.providerId = nextProv;
          vm.remote = undefined;
        }
      }
      if (body.proxmoxNode !== undefined) {
        vm.proxmoxNode = String(body.proxmoxNode || "").trim().slice(0, 64) || undefined;
      }
      if (body.proxmoxTemplateId !== undefined) {
        const t = String(body.proxmoxTemplateId || "").trim();
        vm.proxmoxTemplateId = /^\d+$/.test(t) ? t : undefined;
      }
      vm.updatedAt = new Date().toISOString();
      vm.artifacts = buildAndSaveVmBundle(vm);
      vm.lastBuiltAt = vm.updatedAt;
      return { ...vm };
    });
    res.json(updated);
  } catch (err: any) {
    const status = /not found/i.test(err?.message || "") ? 404 : 400;
    res.status(status).json({ error: err?.message || "Failed to update VM." });
  }
});

vmRouter.delete("/api/vms/:id", requireOwnerMutation, (req, res) => {
  const ok = mutateVmStore((s) => {
    const idx = s.vms.findIndex((x) => x.id === req.params.id);
    if (idx === -1) return false;
    s.vms.splice(idx, 1);
    return true;
  });
  if (!ok) return res.status(404).json({ error: "VM profile not found." });
  deleteVmBundleDir(req.params.id);
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Build Real Provisioning Artifacts & Bundle Downloads
// ---------------------------------------------------------------------------
vmRouter.post("/api/vms/:id/build", requireOwnerMutation, (req, res) => {
  try {
    const vm = loadVmStore().vms.find((x) => x.id === req.params.id);
    if (!vm) return res.status(404).json({ error: "VM profile not found." });
    const metas = buildAndSaveVmBundle(vm);
    const updated = updateVmArtifactsMeta(vm.id, metas);
    res.json({ vm: updated, artifacts: readVmArtifacts(updated) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to build VM bundle." });
  }
});

vmRouter.get("/api/vms/:id/artifacts", (req, res) => {
  const vm = loadVmStore().vms.find((x) => x.id === req.params.id);
  if (!vm) return res.status(404).json({ error: "VM profile not found." });
  res.json({ vmId: vm.id, artifacts: readVmArtifacts(vm) });
});

vmRouter.get("/api/vms/:id/download/:filename", (req, res) => {
  try {
    const vm = loadVmStore().vms.find((x) => x.id === req.params.id);
    if (!vm) return res.status(404).json({ error: "VM profile not found." });
    if (vm.artifacts.length === 0) buildAndSaveVmBundle(vm);
    const { fullPath, safeName } = resolveSafeBundleFile(vm.id, req.params.filename);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: "Artifact not found. Build the bundle first." });
    }
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.send(fs.readFileSync(fullPath, "utf8"));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Invalid download request." });
  }
});

vmRouter.get("/api/vms/:id/bundle.tar.gz", async (req, res) => {
  try {
    const vm = loadVmStore().vms.find((x) => x.id === req.params.id);
    if (!vm) return res.status(404).json({ error: "VM profile not found." });
    const archive = await createVmBundleArchive(vm);
    const slug = sanitizeVmSlug(vm.name, 32) || vm.id;
    res.setHeader("Content-Type", "application/gzip");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}-vm-bundle.tar.gz"`);
    res.send(archive);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to generate archive." });
  }
});

// ---------------------------------------------------------------------------
// Live Provider Lifecycle Actions
// ---------------------------------------------------------------------------
vmRouter.post("/api/vms/:id/action", requireOwnerMutation, async (req, res) => {
  try {
    const action = String(req.body?.action || "").trim() as VmActionType;
    if (!VALID_ACTIONS.includes(action)) {
      return res.status(400).json({ error: `Invalid action "${action}".` });
    }
    const vm = loadVmStore().vms.find((x) => x.id === req.params.id);
    if (!vm) return res.status(404).json({ error: "VM profile not found." });

    const taskCommand =
      typeof req.body?.taskCommand === "string" ? req.body.taskCommand.slice(0, 1500) : undefined;
    const outcome = await executeVmProviderAction(vm, action, { taskCommand });
    let updatedVm = vm;
    if (outcome.remote) {
      updatedVm = mutateVmStore((s) => {
        const target = s.vms.find((x) => x.id === vm.id);
        if (!target) throw new Error("VM profile not found.");
        target.remote = outcome.remote;
        target.updatedAt = new Date().toISOString();
        return { ...target };
      });
    }
    res.json({ ...outcome, vm: updatedVm });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "VM action failed." });
  }
});

// ---------------------------------------------------------------------------
// GitHub Actions Turnkey Workflow Setup & Live Run / Job Inspector
// ---------------------------------------------------------------------------
vmRouter.post("/api/vms/providers/github_actions/install-workflows", requireOwnerMutation, async (_req, res) => {
  try {
    const outcome = await installGithubOsWorkflows();
    res.json(outcome);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to install workflows." });
  }
});

vmRouter.get("/api/vms/providers/github_actions/runs", async (req, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 12;
    const runs = await listGithubWorkflowRuns(limit);
    res.json({ runs });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to load workflow runs." });
  }
});

vmRouter.get("/api/vms/providers/github_actions/runs/:runId/jobs", async (req, res) => {
  try {
    const jobs = await getGithubRunJobs(req.params.runId);
    res.json({ jobs });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to load run jobs." });
  }
});

vmRouter.post("/api/vms/quick-create-suite", requireOwnerMutation, (req, res) => {
  try {
    const providerId = String(req.body?.providerId || "github_actions").trim() as VmProviderId;
    if (!VALID_PROVIDERS.includes(providerId)) {
      return res.status(400).json({ error: "Invalid providerId." });
    }
    const defs: Array<{ os: VmOs; name: string; osImage: string }> = [
      { os: "windows", name: "Windows 11 Runner", osImage: "windows-11-pro" },
      { os: "linux", name: "Ubuntu Linux Runner", osImage: "ubuntu-24.04" },
      { os: "macos", name: "macOS Sequoia Runner", osImage: "macos-15-sequoia" },
      { os: "ios", name: "iOS 18 Simulator", osImage: "ios-18-simulator" },
    ];
    const now = new Date().toISOString();
    const created: VmProfile[] = [];
    mutateVmStore((s) => {
      for (const def of defs) {
        if (!VM_PROVIDER_META[providerId].supportedOs.includes(def.os)) continue;
        if (s.vms.some((v) => v.os === def.os && v.providerId === providerId && v.name === def.name)) {
          continue;
        }
        const spec = VM_OS_CATALOG.find((c) => c.id === def.osImage)!;
        const vm: VmProfile = {
          id: makeVmId(def.os),
          name: def.name,
          os: def.os,
          osImage: spec.id,
          arch: spec.defaultArch,
          vcpus: spec.defaultVcpus,
          memoryMb: spec.defaultMemoryMb,
          diskGb: spec.defaultDiskGb,
          username: def.os === "windows" ? "agentuser" : def.os === "macos" ? "admin" : "agentforge",
          providerId,
          artifacts: [],
          createdAt: now,
          updatedAt: now,
        };
        vm.artifacts = buildAndSaveVmBundle(vm);
        vm.lastBuiltAt = now;
        s.vms.unshift(vm);
        created.push(vm);
      }
    });
    res.status(201).json({ created, vms: loadVmStore().vms });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to create OS suite." });
  }
});
