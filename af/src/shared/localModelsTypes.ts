export type FitTier = "optimal" | "good" | "tight" | "too_heavy";
export type QuantDtype = "q4f16" | "q4" | "int8" | "uint8" | "fp16" | "fp32";
export type LocalModelCategory = "tiny" | "general" | "coding" | "reasoning";
export type InferenceBackend = "webgpu" | "wasm";
export type DeviceTier = "high" | "mid" | "low";

export interface GpuInfo {
  vendor: string;
  architecture: string;
  device: string;
  description: string;
  isFallbackAdapter: boolean;
  shaderF16: boolean;
  maxBufferSizeMb: number;
  maxStorageBufferBindingSizeMb: number;
}

export interface DeviceHardwareProfile {
  detectedAt: string;
  platform: string;
  userAgent: string;
  isMobile: boolean;
  browserName: string;
  cpuCores: number;
  deviceMemoryGb: number | null;
  deviceMemoryCapped: boolean;
  estimatedRamGb: number;
  webgpuSupported: boolean;
  webgpuAdapterAvailable: boolean;
  gpu: GpuInfo | null;
  webglRenderer: string | null;
  wasmSupported: boolean;
  wasmSimd: boolean;
  wasmThreads: boolean;
  crossOriginIsolated: boolean;
  sharedArrayBuffer: boolean;
  cacheApiAvailable: boolean;
  storageQuotaMb: number | null;
  storageUsageMb: number | null;
  storageFreeMb: number | null;
  recommendedBackend: InferenceBackend;
  deviceTier: DeviceTier;
  summary: string;
  warnings: string[];
}

export interface CuratedLocalHfModel {
  id: string;
  name: string;
  author: string;
  paramsB: number;
  paramsLabel: string;
  category: LocalModelCategory;
  description: string;
  tags: string[];
  availableDtypes: QuantDtype[];
  sizeMbByDtype: Partial<Record<QuantDtype, number>>;
  contextLength: number;
  downloads?: number;
  likes?: number;
}

export interface LocalHfModelInfo extends CuratedLocalHfModel {
  liveMetadata: boolean;
  lastModified?: string;
  pipelineTag?: string;
  gated?: boolean;
  curated: boolean;
  hfUrl: string;
}

export interface LocalModelRecommendation {
  tier: FitTier;
  score: number;
  recommendedDtype: QuantDtype;
  estimatedDownloadMb: number;
  estimatedRamMb: number;
  recommendedBackend: InferenceBackend;
  fitsStorage: boolean;
  reason: string;
}

export type LocalLoadPhase = "init" | "downloading" | "initializing" | "ready" | "error";

