import React, { useEffect, useRef } from "react";

export type BrainstormTechniqueId =
  | "multi_lens"
  | "scamper"
  | "six_hats"
  | "first_principles"
  | "reverse";

export const TECHNIQUE_LENSES: Record<
  BrainstormTechniqueId,
  { name: string; summary: string; nodes: string[] }
> = {
  multi_lens: {
    name: "Multi-Lens",
    summary: "Balances product, engineering, growth, and contrarian views",
    nodes: ["Product", "Systems", "Growth", "Contrarian"],
  },
  scamper: {
    name: "SCAMPER",
    summary: "Transforms ideas across seven creative provocation prompts",
    nodes: ["Substitute", "Combine", "Adapt", "Modify", "Put to use", "Eliminate", "Reverse"],
  },
  six_hats: {
    name: "6 Thinking Hats",
    summary: "Separates facts, risk, optimism, emotion, process, and novelty",
    nodes: ["Facts", "Intuition", "Caution", "Optimism", "Creativity", "Process"],
  },
  first_principles: {
    name: "First Principles",
    summary: "Strips assumptions down to truths and rebuilds from scratch",
    nodes: ["Truths", "Bottlenecks", "Physics", "Rebuild"],
  },
  reverse: {
    name: "Reverse Ideation",
    summary: "Asks how to guarantee failure, then inverts every cause",
    nodes: ["Failure Mode", "Anti-Pattern", "Inversion", "Breakthrough"],
  },
};

interface IdeaConstellationStageProps {
  topic: string;
  technique: BrainstormTechniqueId;
  active: boolean;
  unchained: boolean;
  signalCount: number;
  latestSpeaker?: string;
  latestSnippet?: string;
  compact?: boolean;
  className?: string;
}

interface OrbitSpark {
  angle: number;
  radius: number;
  speed: number;
  progress: number;
  fromIdx: number;
  outward: boolean;
  size: number;
}

interface CrystalNode {
  x: number;
  y: number;
  targetAngle: number;
  targetDist: number;
  bornAt: number;
  pulse: number;
  label?: string;
}

/**
 * Real-time HTML5 Canvas constellation illustrating active brainstorming.
 * Draws the challenge core, technique-specific orbiting lens nodes,
 * synaptic energy filaments, and crystallized idea bursts tied to live progress.
 */
