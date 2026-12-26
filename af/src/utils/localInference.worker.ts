/// <reference lib="webworker" />

import type {
  InferenceBackend,
  LocalFileProgress,
  LocalModelLoadProgress,
  LocalRunProgress,
  QuantDtype,
} from "../shared/localModelsTypes";

interface LoadedRuntime {
  modelId: string;
  dtype: QuantDtype;
  backend: InferenceBackend;
  generator: any;
  TextStreamerCtor: any;
  InterruptableStoppingCriteriaCtor?: any;
}

interface InternalFileTracker {
  file: string;
  status: "pending" | "downloading" | "done";
  loadedBytes: number;
  totalBytes: number;
}

let activeRuntime: LoadedRuntime | null = null;
let activeStoppingCriteria: { interrupt?: () => void } | null = null;
let activeRunId: string | null = null;
let stopRequestedForRunId: string | null = null;

function formatShortBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 10) return `${mb.toFixed(1)} MB`;
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function buildFilesSnapshot(fileMap: Map<string, InternalFileTracker>): LocalFileProgress[] {
  return Array.from(fileMap.values())
    .map((f) => {
      const percent =
        f.status === "done"
          ? 100
          : f.totalBytes > 0
            ? Math.min(99, Math.round((f.loadedBytes / f.totalBytes) * 100))
            : 0;
      return {
        file: f.file,
        status: f.status,
        loadedBytes: f.loadedBytes,
        totalBytes: f.totalBytes,
        percent,
      };
    })
    .sort((a, b) => {
      const rank = (s: LocalFileProgress["status"]) =>
        s === "downloading" ? 0 : s === "pending" ? 1 : 2;
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      return b.totalBytes - a.totalBytes;
    });
}

function post(msg: unknown) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);
}

async function handleUnload(reqId: string) {
  if (activeRuntime) {
    const current = activeRuntime;
    activeRuntime = null;
    try {
      if (typeof current.generator?.dispose === "function") {
        await current.generator.dispose();
      }
    } catch {
      // Ignore dispose errors
    }
  }
  post({ type: "unloaded", reqId });
}