export interface LocalFileProgress {
  file: string;
  status: "pending" | "downloading" | "done";
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface LocalModelLoadProgress {
  phase: LocalLoadPhase;
  status: string;
  file?: string;
  /** Unified monotonic progress (0–100) across download + runtime initialization */
  progress: number;
  /** Byte-accurate download progress (0–100) */
  downloadPercent: number;
  loadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  elapsedMs: number;
  filesDone: number;
  filesTotal: number;
  files: LocalFileProgress[];
  backend?: InferenceBackend;
  dtype?: QuantDtype;
  loaded?: number;
  total?: number;
  message?: string;
}

export interface LocalRunProgress {
  phase: "prefill" | "generating" | "done" | "stopped";
  tokensGenerated: number;
  maxNewTokens: number;
  percent: number;
  tokensPerSecond: number;
  elapsedMs: number;
}

export interface StoredLocalModel {
  id: string;
  name: string;
  author: string;
  paramsLabel: string;
  category: LocalModelCategory;
  dtype: QuantDtype;
  backend: InferenceBackend;
  downloadMb: number;
  downloadedAt: string;
}

export interface LocalCompletionResult {
  text: string;
  tokensGenerated: number;
  latencyMs: number;
  tokensPerSecond: number;
  backend: InferenceBackend;
  dtype: QuantDtype;
  modelId: string;
  stopped?: boolean;
}

/**
 * Verified transformers.js-compatible ONNX text-generation repositories on Hugging Face.
 * Fallback sizes reflect real ONNX blob totals inspected from Hugging Face Hub.
 */
export const VERIFIED_LOCAL_HF_MODELS: CuratedLocalHfModel[] = [
  {
    id: "HuggingFaceTB/SmolLM2-135M-Instruct",
    name: "SmolLM2 135M Instruct",
    author: "HuggingFaceTB",
    paramsB: 0.135,
    paramsLabel: "135M",
    category: "tiny",
    description: "Ultra-lightweight instruction model that runs smoothly on phones and low-RAM browsers.",
    tags: ["fast", "mobile", "chat", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4", "fp16"],
    sizeMbByDtype: { q4f16: 112, int8: 131, q4: 174, fp16: 258 },
    contextLength: 2048,
    downloads: 1147268,
    likes: 493,
  },
  {
    id: "onnx-community/LFM2.5-350M-ONNX",
    name: "LFM2.5 350M",
    author: "onnx-community",
    paramsB: 0.35,
    paramsLabel: "350M",
    category: "tiny",
    description: "Compact Liquid Foundation model optimized for low-latency on-device generation.",
    tags: ["compact", "fast", "mobile", "onnx"],
    availableDtypes: ["q4f16", "q4", "fp16"],
    sizeMbByDtype: { q4f16: 243, q4: 280, fp16: 692 },
    contextLength: 4096,
    downloads: 3379,
    likes: 5,
  },
  {
    id: "onnx-community/gemma-3-270m-it-ONNX",
    name: "Gemma 3 270M Instruct",
    author: "onnx-community",
    paramsB: 0.27,
    paramsLabel: "270M",
    category: "tiny",
    description: "Google's tiny instruction-tuned Gemma 3 checkpoint for fast local replies.",
    tags: ["gemma", "mobile", "fast", "onnx"],
    availableDtypes: ["q4f16", "q4", "fp16"],
    sizeMbByDtype: { q4f16: 260, q4: 308, fp16: 544 },
    contextLength: 8192,
    downloads: 5002,
    likes: 29,
  },
  {
    id: "HuggingFaceTB/SmolLM2-360M-Instruct",
    name: "SmolLM2 360M Instruct",
    author: "HuggingFaceTB",
    paramsB: 0.36,
    paramsLabel: "360M",
    category: "tiny",
    description: "Balanced pocket model offering better reasoning than 135M while staying quick.",
    tags: ["balanced", "mobile", "chat", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4", "fp16"],
    sizeMbByDtype: { q4f16: 260, int8: 348, q4: 370, fp16: 691 },
    contextLength: 2048,
    downloads: 240343,
    likes: 255,
  },
  {
    id: "onnx-community/Qwen2.5-0.5B-Instruct",
    name: "Qwen 2.5 0.5B Instruct",
    author: "onnx-community",
    paramsB: 0.5,
    paramsLabel: "0.5B",
    category: "general",
    description: "Popular multilingual half-billion instruction model with strong general quality.",
    tags: ["qwen", "multilingual", "general", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4", "fp16"],
    sizeMbByDtype: { q4f16: 461, int8: 488, q4: 750, fp16: 951 },
    contextLength: 4096,
    downloads: 66107,
    likes: 21,
  },
  {
    id: "onnx-community/Qwen2.5-Coder-0.5B-Instruct",
    name: "Qwen 2.5 Coder 0.5B",
    author: "onnx-community",
    paramsB: 0.5,
    paramsLabel: "0.5B",
    category: "coding",
    description: "Lightweight code completion and explanation model tuned for programming tasks.",
    tags: ["qwen", "coding", "fast", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4"],
    sizeMbByDtype: { q4f16: 529, int8: 610, q4: 822 },
    contextLength: 4096,
    downloads: 4552,
    likes: 9,
  },
  {
    id: "onnx-community/Qwen3-0.6B-ONNX",
    name: "Qwen 3 0.6B",
    author: "onnx-community",
    paramsB: 0.6,
    paramsLabel: "0.6B",
    category: "reasoning",
    description: "Modern Qwen 3 small model with compact reasoning and instruction capabilities.",
    tags: ["qwen3", "reasoning", "compact", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4"],
    sizeMbByDtype: { q4f16: 543, int8: 589, q4: 877 },
    contextLength: 8192,
    downloads: 21088,
    likes: 47,
  },
  {
    id: "onnx-community/gemma-3-1b-it-ONNX",
    name: "Gemma 3 1B Instruct",
    author: "onnx-community",
    paramsB: 1.0,
    paramsLabel: "1B",
    category: "general",
    description: "Capable 1B instruction model with strong writing and summarization on laptops & WebGPU.",
    tags: ["gemma", "general", "writing", "onnx"],
    availableDtypes: ["q4f16", "q4", "int8"],
    sizeMbByDtype: { q4f16: 728, q4: 820, int8: 955 },
    contextLength: 8192,
    downloads: 10452,
    likes: 28,
  },
  {
    id: "onnx-community/Llama-3.2-1B-Instruct-ONNX",
    name: "Llama 3.2 1B Instruct",
    author: "onnx-community",
    paramsB: 1.0,
    paramsLabel: "1B",
    category: "general",
    description: "Meta's compact 1B instruction model, great everyday assistant on 4 GB+ RAM devices.",
    tags: ["llama", "general", "chat", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4"],
    sizeMbByDtype: { q4f16: 1039, int8: 1179, q4: 1614 },
    contextLength: 4096,
    downloads: 4271,
    likes: 31,
  },
  {
    id: "HuggingFaceTB/SmolLM2-1.7B-Instruct",
    name: "SmolLM2 1.7B Instruct",
    author: "HuggingFaceTB",
    paramsB: 1.7,
    paramsLabel: "1.7B",
    category: "general",
    description: "Strongest SmolLM2 release for desktop browsers and WebGPU-capable devices.",
    tags: ["general", "desktop", "chat", "onnx"],
    availableDtypes: ["q4f16", "q4", "int8"],
    sizeMbByDtype: { q4f16: 1057, q4: 1347, int8: 1635 },
    contextLength: 4096,
    downloads: 225064,
    likes: 783,
  },
  {
    id: "onnx-community/Qwen2.5-1.5B-Instruct",
    name: "Qwen 2.5 1.5B Instruct",
    author: "onnx-community",
    paramsB: 1.5,
    paramsLabel: "1.5B",
    category: "general",
    description: "Well-rounded 1.5B multilingual model with reliable formatting and instruction following.",
    tags: ["qwen", "general", "multilingual", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4"],
    sizeMbByDtype: { q4f16: 1165, int8: 1506, q4: 1705 },
    contextLength: 4096,
    downloads: 11056,
    likes: 6,
  },
  {
    id: "onnx-community/Qwen2.5-Coder-1.5B-Instruct",
    name: "Qwen 2.5 Coder 1.5B",
    author: "onnx-community",
    paramsB: 1.5,
    paramsLabel: "1.5B",
    category: "coding",
    description: "Strong local coding specialist for debugging, snippets, and refactors on desktop GPUs.",
    tags: ["qwen", "coding", "desktop", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4"],
    sizeMbByDtype: { q4f16: 1282, int8: 1712, q4: 1827 },
    contextLength: 4096,
    downloads: 1479,
    likes: 6,
  },
  {
    id: "onnx-community/DeepSeek-R1-Distill-Qwen-1.5B-ONNX",
    name: "DeepSeek R1 Distill 1.5B",
    author: "onnx-community",
    paramsB: 1.5,
    paramsLabel: "1.5B",
    category: "reasoning",
    description: "Step-by-step chain-of-thought reasoning distilled from DeepSeek R1 into a 1.5B model.",
    tags: ["deepseek", "reasoning", "cot", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4"],
    sizeMbByDtype: { q4f16: 1306, int8: 1760, q4: 1875 },
    contextLength: 4096,
    downloads: 1865,
    likes: 62,
  },
  {
    id: "onnx-community/Qwen3-1.7B-ONNX",
    name: "Qwen 3 1.7B",
    author: "onnx-community",
    paramsB: 1.7,
    paramsLabel: "1.7B",
    category: "reasoning",
    description: "High-efficiency Qwen 3 reasoning and chat model best suited for WebGPU desktops.",
    tags: ["qwen3", "reasoning", "desktop", "onnx"],
    availableDtypes: ["q4f16", "int8", "q4"],
    sizeMbByDtype: { q4f16: 1360, int8: 1662, q4: 2048 },
    contextLength: 8192,
    downloads: 5393,
    likes: 7,
  },
  {
    id: "onnx-community/Qwen3-4B-ONNX",
    name: "Qwen 3 4B",
    author: "onnx-community",
    paramsB: 4.0,
    paramsLabel: "4B",
    category: "reasoning",
    description: "Heavyweight 4B model requiring strong WebGPU hardware and substantial browser memory.",
    tags: ["qwen3", "heavy", "desktop", "onnx"],
    availableDtypes: ["q4f16", "fp16"],
    sizeMbByDtype: { q4f16: 2702, fp16: 7683 },
    contextLength: 8192,
    downloads: 1507,
    likes: 7,
  },
];

export const DTYPE_LABELS: Record<QuantDtype, string> = {
  q4f16: "4-bit FP16",
  q4: "4-bit INT4",
  int8: "8-bit INT8",
  uint8: "8-bit UINT8",
  fp16: "16-bit FP16",
  fp32: "32-bit FP32",
};

export function pickBestQuantization(
  model: Pick<CuratedLocalHfModel, "availableDtypes" | "sizeMbByDtype" | "paramsB">,
  hardware: DeviceHardwareProfile
): { dtype: QuantDtype; backend: InferenceBackend; estimatedDownloadMb: number } {
  const available = model.availableDtypes.length ? model.availableDtypes : (["q4"] as QuantDtype[]);
  const useWebGpu = hardware.recommendedBackend === "webgpu" && hardware.webgpuAdapterAvailable;
  const hasF16 = Boolean(hardware.gpu?.shaderF16);

  const preferenceOrder: QuantDtype[] = useWebGpu
    ? hasF16
      ? ["q4f16", "q4", "int8", "uint8", "fp16", "fp32"]
      : ["q4", "int8", "uint8", "q4f16", "fp16", "fp32"]
    : hardware.wasmSimd
      ? ["q4", "int8", "uint8", "q4f16", "fp32", "fp16"]
      : ["q4", "int8", "uint8", "fp32", "q4f16", "fp16"];

  const chosen = preferenceOrder.find((d) => available.includes(d)) || available[0];
  const backend: InferenceBackend = useWebGpu ? "webgpu" : "wasm";

  const knownSize = model.sizeMbByDtype[chosen];
  let estimatedDownloadMb = knownSize ?? 0;
  if (!estimatedDownloadMb) {
    const bytesPerParam: Record<QuantDtype, number> = {
      q4f16: 0.65,
      q4: 0.72,
      int8: 1.05,
      uint8: 1.05,
      fp16: 2.05,
      fp32: 4.05,
    };
    estimatedDownloadMb = Math.max(80, Math.round(model.paramsB * 1000 * bytesPerParam[chosen]));
  }

  return { dtype: chosen, backend, estimatedDownloadMb };
}

export function scoreModelForHardware(
  model: Pick<CuratedLocalHfModel, "availableDtypes" | "sizeMbByDtype" | "paramsB" | "category">,
  hardware: DeviceHardwareProfile
): LocalModelRecommendation {
  const { dtype, backend, estimatedDownloadMb } = pickBestQuantization(model, hardware);

  // Browser runtime overhead + KV cache multiplier over quantized weights
  const ramMultiplier = backend === "webgpu" ? 1.55 : 1.75;
  const estimatedRamMb = Math.round(estimatedDownloadMb * ramMultiplier + 180);

  // Safe browser tab memory budget relative to device RAM
  const totalRamMb = hardware.estimatedRamGb * 1024;
  const safeBudgetRatio = hardware.isMobile ? 0.24 : backend === "webgpu" ? 0.42 : 0.32;
  const maxSafeRamMb = totalRamMb * safeBudgetRatio;
  const gpuLimitMb =
    backend === "webgpu" && hardware.gpu?.maxBufferSizeMb
      ? hardware.gpu.maxBufferSizeMb * 0.85
      : Infinity;

  const fitsStorage =
    hardware.storageFreeMb === null || hardware.storageFreeMb >= estimatedDownloadMb + 120;

  let tier: FitTier = "good";
  let score = 70;
  let reason = "";

  const ramRatio = estimatedRamMb / Math.max(512, maxSafeRamMb);

  if (estimatedDownloadMb > gpuLimitMb || ramRatio > 1.35) {
    tier = "too_heavy";
    score = Math.max(5, Math.round(35 - (ramRatio - 1.35) * 20));
    reason =
      estimatedDownloadMb > gpuLimitMb
        ? `Weights (${formatMb(estimatedDownloadMb)}) exceed WebGPU buffer limit (${formatMb(gpuLimitMb)}).`
        : `Estimated memory (${formatMb(estimatedRamMb)}) exceeds this device's safe browser budget.`;
  } else if (ramRatio > 0.92 || (!fitsStorage && hardware.storageFreeMb !== null)) {
    tier = "tight";
    score = Math.max(36, Math.round(58 - (ramRatio - 0.9) * 35));
    reason = !fitsStorage
      ? `Low free browser storage (${formatMb(hardware.storageFreeMb || 0)} left vs ${formatMb(estimatedDownloadMb)} download).`
      : `Close to memory limit (${formatMb(estimatedRamMb)} est. RAM); expect slower loading.`;
  } else if (ramRatio <= 0.62 && (backend === "webgpu" || model.paramsB <= 0.6)) {
    tier = "optimal";
    // Reward higher capability models that still comfortably fit
    const capabilityBonus = Math.min(20, Math.round(model.paramsB * 12));
    const gpuBonus = backend === "webgpu" ? 8 : 0;
    score = Math.min(99, 72 + capabilityBonus + gpuBonus);
    reason =
      backend === "webgpu"
        ? `Great match for WebGPU${hardware.gpu?.shaderF16 ? " + FP16" : ""} (${formatMb(estimatedDownloadMb)} download).`
        : `Fast on CPU/WASM (${formatMb(estimatedDownloadMb)} download, comfortable RAM headroom).`;
  } else {
    tier = "good";
    const capabilityBonus = Math.min(16, Math.round(model.paramsB * 8));
    score = Math.min(84, 62 + capabilityBonus);
    reason =
      backend === "webgpu"
        ? `Runs smoothly on WebGPU with ~${formatMb(estimatedRamMb)} memory.`
        : `Workable on WASM (${hardware.cpuCores} cores); smaller models respond faster.`;
  }

  // Slight penalty if running 1.5B+ on CPU-only
  if (backend === "wasm" && model.paramsB >= 1.4 && tier !== "too_heavy") {
    score = Math.max(25, score - 14);
    reason = `Runs on CPU/WASM, so token generation will be slower than WebGPU (${formatMb(estimatedDownloadMb)}).`;
  }

  return {
    tier,
    score,
    recommendedDtype: dtype,
    estimatedDownloadMb,
    estimatedRamMb,
    recommendedBackend: backend,
    fitsStorage,
    reason,
  };
}

export function formatMb(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) return "—";
  if (mb >= 1024) return `${(mb / 1024).toFixed(mb >= 10240 ? 0 : 1)} GB`;
  return `${Math.round(mb)} MB`;
}

export function formatCompactCount(n?: number): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(n));
}

export function makeLocalCatalogModelId(repoId: string): string {
  return `local:${repoId}`;
}

export function stripLocalCatalogPrefix(modelId: string): string {
  return modelId.startsWith("local:") ? modelId.slice("local:".length) : modelId;
}
