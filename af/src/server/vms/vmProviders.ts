import { buildCloudInitUserData } from "./vmBuilder";
import { probeHostCapabilities } from "./vmHostProbe";
import {
  isProviderConfigured,
  loadVmStore,
  sanitizeVmSlug,
  VM_OS_CATALOG,
  type StoredProviderConfig,
} from "./vmStore";
import type {
  GitHubRunJob,
  GitHubRunSummary,
  GitHubWorkflowInstallItem,
  VmActionResult,
  VmActionType,
  VmOs,
  VmProfile,
  VmProviderId,
  VmRemoteRef,
} from "../../shared/vmTypes";

const TIMEOUT_MS = 15_000;

export function validateExternalHttpsUrl(raw: string, allowHttpLocalLan = false): string {
  let u: URL;
  try {
    u = new URL(String(raw || "").trim());
  } catch {
    throw new Error("Enter a valid URL (e.g. https://host.example.com).");
  }
  if (u.username || u.password) {
    throw new Error("Do not embed credentials inside the endpoint URL.");
  }
  const host = u.hostname.toLowerCase();
  if (
    host === "169.254.169.254" ||
    host === "metadata.google.internal" ||
    host === "metadata.internal"
  ) {
    throw new Error("Metadata service addresses are blocked.");
  }
  if (u.protocol !== "https:" && !(allowHttpLocalLan && u.protocol === "http:")) {
    throw new Error("Endpoint URL must use https://.");
  }
  return u.origin;
}

async function apiJson(
  url: string,
  init: RequestInit = {}
): Promise<{ status: number; ok: boolean; data: any; rawText: string }> {
  const res = await fetch(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      ...(init.headers || {}),
    },
  });
  const rawText = await res.text();
  let data: any = null;
  if (rawText.trim()) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }
  return { status: res.status, ok: res.ok, data, rawText };
}

function getProviderOrThrow(id: VmProviderId): StoredProviderConfig {
  const store = loadVmStore();
  return store.providers[id];
}

function getImage(vm: VmProfile) {
  return VM_OS_CATALOG.find((x) => x.id === vm.osImage);
}

// ---------------------------------------------------------------------------
// Live Upstream Connection Tests
// ---------------------------------------------------------------------------
export async function testVmProviderConnection(
  providerId: VmProviderId
): Promise<{ ok: boolean; message: string }> {
  if (providerId === "local") {
    const probe = await probeHostCapabilities();
    const anyOk = Object.values(probe.localSupport).some((s) => s.supported);
    return {
      ok: anyOk,
      message: anyOk
        ? "Local host supports at least one VM target."
        : `Host (${probe.platform}/${probe.arch}, ${probe.isGvisor ? "gVisor sandbox" : probe.release}) lacks local hypervisor binaries or /dev/kvm.`,
    };
  }

  const cfg = getProviderOrThrow(providerId);
  if (!isProviderConfigured(cfg)) {
    return { ok: false, message: "Provider is missing required credentials or settings." };
  }

  try {
    if (providerId === "proxmox") {
      const origin = validateExternalHttpsUrl(cfg.endpointUrl || "", true);
      const res = await apiJson(`${origin}/api2/json/version`, {
        headers: { Authorization: `PVEAPIToken=${cfg.apiToken}` },
      });
      if (!res.ok) return { ok: false, message: `Proxmox returned HTTP ${res.status}.` };
      const ver = res.data?.data?.version || "unknown";
      return { ok: true, message: `Connected to Proxmox VE v${ver} (node: ${cfg.meta.node}).` };
    }

    if (providerId === "digitalocean") {
      const res = await apiJson("https://api.digitalocean.com/v2/account", {
        headers: { Authorization: `Bearer ${cfg.apiToken}` },
      });
      if (!res.ok) return { ok: false, message: `DigitalOcean returned HTTP ${res.status}.` };
      const email = res.data?.account?.email || "account";
      const status = res.data?.account?.status || "active";
      return { ok: true, message: `Connected as ${email} (${status}).` };
    }

    if (providerId === "hetzner") {
      const res = await apiJson("https://api.hetzner.cloud/v1/server_types?per_page=1", {
        headers: { Authorization: `Bearer ${cfg.apiToken}` },
      });
      if (!res.ok) return { ok: false, message: `Hetzner Cloud returned HTTP ${res.status}.` };
      return { ok: true, message: "Connected to Hetzner Cloud API." };
    }

    if (providerId === "github_actions") {
      const owner = encodeURIComponent(cfg.meta.owner || "");
      const repo = encodeURIComponent(cfg.meta.repo || "");
      const res = await apiJson(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: {
          Authorization: `Bearer ${cfg.apiToken}`,
          "User-Agent": "AgentForge-VMStudio",
        },
      });
      if (!res.ok) return { ok: false, message: `GitHub returned HTTP ${res.status}.` };
      return {
        ok: true,
        message: `Connected to ${res.data?.full_name || `${cfg.meta.owner}/${cfg.meta.repo}`} (${res.data?.private ? "private" : "public"}).`,
      };
    }

    if (providerId === "corellium") {
      const origin = validateExternalHttpsUrl(cfg.endpointUrl || "", false);
      const res = await apiJson(`${origin}/api/v1/projects`, {
        headers: { Authorization: `Bearer ${cfg.apiToken}` },
      });
      if (!res.ok) return { ok: false, message: `Corellium returned HTTP ${res.status}.` };
      const count = Array.isArray(res.data) ? res.data.length : 0;
      return { ok: true, message: `Connected to Corellium (${count} project${count === 1 ? "" : "s"}).` };
    }

    return { ok: false, message: "Unsupported provider." };
  } catch (err: any) {
    return { ok: false, message: err?.message || "Connection check failed." };
  }
}

