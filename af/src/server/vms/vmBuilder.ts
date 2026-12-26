import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import {
  resolveSafeBundleFile,
  resolveVmBundleDir,
  sanitizeVmSlug,
  VM_OS_CATALOG,
} from "./vmStore";
import type { VmArtifactContent, VmArtifactMeta, VmProfile } from "../../shared/vmTypes";

const execFileAsync = promisify(execFile);

function escapeXml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeSh(raw: string): string {
  return `'${String(raw || "").replace(/'/g, `'\\''`)}'`;
}

function indentBlock(raw: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return String(raw || "")
    .split("\n")
    .map((line) => (line.length > 0 ? pad + line : line))
    .join("\n");
}

function findImage(vm: VmProfile) {
  return VM_OS_CATALOG.find((x) => x.id === vm.osImage) || VM_OS_CATALOG.find((x) => x.os === vm.os);
}

export function buildCloudInitUserData(vm: VmProfile): string {
  const user = sanitizeVmSlug(vm.username || "agentforge", 32) || "agentforge";
  const host = sanitizeVmSlug(vm.name, 32) || "vm-node";
  const sshKey = String(vm.sshPublicKey || "").trim();
  const bootstrap = String(vm.bootstrapScript || "").trim();

  const lines: string[] = [
    "#cloud-config",
    `hostname: ${host}`,
    "manage_etc_hosts: true",
    "package_update: true",
    "package_upgrade: false",
    "packages:",
    "  - curl",
    "  - git",
    "  - ca-certificates",
    "  - jq",
    "users:",
    `  - name: ${user}`,
    "    groups: [sudo]",
    "    shell: /bin/bash",
    "    sudo: ALL=(ALL) NOPASSWD:ALL",
  ];
  if (sshKey) {
    lines.push("    ssh_authorized_keys:", `      - ${sshKey}`);
  }
  lines.push("write_files:", "  - path: /etc/agentforge-vm.txt", "    content: |");
  lines.push(`      VM: ${vm.name}`);
  lines.push(`      OS: ${vm.osImage} (${vm.arch})`);
  lines.push(`      Specs: ${vm.vcpus} vCPU / ${vm.memoryMb} MB RAM / ${vm.diskGb} GB Disk`);

  if (bootstrap) {
    lines.push("  - path: /opt/agentforge-bootstrap.sh", "    permissions: '0755'", "    content: |");
    lines.push(indentBlock(bootstrap, 6));
    lines.push("runcmd:", "  - bash /opt/agentforge-bootstrap.sh");
  } else {
    lines.push("runcmd:", `  - echo "AgentForge VM ${host} ready" > /var/log/agentforge-ready.log`);
  }
  return lines.join("\n") + "\n";
}

function buildLinuxArtifacts(vm: VmProfile): VmArtifactContent[] {
  const slug = sanitizeVmSlug(vm.name, 32) || vm.id;
  const user = sanitizeVmSlug(vm.username || "agentforge", 32) || "agentforge";
  const qemuBin = vm.arch === "arm64" ? "qemu-system-aarch64" : "qemu-system-x86_64";
  const userData = buildCloudInitUserData(vm);

  const metaData = `instance-id: ${vm.id}\nlocal-hostname: ${slug}\n`;

  const runScript = `#!/usr/bin/env bash
set -euo pipefail

# AgentForge Linux VM Launcher (${vm.osImage} · ${vm.arch})
VM_NAME=${escapeSh(slug)}
DISK_IMG="\${VM_NAME}.qcow2"
SEED_ISO="\${VM_NAME}-seed.iso"
BASE_IMG="\${BASE_IMAGE:-base-${vm.osImage}.img}"

if ! command -v ${qemuBin} >/dev/null 2>&1; then
  echo "Missing ${qemuBin}. Install qemu-system packages on a KVM-capable Linux host." >&2
  exit 1
fi

if [ ! -f "$BASE_IMG" ]; then
  echo "Set BASE_IMAGE=/path/to/${vm.osImage}-cloudimg.img before running." >&2
  exit 1
fi

if [ ! -f "$DISK_IMG" ]; then
  qemu-img create -f qcow2 -F qcow2 -b "$BASE_IMG" "$DISK_IMG" ${vm.diskGb}G
fi

if [ ! -f "$SEED_ISO" ]; then
  if command -v cloud-localds >/dev/null 2>&1; then
    cloud-localds "$SEED_ISO" user-data meta-data
  elif command -v xorriso >/dev/null 2>&1; then
    xorriso -as mkisofs -output "$SEED_ISO" -volid cidata -joliet -rock user-data meta-data
  else
    echo "Install cloud-localds or xorriso to create the cloud-init seed ISO." >&2
    exit 1
  fi
fi

KVM_ARGS=""
if [ -e /dev/kvm ]; then
  KVM_ARGS="-enable-kvm -cpu host"
fi

exec ${qemuBin} \\
  $KVM_ARGS \\
  -name "$VM_NAME" \\
  -m ${vm.memoryMb} \\
  -smp ${vm.vcpus} \\
  -drive file="$DISK_IMG",if=virtio,format=qcow2 \\
  -drive file="$SEED_ISO",if=virtio,media=cdrom \\
  -netdev user,id=net0,hostfwd=tcp::2222-:22 \\
  -device virtio-net-pci,netdev=net0 \\
  -nographic
`;

  const packerHcl = `packer {
  required_plugins {
    qemu = {
      version = ">= 1.1.0"
      source  = "github.com/hashicorp/qemu"
    }
  }
}

variable "iso_url" {
  type = string
}

variable "iso_checksum" {
  type = string
}

source "qemu" "${slug}" {
  vm_name          = "${slug}.qcow2"
  iso_url          = var.iso_url
  iso_checksum     = var.iso_checksum
  output_directory = "output-${slug}"
  disk_size        = "${vm.diskGb}G"
  format           = "qcow2"
  accelerator      = "kvm"
  cpus             = ${vm.vcpus}
  memory           = ${vm.memoryMb}
  headless         = true
  ssh_username     = "${user}"
  ssh_timeout      = "20m"
  http_directory   = "."
}

build {
  sources = ["source.qemu.${slug}"]
}
`;

  const ghWorkflow = `name: Run Linux VM (${slug})
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "VM name"
        default: "${slug}"
      task_note:
        description: "Task description"
        required: false

jobs:
  run-linux:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Host specs
        run: |
          uname -a
          nproc
          free -h
      - name: Execute bootstrap
        run: |
${indentBlock(vm.bootstrapScript?.trim() || `echo "Linux runner ready for ${slug} (${vm.osImage})"`, 10)}
`;

  return [
    makeArtifact("user-data", "yaml", "cloud-init user-data provisioning manifest", userData),
    makeArtifact("meta-data", "yaml", "cloud-init instance metadata", metaData),
    makeArtifact("run-linux.sh", "bash", "QEMU/KVM launch script with cloud-init seed ISO", runScript),
    makeArtifact("linux.pkr.hcl", "hcl", "Packer QEMU HCL2 image build template", packerHcl),
    makeArtifact("github-workflow-linux.yml", "yaml", "GitHub Actions ubuntu-latest runner workflow", ghWorkflow),
  ];
}

function buildWindowsArtifacts(vm: VmProfile): VmArtifactContent[] {
  const slug = sanitizeVmSlug(vm.name, 32) || vm.id;
  const user = sanitizeVmSlug(vm.username || "agentuser", 20) || "agentuser";
  const hostName = slug.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 15).toUpperCase() || "AFWINVM";
  const isWin11 = vm.osImage.includes("11");

  const autounattend = `<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend">
  <settings pass="specialize">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <ComputerName>${escapeXml(hostName)}</ComputerName>
      <TimeZone>UTC</TimeZone>
    </component>
  </settings>
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <InputLocale>en-US</InputLocale>
      <SystemLocale>en-US</SystemLocale>
      <UILanguage>en-US</UILanguage>
      <UserLocale>en-US</UserLocale>
    </component>
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <OOBE>
        <HideEULAPage>true</HideEULAPage>
        <NetworkLocation>Work</NetworkLocation>
        <ProtectYourPC>3</ProtectYourPC>
      </OOBE>
      <UserAccounts>
        <LocalAccounts>
          <LocalAccount wcm:action="add" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
            <Name>${escapeXml(user)}</Name>
            <Group>Administrators</Group>
            <Password>
              <Value>CHANGE_ME_BEFORE_BOOT</Value>
              <PlainText>true</PlainText>
            </Password>
          </LocalAccount>
        </LocalAccounts>
      </UserAccounts>
      <FirstLogonCommands>
        <SynchronousCommand wcm:action="add" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
          <Order>1</Order>
          <Description>Enable OpenSSH Server</Description>
          <CommandLine>powershell -Command "Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0; Start-Service sshd; Set-Service -Name sshd -StartupType Automatic"</CommandLine>
        </SynchronousCommand>
      </FirstLogonCommands>
    </component>
  </settings>
</unattend>
`;

  const runScript = `#!/usr/bin/env bash
set -euo pipefail

# AgentForge Windows VM Launcher (${vm.osImage} · ${vm.arch})
VM_NAME=${escapeSh(slug)}
DISK_IMG="\${VM_NAME}.qcow2"
WIN_ISO="\${WIN_ISO:-windows.iso}"
VIRTIO_ISO="\${VIRTIO_ISO:-virtio-win.iso}"

if ! command -v qemu-system-x86_64 >/dev/null 2>&1; then
  echo "Missing qemu-system-x86_64. Run on a KVM-capable Linux host." >&2
  exit 1
fi

if [ ! -f "$DISK_IMG" ]; then
  qemu-img create -f qcow2 "$DISK_IMG" ${vm.diskGb}G
fi

${
  isWin11
    ? `# Windows 11 requires TPM 2.0 emulation via swtpm
TPM_ARGS=""
if command -v swtpm >/dev/null 2>&1; then
  mkdir -p "./tpm-${slug}"
  swtpm socket --tpmstate dir="./tpm-${slug}" --ctrl type=unixio,path="./tpm-${slug}/swtpm-sock" --tpm2 -d
  TPM_ARGS="-chardev socket,id=chrtpm,path=./tpm-${slug}/swtpm-sock -tpmdev emulator,id=tpm0,chardev=chrtpm -device tpm-tis,tpmdev=tpm0"
fi`
    : `TPM_ARGS=""`
}

exec qemu-system-x86_64 \\
  -enable-kvm -cpu host,hv_relaxed,hv_spinlocks=0x1fff,hv_vapic,hv_time \\
  -machine q35 \\
  -name "$VM_NAME" \\
  -m ${vm.memoryMb} \\
  -smp ${vm.vcpus} \\
  $TPM_ARGS \\
  -drive file="$DISK_IMG",if=virtio,format=qcow2 \\
  -drive file="$WIN_ISO",media=cdrom \\
  -drive file="$VIRTIO_ISO",media=cdrom \\
  -netdev user,id=net0,hostfwd=tcp::3389-:3389,hostfwd=tcp::2222-:22 \\
  -device virtio-net-pci,netdev=net0 \\
  -vnc :0
`;

  const packerHcl = `packer {
  required_plugins {
    qemu = {
      version = ">= 1.1.0"
      source  = "github.com/hashicorp/qemu"
    }
  }
}

variable "iso_url" {
  type        = string
  description = "Path or URL to your licensed Windows ISO"
}

variable "iso_checksum" {
  type = string
}

source "qemu" "${slug}" {
  vm_name          = "${slug}.qcow2"
  iso_url          = var.iso_url
  iso_checksum     = var.iso_checksum
  output_directory = "output-${slug}"
  disk_size        = "${vm.diskGb}G"
  format           = "qcow2"
  accelerator      = "kvm"
  machine_type     = "q35"
  cpus             = ${vm.vcpus}
  memory           = ${vm.memoryMb}
  floppy_files     = ["./Autounattend.xml"]
  communicator     = "winrm"
  winrm_username   = "${user}"
  winrm_timeout    = "45m"
}

build {
  sources = ["source.qemu.${slug}"]
}
`;

  const ghWorkflow = `name: Run Windows VM (${slug})
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "VM name"
        default: "${slug}"
      task_note:
        description: "Task description"
        required: false

jobs:
  run-windows:
    runs-on: ${findImage(vm)?.githubRunner || "windows-latest"}
    steps:
      - uses: actions/checkout@v4
      - name: Host specs
        shell: pwsh
        run: |
          Get-ComputerInfo | Select-Object OsName, OsVersion, CsNumberOfLogicalProcessors, CsTotalPhysicalMemory
      - name: Execute bootstrap
        shell: pwsh
        run: |
${indentBlock(vm.bootstrapScript?.trim() || `Write-Host "Windows runner ready for ${slug} (${vm.osImage})"`, 10)}
`;

  return [
    makeArtifact("Autounattend.xml", "xml", "Unattended Windows setup config (replace password before boot)", autounattend),
    makeArtifact("run-windows.sh", "bash", "QEMU/KVM + VirtIO + TPM launcher (supply licensed Windows ISO)", runScript),
    makeArtifact("windows.pkr.hcl", "hcl", "Packer QEMU HCL2 Windows image template", packerHcl),
    makeArtifact("github-workflow-windows.yml", "yaml", "GitHub Actions windows-latest runner workflow", ghWorkflow),
  ];
}

function buildMacosArtifacts(vm: VmProfile): VmArtifactContent[] {
  const slug = sanitizeVmSlug(vm.name, 32) || vm.id;
  const img = findImage(vm)?.tartImage || "ghcr.io/cirruslabs/macos-sequoia-base:latest";

  const runScript = `#!/usr/bin/env bash
set -euo pipefail

# AgentForge macOS VM Launcher via Tart (Apple Silicon / Virtualization.framework)
# NOTE: Must be executed on Apple Silicon macOS hardware per Apple SLA.
VM_NAME=${escapeSh(slug)}
BASE_IMAGE=${escapeSh(img)}

if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ]; then
  echo "macOS VMs require an Apple Silicon Mac (darwin/arm64)." >&2
  exit 1
