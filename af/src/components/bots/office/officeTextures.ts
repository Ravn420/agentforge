import * as THREE from "three";
import type { BotKanbanItem, BotsSnapshot, KanbanColumn } from "../../../shared/botTypes";
import { COLUMN_META } from "./officeLayout";

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createOakParquetTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext("2d")!;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext("2d")!;

  ctx.fillStyle = "#c9b394";
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = "#b5b5b5";
  rctx.fillRect(0, 0, size, size);

  const plankRows = 8;
  const plankH = size / plankRows;
  const tones = ["#cfb99a", "#c4ab8a", "#d6c2a5", "#bda282", "#cbb496", "#c8af8f"];

  for (let row = 0; row < plankRows; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 128 + ((row * 37) % 64);
    for (let col = -1; col < 3; col++) {
      const plankW = 256;
      const x = col * plankW + offset;
      const tone = tones[(row * 5 + col + 8) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(x, y, plankW - 2, plankH - 2);

      // Subtle wood grain lines
      ctx.strokeStyle = "rgba(110, 82, 52, 0.08)";
      ctx.lineWidth = 1;
      for (let g = 0; g < 10; g++) {
        const gy = y + 4 + ((g * 6.1 + row * 2) % (plankH - 8));
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(
          x + plankW * 0.35,
          gy + ((g % 3) - 1) * 1.4,
          x + plankW * 0.7,
          gy - ((g % 2) - 0.5) * 1.6,
          x + plankW,
          gy
        );
        ctx.stroke();
      }

      // Plank seams
      ctx.fillStyle = "rgba(92, 68, 44, 0.25)";
      ctx.fillRect(x, y + plankH - 2, plankW, 2);
      ctx.fillRect(x + plankW - 2, y, 2, plankH);

      // Roughness variation per plank
      const rv = 148 + ((row * 13 + col * 19 + 40) % 44);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, plankW - 2, plankH - 2);
      rctx.fillStyle = "rgb(230,230,230)";
      rctx.fillRect(x, y + plankH - 2, plankW, 2);
    }
  }

  const map = configureTexture(colorCanvas, anisotropy, true);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5.5, 4);

  const roughnessMap = configureTexture(roughCanvas, anisotropy, false);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(5.5, 4);

  return { map, roughnessMap };
}

export function createLoungeRugTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#e6e9ee";
  ctx.fillRect(0, 0, w, h);

  // Subtle woven noise
  ctx.fillStyle = "rgba(71, 85, 105, 0.045)";
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 6) {
    ctx.fillStyle = "rgba(100, 116, 139, 0.03)";
    ctx.fillRect(x, 0, 1, h);
  }

  // Crisp architectural border
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, w - 68, h - 68);

  return configureTexture(canvas, anisotropy, true);
}

export function createPlasterTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f1f4f8";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const s = 2 + (i % 6);
    ctx.fillStyle =
      i % 2 === 0 ? "rgba(148,163,184,0.035)" : "rgba(255,255,255,0.22)";
    ctx.fillRect(x, y, s, s);
  }

  const tex = configureTexture(canvas, anisotropy, true);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  return tex;
}

export function createWindowSkyTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 384;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#7eb0df");
  grad.addColorStop(0.55, "#c9dff2");
  grad.addColorStop(0.84, "#eaf1f8");
  grad.addColorStop(1, "#dbe4ee");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft sunlit clouds
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  const clouds = [
    [140, 82, 95, 22],
    [480, 64, 120, 26],
    [820, 96, 110, 20],
  ];
  for (const [cx, cy, rx, ry] of clouds) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant atmospheric skyline silhouettes
  ctx.fillStyle = "#c2cfde";
  const farBuildings = [
    [0, 240, 75, 144],
    [82, 210, 58, 174],
    [152, 250, 90, 134],
    [255, 185, 65, 199],
    [340, 228, 105, 156],
    [468, 200, 74, 184],
    [560, 236, 92, 148],
    [668, 172, 68, 212],
    [752, 218, 96, 166],
    [864, 204, 78, 180],
    [954, 244, 70, 140],
  ];
  for (const [bx, by, bw, bh] of farBuildings) {
    ctx.fillRect(bx, by, bw, bh);
  }

  ctx.fillStyle = "#b0c0d2";
  const nearBuildings = [
    [40, 276, 62, 108],
    [195, 262, 82, 122],
    [392, 274, 76, 110],
    [612, 258, 66, 126],
    [806, 268, 86, 116],
  ];
  for (const [bx, by, bw, bh] of nearBuildings) {
    ctx.fillRect(bx, by, bw, bh);
  }

  return configureTexture(canvas, anisotropy, true);
}

