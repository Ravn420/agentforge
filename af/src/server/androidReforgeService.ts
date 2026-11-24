import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import AdmZip from "adm-zip";
import ApkParser from "node-apk-parser";
import { execFile, spawn } from "child_process";
import { promisify } from "util";

export const execFileAsync = promisify(execFile);

const AF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FRIDA_BIN = "/root/.local/bin/frida";
export const APKTOOL_JAR = path.join(AF_ROOT, "tools", "apktool.jar");
export const BUILD_TOOLS = path.join(AF_ROOT, "tools", "build-tools", "android-16");
export const SIGN_DIR = path.join(AF_ROOT, "tools", "sign");
export const DECOMP_DIR = path.join(AF_ROOT, "tools", "decompilers");
export const DEXTOOLS = path.join(DECOMP_DIR, "dex-tools-v2.4");
export const APK_OUTPUT_DIR = path.join(process.cwd(), "data", "reforged_apks");

export const MOBSF_URL = "http://127.0.0.1:8000";
export const MOBSF_KEY = "reforge-local-mobsf-key";
let mobsfBoot: Promise<void> | null = null;

export function getAfRoot() {
  return AF_ROOT;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

export function inspectZipOrApkBuffer(buf: Buffer, fileName: string, totalSize: number) {
  const entries: string[] = [];
  let isApk = fileName.toLowerCase().endsWith(".apk");
  let hasDex = false;
  let hasManifest = false;
  const nativeAbis = new Set<string>();

  const eocdSig = 0x06054b50;
  let eocdOffset = -1;
  for (let i = Math.min(buf.length - 22, 65535); i >= 0; i--) {
    if (buf.readUInt32LE(i) === eocdSig) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset !== -1) {
    const cdOffset = buf.readUInt32LE(eocdOffset + 16);
    const totalEntries = buf.readUInt16LE(eocdOffset + 10);

    let p = cdOffset;
    for (let i = 0; i < totalEntries && p + 46 <= buf.length; i++) {
      if (buf.readUInt32LE(p) === 0x02014b50) {
        const nameLen = buf.readUInt16LE(p + 28);
        const extraLen = buf.readUInt16LE(p + 30);
        const commentLen = buf.readUInt16LE(p + 32);

        if (p + 46 + nameLen <= buf.length) {
          const entryName = buf.toString("utf8", p + 46, p + 46 + nameLen);
          entries.push(entryName);
          if (entryName.toLowerCase().includes("classes.dex") || entryName.toLowerCase().endsWith(".dex")) hasDex = true;
          if (entryName.toLowerCase().includes("androidmanifest.xml")) hasManifest = true;
          if (entryName.startsWith("lib/")) {
            const abi = entryName.split("/")[1];
            if (abi) nativeAbis.add(abi);
          }
        }
        p += 46 + nameLen + extraLen + commentLen;
      } else {
        break;
      }
    }
  } else {
    let offset = 0;
    const limit = Math.min(buf.length - 30, 262144);
    while (offset < limit) {
      if (buf[offset] === 0x50 && buf[offset + 1] === 0x4b && buf[offset + 2] === 0x03 && buf[offset + 3] === 0x04) {
        const nameLen = buf.readUInt16LE(offset + 26);
        const extraLen = buf.readUInt16LE(offset + 28);
        if (nameLen > 0 && offset + 30 + nameLen <= buf.length) {
          const entryName = buf.toString("utf8", offset + 30, offset + 30 + nameLen);
          entries.push(entryName);
          if (entryName.toLowerCase().includes("classes.dex") || entryName.toLowerCase().endsWith(".dex")) hasDex = true;
          if (entryName.toLowerCase().includes("androidmanifest.xml")) hasManifest = true;
          if (entryName.startsWith("lib/")) {
            const abi = entryName.split("/")[1];
            if (abi) nativeAbis.add(abi);
          }
        }
        offset += 30 + nameLen + extraLen;
      } else {
        offset++;
      }
    }
  }

  if (hasDex || hasManifest || fileName.toLowerCase().endsWith(".apk")) {
    isApk = true;
  }

  const sizeStr = formatBytes(totalSize);
  let summary = "";
  if (isApk) {
    const abisArray = Array.from(nativeAbis);
    summary = `### 🤖 Android Package (APK) Binary Disassembly & Structure\n` +
      `- **Package Name:** ${fileName}\n` +
      `- **Total Binary Size:** ${sizeStr} (${totalSize.toLocaleString()} bytes)\n` +
      `- **Manifest Detected:** ${hasManifest ? "✅ AndroidManifest.xml (Binary XML format)" : "⚠️ Packed/Custom Manifest"}\n` +
      `- **Bytecode:** ${hasDex ? "✅ Dalvik Executable (classes.dex multi-dex support)" : "⚠️ Native/Custom binary"}\n` +
      `- **Native ABI Architectures:** ${abisArray.length > 0 ? abisArray.join(", ") : "Universal (pure Java/Kotlin)"}\n` +
      `- **Internal Package Components Scanned (${entries.length} entries):**\n` +
      entries.slice(0, 30).map((e) => `  - 📄 ${e}`).join("\n") +
      (entries.length > 30 ? `\n  - ... and ${entries.length - 30} more internal entries` : "") +
      `\n\n- **Reverse Engineering Directives:**\n` +
      `  1. \`jadx -d out ${fileName}\` (Decompile Dalvik bytecode to Java source)\n` +
      `  2. \`apktool d ${fileName}\` (Decode binary XML & Smali instructions)\n` +
      `  3. \`ghidra\` (Native symbol & .so shared object disassembly)\n` +
      `  4. \`frida -U -f <pkg> -l hook.js\` (Dynamic instrumentation)`;
  } else {
    summary = `### 📦 Binary Archive / File: ${fileName}\n` +
      `- **Total Size:** ${sizeStr} (${totalSize.toLocaleString()} bytes)\n` +
      `- **Archive Entries Scanned:** ${entries.length} files\n` +
      entries.slice(0, 25).map((e) => `  - 📄 ${e}`).join("\n");
  }

  return { isApk, entries, summary, sizeStr };
}

export function findWorkspaceApk(name: string): string | null {
  const wanted = String(name || "").trim();
  if (!wanted) return null;
  const dir = path.join(process.cwd(), "data", "reforged_apks");
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".apk") || f.endsWith(".aab"));
  const hit = files.find((f) => f === wanted || f.endsWith(wanted) || f.includes(wanted));
  return hit ? path.join(dir, hit) : null;
}