// ---------------------------------------------------------------------------
// Real VM Lifecycle Execution
// ---------------------------------------------------------------------------
export async function executeVmProviderAction(
  vm: VmProfile,
  action: VmActionType,
  options?: { taskCommand?: string }
): Promise<VmActionResult> {
  if (vm.providerId === "local") {
    const probe = await probeHostCapabilities();
    const support = probe.localSupport[vm.os];
    return {
      ok: false,
      action,
      message: support.reason,
      hint: "Download the generated bundle to run on compatible hardware, or edit this VM to use Proxmox VE, DigitalOcean, Hetzner, GitHub Actions, or Corellium.",
    };
  }

  const cfg = getProviderOrThrow(vm.providerId);
  if (!isProviderConfigured(cfg)) {
    return {
      ok: false,
      action,
      message: `Configure ${vm.providerId} credentials in Host & Providers before running "${action}".`,
    };
  }

  try {
    switch (vm.providerId) {
      case "digitalocean":
        return await runDigitalOceanAction(vm, cfg, action);
      case "hetzner":
        return await runHetznerAction(vm, cfg, action);
      case "proxmox":
        return await runProxmoxAction(vm, cfg, action);
      case "github_actions":
        return await runGithubActionsAction(vm, cfg, action, options?.taskCommand);
      case "corellium":
        return await runCorelliumAction(vm, cfg, action);
      default:
        return { ok: false, action, message: `Unsupported provider: ${vm.providerId}` };
    }
  } catch (err: any) {
    return {
      ok: false,
      action,
      message: err?.message || "Upstream VM provider request failed.",
    };
  }
}