export function createMonitorTexture(
  variant: 0 | 1 | 2,
  accentHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);

  // Top chrome bar
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, w, 18);
  ctx.fillStyle = accentHex;
  ctx.fillRect(10, 6, 28, 6);
  ctx.fillStyle = "#475569";
  ctx.fillRect(46, 6, 22, 6);

  if (variant === 0) {
    // Code editor
    ctx.fillStyle = "#162032";
    ctx.fillRect(0, 18, 48, h - 18);
    const widths = [92, 128, 76, 148, 104, 134, 88, 112, 64, 140];
    widths.forEach((lw, idx) => {
      const y = 28 + idx * 12;
      ctx.fillStyle = idx % 3 === 0 ? accentHex : idx % 2 === 0 ? "#94a3b8" : "#64748b";
      ctx.fillRect(58 + (idx % 3) * 10, y, lw, 5);
    });
  } else if (variant === 1) {
    // Studio dashboard
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(14, 30, 68, 44);
    ctx.fillRect(92, 30, 68, 44);
    ctx.fillRect(170, 30, 72, 44);
    ctx.fillStyle = accentHex;
    ctx.fillRect(20, 42, 40, 8);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(98, 42, 44, 8);
    ctx.fillStyle = "#34d399";
    ctx.fillRect(176, 42, 36, 8);

    // Chart bars
    const heights = [28, 46, 36, 54, 42, 60, 48, 52];
    heights.forEach((bh, i) => {
      ctx.fillStyle = i === 5 ? accentHex : "#334155";
      ctx.fillRect(18 + i * 28, 144 - bh, 18, bh);
    });
  } else {
    // Node / chat stream
    for (let i = 0; i < 4; i++) {
      const y = 28 + i * 31;
      ctx.fillStyle = i % 2 === 0 ? "#1e293b" : "#172554";
      ctx.fillRect(16, y, i % 2 === 0 ? 150 : 176, 22);
      ctx.fillStyle = i % 2 === 0 ? accentHex : "#94a3b8";
      ctx.fillRect(24, y + 8, i % 2 === 0 ? 84 : 112, 6);
    }
  }

  return configureTexture(canvas, anisotropy, true);
}

export function createNameplateTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 320;
  const h = 88;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 12, h);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  ctx.fillStyle = "#0f172a";
  ctx.font = "600 28px system-ui, -apple-system, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(title.slice(0, 18), 26, 33);

  ctx.fillStyle = "#475569";
  ctx.font = "500 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(subtitle.slice(0, 26), 26, 62);

  return configureTexture(canvas, anisotropy, true);
}