fi

if ! command -v tart >/dev/null 2>&1; then
  echo "Install Tart first: brew install cirruslabs/cli/tart" >&2
  exit 1
fi

if ! tart list | awk '{print $2}' | grep -qx "$VM_NAME"; then
  tart clone "$BASE_IMAGE" "$VM_NAME"
fi

tart set "$VM_NAME" --cpu ${vm.vcpus} --memory ${vm.memoryMb} --disk-size ${vm.diskGb}
exec tart run "$VM_NAME"
`;

  const packerHcl = `packer {
  required_plugins {
    tart = {
      version = ">= 1.10.0"
      source  = "github.com/cirruslabs/tart"
    }
  }
}

source "tart-cli" "${slug}" {
  from_ipsw    = "latest"
  vm_name      = "${slug}"
  cpu_count    = ${vm.vcpus}
  memory_gb    = ${Math.max(4, Math.round(vm.memoryMb / 1024))}
  disk_size_gb = ${vm.diskGb}
  ssh_username = "${sanitizeVmSlug(vm.username || "admin", 24) || "admin"}"
}

build {
  sources = ["source.tart-cli.${slug}"]
}
`;

  const ghWorkflow = `name: Run macOS VM (${slug})
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "VM name"
        default: "${slug}"
      task_note:
        description: "Task description"
        required: false

