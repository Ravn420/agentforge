import {
  applyVariablesToTree,
  FIGMA_ICON_PATHS,
  normalizeDesignNode,
  resolvePaintColor,
  uid,
  VIEWPORT_DIMENSIONS,
  type CounterAxisAlign,
  type DesignConstraints,
  type DesignKitId,
  type DesignNode,
  type DesignNodeType,
  type DesignPaint,
  type DesignTokenKey,
  type DesignVariables,
  type DesignViewport,
  type LayoutMode,
  type LayoutSizing,
  type PrimaryAxisAlign,
  type StrokeSides,
} from "../shared/figmaTypes";

const TOKEN_KEYS: DesignTokenKey[] = [
  "bg",
  "surface",
  "surfaceAlt",
  "text",
  "textMuted",
  "primary",
  "primaryText",
  "border",
];

function expandHex(hex: string): string | null {
  const clean = String(hex || "").trim().replace("#", "");
  if (clean.length === 3 && /^[0-9a-fA-F]{3}$/.test(clean)) {
    return clean
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if ((clean.length === 6 || clean.length === 8) && /^[0-9a-fA-F]{6,8}$/.test(clean)) {
    return clean.slice(0, 6);
  }
  return null;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const full = expandHex(hex);
  if (!full) return null;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return null;
  return [r, g, b];
}

export function parseHexLuminance(hex: string): number | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const la = parseHexLuminance(hexA);
  const lb = parseHexLuminance(hexB);
  if (la === null || lb === null) return 4.5;
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function pickVectorPathForIntent(name: string): string {
  const lower = String(name || "").toLowerCase();
  if (/home|house/.test(lower)) return FIGMA_ICON_PATHS.home;
  if (/dash|grid|overview|board/.test(lower)) return FIGMA_ICON_PATHS.dashboard;
  if (/chart|metric|graph|stat|revenue|analytics|trend/.test(lower)) return FIGMA_ICON_PATHS.chart;
  if (/user|team|member|profile|avatar|account/.test(lower)) return FIGMA_ICON_PATHS.users;
  if (/set|gear|config|pref/.test(lower)) return FIGMA_ICON_PATHS.settings;
  if (/bell|notif|alert/.test(lower)) return FIGMA_ICON_PATHS.bell;
  if (/search|find|magnif|query/.test(lower)) return FIGMA_ICON_PATHS.search;
  if (/plus|add|new|create/.test(lower)) return FIGMA_ICON_PATHS.plus;
  if (/arrow|next|go|forward/.test(lower)) return FIGMA_ICON_PATHS.arrowRight;
  if (/check|done|success|valid/.test(lower)) return FIGMA_ICON_PATHS.check;
  if (/shield|sec|lock|trust|guard/.test(lower)) return FIGMA_ICON_PATHS.shield;
  if (/wallet|pay|bill|card|price|money/.test(lower)) return FIGMA_ICON_PATHS.wallet;
  if (/cal|date|sched/.test(lower)) return FIGMA_ICON_PATHS.calendar;
  if (/clock|time|hist|recent/.test(lower)) return FIGMA_ICON_PATHS.clock;
  if (/fold|dir|file|proj|doc/.test(lower)) return FIGMA_ICON_PATHS.folder;
  if (/zap|bolt|fast|energy|flash/.test(lower)) return FIGMA_ICON_PATHS.zap;
  if (/slider|filter|tune/.test(lower)) return FIGMA_ICON_PATHS.sliders;
  if (/star|rate|fav/.test(lower)) return FIGMA_ICON_PATHS.star;
  if (/heart|like/.test(lower)) return FIGMA_ICON_PATHS.heart;
  if (/play|run|demo/.test(lower)) return FIGMA_ICON_PATHS.play;
  if (/layer|stack|tree/.test(lower)) return FIGMA_ICON_PATHS.layers;
  return FIGMA_ICON_PATHS.sparkles;
}

export function findNearestDesignToken(
  hex: string,
  vars: DesignVariables,
  allowedTokens: DesignTokenKey[] = TOKEN_KEYS
): { token: DesignTokenKey; distance: number; hex: string } {
  const rgb = parseHexRgb(hex);
  let bestToken: DesignTokenKey = allowedTokens[0] || "surface";
  let bestDist = Infinity;

  for (const key of allowedTokens) {
    const tokenHex = vars[key];
    const tokenRgb = parseHexRgb(tokenHex);
    if (!rgb || !tokenRgb) {
      if (bestDist === Infinity) {
        bestToken = key;
        bestDist = 999;
      }
      continue;
    }
    const dr = rgb[0] - tokenRgb[0];
    const dg = rgb[1] - tokenRgb[1];
    const db = rgb[2] - tokenRgb[2];
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist < bestDist) {
      bestDist = dist;
      bestToken = key;
    }
  }
  return { token: bestToken, distance: Math.round(bestDist), hex: vars[bestToken] };
}

// ---------------------------------------------------------------------------
// Schema-First Skele-Code Representation (Semantic Intent Without Pixel Noise)
// ---------------------------------------------------------------------------

export interface SkeleCodeNode {
  id?: string;
  t: DesignNodeType;
  n: string;
  layout?: LayoutMode;
  wrap?: "NO_WRAP" | "WRAP";
  pos?: "AUTO" | "ABSOLUTE";
  justify?: PrimaryAxisAlign;
  align?: CounterAxisAlign;
  gap?: number;
  rowGap?: number;
  pad?: number | [number, number] | [number, number, number, number];
  size?: [LayoutSizing, LayoutSizing];
  w?: number;
  h?: number;
  x?: number;
  y?: number;
  constraints?: DesignConstraints;
  fill?: DesignTokenKey | { color: string; toToken?: DesignTokenKey; toColor?: string; angle?: number; opacity?: number };
  stroke?: { token?: DesignTokenKey; color?: string; weight?: number; sides?: StrokeSides };
  radius?: number;
  clip?: boolean;
  text?: string;
  textStyle?: {
    size: number;
    weight: 400 | 500 | 600 | 700 | 800;
    line?: number;
    align?: "LEFT" | "CENTER" | "RIGHT";
    transform?: "NONE" | "UPPERCASE" | "LOWERCASE" | "CAPITALIZE";
  };
  icon?: string;
  componentKey?: string;
  variants?: Record<string, string>;
  children?: SkeleCodeNode[];
}

