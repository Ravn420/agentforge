import { Router } from "express";
import fs from "fs";
import path from "path";
import { AGENTS, CREW_PRESETS } from "../../shared/agentsCatalog";
import {
  ai,
  VENICE_ACCOUNT_POOL,
  fetchWithTimeout,
  refreshVenicePool,
} from "../llmService";
import {
  execFileAsync,
  formatBytes,
  getAfRoot,
  inspectZipOrApkBuffer,
} from "../androidReforgeService";
import { getCopilotGatewayStats, getCopilotState } from "./copilotGatewayRoutes";
import { getActiveConnectorsCount } from "./crewTasksConnectorsRoutes";

interface DisassemblyJob {
  id: string;
  path: string;
  status: "queued" | "analyzing" | "completed" | "failed";
  progress: number;
  result?: string;
  error?: string;
}

const DISASSEMBLY_JOBS = new Map<string, DisassemblyJob>();
const MAX_DISASSEMBLY_JOBS = 50;
const SKIP_SCAN_DIRS = new Set(["node_modules", "dist", "dev-dist", ".git", ".aistudio"]);
const BINARY_SCAN_EXTS = new Set([".apk", ".dex", ".so", ".zip", ".tar", ".gz", ".bin", ".exe", ".jar"]);

export const clawMediaAuditRouter = Router();

clawMediaAuditRouter.get("/api/claw/scan", async (_req, res) => {
  try {
    const rootDir = process.cwd();
    const files: Array<{ name: string; size: string; source: string; isBinary?: boolean; isApk?: boolean }> = [];
    const seenNames = new Set<string>();

    const scanDir = async (dirPath: string, relativePrefix = "", depth = 0) => {
      if (depth > 3) return;
      try {
        const items = await fs.promises.readdir(dirPath, { withFileTypes: true });
        await Promise.all(
          items.map(async (entry) => {
            if (entry.name.startsWith(".") || SKIP_SCAN_DIRS.has(entry.name)) return;
            const fullPath = path.join(dirPath, entry.name);
            const relPath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;

            if (entry.isDirectory()) {
              await scanDir(fullPath, relPath, depth + 1);
              return;
            }
            if (!entry.isFile() && !entry.isSymbolicLink()) return;

            try {
              if (entry.name.endsWith(".meta.json")) {
                try {
                  const metaJson = JSON.parse(await fs.promises.readFile(fullPath, "utf-8"));
                  const actualName = relPath.replace(/\.meta\.json$/, "");
                  if (!seenNames.has(actualName)) {
                    seenNames.add(actualName);
                    files.push({
                      name: actualName,
                      size: metaJson.size || "Unknown",
                      source: metaJson.isApk ? "Android APK (⚡ Instant Index)" : "Artifact (⚡ Instant Index)",
                      isBinary: !!metaJson.isBinary,
                      isApk: !!metaJson.isApk,
                    });
                  }
                } catch {}
                return;
              }

              const stat = await fs.promises.stat(fullPath);
              if (!stat.isFile()) return;
              const ext = path.extname(entry.name).toLowerCase();
              const isApk = ext === ".apk";
              const isBin = BINARY_SCAN_EXTS.has(ext);
              if (!seenNames.has(relPath)) {
                seenNames.add(relPath);
                files.push({
                  name: relPath,
                  size: formatBytes(stat.size),
                  source: isApk ? "Android APK Package" : isBin ? "Binary Artifact" : "Local Workspace",
                  isBinary: isBin,
                  isApk,
                });
              }
            } catch {}
          })
        );
      } catch {}
    };

    await scanDir(rootDir);
    res.json(files);
  } catch (err: any) {
    console.error("Claw scan error:", err);
    res.status(500).json({ error: err?.message || "Failed to scan workspace files." });
  }
});

