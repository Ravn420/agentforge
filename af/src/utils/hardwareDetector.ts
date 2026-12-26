import type {
  DeviceHardwareProfile,
  DeviceTier,
  GpuInfo,
  InferenceBackend,
} from "../shared/localModelsTypes";

const WASM_SIMD_TEST_BYTES = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1,
  8, 0, 65, 0, 253, 15, 253, 98, 11,
]);

function detectBrowserName(ua: string): string {
  if (/Edg\//i.test(ua)) return "Edge";
  if (/OPR\//i.test(ua)) return "Opera";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  return "Browser";
}

function detectWebGlRenderer(): string | null {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl2") as WebGL2RenderingContext | null) ||
      (canvas.getContext("webgl") as WebGLRenderingContext | null);
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof renderer === "string" && renderer.trim()) return renderer.trim();
    }
    const basic = gl.getParameter(gl.RENDERER);
    return typeof basic === "string" && basic.trim() ? basic.trim() : null;
  } catch {
    return null;
  }
}

async function probeWebGpu(): Promise<{ supported: boolean; gpu: GpuInfo | null }> {
  const nav = navigator as Navigator & {
    gpu?: {
      requestAdapter?: (opts?: { powerPreference?: string }) => Promise<any>;
    };
  };
  if (!nav.gpu || typeof nav.gpu.requestAdapter !== "function") {
    return { supported: false, gpu: null };
  }
  try {
    const adapter =
      (await nav.gpu.requestAdapter({ powerPreference: "high-performance" })) ||
      (await nav.gpu.requestAdapter());
    if (!adapter) {
      return { supported: true, gpu: null };
    }
    let info: any = null;
    if (adapter.info) {
      info = adapter.info;
    } else if (typeof adapter.requestAdapterInfo === "function") {
      try {
        info = await adapter.requestAdapterInfo();
      } catch {
        info = null;
      }
    }
    const shaderF16 = Boolean(adapter.features?.has?.("shader-f16"));
    const maxBufferSize = Number(adapter.limits?.maxBufferSize || 0);
    const maxStorageBufferBindingSize = Number(
      adapter.limits?.maxStorageBufferBindingSize || 0
    );
    const isFallbackAdapter = Boolean(adapter.isFallbackAdapter);

    return {
      supported: true,
      gpu: {
        vendor: String(info?.vendor || "").trim(),
        architecture: String(info?.architecture || "").trim(),
        device: String(info?.device || "").trim(),
        description: String(info?.description || "").trim(),
        isFallbackAdapter,
        shaderF16,
        maxBufferSizeMb: maxBufferSize > 0 ? Math.round(maxBufferSize / (1024 * 1024)) : 0,
        maxStorageBufferBindingSizeMb:
          maxStorageBufferBindingSize > 0
            ? Math.round(maxStorageBufferBindingSize / (1024 * 1024))
            : 0,
      },
    };
  } catch {
    return { supported: true, gpu: null };
  }
}