export function isSkeleCodeNode(raw: unknown): raw is SkeleCodeNode {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  return typeof obj.t === "string" && typeof obj.n === "string";
}

function compactPadding(node: DesignNode): SkeleCodeNode["pad"] | undefined {
  const pt = Math.round(node.paddingTop || 0);
  const pr = Math.round(node.paddingRight || 0);
  const pb = Math.round(node.paddingBottom || 0);
  const pl = Math.round(node.paddingLeft || 0);
  if (pt === 0 && pr === 0 && pb === 0 && pl === 0) return undefined;
  if (pt === pr && pr === pb && pb === pl) return pt;
  if (pt === pb && pr === pl) return [pt, pl];
  return [pt, pr, pb, pl];
}

function compactFill(paint: DesignPaint | undefined): SkeleCodeNode["fill"] | undefined {
  if (!paint) return undefined;
  if (
    paint.type === "SOLID" &&
    paint.tokenRef &&
    (paint.opacity === undefined || paint.opacity >= 0.999)
  ) {
    return paint.tokenRef;
  }
  return {
    color: paint.tokenRef ? `$${paint.tokenRef}` : paint.color,
    ...(paint.gradientToTokenRef
      ? { toToken: paint.gradientToTokenRef }
      : paint.gradientToColor
        ? { toColor: paint.gradientToColor }
        : {}),
    ...(typeof paint.gradientAngle === "number" ? { angle: paint.gradientAngle } : {}),
    ...(typeof paint.opacity === "number" && paint.opacity < 0.999 ? { opacity: Number(paint.opacity.toFixed(2)) } : {}),
  };
}

export function compileToSkeleCode(node: DesignNode, vars: DesignVariables): SkeleCodeNode {
  const sizeH = node.layoutSizingHorizontal || (node.type === "TEXT" ? "HUG" : node.type === "VECTOR" ? "FIXED" : "FILL");
  const sizeV = node.layoutSizingVertical || (node.type === "VECTOR" ? "FIXED" : "HUG");

  const out: SkeleCodeNode = {
    id: node.id,
    t: node.type,
    n: node.name,
  };

  if (node.layoutMode && node.layoutMode !== "NONE") out.layout = node.layoutMode;
  if (node.layoutWrap === "WRAP") out.wrap = "WRAP";
  if (node.layoutPositioning === "ABSOLUTE") out.pos = "ABSOLUTE";
  if (node.primaryAxisAlignItems && node.primaryAxisAlignItems !== "MIN") {
    out.justify = node.primaryAxisAlignItems;
  }
  if (node.counterAxisAlignItems && node.counterAxisAlignItems !== "MIN") {
    out.align = node.counterAxisAlignItems;
  }
  if (node.itemSpacing && node.itemSpacing > 0) out.gap = Math.round(node.itemSpacing);
  if (node.layoutWrap === "WRAP" && typeof node.counterAxisSpacing === "number") {
    out.rowGap = Math.round(node.counterAxisSpacing);
  }
  const pad = compactPadding(node);
  if (pad !== undefined) out.pad = pad;

  out.size = [sizeH, sizeV];
  if (sizeH === "FIXED" || node.type === "VECTOR") out.w = Math.round(node.width);
  if (sizeV === "FIXED" || node.type === "VECTOR") out.h = Math.round(node.height);
  if (node.layoutPositioning === "ABSOLUTE") {
    out.x = Math.round(node.x || 0);
    out.y = Math.round(node.y || 0);
  }
  if (
    node.constraints &&
    (node.constraints.horizontal !== "LEFT" || node.constraints.vertical !== "TOP")
  ) {
    out.constraints = node.constraints;
  }

  const fill = compactFill(node.fills?.[0]);
  if (fill !== undefined) out.fill = fill;

  const stroke = node.strokes?.[0];
  if (stroke && (node.strokeWeight ?? 1) > 0) {
    out.stroke = {
      ...(stroke.tokenRef ? { token: stroke.tokenRef } : { color: stroke.color }),
      ...(node.strokeWeight && node.strokeWeight !== 1 ? { weight: node.strokeWeight } : {}),
      ...(node.strokeSides && node.strokeSides !== "ALL" ? { sides: node.strokeSides } : {}),
    };
  }
  if (node.cornerRadius && node.cornerRadius > 0 && node.type !== "ELLIPSE") {
    out.radius = Math.round(node.cornerRadius);
  }
  if (node.clipsContent) out.clip = true;

  if (node.type === "TEXT") {
    out.text = node.characters || "";
    const ts = node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 };
    out.textStyle = {
      size: ts.fontSize,
      weight: ts.fontWeight,
      ...(ts.lineHeight ? { line: ts.lineHeight } : {}),
      ...(ts.textAlign && ts.textAlign !== "LEFT" ? { align: ts.textAlign } : {}),
      ...(ts.textTransform && ts.textTransform !== "NONE" ? { transform: ts.textTransform } : {}),
    };
  }

  if (node.type === "VECTOR") {
    out.icon = node.svgPath || pickVectorPathForIntent(node.name);
  }
  if (node.componentKey) out.componentKey = node.componentKey;
  if (node.variantProperties && Object.keys(node.variantProperties).length > 0) {
    out.variants = node.variantProperties;
  }
  if (node.children && node.children.length > 0) {
    out.children = node.children.map((c) => compileToSkeleCode(c, vars));
  }
  return out;
}

export function formatSkeleCode(node: DesignNode, vars: DesignVariables): string {
  return JSON.stringify(
    {
      schema: "skele-code/v1",
      palette: vars.paletteName,
      mode: vars.mode,
      tree: compileToSkeleCode(node, vars),
    },
    null,
    2
  );
}