async function runDigitalOceanAction(
  vm: VmProfile,
  cfg: StoredProviderConfig,
  action: VmActionType
): Promise<VmActionResult> {
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    "Content-Type": "application/json",
  };
  const now = new Date().toISOString();

  if (action === "provision") {
    if (vm.os !== "linux") {
      return { ok: false, action, message: "DigitalOcean Droplets only support Linux VMs." };
    }
    const slug = sanitizeVmSlug(vm.name, 32) || vm.id;
    const region = cfg.meta.region || "nyc3";
    const size = cfg.meta.size || (vm.memoryMb >= 4096 ? "s-2vcpu-4gb" : "s-1vcpu-2gb");
    const image = getImage(vm)?.doSlug || "ubuntu-24-04-x64";

    const res = await apiJson("https://api.digitalocean.com/v2/droplets", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: slug,
        region,
        size,
        image,
        user_data: buildCloudInitUserData(vm),
        tags: ["agentforge-vm"],
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        action,
        message: res.data?.message || `DigitalOcean HTTP ${res.status}`,
      };
    }
    const droplet = res.data?.droplet;
    const ip = droplet?.networks?.v4?.find((n: any) => n.type === "public")?.ip_address;
    const remote: VmRemoteRef = {
      providerId: "digitalocean",
      externalId: String(droplet?.id || ""),
      status: droplet?.status || "new",
      ipAddress: ip,
      externalUrl: droplet?.id ? `https://cloud.digitalocean.com/droplets/${droplet.id}` : undefined,
      lastSyncedAt: now,
      lastMessage: "Droplet created",
    };
    return { ok: true, action, message: `Provisioned DigitalOcean Droplet #${remote.externalId}.`, remote };
  }

  const extId = vm.remote?.externalId;
  if (!extId) {
    return { ok: false, action, message: "Provision this VM first before running lifecycle actions." };
  }

  if (action === "status") {
    const res = await apiJson(`https://api.digitalocean.com/v2/droplets/${encodeURIComponent(extId)}`, { headers });
    if (!res.ok) return { ok: false, action, message: res.data?.message || `DigitalOcean HTTP ${res.status}` };
    const droplet = res.data?.droplet;
    const ip = droplet?.networks?.v4?.find((n: any) => n.type === "public")?.ip_address;
    return {
      ok: true,
      action,
      message: `Droplet #${extId} is ${droplet?.status || "unknown"}.`,
      remote: {
        ...vm.remote,
        providerId: "digitalocean",
        status: droplet?.status,
        ipAddress: ip,
        lastSyncedAt: now,
      },
    };
  }

  if (action === "delete_remote") {
    const res = await apiJson(`https://api.digitalocean.com/v2/droplets/${encodeURIComponent(extId)}`, {
      method: "DELETE",
      headers,
    });
    if (!res.ok && res.status !== 204) {
      return { ok: false, action, message: res.data?.message || `DigitalOcean HTTP ${res.status}` };
    }
    return {
      ok: true,
      action,
      message: `Deleted DigitalOcean Droplet #${extId}.`,
      remote: { providerId: "digitalocean", status: "deleted", lastSyncedAt: now },
    };
  }

  const actionType = action === "start" ? "power_on" : action === "stop" ? "power_off" : "reboot";
  const res = await apiJson(
    `https://api.digitalocean.com/v2/droplets/${encodeURIComponent(extId)}/actions`,
    { method: "POST", headers, body: JSON.stringify({ type: actionType }) }
  );
  if (!res.ok) return { ok: false, action, message: res.data?.message || `DigitalOcean HTTP ${res.status}` };
  return {
    ok: true,
    action,
    message: `Sent "${actionType}" to Droplet #${extId}.`,
    remote: {
      ...vm.remote,
      providerId: "digitalocean",
      status: res.data?.action?.status || actionType,
      lastSyncedAt: now,
    },
  };
}

async function runHetznerAction(
  vm: VmProfile,
  cfg: StoredProviderConfig,
  action: VmActionType
): Promise<VmActionResult> {
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    "Content-Type": "application/json",
  };
  const now = new Date().toISOString();

  if (action === "provision") {
    if (vm.os !== "linux") {
      return { ok: false, action, message: "Hetzner Cloud servers only support Linux VMs here." };
    }
    const slug = sanitizeVmSlug(vm.name, 32) || vm.id;
    const serverType = cfg.meta.serverType || "cx22";
    const location = cfg.meta.location || "nbg1";
    const image = getImage(vm)?.hetznerImage || "ubuntu-24.04";

    const res = await apiJson("https://api.hetzner.cloud/v1/servers", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: slug,
        server_type: serverType,
        location,
        image,
        user_data: buildCloudInitUserData(vm),
        labels: { managed_by: "agentforge" },
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        action,
        message: res.data?.error?.message || `Hetzner HTTP ${res.status}`,
      };
    }
    const srv = res.data?.server;
    const remote: VmRemoteRef = {
      providerId: "hetzner",
      externalId: String(srv?.id || ""),
      status: srv?.status || "initializing",
      ipAddress: srv?.public_net?.ipv4?.ip,
      lastSyncedAt: now,
      lastMessage: "Server created",
    };
    return { ok: true, action, message: `Provisioned Hetzner server #${remote.externalId}.`, remote };
  }

  const extId = vm.remote?.externalId;
  if (!extId) {
    return { ok: false, action, message: "Provision this VM first before running lifecycle actions." };
  }

  if (action === "status") {
    const res = await apiJson(`https://api.hetzner.cloud/v1/servers/${encodeURIComponent(extId)}`, { headers });
    if (!res.ok) return { ok: false, action, message: res.data?.error?.message || `Hetzner HTTP ${res.status}` };
    const srv = res.data?.server;
    return {
      ok: true,
      action,
      message: `Hetzner server #${extId} is ${srv?.status || "unknown"}.`,
      remote: {
        ...vm.remote,
        providerId: "hetzner",
        status: srv?.status,
        ipAddress: srv?.public_net?.ipv4?.ip,
        lastSyncedAt: now,
      },
    };
  }

  if (action === "delete_remote") {
    const res = await apiJson(`https://api.hetzner.cloud/v1/servers/${encodeURIComponent(extId)}`, {
      method: "DELETE",
      headers,
    });
    if (!res.ok) return { ok: false, action, message: res.data?.error?.message || `Hetzner HTTP ${res.status}` };
    return {
      ok: true,
      action,
      message: `Deleted Hetzner server #${extId}.`,
      remote: { providerId: "hetzner", status: "deleted", lastSyncedAt: now },
    };
  }

  const verb = action === "start" ? "poweron" : action === "stop" ? "poweroff" : "reboot";
  const res = await apiJson(
    `https://api.hetzner.cloud/v1/servers/${encodeURIComponent(extId)}/actions/${verb}`,
    { method: "POST", headers }
  );
  if (!res.ok) return { ok: false, action, message: res.data?.error?.message || `Hetzner HTTP ${res.status}` };
  return {
    ok: true,
    action,
    message: `Sent "${verb}" to Hetzner server #${extId}.`,
    remote: { ...vm.remote, providerId: "hetzner", status: verb, lastSyncedAt: now },
  };
}

