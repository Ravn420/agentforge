import React, { useMemo, useState } from "react";

export interface MatrixIdea {
  id?: string;
  title: string;
  mechanism?: string;
  impactScore?: number;
  effortScore?: number;
  bucketLabel?: string;
}

interface ImpactEffortMatrixProps {
  ideas: MatrixIdea[];
  onLaunchIdea: (idea: MatrixIdea) => void;
}

export const ImpactEffortMatrix: React.FC<ImpactEffortMatrixProps> = ({
  ideas,
  onLaunchIdea,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const plotted = useMemo(() => {
    const used = new Map<string, number>();
    return ideas.map((idea, idx) => {
      const imp = Math.max(1, Math.min(5, idea.impactScore ?? 3));
      const eff = Math.max(1, Math.min(5, idea.effortScore ?? 3));
      const key = `${eff}-${imp}`;
      const count = used.get(key) || 0;
      used.set(key, count + 1);
      // Slight deterministic spread when multiple ideas share identical integer coordinates
      const angle = count * 2.1;
      const spread = count === 0 ? 0 : 0.16;
      const xVal = Math.max(0.6, Math.min(5.4, eff + Math.cos(angle) * spread));
      const yVal = Math.max(0.6, Math.min(5.4, imp + Math.sin(angle) * spread));
      const px = 48 + ((xVal - 0.5) / 5) * 404;
      const py = 260 - ((yVal - 0.5) / 5) * 224;
      const isQuickWin = imp >= 4 && eff <= 2;
      const isStrategic = imp >= 4 && eff >= 3;
      const color = isQuickWin ? "#0f766e" : isStrategic ? "#0284c7" : imp <= 3 && eff <= 2 ? "#64748b" : "#b45309";
      return { idea, idx, imp, eff, px, py, color };
    });
  }, [ideas]);

  const activePoint =
    selectedIdx !== null
      ? plotted[selectedIdx]
      : hoveredIdx !== null
      ? plotted[hoveredIdx]
      : plotted[0] || null;

  return (
    <div className="rounded-2xl border border-[#e3e3de] bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12.5px] font-semibold text-slate-900">
          Impact vs. Effort Map
        </div>
        <div className="text-[11px] text-slate-500">
          Select a node to inspect and launch
        </div>
      </div>

      <svg
        viewBox="0 0 476 292"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Impact versus effort scatter matrix"
      >
        {/* Quadrant background tints */}
        <rect x={48} y={36} width={161.6} height={89.6} fill="rgba(15, 118, 110, 0.06)" />
        <rect x={209.6} y={36} width={242.4} height={89.6} fill="rgba(2, 132, 199, 0.045)" />
        <rect x={48} y={125.6} width={161.6} height={134.4} fill="rgba(100, 116, 139, 0.035)" />
        <rect x={209.6} y={125.6} width={242.4} height={134.4} fill="rgba(180, 83, 9, 0.04)" />

        {/* Outer border & divider hairlines */}
        <rect
          x={48}
          y={36}
          width={404}
          height={224}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={1}
        />
        <line x1={209.6} y1={36} x2={209.6} y2={260} stroke="#cbd5e1" strokeDasharray="4 4" />
        <line x1={48} y1={125.6} x2={452} y2={125.6} stroke="#cbd5e1" strokeDasharray="4 4" />

        {/* Quadrant labels */}
        <text x={58} y={53} fontSize={10.5} fontWeight={600} fill="#0f766e">
          Quick Wins
        </text>
        <text x={442} y={53} textAnchor="end" fontSize={10.5} fontWeight={600} fill="#0369a1">
          Strategic Bets
        </text>
        <text x={58} y={248} fontSize={10.5} fontWeight={600} fill="#475569">
          Fill-Ins
        </text>
        <text x={442} y={248} textAnchor="end" fontSize={10.5} fontWeight={600} fill="#b45309">
          Reconsider
        </text>

        {/* Axis labels */}
        <text x={250} y={284} textAnchor="middle" fontSize={11} fill="#64748b">
          Effort (1 Low → 5 High)
        </text>
        <text
          x={18}
          y={148}
          textAnchor="middle"
          fontSize={11}
          fill="#64748b"
          transform="rotate(-90 18 148)"
        >
          Impact (1 → 5)
        </text>

        {/* Idea points */}
        {plotted.map((p) => {
          const isActive = activePoint?.idx === p.idx;
          return (
            <g
              key={p.idea.id || p.idx}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(p.idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setSelectedIdx(p.idx)}
            >
              {isActive && (
                <circle
                  cx={p.px}
                  cy={p.py}
                  r={12}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={1.6}
                  opacity={0.45}
                />
              )}
              <circle
                cx={p.px}
                cy={p.py}
                r={isActive ? 7.5 : 5.5}
                fill={p.color}
                stroke="#ffffff"
                strokeWidth={1.8}
              />
            </g>
          );
        })}
      </svg>

      {activePoint && (
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold text-slate-900 truncate">
              {activePoint.idea.title}
            </div>
            <div className="text-[11.5px] text-slate-500 font-mono tabular-nums">
              Impact {activePoint.imp}/5 · Effort {activePoint.eff}/5
            </div>
          </div>
          <button
            type="button"
            onClick={() => onLaunchIdea(activePoint.idea)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            Launch to Crew
          </button>
        </div>
      )}
    </div>
  );
};
