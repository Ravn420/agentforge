import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../api";
import { StatusBar, SubHeader } from "../components/CommonUI";
import {
  DTYPE_LABELS,
  formatCompactCount,
  formatMb,
  makeLocalCatalogModelId,
  scoreModelForHardware,
  type DeviceHardwareProfile,
  type FitTier,
  type LocalHfModelInfo,
  type LocalModelLoadProgress,
  type LocalRunProgress,
  type StoredLocalModel,
} from "../shared/localModelsTypes";
import {
  LocalLoadProgressCard,
  LocalRunProgressBar,
} from "../components/LocalModelProgressBar";
import {
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";
import { detectDeviceHardware } from "../utils/hardwareDetector";
import {
  deleteLocalModelCache,
  getLoadedLocalModel,
  isModelCachedInBrowser,
  loadLocalModel,
  runLocalCompletion,
  stopLocalCompletion,
  unloadLocalModel,
} from "../utils/localInferenceEngine";

export interface LocalModelsDrawerProps {
  onClose: () => void;
  onOpenSidebar: () => void;
  storedModels: StoredLocalModel[];
  onStoredModelsChange: (next: StoredLocalModel[]) => void;
  loadedModelId: string | null;
  onLoadedModelChange: (modelId: string | null) => void;
  onUseInChat: (model: StoredLocalModel) => void;
  modelSystemPrompts: ModelSystemPromptMap;
  notify: (msg: string) => void;
}

type FilterTab = "recommended" | "all" | "downloaded" | "tiny" | "coding" | "reasoning" | "general";

const FIT_BADGE_STYLES: Record<FitTier, { label: string; className: string }> = {
  optimal: {
    label: "Optimal",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  good: {
    label: "Good fit",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  tight: {
    label: "Tight",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  too_heavy: {
    label: "Too heavy",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

export const LocalModelsDrawer: React.FC<LocalModelsDrawerProps> = ({
  onClose,
  onOpenSidebar,
  storedModels,
  onStoredModelsChange,
  loadedModelId,
  onLoadedModelChange,
  onUseInChat,
  modelSystemPrompts,
  notify,
}) => {
  const [hardware, setHardware] = useState<DeviceHardwareProfile | null>(null);
  const [scanningHardware, setScanningHardware] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const [models, setModels] = useState<LocalHfModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [hubWarning, setHubWarning] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState(0);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("recommended");
  const [cachedMap, setCachedMap] = useState<Record<string, boolean>>({});

  const [loadingModelId, setLoadingModelId] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState<LocalModelLoadProgress | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastFailedLoad, setLastFailedLoad] = useState<{
    model: LocalHfModelInfo;
    dtype: ReturnType<typeof scoreModelForHardware>["recommendedDtype"];
    backend: ReturnType<typeof scoreModelForHardware>["recommendedBackend"];
    downloadMb: number;
  } | null>(null);

  // On-device completion playground
  const [playgroundPrompt, setPlaygroundPrompt] = useState(
    "Explain in 3 concise bullet points how WebGPU accelerates local AI models."
  );
  const [maxNewTokens, setMaxNewTokens] = useState(192);
  const [temperature, setTemperature] = useState(0.7);
  const [generating, setGenerating] = useState(false);
  const [runProgress, setRunProgress] = useState<LocalRunProgress | null>(null);
  const [streamedOutput, setStreamedOutput] = useState("");
  const [completionStats, setCompletionStats] = useState<{
    tokensGenerated: number;
    latencyMs: number;
    tokensPerSecond: number;
    backend: string;
    dtype: string;
  } | null>(null);
  const [completionError, setCompletionError] = useState<string | null>(null);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playgroundAbortRef = useRef<AbortController | null>(null);

  const runHardwareScan = useCallback(async () => {
    setScanningHardware(true);
    try {
      const profile = await detectDeviceHardware();
      setHardware(profile);
    } finally {
      setScanningHardware(false);
    }
  }, []);

  const fetchModels = useCallback(async (query: string) => {
    setLoadingModels(true);
    setHubWarning(null);
    try {
      const res = await api.getLocalHfModels(query, 18);
      const list = Array.isArray(res?.models) ? res.models : [];
      setModels(list);
      setLiveCount(typeof res?.liveCount === "number" ? res.liveCount : list.filter((m) => m.liveMetadata).length);
      setFetchedAt(res?.fetchedAt || null);
      if (res?.warning) {
        setHubWarning(res.warning);
      }
      // Probe browser cache status for each returned model
      const entries = await Promise.all(
        list.map(async (m) => [m.id, await isModelCachedInBrowser(m.id)] as const)
      );
      setCachedMap((prev) => {
        const next = { ...prev };
        for (const [id, isCached] of entries) {
          next[id] = isCached;
        }
        return next;
      });
    } catch (err: any) {
      setHubWarning(err?.message || "Failed to fetch Hugging Face models.");
    } finally {
      setLoadingModels(false);
    }
  }, []);

  useEffect(() => {
    void runHardwareScan();
    void fetchModels("");
    const loaded = getLoadedLocalModel();
    if (loaded) {
      onLoadedModelChange(loaded.modelId);
    }
  }, [runHardwareScan, fetchModels, onLoadedModelChange]);

  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      void fetchModels(search.trim());
    }, 380);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [search, fetchModels]);

  const storedById = useMemo(
    () => new Map(storedModels.map((m) => [m.id, m])),
    [storedModels]
  );

  const scoredModels = useMemo(() => {
    if (!hardware) return [];
    return models
      .map((model) => {
        const hasCacheProbe = Object.prototype.hasOwnProperty.call(cachedMap, model.id);
        return {
          model,
          rec: scoreModelForHardware(model, hardware),
          isCached: hasCacheProbe ? Boolean(cachedMap[model.id]) : storedById.has(model.id),
          isLoaded: loadedModelId === model.id,
        };
      })
      .sort((a, b) => {
        if (a.isLoaded !== b.isLoaded) return a.isLoaded ? -1 : 1;
        if (a.isCached !== b.isCached) return a.isCached ? -1 : 1;
        return b.rec.score - a.rec.score;
      });
  }, [models, hardware, cachedMap, storedById, loadedModelId]);

  const filteredModels = useMemo(() => {
    return scoredModels.filter(({ model, rec, isCached }) => {
      if (activeTab === "recommended") {
        return rec.tier === "optimal" || rec.tier === "good" || isCached;
      }
      if (activeTab === "downloaded") {
        return isCached;
      }
      if (activeTab === "tiny" || activeTab === "coding" || activeTab === "reasoning" || activeTab === "general") {
        return model.category === activeTab;
      }
      return true;
    });
  }, [scoredModels, activeTab]);

  const downloadedCount = useMemo(() => {
    const ids = new Set<string>();
    for (const m of storedModels) {
      const hasCacheProbe = Object.prototype.hasOwnProperty.call(cachedMap, m.id);
      if (!hasCacheProbe || cachedMap[m.id]) {
        ids.add(m.id);
      }
    }
    for (const [id, ok] of Object.entries(cachedMap)) {
      if (ok) ids.add(id);
    }
    return ids.size;
  }, [storedModels, cachedMap]);

  const handleDownloadAndLoad = async (
    model: LocalHfModelInfo,
    dtype: ReturnType<typeof scoreModelForHardware>["recommendedDtype"],
    backend: ReturnType<typeof scoreModelForHardware>["recommendedBackend"],
    downloadMb: number
  ) => {
    setLoadError(null);
    setLastFailedLoad(null);
    setLoadingModelId(model.id);
    setLoadProgress({
      phase: "init",
      status: "initiate",
      progress: 2,
      downloadPercent: 0,
      loadedBytes: 0,
      totalBytes: downloadMb > 0 ? downloadMb * 1024 * 1024 : 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      elapsedMs: 0,
      filesDone: 0,
      filesTotal: 0,
      files: [],
      backend,
      dtype,
      message: `Starting ${model.name}…`,
    });
    try {
      const result = await loadLocalModel(model.id, {
        dtype,
        device: backend,
        expectedTotalBytes: downloadMb > 0 ? downloadMb * 1024 * 1024 : 0,
        onProgress: (p) => setLoadProgress(p),
      });
      onLoadedModelChange(result.modelId);
      setCachedMap((prev) => ({ ...prev, [model.id]: true }));

      const storedEntry: StoredLocalModel = {
        id: model.id,
        name: model.name,
        author: model.author,
        paramsLabel: model.paramsLabel,
        category: model.category,
        dtype: result.dtype,
        backend: result.backend,
        downloadMb,
        downloadedAt: new Date().toISOString(),
      };
      const nextStored = [
        storedEntry,
        ...storedModels.filter((m) => m.id !== model.id),
      ];
      onStoredModelsChange(nextStored);
      await runHardwareScan();
      notify(
        result.fellBackToWasm
          ? `${model.name} loaded on WASM fallback`
          : `${model.name} ready on ${result.backend.toUpperCase()}`
      );
    } catch (err: any) {
      const msg = err?.message || `Failed to load ${model.name} on this device.`;
      setLoadError(`${model.name}: ${msg}`);
      setLastFailedLoad({ model, dtype, backend, downloadMb });
      notify(`Could not load ${model.name}: ${msg.slice(0, 80)}`);
    } finally {
      setLoadingModelId(null);
    }
  };

  const handleClearCacheAndRetry = async () => {
    if (!lastFailedLoad) return;
    const target = lastFailedLoad;
    setLoadError(null);
    setLastFailedLoad(null);
    await deleteLocalModelCache(target.model.id);
    setCachedMap((prev) => ({ ...prev, [target.model.id]: false }));
    onStoredModelsChange(storedModels.filter((m) => m.id !== target.model.id));
    await handleDownloadAndLoad(
      target.model,
      target.dtype,
      target.backend,
      target.downloadMb
    );
  };

  const handleUnload = async () => {
    await unloadLocalModel();
    onLoadedModelChange(null);
    notify("Unloaded on-device model from memory");
  };

  const handleDeleteCache = async (model: LocalHfModelInfo) => {
    const removed = await deleteLocalModelCache(model.id);
    if (loadedModelId === model.id) {
      onLoadedModelChange(null);
    }
    setCachedMap((prev) => ({ ...prev, [model.id]: false }));
    onStoredModelsChange(storedModels.filter((m) => m.id !== model.id));
    await runHardwareScan();
    notify(removed > 0 ? `Deleted ${model.name} from browser cache` : `Removed ${model.name}`);
  };

  const handleStopPlayground = () => {
    playgroundAbortRef.current?.abort();
    stopLocalCompletion();
    notify("Stopping completion…");
  };

  const handleRunPlayground = async () => {
    if (!loadedModelId) {
      setCompletionError("Download and load a model above first.");
      return;
    }
    const text = playgroundPrompt.trim();
    if (!text) return;

    playgroundAbortRef.current?.abort();
    const controller = new AbortController();
    playgroundAbortRef.current = controller;

    setGenerating(true);
    setCompletionError(null);
    setStreamedOutput("");
    setCompletionStats(null);
    setRunProgress({
      phase: "prefill",
      tokensGenerated: 0,
      maxNewTokens,
      percent: 4,
      tokensPerSecond: 0,
      elapsedMs: 0,
    });
    try {
      const catalogId = makeLocalCatalogModelId(loadedModelId);
      const effectivePrompt = resolveEffectiveSystemPrompt(catalogId, modelSystemPrompts);
      const res = await runLocalCompletion({
        messages: [{ role: "user", content: text }],
        systemPrompt: effectivePrompt.hasCustom ? effectivePrompt.prompt : undefined,
        maxNewTokens,
        temperature,
        signal: controller.signal,
        onToken: (partial) => setStreamedOutput(partial),
        onRunProgress: (rp) => setRunProgress(rp),
      });
      setStreamedOutput(res.text || "(Stopped before any text was generated.)");
      setCompletionStats({
        tokensGenerated: res.tokensGenerated,
        latencyMs: res.latencyMs,
        tokensPerSecond: res.tokensPerSecond,
        backend: res.backend,
        dtype: res.dtype,
      });
      if (res.stopped) {
        notify("Completion stopped");
      }
    } catch (err: any) {
      if (!controller.signal.aborted && err?.name !== "AbortError") {
        setCompletionError(err?.message || "On-device completion failed.");
      }
    } finally {
      if (playgroundAbortRef.current === controller) {
        playgroundAbortRef.current = null;
      }
      setGenerating(false);
    }
  };

  const activeLoadedInfo = useMemo(() => {
    if (!loadedModelId) return null;
    const fromStored = storedById.get(loadedModelId);
    const fromCatalog = models.find((m) => m.id === loadedModelId);
    return {
      id: loadedModelId,
      name: fromStored?.name || fromCatalog?.name || loadedModelId,
      backend: fromStored?.backend || getLoadedLocalModel()?.backend || hardware?.recommendedBackend || "wasm",
      dtype: fromStored?.dtype || getLoadedLocalModel()?.dtype || "q4",
    };
  }, [loadedModelId, storedById, models, hardware]);

  return (
    <div className="absolute inset-0 z-[20] bg-white flex flex-col">
      <StatusBar />
      <SubHeader
        title="On-Device Models"
        onBack={onClose}
        onOpenSidebar={onOpenSidebar}
      />

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* Hardware Profile Card */}
        <div className="rounded-xl border border-slate-800 bg-slate-950 text-white p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[13.5px] font-semibold">Device Hardware & Capabilities</h3>
                {hardware && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-semibold border ${
                      hardware.deviceTier === "high"
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : hardware.deviceTier === "mid"
                          ? "bg-blue-500/15 text-blue-300 border-blue-500/30"
                          : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {hardware.deviceTier} tier
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {hardware ? hardware.summary : "Scanning CPU, memory, WebGPU, WASM, and storage…"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runHardwareScan()}
              disabled={scanningHardware}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-white cursor-pointer shrink-0 disabled:opacity-50"
            >
              {scanningHardware ? "Scanning…" : "Re-scan"}
            </button>
          </div>

          {hardware && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 tabular-nums">
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">Acceleration</div>
                  <div className="text-[12.5px] font-semibold text-emerald-300 mt-0.5 truncate">
                    {hardware.webgpuAdapterAvailable
                      ? hardware.gpu?.shaderF16
                        ? "WebGPU + FP16"
                        : "WebGPU"
                      : "CPU / WASM"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">RAM</div>
                  <div className="text-[12.5px] font-semibold text-slate-100 mt-0.5">
                    {hardware.deviceMemoryGb !== null
                      ? `${hardware.deviceMemoryGb} GB${hardware.deviceMemoryCapped ? "+" : ""}`
                      : `~${hardware.estimatedRamGb} GB est.`}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">CPU Cores</div>
                  <div className="text-[12.5px] font-semibold text-slate-100 mt-0.5">
                    {hardware.cpuCores} logical
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">WASM Features</div>
                  <div className="text-[12px] font-semibold text-blue-300 mt-0.5">
                    {hardware.wasmSimd ? "SIMD" : "Base"} · {hardware.wasmThreads ? "Multi" : "1-thread"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">Free Storage</div>
                  <div className="text-[12.5px] font-semibold text-slate-100 mt-0.5">
                    {hardware.storageFreeMb !== null ? formatMb(hardware.storageFreeMb) : "Unknown"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">Best Backend</div>
                  <div className="text-[12.5px] font-semibold text-blue-300 mt-0.5 uppercase">
                    {hardware.recommendedBackend}
                  </div>
                </div>
              </div>

              {hardware.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 space-y-1">
                  {hardware.warnings.slice(0, 3).map((w, i) => (
                    <div key={i} className="text-[10.5px] text-amber-200 leading-snug">
                      • {w}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowTechDetails((v) => !v)}
                className="text-[10.5px] text-slate-400 hover:text-slate-200 font-mono cursor-pointer"
              >
                {showTechDetails ? "▾ Hide technical details" : "▸ Show GPU & browser details"}
              </button>

              {showTechDetails && (
                <div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5 text-[10.5px] font-mono text-slate-300 space-y-1 break-all">
                  <div>Platform: {hardware.platform} ({hardware.browserName}{hardware.isMobile ? ", Mobile" : ", Desktop"})</div>
                  {hardware.gpu && (
                    <>
                      <div>GPU Vendor/Arch: {[hardware.gpu.vendor, hardware.gpu.architecture, hardware.gpu.device].filter(Boolean).join(" / ") || "Not disclosed"}</div>
                      {hardware.gpu.description && <div>GPU Description: {hardware.gpu.description}</div>}
                      <div>WebGPU Max Buffer: {hardware.gpu.maxBufferSizeMb ? formatMb(hardware.gpu.maxBufferSizeMb) : "—"} · shader-f16: {hardware.gpu.shaderF16 ? "yes" : "no"}</div>
                    </>
                  )}
                  {hardware.webglRenderer && <div>WebGL Renderer: {hardware.webglRenderer}</div>}
                  <div>Cache API: {hardware.cacheApiAvailable ? "available" : "unavailable"} · Cross-Origin Isolated: {hardware.crossOriginIsolated ? "yes" : "no"}</div>
                  {hardware.storageQuotaMb !== null && (
                    <div>Storage Quota: {formatMb(hardware.storageUsageMb || 0)} used / {formatMb(hardware.storageQuotaMb)} total</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Currently Loaded Model Banner + Completions Playground */}
        <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-[13.5px] font-semibold text-gray-900">
                On-Device Completions
              </h3>
              <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                {activeLoadedInfo
                  ? `Loaded: ${activeLoadedInfo.name} · ${activeLoadedInfo.backend.toUpperCase()} · ${DTYPE_LABELS[activeLoadedInfo.dtype as keyof typeof DTYPE_LABELS] || activeLoadedInfo.dtype}`
                  : "Download & load any compatible Hugging Face model below to run locally in your browser."}
              </p>
            </div>
            {activeLoadedInfo && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const stored = storedById.get(activeLoadedInfo.id);
                    if (stored) {
                      onUseInChat(stored);
                    } else {
                      onUseInChat({
                        id: activeLoadedInfo.id,
                        name: activeLoadedInfo.name,
                        author: activeLoadedInfo.id.split("/")[0] || "hf",
                        paramsLabel: "Local",
                        category: "general",
                        dtype: activeLoadedInfo.dtype as StoredLocalModel["dtype"],
                        backend: activeLoadedInfo.backend as StoredLocalModel["backend"],
                        downloadMb: 0,
                        downloadedAt: new Date().toISOString(),
                      });
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium cursor-pointer"
                >
                  Use in Chat
                </button>
                <button
                  type="button"
                  onClick={() => void handleUnload()}
                  className="px-2 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 text-[11px] font-medium cursor-pointer"
                >
                  Unload
                </button>
              </div>
            )}
          </div>

          <textarea
            rows={2}
            value={playgroundPrompt}
            onChange={(e) => setPlaygroundPrompt(e.target.value)}
            placeholder="Write a prompt to test completions directly on your device…"
            className="w-full rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-slate-900 px-3 py-2 text-[12px] text-gray-900 outline-none resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-[11px] text-gray-600 tabular-nums">
              <label className="flex items-center gap-1.5">
                <span>Max tokens</span>
                <input
                  type="number"
                  min={32}
                  max={1024}
                  step={32}
                  value={maxNewTokens}
                  onChange={(e) => setMaxNewTokens(Math.min(1024, Math.max(32, Number(e.target.value) || 128)))}
                  className="w-16 rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-mono text-gray-900"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span>Temp</span>
                <input
                  type="number"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(Math.min(1.5, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-14 rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-mono text-gray-900"
                />
              </label>
            </div>

            {generating ? (
              <button
                type="button"
                onClick={handleStopPlayground}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-medium transition-colors cursor-pointer shrink-0 flex items-center gap-1.5"
              >
                <span className="w-2.5 h-2.5 rounded-[2px] bg-white inline-block" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleRunPlayground()}
                disabled={!activeLoadedInfo || !playgroundPrompt.trim()}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-white text-[12px] font-medium transition-colors cursor-pointer shrink-0"
              >
                Run completion
              </button>
            )}
          </div>

          {completionError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[11.5px] text-rose-700">
              {completionError}
            </div>
          )}

          {runProgress && (generating || runProgress.phase === "done" || runProgress.phase === "stopped") && (
            <LocalRunProgressBar
              progress={runProgress}
              modelName={activeLoadedInfo?.name}
              onStop={generating ? handleStopPlayground : undefined}
            />
          )}

          {(streamedOutput || completionStats) && (
            <div className="rounded-xl bg-slate-950 text-slate-100 p-3 space-y-1.5">
              {completionStats && (
                <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300 border-b border-slate-800 pb-1 tabular-nums">
                  <span>
                    {completionStats.backend.toUpperCase()} · {completionStats.dtype} · {completionStats.tokensGenerated} tok
                  </span>
                  <span>
                    {completionStats.tokensPerSecond} tok/s · {completionStats.latencyMs}ms
                  </span>
                </div>
              )}
              <div className="text-[12px] leading-relaxed whitespace-pre-wrap break-words text-slate-100 max-h-52 overflow-y-auto">
                {streamedOutput || "Generating…"}
              </div>
            </div>
          )}

          <div className="text-[10.5px] text-gray-400">
            Runs 100% locally via WebGPU/WASM after download. Custom AgentForge system prompts apply automatically.
          </div>
        </div>

        {/* Active Download / Load Progress */}
        {loadingModelId && loadProgress && (
          <LocalLoadProgressCard
            modelName={models.find((m) => m.id === loadingModelId)?.name || loadingModelId}
            progress={loadProgress}
          />
        )}

        {loadError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[11.5px] text-rose-700 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <span className="break-words">{loadError}</span>
              <button
                type="button"
                onClick={() => {
                  setLoadError(null);
                  setLastFailedLoad(null);
                }}
                className="text-rose-500 hover:text-rose-800 cursor-pointer shrink-0"
                aria-label="Dismiss error"
              >
                ✕
              </button>
            </div>
            {lastFailedLoad && !loadingModelId && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleClearCacheAndRetry()}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium cursor-pointer"
                >
                  Clear cache & re-download
                </button>
              </div>
            )}
          </div>
        )}

        {/* Hugging Face Catalog & Search */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[13.5px] font-semibold text-gray-900">
                Hugging Face Models for This Device
              </h3>
              <p className="text-[11px] text-gray-500 tabular-nums">
                {loadingModels
                  ? "Querying live Hugging Face Hub…"
                  : `${liveCount} live ONNX repos${fetchedAt ? ` · synced ${new Date(fetchedAt).toLocaleTimeString()}` : ""}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchModels(search.trim())}
              disabled={loadingModels}
              className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-[11px] font-medium text-gray-700 cursor-pointer shrink-0 disabled:opacity-50"
            >
              Refresh
            </button>
          </div>

          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Hugging Face ONNX models (e.g. qwen, gemma, llama, coder)…"
              className="w-full rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-slate-900 px-3 py-2 text-[12px] text-gray-900 placeholder-gray-400 outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-[11px] cursor-pointer"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: "recommended", label: "Recommended" },
                { id: "all", label: `All (${scoredModels.length})` },
                { id: "downloaded", label: `Downloaded (${downloadedCount})` },
                { id: "tiny", label: "Tiny" },
                { id: "coding", label: "Coding" },
                { id: "reasoning", label: "Reasoning" },
                { id: "general", label: "General" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 tabular-nums ${
                  activeTab === tab.id
                    ? "bg-slate-900 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {hubWarning && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              {hubWarning}
            </div>
          )}

          {loadingModels && models.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-gray-500">
              Loading compatible Hugging Face models…
            </div>
          ) : filteredModels.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 py-8 px-4 text-center text-[12px] text-gray-500">
              {activeTab === "downloaded"
                ? "No models downloaded yet. Pick a recommended model to cache it in your browser."
                : "No matching ONNX text-generation models found for this filter."}
            </div>
          ) : (
            <div className="space-y-2.5 pb-4">
              {filteredModels.map(({ model, rec, isCached, isLoaded }) => {
                const badge = FIT_BADGE_STYLES[rec.tier];
                const isBusy = loadingModelId === model.id;
                const storedEntry = storedById.get(model.id);

                return (
                  <div
                    key={model.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                      isLoaded
                        ? "border-slate-900 bg-slate-50/70"
                        : "border-gray-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[13px] font-semibold text-gray-900 truncate">
                            {model.name}
                          </span>
                          <span className="text-[10.5px] font-mono text-gray-500">
                            {model.paramsLabel}
                          </span>
                          {isLoaded && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9.5px] font-mono uppercase">
                              Loaded
                            </span>
                          )}
                          {!isLoaded && isCached && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9.5px] font-mono uppercase">
                              Cached
                            </span>
                          )}
                        </div>
                        <a
                          href={model.hfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10.5px] font-mono text-gray-400 hover:text-blue-600 truncate block mt-0.5"
                        >
                          {model.id}
                        </a>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-medium whitespace-nowrap ${badge.className}`}
                      >
                        {badge.label} · {rec.score}
                      </span>
                    </div>

                    <p className="text-[11.5px] text-gray-600 leading-snug">
                      {model.description}
                    </p>

                    <div className="grid grid-cols-3 gap-2 text-[10.5px] tabular-nums bg-gray-50 rounded-lg border border-gray-100 p-2">
                      <div>
                        <div className="text-gray-400 uppercase text-[9.5px]">Download</div>
                        <div className="font-semibold text-gray-900">
                          {formatMb(rec.estimatedDownloadMb)}
                        </div>
                        <div className="text-gray-500 font-mono text-[9.5px]">
                          {rec.recommendedDtype}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-400 uppercase text-[9.5px]">Est. RAM</div>
                        <div className="font-semibold text-gray-900">
                          {formatMb(rec.estimatedRamMb)}
                        </div>
                        <div className="text-gray-500 font-mono text-[9.5px] uppercase">
                          {rec.recommendedBackend}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-400 uppercase text-[9.5px]">Hub Stats</div>
                        <div className="font-semibold text-gray-900">
                          {formatCompactCount(model.downloads)} dl
                        </div>
                        <div className="text-gray-500 text-[9.5px]">
                          {formatCompactCount(model.likes)} likes
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-gray-500">{rec.reason}</div>

                    {isBusy && loadProgress && (
                      <LocalLoadProgressCard progress={loadProgress} />
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isLoaded ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onUseInChat(
                                  storedEntry || {
                                    id: model.id,
                                    name: model.name,
                                    author: model.author,
                                    paramsLabel: model.paramsLabel,
                                    category: model.category,
                                    dtype: rec.recommendedDtype,
                                    backend: rec.recommendedBackend,
                                    downloadMb: rec.estimatedDownloadMb,
                                    downloadedAt: new Date().toISOString(),
                                  }
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-medium cursor-pointer"
                            >
                              Use in Chat
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUnload()}
                              className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 text-[11.5px] font-medium cursor-pointer"
                            >
                              Unload
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(loadingModelId) || !hardware}
                            onClick={() => {
                              const useStored =
                                isCached &&
                                storedEntry &&
                                model.availableDtypes.includes(storedEntry.dtype);
                              const targetDtype = useStored
                                ? storedEntry.dtype
                                : rec.recommendedDtype;
                              const targetBackend = useStored
                                ? storedEntry.backend
                                : rec.recommendedBackend;
                              const targetDownloadMb =
                                useStored && storedEntry.downloadMb > 0
                                  ? storedEntry.downloadMb
                                  : rec.estimatedDownloadMb;
                              void handleDownloadAndLoad(
                                model,
                                targetDtype,
                                targetBackend,
                                targetDownloadMb
                              );
                            }}
                            className={`px-3 py-1.5 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                              rec.tier === "too_heavy"
                                ? "border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                                : "bg-slate-900 hover:bg-slate-800 text-white"
                            }`}
                          >
                            {isBusy
                              ? "Loading…"
                              : isCached
                                ? "Load from Cache"
                                : rec.tier === "too_heavy"
                                  ? "Try Anyway"
                                  : "Download & Load"}
                          </button>
                        )}
                      </div>

                      {isCached && !isBusy && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCache(model)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          Delete cache
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