async function runProxmoxAction(
  vm: VmProfile,
  cfg: StoredProviderConfig,
  action: VmActionType
): Promise<VmActionResult> {
  const origin = validateExternalHttpsUrl(cfg.endpointUrl || "", true);
  const node = encodeURIComponent(vm.proxmoxNode || cfg.meta.node || "");
  if (!node) return { ok: false, action, message: "Proxmox node name is required." };

  const headers = {
    Authorization: `PVEAPIToken=${cfg.apiToken}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  const now = new Date().toISOString();

  if (action === "provision") {
    if (vm.os !== "linux" && vm.os !== "windows") {
      return { ok: false, action, message: "Proxmox VE supports Linux and Windows VMs." };
    }
    // Allocate next VMID from cluster
    const nextRes = await apiJson(`${origin}/api2/json/cluster/nextid`, { headers });
    if (!nextRes.ok) {
      return { ok: false, action, message: `Proxmox nextid HTTP ${nextRes.status}.` };
    }
    const vmid = String(nextRes.data?.data || "");
    if (!/^\d+$/.test(vmid)) {
      return { ok: false, action, message: "Proxmox did not return a valid VMID." };
    }

    const templateId = vm.proxmoxTemplateId?.trim();
    if (templateId && /^\d+$/.test(templateId)) {
      const cloneBody = new URLSearchParams({
        newid: vmid,
        name: sanitizeVmSlug(vm.name, 32) || vm.id,
        full: "1",
      });
      const res = await apiJson(
        `${origin}/api2/json/nodes/${node}/qemu/${encodeURIComponent(templateId)}/clone`,
        { method: "POST", headers, body: cloneBody.toString() }
      );
      if (!res.ok) return { ok: false, action, message: `Proxmox clone HTTP ${res.status}.` };
    } else {
      const form = new URLSearchParams({
        vmid,
        name: sanitizeVmSlug(vm.name, 32) || vm.id,
        cores: String(vm.vcpus),
        memory: String(vm.memoryMb),
        ostype: vm.os === "windows" ? "win11" : "l26",
        scsihw: "virtio-scsi-pci",
        net0: "virtio,bridge=vmbr0",
      });
      const res = await apiJson(`${origin}/api2/json/nodes/${node}/qemu`, {
        method: "POST",
        headers,
        body: form.toString(),
      });
      if (!res.ok) return { ok: false, action, message: `Proxmox create HTTP ${res.status}.` };
    }

    return {
      ok: true,
      action,
      message: `Created Proxmox QEMU VM ${vmid} on node ${vm.proxmoxNode || cfg.meta.node}.`,
      remote: {
        providerId: "proxmox",
        externalId: vmid,
        node: vm.proxmoxNode || cfg.meta.node,
        status: "created",
        consoleUrl: `${origin}/#v1:0:=qemu%2F${vmid}`,
        externalUrl: `${origin}/#v1:0:=qemu%2F${vmid}`,
        lastSyncedAt: now,
      },
    };
  }

  const vmid = vm.remote?.externalId;
  if (!vmid || !/^\d+$/.test(vmid)) {
    return { ok: false, action, message: "Provision this VM on Proxmox first." };
  }
  const targetNode = encodeURIComponent(vm.remote?.node || vm.proxmoxNode || cfg.meta.node || "");

  if (action === "status") {
    const res = await apiJson(
      `${origin}/api2/json/nodes/${targetNode}/qemu/${vmid}/status/current`,
      { headers }
    );
    if (!res.ok) return { ok: false, action, message: `Proxmox status HTTP ${res.status}.` };
    const status = res.data?.data?.status || "unknown";
    return {
      ok: true,
      action,
      message: `Proxmox VM ${vmid} is ${status}.`,
      remote: {
        ...vm.remote,
        providerId: "proxmox",
        status,
        consoleUrl: `${origin}/#v1:0:=qemu%2F${vmid}`,
        lastSyncedAt: now,
      },
    };
  }

  if (action === "delete_remote") {
    const res = await apiJson(
      `${origin}/api2/json/nodes/${targetNode}/qemu/${vmid}`,
      { method: "DELETE", headers }
    );
    if (!res.ok) return { ok: false, action, message: `Proxmox delete HTTP ${res.status}.` };
    return {
      ok: true,
      action,
      message: `Deleted Proxmox VM ${vmid}.`,
      remote: { providerId: "proxmox", status: "deleted", lastSyncedAt: now },
    };
  }

  const verb = action === "start" ? "start" : action === "stop" ? "stop" : "reboot";
  const res = await apiJson(
    `${origin}/api2/json/nodes/${targetNode}/qemu/${vmid}/status/${verb}`,
    { method: "POST", headers }
  );
  if (!res.ok) return { ok: false, action, message: `Proxmox ${verb} HTTP ${res.status}.` };
  return {
    ok: true,
    action,
    message: `Sent "${verb}" to Proxmox VM ${vmid}.`,
    remote: { ...vm.remote, providerId: "proxmox", status: verb, lastSyncedAt: now },
  };
}