export function walkFiles(root: string, exts: string[], limit: number): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (out.length >= limit || !fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (out.length >= limit) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
    }
  };
  walk(root);
  return out;
}

export function countFiles(root: string, ext: string): number {
  let n = 0;
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(ext)) n += 1;
    }
  };
  walk(root);
  return n;
}

export function apkStem(file: string): string {
  const stem = path.basename(file, path.extname(file));
  return stem && stem !== "." && stem !== ".." ? stem : "sample";
}

export async function ensureMobsf(): Promise<void> {
  const ping = async () => {
    const res = await fetch(`${MOBSF_URL}/api/v1/scans`, { headers: { "X-Mobsf-Api-Key": MOBSF_KEY } });
    if (!res.ok && res.status !== 401) throw new Error(`MobSF HTTP ${res.status}`);
  };
  try {
    await ping();
    return;
  } catch { /* start it */ }
  if (!mobsfBoot) {
    mobsfBoot = (async () => {
      const root = path.join(AF_ROOT, "tools", "mobsf");
      const py = path.join(root, ".venv", "bin", "python");
      if (!fs.existsSync(py)) throw new Error("MobSF virtualenv is missing");
      const child = spawn(py, ["manage.py", "runserver", "127.0.0.1:8000", "--noreload"], {
        cwd: root,
        env: { ...process.env, MOBSF_API_KEY: MOBSF_KEY, PYTHONUNBUFFERED: "1" },
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      for (let i = 0; i < 45; i++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        try {
          await ping();
          return;
        } catch { /* still booting */ }
      }
      mobsfBoot = null;
      throw new Error("MobSF did not answer on port 8000");
    })();
  }
  await mobsfBoot;
}

export async function runJadx(apkName: string) {
  const bin = path.join(AF_ROOT, "tools", "jadx", "bin", "jadx");
  const apk = findWorkspaceApk(apkName);
  const { stdout } = await execFileAsync(bin, ["--version"], { timeout: 20000 });
  const version = stdout.trim();
  if (!apk) {
    return { status: "ready", output: { version, bin, note: "JADX is installed. Import an APK to decompile it." } };
  }
  const outDir = path.join(process.cwd(), "data", "jadx", apkStem(apk));
  fs.mkdirSync(outDir, { recursive: true });
  let logs = "";
  try {
    const run = await execFileAsync(bin, ["-d", outDir, "--threads-count", "2", "--show-bad-code", apk], {
      timeout: 180000,
      maxBuffer: 12 * 1024 * 1024,
    });
    logs = `${run.stdout}\n${run.stderr}`.trim();
  } catch (err: any) {
    logs = `${err.stdout || ""}\n${err.stderr || ""}\n${err.message || ""}`.trim();
    if (!fs.existsSync(outDir)) throw err;
  }
  const sources = walkFiles(path.join(outDir, "sources"), [".java", ".kt"], 30);
  const endpoints: string[] = [];
  let preview = "";
  for (const file of sources.slice(0, 12)) {
    const text = fs.readFileSync(file, "utf8");
    if (!preview) preview = text.slice(0, 2500);
    for (const match of text.matchAll(/https?:\/\/[^\s"'<>)]+/g)) {
      if (endpoints.length < 20 && !endpoints.includes(match[0])) endpoints.push(match[0]);
    }
  }
  return {
    status: "completed",
    output: {
      version,
      bin,
      outDir,
      sourceCount: countFiles(path.join(outDir, "sources"), ".java") + countFiles(path.join(outDir, "sources"), ".kt"),
      sourceTree: sources.map((file) => path.relative(outDir, file)),
      endpoints,
      preview,
      logs: logs.split("\n").slice(-20),
    },
  };
}

export async function runGhidra(apkName: string) {
  const bin = path.join(AF_ROOT, "tools", "ghidra", "ghidra_12.2_PUBLIC", "support", "analyzeHeadless");
  const apk = findWorkspaceApk(apkName);
  let nativeLib: string | null = null;
  if (apk) {
    const zip = new AdmZip(apk);
    const entry = zip.getEntries().find((item) => item.entryName.endsWith(".so") && !item.isDirectory);
    const safeName = entry ? path.basename(entry.entryName) : "";
    if (entry && safeName.endsWith(".so") && !entry.entryName.includes("..") && safeName !== "." && safeName !== "..") {
      const root = path.join(process.cwd(), "data", "ghidra-in");
      const dest = path.join(root, safeName);
      if (path.resolve(dest).startsWith(path.resolve(root) + path.sep)) {
        fs.mkdirSync(root, { recursive: true });
        fs.writeFileSync(dest, entry.getData());
        nativeLib = dest;
      }
    }
  }
  if (!nativeLib) {
    return {
      status: "ready",
      output: { bin, version: "12.2", note: "Ghidra 12.2 is installed. Import an APK that contains a .so to analyze it." },
    };
  }
  const project = path.join(process.cwd(), "data", "ghidra-projects");
  fs.mkdirSync(project, { recursive: true });
  const args = [
    project,
    `reforge-${Date.now()}`,
    "-import", nativeLib,
    "-scriptPath", path.join(AF_ROOT, "tools", "ghidra-scripts"),
    "-postScript", "ListFunctions.java",
    "-deleteProject",
    "-analysisTimeoutPerFile", "90",
  ];
  const run = await execFileAsync(bin, args, { timeout: 240000, maxBuffer: 12 * 1024 * 1024 });
  const text = `${run.stdout}\n${run.stderr}`;
  const functions = text.split("\n").filter((line) => line.includes("FUNC ")).slice(0, 40).map((line) => line.trim());
  return {
    status: "completed",
    output: {
      version: "12.2",
      bin,
      library: nativeLib,
      functions,
      logs: text.split("\n").filter((line) => /PROGRAM |LANG |COUNT |ERROR|WARN/.test(line)).slice(0, 20),
    },
  };
}

export async function runMobsf(apkName: string) {
  await ensureMobsf();
  const apk = findWorkspaceApk(apkName);
  const headers = { "X-Mobsf-Api-Key": MOBSF_KEY };
  if (!apk) {
    const scans = await fetch(`${MOBSF_URL}/api/v1/scans`, { headers });
    const body = await scans.json().catch(() => ({}));
    return { status: "ready", output: { version: "4.6.5", url: MOBSF_URL, note: "MobSF is running. Import an APK to scan it.", scans: body } };
  }
  const file = fs.readFileSync(apk);
  const form = new FormData();
  form.append("file", new Blob([file]), path.basename(apk));
  const uploaded = await fetch(`${MOBSF_URL}/api/v1/upload`, { method: "POST", headers, body: form });
  const uploadBody = await uploaded.json().catch(() => ({}));
  if (!uploaded.ok) throw new Error(uploadBody.error || uploadBody.message || `MobSF upload HTTP ${uploaded.status}`);
  const scan = await fetch(`${MOBSF_URL}/api/v1/scan`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ hash: uploadBody.hash, scan_type: uploadBody.scan_type || "apk", file_name: uploadBody.file_name || path.basename(apk) }),
  });
  const report = await scan.json().catch(() => ({}));
  if (!scan.ok) throw new Error(report.error || `MobSF scan HTTP ${scan.status}`);
  return {
    status: "completed",
    output: {
      version: "4.6.5",
      url: MOBSF_URL,
      hash: uploadBody.hash,
      packageName: report.package_name,
      appName: report.app_name,
      securityScore: report.security_score ?? report.appsec?.security_score,
      permissions: report.permissions ? Object.keys(report.permissions).slice(0, 25) : [],
      trackers: report.trackers?.detected_trackers || report.trackers?.trackers?.slice?.(0, 10) || [],
      findings: (report.code_analysis && Object.values(report.code_analysis).slice(0, 8).map((item: any) => item.metadata?.description || item.files || item)) || [],
    },
  };
}

export async function runJavaApktool(args: string[]): Promise<string> {
  if (!fs.existsSync(APKTOOL_JAR)) throw new Error("apktool.jar is not installed");
  const { stdout, stderr } = await execFileAsync("java", ["-jar", APKTOOL_JAR, ...args], {
    timeout: 180000,
    maxBuffer: 12 * 1024 * 1024,
  });
  return `${stdout}\n${stderr}`.trim();
}

export async function runNativeAdb(command: string) {
  const raw = String(command || "devices -l").trim().replace(/^adb\s+/i, "");
  if (!raw || raw.length > 300 || !/^[A-Za-z0-9_.:@=+\-\/\s]+$/.test(raw)) {
    return { ok: false, stdout: "Unsupported ADB command." };
  }
  const args = raw.split(/\s+/).filter(Boolean);
  const verb = args[0];
  const allowed = new Set(["devices", "version", "shell", "logcat", "install", "uninstall"]);
  if (!allowed.has(verb)) return { ok: false, stdout: `adb ${verb} is not enabled on this bridge.` };
  if (verb === "devices") {
    if (!(args.length === 1 || (args.length === 2 && args[1] === "-l"))) {
      return { ok: false, stdout: "devices only accepts an optional -l." };
    }
  }
  if (verb === "version") {
    if (args.length !== 1) return { ok: false, stdout: "version does not accept extra arguments." };
  }
  if (verb === "shell") {
    const prop = args[2];
    const getprop = args[1] === "getprop" && (args.length === 2 || (args.length === 3 && /^[a-zA-Z0-9._:-]+$/.test(prop || "")));
    if (!getprop) {
      return { ok: false, stdout: "That shell command is not allowed. The bridge accepts getprop only." };
    }
  }
  if (verb === "logcat") {
    const rest = args.slice(1);
    if (!rest.includes("-d")) {
      return { ok: false, stdout: "logcat requires -d. Streaming logcat is not allowed." };
    }
    let sawD = 0;
    let sawT = 0;
    for (let i = 0; i < rest.length; i++) {
      const tok = rest[i];
      if (tok === "-d") {
        sawD++;
        continue;
      }
      if (tok === "-t") {
        const n = rest[i + 1];
        if (!n || !/^\d+$/.test(n)) {
          return { ok: false, stdout: "logcat -t requires a number." };
        }
        sawT++;
        i++;
        continue;
      }
      return { ok: false, stdout: "logcat only accepts -d and an optional -t count." };
    }
    if (sawD !== 1 || sawT > 1) {
      return { ok: false, stdout: "logcat only accepts -d and an optional -t count." };
    }
  }
  if (verb === "install") {
    const dir = path.resolve(process.cwd(), "data", "reforged_apks");
    const file = path.resolve(args[args.length - 1] || "");
    if (!file.startsWith(dir) || !fs.existsSync(file)) {
      return { ok: false, stdout: "install only accepts an APK already stored in the workspace." };
    }
    args[args.length - 1] = file;
  }
  if (verb === "uninstall") {
    if (args.length !== 2 || !/^[A-Za-z0-9._]+$/.test(args[1] || "")) {
      return { ok: false, stdout: "uninstall only accepts a package name." };
    }
  }
  const bin = path.join(AF_ROOT, "tools", "platform-tools", "adb");
  if (!fs.existsSync(bin)) return { ok: false, stdout: "Bundled adb binary is missing." };
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, { timeout: 15000, maxBuffer: 2 * 1024 * 1024 });
    return { ok: true, stdout: (`${stdout || ""}${stderr || ""}`.trim() || "(no output)").slice(0, 20000), bin };
  } catch (err: any) {
    const text = `${err.stdout || ""}${err.stderr || ""}${err.message || ""}`.trim() || "adb failed";
    return { ok: false, stdout: text.slice(0, 20000), bin };
  }
}

