import { Router } from "express";
import fs from "fs";
import path from "path";
import AdmZip from "adm-zip";
import multer from "multer";
import ApkParser from "node-apk-parser";
import { AGENTS } from "../../shared/agentsCatalog";
import { REFORGE_CATALOG, apktoolJarPath, findTool, probeTool } from "../reforgeCatalog";
import { ai, generateGeminiContent } from "../llmService";
import {
  APK_OUTPUT_DIR,
  APKTOOL_JAR,
  BUILD_TOOLS,
  SIGN_DIR,
  execFileAsync,
  apkStem,
  findWorkspaceApk,
  runJadx,
  runGhidra,
  runMobsf,
  runJavaApktool,
  runFreeDecompiler,
  runNativeAdb,
  fridaEngineStatus,
  frameworkActions,
  frameworkNote,
  inspectFrameworks,
  alignAndSign,
  runR8,
  summarizeWorkspaceApk,
} from "../androidReforgeService";

if (!fs.existsSync(APK_OUTPUT_DIR)) {
  fs.mkdirSync(APK_OUTPUT_DIR, { recursive: true });
}

const apkUpload = multer({
  storage: multer.diskStorage({
    destination: (_req: any, _file: any, cb: any) => cb(null, APK_OUTPUT_DIR),
    filename: (_req: any, file: any, cb: any) => cb(null, `uploaded_${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`),
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
});

export const androidReforgeRouter = Router();

androidReforgeRouter.post("/api/android-reforge/upload-stream", (req: any, res: any) => {
  try {
    if (req.socket) {
      req.socket.setNoDelay(true);
      req.socket.setTimeout(0);
    }
    res.setHeader("Connection", "keep-alive");

    const originalName = req.query.filename ? String(req.query.filename) : "uploaded_app.apk";
    const cleanName = `uploaded_${Date.now()}_${originalName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const filePath = path.join(APK_OUTPUT_DIR, cleanName);

    const writeStream = fs.createWriteStream(filePath, { highWaterMark: 8 * 1024 * 1024 });
    req.pipe(writeStream);

    writeStream.on("finish", () => {
      res.json({
        success: true,
        filename: cleanName,
        originalName,
        packageName: "",
        version: "",
        permissions: [],
        sizeBytes: writeStream.bytesWritten,
      });
    });

    writeStream.on("error", (err: any) => {
      res.status(500).json({ success: false, error: err.message || "Failed to save stream" });
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Upload stream failed" });
  }
});

androidReforgeRouter.post("/api/android-reforge/upload-sample", (req: any, res: any) => {
  const { filename = "" } = req.body || {};
  const apk = filename ? findWorkspaceApk(String(filename)) : null;
  if (!apk) return res.status(404).json({ success: false, error: "That APK is not in the workspace." });
  const stat = fs.statSync(apk);
  res.json({ success: true, filename: path.basename(apk), originalName: path.basename(apk), sizeBytes: stat.size });
});

androidReforgeRouter.get("/api/android-reforge/list-local-workspace-apks", (_req: any, res: any) => {
  try {
    const filesMap = new Map<
      string,
      { filename: string; path: string; sizeBytes: number; formattedSize: string; source: string; modifiedAt: string }
    >();

    const scanDir = (dirPath: string, sourceLabel: string) => {
      if (!fs.existsSync(dirPath)) return;
      try {
        const diskFiles = fs.readdirSync(dirPath);
        for (const file of diskFiles) {
          if (file.endsWith(".apk") && !filesMap.has(file)) {
            const fullPath = path.join(dirPath, file);
            try {
              const stat = fs.statSync(fullPath);
              filesMap.set(file, {
                filename: file,
                path: fullPath,
                sizeBytes: stat.size,
                formattedSize: `${(stat.size / (1024 * 1024)).toFixed(2)} MB`,
                source: sourceLabel,
                modifiedAt: new Date(stat.mtimeMs).toISOString(),
              });
            } catch {}
          } else if (file.endsWith(".apk.meta.json")) {
            const apkName = file.replace(/\.meta\.json$/, "");
            let metaPreview: any = {};
            try {
              metaPreview = JSON.parse(fs.readFileSync(path.join(dirPath, file), "utf-8"));
            } catch {
              metaPreview = {};
            }
            const sidecarApk = metaPreview.path || path.join(dirPath, apkName);
            if (!filesMap.has(apkName) && fs.existsSync(sidecarApk)) {
              try {
                const meta = JSON.parse(fs.readFileSync(path.join(dirPath, file), "utf-8"));
                filesMap.set(apkName, {
                  filename: apkName,
                  path: meta.path || path.join(dirPath, apkName),
                  sizeBytes: meta.sizeBytes || 0,
                  formattedSize:
                    typeof meta.size === "string" && meta.size.length > 0
                      ? meta.size
                      : typeof meta.sizeBytes === "number"
                      ? `${(meta.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
                      : "unknown",
                  source: "Claw Fast-Indexed",
                  modifiedAt: meta.indexedAt || new Date().toISOString(),
                });
              } catch {}
            }
          }
        }
      } catch {}
    };

    scanDir(APK_OUTPUT_DIR, "Android Reforge Store");
    scanDir(path.join(process.cwd(), "data", "uploads"), "Claw Ingestion");
    scanDir(process.cwd(), "Local Workspace");

    const files = Array.from(filesMap.values());
    res.json({ success: true, files });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