async function runGithubActionsAction(
  vm: VmProfile,
  cfg: StoredProviderConfig,
  action: VmActionType,
  taskCommand?: string
): Promise<VmActionResult> {
  const owner = encodeURIComponent(cfg.meta.owner || "");
  const repo = encodeURIComponent(cfg.meta.repo || "");
  const workflowFile =
    cfg.meta[`workflow_${vm.os}`] ||
    cfg.meta.workflow ||
    `vm-${vm.os}.yml`;
  const ref = cfg.meta.ref || "main";
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "AgentForge-VMStudio",
  };
  const now = new Date().toISOString();

  if (action === "provision" || action === "start" || action === "reboot") {
    const cleanCmd = String(taskCommand || vm.bootstrapScript || "").trim().slice(0, 1500);
    const res = await apiJson(
      `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          ref,
          inputs: {
            vm_name: sanitizeVmSlug(vm.name, 32) || vm.id,
            task_command: cleanCmd,
          },
        }),
      }
    );
    if (!res.ok && res.status !== 204) {
      return {
        ok: false,
        action,
        message:
          res.data?.message ||
          `GitHub dispatch failed (HTTP ${res.status}). Click "Install All 4 OS Workflows" in Host & Providers first so .github/workflows/${workflowFile} exists on branch "${ref}".`,
      };
    }
    const runsUrl = `https://github.com/${cfg.meta.owner}/${cfg.meta.repo}/actions/workflows/${encodeURIComponent(workflowFile)}`;
    return {
      ok: true,
      action,
      message: `Dispatched GitHub Actions ${vm.os.toUpperCase()} runner workflow (${workflowFile}).`,
      remote: {
        providerId: "github_actions",
        status: "dispatched",
        externalUrl: runsUrl,
        lastSyncedAt: now,
        lastMessage: `Dispatched ${workflowFile} on ${ref}`,
      },
    };
  }

  if (action === "status") {
    const res = await apiJson(
      `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/runs?per_page=1`,
      { headers }
    );
    if (!res.ok) return { ok: false, action, message: res.data?.message || `GitHub HTTP ${res.status}` };
    const latest = res.data?.workflow_runs?.[0];
    if (!latest) {
      return { ok: true, action, message: `No runs found yet for ${workflowFile}.` };
    }
    return {
      ok: true,
      action,
      message: `Latest run #${latest.run_number}: ${latest.status}${latest.conclusion ? ` (${latest.conclusion})` : ""}.`,
      remote: {
        providerId: "github_actions",
        externalId: String(latest.id),
        status: latest.conclusion || latest.status,
        externalUrl: latest.html_url,
        lastSyncedAt: now,
      },
    };
  }

  if (action === "stop" || action === "delete_remote") {
    const runId = vm.remote?.externalId;
    if (!runId) return { ok: false, action, message: "Refresh status first to locate an active workflow run ID." };
    const res = await apiJson(
      `https://api.github.com/repos/${owner}/${repo}/actions/runs/${encodeURIComponent(runId)}/cancel`,
      { method: "POST", headers }
    );
    if (!res.ok && res.status !== 202) {
      return { ok: false, action, message: res.data?.message || `GitHub cancel HTTP ${res.status}` };
    }
    return {
      ok: true,
      action,
      message: `Requested cancellation of workflow run ${runId}.`,
      remote: { ...vm.remote, providerId: "github_actions", status: "cancelled", lastSyncedAt: now },
    };
  }

  return { ok: false, action, message: `Unsupported action "${action}" for GitHub Actions.` };
}

