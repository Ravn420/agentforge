import React, { useState } from "react";
import type {
  LocalModelLoadProgress,
  LocalRunProgress,
} from "../shared/localModelsTypes";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 10) return `${mb.toFixed(1)} MB`;
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0s";
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function formatElapsed(ms: number): string {
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  return formatDuration(sec);
}

export interface LocalLoadProgressCardProps {
  modelName?: string;
  progress: LocalModelLoadProgress;
  compact?: boolean;
  onStop?: () => void;
}

export const LocalLoadProgressCard: React.FC<LocalLoadProgressCardProps> = ({
  modelName,
  progress,
  compact = false,
  onStop,
}) => {
  const [showFiles, setShowFiles] = useState(false);

  const isInit = progress.phase === "init";
  const isDownloading = progress.phase === "downloading";
  const isInitializing = progress.phase === "initializing";
  const isReady = progress.phase === "ready";
  const isError = progress.phase === "error";

  const barWidth = Math.min(100, Math.max(isInit ? 4 : 0, Math.round(progress.progress)));
  const speedText =
    progress.speedBytesPerSec > 0 ? `${formatBytes(progress.speedBytesPerSec)}/s` : null;
  const bytesText =
    progress.totalBytes > 0
      ? `${formatBytes(progress.loadedBytes)} / ${formatBytes(progress.totalBytes)}`
      : progress.loadedBytes > 0
        ? formatBytes(progress.loadedBytes)
        : null;

  return (
    <div
      className={`rounded-xl border p-3 space-y-2 ${
        isError
          ? "border-rose-200 bg-rose-50/80 text-rose-900"
          : isReady
            ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
            : "border-blue-200 bg-blue-50/70 text-blue-950"
      }`}
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          {!isReady && !isError && (
            <span className="w-3 h-3 rounded-full border-2 border-blue-300 border-t-blue-700 animate-spin shrink-0" />
          )}
          <span className="text-[11.5px] font-semibold truncate">
            {modelName ? `${modelName} · ` : ""}
            {isReady
              ? "Ready to run"
              : isError
                ? "Load failed"
                : isInitializing
                  ? "Initializing runtime…"
                  : isDownloading
                    ? "Downloading model…"
                    : "Preparing…"}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onStop && !isReady && !isError && (
            <button
              type="button"
              onClick={onStop}
              className="px-2 py-0.5 rounded-md bg-white/90 hover:bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold cursor-pointer transition-colors"
            >
              Stop
            </button>
          )}
          <span className="font-mono tabular-nums text-[11.5px] font-bold">
            {Math.round(progress.progress)}%
          </span>
        </div>
      </div>

      {/* Stage pills */}
      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-medium">
        <div
          className={`flex items-center justify-between rounded-md px-2 py-1 border ${
            isDownloading || isInit
              ? "bg-white/80 border-blue-300 text-blue-900"
              : isReady || isInitializing
                ? "bg-emerald-100/70 border-emerald-300 text-emerald-900"
                : "bg-white/50 border-gray-200 text-gray-500"
          }`}
        >
          <span>1. Download</span>
          <span className="font-mono tabular-nums">
            {isInitializing || isReady ? "100%" : `${progress.downloadPercent}%`}
          </span>
        </div>
        <div
          className={`flex items-center justify-between rounded-md px-2 py-1 border ${
            isInitializing
              ? "bg-white/80 border-blue-300 text-blue-900"
              : isReady
                ? "bg-emerald-100/70 border-emerald-300 text-emerald-900"
                : "bg-white/50 border-blue-100 text-blue-700/70"
          }`}
        >
          <span>2. Load & Run</span>
          <span className="font-mono tabular-nums">
            {isReady
              ? "Ready"
              : isInitializing
                ? progress.backend
                  ? progress.backend.toUpperCase()
                  : "Init…"
                : "Waiting"}
          </span>
        </div>
      </div>

      {/* Unified progress bar */}
      <div className="w-full h-2 rounded-full bg-white/80 border border-blue-200/70 overflow-hidden">
        <div
          className={`h-full transition-all duration-200 ease-out ${
            isError
              ? "bg-rose-500"
              : isReady
                ? "bg-emerald-500"
                : isInitializing
                  ? "bg-indigo-600 animate-pulse"
                  : "bg-blue-600"
          }`}
          style={{ width: `${barWidth}%` }}
        />
      </div>

      {/* Live metrics row */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] font-mono tabular-nums opacity-85">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          {bytesText && <span>{bytesText}</span>}
          {speedText && <span className="text-blue-700 font-semibold">{speedText}</span>}
          {progress.etaSeconds !== null && progress.etaSeconds > 0 && isDownloading && (
            <span>ETA {formatDuration(progress.etaSeconds)}</span>
          )}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          {progress.filesTotal > 0 && (
            <span>
              {progress.filesDone}/{progress.filesTotal} files
            </span>
          )}
          <span>{formatElapsed(progress.elapsedMs)}</span>
        </div>
      </div>

      {/* Current file status line */}
      {progress.message && (
        <div className="flex items-center justify-between gap-2 text-[10.5px] opacity-80">
          <span className="truncate font-mono">{progress.message}</span>
          {!compact && progress.files.length > 0 && (
            <button
              type="button"
              onClick={() => setShowFiles((v) => !v)}
              className="text-blue-700 hover:underline font-medium shrink-0 cursor-pointer"
            >
              {showFiles ? "Hide files" : `Files (${progress.files.length})`}
            </button>
          )}
        </div>
      )}

      {/* Expandable per-file progress breakdown */}
      {!compact && showFiles && progress.files.length > 0 && (
        <div className="pt-1 border-t border-blue-200/70 space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
          {progress.files.map((f) => (
            <div key={f.file} className="space-y-0.5">
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                <span className="truncate text-slate-700" title={f.file}>
                  {f.status === "done" ? "✓ " : ""}
                  {f.file}
                </span>
                <span className="shrink-0 text-slate-500">
                  {f.totalBytes > 0
                    ? `${formatBytes(f.loadedBytes)}/${formatBytes(f.totalBytes)} (${f.percent}%)`
                    : f.status === "done"
                      ? "Cached"
                      : f.status === "downloading"
                        ? "…"
                        : "Queued"}
                </span>
              </div>
              <div className="w-full h-1 rounded-full bg-white/80 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    f.status === "done" ? "bg-emerald-500" : "bg-blue-500"
                  }`}
                  style={{ width: `${f.status === "done" ? 100 : f.percent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export interface LocalRunProgressBarProps {
  progress: LocalRunProgress;
  modelName?: string;
  onStop?: () => void;
}

export const LocalRunProgressBar: React.FC<LocalRunProgressBarProps> = ({
  progress,
  modelName,
  onStop,
}) => {
  const isDone = progress.phase === "done";
  const isStopped = progress.phase === "stopped";
  const isPrefill = progress.phase === "prefill";
  const barWidth = Math.min(100, Math.max(4, Math.round(progress.percent)));

  return (
    <div
      className={`rounded-xl border px-3 py-2.5 space-y-1.5 ${
        isStopped
          ? "border-amber-200 bg-amber-50/70 text-amber-950"
          : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
        <div className="flex items-center gap-2 min-w-0">
          {!isDone && !isStopped && (
            <span className="w-3 h-3 rounded-full border-2 border-emerald-300 border-t-emerald-700 animate-spin shrink-0" />
          )}
          <span className="truncate">
            {modelName ? `${modelName} · ` : ""}
            {isStopped
              ? "Stopped"
              : isDone
                ? "Run complete"
                : isPrefill
                  ? "Processing prompt…"
                  : "Generating response…"}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onStop && !isDone && !isStopped && (
            <button
              type="button"
              onClick={onStop}
              className="px-2 py-0.5 rounded-md bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold cursor-pointer transition-colors"
            >
              Stop
            </button>
          )}
          <span className="font-mono tabular-nums">{barWidth}%</span>
        </div>
      </div>

      <div
        className={`w-full h-1.5 rounded-full bg-white/90 border overflow-hidden ${
          isStopped ? "border-amber-200/80" : "border-emerald-200/80"
        }`}
      >
        <div
          className={`h-full transition-all duration-150 ${
            isStopped
              ? "bg-amber-500"
              : isDone
                ? "bg-emerald-600"
                : isPrefill
                  ? "bg-emerald-400 animate-pulse"
                  : "bg-emerald-500"
          }`}
          style={{ width: `${barWidth}%` }}
        />
      </div>

      <div
        className={`flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums ${
          isStopped ? "text-amber-800/90" : "text-emerald-800/90"
        }`}
      >
        <span>
          {progress.tokensGenerated} / {progress.maxNewTokens} max tokens
        </span>
        <div className="flex items-center gap-2.5">
          {progress.tokensPerSecond > 0 && (
            <span className="font-semibold">{progress.tokensPerSecond} tok/s</span>
          )}
          <span>{formatElapsed(progress.elapsedMs)}</span>
        </div>
      </div>
    </div>
  );
};