function expandSkeleFill(fill: SkeleCodeNode["fill"], vars: DesignVariables): DesignPaint[] | undefined {
  if (!fill) return undefined;
  if (typeof fill === "string") {
    const clean = fill.replace(/^\$/, "") as DesignTokenKey;
    if (TOKEN_KEYS.includes(clean)) {
      return [{ type: "SOLID", color: vars[clean], tokenRef: clean }];
    }
    return [{ type: "SOLID", color: fill }];
  }
  const rawColor = String(fill.color || "");
  const ref = rawColor.startsWith("$") ? (rawColor.slice(1) as DesignTokenKey) : undefined;
  const resolvedColor = ref && TOKEN_KEYS.includes(ref) ? vars[ref] : rawColor || vars.surface;
  if (fill.toToken || fill.toColor) {
    const toRef = fill.toToken && TOKEN_KEYS.includes(fill.toToken) ? fill.toToken : undefined;
    return [
      {
        type: "GRADIENT_LINEAR",
        color: resolvedColor,
        ...(ref && TOKEN_KEYS.includes(ref) ? { tokenRef: ref } : {}),
        gradientToColor: toRef ? vars[toRef] : fill.toColor || resolvedColor,
        ...(toRef ? { gradientToTokenRef: toRef } : {}),
        gradientAngle: fill.angle ?? 135,
        ...(typeof fill.opacity === "number" ? { opacity: fill.opacity } : {}),
      },
    ];
  }
  return [
    {
      type: "SOLID",
      color: resolvedColor,
      ...(ref && TOKEN_KEYS.includes(ref) ? { tokenRef: ref } : {}),
      ...(typeof fill.opacity === "number" ? { opacity: fill.opacity } : {}),
    },
  ];
}

function expandSkelePadding(pad: SkeleCodeNode["pad"], isRoot: boolean, isMobile: boolean) {
  if (typeof pad === "number") {
    return { paddingTop: pad, paddingRight: pad, paddingBottom: pad, paddingLeft: pad };
  }
  if (Array.isArray(pad) && pad.length === 2) {
    return { paddingTop: pad[0], paddingRight: pad[1], paddingBottom: pad[0], paddingLeft: pad[1] };
  }
  if (Array.isArray(pad) && pad.length === 4) {
    return { paddingTop: pad[0], paddingRight: pad[1], paddingBottom: pad[2], paddingLeft: pad[3] };
  }
  if (isRoot) {
    return {
      paddingTop: isMobile ? 20 : 28,
      paddingRight: isMobile ? 16 : 32,
      paddingBottom: isMobile ? 24 : 32,
      paddingLeft: isMobile ? 16 : 32,
    };
  }
  return { paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0 };
}

export function hydrateSkeleCodeToDesignNode(
  rawInput: unknown,
  vars: DesignVariables,
  viewport: DesignViewport,
  isRoot = true
): DesignNode {
  const unwrapped =
    rawInput && typeof rawInput === "object" && "tree" in (rawInput as Record<string, unknown>)
      ? (rawInput as Record<string, unknown>).tree
      : rawInput;

  if (!isSkeleCodeNode(unwrapped)) {
    return normalizeDesignNode(unwrapped, vars, isRoot);
  }

  const dims = VIEWPORT_DIMENSIONS[viewport] || VIEWPORT_DIMENSIONS.desktop;
  const isMobile = viewport === "mobile";

  const hydrate = (sk: SkeleCodeNode, rootFlag: boolean): DesignNode => {
    const padObj = expandSkelePadding(sk.pad, rootFlag, isMobile);
    const sizeH: LayoutSizing =
      sk.size?.[0] || (rootFlag ? "FIXED" : sk.t === "TEXT" ? "HUG" : sk.t === "VECTOR" ? "FIXED" : "FILL");
    const sizeV: LayoutSizing = sk.size?.[1] || (sk.t === "VECTOR" ? "FIXED" : "HUG");

    const rawNode: Record<string, unknown> = {
      id: sk.id || uid(sk.t.toLowerCase()),
      name: sk.n || sk.t,
      type: sk.t,
      width: rootFlag ? dims.width : typeof sk.w === "number" ? sk.w : sk.t === "VECTOR" ? 20 : 280,
      height: rootFlag ? dims.height : typeof sk.h === "number" ? sk.h : sk.t === "VECTOR" ? 20 : 48,
      ...(rootFlag ? { minHeight: dims.height } : {}),
      layoutMode: sk.layout || (sk.children && sk.children.length > 0 ? "VERTICAL" : "NONE"),
      ...(sk.wrap ? { layoutWrap: sk.wrap } : {}),
      ...(sk.pos ? { layoutPositioning: sk.pos } : {}),
      primaryAxisAlignItems: sk.justify || "MIN",
      counterAxisAlignItems: sk.align || (rootFlag ? "STRETCH" : "MIN"),
      itemSpacing: typeof sk.gap === "number" ? sk.gap : 12,
      ...(typeof sk.rowGap === "number" ? { counterAxisSpacing: sk.rowGap } : {}),
      ...padObj,
      layoutSizingHorizontal: sizeH,
      layoutSizingVertical: sizeV,
      ...(typeof sk.x === "number" ? { x: sk.x } : {}),
      ...(typeof sk.y === "number" ? { y: sk.y } : {}),
      ...(sk.constraints ? { constraints: sk.constraints } : {}),
      clipsContent: rootFlag ? true : Boolean(sk.clip),
      fills: expandSkeleFill(sk.fill, vars),
      ...(sk.stroke
        ? {
            strokes: [
              {
                type: "SOLID",
                color: sk.stroke.token ? vars[sk.stroke.token] : sk.stroke.color || vars.border,
                ...(sk.stroke.token ? { tokenRef: sk.stroke.token } : {}),
              },
            ],
            strokeWeight: sk.stroke.weight ?? 1,
            ...(sk.stroke.sides ? { strokeSides: sk.stroke.sides } : {}),
          }
        : {}),
      cornerRadius: typeof sk.radius === "number" ? sk.radius : sk.t === "ELLIPSE" ? 9999 : 0,
      ...(sk.t === "TEXT"
        ? {
            characters: sk.text || sk.n || "Text",
            textStyle: {
              fontFamily: (sk.textStyle?.size || 14) >= 17 ? vars.fontDisplay : vars.fontBody,
              fontSize: sk.textStyle?.size || 14,
              fontWeight: sk.textStyle?.weight || 400,
              lineHeight: sk.textStyle?.line || Math.round((sk.textStyle?.size || 14) * 1.35),
              textAlign: sk.textStyle?.align || "LEFT",
              ...(sk.textStyle?.transform ? { textTransform: sk.textStyle.transform } : {}),
            },
          }
        : {}),
      ...(sk.t === "VECTOR"
        ? {
            svgPath:
              sk.icon && /^[Mm]\s*-?\d/.test(sk.icon.trim())
                ? sk.icon.trim()
                : pickVectorPathForIntent(sk.icon || sk.n),
          }
        : {}),
      ...(sk.componentKey ? { componentKey: sk.componentKey } : {}),
      ...(sk.variants ? { variantProperties: sk.variants } : {}),
      ...(Array.isArray(sk.children) ? { children: sk.children.map((c) => hydrate(c, false)) } : {}),
    };

    return normalizeDesignNode(rawNode, vars, rootFlag);
  };

  return applyVariablesToTree(hydrate(unwrapped, isRoot), vars);
}