async function runCorelliumAction(
  vm: VmProfile,
  cfg: StoredProviderConfig,
  action: VmActionType
): Promise<VmActionResult> {
  const origin = validateExternalHttpsUrl(cfg.endpointUrl || "", false);
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    "Content-Type": "application/json",
  };
  const now = new Date().toISOString();

  if (action === "provision") {
    if (vm.os !== "ios") {
      return { ok: false, action, message: "Corellium provisions virtual iOS devices." };
    }
    const projectId = cfg.meta.projectId;
    if (!projectId) {
      return { ok: false, action, message: "Add your Corellium Project ID in Host & Providers." };
    }
    const spec = getImage(vm);
    const res = await apiJson(`${origin}/api/v1/instances`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: vm.name,
        project: projectId,
        flavor: spec?.corelliumFlavor || "iphone15pm",
        os: spec?.version || "18.0",
      }),
    });
    if (!res.ok) return { ok: false, action, message: res.data?.error || `Corellium HTTP ${res.status}` };
    const id = String(res.data?.id || "");
    return {
      ok: true,
      action,
      message: `Created Corellium virtual iOS device (${id}).`,
      remote: {
        providerId: "corellium",
        externalId: id,
        status: "creating",
        externalUrl: id ? `${origin}/devices/${id}` : undefined,
        consoleUrl: id ? `${origin}/devices/${id}` : undefined,
        lastSyncedAt: now,
      },
    };
  }

  const extId = vm.remote?.externalId;
  if (!extId) return { ok: false, action, message: "Provision this iOS device on Corellium first." };

  if (action === "status") {
    const res = await apiJson(`${origin}/api/v1/instances/${encodeURIComponent(extId)}`, { headers });
    if (!res.ok) return { ok: false, action, message: res.data?.error || `Corellium HTTP ${res.status}` };
    return {
      ok: true,
      action,
      message: `iOS device is ${res.data?.state || "unknown"}.`,
      remote: {
        ...vm.remote,
        providerId: "corellium",
        status: res.data?.state,
        lastSyncedAt: now,
      },
    };
  }

  if (action === "delete_remote") {
    const res = await apiJson(`${origin}/api/v1/instances/${encodeURIComponent(extId)}`, {
      method: "DELETE",
      headers,
    });
    if (!res.ok && res.status !== 204) {
      return { ok: false, action, message: res.data?.error || `Corellium HTTP ${res.status}` };
    }
    return {
      ok: true,
      action,
      message: `Deleted Corellium iOS device ${extId}.`,
      remote: { providerId: "corellium", status: "deleted", lastSyncedAt: now },
    };
  }

  const verb = action === "start" ? "start" : action === "stop" ? "stop" : "reboot";
  const res = await apiJson(
    `${origin}/api/v1/instances/${encodeURIComponent(extId)}/${verb}`,
    { method: "POST", headers }
  );
  if (!res.ok && res.status !== 204) {
    return { ok: false, action, message: res.data?.error || `Corellium HTTP ${res.status}` };
  }
  return {
    ok: true,
    action,
    message: `Sent "${verb}" to Corellium iOS device.`,
    remote: { ...vm.remote, providerId: "corellium", status: verb, lastSyncedAt: now },
  };
}