export function createKanbanBoardTexture(
  counts: Record<KanbanColumn, number>,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // Clean architectural board surface
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, w, h);

  // Header strip
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, 62);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 26px system-ui, -apple-system, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("Kanban Desk", 28, 31);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 18px system-ui, -apple-system, sans-serif";
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  ctx.fillText(`${total} active items · Live queue sync`, 214, 32);

  const cols: KanbanColumn[] = ["backlog", "queued", "running", "approval", "done"];
  const pad = 18;
  const gap = 14;
  const colW = (w - pad * 2 - gap * 4) / 5;

  cols.forEach((col, i) => {
    const x = pad + i * (colW + gap);
    const meta = COLUMN_META[col];

    // Column well
    ctx.fillStyle = "#eef2f6";
    ctx.fillRect(x, 82, colW, h - 102);

    // Top color header bar
    ctx.fillStyle = meta.headerBg;
    ctx.fillRect(x, 82, colW, 40);
    ctx.fillStyle = meta.colorHex;
    ctx.fillRect(x, 82, colW, 4);

    ctx.fillStyle = "#0f172a";
    ctx.font = "600 17px system-ui, -apple-system, sans-serif";
    ctx.fillText(meta.label, x + 12, 104);

    ctx.fillStyle = meta.colorHex;
    ctx.font = "700 17px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(counts[col] || 0), x + colW - 12, 104);
    ctx.textAlign = "left";

    if ((counts[col] || 0) === 0) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 14, 140, colW - 28, 66);
      ctx.setLineDash([]);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Empty", x + colW / 2, 174);
      ctx.textAlign = "left";
    }
  });

  return configureTexture(canvas, anisotropy, true);
}

export function createKanbanCardTexture(
  item: BotKanbanItem,
  botName: string,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 220;
  const h = 112;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const meta = COLUMN_META[item.column];

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = meta.colorHex;
  ctx.fillRect(0, 0, w, 10);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  ctx.fillStyle = "#0f172a";
  ctx.font = "600 18px system-ui, -apple-system, sans-serif";
  const words = item.title.split(/\s+/);
  let line1 = "";
  let line2 = "";
  for (const word of words) {
    if ((line1 + " " + word).trim().length <= 18) {
      line1 = (line1 + " " + word).trim();
    } else if ((line2 + " " + word).trim().length <= 18) {
      line2 = (line2 + " " + word).trim();
    }
  }
  ctx.fillText(line1 || "Task", 14, 38);
  if (line2) ctx.fillText(line2, 14, 60);

  ctx.fillStyle = "#64748b";
  ctx.font = "500 14px system-ui, -apple-system, sans-serif";
  ctx.fillText(botName.slice(0, 18), 14, 92);

  return configureTexture(canvas, anisotropy, true);
}

export function createStandupScreenTexture(
  snapshot: BotsSnapshot,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 640;
  const h = 360;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);

  // Subtle top bar
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, w, 52);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("Standup Overview", 24, 33);

  ctx.fillStyle = snapshot.mcpStatus.healthy ? "#34d399" : "#f59e0b";
  ctx.font = "500 15px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(
    snapshot.mcpStatus.healthy ? "MCP READY" : "MCP CHECK",
    w - 24,
    32
  );
  ctx.textAlign = "left";

  const pendingApprovals = snapshot.approvals.filter((a) => a.status === "pending").length;
  const queued = snapshot.kanban.filter((k) => k.column === "queued").length;
  const running = snapshot.kanban.filter((k) => k.column === "running").length;
  const enabledRoutines = snapshot.routines.filter((r) => r.enabled).length;

  const stats = [
    { label: "Bots", value: String(snapshot.bots.length), color: "#60a5fa" },
    { label: "Queued", value: String(queued), color: "#38bdf8" },
    { label: "Running", value: String(running), color: "#2dd4bf" },
    { label: "Approvals", value: String(pendingApprovals), color: "#fbbf24" },
  ];

  stats.forEach((s, i) => {
    const x = 24 + i * 150;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x, 78, 136, 98);
    ctx.fillStyle = s.color;
    ctx.fillRect(x, 78, 136, 4);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(s.label, x + 16, 108);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 38px ui-monospace, monospace";
    ctx.fillText(s.value, x + 16, 154);
  });

  // Lower activity rows
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("Active Workspace Summary", 24, 214);

  const lines = [
    `Skills loaded: ${snapshot.skills.length}  ·  Tools registered: ${snapshot.tools.length}`,
    `Group chat rooms: ${snapshot.groupChats.length}  ·  Active routines: ${enabledRoutines}/${snapshot.routines.length}`,
    `MCP calls: ${snapshot.mcpStatus.totalCalls}  ·  OAuth clients: ${snapshot.mcpStatus.clients.length}`,
  ];
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 16px system-ui, -apple-system, sans-serif";
  lines.forEach((line, i) => {
    ctx.fillText(line, 24, 250 + i * 32);
  });

  return configureTexture(canvas, anisotropy, true);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, "rgba(15, 23, 42, 0.34)");
  grad.addColorStop(0.55, "rgba(15, 23, 42, 0.14)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0.0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBrainArchiveTexture(
  pinnedTitles: string[],
  totalCount: number,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("Universal Brain", 22, 34);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 16px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "right";
  ctx.fillText(`${totalCount} notes`, 490, 33);
  ctx.textAlign = "left";

  const cards = pinnedTitles.length > 0 ? pinnedTitles.slice(0, 4) : ["No pinned notes yet"];
  cards.forEach((title, idx) => {
    const y = 76 + idx * 56;
    ctx.fillStyle = idx < pinnedTitles.length ? "#ffffff" : "#f1f5f9";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.fillRect(22, y, 468, 44);
    ctx.strokeRect(22, y, 468, 44);

    ctx.fillStyle = idx < pinnedTitles.length ? "#0f766e" : "#94a3b8";
    ctx.fillRect(22, y, 6, 44);

    ctx.fillStyle = "#0f172a";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    const clipped = title.length > 38 ? `${title.slice(0, 37)}…` : title;
    ctx.fillText(clipped, 42, y + 27);
  });

  return configureTexture(canvas, anisotropy, true);
}