// ---------------------------------------------------------------------------
// Deterministic Recursive Layout & Constraint Solver
// ---------------------------------------------------------------------------

export interface SimulatedLayoutBox {
  nodeId: string;
  nodeName: string;
  width: number;
  height: number;
  parentInnerWidth: number;
  overflowsHorizontal: boolean;
  clipsVertical: boolean;
}

export interface LayoutSimulationResult {
  targetWidth: number;
  resizedTree: DesignNode;
  boxes: Map<string, SimulatedLayoutBox>;
  overflowNodeIds: string[];
  clipNodeIds: string[];
}

function estimateTextWidth(node: DesignNode): number {
  const text = (node.characters || "").trim();
  if (!text) return 0;
  const fs = node.textStyle?.fontSize || 14;
  const longestLine = text.split("\n").reduce((max, line) => Math.max(max, line.length), 0);
  return Math.round(longestLine * fs * 0.56);
}

function estimateTextHeight(node: DesignNode, maxWidth: number): number {
  const text = (node.characters || "").trim();
  const fs = node.textStyle?.fontSize || 14;
  const lh = Math.max(node.textStyle?.lineHeight || Math.round(fs * 1.3), fs);
  if (!text) return lh;
  const charsPerLine = Math.max(6, Math.floor(maxWidth / Math.max(6, fs * 0.54)));
  let totalLines = 0;
  for (const line of text.split("\n")) {
    totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
  }
  return Math.max(lh, totalLines * lh);
}

function solveAbsoluteConstraint1D(
  pos: number,
  size: number,
  parentOrig: number,
  parentTarget: number,
  constraint: string | undefined,
  startEdge: "LEFT" | "TOP",
  endEdge: "RIGHT" | "BOTTOM",
  spanBoth: "LEFT_RIGHT" | "TOP_BOTTOM"
): { pos: number; size: number } {
  if (parentOrig <= 0 || parentOrig === parentTarget) return { pos, size };
  const c = constraint || startEdge;
  if (c === endEdge) {
    const rightMargin = parentOrig - (pos + size);
    return { pos: Math.round(parentTarget - rightMargin - size), size };
  }
  if (c === "CENTER") {
    const origCenter = pos + size / 2;
    const offset = origCenter - parentOrig / 2;
    return { pos: Math.round(parentTarget / 2 + offset - size / 2), size };
  }
  if (c === spanBoth) {
    const rightMargin = parentOrig - (pos + size);
    const nextSize = Math.max(16, Math.round(parentTarget - pos - rightMargin));
    return { pos, size: nextSize };
  }
  if (c === "SCALE") {
    const ratio = parentTarget / parentOrig;
    return {
      pos: Math.round(pos * ratio),
      size: Math.max(12, Math.round(size * ratio)),
    };
  }
  return { pos, size };
}