export async function fridaEngineStatus(): Promise<{ version: string | null; devices: string; attached: boolean; note: string }> {
  let version: string | null = null;
  try {
    const { stdout } = await execFileAsync(FRIDA_BIN, ["--version"], { timeout: 10000 });
    version = stdout.trim() || null;
  } catch {
    return { version: null, devices: "", attached: false, note: "Frida CLI is not on PATH." };
  }

  const probe = [
    "import json, frida",
    "rows = []",
    "for d in frida.enumerate_devices():",
    "    item = {'id': d.id, 'type': d.type, 'name': d.name, 'processes': None, 'error': None}",
    "    if d.type == 'usb' or str(d.id).startswith('emulator-'):",
    "        try:",
    "            item['processes'] = len(d.enumerate_processes())",
    "        except Exception as e:",
    "            item['error'] = str(e)",
    "    rows.append(item)",
    "print(json.dumps(rows))",
  ].join("\n");

  let rows: Array<{ id: string; type: string; name: string; processes: number | null; error: string | null }> = [];
  try {
    const listed = await execFileAsync("python3", ["-c", probe], { timeout: 12000 });
    rows = JSON.parse(listed.stdout || "[]");
  } catch (err: any) {
    const text = String(err.stderr || err.stdout || err.message || "").slice(0, 800);
    return { version, devices: text, attached: false, note: `Frida ${version} is installed, but device enumeration failed.` };
  }

  const adb = await runNativeAdb("devices -l");
  const adbOnline = String(adb.stdout || "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("*") && !line.startsWith("List") && /\bdevice\b/.test(line) && !/\boffline\b/.test(line) && !/\bunauthorized\b/.test(line));
  const devices = rows.map((row) => [row.id, row.type, row.name, row.processes ?? "", row.error || ""].join("\t")).join("\n");
  const answered = rows.filter((row) => (row.type === "usb" || /^emulator-/.test(row.id)) && row.processes != null);
  const failed = rows.filter((row) => (row.type === "usb" || /^emulator-/.test(row.id)) && row.error);
  const names = rows.map((row) => row.name).filter(Boolean).join(", ") || "none";

  if (answered.length) {
    const first = answered[0];
    return {
      version,
      devices,
      attached: true,
      note: `Frida ${version} reached ${first.name} (${first.id}) and listed ${first.processes} processes. No script was injected.`,
    };
  }
  if (failed.length) {
    return {
      version,
      devices,
      attached: false,
      note: `Frida sees ${failed[0].name} but frida-server did not answer: ${failed[0].error}. Not attached.`,
    };
  }
  if (adbOnline.length) {
    const serials = adbOnline.map((line) => line.split(/\s+/)[0]).join(", ");
    return {
      version,
      devices,
      attached: false,
      note: `adb sees ${adbOnline.length} device(s) (${serials}), but Frida has no USB or emulator device. frida-server is not reachable. Not attached.`,
    };
  }
  return {
    version,
    devices,
    attached: false,
    note: `Frida ${version} is installed. Devices: ${names}. adb lists no device. Not attached. No device session was started.`,
  };
}

export function frameworkActions(tool: string): string[] {
  switch (tool) {
    case "magisk": return ["magisk -v", "magisk --list"];
    case "lsposed": return ["pm path org.lsposed.manager", "ls /data/adb/lspd"];
    case "xposed": return ["pm path de.robv.android.xposed.installer"];
    case "rootavd": return ["rootavd --help"];
    case "payload-dumper": return ["Read CrAU header from data/<payload.bin>"];
    case "drozer": return ["drozer console connect"];
    case "medusa": return ["medusa -l"];
    case "reflutter": return ["Find libflutter.so and libapp.so in the imported APK"];
    default: return [];
  }
}

export function frameworkNote(tool: string, status: string, hasAdb: boolean): string {
  if (tool === "payload-dumper") return "Header reader is built in. Pass options.file set to a payload.bin already stored under data/.";
  if (tool === "reflutter") return "Reports whether the APK contains a Flutter engine. It does not patch libflutter.";
  if (tool === "magisk" || tool === "lsposed" || tool === "xposed") {
    return hasAdb
      ? "Device bridge is connected. Refresh reads the manager package, version, and module list. Reforge does not patch boot images or install hook modules."
      : "Install the bundled ADB bridge to query a device. Reforge does not patch boot images or install hook modules.";
  }
  if (status === "ready") return `${tool} is on this host.`;
  return "Service is registered. Install the binary or connect a device to run the read-only checks.";
}

export async function adbExec(args: string[]): Promise<string> {
  const bundled = path.join(AF_ROOT, "tools", "platform-tools", "adb");
  const bin = fs.existsSync(bundled) ? bundled : "adb";
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, { timeout: 8000 });
    return `${stdout || ""}${stderr || ""}`.trim();
  } catch (err: any) {
    return `${err.stdout || ""}${err.stderr || ""}${err.message || ""}`.trim();
  }
}