clawMediaAuditRouter.get("/api/claw/file", async (req, res) => {
  try {
    const relPath = String(req.query.path || "").trim();
    if (!relPath || relPath.includes("..") || relPath.includes("\0")) {
      return res.status(400).json({ error: "Invalid path requested" });
    }
    const root = path.resolve(process.cwd());
    const targetPath = path.resolve(root, relPath);
    if (!targetPath.startsWith(root + path.sep)) {
      return res.status(400).json({ error: "Invalid path requested" });
    }

    let stat: fs.Stats | null = null;
    let realPath = targetPath;
    try {
      realPath = await fs.promises.realpath(targetPath);
      if (!realPath.startsWith(root + path.sep)) {
        return res.status(400).json({ error: "Invalid path requested" });
      }
      stat = await fs.promises.stat(realPath);
    } catch {
      const metaPath = targetPath.endsWith(".meta.json") ? targetPath : `${targetPath}.meta.json`;
      try {
        const metaContent = await fs.promises.readFile(metaPath, "utf-8");
        const meta = JSON.parse(metaContent);
        return res.json({
          path: relPath,
          size: meta.size,
          isBinary: !!meta.isBinary,
          isApk: !!meta.isApk,
          content: meta.summary,
          entries: meta.entries || [],
          isIndexedOnly: true,
        });
      } catch {
        return res.status(404).json({ error: "File not found" });
      }
    }

    const ext = path.extname(relPath).toLowerCase();
    const isApk = ext === ".apk";
    const isBinary =
      isApk || [".dex", ".so", ".zip", ".jar", ".bin", ".exe", ".tar", ".gz", ".wasm", ".png", ".jpg", ".mp4", ".mp3"].includes(ext);

    if (isBinary) {
      const fd = await fs.promises.open(realPath, "r");
      const readLen = Math.min(stat.size, 262144);
      const buffer = Buffer.alloc(readLen);
      await fd.read(buffer, 0, readLen, 0);
      await fd.close();

      if (isApk || ext === ".zip" || (buffer[0] === 0x50 && buffer[1] === 0x4b)) {
        const inspected = inspectZipOrApkBuffer(buffer, path.basename(relPath), stat.size);
        return res.json({
          path: relPath,
          size: inspected.sizeStr,
          isBinary: true,
          isApk: inspected.isApk,
          content: inspected.summary,
          entries: inspected.entries,
        });
      }

      const sizeStr = formatBytes(stat.size);
      const hexPreview = buffer.slice(0, 64).toString("hex").match(/../g)?.join(" ") || "";
      const binarySummary =
        `### ⚙️ Binary Artifact: ${path.basename(relPath)}\n` +
        `- **Total File Size:** ${sizeStr} (${stat.size.toLocaleString()} bytes)\n` +
        `- **Extension:** ${ext || "binary"}\n` +
        `- **Magic Bytes:** \`${hexPreview.slice(0, 48)}\`\n` +
        `- **Status:** Binary inspection ready. Analyzed with zero memory degradation.`;

      return res.json({
        path: relPath,
        size: sizeStr,
        isBinary: true,
        content: binarySummary,
      });
    }

    if (stat.size > 2 * 1024 * 1024) {
      const fd = await fs.promises.open(realPath, "r");
      const previewBuf = Buffer.alloc(100 * 1024);
      await fd.read(previewBuf, 0, 100 * 1024, 0);
      await fd.close();
      const content = previewBuf.toString("utf-8") + `\n\n... [Truncated: File is ${formatBytes(stat.size)}, previewing first 100 KB]`;
      return res.json({ path: relPath, size: formatBytes(stat.size), content });
    }

    const content = await fs.promises.readFile(realPath, "utf-8");
    res.json({ path: relPath, size: formatBytes(stat.size), content });
  } catch (err: any) {
    res.status(404).json({ error: err.message || "File not found" });
  }
});