export function createDuskSkyTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#374151");
  grad.addColorStop(0.45, "#6b5b73");
  grad.addColorStop(0.75, "#c08460");
  grad.addColorStop(1, "#e2a97e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Distant dusk skyline silhouette
  ctx.fillStyle = "rgba(30, 41, 59, 0.55)";
  const heights = [62, 95, 52, 118, 74, 88, 46, 108, 66, 92, 58, 84];
  heights.forEach((h, i) => {
    ctx.fillRect(i * 44, 256 - h, 38, h);
  });
  return configureTexture(canvas, anisotropy, true);
}

export function createNightSkyTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#0b1120");
  grad.addColorStop(0.6, "#172338");
  grad.addColorStop(1, "#233554");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle stars
  ctx.fillStyle = "rgba(226, 232, 240, 0.7)";
  for (let i = 0; i < 34; i++) {
    const sx = (i * 97 + 19) % 500;
    const sy = (i * 53 + 11) % 120;
    ctx.fillRect(sx, sy, i % 4 === 0 ? 2 : 1.5, i % 4 === 0 ? 2 : 1.5);
  }

  // Calm night skyline + warm window specks
  ctx.fillStyle = "#0f172a";
  const heights = [68, 102, 56, 126, 78, 94, 52, 112, 70, 96, 62, 88];
  heights.forEach((h, i) => {
    const bx = i * 44;
    ctx.fillRect(bx, 256 - h, 38, h);
    ctx.fillStyle = "rgba(253, 224, 71, 0.45)";
    for (let r = 0; r < 3; r++) {
      if ((i + r) % 2 === 0) ctx.fillRect(bx + 8 + r * 9, 256 - h + 14 + (i % 3) * 14, 4, 5);
    }
    ctx.fillStyle = "#0f172a";
  });
  return configureTexture(canvas, anisotropy, true);
}

