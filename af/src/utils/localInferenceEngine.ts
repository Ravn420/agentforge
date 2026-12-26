import type {
  InferenceBackend,
  LocalCompletionResult,
  LocalModelLoadProgress,
  LocalRunProgress,
  QuantDtype,
} from "../shared/localModelsTypes";

const TRANSFORMERS_CACHE_NAME = "transformers-cache";
const MAX_LOCAL_HISTORY_MESSAGES = 8;
const MAX_LOCAL_CONTEXT_CHARS = 3200;

interface LoadedModelMeta {
  modelId: string;
  dtype: QuantDtype;
  backend: InferenceBackend;
}

interface PendingLoad {
  resolve: (res: LoadedModelMeta & { fellBackToWasm: boolean }) => void;
  reject: (err: Error) => void;
  onProgress?: (progress: LocalModelLoadProgress) => void;
}

interface PendingRun {
  resolve: (res: LocalCompletionResult) => void;
  reject: (err: Error) => void;
  onToken?: (partialText: string, delta: string) => void;
  onRunProgress?: (progress: LocalRunProgress) => void;
  lastPartial: string;
}

let worker: Worker | null = null;
let activeMeta: LoadedModelMeta | null = null;
let reqCounter = 0;

const pendingLoads = new Map<string, PendingLoad>();
const pendingRuns = new Map<string, PendingRun>();
const pendingUnloads = new Map<string, () => void>();

function nextReqId(prefix: string): string {
  reqCounter += 1;
  return `${prefix}_${reqCounter}_${Date.now()}`;
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./localInference.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.addEventListener("message", (event: MessageEvent) => {
    const data = event.data;
    if (!data || typeof data.type !== "string") return;

    const reqId = String(data.reqId || "");

    if (data.type === "load_progress") {
      pendingLoads.get(reqId)?.onProgress?.(data.progress);
      return;
    }

    if (data.type === "load_done") {
      const pending = pendingLoads.get(reqId);
      pendingLoads.delete(reqId);
      if (data.result) {
        activeMeta = {
          modelId: data.result.modelId,
          dtype: data.result.dtype,
          backend: data.result.backend,
        };
      }
      pending?.resolve(data.result);
      return;
    }

    if (data.type === "load_error") {
      const pending = pendingLoads.get(reqId);
      pendingLoads.delete(reqId);
      pending?.reject(new Error(data.error || "Failed to load on-device model."));
      return;
    }

    if (data.type === "unloaded") {
      const done = pendingUnloads.get(reqId);
      pendingUnloads.delete(reqId);
      activeMeta = null;
      done?.();
      return;
    }

    if (data.type === "run_progress") {
      pendingRuns.get(reqId)?.onRunProgress?.(data.progress);
      return;
    }

    if (data.type === "run_token") {
      const pending = pendingRuns.get(reqId);
      if (pending) {
        pending.lastPartial = String(data.partialText || "");
        pending.onToken?.(pending.lastPartial, String(data.delta || ""));
      }
      return;
    }

    if (data.type === "run_done") {
      const pending = pendingRuns.get(reqId);
      pendingRuns.delete(reqId);
      pending?.resolve(data.result);
      return;
    }

    if (data.type === "run_error") {
      const pending = pendingRuns.get(reqId);
      pendingRuns.delete(reqId);
      pending?.reject(new Error(data.error || "On-device completion failed."));
    }
  });

  worker.addEventListener("error", (err) => {
    const message =
      err?.message ||
      (err?.filename ? `Worker load error (${err.filename})` : "") ||
      "On-device inference worker failed to start.";
    for (const [, p] of pendingLoads) p.reject(new Error(message));
    pendingLoads.clear();
    for (const [, p] of pendingRuns) p.reject(new Error(message));
    pendingRuns.clear();
    for (const [, done] of pendingUnloads) done();
    pendingUnloads.clear();
    worker?.terminate();
    worker = null;
    activeMeta = null;
  });

  return worker;
}

function trimLocalMessages(
  messages: Array<{ role: string; content: string }>,
  systemPrompt?: string
): Array<{ role: "system" | "user" | "assistant"; content: string }> {
  const cleanSystem = typeof systemPrompt === "string" ? systemPrompt.trim() : "";
  const nonSystem: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const m of messages) {
    const content = String(m.content || "").trim();
    if (!content) continue;
    if (m.role === "system") continue;
    nonSystem.push({
      role: m.role === "assistant" || m.role === "agent" ? "assistant" : "user",
      content,
    });
  }

  // Keep most recent messages within budget so on-device prefill stays fast
  const selected: Array<{ role: "user" | "assistant"; content: string }> = [];
  let charTotal = cleanSystem.length;
  for (let i = nonSystem.length - 1; i >= 0; i -= 1) {
    const msg = nonSystem[i];
    if (selected.length >= MAX_LOCAL_HISTORY_MESSAGES) break;
    if (selected.length > 0 && charTotal + msg.content.length > MAX_LOCAL_CONTEXT_CHARS) {
      break;
    }
    const cappedContent =
      selected.length === 0 && msg.content.length > MAX_LOCAL_CONTEXT_CHARS
        ? msg.content.slice(0, MAX_LOCAL_CONTEXT_CHARS)
        : msg.content;
    selected.unshift({ role: msg.role, content: cappedContent });
    charTotal += cappedContent.length;
  }

  const normalized: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
  if (cleanSystem) {
    normalized.push({ role: "system", content: cleanSystem });
  }
  return [...normalized, ...selected];
}