export async function inspectFrameworks() {
  const bundled = path.join(AF_ROOT, "tools", "platform-tools", "adb");
  const adbPath = fs.existsSync(bundled) ? bundled : null;
  const devicesRaw = adbPath ? await adbExec(["devices", "-l"]) : "";
  const online = devicesRaw
    .split("\n")
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("*") && line.includes("device"));
  const device = online[0]?.split(/\s+/)[0] || null;
  const shell = async (cmd: string) => (device ? adbExec(["-s", device, "shell", cmd]) : "");
  const [magiskVersion, magiskPath, modules, lsposedPath, xposedPath] = device
    ? await Promise.all([
        shell("magisk -v"),
        shell("pm path com.topjohnwu.magisk"),
        shell("ls /data/adb/modules"),
        shell("pm path org.lsposed.manager"),
        shell("pm path de.robv.android.xposed.installer"),
      ])
    : ["", "", "", "", ""];
  const moduleList = modules
    .split("\n")
    .map((m) => m.trim())
    .filter((m) => m && !m.toLowerCase().includes("permission") && !m.toLowerCase().includes("not found"));
  return {
    adb: adbPath,
    devices: online,
    device,
    magisk: {
      installed: Boolean(magiskPath.includes("package:") || /^\d/.test(magiskVersion)),
      version: magiskVersion.split("\n")[0] || null,
      packagePath: magiskPath.split("\n")[0] || null,
      modules: moduleList,
    },
    lsposed: {
      installed: lsposedPath.includes("package:") || moduleList.some((m) => /lsposed|zygisk/i.test(m)),
      packagePath: lsposedPath.split("\n")[0] || null,
      module: moduleList.find((m) => /lsposed/i.test(m)) || null,
    },
    xposed: {
      installed: xposedPath.includes("package:"),
      packagePath: xposedPath.split("\n")[0] || null,
    },
  };
}