export function createResearchBoardTexture(
  brainCount: number,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 640;
  const h = 384;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#0f766e";
  ctx.fillRect(0, 0, w, 56);
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 24px system-ui, -apple-system, sans-serif";
  ctx.fillText("Research Room", 22, 36);
  ctx.font = "500 15px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(`${brainCount} notes · Verified`, w - 22, 35);
  ctx.textAlign = "left";

  // Citation graph area
  ctx.fillStyle = "#f1f5f9";
  ctx.fillRect(22, 76, 366, 200);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 76, 366, 200);

  const nodes = [
    [90, 140], [185, 112], [285, 142], [140, 224], [245, 220], [340, 205],
  ];
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 2;
  [[0,1],[1,2],[0,3],[1,4],[2,5],[3,4],[4,5]].forEach(([a,b]) => {
    ctx.beginPath();
    ctx.moveTo(nodes[a][0], nodes[a][1]);
    ctx.lineTo(nodes[b][0], nodes[b][1]);
    ctx.stroke();
  });
  nodes.forEach(([nx, ny], idx) => {
    ctx.fillStyle = idx === 1 || idx === 4 ? "#0f766e" : "#0284c7";
    ctx.beginPath();
    ctx.arc(nx, ny, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 11px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(idx + 1), nx, ny + 4);
  });
  ctx.textAlign = "left";

  // Right evidence scorecard
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(406, 76, 212, 200);
  ctx.strokeStyle = "#cbd5e1";
  ctx.strokeRect(406, 76, 212, 200);
  ctx.fillStyle = "#0f172a";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("Citation Audit", 424, 106);

  const bars = [
    { label: "Grounded", pct: 0.92, color: "#0f766e" },
    { label: "Primary", pct: 0.78, color: "#0284c7" },
    { label: "Cross-check", pct: 0.84, color: "#15803d" },
  ];
  bars.forEach((b, i) => {
    const y = 132 + i * 44;
    ctx.fillStyle = "#475569";
    ctx.font = "500 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(b.label, 424, y);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(424, y + 8, 176, 12);
    ctx.fillStyle = b.color;
    ctx.fillRect(424, y + 8, 176 * b.pct, 12);
  });

  // Footer source strip
  ["[1] Primary docs", "[2] Benchmarks", "[3] Contradictions"].forEach((s, i) => {
    const x = 22 + i * 204;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, 296, 190, 62);
    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(x, 296, 190, 62);
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(x, 296, 6, 62);
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 14px system-ui, -apple-system, sans-serif";
    ctx.fillText(s, x + 18, 333);
  });

  return configureTexture(canvas, anisotropy, true);
}