jobs:
  run-macos:
    runs-on: ${findImage(vm)?.githubRunner || "macos-15"}
    steps:
      - uses: actions/checkout@v4
      - name: Host specs
        run: |
          sw_vers
          uname -m
          sysctl -n hw.ncpu
      - name: Execute bootstrap
        run: |
${indentBlock(vm.bootstrapScript?.trim() || `echo "Apple Silicon macOS runner ready for ${slug} (${vm.osImage})"`, 10)}
`;

  return [
    makeArtifact("run-macos.sh", "bash", "Tart launcher for Apple Silicon macOS (Virtualization.framework)", runScript),
    makeArtifact("macos.pkr.hcl", "hcl", "Packer Tart HCL2 macOS image build template", packerHcl),
    makeArtifact("github-workflow-macos.yml", "yaml", "GitHub Actions Apple Silicon macOS runner workflow", ghWorkflow),
  ];
}

function buildIosArtifacts(vm: VmProfile): VmArtifactContent[] {
  const slug = sanitizeVmSlug(vm.name, 32) || vm.id;
  const spec = findImage(vm);
  const iosVersion = spec?.version || "18.0";

  const runScript = `#!/usr/bin/env bash
set -euo pipefail

# AgentForge iOS Simulator Launcher (macOS + Xcode required)
SIM_NAME=${escapeSh(vm.name)}
DEVICE_TYPE="\${DEVICE_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-15-Pro}"
RUNTIME_VER=${escapeSh(iosVersion)}