export function simulateTreeLayoutAtWidth(
  root: DesignNode,
  targetWidth: number,
  baselineWidth = root.width || 1200
): LayoutSimulationResult {
  const boxes = new Map<string, SimulatedLayoutBox>();
  const overflowNodeIds: string[] = [];
  const clipNodeIds: string[] = [];

  const isCompactTarget = targetWidth <= 480;

  const solveNode = (
    node: DesignNode,
    allocatedWidth: number,
    parentOrigWidth: number,
    parentInnerWidth: number,
    parentLayout: "NONE" | "HORIZONTAL" | "VERTICAL",
    isRoot: boolean
  ): { node: DesignNode; resolvedW: number; resolvedH: number } => {
    if (node.visible === false) {
      return { node, resolvedW: 0, resolvedH: 0 };
    }

    // Root adjustments for compact viewports
    const padLeft = isRoot && isCompactTarget ? Math.min(16, node.paddingLeft ?? 16) : node.paddingLeft ?? 0;
    const padRight = isRoot && isCompactTarget ? Math.min(16, node.paddingRight ?? 16) : node.paddingRight ?? 0;
    const padTop = node.paddingTop ?? 0;
    const padBottom = node.paddingBottom ?? 0;

    if (node.type === "TEXT") {
      const horiz = node.layoutSizingHorizontal || "HUG";
      const naturalW = Math.max(16, estimateTextWidth(node));
      const resolvedW =
        horiz === "FILL"
          ? Math.max(24, allocatedWidth)
          : horiz === "FIXED"
            ? Math.max(16, node.width)
            : Math.min(Math.max(24, allocatedWidth), Math.max(naturalW, Math.min(node.width || naturalW, allocatedWidth)));
      const resolvedH =
        node.layoutSizingVertical === "FIXED"
          ? Math.max(16, node.height)
          : estimateTextHeight(node, Math.max(24, resolvedW));

      const overflows = horiz === "FIXED" && resolvedW > parentInnerWidth + 2;
      if (overflows) overflowNodeIds.push(node.id);
      boxes.set(node.id, {
        nodeId: node.id,
        nodeName: node.name,
        width: resolvedW,
        height: resolvedH,
        parentInnerWidth,
        overflowsHorizontal: overflows,
        clipsVertical: false,
      });

      return {
        node: {
          ...node,
          width: resolvedW,
          height: resolvedH,
        },
        resolvedW,
        resolvedH,
      };
    }

    if (node.type === "VECTOR" || !node.children || node.children.length === 0) {
      let nextX = node.x || 0;
      let nextY = node.y || 0;
      let resolvedW = node.width || 24;
      let resolvedH = node.height || 24;

      if (!isRoot && (parentLayout === "NONE" || node.layoutPositioning === "ABSOLUTE")) {
        const solvedH = solveAbsoluteConstraint1D(
          nextX,
          resolvedW,
          parentOrigWidth,
          parentInnerWidth,
          node.constraints?.horizontal,
          "LEFT",
          "RIGHT",
          "LEFT_RIGHT"
        );
        nextX = solvedH.pos;
        resolvedW = solvedH.size;
      } else if (node.type !== "VECTOR") {
        if (node.layoutSizingHorizontal === "FILL") {
          resolvedW = Math.max(16, allocatedWidth);
        } else if (node.layoutSizingHorizontal === "FIXED") {
          resolvedW = Math.max(8, node.width);
        } else {
          resolvedW = Math.min(allocatedWidth, Math.max(16, node.width));
        }
      }

      const overflows =
        !isRoot &&
        node.layoutPositioning !== "ABSOLUTE" &&
        node.layoutSizingHorizontal !== "FILL" &&
        resolvedW > parentInnerWidth + 2;
      if (overflows) overflowNodeIds.push(node.id);

      boxes.set(node.id, {
        nodeId: node.id,
        nodeName: node.name,
        width: resolvedW,
        height: resolvedH,
        parentInnerWidth,
        overflowsHorizontal: overflows,
        clipsVertical: false,
      });

      return {
        node: {
          ...node,
          x: nextX,
          y: nextY,
          width: resolvedW,
          height: resolvedH,
        },
        resolvedW,
        resolvedH,
      };
    }

    // Container node
    let nextX = node.x || 0;
    let nextY = node.y || 0;
    let containerW = isRoot ? targetWidth : allocatedWidth;

    if (!isRoot) {
      if (parentLayout === "NONE" || node.layoutPositioning === "ABSOLUTE") {
        const solvedH = solveAbsoluteConstraint1D(
          nextX,
          node.width,
          parentOrigWidth,
          parentInnerWidth,
          node.constraints?.horizontal,
          "LEFT",
          "RIGHT",
          "LEFT_RIGHT"
        );
        nextX = solvedH.pos;
        containerW = solvedH.size;
      } else if (node.layoutSizingHorizontal === "FIXED") {
        containerW = Math.max(24, node.width);
      } else if (node.layoutSizingHorizontal === "FILL") {
        containerW = Math.max(24, allocatedWidth);
      } else {
        containerW = Math.min(Math.max(24, allocatedWidth), Math.max(24, node.width || allocatedWidth));
      }
    }

    const innerW = Math.max(16, containerW - padLeft - padRight);
    const lm = node.layoutMode || "NONE";
    const gap = Math.max(0, node.itemSpacing ?? 0);
    const rowGap = Math.max(0, node.counterAxisSpacing ?? gap);

    const visibleKids = node.children.filter((c) => c.visible !== false);
    const flowKids = lm === "NONE" ? [] : visibleKids.filter((c) => c.layoutPositioning !== "ABSOLUTE");
    const absKids = lm === "NONE" ? visibleKids : visibleKids.filter((c) => c.layoutPositioning === "ABSOLUTE");

    const solvedKidsMap = new Map<string, { node: DesignNode; resolvedW: number; resolvedH: number }>();

    if (lm === "HORIZONTAL" && flowKids.length > 0) {
      const fills = flowKids.filter((c) => (c.layoutSizingHorizontal || "FILL") === "FILL");
      let fixedUsed = 0;
      for (const kid of flowKids) {
        if ((kid.layoutSizingHorizontal || "FILL") !== "FILL") {
          const kw =
            kid.type === "TEXT"
              ? Math.min(innerW, Math.max(kid.width || 60, estimateTextWidth(kid)))
              : Math.max(16, kid.width || 80);
          fixedUsed += kw;
        }
      }
      const totalGap = gap * Math.max(0, flowKids.length - 1);
      const remainingForFills = Math.max(40 * Math.max(1, fills.length), innerW - fixedUsed - totalGap);
      const perFillW = fills.length > 0 ? Math.floor(remainingForFills / fills.length) : innerW;

      for (const kid of flowKids) {
        const kidAlloc =
          (kid.layoutSizingHorizontal || "FILL") === "FILL"
            ? node.layoutWrap === "WRAP"
              ? Math.max(120, Math.min(innerW, kid.width || perFillW))
              : Math.max(32, perFillW)
            : Math.max(16, kid.width || innerW);
        const solved = solveNode(kid, kidAlloc, node.width || baselineWidth, innerW, lm, false);
        solvedKidsMap.set(kid.id, solved);
      }
    } else {
      for (const kid of flowKids) {
        const solved = solveNode(kid, innerW, node.width || baselineWidth, innerW, lm, false);
        solvedKidsMap.set(kid.id, solved);
      }
    }

    for (const kid of absKids) {
      const solved = solveNode(kid, innerW, node.width || baselineWidth, innerW, "NONE", false);
      solvedKidsMap.set(kid.id, solved);
    }

    // Measure aggregate content dimensions & detect horizontal row overflow
    let contentW = 0;
    let contentH = 0;
    if (lm === "HORIZONTAL") {
      if (node.layoutWrap === "WRAP") {
        let rowW = 0;
        let rowH = 0;
        let maxRowW = 0;
        let rowsTotalH = 0;
        for (const kid of flowKids) {
          const s = solvedKidsMap.get(kid.id);
          if (!s) continue;
          if (rowW > 0 && rowW + gap + s.resolvedW > innerW + 1) {
            maxRowW = Math.max(maxRowW, rowW);
            rowsTotalH += rowH + rowGap;
            rowW = s.resolvedW;
            rowH = s.resolvedH;
          } else {
            rowW = rowW === 0 ? s.resolvedW : rowW + gap + s.resolvedW;
            rowH = Math.max(rowH, s.resolvedH);
          }
        }
        maxRowW = Math.max(maxRowW, rowW);
        rowsTotalH += rowH;
        contentW = maxRowW;
        contentH = rowsTotalH;
      } else {
        let sumW = 0;
        let maxH = 0;
        for (let i = 0; i < flowKids.length; i++) {
          const s = solvedKidsMap.get(flowKids[i].id);
          if (!s) continue;
          sumW += s.resolvedW + (i > 0 ? gap : 0);
          maxH = Math.max(maxH, s.resolvedH);
        }
        contentW = sumW;
        contentH = maxH;
      }
    } else if (lm === "VERTICAL") {
      let maxW = 0;
      let sumH = 0;
      for (let i = 0; i < flowKids.length; i++) {
        const s = solvedKidsMap.get(flowKids[i].id);
        if (!s) continue;
        maxW = Math.max(maxW, s.resolvedW);
        sumH += s.resolvedH + (i > 0 ? gap : 0);
      }
      contentW = maxW;
      contentH = sumH;
    } else {
      for (const kid of absKids) {
        const s = solvedKidsMap.get(kid.id);
        if (!s) continue;
        contentW = Math.max(contentW, (s.node.x || 0) + s.resolvedW);
        contentH = Math.max(contentH, (s.node.y || 0) + s.resolvedH);
      }
    }

    const totalContentH = padTop + padBottom + contentH;
    const resolvedH =
      node.layoutSizingVertical === "FIXED"
        ? Math.max(16, node.height || totalContentH)
        : isRoot
          ? Math.max(node.minHeight || node.height || 400, totalContentH)
          : Math.max(node.minHeight || 0, totalContentH);

    // Check overflows & rigid clipping
    const containerOverflowsParent =
      !isRoot && node.layoutPositioning !== "ABSOLUTE" && containerW > parentInnerWidth + 2;
    const nonWrappingRowOverflow =
      lm === "HORIZONTAL" && node.layoutWrap !== "WRAP" && contentW > innerW + 4;
    const overflowsHorizontal = containerOverflowsParent || nonWrappingRowOverflow;

    if (overflowsHorizontal && !overflowNodeIds.includes(node.id)) {
      overflowNodeIds.push(node.id);
    }

    const clipsVertical =
      !isRoot &&
      node.layoutSizingVertical === "FIXED" &&
      Boolean(node.clipsContent) &&
      totalContentH > (node.height || 0) + 4;
    if (clipsVertical) {
      clipNodeIds.push(node.id);
    }

    boxes.set(node.id, {
      nodeId: node.id,
      nodeName: node.name,
      width: containerW,
      height: resolvedH,
      parentInnerWidth,
      overflowsHorizontal,
      clipsVertical,
    });

    const nextChildren = node.children.map((c) => solvedKidsMap.get(c.id)?.node || c);

    return {
      node: {
        ...node,
        x: nextX,
        y: nextY,
        width: containerW,
        height: resolvedH,
        paddingLeft: padLeft,
        paddingRight: padRight,
        children: nextChildren,
      },
      resolvedW: containerW,
      resolvedH,
    };
  };

  const solvedRoot = solveNode(root, targetWidth, baselineWidth, targetWidth, "VERTICAL", true);

  return {
    targetWidth,
    resizedTree: solvedRoot.node,
    boxes,
    overflowNodeIds,
    clipNodeIds,
  };
}

