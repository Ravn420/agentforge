import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import { promisify } from "util";
import type { HostCapabilityProbe, VmBinaryStatus, VmOs } from "../../shared/vmTypes";

const execFileAsync = promisify(execFile);

const PROBED_BINARIES = [
  "qemu-system-x86_64",
  "qemu-system-aarch64",
  "qemu-img",
  "swtpm",
  "docker",
  "podman",
  "virsh",
  "tart",
  "xcrun",
  "xcodebuild",
  "packer",
  "vagrant",
  "xorriso",
  "tar",
] as const;

async function probeBinary(name: string): Promise<VmBinaryStatus> {
  try {
    const { stdout } = await execFileAsync("which", [name], { timeout: 2000 });
    const binPath = stdout.trim().split("\n")[0];
    return binPath ? { name, available: true, path: binPath } : { name, available: false };
  } catch {
    return { name, available: false };
  }
}

export async function probeHostCapabilities(): Promise<HostCapabilityProbe> {
  const platform = os.platform();
  const release = os.release();
  const arch = os.arch();
  const cpuCount = os.cpus().length;
  const totalMemoryGb = Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10;
  const freeMemoryGb = Math.round((os.freemem() / (1024 ** 3)) * 10) / 10;
  const isGvisor = /gvisor/i.test(release);
  const kvmAvailable = fs.existsSync("/dev/kvm");

  const binaries = await Promise.all(PROBED_BINARIES.map((b) => probeBinary(b)));
  const has = (name: string) => binaries.some((b) => b.name === name && b.available);

  const linuxMissing: string[] = [];
  if (!kvmAvailable && !has("docker")) linuxMissing.push("/dev/kvm");
  if (!has("qemu-system-x86_64") && !has("qemu-system-aarch64")) {
    linuxMissing.push("qemu-system-x86_64");
  }
  if (!has("qemu-img")) linuxMissing.push("qemu-img");

  const winMissing: string[] = [];
  if (!kvmAvailable) winMissing.push("/dev/kvm");
  if (!has("qemu-system-x86_64")) winMissing.push("qemu-system-x86_64");
  if (!has("qemu-img")) winMissing.push("qemu-img");
  if (!has("swtpm")) winMissing.push("swtpm (recommended for Windows 11 TPM 2.0)");

  const isAppleSilicon = platform === "darwin" && arch === "arm64";
  const macMissing: string[] = [];
  if (!isAppleSilicon) macMissing.push("Apple Silicon macOS host (darwin/arm64)");
  if (!has("tart")) macMissing.push("tart");

  const iosMissing: string[] = [];
  if (platform !== "darwin") iosMissing.push("macOS host (darwin)");
  if (!has("xcrun")) iosMissing.push("Xcode CLI (xcrun simctl)");

  const localSupport: HostCapabilityProbe["localSupport"] = {
    linux: {
      os: "linux" as VmOs,
      supported: kvmAvailable && (has("qemu-system-x86_64") || has("qemu-system-aarch64")) && has("qemu-img"),
      reason:
        linuxMissing.length === 0
          ? "Local QEMU/KVM ready on this host."
          : isGvisor
          ? `This host runs in a gVisor sandbox without local hypervisor access (missing: ${linuxMissing.join(", ")}). Use DigitalOcean, Hetzner, Proxmox VE, or GitHub Actions to run real Linux VMs.`
          : `Missing on host: ${linuxMissing.join(", ")}. Connect a cloud or Proxmox provider to launch real Linux VMs.`,
      required: ["/dev/kvm", "qemu-system-x86_64", "qemu-img"],
    },
    windows: {
      os: "windows" as VmOs,
      supported: kvmAvailable && has("qemu-system-x86_64") && has("qemu-img"),
      reason:
        kvmAvailable && has("qemu-system-x86_64") && has("qemu-img")
          ? "Local QEMU/KVM ready for Windows VMs (supply your licensed ISO + VirtIO drivers)."
          : isGvisor
          ? `This host runs in a gVisor sandbox without KVM/QEMU access (missing: ${winMissing.join(", ")}). Use Proxmox VE or GitHub Actions Windows runners.`
          : `Missing on host: ${winMissing.join(", ")}. Connect Proxmox VE or GitHub Actions to build & run Windows VMs.`,
      required: ["/dev/kvm", "qemu-system-x86_64", "qemu-img", "swtpm"],
    },
    macos: {
      os: "macos" as VmOs,
      supported: isAppleSilicon && has("tart"),
      reason:
        isAppleSilicon && has("tart")
          ? "Local Apple Silicon Virtualization (Tart) ready."
          : `macOS VMs require Apple Silicon hardware with Virtualization.framework (missing: ${macMissing.join(", ")}). Use GitHub Actions macOS runners or download the Tart/Packer bundle to run on a Mac.`,
      required: ["Apple Silicon macOS (darwin/arm64)", "tart"],
    },
    ios: {
      os: "ios" as VmOs,
      supported: platform === "darwin" && has("xcrun"),
      reason:
        platform === "darwin" && has("xcrun")
          ? "Local Xcode iOS Simulator (xcrun simctl) ready."
          : `iOS simulation requires macOS with Xcode (missing: ${iosMissing.join(", ")}). Use Corellium for cloud virtual iOS devices or GitHub Actions macOS runners for Xcode Simulator builds.`,
      required: ["macOS host", "xcrun simctl (Xcode)"],
    },
  };

  return {
    checkedAt: new Date().toISOString(),
    platform,
    release,
    arch,
    cpuCount,
    totalMemoryGb,
    freeMemoryGb,
    isGvisor,
    kvmAvailable,
    binaries,
    localSupport,
  };
}