if [ "$(uname -s)" != "Darwin" ] || ! command -v xcrun >/dev/null 2>&1; then
  echo "Xcode iOS Simulator requires macOS with Xcode installed." >&2
  exit 1
fi

RUNTIME_ID="$(xcrun simctl list runtimes available -j | python3 -c '
import json, sys
ver = sys.argv[1]
data = json.load(sys.stdin)
for rt in data.get("runtimes", []):
    if rt.get("isAvailable") and "iOS" in rt.get("name", "") and ver.split(".")[0] in rt.get("version", ""):
        print(rt["identifier"])
        break
' "$RUNTIME_VER")"

if [ -z "$RUNTIME_ID" ]; then
  echo "No matching available iOS runtime found for version $RUNTIME_VER. Run: xcodebuild -downloadPlatform iOS" >&2
  exit 1
fi

UDID="$(xcrun simctl create "$SIM_NAME" "$DEVICE_TYPE" "$RUNTIME_ID")"
echo "Created simulator UDID: $UDID"
xcrun simctl boot "$UDID"
open -a Simulator --args -CurrentDeviceUDID "$UDID"
`;

  const corelliumPayload = JSON.stringify(
    {
      name: vm.name,
      flavor: spec?.corelliumFlavor || "iphone15pm",
      os: iosVersion,
      bootOptions: {
        bootArgs: "",
        restoreBootArgs: "",
      },
      project: "<REPLACE_WITH_CORELLIUM_PROJECT_ID>",
    },
    null,
    2
  );

  const ghWorkflow = `name: Run iOS Simulator (${slug})