// ---------------------------------------------------------------------------
// GitHub Actions Turnkey Workflow Installer & Live Run / Job Inspector
// ---------------------------------------------------------------------------
function buildCanonicalGithubWorkflow(os: VmOs): string {
  if (os === "linux") {
    return `name: AgentForge Linux VM
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "VM profile name"
        required: false
        default: "linux-vm"
      task_command:
        description: "Optional bash command to run"
        required: false
        default: ""

jobs:
  run-linux:
    runs-on: ubuntu-latest
    steps:
      - name: Host info
        env:
          VM_NAME: \${{ inputs.vm_name }}
        run: |
          echo "AgentForge Linux VM: $VM_NAME"
          uname -a
          nproc
          free -h
      - name: Run task command
        if: inputs.task_command != ''
        env:
          TASK_CMD: \${{ inputs.task_command }}
        run: |
          echo "$TASK_CMD" > /tmp/af-task.sh
          bash /tmp/af-task.sh
`;
  }
  if (os === "windows") {
    return `name: AgentForge Windows VM
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "VM profile name"
        required: false
        default: "windows-vm"
      task_command:
        description: "Optional PowerShell command to run"
        required: false
        default: ""

jobs:
  run-windows:
    runs-on: windows-latest
    steps:
      - name: Host info
        shell: pwsh
        env:
          VM_NAME: \${{ inputs.vm_name }}
        run: |
          Write-Host "AgentForge Windows VM: $env:VM_NAME"
          Get-ComputerInfo | Select-Object OsName, OsVersion, CsNumberOfLogicalProcessors, CsTotalPhysicalMemory
      - name: Run task command
        if: inputs.task_command != ''
        shell: pwsh
        env:
          TASK_CMD: \${{ inputs.task_command }}
        run: |
          Set-Content -Path "$env:RUNNER_TEMP\\af-task.ps1" -Value $env:TASK_CMD
          pwsh -NoProfile -ExecutionPolicy Bypass -File "$env:RUNNER_TEMP\\af-task.ps1"
`;
  }
  if (os === "macos") {
    return `name: AgentForge macOS VM
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "VM profile name"
        required: false
        default: "macos-vm"
      task_command:
        description: "Optional shell command to run"
        required: false
        default: ""

jobs:
  run-macos:
    runs-on: macos-15
    steps:
      - name: Host info
        env:
          VM_NAME: \${{ inputs.vm_name }}
        run: |
          echo "AgentForge macOS VM: $VM_NAME"
          sw_vers
          uname -m
          sysctl -n hw.ncpu
      - name: Run task command
        if: inputs.task_command != ''
        env:
          TASK_CMD: \${{ inputs.task_command }}
        run: |
          echo "$TASK_CMD" > /tmp/af-task.sh
          bash /tmp/af-task.sh
`;
  }
  return `name: AgentForge iOS Simulator
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "Simulator profile name"
        required: false
        default: "ios-sim"
      task_command:
        description: "Optional shell command after booting simulator"
        required: false
        default: ""

jobs:
  run-ios:
    runs-on: macos-15
    steps:
      - name: Xcode & iOS runtimes
        env:
          VM_NAME: \${{ inputs.vm_name }}
        run: |
          echo "AgentForge iOS Simulator: $VM_NAME"
          xcodebuild -version
          xcrun simctl list runtimes available | grep iOS || true
      - name: Boot iOS Simulator
        run: |
          UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k,v in d.items() if "iOS" in k for x in v if "iPhone" in x["name"]))')
          echo "SIM_UDID=$UDID" >> "$GITHUB_ENV"
          echo "Booting iOS Simulator $UDID"
          xcrun simctl boot "$UDID"
          xcrun simctl bootstatus "$UDID" -b
          xcrun simctl list devices booted
      - name: Run task command
        if: inputs.task_command != ''
        env:
          TASK_CMD: \${{ inputs.task_command }}
        run: |
          echo "$TASK_CMD" > /tmp/af-task.sh
          bash /tmp/af-task.sh
`;
}