// ---------------------------------------------------------------------------
// Deterministic Integrity & Token Recovery Auditor
// ---------------------------------------------------------------------------

export interface ResizeScoreSummary {
  width: number;
  label: string;
  overflowCount: number;
  clipCount: number;
  passed: boolean;
}

export interface DesignAuditIssue {
  id: string;
  nodeId: string;
  nodeName: string;
  severity: "error" | "warn";
  category: "overflow" | "clip" | "token" | "contrast" | "vector";
  viewportWidth?: number;
  message: string;
}

export interface DesignIntegrityAudit {
  overallIntegrityPct: number;
  tokenRecoveryPct: number;
  boundPaints: number;
  totalPaints: number;
  contrastPassPct: number;
  contrastPassed: number;
  contrastTotal: number;
  autoLayoutPct: number;
  autoLayoutFrames: number;
  totalFrames: number;
  nodeCount: number;
  resizeScores: ResizeScoreSummary[];
  issues: DesignAuditIssue[];
}

export function auditDesignTreeIntegrity(
  root: DesignNode,
  vars: DesignVariables,
  widths: number[] = [390, 768, 1200]
): DesignIntegrityAudit {
  const issues: DesignAuditIssue[] = [];
  let totalPaints = 0;
  let boundPaints = 0;
  let contrastTotal = 0;
  let contrastPassed = 0;
  let totalFrames = 0;
  let autoLayoutFrames = 0;
  let nodeCount = 0;

  const walkAudit = (node: DesignNode, parentBgHex: string, isRoot: boolean) => {
    if (node.visible === false) return;
    nodeCount += 1;

    if (
      node.type === "FRAME" ||
      node.type === "COMPONENT" ||
      node.type === "INSTANCE" ||
      node.type === "GROUP"
    ) {
      totalFrames += 1;
      if (node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL") {
        autoLayoutFrames += 1;
      }
    }

    // 1. Audit Paint Token Bindings
    const fill = node.fills?.[0];
    if (fill && fill.color !== "transparent") {
      totalPaints += 1;
      if (fill.tokenRef && vars[fill.tokenRef]) {
        boundPaints += 1;
      } else {
        issues.push({
          id: `tok_fill_${node.id}`,
          nodeId: node.id,
          nodeName: node.name,
          severity: "warn",
          category: "token",
          message: `Unbound fill color (${fill.color}) on "${node.name}"`,
        });
      }
    }

    const stroke = node.strokes?.[0];
    if (stroke && (node.strokeWeight ?? 1) > 0 && stroke.color !== "transparent") {
      totalPaints += 1;
      if (stroke.tokenRef && vars[stroke.tokenRef]) {
        boundPaints += 1;
      } else {
        issues.push({
          id: `tok_stroke_${node.id}`,
          nodeId: node.id,
          nodeName: node.name,
          severity: "warn",
          category: "token",
          message: `Unbound stroke color (${stroke.color}) on "${node.name}"`,
        });
      }
    }

    // Resolve background inherited by children
    const resolvedFill = fill ? resolvePaintColor(fill, vars) : "";
    const ownBgHex =
      node.type !== "TEXT" && node.type !== "VECTOR" && resolvedFill && resolvedFill !== "transparent"
        ? resolvedFill
        : parentBgHex;

    // 2. Audit Text WCAG Contrast
    if (node.type === "TEXT") {
      contrastTotal += 1;
      const fgHex = fill ? resolvePaintColor(fill, vars) : vars.text;
      const fs = node.textStyle?.fontSize || 14;
      const fw = node.textStyle?.fontWeight || 400;
      const isLarge = fs >= 24 || (fs >= 18 && fw >= 700);
      const minRatio = isLarge ? 3.0 : 4.5;
      const ratio = computeContrastRatio(fgHex, parentBgHex);
      if (ratio >= minRatio) {
        contrastPassed += 1;
      } else {
        issues.push({
          id: `contrast_${node.id}`,
          nodeId: node.id,
          nodeName: node.name,
          severity: ratio < 3.0 ? "error" : "warn",
          category: "contrast",
          message: `Contrast ${ratio}:1 below WCAG AA (${minRatio}:1) on "${node.name}"`,
        });
      }
    }

    // 3. Audit Vector SVG Hygiene
    if (node.type === "VECTOR") {
      const validSvg =
        typeof node.svgPath === "string" &&
        /^[Mm]\s*-?\d/.test(node.svgPath.trim()) &&
        node.svgPath.trim().length >= 8;
      if (!validSvg) {
        issues.push({
          id: `vec_${node.id}`,
          nodeId: node.id,
          nodeName: node.name,
          severity: "warn",
          category: "vector",
          message: `Vector icon "${node.name}" lacks a valid SVG path`,
        });
      }
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        walkAudit(child, ownBgHex, isRoot && false);
      }
    }
  };

  walkAudit(root, vars.bg, true);

  // 4. Multi-width Recursive Resize Stress Test
  const resizeScores: ResizeScoreSummary[] = [];
  const seenOverflowPairs = new Set<string>();

  for (const w of widths) {
    const sim = simulateTreeLayoutAtWidth(root, w, root.width || 1200);
    const label = w <= 420 ? `Mobile ${w}px` : w <= 840 ? `Tablet ${w}px` : `Desktop ${w}px`;
    resizeScores.push({
      width: w,
      label,
      overflowCount: sim.overflowNodeIds.length,
      clipCount: sim.clipNodeIds.length,
      passed: sim.overflowNodeIds.length === 0 && sim.clipNodeIds.length === 0,
    });

    for (const nodeId of sim.overflowNodeIds) {
      const box = sim.boxes.get(nodeId);
      const key = `${nodeId}::${w}`;
      if (box && !seenOverflowPairs.has(key)) {
        seenOverflowPairs.add(key);
        issues.push({
          id: `ov_${w}_${nodeId}`,
          nodeId,
          nodeName: box.nodeName,
          severity: "error",
          category: "overflow",
          viewportWidth: w,
          message: `Layout drift at ${w}px: "${box.nodeName}" (${Math.round(box.width)}px) exceeds container (${Math.round(box.parentInnerWidth)}px)`,
        });
      }
    }

    for (const nodeId of sim.clipNodeIds) {
      const box = sim.boxes.get(nodeId);
      if (box) {
        issues.push({
          id: `clip_${w}_${nodeId}`,
          nodeId,
          nodeName: box.nodeName,
          severity: "warn",
          category: "clip",
          viewportWidth: w,
          message: `Fixed-height container "${box.nodeName}" clips children at ${w}px`,
        });
      }
    }
  }

  const tokenRecoveryPct = totalPaints === 0 ? 100 : Math.round((boundPaints / totalPaints) * 100);
  const contrastPassPct = contrastTotal === 0 ? 100 : Math.round((contrastPassed / contrastTotal) * 100);
  const autoLayoutPct = totalFrames === 0 ? 100 : Math.round((autoLayoutFrames / totalFrames) * 100);
  const resizePassRate =
    resizeScores.length === 0
      ? 100
      : Math.round((resizeScores.filter((r) => r.passed).length / resizeScores.length) * 100);

  const overallIntegrityPct = Math.round(
    tokenRecoveryPct * 0.35 + contrastPassPct * 0.35 + resizePassRate * 0.3
  );

  // Sort errors first, then warnings
  issues.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "error" ? -1 : 1;
    return (a.viewportWidth || 9999) - (b.viewportWidth || 9999);
  });

  return {
    overallIntegrityPct,
    tokenRecoveryPct,
    boundPaints,
    totalPaints,
    contrastPassPct,
    contrastPassed,
    contrastTotal,
    autoLayoutPct,
    autoLayoutFrames,
    totalFrames,
    nodeCount,
    resizeScores,
    issues,
  };
}