clawMediaAuditRouter.post("/api/claw/fast-index", async (req, res) => {
  try {
    const { filename, size, sizeStr, isApk, isBinary, isArchive, summary, entries, dexFiles, nativeLibs, magicType } = req.body || {};
    const cleanName = path.basename(String(filename || `file-${Date.now()}`).trim());
    const uploadsDir = path.join(process.cwd(), "data", "uploads");
    await fs.promises.mkdir(uploadsDir, { recursive: true });
    const metaPath = path.join(uploadsDir, `${cleanName}.meta.json`);

    const metaData = {
      name: cleanName,
      path: `data/uploads/${cleanName}`,
      size: sizeStr || formatBytes(Number(size) || 0),
      sizeBytes: Number(size) || 0,
      isApk: !!isApk,
      isBinary: !!isBinary,
      isArchive: !!isArchive,
      summary: summary || "",
      entries: entries || [],
      dexFiles: dexFiles || [],
      nativeLibs: nativeLibs || [],
      magicType: magicType || "",
      indexedAt: new Date().toISOString(),
    };

    await fs.promises.writeFile(metaPath, JSON.stringify(metaData, null, 2), "utf-8");

    res.json({
      success: true,
      indexed: true,
      name: `data/uploads/${cleanName}`,
      size: metaData.size,
      isApk: metaData.isApk,
      summary: metaData.summary,
      message: `Instantly indexed ${cleanName} (${metaData.size}) without network delay!`,
    });
  } catch (err: any) {
    console.error("Fast index error:", err);
    res.status(500).json({ success: false, error: err.message || "Failed to index file" });
  }
});

clawMediaAuditRouter.get("/api/claw/check", async (req, res) => {
  try {
    const filename = path.basename(String(req.query.filename || "").trim());
    if (!filename) return res.json({ exists: false });
    const uploadsDir = path.join(process.cwd(), "data", "uploads");
    const targetPath = path.join(uploadsDir, filename);
    const metaPath = path.join(uploadsDir, `${filename}.meta.json`);

    let exists = false;
    let size = "";
    let isApk = filename.toLowerCase().endsWith(".apk");
    let summary = "";

    try {
      const stat = await fs.promises.stat(targetPath);
      exists = true;
      size = formatBytes(stat.size);
    } catch {
      try {
        const meta = JSON.parse(await fs.promises.readFile(metaPath, "utf-8"));
        exists = true;
        size = meta.size;
        isApk = meta.isApk;
        summary = meta.summary;
      } catch {}
    }

    res.json({ exists, size, isApk, summary });
  } catch {
    res.json({ exists: false });
  }
});

clawMediaAuditRouter.post("/api/claw/upload", async (req, res) => {
  try {
    const { filename, base64, content } = req.body || {};
    const cleanName = path.basename(String(filename || `file-${Date.now()}`).trim());
    if (!cleanName || cleanName === "." || cleanName === "..") {
      return res.status(400).json({ success: false, error: "Invalid filename." });
    }
    const uploadsDir = path.join(process.cwd(), "data", "uploads");
    await fs.promises.mkdir(uploadsDir, { recursive: true });
    const targetPath = path.join(uploadsDir, cleanName);

    if (base64) {
      const buf = Buffer.from(base64.replace(/^data:[^;]+;base64,/, ""), "base64");
      await fs.promises.writeFile(targetPath, buf);
    } else if (content) {
      await fs.promises.writeFile(targetPath, content, "utf-8");
    }

    const stat = await fs.promises.stat(targetPath);
    const ext = path.extname(cleanName).toLowerCase();
    const isApk = ext === ".apk";

    let summary = "";
    if (isApk || ext === ".zip") {
      const fd = await fs.promises.open(targetPath, "r");
      const readLen = Math.min(stat.size, 262144);
      const buf = Buffer.alloc(readLen);
      await fd.read(buf, 0, readLen, 0);
      await fd.close();
      const inspected = inspectZipOrApkBuffer(buf, cleanName, stat.size);
      summary = inspected.summary;
    }

    res.json({
      success: true,
      name: `data/uploads/${cleanName}`,
      size: formatBytes(stat.size),
      isApk,
      summary,
      message: `Successfully grabbed ${cleanName} (${formatBytes(stat.size)}) into Claw workspace!`,
    });
  } catch (err: any) {
    console.error("Claw upload error:", err);
    res.status(500).json({ success: false, error: err.message || "Failed to grab file" });
  }
});