export async function detectDeviceHardware(): Promise<DeviceHardwareProfile> {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const platform =
    typeof navigator !== "undefined"
      ? (navigator as any).userAgentData?.platform || navigator.platform || "Unknown"
      : "Unknown";
  const isMobile =
    /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
    Boolean((navigator as any).userAgentData?.mobile);
  const browserName = detectBrowserName(ua);

  const cpuCores =
    typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? Math.max(1, navigator.hardwareConcurrency)
      : 2;

  const rawDeviceMemory =
    typeof navigator !== "undefined" && typeof (navigator as any).deviceMemory === "number"
      ? Number((navigator as any).deviceMemory)
      : null;

  // Chromium caps navigator.deviceMemory at 8 GB for privacy
  const deviceMemoryCapped = rawDeviceMemory !== null && rawDeviceMemory >= 8;
  const estimatedRamGb =
    rawDeviceMemory !== null
      ? rawDeviceMemory
      : isMobile
        ? 4
        : cpuCores >= 8
          ? 8
          : 4;

  const wasmSupported = typeof WebAssembly === "object" && typeof WebAssembly.validate === "function";
  let wasmSimd = false;
  if (wasmSupported) {
    try {
      wasmSimd = WebAssembly.validate(WASM_SIMD_TEST_BYTES);
    } catch {
      wasmSimd = false;
    }
  }

  const crossOriginIsolated =
    typeof window !== "undefined" ? Boolean(window.crossOriginIsolated) : false;
  const sharedArrayBuffer = typeof SharedArrayBuffer !== "undefined";
  const wasmThreads = wasmSupported && crossOriginIsolated && sharedArrayBuffer;

  const cacheApiAvailable = typeof caches !== "undefined";

  let storageQuotaMb: number | null = null;
  let storageUsageMb: number | null = null;
  let storageFreeMb: number | null = null;
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === "number") {
        storageQuotaMb = Math.round(est.quota / (1024 * 1024));
      }
      if (typeof est.usage === "number") {
        storageUsageMb = Math.round(est.usage / (1024 * 1024));
      }
      if (storageQuotaMb !== null && storageUsageMb !== null) {
        storageFreeMb = Math.max(0, storageQuotaMb - storageUsageMb);
      }
    } catch {
      // Storage estimate unavailable in some private modes
    }
  }

  const { supported: webgpuSupported, gpu } = await probeWebGpu();
  const webgpuAdapterAvailable = Boolean(gpu && !gpu.isFallbackAdapter);
  const webglRenderer = detectWebGlRenderer();

  const warnings: string[] = [];
  if (!webgpuSupported) {
    warnings.push("WebGPU is not available in this browser; models will run on CPU via WebAssembly.");
  } else if (!webgpuAdapterAvailable) {
    warnings.push("WebGPU detected, but only a software or unavailable adapter responded; using WebAssembly fallback.");
  } else if (!gpu?.shaderF16) {
    warnings.push("GPU adapter does not advertise shader-f16; using INT4/INT8 quantization instead of q4f16.");
  }
  if (!wasmThreads) {
    warnings.push("Cross-origin isolation is off, so WebAssembly runs single-threaded (WebGPU is much faster if available).");
  }
  if (storageFreeMb !== null && storageFreeMb < 700) {
    warnings.push(`Limited free browser storage (${storageFreeMb} MB). Prefer models under 400 MB.`);
  }
  if (deviceMemoryCapped) {
    warnings.push("Browser caps reported RAM at 8 GB for privacy; actual system RAM may be higher.");
  }
  if (rawDeviceMemory === null) {
    warnings.push("Browser does not expose RAM size (deviceMemory); using a conservative estimate.");
  }

  const recommendedBackend: InferenceBackend = webgpuAdapterAvailable ? "webgpu" : "wasm";

  let deviceTier: DeviceTier = "mid";
  if (webgpuAdapterAvailable && !isMobile && estimatedRamGb >= 8 && cpuCores >= 4) {
    deviceTier = "high";
  } else if (
    webgpuAdapterAvailable &&
    (estimatedRamGb >= 6 || gpu?.shaderF16)
  ) {
    deviceTier = "mid";
  } else if (!webgpuAdapterAvailable && (isMobile || estimatedRamGb <= 4 || cpuCores <= 4)) {
    deviceTier = "low";
  }

  const tierLabel =
    deviceTier === "high"
      ? "High-capacity browser"
      : deviceTier === "mid"
        ? "Mid-range browser"
        : "Lightweight browser";
  const accelLabel = webgpuAdapterAvailable
    ? gpu?.shaderF16
      ? "WebGPU + FP16"
      : "WebGPU"
    : wasmSimd
      ? "WASM SIMD"
      : "WASM";

  const summary = `${tierLabel} · ${accelLabel} · ${cpuCores} cores · ${
    rawDeviceMemory !== null
      ? `${rawDeviceMemory} GB${deviceMemoryCapped ? "+" : ""} RAM`
      : `~${estimatedRamGb} GB est. RAM`
  }`;

  return {
    detectedAt: new Date().toISOString(),
    platform,
    userAgent: ua,
    isMobile,
    browserName,
    cpuCores,
    deviceMemoryGb: rawDeviceMemory,
    deviceMemoryCapped,
    estimatedRamGb,
    webgpuSupported,
    webgpuAdapterAvailable,
    gpu,
    webglRenderer,
    wasmSupported,
    wasmSimd,
    wasmThreads,
    crossOriginIsolated,
    sharedArrayBuffer,
    cacheApiAvailable,
    storageQuotaMb,
    storageUsageMb,
    storageFreeMb,
    recommendedBackend,
    deviceTier,
    summary,
    warnings,
  };
}