on:
  workflow_dispatch:
    inputs:
      vm_name:
        description: "Simulator name"
        default: "${slug}"
      task_note:
        description: "Task description"
        required: false

jobs:
  run-ios:
    runs-on: ${spec?.githubRunner || "macos-15"}
    steps:
      - uses: actions/checkout@v4
      - name: Available Xcode & iOS runtimes
        run: |
          xcodebuild -version
          xcrun simctl list runtimes available | grep iOS || true
      - name: Boot headless iOS Simulator
        run: |
          UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k,v in d.items() if "iOS" in k for x in v if "iPhone" in x["name"]))')
          echo "Booting simulator $UDID"
          xcrun simctl boot "$UDID"
          xcrun simctl bootstatus "$UDID" -b
${indentBlock(vm.bootstrapScript?.trim() || `xcrun simctl list devices booted`, 10)}
`;

  return [
    makeArtifact("run-ios-simulator.sh", "bash", "Xcode xcrun simctl create & boot script for macOS", runScript),
    makeArtifact("corellium-spec.json", "json", "Corellium virtual iOS device REST provisioning payload", corelliumPayload),
    makeArtifact("github-workflow-ios.yml", "yaml", "GitHub Actions macOS Xcode iOS Simulator workflow", ghWorkflow),
  ];
}

function makeArtifact(
  filename: string,
  language: string,
  description: string,
  content: string
): VmArtifactContent {
  return {
    filename,
    language,
    description,
    content,
    sizeBytes: Buffer.byteLength(content, "utf8"),
  };
}

export function generateVmArtifacts(vm: VmProfile): VmArtifactContent[] {
  switch (vm.os) {
    case "windows":
      return buildWindowsArtifacts(vm);
    case "macos":
      return buildMacosArtifacts(vm);
    case "ios":
      return buildIosArtifacts(vm);
    case "linux":
    default:
      return buildLinuxArtifacts(vm);
  }
}

export function buildAndSaveVmBundle(vm: VmProfile): VmArtifactMeta[] {
  const dir = resolveVmBundleDir(vm.id);
  fs.mkdirSync(dir, { recursive: true });
  const artifacts = generateVmArtifacts(vm);

  // Clean previous files before writing current set
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (full.startsWith(dir + path.sep) && fs.statSync(full).isFile()) {
      fs.unlinkSync(full);
    }
  }

  for (const art of artifacts) {
    const { fullPath } = resolveSafeBundleFile(vm.id, art.filename);
    fs.writeFileSync(fullPath, art.content, "utf8");
    if (art.filename.endsWith(".sh")) {
      try {
        fs.chmodSync(fullPath, 0o755);
      } catch {
        // ignore chmod failures on restricted FS
      }
    }
  }

  return artifacts.map(({ filename, language, description, sizeBytes }) => ({
    filename,
    language,
    description,
    sizeBytes,
  }));
}

export function readVmArtifacts(vm: VmProfile): VmArtifactContent[] {
  const dir = resolveVmBundleDir(vm.id);
  if (!fs.existsSync(dir) || vm.artifacts.length === 0) {
    return generateVmArtifacts(vm);
  }
  const results: VmArtifactContent[] = [];
  for (const meta of vm.artifacts) {
    try {
      const { fullPath } = resolveSafeBundleFile(vm.id, meta.filename);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, "utf8");
        results.push({ ...meta, content });
      }
    } catch {
      // skip invalid filename
    }
  }
  return results.length > 0 ? results : generateVmArtifacts(vm);
}

export async function createVmBundleArchive(vm: VmProfile): Promise<Buffer> {
  const metas = buildAndSaveVmBundle(vm);
  const dir = resolveVmBundleDir(vm.id);
  const filenames = metas.map((m) => m.filename);
  const tmpTar = path.join(dir, "..", `${sanitizeVmSlug(vm.id, 64)}.tar.gz`);
  if (!tmpTar.startsWith(path.resolve(dir, "..") + path.sep)) {
    throw new Error("Invalid archive path.");
  }
  try {
    await execFileAsync("tar", ["-czf", tmpTar, "-C", dir, ...filenames], {
      timeout: 10000,
    });
    return fs.readFileSync(tmpTar);
  } finally {
    if (fs.existsSync(tmpTar)) {
      try {
        fs.unlinkSync(tmpTar);
      } catch {
        // ignore
      }
    }
  }
}