async function handleLoad(msg: {
  reqId: string;
  modelId: string;
  dtype: QuantDtype;
  device: InferenceBackend;
  expectedTotalBytes: number;
}) {
  const { reqId, modelId, expectedTotalBytes } = msg;
  let usedDevice: InferenceBackend = msg.device || "wasm";
  let usedDtype: QuantDtype = msg.dtype || "q4";

  if (
    activeRuntime &&
    activeRuntime.modelId === modelId &&
    activeRuntime.dtype === usedDtype &&
    activeRuntime.backend === usedDevice
  ) {
    post({
      type: "load_progress",
      reqId,
      progress: {
        phase: "ready",
        status: "ready",
        progress: 100,
        downloadPercent: 100,
        loadedBytes: 0,
        totalBytes: 0,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        elapsedMs: 0,
        filesDone: 0,
        filesTotal: 0,
        files: [],
        backend: activeRuntime.backend,
        dtype: activeRuntime.dtype,
        message: "Model already loaded in memory",
      } satisfies LocalModelLoadProgress,
    });
    post({
      type: "load_done",
      reqId,
      result: {
        modelId: activeRuntime.modelId,
        dtype: activeRuntime.dtype,
        backend: activeRuntime.backend,
        fellBackToWasm: false,
      },
    });
    return;
  }

  if (activeRuntime) {
    const prev = activeRuntime;
    activeRuntime = null;
    try {
      if (typeof prev.generator?.dispose === "function") {
        await prev.generator.dispose();
      }
    } catch {
      // Ignore dispose errors
    }
  }

  const startedAt = performance.now();
  let lastEmitAt = 0;
  let lastSampleAt = startedAt;
  let lastSampleBytes = 0;
  let smoothedSpeed = 0;
  let peakOverallProgress = 2;
  let peakDownloadPercent = 0;
  let inInitPhase = false;
  let lastMessage = "Loading browser inference engine…";
  let lastFile: string | undefined;
  let tickTimer: ReturnType<typeof setInterval> | null = null;

  const fileMap = new Map<string, InternalFileTracker>();

  const computeAggregate = () => {
    let loadedBytes = 0;
    let knownTotalBytes = 0;
    let filesDone = 0;
    let anyDownloading = false;
    for (const f of fileMap.values()) {
      loadedBytes += f.loadedBytes;
      knownTotalBytes += f.totalBytes;
      if (f.status === "done") filesDone += 1;
      if (f.status === "downloading") anyDownloading = true;
    }
    const filesTotal = fileMap.size;
    const totalBytes = Math.max(knownTotalBytes, expectedTotalBytes, loadedBytes);
    return { loadedBytes, totalBytes, filesDone, filesTotal, anyDownloading };
  };

  const emit = (
    phase: LocalModelLoadProgress["phase"],
    status: string,
    message: string,
    force = false
  ) => {
    const now = performance.now();
    if (!force && now - lastEmitAt < 80) return;
    lastEmitAt = now;
    lastMessage = message;

    const elapsedMs = Math.max(0, Math.round(now - startedAt));
    const { loadedBytes, totalBytes, filesDone, filesTotal, anyDownloading } =
      computeAggregate();

    const dtSec = (now - lastSampleAt) / 1000;
    if (dtSec >= 0.25 && loadedBytes >= lastSampleBytes) {
      const instantSpeed = (loadedBytes - lastSampleBytes) / dtSec;
      if (instantSpeed > 0) {
        smoothedSpeed =
          smoothedSpeed === 0 ? instantSpeed : smoothedSpeed * 0.65 + instantSpeed * 0.35;
      }
      lastSampleAt = now;
      lastSampleBytes = loadedBytes;
    }

    let rawDownloadPct = 0;
    if (phase === "ready" || phase === "initializing") {
      rawDownloadPct = 100;
    } else if (totalBytes > 0) {
      rawDownloadPct = Math.min(100, (loadedBytes / totalBytes) * 100);
      if (filesTotal > 0 && filesDone === filesTotal && !anyDownloading) {
        rawDownloadPct = 100;
      }
    } else if (filesTotal > 0) {
      rawDownloadPct = (filesDone / filesTotal) * 100;
    }

    peakDownloadPercent = Math.max(peakDownloadPercent, rawDownloadPct);
    const downloadPercent =
      phase === "ready" || phase === "initializing"
        ? 100
        : Math.min(100, Math.round(peakDownloadPercent));

    let targetProgress = peakOverallProgress;
    if (phase === "ready") {
      targetProgress = 100;
    } else if (phase === "initializing") {
      const initProgress = 88 + Math.min(10, 10 * (1 - Math.exp(-elapsedMs / 9000)));
      targetProgress = Math.max(peakOverallProgress, initProgress);
    } else if (phase === "downloading") {
      targetProgress = Math.max(4, Math.min(88, 3 + downloadPercent * 0.85));
    } else if (phase === "init") {
      targetProgress = Math.max(peakOverallProgress, 3);
    }

    if (phase !== "error") {
      peakOverallProgress = Math.max(peakOverallProgress, targetProgress);
    }

    const remainingBytes = Math.max(0, totalBytes - loadedBytes);
    const etaSeconds =
      phase === "downloading" && smoothedSpeed > 1024 && remainingBytes > 0
        ? Math.ceil(remainingBytes / smoothedSpeed)
        : phase === "ready"
          ? 0
          : null;

    post({
      type: "load_progress",
      reqId,
      progress: {
        phase,
        status,
        file: lastFile,
        progress: Math.round(peakOverallProgress),
        downloadPercent,
        loadedBytes,
        totalBytes,
        speedBytesPerSec: phase === "downloading" ? Math.round(smoothedSpeed) : 0,
        etaSeconds,
        elapsedMs,
        filesDone,
        filesTotal,
        files: buildFilesSnapshot(fileMap),
        backend: usedDevice,
        dtype: usedDtype,
        loaded: loadedBytes,
        total: totalBytes,
        message,
      } satisfies LocalModelLoadProgress,
    });
  };

  const stopTick = () => {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  };

  emit("init", "initiate", "Loading browser inference engine…", true);
  tickTimer = setInterval(() => {
    if (inInitPhase) {
      emit(
        "initializing",
        "initializing",
        `Initializing ${usedDevice.toUpperCase()} runtime & compiling model…`,
        true
      );
    } else {
      emit("downloading", "progress", lastMessage, true);
    }
  }, 450);

  try {
    const tf = await import("@huggingface/transformers");
    const { pipeline, env, TextStreamer, InterruptableStoppingCriteria } = tf;

    env.allowRemoteModels = true;
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    const canThread =
      Boolean((self as any).crossOriginIsolated) &&
      typeof SharedArrayBuffer !== "undefined";
    const wasmCfg = (env as any)?.backends?.onnx?.wasm;
    if (wasmCfg) {
      wasmCfg.numThreads = canThread
        ? Math.min(4, Math.max(1, (self as any).navigator?.hardwareConcurrency || 2))
        : 1;
    }

    const progressCallback = (info: any) => {
      const status = String(info?.status || "");
      const file = typeof info?.file === "string" ? info.file : undefined;
      if (file) lastFile = file;

      if (status === "initiate" && file) {
        if (!fileMap.has(file)) {
          fileMap.set(file, { file, status: "pending", loadedBytes: 0, totalBytes: 0 });
        }
        emit("downloading", status, `Preparing ${file}…`);
        return;
      }

      if (status === "download" && file) {
        const existing = fileMap.get(file) || {
          file,
          status: "downloading" as const,
          loadedBytes: 0,
          totalBytes: 0,
        };
        existing.status = "downloading";
        fileMap.set(file, existing);
        emit("downloading", status, `Downloading ${file}…`);
        return;
      }

      if (status === "progress" && file) {
        const existing = fileMap.get(file) || {
          file,
          status: "downloading" as const,
          loadedBytes: 0,
          totalBytes: 0,
        };
        existing.status = "downloading";
        const loaded = Number(info?.loaded);
        const total = Number(info?.total);
        if (Number.isFinite(loaded) && loaded >= 0) {
          existing.loadedBytes = Math.max(existing.loadedBytes, loaded);
        }
        if (Number.isFinite(total) && total > 0) {
          existing.totalBytes = Math.max(existing.totalBytes, total);
        } else if (
          typeof info?.progress === "number" &&
          info.progress > 0 &&
          existing.loadedBytes > 0 &&
          existing.totalBytes === 0
        ) {
          existing.totalBytes = Math.round(existing.loadedBytes / (info.progress / 100));
        }
        fileMap.set(file, existing);
        const sizeLabel =
          existing.totalBytes > 0
            ? ` (${formatShortBytes(existing.loadedBytes)} / ${formatShortBytes(existing.totalBytes)})`
            : existing.loadedBytes > 0
              ? ` (${formatShortBytes(existing.loadedBytes)})`
              : "";
        emit("downloading", status, `Downloading ${file}${sizeLabel}`);
        return;
      }

      if (status === "done" && file) {
        const existing = fileMap.get(file) || {
          file,
          status: "done" as const,
          loadedBytes: 0,
          totalBytes: 0,
        };
        existing.status = "done";
        if (existing.totalBytes > 0) {
          existing.loadedBytes = existing.totalBytes;
        }
        fileMap.set(file, existing);

        const agg = computeAggregate();
        if (agg.filesTotal > 0 && agg.filesDone >= agg.filesTotal && !agg.anyDownloading) {
          inInitPhase = true;
          emit(
            "initializing",
            "initializing",
            `All files cached. Initializing ${usedDevice.toUpperCase()} runtime…`,
            true
          );
        } else {
          emit("downloading", status, `Cached ${file}`, true);
        }
        return;
      }

      if (status === "ready") {
        inInitPhase = false;
        emit("ready", "ready", `Ready on ${usedDevice.toUpperCase()} (${usedDtype})`, true);
      }
    };

    const purgeModelCache = async () => {
      if (typeof caches === "undefined") return;
      try {
        const cache = await caches.open("transformers-cache");
        const keys = await cache.keys();
        const needle = `/${modelId}/`;
        const encoded = `/${encodeURIComponent(modelId)}/`;
        for (const req of keys) {
          if (req.url.includes(needle) || req.url.includes(encoded)) {
            await cache.delete(req);
          }
        }
      } catch {
        // Ignore cache cleanup errors
      }
    };

    const tryDevice = async (device: InferenceBackend, dtype: QuantDtype) => {
      return pipeline("text-generation", modelId, {
        dtype: dtype as any,
        device: device as any,
        progress_callback: progressCallback,
      });
    };

    const attempts: Array<{ device: InferenceBackend; dtype: QuantDtype; note: string }> = [
      { device: usedDevice, dtype: usedDtype, note: "" },
    ];
    if (usedDevice === "webgpu") {
      attempts.push({
        device: "wasm",
        dtype: usedDtype === "q4f16" ? "q4" : usedDtype,
        note: "WebGPU unavailable for this model — switching to WebAssembly…",
      });
      if (usedDtype === "q4f16" || usedDtype === "q4") {
        attempts.push({
          device: "wasm",
          dtype: "int8",
          note: "Retrying with 8-bit WASM quantization…",
        });
      }
    } else if (usedDtype === "q4f16") {
      attempts.push({
        device: "wasm",
        dtype: "q4",
        note: "Switching from q4f16 to q4 for CPU/WASM…",
      });
    }

    let fellBackToWasm = false;
    let generator: any = null;
    let lastError: any = null;

    for (let i = 0; i < attempts.length; i += 1) {
      const attempt = attempts[i];
      usedDevice = attempt.device;
      usedDtype = attempt.dtype;
      if (i > 0) {
        if (attempt.device === "wasm" && msg.device === "webgpu") {
          fellBackToWasm = true;
        }
        inInitPhase = false;
        emit("downloading", "initiate", attempt.note, true);
      }
      try {
        generator = await tryDevice(attempt.device, attempt.dtype);
        break;
      } catch (err: any) {
        lastError = err;
        const msgStr = String(err?.message || err || "").toLowerCase();
        // Recover from corrupted/partial browser cache entries or WASM cache failures
        const looksLikeCacheError =
          /protobuf|parse|invalid|corrupt|unexpected|eof|truncated|cache|quota|network|fetch|offset|bounds|arraybuffer|wasm/i.test(
            msgStr
          );
        if (looksLikeCacheError) {
          emit(
            "downloading",
            "initiate",
            "Cached model file looks incomplete — clearing cache and retrying…",
            true
          );
          if (/wasm/i.test(msgStr)) {
            (env as any).useWasmCache = false;
          }
          await purgeModelCache();
          fileMap.clear();
          peakDownloadPercent = 0;
          inInitPhase = false;
          try {
            generator = await tryDevice(attempt.device, attempt.dtype);
            break;
          } catch (retryErr: any) {
            lastError = retryErr;
          }
        }
      }
    }

    if (!generator) {
      throw lastError || new Error("Failed to initialize model on this device.");
    }

    activeRuntime = {
      modelId,
      dtype: usedDtype,
      backend: usedDevice,
      generator,
      TextStreamerCtor: TextStreamer,
      InterruptableStoppingCriteriaCtor: InterruptableStoppingCriteria,
    };
    inInitPhase = false;
    stopTick();
    emit("ready", "ready", `Loaded on ${usedDevice.toUpperCase()} (${usedDtype})`, true);
    post({
      type: "load_done",
      reqId,
      result: {
        modelId,
        dtype: usedDtype,
        backend: usedDevice,
        fellBackToWasm,
      },
    });
  } catch (err: any) {
    stopTick();
    const message = err?.message || String(err || "Failed to load model on device.");
    emit("error", "error", message, true);
    post({ type: "load_error", reqId, error: message });
  }
}