export async function ensureKeystore(kind: "debug" | "release", alias?: string, password?: string) {
  const dir = path.join(process.cwd(), "data", "keystores");
  fs.mkdirSync(dir, { recursive: true });
  const debug = kind !== "release";
  const ks = path.join(dir, debug ? "debug.keystore" : "release.keystore");
  const storePass = debug ? "android" : (password || "android");
  const keyAlias = (alias || "").trim() || (debug ? "androiddebugkey" : "release_key");
  const keyPass = debug ? "android" : storePass;
  const dname = debug ? "CN=Android Debug,O=Android,C=US" : "CN=AgentForge Release,O=AgentForge,C=US";
  if (!fs.existsSync(ks)) {
    await execFileAsync("keytool", [
      "-genkeypair", "-keystore", ks, "-storepass", storePass, "-keypass", keyPass,
      "-alias", keyAlias, "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
      "-dname", dname, "-noprompt",
    ], { timeout: 20000 });
  }
  return { ks, storePass, keyAlias, keyPass, dname };
}

export async function alignAndSign(
  input: string,
  output: string,
  opts: { kind: "debug" | "release"; alias?: string; password?: string; v1: boolean; v2: boolean; v3: boolean }
) {
  const zipalign = path.join(BUILD_TOOLS, "zipalign");
  const apksigner = path.join(BUILD_TOOLS, "apksigner");
  const aligned = `${output}.aligned`;
  fs.mkdirSync(path.dirname(output), { recursive: true });
  await execFileAsync(zipalign, ["-f", "-p", "4", input, aligned], { timeout: 60000 });
  const ks = await ensureKeystore(opts.kind, opts.alias, opts.password);
  await execFileAsync(apksigner, [
    "sign", "--ks", ks.ks, "--ks-key-alias", ks.keyAlias,
    "--ks-pass", `pass:${ks.storePass}`, "--key-pass", `pass:${ks.keyPass}`,
    "--min-sdk-version", "24",
    "--v1-signing-enabled", String(opts.v1),
    "--v2-signing-enabled", String(opts.v2),
    "--v3-signing-enabled", String(opts.v3),
    "--out", output, aligned,
  ], { timeout: 90000 });
  const verify = await execFileAsync(apksigner, ["verify", "--min-sdk-version", "24", "--verbose", "--print-certs", output], { timeout: 30000 });
  try { fs.unlinkSync(aligned); } catch { /* temp */ }
  try { fs.unlinkSync(`${output}.idsig`); } catch { /* v4 sidecar */ }
  const text = verify.stdout || "";
  const pick = (label: string) => (text.match(new RegExp(`${label}: (.+)`)) || [])[1] || "";
  return {
    logs: [
      `$ zipalign -f -p 4 ${path.basename(input)}`,
      `$ apksigner sign --ks ${path.basename(ks.ks)} --ks-key-alias ${ks.keyAlias} --v1-signing-enabled ${opts.v1} --v2-signing-enabled ${opts.v2} --v3-signing-enabled ${opts.v3}`,
      text.trim(),
    ],
    certDN: pick("Signer #1 certificate DN"),
    sha256Fingerprint: pick("Signer #1 certificate SHA-256 digest"),
    sha1Fingerprint: pick("Signer #1 certificate SHA-1 digest"),
    keyAlgorithm: `${pick("Signer #1 key algorithm")} ${pick("Signer #1 key size (bits)")}`.trim(),
    keyAlias: ks.keyAlias,
  };
}