export const IdeaConstellationStage: React.FC<IdeaConstellationStageProps> = ({
  topic,
  technique,
  active,
  unchained,
  signalCount,
  latestSpeaker,
  latestSnippet,
  compact = false,
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    active,
    unchained,
    technique,
    signalCount,
    lastSignalCount: 0,
    latestSpeaker: latestSpeaker || "",
    topic,
  });

  stateRef.current = {
    active,
    unchained,
    technique,
    signalCount,
    lastSignalCount: stateRef.current.lastSignalCount,
    latestSpeaker: latestSpeaker || "",
    topic,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let raf = 0;
    let width = 300;
    let height = 220;
    let dpr = 1;
    let time = 0;
    let lastTs = performance.now();

    const sparks: OrbitSpark[] = [];
    const crystals: CrystalNode[] = [];
    let ripples: Array<{ radius: number; alpha: number }> = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(120, Math.floor(rect.width));
      height = Math.max(100, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const spawnSpark = (lensCount: number, outward = false) => {
      if (sparks.length > 36) return;
      sparks.push({
        angle: Math.random() * Math.PI * 2,
        radius: 0,
        speed: 0.45 + Math.random() * 0.55,
        progress: 0,
        fromIdx: Math.floor(Math.random() * Math.max(1, lensCount)),
        outward,
        size: 1.8 + Math.random() * 2.1,
      });
    };

    const spawnCrystal = (now: number, label?: string) => {
      const angle = (crystals.length * 2.39996 + Math.random() * 0.25) % (Math.PI * 2);
      const minDim = Math.min(width, height);
      const dist = minDim * (0.16 + ((crystals.length % 3) * 0.045));
      crystals.push({
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        targetAngle: angle,
        targetDist: dist,
        bornAt: now,
        pulse: 1,
        label,
      });
      if (crystals.length > 18) crystals.shift();
      ripples.push({ radius: 14, alpha: 0.65 });
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const s = stateRef.current;

      if (!prefersReducedMotion) {
        time += dt * (s.active ? 1.0 : 0.28);
      }

      const lenses = TECHNIQUE_LENSES[s.technique].nodes;
      const cx = width / 2;
      const cy = height / 2;
      const minDim = Math.min(width, height);
      const coreR = compact ? Math.max(16, minDim * 0.14) : Math.max(24, minDim * 0.115);
      const ring1 = minDim * (compact ? 0.34 : 0.29);
      const ring2 = minDim * (compact ? 0.44 : 0.4);

      // Trigger real node burst whenever signalCount increments
      if (s.signalCount > s.lastSignalCount) {
        const diff = Math.min(3, s.signalCount - s.lastSignalCount);
        for (let i = 0; i < diff; i++) {
          spawnCrystal(now, i === diff - 1 ? s.latestSpeaker : undefined);
          spawnSpark(lenses.length, true);
          spawnSpark(lenses.length, false);
        }
        s.lastSignalCount = s.signalCount;
      } else if (s.signalCount < s.lastSignalCount) {
        crystals.length = 0;
        ripples = [];
        s.lastSignalCount = s.signalCount;
      }

      if (s.active && !prefersReducedMotion && Math.random() < dt * (compact ? 4.5 : 8.5)) {
        spawnSpark(lenses.length, Math.random() < 0.38);
      }

      // Color palette: refined obsidian/teal blueprint (or warm amber in Unchained mode)
      const accentRgb = s.unchained ? "180, 83, 9" : "15, 118, 110";
      const accentHex = s.unchained ? "#b45309" : "#0f766e";
      const inkHex = "#0f172a";

      // Clear background
      ctx.clearRect(0, 0, width, height);

      // Soft radial core glow (restrained, not neon slop)
      const glow = ctx.createRadialGradient(
        cx,
        cy,
        coreR * 0.2,
        cx,
        cy,
        ring2 * (s.active ? 1.15 : 0.95)
      );
      glow.addColorStop(0, `rgba(${accentRgb}, ${s.active ? 0.14 : 0.06})`);
      glow.addColorStop(0.55, `rgba(${accentRgb}, ${s.active ? 0.045 : 0.015})`);
      glow.addColorStop(1, `rgba(${accentRgb}, 0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Subtle crosshair drafting lines
      ctx.strokeStyle = "rgba(15, 23, 42, 0.055)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - ring2 * 1.12, cy);
      ctx.lineTo(cx + ring2 * 1.12, cy);
      ctx.moveTo(cx, cy - ring2 * 1.08);
      ctx.lineTo(cx, cy + ring2 * 1.08);
      ctx.stroke();

      // Concentric architectural orbit rings
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.lineDashOffset = -time * (s.active ? 14 : 3);
      ctx.strokeStyle = s.active
        ? `rgba(${accentRgb}, 0.28)`
        : "rgba(15, 23, 42, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, ring1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.setLineDash([2, 8]);
      ctx.lineDashOffset = time * (s.active ? 9 : 2);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.1)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, ring2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Expanding signal ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.radius += dt * 76;
        rp.alpha -= dt * 0.65;
        if (rp.alpha <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(${accentRgb}, ${Math.max(0, rp.alpha)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, rp.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Compute orbiting lens positions
      const lensCoords: Array<{ x: number; y: number; label: string; angle: number }> = [];
      for (let i = 0; i < lenses.length; i++) {
        const baseAngle = (i / lenses.length) * Math.PI * 2 - Math.PI / 2;
        const speed = s.active ? 0.34 : 0.08;
        const orbitR = i % 2 === 0 ? ring2 : ring1 + (ring2 - ring1) * 0.45;
        const a = baseAngle + time * speed;
        lensCoords.push({
          x: cx + Math.cos(a) * orbitR,
          y: cy + Math.sin(a) * orbitR,
          label: lenses[i],
          angle: a,
        });
      }

      // Fine connecting filaments between adjacent lenses & core
      lensCoords.forEach((pt, idx) => {
        const next = lensCoords[(idx + 1) % lensCoords.length];
        ctx.strokeStyle = s.active
          ? `rgba(${accentRgb}, 0.14)`
          : "rgba(15, 23, 42, 0.06)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(next.x, next.y);
        ctx.stroke();

        // Spoke curve to core
        const midAngle = pt.angle + (s.active ? 0.22 : 0.08);
        const cpx = cx + Math.cos(midAngle) * (ring1 * 0.55);
        const cpy = cy + Math.sin(midAngle) * (ring1 * 0.55);
        ctx.strokeStyle = s.active
          ? `rgba(${accentRgb}, 0.22)`
          : "rgba(15, 23, 42, 0.08)";
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.quadraticCurveTo(cpx, cpy, cx, cy);
        ctx.stroke();
      });

      // Active synaptic sparks traveling along curved filaments
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.progress += dt * sp.speed;
        if (sp.progress >= 1) {
          sparks.splice(i, 1);
          continue;
        }
        const lens = lensCoords[sp.fromIdx % lensCoords.length];
        const t = sp.outward ? sp.progress : 1 - sp.progress;
        const midAngle = lens.angle + 0.22;
        const cpx = cx + Math.cos(midAngle) * (ring1 * 0.55);
        const cpy = cy + Math.sin(midAngle) * (ring1 * 0.55);
        const inv = 1 - t;
        const sx = inv * inv * cx + 2 * inv * t * cpx + t * t * lens.x;
        const sy = inv * inv * cy + 2 * inv * t * cpy + t * t * lens.y;
        const alpha = Math.sin(sp.progress * Math.PI);

        ctx.fillStyle = `rgba(${accentRgb}, ${alpha * 0.9})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crystallized idea nodes born from real incoming messages/rows
      crystals.forEach((node) => {
        const age = (now - node.bornAt) / 1000;
        const ease = Math.min(1, age * 2.2);
        const wobble = prefersReducedMotion ? 0 : Math.sin(time * 1.6 + node.targetAngle) * 3;
        const nx = cx + Math.cos(node.targetAngle) * (node.targetDist * ease + wobble);
        const ny = cy + Math.sin(node.targetAngle) * (node.targetDist * ease + wobble);

        ctx.strokeStyle = `rgba(${accentRgb}, 0.2)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        ctx.fillStyle = accentHex;
        ctx.beginPath();
        ctx.arc(nx, ny, compact ? 3 : 4, 0, Math.PI * 2);
        ctx.fill();

        if (!compact && age < 4.5) {
          ctx.strokeStyle = `rgba(${accentRgb}, ${Math.max(0, 0.55 - age * 0.12)})`;
          ctx.beginPath();
          ctx.arc(nx, ny, 4 + age * 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      // Draw orbiting lens nodes & crisp labels
      lensCoords.forEach((pt, idx) => {
        const pulse =
          s.active && !prefersReducedMotion
            ? 1 + Math.sin(time * 3.1 + idx * 1.2) * 0.2
            : 1;
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = s.active ? accentHex : "#475569";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, (compact ? 4 : 5.5) * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = s.active ? accentHex : "#64748b";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, compact ? 1.6 : 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (!compact) {
          ctx.font = '500 11px "Public Sans", system-ui, sans-serif';
          const offsetY = pt.y >= cy ? 18 : -12;
          ctx.textAlign = "center";
          ctx.fillStyle = s.active ? inkHex : "#475569";
          ctx.fillText(pt.label, pt.x, pt.y + offsetY);
        }
      });

      // Rotating segmented precision arc around central core
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * (s.active ? 0.9 : 0.15));
      ctx.strokeStyle = s.active ? accentHex : "#334155";
      ctx.lineWidth = 2;
      for (let arc = 0; arc < 3; arc++) {
        const start = (arc * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, coreR + 7, start, start + Math.PI * 0.36);
        ctx.stroke();
      }
      ctx.restore();

      // Central core emblem
      const breath =
        s.active && !prefersReducedMotion ? 1 + Math.sin(time * 2.6) * 0.045 : 1;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = s.active ? accentHex : "#0f172a";
      ctx.lineWidth = s.active ? 2 : 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * breath, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner geometric core diamond/star
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * (s.active ? -0.45 : 0));
      const d = coreR * 0.4;
      ctx.fillStyle = s.active ? accentHex : inkHex;
      ctx.beginPath();
      ctx.moveTo(0, -d);
      ctx.lineTo(d * 0.34, -d * 0.34);
      ctx.lineTo(d, 0);
      ctx.lineTo(d * 0.34, d * 0.34);
      ctx.lineTo(0, d);
      ctx.lineTo(-d * 0.34, d * 0.34);
      ctx.lineTo(-d, 0);
      ctx.lineTo(-d * 0.34, -d * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (!prefersReducedMotion) {
        raf = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [compact]);

  const techniqueInfo = TECHNIQUE_LENSES[technique];

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#e3e3de] bg-[#fbfbf9] ${className}`}
      style={{
        backgroundImage:
          "radial-gradient(rgba(15, 23, 42, 0.07) 1px, transparent 1px)",
        backgroundSize: "18px 18px",
      }}
    >
      <canvas
        ref={canvasRef}
        className={`w-full block ${compact ? "h-[112px]" : "h-[280px] sm:h-[340px]"}`}
        aria-label={
          active
            ? `Active ${techniqueInfo.name} brainstorming animation`
            : `${techniqueInfo.name} brainstorming orbital preview`
        }
      />

      {!compact && (
        <div className="px-5 py-3.5 border-t border-[#e8e8e3] bg-white/90 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold text-slate-900 truncate">
              {topic.trim() ? topic.trim() : `${techniqueInfo.name} constellation`}
            </div>
            <div className="text-[11.5px] text-slate-500 truncate">
              {latestSnippet
                ? latestSnippet
                : active
                ? `Exploring through ${techniqueInfo.nodes.length} parallel lenses`
                : techniqueInfo.summary}
            </div>
          </div>
          <div className="text-[11.5px] font-mono tabular-nums text-slate-600 shrink-0">
            {signalCount > 0 ? `${signalCount} thoughts mapped` : `${techniqueInfo.nodes.length} lenses`}
          </div>
        </div>
      )}
    </div>
  );
};