async function handleRun(msg: {
  reqId: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  maxNewTokens: number;
  temperature: number;
}) {
  const { reqId, messages, maxNewTokens, temperature } = msg;
  if (!activeRuntime) {
    post({ type: "run_error", reqId, error: "No on-device model is currently loaded." });
    return;
  }

  const runtime = activeRuntime;
  activeRunId = reqId;
  const startedAt = performance.now();
  let accumulated = "";
  let tokensGenerated = 0;
  let firstTokenAt: number | null = null;
  let lastProgressEmit = 0;
  let lastTokenEmit = 0;

  const isStopped = () => stopRequestedForRunId === reqId;

  const emitRunProgress = (phase: LocalRunProgress["phase"], force = false) => {
    const now = performance.now();
    if (!force && now - lastProgressEmit < 90) return;
    lastProgressEmit = now;
    const elapsedMs = Math.max(1, Math.round(now - startedAt));
    const genWindowMs = firstTokenAt ? Math.max(1, now - firstTokenAt) : elapsedMs;
    const tokensPerSecond =
      tokensGenerated > 0 ? Number(((tokensGenerated / genWindowMs) * 1000).toFixed(1)) : 0;
    const percent =
      phase === "done"
        ? 100
        : phase === "prefill"
          ? Math.min(18, Math.round(3 + 15 * (1 - Math.exp(-elapsedMs / 2500))))
          : Math.min(98, Math.max(18, Math.round(18 + (tokensGenerated / maxNewTokens) * 80)));

    post({
      type: "run_progress",
      reqId,
      progress: {
        phase,
        tokensGenerated,
        maxNewTokens,
        percent,
        tokensPerSecond,
        elapsedMs,
      } satisfies LocalRunProgress,
    });
  };

  const stoppingCriteria = runtime.InterruptableStoppingCriteriaCtor
    ? new runtime.InterruptableStoppingCriteriaCtor()
    : null;
  activeStoppingCriteria = stoppingCriteria;

  if (isStopped()) {
    stoppingCriteria?.interrupt?.();
    emitRunProgress("stopped", true);
    post({
      type: "run_done",
      reqId,
      result: {
        text: "",
        tokensGenerated: 0,
        latencyMs: 1,
        tokensPerSecond: 0,
        backend: runtime.backend,
        dtype: runtime.dtype,
        modelId: runtime.modelId,
        stopped: true,
      },
    });
    activeRunId = null;
    activeStoppingCriteria = null;
    stopRequestedForRunId = null;
    return;
  }

  emitRunProgress("prefill", true);
  const prefillTimer = setInterval(() => {
    if (firstTokenAt === null && !isStopped()) {
      emitRunProgress("prefill", true);
    }
  }, 320);

  const streamer = runtime.generator.tokenizer
    ? new runtime.TextStreamerCtor(runtime.generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (chunk: string) => {
          if (!chunk || isStopped()) return;
          accumulated += chunk;
          const now = performance.now();
          if (now - lastTokenEmit >= 65) {
            lastTokenEmit = now;
            post({ type: "run_token", reqId, partialText: accumulated, delta: chunk });
          }
        },
        token_callback_function: () => {
          if (isStopped()) {
            stoppingCriteria?.interrupt?.();
            return;
          }
          if (firstTokenAt === null) firstTokenAt = performance.now();
          tokensGenerated += 1;
          emitRunProgress("generating");
        },
      })
    : undefined;

  try {
    const hasChatTemplate = Boolean(runtime.generator.tokenizer?.chat_template);
    const promptInput = hasChatTemplate
      ? messages
      : messages
          .map((m) =>
            m.role === "system"
              ? `System: ${m.content}`
              : m.role === "assistant"
                ? `Assistant: ${m.content}`
                : `User: ${m.content}`
          )
          .join("\n\n") + "\n\nAssistant:";

    const genOutput = await runtime.generator(promptInput, {
      max_new_tokens: maxNewTokens,
      do_sample: temperature > 0.05,
      temperature: temperature > 0.05 ? temperature : undefined,
      top_p: 0.92,
      repetition_penalty: 1.08,
      return_full_text: false,
      ...(streamer ? { streamer } : {}),
      ...(stoppingCriteria ? { stopping_criteria: [stoppingCriteria] } : {}),
    });

    const wasStopped = Boolean(isStopped() || stoppingCriteria?.interrupted);
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

    let finalText = accumulated.trim();
    if (!finalText && !wasStopped && Array.isArray(genOutput) && genOutput[0]?.generated_text !== undefined) {
      const raw = genOutput[0].generated_text;
      if (typeof raw === "string") {
        finalText = raw.trim();
      } else if (Array.isArray(raw)) {
        const last = raw[raw.length - 1];
        if (last && typeof last.content === "string") {
          finalText = last.content.trim();
        }
      }
    }

    if (tokensGenerated === 0 && finalText) {
      tokensGenerated = Math.max(1, Math.round(finalText.split(/\s+/).length * 1.3));
    }

    const genWindowMs = firstTokenAt ? Math.max(1, performance.now() - firstTokenAt) : latencyMs;
    const tokensPerSecond = Number(((tokensGenerated / genWindowMs) * 1000).toFixed(1));
    emitRunProgress(wasStopped ? "stopped" : "done", true);

    post({
      type: "run_done",
      reqId,
      result: {
        text: wasStopped ? finalText : finalText || "(Model returned an empty completion.)",
        tokensGenerated,
        latencyMs,
        tokensPerSecond,
        backend: runtime.backend,
        dtype: runtime.dtype,
        modelId: runtime.modelId,
        stopped: wasStopped,
      },
    });
  } catch (err: any) {
    if (isStopped()) {
      emitRunProgress("stopped", true);
      post({
        type: "run_done",
        reqId,
        result: {
          text: accumulated.trim(),
          tokensGenerated,
          latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
          tokensPerSecond: 0,
          backend: runtime.backend,
          dtype: runtime.dtype,
          modelId: runtime.modelId,
          stopped: true,
        },
      });
    } else {
      post({ type: "run_error", reqId, error: err?.message || "On-device completion failed." });
    }
  } finally {
    clearInterval(prefillTimer);
    if (activeRunId === reqId) activeRunId = null;
    if (activeStoppingCriteria === stoppingCriteria) activeStoppingCriteria = null;
    if (stopRequestedForRunId === reqId) stopRequestedForRunId = null;
  }
}

(self as unknown as DedicatedWorkerGlobalScope).addEventListener("message", (event: MessageEvent) => {
  const data = event.data;
  if (!data || typeof data.type !== "string") return;

  if (data.type === "stop") {
    if (activeRunId) {
      stopRequestedForRunId = activeRunId;
    }
    try {
      activeStoppingCriteria?.interrupt?.();
    } catch {
      // Ignore interruption errors
    }
    return;
  }

  if (data.type === "load") {
    void handleLoad(data);
    return;
  }

  if (data.type === "unload") {
    void handleUnload(data.reqId);
    return;
  }

  if (data.type === "run") {
    void handleRun(data);
  }
});