export function getLoadedLocalModel(): LoadedModelMeta | null {
  return activeMeta ? { ...activeMeta } : null;
}

export function stopLocalCompletion(): void {
  if (!worker) return;
  worker.postMessage({ type: "stop" });
}

export async function unloadLocalModel(): Promise<void> {
  if (!worker || !activeMeta) {
    activeMeta = null;
    return;
  }
  const reqId = nextReqId("unload");
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      pendingUnloads.delete(reqId);
      activeMeta = null;
      resolve();
    }, 3000);
    pendingUnloads.set(reqId, () => {
      clearTimeout(timeout);
      resolve();
    });
    worker?.postMessage({ type: "unload", reqId });
  });
}

export async function loadLocalModel(
  modelId: string,
  options: {
    dtype?: QuantDtype;
    device?: InferenceBackend;
    expectedTotalBytes?: number;
    onProgress?: (progress: LocalModelLoadProgress) => void;
  } = {}
): Promise<LoadedModelMeta & { fellBackToWasm: boolean }> {
  const targetDtype: QuantDtype = options.dtype || "q4";
  const targetDevice: InferenceBackend = options.device || "wasm";
  const expectedTotalBytes = Math.max(0, Number(options.expectedTotalBytes || 0));

  if (
    activeMeta &&
    activeMeta.modelId === modelId &&
    activeMeta.dtype === targetDtype &&
    activeMeta.backend === targetDevice
  ) {
    options.onProgress?.({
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
      backend: activeMeta.backend,
      dtype: activeMeta.dtype,
      message: "Model already loaded in memory",
    });
    return { ...activeMeta, fellBackToWasm: false };
  }

  const w = getWorker();
  const reqId = nextReqId("load");

  return new Promise((resolve, reject) => {
    pendingLoads.set(reqId, { resolve, reject, onProgress: options.onProgress });
    w.postMessage({
      type: "load",
      reqId,
      modelId,
      dtype: targetDtype,
      device: targetDevice,
      expectedTotalBytes,
    });
  });
}

export async function runLocalCompletion(params: {
  messages: Array<{ role: string; content: string }>;
  systemPrompt?: string;
  maxNewTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  onToken?: (partialText: string, delta: string) => void;
  onRunProgress?: (progress: LocalRunProgress) => void;
}): Promise<LocalCompletionResult> {
  if (!activeMeta) {
    throw new Error("No on-device model is currently loaded.");
  }

  const normalizedMessages = trimLocalMessages(params.messages, params.systemPrompt);
  if (normalizedMessages.length === 0) {
    throw new Error("Enter a prompt before running completion.");
  }

  const maxNewTokens = Math.min(Math.max(Math.round(params.maxNewTokens ?? 256), 16), 1024);
  const temperature = Math.min(Math.max(Number(params.temperature ?? 0.7), 0), 1.5);

  if (params.signal?.aborted) {
    return {
      text: "",
      tokensGenerated: 0,
      latencyMs: 1,
      tokensPerSecond: 0,
      backend: activeMeta.backend,
      dtype: activeMeta.dtype,
      modelId: activeMeta.modelId,
      stopped: true,
    };
  }

  const w = getWorker();
  const reqId = nextReqId("run");

  return new Promise<LocalCompletionResult>((resolve, reject) => {
    const onAbort = () => {
      w.postMessage({ type: "stop" });
    };
    if (params.signal) {
      params.signal.addEventListener("abort", onAbort, { once: true });
    }

    pendingRuns.set(reqId, {
      resolve: (res) => {
        if (params.signal) params.signal.removeEventListener("abort", onAbort);
        resolve(res);
      },
      reject: (err) => {
        if (params.signal) params.signal.removeEventListener("abort", onAbort);
        reject(err);
      },
      onToken: params.onToken,
      onRunProgress: params.onRunProgress,
      lastPartial: "",
    });

    w.postMessage({
      type: "run",
      reqId,
      messages: normalizedMessages,
      maxNewTokens,
      temperature,
    });
  });
}

export async function isModelCachedInBrowser(modelId: string): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    const needle = `/${modelId}/`;
    const encodedNeedle = `/${encodeURIComponent(modelId)}/`;
    // Only report cached when an actual ONNX model weight file is present (not just config.json)
    return keys.some((req) => {
      const url = req.url;
      const matchesRepo = url.includes(needle) || url.includes(encodedNeedle);
      return matchesRepo && url.toLowerCase().includes(".onnx");
    });
  } catch {
    return false;
  }
}

export async function deleteLocalModelCache(modelId: string): Promise<number> {
  if (activeMeta?.modelId === modelId) {
    await unloadLocalModel();
  }
  if (typeof caches === "undefined") return 0;
  try {
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    const needle = `/${modelId}/`;
    const encodedNeedle = `/${encodeURIComponent(modelId)}/`;
    let removed = 0;
    for (const req of keys) {
      if (req.url.includes(needle) || req.url.includes(encodedNeedle)) {
        const ok = await cache.delete(req);
        if (ok) removed += 1;
      }
    }
    return removed;
  } catch {
    return 0;
  }
}