export function createBrainstormBoardTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 640;
  const h = 384;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#fdfdfc";
  ctx.fillRect(0, 0, w, h);

  // Subtle dot grid
  ctx.fillStyle = "#cbd5e1";
  for (let y = 72; y < h - 16; y += 24) {
    for (let x = 24; x < w - 16; x += 24) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  ctx.fillStyle = "#4f46e5";
  ctx.fillRect(0, 0, w, 52);
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 23px system-ui, -apple-system, sans-serif";
  ctx.fillText("Brainstorming Lounge", 22, 34);
  ctx.font = "500 14px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText("IDEATE · CLUSTER · PRIORITIZE", w - 22, 33);
  ctx.textAlign = "left";

  // Connector arrows between mind-map notes
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);
  [[112, 148, 290, 185], [112, 268, 290, 185], [350, 185, 515, 138], [350, 185, 515, 258]].forEach(
    ([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  );
  ctx.setLineDash([]);

  const notes = [
    { x: 40, y: 92, w: 144, h: 100, bg: "#fef3c7", bar: "#d97706", title: "Problem", lines: ["User friction", "Latency spikes"] },
    { x: 40, y: 214, w: 144, h: 100, bg: "#e0e7ff", bar: "#4f46e5", title: "Concepts", lines: ["Live streams", "Smart routing"] },
    { x: 242, y: 128, w: 162, h: 122, bg: "#ccfbf1", bar: "#0f766e", title: "Core Bet", lines: ["Ship v1 fast", "Measure signal", "Keep it simple"] },
    { x: 454, y: 86, w: 148, h: 98, bg: "#dcfce7", bar: "#15803d", title: "Quick Wins", lines: ["Preset rooms", "Clean defaults"] },
    { x: 454, y: 212, w: 148, h: 98, bg: "#ffe4e6", bar: "#e11d48", title: "Risks", lines: ["Scope creep", "Edge cases"] },
  ];
  notes.forEach((n) => {
    ctx.fillStyle = n.bg;
    ctx.fillRect(n.x, n.y, n.w, n.h);
    ctx.fillStyle = n.bar;
    ctx.fillRect(n.x, n.y, n.w, 8);
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(n.title, n.x + 14, n.y + 30);
    ctx.fillStyle = "#475569";
    ctx.font = "500 13px system-ui, -apple-system, sans-serif";
    n.lines.forEach((l, li) => ctx.fillText(l, n.x + 14, n.y + 56 + li * 22));
  });

  return configureTexture(canvas, anisotropy, true);
}

export function createDevPipelineTexture(
  runningCount: number,
  queuedCount: number,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 640;
  const h = 384;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, w, 54);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("Development Office", 22, 34);
  ctx.fillStyle = "#34d399";
  ctx.font = "500 14px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(`RUN ${runningCount} · QUEUE ${queuedCount}`, w - 22, 34);
  ctx.textAlign = "left";

  // Pipeline stage boxes
  const stages = [
    { label: "Compile", status: "PASS", color: "#10b981" },
    { label: "Lint", status: "PASS", color: "#10b981" },
    { label: "Tests", status: runningCount > 0 ? "LIVE" : "READY", color: runningCount > 0 ? "#38bdf8" : "#10b981" },
    { label: "Deploy", status: "GATE", color: "#f59e0b" },
  ];
  stages.forEach((s, i) => {
    const x = 22 + i * 152;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x, 78, 138, 86);
    ctx.fillStyle = s.color;
    ctx.fillRect(x, 78, 138, 5);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(s.label, x + 16, 114);
    ctx.fillStyle = s.color;
    ctx.font = "700 14px ui-monospace, monospace";
    ctx.fillText(s.status, x + 16, 144);
  });

  // Code diff panel
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(22, 186, 596, 174);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 186, 596, 174);

  const lines = [
    { text: "  function buildWingRooms(scene, mats) {", color: "#94a3b8" },
    { text: "+   addDeepResearchLab(wing, mats.teal);", color: "#34d399" },
    { text: "+   addBrainstormingStudio(wing, mats.indigo);", color: "#34d399" },
    { text: "+   addDevelopmentWorkshop(wing, mats.blue);", color: "#34d399" },
    { text: "    return { rooms: 3, doorways: 3, status: 'ok' };", color: "#7dd3fc" },
    { text: "  }", color: "#94a3b8" },
  ];
  ctx.font = "500 15px ui-monospace, monospace";
  lines.forEach((l, i) => {
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, 38, 222 + i * 24);
  });

  return configureTexture(canvas, anisotropy, true);
}