export async function runR8(apkName: string) {
  const jar = path.join(SIGN_DIR, "r8.jar");
  const version = (await execFileAsync("java", ["-cp", jar, "com.android.tools.r8.R8", "--version"], { timeout: 20000 })).stdout.trim();
  const apk = findWorkspaceApk(apkName);
  if (!apk) return { status: "ready", output: { version, jar, note: "R8 is installed. Import an APK to obfuscate classes.dex." } };
  const zip = new AdmZip(apk);
  const dex = zip.getEntries().find((entry) => entry.entryName === "classes.dex" && !entry.isDirectory);
  if (!dex) return { status: "ready", output: { version, note: "The APK has no classes.dex to obfuscate." } };
  const work = path.join(process.cwd(), "data", "r8", apkStem(apk));
  fs.mkdirSync(work, { recursive: true });
  const dexPath = path.join(work, "classes.dex");
  fs.writeFileSync(dexPath, dex.getData());
  const rules = path.join(work, "rules.pro");
  fs.writeFileSync(rules, "-dontwarn **\n-ignorewarnings\n-repackageclasses obf\n");
  const outDir = path.join(work, "out");
  fs.mkdirSync(outDir, { recursive: true });
  const run = await execFileAsync("java", ["-cp", jar, "com.android.tools.r8.R8", "--dex", "--release", "--min-api", "24", "--pg-conf", rules, "--output", outDir, dexPath], { timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  return { status: "completed", output: { version, outDir, logs: `${run.stdout}\n${run.stderr}`.trim().split("\n").slice(-20), note: "R8 rewrote classes.dex. The original APK was not modified." } };
}

async function toolText(cmd: string, args: string[], timeout = 30000) {
  try {
    const run = await execFileAsync(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 });
    return { ok: true, text: `${run.stdout}\n${run.stderr}`.trim() };
  } catch (err: any) {
    const text = `${err.stdout || ""}\n${err.stderr || ""}`.trim();
    return { ok: false, text: text || err.message || "tool failed" };
  }
}

function sourceSnippet(dir: string, exts: string[]) {
  const file = walkFiles(dir, exts, 1)[0];
  if (!file) return "";
  return fs.readFileSync(file, "utf8").split("\n").slice(0, 40).join("\n");
}

async function ensureDexJar(apk: string, dir: string) {
  const dexes = await (async () => {
    fs.mkdirSync(dir, { recursive: true });
    const zip = new AdmZip(apk);
    const entries = zip.getEntries().filter((entry) => /^classes\d*\.dex$/.test(entry.entryName) && !entry.isDirectory);
    return entries.map((entry) => {
      const dest = path.join(dir, path.basename(entry.entryName));
      fs.writeFileSync(dest, entry.getData());
      return dest;
    });
  })();
  if (!dexes.length) return { dexes, jar: "", convert: { ok: false, text: "The APK has no classes.dex." } };
  const jar = path.join(dir, "classes.jar");
  const convert = await toolText(path.join(DEXTOOLS, "d2j-dex2jar.sh"), ["-f", "-o", jar, dexes[0]], 120000);
  return { dexes, jar: fs.existsSync(jar) ? jar : "", convert };
}

export async function runFreeDecompiler(tool: string, apkName: string) {
  const id = tool.replace(/_/g, "-");
  const apk = findWorkspaceApk(apkName);
  const work = path.join(process.cwd(), "data", "decompilers", apkStem(apk || apkName));
  const versions: Record<string, () => Promise<string>> = {
    cfr: async () => (await toolText("java", ["-jar", path.join(DECOMP_DIR, "cfr.jar"), "--help"])).text.split("\n")[0],
    fernflower: async () => (await toolText("java", ["-jar", path.join(DECOMP_DIR, "vineflower.jar"), "--help"])).text.split("\n")[1] || "Vineflower",
    procyon: async () => "Procyon 0.6.0",
    "jd-gui": async () => (await toolText("java", ["-jar", path.join(DECOMP_DIR, "jd-cli.jar"), "--help"])).text.split("\n")[0],
    dex2jar: async () => (await toolText(path.join(DEXTOOLS, "d2j-dex2jar.sh"), ["--help"])).text.split("\n")[0],
    baksmali: async () => "baksmali via dex-tools 2.4",
    smali: async () => "smali via dex-tools 2.4",
    krakatau: async () => {
      const bin = path.join(DECOMP_DIR, "krakatau", "target", "release", "krak2");
      if (!fs.existsSync(bin)) return "krak2 binary is not built";
      return (await toolText(bin, ["--help"])).text.split("\n")[0];
    },
    androguard: async () => (await toolText("androguard", ["--version"])).text.split("\n")[0],
    quark: async () => (await toolText("quark", ["--help"])).text.split("\n").find((line: string) => line.includes("v")) || "Quark Engine",
    classyshark: async () => {
      const jar = path.join(DECOMP_DIR, "ClassyShark.jar");
      if (!fs.existsSync(jar)) return "ClassyShark jar was not executed";
      const run = await toolText("java", ["-jar", jar, "--help"]);
      const line = run.text.split("\n").map((item: string) => item.trim()).find(Boolean);
      return line || "ClassyShark jar was not executed";
    },
    oat2dex: async () => (await toolText(path.join(DECOMP_DIR, "oat2dex"), [])).text.split("\n")[0] || "oat2dex",
  };
  const versionOf = versions[id] || versions.cfr;
  const version = id === "bytecode-viewer" ? "CFR + Vineflower + Procyon + Krakatau" : await versionOf();
  if (!apk) {
    return { status: "ready", output: { version, note: "Import an APK to decompile it. The original package is not modified." } };
  }
  fs.mkdirSync(work, { recursive: true });
  if (id === "androguard") {
    const run = await toolText("androguard", ["apkid", apk], 60000);
    return { status: run.ok ? "completed" : "failed", output: { version, logs: run.text.split("\n").slice(0, 30) } };
  }
  if (id === "quark") {
    const report = path.join(work, "quark.txt");
    const run = await toolText("quark", ["-a", apk, "-o", report], 180000);
    const body = fs.existsSync(report) ? fs.readFileSync(report, "utf8").slice(0, 2000) : run.text;
    return { status: fs.existsSync(report) || run.ok ? "completed" : "failed", output: { version, report: body.split("\n").slice(0, 40) } };
  }
  if (id === "classyshark") {
    const zip = new AdmZip(apk);
    const names = zip.getEntries().slice(0, 30).map((entry) => entry.entryName);
    return { status: "completed", output: { version, entries: names, note: "Zip entry list from the APK. ClassyShark's GUI was not opened." } };
  }
  if (id === "oat2dex") {
    const bin = path.join(DECOMP_DIR, "oat2dex");
    const out = path.join(work, "oat2dex");
    fs.mkdirSync(out, { recursive: true });
    const zip = new AdmZip(apk);
    const natives = zip.getEntries().filter((entry) => /\.(oat|odex|vdex)$/i.test(entry.entryName) && !entry.isDirectory);
    const inputs: string[] = [];
    for (const entry of natives) {
      const dest = path.join(out, path.basename(entry.entryName));
      fs.writeFileSync(dest, entry.getData());
      inputs.push(dest);
    }
    if (!inputs.length) inputs.push(apk);
    const logs: string[] = [];
    for (const input of inputs) logs.push((await toolText(bin, [input, out], 60000)).text);
    const dexes = walkFiles(out, [".dex"], 20);
    return {
      status: dexes.length ? "completed" : "failed",
      output: {
        version,
        dexes,
        logs: logs.join("\n").split("\n").slice(-12),
        note: dexes.length ? "Carved embedded DEX out of the container." : "No embedded DEX image was found in an OAT, ODEX, or VDEX.",
      },
    };
  }
  const prepared = await ensureDexJar(apk, work);
  if (!prepared.dexes.length) return { status: "failed", output: { version, note: prepared.convert.text } };
  if (id === "baksmali") {
    const out = path.join(work, "smali");
    const run = await toolText(path.join(DEXTOOLS, "d2j-baksmali.sh"), ["-o", out, prepared.dexes[0]], 120000);
    const sample = sourceSnippet(out, [".smali"]);
    return { status: sample ? "completed" : "failed", output: { version, out, sample, logs: run.text.split("\n").slice(-8) } };
  }
  if (id === "smali") {
    const smaliDir = path.join(work, "smali");
    if (!walkFiles(smaliDir, [".smali"], 1).length) {
      await toolText(path.join(DEXTOOLS, "d2j-baksmali.sh"), ["-o", smaliDir, prepared.dexes[0]], 120000);
    }
    const outDex = path.join(work, "assembled.dex");
    const run = await toolText(path.join(DEXTOOLS, "d2j-smali.sh"), ["-o", outDex, smaliDir], 120000);
    return { status: fs.existsSync(outDex) ? "completed" : "failed", output: { version, outDex: fs.existsSync(outDex) ? outDex : undefined, logs: run.text.split("\n").slice(-8) } };
  }
  if (id === "dex2jar") {
    return { status: prepared.jar ? "completed" : "failed", output: { version, jar: prepared.jar || undefined, logs: prepared.convert.text.split("\n").slice(-8) } };
  }
  if (id === "krakatau") {
    const bin = path.join(DECOMP_DIR, "krakatau", "target", "release", "krak2");
    if (!fs.existsSync(bin) || !prepared.jar) return { status: "failed", output: { version, note: prepared.convert.text || "krak2 is not built" } };
    const out = path.join(work, "krakatau.j");
    const run = await toolText(bin, ["dis", "--out", out, prepared.jar], 120000);
    const sample = fs.existsSync(out) ? fs.readFileSync(out, "utf8").split("\n").slice(0, 40).join("\n") : "";
    return { status: sample ? "completed" : "failed", output: { version, sample, logs: run.text.split("\n").slice(-8) } };
  }
  if (!prepared.jar) return { status: "failed", output: { version, note: prepared.convert.text } };
  const out = path.join(work, id);
  fs.mkdirSync(out, { recursive: true });
  let run = { ok: false, text: "" };
  if (id === "cfr" || id === "bytecode-viewer") run = await toolText("java", ["-jar", path.join(DECOMP_DIR, "cfr.jar"), prepared.jar, "--outputdir", path.join(work, "cfr")], 120000);
  if (id === "fernflower") run = await toolText("java", ["-jar", path.join(DECOMP_DIR, "vineflower.jar"), prepared.jar, path.join(work, "fernflower")], 120000);
  if (id === "procyon") run = await toolText("java", ["-jar", path.join(DECOMP_DIR, "procyon.jar"), "-jar", prepared.jar, "-o", path.join(work, "procyon")], 120000);
  if (id === "jd-gui") run = await toolText("java", ["-jar", path.join(DECOMP_DIR, "jd-cli.jar"), prepared.jar, "-od", path.join(work, "jd-gui")], 120000);
  if (id !== "bytecode-viewer") {
    const sample = sourceSnippet(path.join(work, id), [".java"]);
    return { status: sample ? "completed" : "failed", output: { version, sample, logs: run.text.split("\n").slice(-8) } };
  }
  fs.mkdirSync(path.join(work, "cfr"), { recursive: true });
  fs.mkdirSync(path.join(work, "fernflower"), { recursive: true });
  fs.mkdirSync(path.join(work, "procyon"), { recursive: true });
  const vine = await toolText("java", ["-jar", path.join(DECOMP_DIR, "vineflower.jar"), prepared.jar, path.join(work, "fernflower")], 120000);
  const procyon = await toolText("java", ["-jar", path.join(DECOMP_DIR, "procyon.jar"), "-jar", prepared.jar, "-o", path.join(work, "procyon")], 120000);
  const krakBin = path.join(DECOMP_DIR, "krakatau", "target", "release", "krak2");
  let krak = "krak2 binary is not built yet";
  if (fs.existsSync(krakBin)) {
    const dest = path.join(work, "krakatau.j");
    await toolText(krakBin, ["dis", "--out", dest, prepared.jar], 120000);
    if (fs.existsSync(dest)) krak = fs.readFileSync(dest, "utf8").split("\n").slice(0, 40).join("\n");
  }
  return {
    status: "completed",
    output: {
      version,
      engines: {
        cfr: sourceSnippet(path.join(work, "cfr"), [".java"]) || run.text.split("\n").slice(-8).join("\n"),
        fernflower: sourceSnippet(path.join(work, "fernflower"), [".java"]) || vine.text.split("\n").slice(-8).join("\n"),
        procyon: sourceSnippet(path.join(work, "procyon"), [".java"]) || procyon.text.split("\n").slice(-8).join("\n"),
        krakatau: krak,
      },
      note: "Output is from the installed jars. Vineflower is the maintained Fernflower.",
    },
  };
}

export async function summarizeWorkspaceApk(apkName: string) {
  const apk = findWorkspaceApk(apkName);
  if (!apk) return null;
  const stat = fs.statSync(apk);
  const names = new AdmZip(apk).getEntries().filter((entry) => !entry.isDirectory).map((entry) => entry.entryName);
  let packageName = "";
  let version = "";
  let minSdkVersion: number | null = null;
  let targetSdkVersion: number | null = null;
  let permissions: string[] = [];
  try {
    const manifest = new ApkParser(apk).readManifestSync();
    packageName = manifest?.package || "";
    version = manifest?.versionName || "";
    minSdkVersion = manifest?.usesSdk?.minSdkVersion ?? null;
    targetSdkVersion = manifest?.usesSdk?.targetSdkVersion ?? null;
    permissions = (manifest?.usesPermissions || []).map((item: any) => (typeof item === "string" ? item : item?.name)).filter(Boolean);
  } catch { /* binary manifest still listed below */ }
  let manifestXml = "AndroidManifest.xml inside the APK is binary. apktool was not run.";
  let stringsXml = "";
  if (stat.size < 30 * 1024 * 1024) {
    const out = path.join(process.cwd(), "data", "apktool", apkStem(apk));
    try {
      await runJavaApktool(["d", "-f", "-s", "-o", out, apk]);
      const decodedManifest = path.join(out, "AndroidManifest.xml");
      if (fs.existsSync(decodedManifest)) manifestXml = fs.readFileSync(decodedManifest, "utf8").slice(0, 12000);
      const decodedStrings = path.join(out, "res", "values", "strings.xml");
      if (fs.existsSync(decodedStrings)) stringsXml = fs.readFileSync(decodedStrings, "utf8").slice(0, 8000);
    } catch (err: any) {
      const raw = new AdmZip(apk).getEntry("AndroidManifest.xml");
      const text = raw ? raw.getData().toString("utf8") : "";
      manifestXml = text.trim().startsWith("<?xml") || text.trim().startsWith("<manifest")
        ? text.slice(0, 12000)
        : `apktool decode failed: ${err.message || err}`;
    }
  }
  let jadxCode = "JADX was not run.";
  if (stat.size < 15 * 1024 * 1024) {
    try {
      const jadx = await runJadx(path.basename(apk));
      const javaFile = walkFiles(path.join(process.cwd(), "data", "jadx", apkStem(apk)), [".java"], 1)[0];
      jadxCode = javaFile
        ? `// ${javaFile}\n${fs.readFileSync(javaFile, "utf8").slice(0, 8000)}`
        : (jadx.output?.note || "JADX produced no Java files.");
    } catch (err: any) {
      jadxCode = `JADX failed: ${err.message || err}`;
    }
  }
  if (!packageName) {
    const match = manifestXml.match(/package="([^"]+)"/);
    if (match) packageName = match[1];
  }
  const nativeLibs = names.filter((name) => name.endsWith(".so")).slice(0, 40);
  const dexCount = names.filter((name) => name.endsWith(".dex")).length;
  return {
    appName: packageName || path.basename(apk),
    packageName: packageName || "unknown",
    version: version || "unknown",
    minSdkVersion,
    targetSdkVersion,
    permissions,
    entries: names.slice(0, 200),
    featuresNotes: [
      { title: "Zip contents", location: apk, description: `${names.length} files, ${dexCount} dex, ${nativeLibs.length} native libraries.` },
    ],
    manifestXml,
    stringsXml: stringsXml || "No decoded res/values/strings.xml.",
    jadxCode,
    apktoolSmali: "No smali was generated for this response. Run baksmali from the toolchain.",
    ghidraNative: nativeLibs.length ? nativeLibs.join("\n") : "This APK contains no .so libraries. Ghidra was not run.",
    fridaScript: "Frida was not attached. No process was instrumented.",
    burpTraffic: "No proxy capture.",
  };
}