clawMediaAuditRouter.post("/api/claw/upload-stream", async (req, res) => {
  try {
    const rawFilename = (req.query.filename as string) || `file-${Date.now()}`;
    const cleanName = path.basename(decodeURIComponent(rawFilename).trim());
    if (!cleanName || cleanName === "." || cleanName === "..") {
      return res.status(400).json({ success: false, error: "Invalid filename." });
    }
    const uploadsDir = path.join(process.cwd(), "data", "uploads");
    await fs.promises.mkdir(uploadsDir, { recursive: true });
    const targetPath = path.join(uploadsDir, cleanName);

    if (req.socket) {
      req.socket.setNoDelay(true);
      req.socket.setTimeout(0);
    }
    const writeStream = fs.createWriteStream(targetPath, { highWaterMark: 8 * 1024 * 1024 });
    await new Promise<void>((resolve, reject) => {
      req.pipe(writeStream);
      req.on("error", (err) => reject(err));
      writeStream.on("error", (err) => reject(err));
      writeStream.on("finish", () => resolve());
    });

    const stat = await fs.promises.stat(targetPath);
    const ext = path.extname(cleanName).toLowerCase();
    const isApk = ext === ".apk";
    res.json({
      success: true,
      name: `data/uploads/${cleanName}`,
      size: formatBytes(stat.size),
      isApk,
      summary: "",
      message: `Successfully grabbed ${cleanName} (${formatBytes(stat.size)}) into Claw workspace!`,
    });
  } catch (err: any) {
    console.error("Claw stream upload error:", err);
    res.status(500).json({ success: false, error: err.message || "Failed to stream upload" });
  }
});