export function createApprovalsScreenTexture(
  pendingCount: number,
  autoApprove: boolean,
  activeBotName: string,
  activeToolName: string,
  activeSummary: string,
  anisotropy: number
): THREE.CanvasTexture {
  const w = 768;
  const h = 480;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // Background gradient - sleek dark cyber / modern command aesthetic
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, "#090d16");
  bgGrad.addColorStop(1, "#030712");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Outer border with subtle glow
  ctx.strokeStyle = autoApprove ? "#059669" : pendingCount > 0 ? "#d97706" : "#2563eb";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Top header bar
  ctx.fillStyle = "#111827";
  ctx.fillRect(4, 4, w - 8, 64);
  ctx.fillStyle = "#38bdf8";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("🛡️ GOVERNANCE & APPROVALS CONSOLE", 24, 42);

  // Auto-approve mode badge (top right)
  const modeBadgeX = w - 240;
  if (autoApprove) {
    ctx.fillStyle = "#064e3b";
    ctx.fillRect(modeBadgeX, 16, 216, 40);
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 2;
    ctx.strokeRect(modeBadgeX, 16, 216, 40);
    ctx.fillStyle = "#34d399";
    ctx.font = "700 15px ui-monospace, monospace";
    ctx.fillText("⚡ AUTO-APPROVE: ON", modeBadgeX + 16, 42);
  } else {
    ctx.fillStyle = "#451a03";
    ctx.fillRect(modeBadgeX, 16, 216, 40);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2;
    ctx.strokeRect(modeBadgeX, 16, 216, 40);
    ctx.fillStyle = "#fbbf24";
    ctx.font = "700 15px ui-monospace, monospace";
    ctx.fillText("● MANUAL REVIEW", modeBadgeX + 24, 42);
  }

  // Main status card
  if (pendingCount > 0) {
    // Amber alert header
    ctx.fillStyle = "#1e1b18";
    ctx.fillRect(24, 88, w - 48, 88);
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 88, w - 48, 88);

    ctx.fillStyle = "#fbbf24";
    ctx.font = "800 32px ui-monospace, monospace";
    ctx.fillText(`${pendingCount} PENDING AUTHORIZATION${pendingCount > 1 ? "S" : ""}`, 44, 134);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "500 15px system-ui, -apple-system, sans-serif";
    ctx.fillText("Human-in-the-loop action gate requiring authorization", 44, 160);

    // Active item card
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(24, 196, w - 48, 180);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(24, 196, w - 48, 180);

    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 17px system-ui, -apple-system, sans-serif";
    ctx.fillText(`BOT: ${activeBotName || "Agent"}`, 44, 232);

    ctx.fillStyle = "#a855f7";
    ctx.font = "700 15px ui-monospace, monospace";
    ctx.fillText(`TOOL: ${activeToolName || "workspace_write"}`, 44, 266);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "500 16px system-ui, -apple-system, sans-serif";
    const summaryText = (activeSummary || "Awaiting verification...").slice(0, 68);
    ctx.fillText(summaryText, 44, 304);

    // Render interactive simulation buttons on screen
    ctx.fillStyle = "#065f46";
    ctx.fillRect(44, 328, 160, 36);
    ctx.fillStyle = "#34d399";
    ctx.font = "700 14px ui-monospace, monospace";
    ctx.fillText("✓ APPROVE", 82, 352);

    ctx.fillStyle = "#881337";
    ctx.fillRect(224, 328, 140, 36);
    ctx.fillStyle = "#fb7185";
    ctx.font = "700 14px ui-monospace, monospace";
    ctx.fillText("✕ DENY", 268, 352);
  } else {
    // All clear green status
    ctx.fillStyle = "#06281e";
    ctx.fillRect(24, 88, w - 48, 140);
    ctx.strokeStyle = "#059669";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 88, w - 48, 140);

    ctx.fillStyle = "#34d399";
    ctx.font = "800 34px ui-monospace, monospace";
    ctx.fillText("✓ ALL ACTIONS AUTHORIZED", 44, 148);
    ctx.fillStyle = "#a7f3d0";
    ctx.font = "500 17px system-ui, -apple-system, sans-serif";
    ctx.fillText("Governance queue is clear • Bots executing within policy bounds", 44, 188);

    // Quick policy status box
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(24, 248, w - 48, 128);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(24, 248, w - 48, 128);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      autoApprove
        ? "Auto-approve policy active: Tools execute seamlessly without human blocking."
        : "Manual review mode active: Risky tool mutations pause for human sign-off.",
      44,
      294
    );
    ctx.fillStyle = "#64748b";
    ctx.font = "500 14px ui-monospace, monospace";
    ctx.fillText("Security checks passed · Least-privilege role boundaries enforced", 44, 334);
  }

  // Interactive footer prompt
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(4, h - 68, w - 8, 64);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("👆 CLICK SCREEN TO MANUALLY APPROVE OR TOGGLE AUTO-APPROVE", w / 2, h - 28);
  ctx.textAlign = "left";

  return configureTexture(canvas, anisotropy, true);
}