androidReforgeRouter.post("/api/android-reforge/load-local-workspace-apk", (req: any, res: any) => {
  try {
    const { filename } = req.body || {};
    const cleanName = path.basename(String(filename || "").trim());
    if (!cleanName || cleanName === "." || cleanName === "..") {
      return res.status(400).json({ success: false, error: "filename is required." });
    }

    const candidates = [
      path.join(APK_OUTPUT_DIR, cleanName),
      path.join(process.cwd(), "data", "uploads", cleanName),
      path.join(process.cwd(), cleanName),
    ];

    let foundPath = candidates.find((p) => fs.existsSync(p));
    const targetPath = path.join(APK_OUTPUT_DIR, cleanName);

    if (foundPath && foundPath !== targetPath) {
      try {
        fs.copyFileSync(foundPath, targetPath);
        foundPath = targetPath;
      } catch {}
    } else if (!foundPath || !fs.existsSync(foundPath)) {
      return res.status(404).json({ success: false, error: `No APK named ${cleanName} is in the workspace.` });
    }

    const stat = fs.statSync(foundPath);
    let sizeBytes = stat.size;
    let packageName = "";
    let version = "";
    let permissions: string[] = [];

    if (fs.existsSync(foundPath)) {
      const st = fs.statSync(foundPath);
      sizeBytes = st.size;
      try {
        const parser = new ApkParser(foundPath);
        const manifest = parser.readManifestSync();
        if (manifest) {
          packageName = manifest.package || packageName;
          version = manifest.versionName || version;
          permissions = manifest.usesPermissions?.map((p: any) => p.name || p) || permissions;
        }
      } catch {}
    }

    res.json({
      success: true,
      filename: cleanName,
      originalName: cleanName,
      packageName,
      version,
      permissions,
      sizeBytes,
      formattedSize: `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`,
      message: `Attached directly to Claw/Local workspace file '${cleanName}' with zero upload latency.`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

androidReforgeRouter.post("/api/android-reforge/upload", apkUpload.single("apk"), async (req: any, res: any) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: "No APK file uploaded" });
    }
    const filePath = req.file.path;
    const originalName = req.file.originalname;

    let packageName = "";
    let version = "";
    let permissions: string[] = [];

    try {
      const parser = new ApkParser(filePath);
      const manifest = parser.readManifestSync();
      if (manifest) {
        packageName = manifest.package || "";
        version = manifest.versionName || "";
        permissions = manifest.usesPermissions?.map((p: any) => p.name || p).filter(Boolean) || [];
      }
    } catch { /* file is saved; package fields stay empty */ }

    res.json({
      success: true,
      filename: path.basename(filePath),
      originalName,
      packageName,
      version,
      permissions,
      sizeBytes: req.file.size,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Failed to parse uploaded APK" });
  }
});

androidReforgeRouter.post("/api/android-reforge/disassemble", async (req, res) => {
  try {
    const { apkName } = req.body || {};
    const targetName = String(apkName || "");
    if (!targetName) return res.status(400).json({ success: false, error: "apkName is required." });
    const real = await summarizeWorkspaceApk(targetName);
    if (!real) return res.status(404).json({ success: false, error: `No APK named ${targetName} is in the workspace.` });
    res.json({ success: true, result: real });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Disassembly failed" });
  }
});

androidReforgeRouter.post("/api/android-reforge/edit", async (req, res) => {
  try {
    const { instruction, model, currentCode, smaliCode, manifestXml } = req.body || {};
    const modelName = model || "gemini-4-hydrogen";
    const targetInstruction = (instruction || "").trim();

    if (/\b(bypass|crack|pirate|unlock premium|premium unlock|license check|entitlement|ssl pinning|return true)\b/i.test(targetInstruction)) {
      return res.status(400).json({
        success: false,
        error: "Reforge will not apply license, entitlement, or integrity-bypass patches.",
      });
    }

    const searchKeywords = targetInstruction.toLowerCase().split(/\s+/).filter((t: string) => t.length > 2);
    const searchMatches: Array<{ file: string; lineNum: number; lineText: string }> = [];

    const searchInText = (fileName: string, textContent: string) => {
      if (!textContent) return;
      const lines = textContent.split("\n");
      lines.forEach((line, idx) => {
        const lower = line.toLowerCase();
        if (searchKeywords.some((kw: string) => lower.includes(kw))) {
          if (searchMatches.length < 15) {
            searchMatches.push({ file: fileName, lineNum: idx + 1, lineText: line.trim() });
          }
        }
      });
    };

    searchInText("source.java", currentCode || "");
    searchInText("classes.smali", smaliCode || "");
    searchInText("AndroidManifest.xml", manifestXml || "");

    let updatedJadx = currentCode || "";
    let explanation = "";

    if (ai) {
      try {
        const prompt = `You are a Senior Android Reverse Engineer & Security Architect.
User Request: "${targetInstruction}"

DISASSEMBLED CODE SEARCH MATCHES FOUND IN WORKSPACE:
${searchMatches.map((m) => `[File: ${m.file}, Line ${m.lineNum}]: ${m.lineText}`).join("\n")}

TARGET JAVA SOURCE:
\`\`\`java
${currentCode || ""}
\`\`\`

INSTRUCTIONS:
1. Search and identify the exact class, method, or boolean flag in the Java source that corresponds to the request "${targetInstruction}".
2. Rewrite only resource, naming, or logging code. Do not force purchase, license, or integrity checks to return true.
3. Provide a clear, technical 3-bullet explanation of:
   - What code signatures were searched and matched during disassembly analysis.
   - Which specific method/file was patched.
   - How the patch alters application behavior at runtime.`;

        const aiResponse = await generateGeminiContent(prompt, modelName);
        if (aiResponse) {
          if (aiResponse.includes("class ")) {
            const codeMatch = aiResponse.match(/```(?:java)?([\s\S]*?)```/);
            if (codeMatch && codeMatch[1]) {
              updatedJadx = codeMatch[1].trim();
            } else if (aiResponse.includes("package ") || aiResponse.includes("public class")) {
              updatedJadx = aiResponse.trim();
            }
          }
          explanation = aiResponse.replace(/```[\s\S]*?```/g, "").trim();
        }
      } catch (e: any) {
        console.warn("AI Refactor edit call failed:", e);
      }
    }

    if (!explanation) {
      explanation = `Search found ${searchMatches.length} matching lines. No entitlement or integrity patch was applied.`;
    }

    const updatedSmali = smaliCode || "";
    const updatedFrida = `// Trace only. Original return values are preserved.
Java.perform(function () {
  console.log("[trace] Reforge attached. No return value was forced.");
});`;

    res.json({
      success: true,
      searchResults: searchMatches,
      searchQuery: searchKeywords.join(", "),
      updatedJadx,
      updatedSmali,
      updatedFrida,
      explanation,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Edit failed" });
  }
});

androidReforgeRouter.post("/api/android-reforge/rebuild", async (req, res) => {
  try {
    const {
      apkName,
      keystoreType = "debug",
      keyAlias,
      keyPassword,
      v1Signing = true,
      v2Signing = true,
      v3Signing = true,
    } = req.body || {};

    const apk = findWorkspaceApk(String(apkName || ""));
    if (!apk) return res.status(404).json({ success: false, error: "No APK in the workspace to rebuild." });
    const decoded = path.join(process.cwd(), "data", "apktool", apkStem(apk));
    if (!fs.existsSync(path.join(decoded, "apktool.yml"))) {
      return res.status(400).json({ success: false, error: "Decode this APK with apktool before rebuilding. Reforge will not invent a package." });
    }
    if (keystoreType !== "debug" && keystoreType !== "release") {
      return res.status(400).json({ success: false, error: "keystoreType must be debug or release." });
    }
    const kind = keystoreType;
    const baseName = apkStem(apk);
    const outputApkName = `${baseName}_Reforged_${kind}.apk`;
    const outputApkPath = path.join(APK_OUTPUT_DIR, outputApkName);
    const resolvedOutput = path.resolve(outputApkPath);
    if (!resolvedOutput.startsWith(path.resolve(APK_OUTPUT_DIR) + path.sep)) {
      return res.status(400).json({ success: false, error: "Output path is not inside APK_OUTPUT_DIR." });
    }
    fs.mkdirSync(APK_OUTPUT_DIR, { recursive: true });
    const unsignedPath = `${outputApkPath}.unsigned`;
    await runJavaApktool(["b", decoded, "-o", unsignedPath]);
    const signed = await alignAndSign(unsignedPath, outputApkPath, {
      kind: keystoreType === "release" ? "release" : "debug",
      alias: keyAlias,
      password: keyPassword,
      v1: v1Signing !== false,
      v2: v2Signing !== false,
      v3: v3Signing !== false,
    });
    try { fs.unlinkSync(unsignedPath); } catch { /* unsigned copy */ }
    const stat = fs.statSync(outputApkPath);

    res.json({
      success: true,
      filename: outputApkName,
      apkUrl: `/api/android-reforge/download/${encodeURIComponent(outputApkName)}`,
      sizeBytes: stat.size,
      formattedSize: `${(stat.size / 1024).toFixed(1)} KB`,
      timestamp: Date.now(),
      keystoreType,
      keyAlias: signed.keyAlias,
      certDN: signed.certDN,
      sha256Fingerprint: signed.sha256Fingerprint,
      sha1Fingerprint: signed.sha1Fingerprint,
      keyAlgorithm: signed.keyAlgorithm,
      v1Signing,
      v2Signing,
      v3Signing,
      apksignerLogs: signed.logs,
      message: `Aligned with zipalign and signed with apksigner (${signed.keyAlias}).`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Rebuild failed" });
  }
});

androidReforgeRouter.post("/api/android-reforge/sign", async (req, res) => {
  try {
    const { apkName, keystoreType = "debug", keyAlias, keyPassword, v1Signing = true, v2Signing = true, v3Signing = true } = req.body || {};
    if (keystoreType !== "debug" && keystoreType !== "release") {
      return res.status(400).json({ success: false, error: "keystoreType must be debug or release." });
    }
    const kind = keystoreType;
    const baseName = path.basename(String(apkName || "package"));
    const outputApkName = `${baseName.replace(/\.apk$/i, "")}_Signed_${kind}.apk`;
    const output = path.join(APK_OUTPUT_DIR, outputApkName);
    if (!path.resolve(output).startsWith(path.resolve(APK_OUTPUT_DIR) + path.sep)) {
      return res.status(400).json({ success: false, error: "Output path is not inside APK_OUTPUT_DIR." });
    }
    fs.mkdirSync(APK_OUTPUT_DIR, { recursive: true });
    const input = findWorkspaceApk(apkName);
    if (!input) return res.status(404).json({ success: false, error: "No APK in the workspace to sign." });
    const signed = await alignAndSign(input, output, {
      kind,
      alias: keyAlias,
      password: keyPassword,
      v1: v1Signing !== false,
      v2: v2Signing !== false,
      v3: v3Signing !== false,
    });
    const stat = fs.statSync(output);
    res.json({
      success: true,
      filename: outputApkName,
      apkUrl: `/api/android-reforge/download/${encodeURIComponent(outputApkName)}`,
      sizeBytes: stat.size,
      formattedSize: `${(stat.size / 1024).toFixed(1)} KB`,
      keystoreType,
      keyAlias: signed.keyAlias,
      certDN: signed.certDN,
      sha256Fingerprint: signed.sha256Fingerprint,
      sha1Fingerprint: signed.sha1Fingerprint,
      keyAlgorithm: signed.keyAlgorithm,
      v1Signing,
      v2Signing,
      v3Signing,
      apksignerLogs: signed.logs,
      message: `Signed ${outputApkName} with apksigner (${signed.keyAlias}).`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Signing failed" });
  }
});

androidReforgeRouter.get("/api/android-reforge/download/:filename", (req, res) => {
  try {
    const filename = path.basename(String(req.params.filename || ""));
    if (!filename || filename === "." || filename === ".." || !/^[A-Za-z0-9._-]+\.(?:apk|zip)$/i.test(filename)) {
      return res.status(400).send("Invalid package name.");
    }
    const filePath = path.join(APK_OUTPUT_DIR, filename);
    if (!path.resolve(filePath).startsWith(path.resolve(APK_OUTPUT_DIR) + path.sep) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return res.status(404).send("Requested package not found on server.");
    }

    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader(
      "Content-Type",
      filename.toLowerCase().endsWith(".zip") ? "application/zip" : "application/vnd.android.package-archive"
    );
    const stat = fs.statSync(filePath);
    res.setHeader("Content-Length", stat.size);

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err: any) {
    res.status(500).send("Error downloading APK: " + (err.message || String(err)));
  }
});

androidReforgeRouter.get("/api/android-reforge/toolchain", async (_req, res) => {
  const tools = await Promise.all(
    REFORGE_CATALOG.map(async (tool) => {
      const probed = await probeTool(tool, APKTOOL_JAR);
      return { ...tool, status: probed.status, path: probed.path };
    })
  );
  const ready = tools.filter((t) => t.status === "ready").length;
  res.json({
    pipeline: [
      "import", "static_analysis", "manifest_analysis", "resource_extraction",
      "source_decompilation", "smali_generation", "security_analysis", "native_analysis",
      "modification", "build", "signing", "deployment", "runtime", "report",
    ],
    ready,
    total: tools.length,
    tools,
  });
});

androidReforgeRouter.get("/api/android-reforge/frameworks", async (_req, res) => {
  try {
    const report = await inspectFrameworks();
    res.json({ success: true, ...report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Framework query failed" });
  }
});

androidReforgeRouter.post("/api/android-reforge/toolchain/execute", async (req, res) => {
  try {
    const body = req.body || {};
    const aliases: Record<string, string> = {
      "bytecode-viewer": "bytecode_viewer",
      "android-studio": "android_studio",
      "network-inspector": "network_inspector",
    };
    const tool = aliases[body.tool] || body.tool;
    const apkName = String(body.apkName || "");
    const options = body.options || {};
    const sampleTools = new Set(["objection", "burp", "mitmproxy", "ida", "hopper"]);
    if (sampleTools.has(tool)) {
      const known = findTool(tool);
      const spec = {
        id: tool,
        name: known?.name || tool,
        group: known?.group || "Lab",
        purpose: known?.purpose || "",
        policy: "adapter" as const,
        bins: known?.bins?.length ? known.bins : [tool],
      };
      const probed = await probeTool(spec, apktoolJarPath());
      if (probed.status !== "ready") {
        return res.json({
          success: true,
          tool,
          status: "adapter",
          output: {
            name: known?.name || tool,
            purpose: known?.purpose,
            note: `${known?.name || tool} is registered. Install it on the host to run it from Reforge.`,
          },
        });
      }
    }

    switch (tool) {
      case "jadx": {
        const result = await runJadx(apkName);
        res.json({ success: true, tool: "jadx", ...result });
        break;
      }

      case "mobsf": {
        const result = await runMobsf(apkName);
        res.json({ success: true, tool: "mobsf", ...result });
        break;
      }

      case "ghidra": {
        const result = await runGhidra(apkName);
        res.json({ success: true, tool: "ghidra", ...result });
        break;
      }

      case "bytecode_viewer":
      case "cfr":
      case "fernflower":
      case "procyon":
      case "jd-gui":
      case "dex2jar":
      case "baksmali":
      case "smali":
      case "krakatau":
      case "androguard":
      case "classyshark":
      case "quark":
      case "oat2dex": {
        const result = await runFreeDecompiler(tool, apkName);
        res.json({ success: result.status !== "failed", tool, ...result });
        break;
      }

      case "frida": {
        const hookTarget = String(options.targetClass || "android.app.Activity");
        const hookMethod = String(options.targetMethod || "onResume");
        if (/\b(return true|isPremium|bypass|unlock)\b/i.test(String(options.script || ""))) {
          res.status(400).json({ success: false, error: "Frida scripts that force entitlement or integrity results are not applied." });
          break;
        }
        const script =
          options.script ||
          `// Trace only — original return value is preserved
Java.perform(function () {
  var Target = Java.use(${JSON.stringify(hookTarget)});
  Target.${hookMethod}.implementation = function () {
    var result = this.${hookMethod}.apply(this, arguments);
    console.log("[trace] " + ${JSON.stringify(hookTarget + "." + hookMethod)} + " -> " + result);
    return result;
  };
});
`;
        const engine = await fridaEngineStatus();
        res.json({
          success: Boolean(engine.version),
          tool: "frida",
          status: engine.attached ? "completed" : engine.version ? "checked" : "missing",
          output: {
            generatedScript: script,
            version: engine.version,
            devices: engine.devices,
            deviceConnected: engine.attached,
            note: engine.note,
          },
        });
        break;
      }

      case "adb":
      case "logcat": {
        const cmd = tool === "logcat" ? "logcat -d -t 80" : options.command || "devices -l";
        const result = await runNativeAdb(cmd);
        const lines = result.stdout.split("\n").slice(1).map((l) => l.trim()).filter((l) => l && !l.startsWith("*"));
        const devices = lines
          .filter((l) => /\b(device|offline|unauthorized)\b/.test(l) && !l.startsWith("List"))
          .map((l) => ({
            id: l.split(/\s+/)[0],
            raw: l,
            status: l.includes("unauthorized") ? "unauthorized" : l.includes("offline") ? "offline" : "online",
          }));
        res.json({ success: result.ok, tool: "adb", command: cmd, bin: result.bin, stdout: result.stdout, devices });
        break;
      }

      case "objection": {
        const run = await execFileAsync("objection", ["version"], { timeout: 20000 });
        res.json({
          success: true,
          tool: "objection",
          status: "ready",
          output: {
            version: `${run.stdout || run.stderr}`.trim().split("\n")[0],
            note: "Objection is installed. It is not attached to a device, and it does not disable protections.",
          },
        });
        break;
      }

      case "mitmproxy": {
        const run = await execFileAsync("mitmproxy", ["--version"], { timeout: 20000 });
        res.json({
          success: true,
          tool: "mitmproxy",
          status: "ready",
          output: {
            version: `${run.stdout || run.stderr}`.trim().split("\n")[0],
            capturedFlows: [],
            note: "mitmproxy is installed. No proxy was started and no flows were captured.",
          },
        });
        break;
      }

      case "network":
      case "network_inspector": {
        res.json({
          success: true,
          tool: "network_inspector",
          status: "ready",
          output: {
            capturedFlows: [],
            note: "No capture file is loaded. mitmproxy is installed but was not started.",
          },
        });
        break;
      }

      case "ida":
        res.json({
          success: true,
          tool,
          status: "adapter",
          output: {
            note: `${tool} is registered as an AgentForge adapter. Connect a local bridge to run it; analysis stays inside this workspace until then.`,
          },
        });
        break;

      case "magisk":
      case "lsposed":
      case "xposed":
      case "rootavd":
      case "payload-dumper":
      case "drozer":
      case "medusa":
      case "reflutter": {
        const known = findTool(tool);
        const probed = known ? await probeTool(known, APKTOOL_JAR) : { status: "adapter" as const };
        const adb = await probeTool({ id: "adb", name: "ADB", group: "Device", purpose: "", policy: "adapter", bins: ["adb"] }, APKTOOL_JAR);
        let payload: Record<string, unknown> | undefined;
        if (tool === "payload-dumper" && options.file) {
          const dir = path.resolve(process.cwd(), "data");
          const file = path.resolve(dir, String(options.file));
          if (file.startsWith(dir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
            const buf = Buffer.alloc(24);
            const fd = fs.openSync(file, "r");
            fs.readSync(fd, buf, 0, 24, 0);
            fs.closeSync(fd);
            const magic = buf.toString("ascii", 0, 4);
            payload =
              magic === "CrAU"
                ? {
                    valid: true,
                    magic,
                    formatVersion: buf.readBigUInt64BE(4).toString(),
                    manifestBytes: buf.readBigUInt64BE(12).toString(),
                  }
                : { valid: false, magic };
          } else {
            payload = { valid: false, error: "File must already be under the workspace data folder." };
          }
        }
        const frameworks = tool === "magisk" || tool === "lsposed" || tool === "xposed" ? await inspectFrameworks() : null;
        let flutterLibs: string[] = [];
        if (tool === "reflutter") {
          const apk = findWorkspaceApk(apkName);
          if (apk) {
            try {
              flutterLibs = new AdmZip(apk)
                .getEntries()
                .map((e) => e.entryName)
                .filter((n) => /libflutter\.so|libapp\.so/.test(n))
                .slice(0, 20);
            } catch { /* not a zip */ }
          }
        }
        res.json({
          success: true,
          tool,
          status: tool === "payload-dumper" ? "ready" : probed.status,
          output: {
            name: known?.name || tool,
            purpose: known?.purpose,
            path: probed.path,
            adb: frameworks?.adb || adb.path || null,
            payload,
            flutterLibs,
            frameworks,
            actions: frameworkActions(tool),
            note: frameworkNote(tool, probed.status, Boolean(adb.path)),
          },
        });
        break;
      }

      case "apksigner":
      case "zipalign":
      case "uber-signer": {
        const apk = findWorkspaceApk(apkName);
        if (!apk) {
          const bin = tool === "uber-signer" ? path.join(SIGN_DIR, "uber-apk-signer.jar") : path.join(BUILD_TOOLS, tool);
          let run: { stdout: string; stderr: string };
          if (tool === "zipalign") {
            try {
              run = await execFileAsync(bin, [], { timeout: 20000 });
            } catch (err: any) {
              run = { stdout: String(err.stdout || ""), stderr: String(err.stderr || err.message || "") };
            }
            if (!`${run.stdout}${run.stderr}`.trim()) {
              try {
                run = await execFileAsync(bin, ["-h"], { timeout: 20000 });
              } catch (err: any) {
                run = { stdout: String(err.stdout || ""), stderr: String(err.stderr || "") };
              }
            }
          } else {
            run = await execFileAsync(tool === "apksigner" ? bin : "java", tool === "apksigner" ? ["--version"] : ["-jar", bin, "--version"], { timeout: 20000 });
          }
          const version = `${run.stdout || run.stderr}`.trim();
          if (tool === "zipalign" && !version) {
            res.json({ success: false, tool, status: "missing", output: { note: "zipalign did not run." } });
            break;
          }
          res.json({ success: true, tool, status: "ready", output: { version, note: "Import an APK to align and sign it." } });
          break;
        }
        const out = path.join(process.cwd(), "data", "reforged_apks", `${apkStem(apk)}_${tool}.apk`);
        if (tool === "uber-signer") {
          const run = await execFileAsync("java", ["-jar", path.join(SIGN_DIR, "uber-apk-signer.jar"), "--apks", apk, "--out", path.dirname(out), "--allowResign"], {
            timeout: 120000,
            maxBuffer: 8 * 1024 * 1024,
          });
          res.json({ success: true, tool, status: "completed", output: { logs: `${run.stdout}\n${run.stderr}`.trim().split("\n").slice(-25) } });
          break;
        }
        const signed = await alignAndSign(apk, out, { kind: "debug", v1: true, v2: true, v3: true });
        res.json({ success: true, tool, status: "completed", output: { apk: out, certDN: signed.certDN, sha256: signed.sha256Fingerprint, logs: signed.logs } });
        break;
      }

      case "r8": {
        const result = await runR8(apkName);
        res.json({ success: true, tool: "r8", ...result });
        break;
      }

      case "d8": {
        const bin = path.join(BUILD_TOOLS, "d8");
        const run = await execFileAsync(bin, ["--version"], { timeout: 20000 });
        res.json({ success: true, tool: "d8", status: "ready", output: { version: `${run.stdout || run.stderr}`.trim(), bin, note: "D8 from Android build-tools 36.1." } });
        break;
      }

      case "apktool": {
        const mode = String(options.mode || "version");
        const apk = findWorkspaceApk(apkName);
        if (mode === "version" || !apk) {
          const text = await runJavaApktool(["--version"]);
          res.json({
            success: true,
            tool: "apktool",
            status: "ready",
            output: {
              version: text.split("\n")[0],
              note: apk ? "apktool is installed. Pass mode decode or build to run it on this APK." : "apktool is installed. Import an APK before decode or build.",
            },
          });
          break;
        }
        const base = apkStem(apk);
        const decoded = path.join(process.cwd(), "data", "apktool", base);
        if (mode === "decode") {
          let text = "";
          try {
            text = await runJavaApktool(["d", "-f", "-o", decoded, apk]);
          } catch (err: any) {
            text = String(err.stderr || err.stdout || err.message || err);
          }
          const manifestPath = path.join(decoded, "AndroidManifest.xml");
          const manifest = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, "utf8").slice(0, 4000) : "";
          res.json({
            success: !!manifest,
            tool: "apktool",
            status: manifest ? "completed" : "failed",
            output: {
              manifest,
              decoded,
              logs: text.split("\n").slice(-15),
              note: manifest ? "apktool decoded this APK." : "apktool decode did not write AndroidManifest.xml.",
            },
          });
          break;
        }
        if (mode === "build") {
          if (!fs.existsSync(decoded)) {
            res.json({ success: false, tool: "apktool", status: "failed", output: { note: "No decoded project. Run mode decode first. Nothing was built." } });
            break;
          }
          const outApk = path.join(process.cwd(), "data", "reforged_apks", `${base}_rebuilt.apk`);
          let text = "";
          try {
            text = await runJavaApktool(["b", "-o", outApk, decoded]);
          } catch (err: any) {
            text = String(err.stderr || err.stdout || err.message || err);
          }
          const built = fs.existsSync(outApk);
          res.json({
            success: built,
            tool: "apktool",
            status: built ? "completed" : "failed",
            output: { apk: built ? outApk : "", logs: text.split("\n").slice(-15), note: built ? "apktool built an unsigned APK." : "apktool build did not write an APK." },
          });
          break;
        }
        res.status(400).json({ success: false, error: `Unknown apktool mode: ${mode}` });
        break;
      }

      case "manifest-viewer": {
        const apk = findWorkspaceApk(apkName);
        if (!apk) {
          res.json({ success: false, tool: "manifest-viewer", status: "failed", output: { note: "Import an APK first. Manifest was not read." } });
          break;
        }
        const manifestPath = path.join(process.cwd(), "data", "apktool", apkStem(apk), "AndroidManifest.xml");
        if (!fs.existsSync(manifestPath) || fs.statSync(manifestPath).size === 0) {
          res.json({ success: true, tool: "manifest-viewer", status: "not-run", output: { note: "Not run. Decode the APK with apktool first. No manifest was invented." } });
          break;
        }
        const manifest = fs.readFileSync(manifestPath, "utf8").slice(0, 8000);
        res.json({ success: true, tool: "manifest-viewer", status: "completed", output: { manifest, note: "Read the decoded AndroidManifest.xml." } });
        break;
      }

      default: {
        const known = findTool(String(tool).replace(/_/g, "-")) || findTool(tool);
        if (!known) {
          res.status(400).json({ success: false, error: `Unknown toolchain component: ${tool}` });
          break;
        }
        if (known.policy === "blocked") {
          res.status(400).json({
            success: false,
            error: `${known.name} is registered and will not be executed. Reforge does not install root, hook frameworks, or dump payloads.`,
          });
          break;
        }
        const probed = await probeTool(known, APKTOOL_JAR);
        let version: string | undefined;
        if (probed.path && known.bins?.length) {
          try {
            const { stdout, stderr } = await execFileAsync(probed.path, ["--version"], { timeout: 8000 });
            version = (stdout || stderr).trim().split("\n")[0];
          } catch {
            version = undefined;
          }
        }
        res.json({
          success: true,
          tool: known.id,
          status: probed.status,
          output: {
            name: known.name,
            group: known.group,
            purpose: known.purpose,
            path: probed.path,
            version,
            note: probed.status === "ready" ? `${known.name} is available in this workspace.` : `${known.name} is registered. Install it on the host to run it from Reforge.`,
          },
        });
      }
    }
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Tool execution failed" });
  }
});

androidReforgeRouter.post("/api/android-reforge/pipeline/run-stage", async (req, res) => {
  try {
    const { stage, apkName } = req.body || {};
    const stages: Record<string, { name: string; tool?: string; options?: Record<string, unknown> }> = {
      import: { name: "1. APK Import" },
      static_analysis: { name: "2. Static Analysis", tool: "jadx" },
      manifest_analysis: { name: "3. Manifest Analysis", tool: "manifest-viewer" },
      resource_extraction: { name: "4. Resource Extraction", tool: "apktool", options: { mode: "decode" } },
      source_decompilation: { name: "5. Source Decompilation", tool: "jadx" },
      smali_generation: { name: "6. Smali Generation", tool: "baksmali" },
      security_analysis: { name: "7. Security Analysis", tool: "mobsf" },
      native_analysis: { name: "8. Native Library Analysis", tool: "ghidra" },
      modification_stage: { name: "9. Modification Stage" },
      build_stage: { name: "10. Build Stage", tool: "apktool", options: { mode: "build" } },
      signing_stage: { name: "11. Signing Stage", tool: "apksigner" },
      deployment_stage: { name: "12. Deployment Stage" },
      runtime_testing: { name: "13. Runtime Testing" },
      report_generation: { name: "14. Report Generation" },
    };
    const current = stages[stage];
    if (!current) return res.status(400).json({ success: false, error: `Unknown pipeline stage: ${stage}` });
    const targetApk = String(apkName || "").trim();
    if (!targetApk) return res.status(400).json({ success: false, error: "apkName is required." });
    const port = Number(process.env.PORT || 3000);

    if (stage === "import") {
      const apkPath = findWorkspaceApk(targetApk);
      if (!apkPath) return res.status(404).json({ success: false, error: `No APK named ${targetApk} is in the workspace.` });
      const size = fs.statSync(apkPath).size;
      return res.json({ success: true, stage, stageName: current.name, status: "completed", message: `APK is on disk (${size} bytes). Nothing was decoded.` });
    }
    if (stage === "modification_stage") {
      return res.json({ success: false, stage, stageName: current.name, status: "not-run", message: "No modification was requested. Nothing was changed." });
    }
    if (stage === "deployment_stage") {
      return res.json({ success: false, stage, stageName: current.name, status: "not-run", message: "No install was requested. Listing devices is not a deployment." });
    }
    if (stage === "runtime_testing") {
      return res.json({ success: false, stage, stageName: current.name, status: "not-run", message: "Frida was not attached. No runtime test was run." });
    }
    if (stage === "report_generation") {
      const response = await fetch(`http://127.0.0.1:${port}/api/android-reforge/report/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apkName: targetApk, format: "markdown" }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.markdown) {
        return res.json({ success: true, stage, stageName: current.name, status: "completed", message: "Report generated from the APK." });
      }
      return res.status(response.status || 422).json({ success: false, stage, stageName: current.name, status: "failed", error: body.error || "Report was not generated.", message: body.error || "Report was not generated." });
    }

    const response = await fetch(`http://127.0.0.1:${port}/api/android-reforge/toolchain/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tool: current.tool, apkName: targetApk, options: current.options || {} }),
    });
    const body = await response.json().catch(() => ({}));
    const status = String(body.status || "");
    const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const detail = (
      textOf(body.output?.note) ||
      textOf(body.output?.version) ||
      textOf(body.stdout) ||
      textOf(body.error) ||
      textOf(body.message) ||
      status ||
      "No output"
    )
      .replace(/\s+/g, " ")
      .slice(0, 500);
    if (!(response.ok && body.success !== false && status === "completed")) {
      return res.json({
        success: false,
        stage,
        stageName: current.name,
        tool: current.tool,
        status: status || "error",
        error: detail,
        message: detail,
      });
    }
    res.json({
      success: true,
      stage,
      stageName: current.name,
      tool: current.tool,
      status: "completed",
      timestamp: Date.now(),
      message: detail,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

androidReforgeRouter.post("/api/android-reforge/agent/run-task", async (req, res) => {
  try {
    const { instruction, model, apkName } = req.body || {};
    const targetInstruction = String(instruction || "").trim();
    if (!targetInstruction) return res.status(400).json({ success: false, error: "instruction is required." });
    const modelName = model || "gemini-4-hydrogen";
    if (/\b(bypass|crack|pirate|unlock premium|premium unlock|license check|entitlement|ssl pinning|remove ads)\b/i.test(targetInstruction)) {
      return res.status(400).json({
        success: false,
        error: "Reforge will not apply license, entitlement, ads, or integrity-bypass patches. Ask for analysis, a dark-mode resource change, a manifest review, or a security report.",
      });
    }
    const targetApk = String(apkName || "").trim();
    if (!targetApk) return res.status(400).json({ success: false, error: "apkName is required." });

    const catalog = REFORGE_CATALOG.filter((tool) => tool.policy !== "blocked");
    const allowed = new Set(catalog.map((tool) => tool.id));
    const wantsAll = /\b(all tools|every tool|full toolchain|access all)\b/i.test(targetInstruction);
    const text = targetInstruction.toLowerCase();
    const picked = new Set<string>();
    const add = (...ids: string[]) => ids.forEach((id) => { if (allowed.has(id)) picked.add(id); });
    if (wantsAll) {
      catalog.forEach((tool) => picked.add(tool.id));
    } else {
      if (/secur|secret|audit|mobsf|permission/.test(text)) add("mobsf", "secret-scanner", "certificate-analyzer", "rootbeer");
      if (/native|jni|elf|ghidra|ida|\.so/.test(text)) add("ghidra", "jni-analyzer", "libchecker", "elf-analyzer", "ida", "arm64-disassembler");
      if (/frida|trace|runtime|objection|medusa/.test(text)) add("frida", "objection", "medusa");
      if (/adb|device|logcat|emulator|magisk|lsposed|xposed|scrcpy/.test(text)) add("adb", "logcat", "magisk", "lsposed", "xposed", "fastboot", "emulator");
      if (/sign|keystore|cert|smali|rebuild|gradle|aapt|d8|r8/.test(text)) add("keytool", "jarsigner", "apksigner", "zipalign", "smali", "gradle", "aapt2", "d8", "r8");
      if (/flutter|reflutter/.test(text)) add("reflutter");
      if (/payload|ota/.test(text)) add("payload-dumper");
      if (/network|proxy|burp|mitm|endpoint|string|api|wireshark|charles/.test(text)) add("network-inspector", "burp", "mitmproxy", "jadx", "secret-scanner");
      if (/decompil|jadx|java|source|cfr|bytecode|dex/.test(text)) add("jadx", "bytecode-viewer", "cfr", "fernflower", "procyon", "krakatau", "dex2jar", "jd-gui");
      if (/dark|resource|theme|manifest/.test(text)) add("apktool", "manifest-viewer");
    }

    if (ai && !wantsAll) {
      try {
        const raw = await generateGeminiContent(
          `You control the Android Reforge toolchain. User request: "${targetInstruction}". Allowed tool ids: ${[...allowed].join(", ")}. Reply with only a JSON array of 3 to 8 ids from that list. Do not request root installers, hook modules, or license bypasses.`,
          modelName
        );
        const match = raw && raw.match(/\[[\s\S]*?\]/);
        if (match) {
          const ids = JSON.parse(match[0]).filter((id: string) => allowed.has(id));
          if (ids.length) ids.slice(0, 8).forEach((id: string) => picked.add(id));
        }
      } catch { /* keyword selection still runs */ }
    }

    const chosen = [...picked];
    if (!chosen.length) {
      return res.json({ success: false, error: "No tool matched that instruction.", task: targetInstruction, plan: [], crew: [] });
    }
    const port = Number(process.env.PORT || 3000);
    const ownerOf = (id: string) => {
      const table: Record<string, string> = {
        apktool: "dexscout", jadx: "dexscout", cfr: "dexscout", fernflower: "dexscout", procyon: "dexscout",
        "jd-gui": "dexscout", dex2jar: "dexscout", baksmali: "dexscout", smali: "dexscout", krakatau: "dexscout",
        "bytecode-viewer": "dexscout", androguard: "dexscout", classyshark: "dexscout", oat2dex: "dexscout", quark: "dexscout", reflutter: "dexscout",
        "manifest-viewer": "flowseeker",
        "permission-analyzer": "phantom", mobsf: "phantom", "secret-scanner": "phantom", rootbeer: "phantom", "certificate-analyzer": "phantom", drozer: "phantom",
        ghidra: "cipher", "jni-analyzer": "cipher", libchecker: "cipher", "elf-analyzer": "cipher", "arm64-disassembler": "cipher", ida: "cipher",
        "network-inspector": "spectre", burp: "spectre", mitmproxy: "spectre", wireshark: "spectre", charles: "spectre",
        adb: "vector", logcat: "vector", frida: "vector", "frida-server": "vector", objection: "vector", medusa: "vector", emulator: "vector", scrcpy: "vector", fastboot: "vector", magisk: "vector", lsposed: "vector", xposed: "vector",
        apksigner: "apkforge", zipalign: "apkforge", "uber-signer": "apkforge", keytool: "apkforge", jarsigner: "apkforge", gradle: "apkforge", aapt2: "apkforge", d8: "apkforge", r8: "apkforge", bundletool: "apkforge", kotlin: "apkforge", compose: "apkforge", openjdk: "apkforge",
      };
      return AGENTS.find((agent) => agent.id === (table[id] || "dexscout")) || AGENTS[0];
    };
    const order = ["atlas", "dexscout", "flowseeker", "phantom", "cipher", "spectre", "vector", "bytesmith", "apkforge", "warden", "scribe"];
    const results: Array<{ agentId: string; agent: string; role: string; tool: string; action: string; status: string }> = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < chosen.length) {
        const id = chosen[cursor++];
        const tool = catalog.find((item) => item.id === id);
        const owner = ownerOf(id);
        const options =
          id === "apktool" && /decode|resource|dark|theme|manifest/.test(text)
            ? { mode: "decode" }
            : id === "adb"
            ? { command: "devices -l" }
            : id === "logcat"
            ? { command: "logcat -d -t 20" }
            : {};
        try {
          const response = await fetch(`http://127.0.0.1:${port}/api/android-reforge/toolchain/execute`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tool: id, apkName: targetApk, options }),
          });
          const body = await response.json().catch(() => ({}));
          const detail = body.output?.note || body.output?.version || body.stdout || body.error || tool?.purpose || "";
          results.push({
            agentId: owner.id,
            agent: `${owner.emoji} ${owner.name}`,
            role: owner.role,
            tool: tool?.name || id,
            action: String(detail).replace(/\s+/g, " ").slice(0, 180),
            status: response.ok ? body.status || "ok" : "error",
          });
        } catch (err: any) {
          results.push({
            agentId: owner.id,
            agent: `${owner.emoji} ${owner.name}`,
            role: owner.role,
            tool: tool?.name || id,
            action: err.message || "call failed",
            status: "error",
          });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, chosen.length) }, () => worker()));
    results.sort((a, b) => order.indexOf(a.agentId) - order.indexOf(b.agentId));

    const useful = results.filter((item) => item.status === "completed");
    const usedIds = new Set(results.filter((item) => item.status === "completed").map((item) => item.agentId));
    const crew = order
      .filter((id) => usedIds.has(id))
      .map((id) => AGENTS.find((agent) => agent.id === id)!)
      .filter(Boolean)
      .map((agent) => ({ id: agent.id, name: agent.name, emoji: agent.emoji, role: agent.role }));
    const explanation =
      results.map((item) => `• ${item.agent} (${item.role}) via ${item.tool} [${item.status}] ${item.action}`).join("\n") +
      "\nNo patch was applied by this task.";
    const plan = results;

    res.json({
      success: useful.length > 0,
      task: targetInstruction,
      accessibleTools: catalog.length,
      crew,
      plan,
      explanation,
      error: useful.length ? undefined : "Every selected tool failed.",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

androidReforgeRouter.post("/api/android-reforge/report/generate", async (req, res) => {
  try {
    const { apkName, format = "markdown" } = req.body || {};
    const targetApk = String(apkName || "").trim();
    if (!targetApk) return res.status(400).json({ success: false, error: "apkName is required." });

    const real = await summarizeWorkspaceApk(targetApk);
    if (!real) return res.status(404).json({ success: false, error: `No APK named ${targetApk} is in the workspace.` });
    const reportData = {
      title: "Android Reforge report",
      apkName: targetApk,
      packageName: real.packageName,
      version: real.version,
      generatedAt: new Date().toISOString(),
      auditor: "Workspace tools",
      executiveSummary: `Package ${real.packageName} version ${real.version}. ${real.permissions.length} permissions were read from the APK. No findings were added by hand.`,
      architectureSummary: {
        framework: "read from the package",
        minSdk: real.minSdkVersion,
        targetSdk: real.targetSdkVersion,
        permissionsCount: real.permissions.length,
        activitiesCount: (real.manifestXml.match(/<activity\b/g) || []).length,
        nativeLibraries: real.ghidraNative.split("\n").filter((line: string) => line.endsWith(".so")),
      },
      securityFindings: [] as Array<{ id: string; severity: string; title: string; status: string }>,
      modificationLog: [] as Array<{ time: string; action: string; file: string }>,
      signingResults: {
        signer: "not run",
        schemes: "not run",
        verified: false,
      },
    };

    if (format === "json") {
      return res.json({ success: true, format: "json", data: reportData });
    }

    const markdownContent = `# ${reportData.title}
**Target Package:** \`${reportData.packageName}\` (\`${reportData.apkName}\`)  
**Generated At:** ${reportData.generatedAt}  
**Auditor:** ${reportData.auditor}  

---

## 1. Executive Summary
${reportData.executiveSummary}

---

## 2. Technical Architecture & Environment
- **Package Name:** \`${reportData.packageName}\`
- **Application Version:** \`${reportData.version}\`
- **Min SDK:** \`${reportData.architectureSummary.minSdk}\` | **Target SDK:** \`${reportData.architectureSummary.targetSdk}\`
- **Native Binaries:** \`${reportData.architectureSummary.nativeLibraries.join(", ") || "none"}\`

---

## 3. Security Findings
${reportData.securityFindings.length ? reportData.securityFindings.map((f) => `| ${f.id} | **${f.severity}** | ${f.title} | ${f.status} |`).join("\n") : "No scanner findings were attached to this report."}

---

## 4. Applied Bytecode & Resource Modifications
${reportData.modificationLog.length ? reportData.modificationLog.map((m: any) => `- **${m.time}**: ${m.action} in \`${m.file}\``).join("\n") : "No modifications were applied."}

---

## 5. Build, Cryptographic Signing & Validation
- **apksigner:** not run for this report
- **Schemes:** ${reportData.signingResults.schemes}
- **Verified:** ${reportData.signingResults.verified}
`;
    res.type("text/markdown").send(markdownContent);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Report failed" });
  }
});

androidReforgeRouter.post("/api/android-reforge/export-android-project", async (req, res) => {
  try {
    const rawUrl = String(req.body?.appUrl || "").trim();
    const targetUrl = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : "https://ais-pre-2a2fxv5lmln5iaonrglnsb-884646001329.asia-southeast1.run.app";

    const safeAppName = "AgentForge";
    const packageId = "com.agentforge.app";
    const outputZipName = "AgentForge_Android_APK_Project.zip";
    const outputZipPath = path.join(APK_OUTPUT_DIR, outputZipName);
    fs.mkdirSync(APK_OUTPUT_DIR, { recursive: true });

    const zip = new AdmZip();

    zip.addFile(
      "settings.gradle",
      Buffer.from(`pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${safeAppName}"
include ':app'
`, "utf8")
    );

    zip.addFile(
      "build.gradle",
      Buffer.from(`plugins {
    id 'com.android.application' version '8.5.2' apply false
}
`, "utf8")
    );

    zip.addFile(
      "gradle.properties",
      Buffer.from(`org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.enableJetifier=true
`, "utf8")
    );

    zip.addFile(
      "app/build.gradle",
      Buffer.from(`plugins {
    id 'com.android.application'
}

android {
    namespace '${packageId}'
    compileSdk 35

    defaultConfig {
        applicationId "${packageId}"
        minSdk 24
        targetSdk 35
        versionCode 1
        versionName "1.0.0"
        buildConfigField "String", "APP_URL", "\\"${targetUrl.replace(/"/g, '\\"')}\\""
    }

    buildFeatures {
        buildConfig true
    }

    buildTypes {
        release {
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation 'androidx.appcompat:appcompat:1.7.0'
    implementation 'androidx.webkit:webkit:1.12.1'
}
`, "utf8")
    );

    zip.addFile(
      "app/src/main/AndroidManifest.xml",
      Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.AppCompat.Light.NoActionBar"
        android:usesCleartextTraffic="true">
        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|keyboardHidden"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`, "utf8")
    );

    zip.addFile(
      "app/src/main/res/values/strings.xml",
      Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${safeAppName}</string>
</resources>
`, "utf8")
    );

    zip.addFile(
      "app/src/main/java/com/agentforge/app/MainActivity.java",
      Buffer.from(`package ${packageId};

import android.annotation.SuppressLint;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (result.getResultCode() == RESULT_OK && result.getData() != null && result.getData().getData() != null) {
                results = new Uri[]{result.getData().getData()};
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    fileChooserLauncher.launch(params.createIntent());
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        webView.loadUrl(BuildConfig.APP_URL);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
`, "utf8")
    );

    zip.addFile(
      ".github/workflows/build-apk.yml",
      Buffer.from(`name: Build Installable Android APK

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'
      - name: Build Debug APK
        run: gradle assembleDebug --no-daemon
      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: AgentForge-debug-apk
          path: app/build/outputs/apk/debug/*.apk
`, "utf8")
    );

    zip.addFile(
      "README.md",
      Buffer.from(`# AgentForge Android APK Wrapper

Target App URL: ${targetUrl}

## Option 1: Build APK with GitHub Actions (No Android Studio Needed)
1. Push this folder to a GitHub repository.
2. Open the **Actions** tab and run **Build Installable Android APK**.
3. Download the \`AgentForge-debug-apk\` artifact and install the \`.apk\` on your Android device.

## Option 2: Build Locally with Android Studio / Gradle
1. Open this folder in **Android Studio**.
2. Go to **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
3. Or run \`gradle assembleDebug\` (output in \`app/build/outputs/apk/debug/app-debug.apk\`).
`, "utf8")
    );

    const iconCandidates = [
      path.join(process.cwd(), "public", "pwa-512x512.png"),
      path.join(process.cwd(), "af", "public", "pwa-512x512.png"),
    ];
    const iconPath = iconCandidates.find((p) => fs.existsSync(p));
    if (iconPath) {
      zip.addFile("app/src/main/res/mipmap-xxxhdpi/ic_launcher.png", fs.readFileSync(iconPath));
    }

    zip.writeZip(outputZipPath);
    const stat = fs.statSync(outputZipPath);

    res.json({
      success: true,
      filename: outputZipName,
      downloadUrl: `/api/android-reforge/download/${encodeURIComponent(outputZipName)}`,
      sizeBytes: stat.size,
      formattedSize: `${(stat.size / 1024).toFixed(1)} KB`,
      targetUrl,
      message: "Generated buildable Android Gradle APK project (.zip).",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Failed to export Android project" });
  }
});