// ---------------------------------------------------------------------------
// Deterministic Auto-Repairs (Token Recovery + Anti-Drift)
// ---------------------------------------------------------------------------

export function recoverDesignTokens(
  root: DesignNode,
  vars: DesignVariables
): { root: DesignNode; recoveredCount: number } {
  let recoveredCount = 0;

  const visit = (node: DesignNode, parentBgHex: string, parentTokenRef?: DesignTokenKey): DesignNode => {
    let nextFills = node.fills ? node.fills.map((f) => ({ ...f })) : undefined;
    let nextStrokes = node.strokes ? node.strokes.map((s) => ({ ...s })) : undefined;

    if (nextFills && nextFills[0] && nextFills[0].color !== "transparent") {
      const f = nextFills[0];
      if (!f.tokenRef || !vars[f.tokenRef]) {
        if (node.type === "TEXT") {
          const candidates: DesignTokenKey[] =
            parentTokenRef === "primary" ? ["primaryText", "text"] : ["text", "textMuted", "primary", "primaryText"];
          const nearest = findNearestDesignToken(f.color, vars, candidates);
          // Only snap if contrast remains safe (>= 3.5)
          const safeToken =
            computeContrastRatio(nearest.hex, parentBgHex) >= 3.5
              ? nearest.token
              : computeContrastRatio(vars.text, parentBgHex) >= computeContrastRatio(vars.primaryText, parentBgHex)
                ? "text"
                : "primaryText";
          nextFills[0] = { ...f, tokenRef: safeToken, color: vars[safeToken] };
          recoveredCount += 1;
        } else if (node.type === "VECTOR") {
          const candidates: DesignTokenKey[] =
            parentTokenRef === "primary" ? ["primaryText"] : ["primary", "text", "textMuted", "primaryText"];
          const nearest = findNearestDesignToken(f.color, vars, candidates);
          nextFills[0] = { ...f, tokenRef: nearest.token, color: vars[nearest.token] };
          recoveredCount += 1;
        } else {
          const candidates: DesignTokenKey[] = ["bg", "surface", "surfaceAlt", "primary", "border"];
          const nearest = findNearestDesignToken(f.color, vars, candidates);
          nextFills[0] = { ...f, tokenRef: nearest.token, color: vars[nearest.token] };
          recoveredCount += 1;
        }
      }
    }

    if (nextStrokes && nextStrokes[0] && (node.strokeWeight ?? 1) > 0 && nextStrokes[0].color !== "transparent") {
      const s = nextStrokes[0];
      if (!s.tokenRef || !vars[s.tokenRef]) {
        const nearest = findNearestDesignToken(s.color, vars, ["border", "primary", "surfaceAlt", "textMuted"]);
        nextStrokes[0] = { ...s, tokenRef: nearest.token, color: vars[nearest.token] };
        recoveredCount += 1;
      }
    }

    const ownFill = nextFills?.[0];
    const ownBgHex =
      node.type !== "TEXT" && node.type !== "VECTOR" && ownFill
        ? resolvePaintColor(ownFill, vars)
        : parentBgHex;
    const ownToken = node.type !== "TEXT" && node.type !== "VECTOR" ? ownFill?.tokenRef : parentTokenRef;

    return {
      ...node,
      ...(nextFills ? { fills: nextFills } : {}),
      ...(nextStrokes ? { strokes: nextStrokes } : {}),
      ...(node.children
        ? { children: node.children.map((c) => visit(c, ownBgHex, ownToken)) }
        : {}),
    };
  };

  const nextRoot = applyVariablesToTree(visit(root, vars.bg, "bg"), vars);
  return { root: nextRoot, recoveredCount };
}

