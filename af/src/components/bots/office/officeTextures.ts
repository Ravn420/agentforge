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