function getGithubAuthContext() {
  const cfg = getProviderOrThrow("github_actions");
  if (!isProviderConfigured(cfg)) {
    throw new Error("Configure GitHub Actions PAT, owner, and repo first.");
  }
  const owner = String(cfg.meta.owner || "").trim();
  const repo = String(cfg.meta.repo || "").trim();
  const ref = String(cfg.meta.ref || "main").trim() || "main";
  if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) {
    throw new Error("Invalid GitHub owner or repository name.");
  }
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "AgentForge-VMStudio",
  };
  return { owner, repo, ref, headers };
}

export async function installGithubOsWorkflows(): Promise<{
  ok: boolean;
  items: GitHubWorkflowInstallItem[];
}> {
  const { owner, repo, ref, headers } = getGithubAuthContext();
  const targets: VmOs[] = ["linux", "windows", "macos", "ios"];
  const items: GitHubWorkflowInstallItem[] = [];

  for (const os of targets) {
    const filePath = `.github/workflows/vm-${os}.yml`;
    const encodedPath = `.github/workflows/vm-${os}.yml`;
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
    try {
      // Check existing SHA so updating works cleanly
      const existing = await apiJson(`${apiUrl}?ref=${encodeURIComponent(ref)}`, { headers });
      const sha = existing.ok && typeof existing.data?.sha === "string" ? existing.data.sha : undefined;
      const contentB64 = Buffer.from(buildCanonicalGithubWorkflow(os), "utf8").toString("base64");
      const putRes = await apiJson(apiUrl, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          message: `${sha ? "Update" : "Add"} AgentForge ${os.toUpperCase()} VM runner workflow`,
          content: contentB64,
          branch: ref,
          ...(sha ? { sha } : {}),
        }),
      });
      if (!putRes.ok) {
        items.push({
          os,
          path: filePath,
          action: "error",
          error: putRes.data?.message || `HTTP ${putRes.status}`,
        });
      } else {
        items.push({
          os,
          path: filePath,
          action: sha ? "updated" : "created",
          url: putRes.data?.content?.html_url,
        });
      }
    } catch (err: any) {
      items.push({
        os,
        path: filePath,
        action: "error",
        error: err?.message || "Request failed",
      });
    }
  }

  return { ok: items.every((i) => i.action !== "error"), items };
}

export async function listGithubWorkflowRuns(limit = 12): Promise<GitHubRunSummary[]> {
  const { owner, repo, headers } = getGithubAuthContext();
  const bounded = Math.max(1, Math.min(30, Math.round(limit)));
  const res = await apiJson(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=${bounded}`,
    { headers }
  );
  if (!res.ok) {
    throw new Error(res.data?.message || `GitHub returned HTTP ${res.status}.`);
  }
  const runs = Array.isArray(res.data?.workflow_runs) ? res.data.workflow_runs : [];
  return runs.map((r: any) => ({
    id: Number(r.id),
    runNumber: Number(r.run_number || 0),
    name: String(r.name || r.path || "Workflow"),
    workflowPath: String(r.path || ""),
    status: String(r.status || "unknown"),
    conclusion: r.conclusion ? String(r.conclusion) : null,
    branch: String(r.head_branch || ""),
    htmlUrl: String(r.html_url || ""),
    createdAt: String(r.created_at || ""),
    updatedAt: String(r.updated_at || ""),
  }));
}

export async function getGithubRunJobs(runId: string): Promise<GitHubRunJob[]> {
  const cleanId = String(runId || "").trim();
  if (!/^\d+$/.test(cleanId)) {
    throw new Error("Invalid workflow run ID.");
  }
  const { owner, repo, headers } = getGithubAuthContext();
  const res = await apiJson(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${cleanId}/jobs`,
    { headers }
  );
  if (!res.ok) {
    throw new Error(res.data?.message || `GitHub returned HTTP ${res.status}.`);
  }
  const jobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  return jobs.map((j: any) => ({
    id: Number(j.id),
    name: String(j.name || "Job"),
    status: String(j.status || "unknown"),
    conclusion: j.conclusion ? String(j.conclusion) : null,
    runnerName: j.runner_name ? String(j.runner_name) : null,
    steps: Array.isArray(j.steps)
      ? j.steps.map((s: any) => ({
          number: Number(s.number || 0),
          name: String(s.name || "Step"),
          status: String(s.status || "unknown"),
          conclusion: s.conclusion ? String(s.conclusion) : null,
        }))
      : [],
  }));
}