export function repairLayoutDriftAndContrast(
  root: DesignNode,
  vars: DesignVariables
): { root: DesignNode; fixedCount: number } {
  let fixedCount = 0;

  const visit = (
    node: DesignNode,
    parentBgHex: string,
    parentTokenRef: DesignTokenKey | undefined,
    isRoot: boolean,
    overflowSet: Set<string>,
    clipSet: Set<string>
  ): DesignNode => {
    let next = { ...node };

    // 1. Vector path repair
    if (next.type === "VECTOR") {
      const validSvg =
        typeof next.svgPath === "string" &&
        /^[Mm]\s*-?\d/.test(next.svgPath.trim()) &&
        next.svgPath.trim().length >= 8;
      if (!validSvg) {
        next.svgPath = pickVectorPathForIntent(next.name);
        fixedCount += 1;
      }
      return next;
    }

    // 2. Text contrast & width overflow repair
    if (next.type === "TEXT") {
      if (
        (next.layoutSizingHorizontal === "FIXED" && (next.width || 0) > 200) ||
        overflowSet.has(next.id)
      ) {
        next.layoutSizingHorizontal = "FILL";
        fixedCount += 1;
      }
      const fill = next.fills?.[0];
      const fgHex = fill ? resolvePaintColor(fill, vars) : vars.text;
      const fs = next.textStyle?.fontSize || 14;
      const fw = next.textStyle?.fontWeight || 400;
      const minRatio = fs >= 24 || (fs >= 18 && fw >= 700) ? 3.0 : 4.5;
      if (computeContrastRatio(fgHex, parentBgHex) < minRatio) {
        if (parentTokenRef === "primary") {
          next.fills = [{ type: "SOLID", color: vars.primaryText, tokenRef: "primaryText" }];
        } else {
          const textRatio = computeContrastRatio(vars.text, parentBgHex);
          const primaryTextRatio = computeContrastRatio(vars.primaryText, parentBgHex);
          if (textRatio >= minRatio) {
            next.fills = [{ type: "SOLID", color: vars.text, tokenRef: "text" }];
          } else if (primaryTextRatio >= minRatio) {
            next.fills = [{ type: "SOLID", color: vars.primaryText, tokenRef: "primaryText" }];
          } else {
            const lum = parseHexLuminance(parentBgHex) ?? 0.5;
            next.fills = [{ type: "SOLID", color: lum < 0.35 ? "#ffffff" : "#0f172a" }];
          }
        }
        fixedCount += 1;
      }
      return next;
    }

    // 3. Layout Drift & Clipping Repairs
    if (!isRoot && next.layoutPositioning !== "ABSOLUTE") {
      if (
        (next.layoutSizingHorizontal === "FIXED" && (next.width || 0) > 240) ||
        overflowSet.has(next.id)
      ) {
        next.layoutSizingHorizontal = "FILL";
        next.width = Math.min(next.width || 320, 320);
        fixedCount += 1;
      }
      if (
        clipSet.has(next.id) ||
        (next.layoutSizingVertical === "FIXED" &&
          next.clipsContent &&
          Array.isArray(next.children) &&
          next.children.length > 0)
      ) {
        next.layoutSizingVertical = "HUG";
        next.minHeight = next.minHeight || next.height;
        fixedCount += 1;
      }
    }

    if (
      next.layoutMode === "HORIZONTAL" &&
      next.layoutWrap !== "WRAP" &&
      Array.isArray(next.children) &&
      next.children.length >= 2
    ) {
      const childSum =
        next.children.reduce((acc, c) => acc + (c.width || 100), 0) +
        (next.itemSpacing || 0) * Math.max(0, next.children.length - 1);
      if (childSum > 330 || overflowSet.has(next.id)) {
        next.layoutWrap = "WRAP";
        next.counterAxisSpacing = next.counterAxisSpacing ?? Math.max(10, next.itemSpacing ?? 12);
        fixedCount += 1;
      }
    }

    const ownFill = next.fills?.[0];
    const ownBgHex = ownFill ? resolvePaintColor(ownFill, vars) : parentBgHex;
    const ownToken = ownFill?.tokenRef || parentTokenRef;

    if (Array.isArray(next.children)) {
      next.children = next.children.map((c) => {
        const repairedChild = visit(c, ownBgHex, ownToken, false, overflowSet, clipSet);
        if (
          next.layoutWrap === "WRAP" &&
          repairedChild.type !== "TEXT" &&
          repairedChild.type !== "VECTOR" &&
          repairedChild.width > 300
        ) {
          repairedChild.width = 300;
          fixedCount += 1;
        }
        return repairedChild;
      });
    }

    return next;
  };

  let current = visit(root, vars.bg, "bg", true, new Set(), new Set());

  // Second pass using simulated 390px/768px/1200px overflow & clip sets to eliminate residual drift
  for (const width of [390, 768, 1200]) {
    const sim = simulateTreeLayoutAtWidth(current, width, current.width || 1200);
    if (sim.overflowNodeIds.length > 0 || sim.clipNodeIds.length > 0) {
      current = visit(
        current,
        vars.bg,
        "bg",
        true,
        new Set(sim.overflowNodeIds),
        new Set(sim.clipNodeIds)
      );
    }
  }

  const nextRoot = applyVariablesToTree(current, vars);
  return { root: nextRoot, fixedCount };
}

// ---------------------------------------------------------------------------
// Proprietary Prompt-to-Component Corpus Types
// ---------------------------------------------------------------------------

export interface DesignCorpusEntry {
  id: string;
  title: string;
  prompt: string;
  kit: DesignKitId;
  viewport: DesignViewport;
  mode: "light" | "dark";
  nodeCount: number;
  integrityPct: number;
  tokenRecoveryPct: number;
  skeleCode: SkeleCodeNode;
  variables: DesignVariables;
  createdAt: string;
}