clawMediaAuditRouter.post("/api/claw/ghidra-analyze", async (req, res) => {
  try {
    const { path: filePath } = req.body || {};
    const rawPath = String(filePath || "").trim();
    const root = path.resolve(process.cwd());
    const resolved = path.resolve(root, rawPath);
    if (!rawPath || rawPath.includes("\0") || !resolved.startsWith(root + path.sep)) {
      return res.status(400).json({ error: "Path must stay inside the workspace." });
    }
    let realPath = resolved;
    try {
      realPath = fs.realpathSync(resolved);
    } catch {
      return res.status(400).json({ error: "File not found" });
    }
    if (!realPath.startsWith(root + path.sep) || !fs.statSync(realPath).isFile()) {
      return res.status(400).json({ error: "Path must stay inside the workspace." });
    }

    const jobId = `job-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const job: DisassemblyJob = {
      id: jobId,
      path: path.relative(root, realPath),
      status: "queued",
      progress: 0,
    };
    while (DISASSEMBLY_JOBS.size >= MAX_DISASSEMBLY_JOBS) {
      const oldest = DISASSEMBLY_JOBS.keys().next().value;
      if (oldest === undefined) break;
      DISASSEMBLY_JOBS.delete(oldest);
    }
    DISASSEMBLY_JOBS.set(jobId, job);

    (async () => {
      try {
        job.status = "analyzing";
        job.progress = 20;
        if (!fs.existsSync(realPath)) throw new Error("File not found");
        const cleanName = path.basename(realPath);
        const resultsDir = path.join(process.cwd(), "data", "results", "ghidra");
        await fs.promises.mkdir(resultsDir, { recursive: true });
        const resultPath = path.join(resultsDir, `${cleanName}.readelf.txt`);
        let text = "";
        try {
          const run = await execFileAsync("readelf", ["-h", "-s", realPath], { timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
          text = `${run.stdout}\n${run.stderr}`.trim();
        } catch (err: any) {
          const info = await execFileAsync("file", [realPath], { timeout: 8000 });
          text = `${info.stdout}\nreadelf did not accept this file: ${err.message || err}`.trim();
        }
        await fs.promises.writeFile(resultPath, text, "utf-8");
        job.result = text.slice(0, 12000);
        job.status = "completed";
        job.progress = 100;
      } catch (err: any) {
        job.status = "failed";
        job.error = err.message;
      }
    })();

    res.json({ success: true, jobId });
  } catch (err: any) {
    console.error("Ghidra analysis error:", err);
    res.status(500).json({ success: false, error: err.message || "Failed to analyze with Ghidra" });
  }
});

clawMediaAuditRouter.get("/api/claw/ghidra-status/:jobId", (req, res) => {
  const job = DISASSEMBLY_JOBS.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json(job);
});

clawMediaAuditRouter.post("/api/media/image", async (req, res) => {
  try {
    const { prompt, model, referenceImages } = req.body || {};
    const cleanPrompt = String(prompt || "").trim();
    if (!cleanPrompt && (!Array.isArray(referenceImages) || referenceImages.length === 0)) {
      return res.status(400).json({ success: false, error: "Prompt or reference image is required." });
    }
    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const rawModel = String(model || "").trim();
    const targetModel = rawModel === "gemini-3.1-flash-lite-image" ? "gemini-3.1-flash-lite-image" : "gemini-nano-banana-2.1";
    const parts: any[] = [];

    if (Array.isArray(referenceImages)) {
      for (const ref of referenceImages) {
        const dataUrl = String(ref || "").trim();
        const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
        }
      }
    }
    if (cleanPrompt) {
      parts.push({ text: cleanPrompt });
    }

    const response = await ai.models.generateContent({
      model: targetModel,
      contents: parts.length === 1 && parts[0].text ? parts[0].text : { parts },
    });

    const responseParts = response?.candidates?.[0]?.content?.parts || [];
    for (const part of responseParts) {
      if (part?.inlineData?.data) {
        const mimeType = part.inlineData.mimeType || "image/png";
        return res.json({
          success: true,
          imageUrl: `data:${mimeType};base64,${part.inlineData.data}`,
          prompt: cleanPrompt,
          model: targetModel,
        });
      }
    }

    return res.status(502).json({
      success: false,
      error: "Image model completed without returning image bytes.",
    });
  } catch (err: any) {
    res.status(err?.status === 429 ? 429 : 503).json({
      success: false,
      error: err?.message || "Image generation failed.",
    });
  }
});

clawMediaAuditRouter.post("/api/media/video", async (req, res) => {
  try {
    const { prompt, aspectRatio, referenceImages } = req.body || {};
    const cleanPrompt = String(prompt || "").trim();
    if (!cleanPrompt && (!Array.isArray(referenceImages) || referenceImages.length === 0)) {
      return res.status(400).json({ success: false, error: "Prompt or reference media is required for video generation." });
    }
    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const ratio: "16:9" | "9:16" = aspectRatio === "9:16" ? "9:16" : "16:9";
    let input: any = cleanPrompt;
    if (Array.isArray(referenceImages) && referenceImages.length > 0) {
      const contentItems: any[] = [];
      for (const ref of referenceImages) {
        const match = String(ref || "").match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          contentItems.push({ type: "image", data: match[2], mime_type: match[1] });
        }
      }
      if (cleanPrompt) {
        contentItems.push({ type: "text", text: cleanPrompt });
      }
      if (contentItems.length > 0) input = contentItems;
    }

    const interaction: any = await (ai as any).interactions.create(
      {
        model: "gemini-omni-1.2-flash",
        input,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: "video",
          aspect_ratio: ratio,
        },
      },
      { timeout: 300000 }
    );

    const outputVideo = interaction?.output_video;
    if (outputVideo?.data) {
      const mimeType = outputVideo.mime_type || "video/mp4";
      return res.json({
        success: true,
        videoUrl: `data:${mimeType};base64,${outputVideo.data}`,
        prompt: cleanPrompt,
        model: "gemini-omni-1.2-flash",
      });
    }
    if (outputVideo?.uri) {
      return res.json({
        success: true,
        videoUrl: outputVideo.uri,
        prompt: cleanPrompt,
        model: "gemini-omni-1.2-flash",
      });
    }

    return res.status(502).json({
      success: false,
      error: "Gemini Omni Flash completed without returning generated video output.",
    });
  } catch (err: any) {
    res.status(err?.status === 429 ? 429 : 503).json({
      success: false,
      error: err?.message || "Video generation failed.",
    });
  }
});

clawMediaAuditRouter.post("/api/media/transcribe", async (req, res) => {
  try {
    const { audioBase64, mimeType, filename } = req.body || {};
    const rawData = String(audioBase64 || "").replace(/^data:[^;]+;base64,/, "").trim();
    if (!rawData) {
      return res.status(400).json({
        success: false,
        error: "A valid audio file payload (audioBase64) is required for transcription.",
      });
    }
    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const ext = path.extname(String(filename || "")).toLowerCase();
    const guessedMime = ext === ".wav" ? "audio/wav" : ext === ".ogg" ? "audio/ogg" : ext === ".m4a" ? "audio/mp4" : "audio/mp3";
    const safeMime = String(mimeType || guessedMime);

    const response = await fetchWithTimeout(
      ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            { inlineData: { mimeType: safeMime, data: rawData } },
            { text: "Transcribe this audio verbatim." },
          ],
        },
      }),
      60000
    );

    const transcript = response?.text?.trim() || "";
    if (!transcript) {
      return res.status(502).json({
        success: false,
        error: "gemini-3.5-transcribe returned an empty transcript.",
      });
    }

    res.json({
      success: true,
      transcript,
      model: "gemini-3.5-transcribe",
    });
  } catch (err: any) {
    res.status(err?.status === 429 ? 429 : 503).json({
      success: false,
      error: err?.message || "Audio transcription failed.",
    });
  }
});

clawMediaAuditRouter.post("/api/media/music", async (req, res) => {
  try {
    const { prompt, model } = req.body || {};
    const cleanPrompt = String(prompt || "").trim();
    if (!cleanPrompt) {
      return res.status(400).json({
        success: false,
        error: "A music prompt is required.",
      });
    }
    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const targetModel = model === "lyria-3-pro-preview" ? "lyria-3-pro-preview" : "lyria-3-clip-preview";
    const stream = await ai.models.generateContentStream({
      model: targetModel,
      contents: cleanPrompt,
    });

    const audioChunks: Buffer[] = [];
    let audioMimeType = "audio/mpeg";
    const lyricsParts: string[] = [];

    for await (const chunk of stream) {
      const parts = chunk?.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part?.inlineData?.data) {
          if (part.inlineData.mimeType) audioMimeType = part.inlineData.mimeType;
          audioChunks.push(Buffer.from(part.inlineData.data, "base64"));
        } else if (part?.text) {
          lyricsParts.push(part.text);
        }
      }
    }

    if (audioChunks.length === 0) {
      return res.status(502).json({
        success: false,
        error: `${targetModel} completed without returning audio chunks.`,
      });
    }

    const combined = Buffer.concat(audioChunks);
    res.json({
      success: true,
      trackUrl: `data:${audioMimeType};base64,${combined.toString("base64")}`,
      lyrics: lyricsParts.join("").trim(),
      model: targetModel,
    });
  } catch (err: any) {
    res.status(err?.status === 429 ? 429 : 503).json({
      success: false,
      error: err?.message || "Music generation failed.",
    });
  }
});

clawMediaAuditRouter.get("/api/system/audit", async (_req, res) => {
  const serverDir = getAfRoot();
  const firestoreRulesPresent =
    fs.existsSync(path.join(serverDir, "firestore.rules")) ||
    fs.existsSync(path.resolve(serverDir, "..", "firestore.rules"));
  const pwaConfigured =
    fs.existsSync(path.join(serverDir, "public", "manifest.webmanifest")) ||
    fs.existsSync(path.join(serverDir, "vite.config.ts"));
  const bridgePool = await refreshVenicePool();
  const bridgeSlots = Array.isArray(bridgePool?.slots) ? bridgePool.slots.length : 0;
  const venicePoolCount = VENICE_ACCOUNT_POOL.length + bridgeSlots;
  const copilotState = getCopilotState();
  const gatewayStats = getCopilotGatewayStats();

  res.json({
    geminiConfigured: Boolean(ai),
    venicePoolCount,
    copilotConnected: copilotState.connected,
    copilotUsername: copilotState.username || "",
    firestoreRulesPresent,
    agentsCount: AGENTS.length,
    presetsCount: CREW_PRESETS.length,
    activeConnectorsCount: getActiveConnectorsCount(),
    pwaConfigured,
    gatewayEnabled: gatewayStats.enabled,
    gatewayCalls: gatewayStats.totalCalls,
    timestamp: new Date().toISOString(),
  });
});
