import React, { useEffect, useMemo, useRef, useState } from "react";

export interface ResearchSynapseProps {
  query: string;
  status: string;
  round: number;
  maxRounds: number;
  sourcesCount: number;
  findingsCount?: number;
  subQuestions?: string[];
  sources?: Array<{ title: string; url: string; domain?: string }>;
  compact?: boolean;
}

const PHASE_LABELS: Record<string, string> = {
  probing: "initializing pipeline",
  planning: "mapping sub-questions",
  searching: "searching live sources",
  reading: "extracting page evidence",
  analyzing: "cross-checking claims",
  writing: "synthesizing report",
  done: "research complete",
  error: "research failed",
  cancelled: "research halted",
};

export const ResearchSynapse: React.FC<ResearchSynapseProps> = ({
  query,
  status,
  round,
  maxRounds,
  sourcesCount,
  findingsCount = 0,
  subQuestions = [],
  sources = [],
  compact = false,
}) => {
  const [showAscii, setShowAscii] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [animTick, setAnimTick] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevStatusRef = useRef(status);

  useEffect(() => {
    if ((status === "planning" || status === "probing") && prevStatusRef.current !== status) {
      setElapsed(0);
    }
    prevStatusRef.current = status;
  }, [status]);

  useEffect(() => {
    if (status === "done" || status === "cancelled" || status === "error" || status === "idle") return;
    const interval = setInterval(() => {
      setElapsed((e) => e + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [status]);

  useEffect(() => {
    if (status === "done" || status === "cancelled" || status === "error") return;
    const anim = setInterval(() => {
      setAnimTick((t) => (t + 1) % 1000);
    }, 70);
    return () => clearInterval(anim);
  }, [status]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const W = 520;
  const H = compact ? 190 : 240;
  const cx = W / 2;
  const cy = H / 2;

  const subNodes = useMemo(() => {
    const subsCount = Math.max(1, subQuestions.length || Math.min(Math.max(1, round), 4));
    return Array.from({ length: subsCount }).map((_, i) => {
      const angle = (i / subsCount) * Math.PI * 2 - Math.PI / 2;
      const rx = 148;
      const ry = compact ? 58 : 74;
      const x = cx + Math.cos(angle) * rx;
      const y = cy + Math.sin(angle) * ry;
      const label = subQuestions[i] || `Angle ${i + 1}`;
      const active = i + 1 <= round || status === "done";
      return { id: i, x, y, label, active };
    });
  }, [subQuestions, round, status, cx, cy, compact]);

  useEffect(() => {
    if (!showAscii || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cols = 48;
    const rows = 12;
    const scale = 2;
    canvas.width = cols * scale;
    canvas.height = rows * scale;

    ctx.fillStyle = "rgb(15, 23, 42)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
    ctx.lineWidth = 1;

    const sx = (v: number) => (v / W) * canvas.width;
    const sy = (v: number) => (v / H) * canvas.height;

    subNodes.forEach((sub, idx) => {
      ctx.beginPath();
      ctx.moveTo(sx(cx), sy(cy));
      ctx.lineTo(sx(sub.x), sy(sub.y));
      ctx.stroke();

      ctx.fillStyle = sub.active ? "rgb(56, 189, 248)" : "rgb(100, 116, 139)";
      ctx.beginPath();
      ctx.arc(sx(sub.x), sy(sub.y), 2, 0, Math.PI * 2);
      ctx.fill();

      const progress = (animTick * 0.02 + idx * 0.25) % 1;
      const px = cx + (sub.x - cx) * progress;
      const py = cy + (sub.y - cy) * progress;
      ctx.fillStyle = "rgb(255, 255, 255)";
      ctx.beginPath();
      ctx.arc(sx(px), sy(py), 1.5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = "rgb(56, 189, 248)";
    ctx.beginPath();
    ctx.arc(sx(cx), sy(cy), 3.5, 0, Math.PI * 2);
    ctx.fill();
  }, [showAscii, animTick, subNodes, cx, cy, W, H]);

  const isLive = status !== "done" && status !== "error" && status !== "cancelled" && status !== "idle";

  return (
    <div className="relative rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 overflow-hidden shadow-sm p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1.5 pb-2 border-b border-slate-800/80 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              status === "error"
                ? "bg-rose-400"
                : status === "done"
                  ? "bg-emerald-400"
                  : "bg-sky-400 animate-pulse"
            }`}
          />
          <span className="text-sky-400 font-semibold uppercase tracking-wider truncate">
            {PHASE_LABELS[status] || status}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300 tabular-nums">
            round <b className="text-white">{round}</b>/{maxRounds || 3}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300 tabular-nums">
            <b className="text-emerald-400">{sourcesCount}</b> sources
          </span>
          {findingsCount > 0 && (
            <>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300 tabular-nums">
                <b className="text-sky-300">{findingsCount}</b> claims
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-slate-400 tabular-nums">{formatTimer(elapsed)}</span>
          <button
            type="button"
            onClick={() => setShowAscii(!showAscii)}
            className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
          >
            {showAscii ? "Graph" : "Matrix"}
          </button>
        </div>
      </div>

      {showAscii ? (
        <div className="flex flex-col items-center justify-center py-4 bg-slate-950 font-mono text-center">
          <canvas
            ref={canvasRef}
            className="w-full max-w-[360px] h-[140px] border border-slate-800 rounded-lg shadow-inner"
          />
          <div className="text-[10px] text-slate-500 mt-2">SYNAPSE TELEMETRY MATRIX</div>
        </div>
      ) : (
        <div className="relative w-full overflow-hidden flex items-center justify-center">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="w-full h-auto max-h-[220px]">
            <defs>
              <radialGradient id="halo-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </radialGradient>
            </defs>

            <ellipse
              cx={cx}
              cy={cy}
              rx="148"
              ry={compact ? "58" : "74"}
              fill="none"
              stroke="rgba(51, 65, 85, 0.45)"
              strokeDasharray="3 3"
            />
            <ellipse
              cx={cx}
              cy={cy}
              rx="74"
              ry={compact ? "29" : "37"}
              fill="none"
              stroke="rgba(51, 65, 85, 0.25)"
              strokeDasharray="2 2"
            />

            <g>
              {subNodes.map((sub) => (
                <line
                  key={sub.id}
                  x1={cx}
                  y1={cy}
                  x2={sub.x}
                  y2={sub.y}
                  stroke={sub.active ? "rgba(56, 189, 248, 0.65)" : "rgba(71, 85, 105, 0.35)"}
                  strokeWidth={sub.active ? "1.8" : "1"}
                />
              ))}
            </g>

            {isLive && (
              <g>
                {subNodes
                  .filter((s) => s.active)
                  .map((sub, i) => {
                    const packetProg = (animTick * 0.02 + i * 0.25) % 1;
                    const px = cx + (sub.x - cx) * packetProg;
                    const py = cy + (sub.y - cy) * packetProg;
                    return <circle key={`p-${sub.id}`} cx={px} cy={py} r="2.5" fill="#ffffff" />;
                  })}
              </g>
            )}

            <g>
              {subNodes.map((sub, i) => {
                if (!sub.active || sourcesCount === 0) return null;
                const leaves = Math.min(3, Math.max(1, Math.floor(sourcesCount / Math.max(1, subNodes.length))));
                return Array.from({ length: leaves }).map((_, lIdx) => {
                  const angle = (lIdx - (leaves - 1) / 2) * 0.45 + (sub.x >= cx ? 0 : Math.PI);
                  const lx = sub.x + Math.cos(angle) * (20 + (lIdx % 2) * 5);
                  const ly = sub.y + Math.sin(angle) * (16 + (lIdx % 2) * 5);
                  return (
                    <g key={`l-${i}-${lIdx}`}>
                      <line x1={sub.x} y1={sub.y} x2={lx} y2={ly} stroke="rgba(16, 185, 129, 0.45)" strokeWidth="0.9" />
                      <circle cx={lx} cy={ly} r="2.8" fill="#10b981" />
                    </g>
                  );
                });
              })}
            </g>

            <g>
              {subNodes.map((sub) => (
                <g key={sub.id}>
                  <circle
                    cx={sub.x}
                    cy={sub.y}
                    r={sub.active ? "8" : "5.5"}
                    fill={sub.active ? "#0284c7" : "#1e293b"}
                    stroke={sub.active ? "#38bdf8" : "#475569"}
                    strokeWidth="2"
                  />
                  <text
                    x={sub.x}
                    y={sub.y + (sub.y > cy ? 18 : -13)}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="10"
                    fontFamily="sans-serif"
                    className="select-none pointer-events-none"
                  >
                    {sub.label.length > 22 ? sub.label.slice(0, 20) + "…" : sub.label}
                  </text>
                </g>
              ))}
            </g>

            <g>
              <circle cx={cx} cy={cy} r="22" fill="url(#halo-glow)" />
              <circle cx={cx} cy={cy} r="12" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
              <circle cx={cx} cy={cy} r="4.5" fill="#38bdf8" />
              <text
                x={cx}
                y={cy + 24}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="11"
                fontWeight="bold"
                fontFamily="sans-serif"
                className="select-none pointer-events-none"
              >
                {query.length > 28 ? query.slice(0, 26) + "…" : query || "Deep Research"}
              </text>
            </g>
          </svg>
        </div>
      )}

      {sources.length > 0 && (
        <div className="mt-2 pt-2 border-t border-slate-800 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
          <span className="text-slate-500 font-semibold shrink-0">Sources:</span>
          {sources.slice(-6).map((s, idx) => (
            <span
              key={`${s.url}-${idx}`}
              className="shrink-0 px-2 py-0.5 rounded-md bg-slate-900 text-slate-300 border border-slate-800 max-w-[150px] truncate"
              title={s.title}
            >
              {s.domain || "web"}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
