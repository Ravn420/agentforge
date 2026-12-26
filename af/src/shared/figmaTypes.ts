export type DesignNodeType =
  | "FRAME"
  | "GROUP"
  | "COMPONENT"
  | "INSTANCE"
  | "RECTANGLE"
  | "ELLIPSE"
  | "TEXT"
  | "VECTOR";

export type LayoutMode = "NONE" | "HORIZONTAL" | "VERTICAL";
export type PrimaryAxisAlign = "MIN" | "CENTER" | "MAX" | "SPACE_BETWEEN";
export type CounterAxisAlign = "MIN" | "CENTER" | "MAX" | "STRETCH";
export type LayoutSizing = "FIXED" | "HUG" | "FILL";

export type DesignTokenKey =
  | "bg"
  | "surface"
  | "surfaceAlt"
  | "text"
  | "textMuted"
  | "primary"
  | "primaryText"
  | "border";

export interface DesignPaint {
  type: "SOLID" | "GRADIENT_LINEAR" | "IMAGE";
  color: string;
  opacity?: number;
  tokenRef?: DesignTokenKey;
  gradientToColor?: string;
  gradientToTokenRef?: DesignTokenKey;
  gradientAngle?: number;
  imageUrl?: string;
  imageFit?: "cover" | "contain";
}

export interface DesignEffect {
  type: "DROP_SHADOW" | "INNER_SHADOW" | "LAYER_BLUR" | "BACKGROUND_BLUR";
  color: string;
  offsetX: number;
  offsetY: number;
  blur: number;
  spread?: number;
  visible?: boolean;
}

export type BlendMode = "NORMAL" | "MULTIPLY" | "SCREEN" | "OVERLAY" | "DARKEN" | "LIGHTEN";

export type ConstraintHorizontal = "LEFT" | "RIGHT" | "CENTER" | "LEFT_RIGHT" | "SCALE";
export type ConstraintVertical = "TOP" | "BOTTOM" | "CENTER" | "TOP_BOTTOM" | "SCALE";

export interface DesignConstraints {
  horizontal: ConstraintHorizontal;
  vertical: ConstraintVertical;
}

export interface CornerRadii {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

export interface DesignInteraction {
  id: string;
  trigger: "ON_CLICK" | "ON_HOVER";
  action: "NAVIGATE_TO" | "OPEN_OVERLAY" | "BACK" | "SCROLL_TO";
  destinationPageId?: string;
  destinationNodeId?: string;
  transition?: "INSTANT" | "DISSOLVE" | "SLIDE_LEFT";
}

export interface DesignTextStyle {
  fontFamily?: string;
  fontSize: number;
  fontWeight: 400 | 500 | 600 | 700 | 800;
  lineHeight: number;
  letterSpacing?: number;
  textAlign?: "LEFT" | "CENTER" | "RIGHT";
  textTransform?: "NONE" | "UPPERCASE" | "LOWERCASE" | "CAPITALIZE";
}

export type StrokeSides = "ALL" | "TOP" | "BOTTOM" | "LEFT" | "RIGHT";

export interface DesignNode {
  id: string;
  name: string;
  type: DesignNodeType;
  visible?: boolean;
  locked?: boolean;
  x?: number;
  y?: number;
  width: number;
  height: number;
  minHeight?: number;
  layoutMode?: LayoutMode;
  layoutWrap?: "NO_WRAP" | "WRAP";
  layoutPositioning?: "AUTO" | "ABSOLUTE";
  counterAxisSpacing?: number;
  primaryAxisAlignItems?: PrimaryAxisAlign;
  counterAxisAlignItems?: CounterAxisAlign;
  itemSpacing?: number;
  individualPadding?: boolean;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  layoutSizingHorizontal?: LayoutSizing;
  layoutSizingVertical?: LayoutSizing;
  constraints?: DesignConstraints;
  clipsContent?: boolean;
  fills?: DesignPaint[];
  strokes?: DesignPaint[];
  strokeWeight?: number;
  strokeSides?: StrokeSides;
  cornerRadius?: number;
  cornerRadii?: CornerRadii;
  opacity?: number;
  blendMode?: BlendMode;
  effects?: DesignEffect[];
  characters?: string;
  textStyle?: DesignTextStyle;
  componentKey?: string;
  masterComponentId?: string;
  componentSetId?: string;
  variantProperties?: Record<string, string>;
  variantDefinitions?: Record<string, string[]>;
  interactions?: DesignInteraction[];
  svgPath?: string;
  children?: DesignNode[];
}

export type DesignKitId = "simple-ds" | "saas-wireframe" | "editorial-web" | "mobile-app";
export type DesignViewport = "desktop" | "tablet" | "mobile";

export interface DesignVariables {
  mode: "light" | "dark";
  kit: DesignKitId;
  paletteName: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  border: string;
  radiusBase: number;
  spacingScale: number;
  fontDisplay: string;
  fontBody: string;
}

export interface DesignPage {
  id: string;
  name: string;
  viewport: DesignViewport;
  root: DesignNode;
}

export interface DesignDocument {
  id: string;
  ownerId?: string;
  name: string;
  updatedAt: string;
  kit: DesignKitId;
  variables: DesignVariables;
  activePageId: string;
  pages: DesignPage[];
  components?: DesignNode[];
  projectId?: string;
  projectName?: string;
  projectScanSummary?: string;
  implementedPath?: string;
}

export const FIGMA_ICON_PATHS: Record<string, string> = {
  home: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z",
  dashboard: "M3 3h8v9H3zm10 0h8v5h-8zm0 7h8v11h-8zM3 14h8v7H3z",
  chart: "M4 19h16M7 16v-5m5 5V7m5 9v-7",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-3.87m-4-12a4 4 0 0 1 0 7.75",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m7.4-1.5l1.6-1.2-2-3.5-1.9.6a7.6 7.6 0 0 0-1.6-.9L15 6.5h-6l-.5 2a7.6 7.6 0 0 0-1.6.9L5 8.8l-2 3.5 1.6 1.2a7.6 7.6 0 0 0 0 1.9L3 16.6l2 3.5 1.9-.6a7.6 7.6 0 0 0 1.6.9l.5 2h6l.5-2a7.6 7.6 0 0 0 1.6-.9l1.9.6 2-3.5-1.6-1.2a7 7 0 0 0 0-1.9z",
  bell: "M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9m-4.27 13a2 2 0 0 1-3.46 0",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16m10 2l-4.35-4.35",
  plus: "M12 5v14M5 12h14",
  arrowRight: "M5 12h14m-6-6l6 6-6 6",
  check: "M20 6L9 17l-5-5",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  sparkles: "M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1z",
  wallet: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm13 5h5",
  calendar: "M4 6h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1m4-4v4m8-4v4M3 10h18",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18m0-13v5l3 2",
  folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  zap: "M13 2L3 14h9l-1 8 10-12h-9z",
  sliders: "M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M1 14h6m2-6h6m2 8h6",
  star: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  heart: "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z",
  play: "M6 4l14 8-14 8V4z",
  layers: "M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
};

export interface DesignAvailableModel {
  id: string;
  name: string;
  provider: string;
  badge: string;
  reason: string;
}

export interface ProjectDesignScanResult {
  success: boolean;
  projectId: string;
  projectName: string;
  framework: string;
  scannedFilesCount: number;
  scannedPaths: string[];
  routes: string[];
  components: string[];
  designTokens: {
    fonts: string[];
    colors: string[];
    cssVariables: string[];
    hasTailwind: boolean;
  };
  packageDependencies: string[];
  tasksSummary: string[];
  recommendedScreens: string[];
  architectureSummary: string;
  scanBrief: string;
  scannedAt: string;
}

export interface DesignKitPreset {
  id: DesignKitId;
  name: string;
  subtitle: string;
  defaultViewport: DesignViewport;
  light: Omit<DesignVariables, "mode" | "kit">;
  dark: Omit<DesignVariables, "mode" | "kit">;
}

export const VIEWPORT_DIMENSIONS: Record<DesignViewport, { width: number; height: number; label: string }> = {
  desktop: { width: 1200, height: 820, label: "Desktop 1200×820" },
  tablet: { width: 768, height: 960, label: "Tablet 768×960" },
  mobile: { width: 390, height: 844, label: "Mobile 390×844" },
};

export const DESIGN_PALETTES: Array<{
  id: string;
  name: string;
  light: Pick<DesignVariables, "bg" | "surface" | "surfaceAlt" | "text" | "textMuted" | "primary" | "primaryText" | "border">;
  dark: Pick<DesignVariables, "bg" | "surface" | "surfaceAlt" | "text" | "textMuted" | "primary" | "primaryText" | "border">;
}> = [
  {
    id: "figma-blue",
    name: "Studio Cobalt",
    light: {
      bg: "#f8fafc",
      surface: "#ffffff",
      surfaceAlt: "#f1f5f9",
      text: "#0f172a",
      textMuted: "#64748b",
      primary: "#0d99ff",
      primaryText: "#ffffff",
      border: "#e2e8f0",
    },
    dark: {
      bg: "#09090b",
      surface: "#18181b",
      surfaceAlt: "#27272a",
      text: "#fafafa",
      textMuted: "#a1a1aa",
      primary: "#38bdf8",
      primaryText: "#09090b",
      border: "#27272a",
    },
  },
  {
    id: "emerald-ops",
    name: "Emerald Ops",
    light: {
      bg: "#f7faf8",
      surface: "#ffffff",
      surfaceAlt: "#edf5f0",
      text: "#0d1f16",
      textMuted: "#52685d",
      primary: "#059669",
      primaryText: "#ffffff",
      border: "#d7e7de",
    },
    dark: {
      bg: "#07110c",
      surface: "#0f1e16",
      surfaceAlt: "#172d21",
      text: "#ecfdf5",
      textMuted: "#94b5a3",
      primary: "#10b981",
      primaryText: "#052e16",
      border: "#1f3a2b",
    },
  },
  {
    id: "warm-editorial",
    name: "Warm Ink",
    light: {
      bg: "#faf8f5",
      surface: "#ffffff",
      surfaceAlt: "#f3efe8",
      text: "#1c1917",
      textMuted: "#78716c",
      primary: "#c2410c",
      primaryText: "#ffffff",
      border: "#e7e2d8",
    },
    dark: {
      bg: "#12100e",
      surface: "#1c1917",
      surfaceAlt: "#292524",
      text: "#fafaf9",
      textMuted: "#a8a29e",
      primary: "#fb923c",
      primaryText: "#1c1917",
      border: "#322d29",
    },
  },
  {
    id: "slate-mono",
    name: "Monochrome",
    light: {
      bg: "#fafafa",
      surface: "#ffffff",
      surfaceAlt: "#f4f4f5",
      text: "#111827",
      textMuted: "#6b7280",
      primary: "#111827",
      primaryText: "#ffffff",
      border: "#e5e7eb",
    },
    dark: {
      bg: "#0a0a0a",
      surface: "#141414",
      surfaceAlt: "#202020",
      text: "#f5f5f5",
      textMuted: "#9ca3af",
      primary: "#f5f5f5",
      primaryText: "#0a0a0a",
      border: "#262626",
    },
  },
];

export const FONT_PAIRINGS = [
  { id: "jakarta-public", name: "Plus Jakarta + Public Sans", display: "Plus Jakarta Sans", body: "Public Sans" },
  { id: "jakarta-mono", name: "Plus Jakarta + JetBrains Mono", display: "Plus Jakarta Sans", body: "JetBrains Mono" },
  { id: "system-clean", name: "System Sans + Mono", display: "system-ui", body: "system-ui" },
];

export const DESIGN_KIT_PRESETS: Record<DesignKitId, DesignKitPreset> = {
  "simple-ds": {
    id: "simple-ds",
    name: "Simple Design System",
    subtitle: "Figma Auto Layout components, clean tokens & balanced grids",
    defaultViewport: "desktop",
    light: {
      paletteName: "Studio Cobalt",
      ...DESIGN_PALETTES[0].light,
      radiusBase: 12,
      spacingScale: 1,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
    dark: {
      paletteName: "Studio Cobalt",
      ...DESIGN_PALETTES[0].dark,
      radiusBase: 12,
      spacingScale: 1,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
  },
  "saas-wireframe": {
    id: "saas-wireframe",
    name: "SaaS Analytics Kit",
    subtitle: "Data-dense dashboards, KPI strips, action bars & tables",
    defaultViewport: "desktop",
    light: {
      paletteName: "Monochrome",
      ...DESIGN_PALETTES[3].light,
      radiusBase: 8,
      spacingScale: 0.9,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
    dark: {
      paletteName: "Monochrome",
      ...DESIGN_PALETTES[3].dark,
      radiusBase: 8,
      spacingScale: 0.9,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
  },
  "editorial-web": {
    id: "editorial-web",
    name: "Editorial Web",
    subtitle: "High-contrast headlines, generous breathing room & warm ink",
    defaultViewport: "desktop",
    light: {
      paletteName: "Warm Ink",
      ...DESIGN_PALETTES[2].light,
      radiusBase: 6,
      spacingScale: 1.15,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
    dark: {
      paletteName: "Warm Ink",
      ...DESIGN_PALETTES[2].dark,
      radiusBase: 6,
      spacingScale: 1.15,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
  },
  "mobile-app": {
    id: "mobile-app",
    name: "Mobile Touch App",
    subtitle: "390px Auto Layout stacks, sticky headers & touch cards",
    defaultViewport: "mobile",
    light: {
      paletteName: "Emerald Ops",
      ...DESIGN_PALETTES[1].light,
      radiusBase: 16,
      spacingScale: 1,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
    dark: {
      paletteName: "Emerald Ops",
      ...DESIGN_PALETTES[1].dark,
      radiusBase: 16,
      spacingScale: 1,
      fontDisplay: "Plus Jakarta Sans",
      fontBody: "Public Sans",
    },
  },
};

export function uid(prefix = "node"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36).slice(-4)}`;
}

export function createVariablesForKit(kit: DesignKitId, mode: "light" | "dark" = "light"): DesignVariables {
  const preset = DESIGN_KIT_PRESETS[kit] || DESIGN_KIT_PRESETS["simple-ds"];
  const base = mode === "dark" ? preset.dark : preset.light;
  return {
    mode,
    kit,
    ...base,
  };
}

export function resolvePaintColor(paint: DesignPaint | undefined, vars: DesignVariables): string {
  if (!paint) return "transparent";
  if (paint.tokenRef && vars[paint.tokenRef]) {
    return vars[paint.tokenRef];
  }
  return paint.color || "transparent";
}

export function resolvePaintBackground(paint: DesignPaint | undefined, vars: DesignVariables): string {
  if (!paint) return "transparent";
  const fromColor = hexWithOpacity(resolvePaintColor(paint, vars), paint.opacity ?? 1);
  if (paint.type === "GRADIENT_LINEAR") {
    const rawTo =
      paint.gradientToTokenRef && vars[paint.gradientToTokenRef]
        ? vars[paint.gradientToTokenRef]
        : paint.gradientToColor || resolvePaintColor(paint, vars);
    const toColor = hexWithOpacity(rawTo, paint.opacity ?? 1);
    const angle = typeof paint.gradientAngle === "number" ? paint.gradientAngle : 135;
    return `linear-gradient(${angle}deg, ${fromColor} 0%, ${toColor} 100%)`;
  }
  return fromColor;
}

export function hexWithOpacity(hex: string, opacity = 1): string {
  if (!hex || hex === "transparent") return "transparent";
  if (opacity >= 0.999) return hex;
  const clean = hex.replace("#", "");
  if (clean.length !== 6 && clean.length !== 3) return hex;
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return hex;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, opacity)).toFixed(2)})`;
}

export interface AssetComponentDefinition {
  key: string;
  name: string;
  category: "Layout" | "Data" | "Controls" | "Mobile";
  description: string;
  build: (vars: DesignVariables) => DesignNode;
}

export const ASSET_COMPONENTS: AssetComponentDefinition[] = [
  {
    key: "nav-header",
    name: "Navigation Header",
    category: "Layout",
    description: "Horizontal Auto Layout header with brand mark, links & CTA",
    build: (v) => ({
      id: uid("cmp"),
      name: "Header / Navigation",
      type: "COMPONENT",
      width: 1120,
      height: 64,
      layoutMode: "HORIZONTAL",
      primaryAxisAlignItems: "SPACE_BETWEEN",
      counterAxisAlignItems: "CENTER",
      itemSpacing: 24,
      paddingTop: 14,
      paddingRight: 24,
      paddingBottom: 14,
      paddingLeft: 24,
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "HUG",
      fills: [{ type: "SOLID", color: v.surface, tokenRef: "surface" }],
      strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
      strokeWeight: 1,
      cornerRadius: v.radiusBase,
      children: [
        {
          id: uid("grp"),
          name: "Brand Lockup",
          type: "FRAME",
          width: 160,
          height: 28,
          layoutMode: "HORIZONTAL",
          primaryAxisAlignItems: "MIN",
          counterAxisAlignItems: "CENTER",
          itemSpacing: 10,
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          children: [
            {
              id: uid("rect"),
              name: "Logo Mark",
              type: "RECTANGLE",
              width: 24,
              height: 24,
              cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.5)),
              fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
            },
            {
              id: uid("txt"),
              name: "Brand Name",
              type: "TEXT",
              width: 110,
              height: 22,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              characters: "Northstar",
              fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
              textStyle: { fontFamily: v.fontDisplay, fontSize: 16, fontWeight: 700, lineHeight: 22 },
            },
          ],
        },
        {
          id: uid("nav"),
          name: "Nav Links",
          type: "FRAME",
          width: 260,
          height: 24,
          layoutMode: "HORIZONTAL",
          primaryAxisAlignItems: "CENTER",
          counterAxisAlignItems: "CENTER",
          itemSpacing: 24,
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          children: [
            {
              id: uid("txt"),
              name: "Link / Overview",
              type: "TEXT",
              width: 64,
              height: 20,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              characters: "Overview",
              fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
              textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 600, lineHeight: 20 },
            },
            {
              id: uid("txt"),
              name: "Link / Pricing",
              type: "TEXT",
              width: 48,
              height: 20,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              characters: "Pricing",
              fills: [{ type: "SOLID", color: v.textMuted, tokenRef: "textMuted" }],
              textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 500, lineHeight: 20 },
            },
            {
              id: uid("txt"),
              name: "Link / Docs",
              type: "TEXT",
              width: 36,
              height: 20,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              characters: "Docs",
              fills: [{ type: "SOLID", color: v.textMuted, tokenRef: "textMuted" }],
              textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 500, lineHeight: 20 },
            },
          ],
        },
        {
          id: uid("btn"),
          name: "Primary CTA",
          type: "INSTANCE",
          componentKey: "button-primary",
          width: 124,
          height: 36,
          layoutMode: "HORIZONTAL",
          primaryAxisAlignItems: "CENTER",
          counterAxisAlignItems: "CENTER",
          paddingTop: 8,
          paddingRight: 16,
          paddingBottom: 8,
          paddingLeft: 16,
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.75)),
          fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
          children: [
            {
              id: uid("txt"),
              name: "Label",
              type: "TEXT",
              width: 92,
              height: 20,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              characters: "Get started",
              fills: [{ type: "SOLID", color: v.primaryText, tokenRef: "primaryText" }],
              textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 600, lineHeight: 20 },
            },
          ],
        },
      ],
    }),
  },
  {
    key: "hero-section",
    name: "Hero Section",
    category: "Layout",
    description: "Vertical Auto Layout headline, subcopy & dual actions",
    build: (v) => ({
      id: uid("hero"),
      name: "Section / Hero",
      type: "FRAME",
      width: 1120,
      height: 280,
      layoutMode: "VERTICAL",
      primaryAxisAlignItems: "MIN",
      counterAxisAlignItems: "MIN",
      itemSpacing: 16,
      paddingTop: 40,
      paddingRight: 40,
      paddingBottom: 40,
      paddingLeft: 40,
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "HUG",
      fills: [{ type: "SOLID", color: v.surface, tokenRef: "surface" }],
      strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
      strokeWeight: 1,
      cornerRadius: v.radiusBase,
      children: [
        {
          id: uid("txt"),
          name: "Eyebrow",
          type: "TEXT",
          width: 180,
          height: 18,
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          characters: "PRODUCTION RELEASE 2.4",
          fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
          textStyle: { fontFamily: v.fontBody, fontSize: 11, fontWeight: 700, lineHeight: 16, letterSpacing: 1.2 },
        },
        {
          id: uid("txt"),
          name: "Hero Headline",
          type: "TEXT",
          width: 680,
          height: 44,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "Ship structured interfaces faster with shared tokens",
          fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
          textStyle: { fontFamily: v.fontDisplay, fontSize: 34, fontWeight: 700, lineHeight: 42 },
        },
        {
          id: uid("txt"),
          name: "Hero Subhead",
          type: "TEXT",
          width: 620,
          height: 44,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "Compose responsive Auto Layout stacks, bind live design variables, and inspect production React code in one workspace.",
          fills: [{ type: "SOLID", color: v.textMuted, tokenRef: "textMuted" }],
          textStyle: { fontFamily: v.fontBody, fontSize: 15, fontWeight: 400, lineHeight: 22 },
        },
        {
          id: uid("row"),
          name: "Action Row",
          type: "FRAME",
          width: 320,
          height: 40,
          layoutMode: "HORIZONTAL",
          primaryAxisAlignItems: "MIN",
          counterAxisAlignItems: "CENTER",
          itemSpacing: 12,
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          children: [
            {
              id: uid("btn"),
              name: "Button / Primary",
              type: "INSTANCE",
              componentKey: "button-primary",
              width: 140,
              height: 40,
              layoutMode: "HORIZONTAL",
              primaryAxisAlignItems: "CENTER",
              counterAxisAlignItems: "CENTER",
              paddingTop: 10,
              paddingRight: 18,
              paddingBottom: 10,
              paddingLeft: 18,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.75)),
              fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
              children: [
                {
                  id: uid("txt"),
                  name: "Label",
                  type: "TEXT",
                  width: 104,
                  height: 20,
                  layoutSizingHorizontal: "HUG",
                  layoutSizingVertical: "HUG",
                  characters: "Start designing",
                  fills: [{ type: "SOLID", color: v.primaryText, tokenRef: "primaryText" }],
                  textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 600, lineHeight: 20 },
                },
              ],
            },
            {
              id: uid("btn"),
              name: "Button / Secondary",
              type: "INSTANCE",
              componentKey: "button-secondary",
              width: 130,
              height: 40,
              layoutMode: "HORIZONTAL",
              primaryAxisAlignItems: "CENTER",
              counterAxisAlignItems: "CENTER",
              paddingTop: 10,
              paddingRight: 18,
              paddingBottom: 10,
              paddingLeft: 18,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.75)),
              fills: [{ type: "SOLID", color: v.surfaceAlt, tokenRef: "surfaceAlt" }],
              strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
              strokeWeight: 1,
              children: [
                {
                  id: uid("txt"),
                  name: "Label",
                  type: "TEXT",
                  width: 94,
                  height: 20,
                  layoutSizingHorizontal: "HUG",
                  layoutSizingVertical: "HUG",
                  characters: "Inspect tokens",
                  fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
                  textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 600, lineHeight: 20 },
                },
              ],
            },
          ],
        },
      ],
    }),
  },
  {
    key: "metric-card",
    name: "Metric KPI Card",
    category: "Data",
    description: "KPI figure with label, delta & soft surface framing",
    build: (v) => ({
      id: uid("card"),
      name: "Card / Metric",
      type: "COMPONENT",
      componentKey: "metric-card",
      width: 260,
      height: 128,
      layoutMode: "VERTICAL",
      primaryAxisAlignItems: "SPACE_BETWEEN",
      counterAxisAlignItems: "MIN",
      itemSpacing: 10,
      paddingTop: 20,
      paddingRight: 20,
      paddingBottom: 20,
      paddingLeft: 20,
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "HUG",
      fills: [{ type: "SOLID", color: v.surface, tokenRef: "surface" }],
      strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
      strokeWeight: 1,
      cornerRadius: v.radiusBase,
      effects: [{ type: "DROP_SHADOW", color: "#00000014", offsetX: 0, offsetY: 4, blur: 14, spread: 0, visible: true }],
      children: [
        {
          id: uid("txt"),
          name: "Metric Label",
          type: "TEXT",
          width: 160,
          height: 18,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "Monthly Recurring Revenue",
          fills: [{ type: "SOLID", color: v.textMuted, tokenRef: "textMuted" }],
          textStyle: { fontFamily: v.fontBody, fontSize: 12, fontWeight: 500, lineHeight: 18 },
        },
        {
          id: uid("txt"),
          name: "Metric Value",
          type: "TEXT",
          width: 160,
          height: 36,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "$148,920",
          fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
          textStyle: { fontFamily: v.fontDisplay, fontSize: 28, fontWeight: 700, lineHeight: 34 },
        },
        {
          id: uid("txt"),
          name: "Metric Delta",
          type: "TEXT",
          width: 140,
          height: 18,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "+18.4% vs last 30d",
          fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
          textStyle: { fontFamily: v.fontBody, fontSize: 12, fontWeight: 600, lineHeight: 18 },
        },
      ],
    }),
  },
  {
    key: "pricing-card",
    name: "Pricing Tier Card",
    category: "Data",
    description: "Structured pricing tier with feature list & CTA button",
    build: (v) => ({
      id: uid("price"),
      name: "Card / Pricing Tier",
      type: "COMPONENT",
      componentKey: "pricing-card",
      width: 320,
      height: 290,
      layoutMode: "VERTICAL",
      primaryAxisAlignItems: "SPACE_BETWEEN",
      counterAxisAlignItems: "MIN",
      itemSpacing: 14,
      paddingTop: 24,
      paddingRight: 24,
      paddingBottom: 24,
      paddingLeft: 24,
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "HUG",
      fills: [{ type: "SOLID", color: v.surface, tokenRef: "surface" }],
      strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
      strokeWeight: 1,
      cornerRadius: v.radiusBase,
      children: [
        {
          id: uid("txt"),
          name: "Tier Name",
          type: "TEXT",
          width: 120,
          height: 22,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "Pro Studio",
          fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
          textStyle: { fontFamily: v.fontDisplay, fontSize: 17, fontWeight: 700, lineHeight: 22 },
        },
        {
          id: uid("txt"),
          name: "Tier Price",
          type: "TEXT",
          width: 140,
          height: 38,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "$29 / seat",
          fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
          textStyle: { fontFamily: v.fontDisplay, fontSize: 28, fontWeight: 800, lineHeight: 36 },
        },
        {
          id: uid("txt"),
          name: "Tier Features",
          type: "TEXT",
          width: 260,
          height: 66,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          characters: "• Unlimited shared Auto Layout libraries\n• Real-time CSS & React Tailwind codegen\n• Versioned variable collections",
          fills: [{ type: "SOLID", color: v.textMuted, tokenRef: "textMuted" }],
          textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 400, lineHeight: 22 },
        },
        {
          id: uid("btn"),
          name: "Tier Action",
          type: "INSTANCE",
          width: 260,
          height: 40,
          layoutMode: "HORIZONTAL",
          primaryAxisAlignItems: "CENTER",
          counterAxisAlignItems: "CENTER",
          paddingTop: 10,
          paddingRight: 16,
          paddingBottom: 10,
          paddingLeft: 16,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.75)),
          fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
          children: [
            {
              id: uid("txt"),
              name: "Label",
              type: "TEXT",
              width: 120,
              height: 20,
              layoutSizingHorizontal: "HUG",
              layoutSizingVertical: "HUG",
              characters: "Choose Pro",
              fills: [{ type: "SOLID", color: v.primaryText, tokenRef: "primaryText" }],
              textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 600, lineHeight: 20 },
            },
          ],
        },
      ],
    }),
  },
  {
    key: "button-primary",
    name: "Primary Button",
    category: "Controls",
    description: "Auto Layout hug button bound to primary & primaryText tokens",
    build: (v) => ({
      id: uid("btn"),
      name: "Button / Primary",
      type: "COMPONENT",
      componentKey: "button-primary",
      width: 132,
      height: 38,
      layoutMode: "HORIZONTAL",
      primaryAxisAlignItems: "CENTER",
      counterAxisAlignItems: "CENTER",
      itemSpacing: 8,
      paddingTop: 9,
      paddingRight: 18,
      paddingBottom: 9,
      paddingLeft: 18,
      layoutSizingHorizontal: "HUG",
      layoutSizingVertical: "HUG",
      cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.75)),
      fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
      children: [
        {
          id: uid("txt"),
          name: "Button Label",
          type: "TEXT",
          width: 96,
          height: 20,
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          characters: "Continue",
          fills: [{ type: "SOLID", color: v.primaryText, tokenRef: "primaryText" }],
          textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 600, lineHeight: 20 },
        },
      ],
    }),
  },
  {
    key: "input-field",
    name: "Text Input Field",
    category: "Controls",
    description: "Labeled form input bound to surfaceAlt and border tokens",
    build: (v) => ({
      id: uid("inp"),
      name: "Field / Input",
      type: "COMPONENT",
      componentKey: "input-field",
      width: 280,
      height: 66,
      layoutMode: "VERTICAL",
      primaryAxisAlignItems: "MIN",
      counterAxisAlignItems: "MIN",
      itemSpacing: 6,
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "HUG",
      children: [
        {
          id: uid("txt"),
          name: "Field Label",
          type: "TEXT",
          width: 120,
          height: 18,
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          characters: "Workspace Email",
          fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
          textStyle: { fontFamily: v.fontBody, fontSize: 12, fontWeight: 600, lineHeight: 18 },
        },
        {
          id: uid("box"),
          name: "Input Box",
          type: "FRAME",
          width: 280,
          height: 40,
          layoutMode: "HORIZONTAL",
          primaryAxisAlignItems: "MIN",
          counterAxisAlignItems: "CENTER",
          paddingTop: 10,
          paddingRight: 14,
          paddingBottom: 10,
          paddingLeft: 14,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "FIXED",
          cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.65)),
          fills: [{ type: "SOLID", color: v.surfaceAlt, tokenRef: "surfaceAlt" }],
          strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
          strokeWeight: 1,
          children: [
            {
              id: uid("txt"),
              name: "Placeholder",
              type: "TEXT",
              width: 160,
              height: 20,
              layoutSizingHorizontal: "FILL",
              layoutSizingVertical: "HUG",
              characters: "team@company.com",
              fills: [{ type: "SOLID", color: v.textMuted, tokenRef: "textMuted" }],
              textStyle: { fontFamily: v.fontBody, fontSize: 13, fontWeight: 400, lineHeight: 20 },
            },
          ],
        },
      ],
    }),
  },
  {
    key: "mobile-tabbar",
    name: "Mobile Bottom Tab Bar",
    category: "Mobile",
    description: "Touch-friendly 4-item mobile navigation bar",
    build: (v) => ({
      id: uid("tabbar"),
      name: "Mobile / Tab Bar",
      type: "COMPONENT",
      componentKey: "mobile-tabbar",
      width: 358,
      height: 58,
      layoutMode: "HORIZONTAL",
      primaryAxisAlignItems: "SPACE_BETWEEN",
      counterAxisAlignItems: "CENTER",
      itemSpacing: 8,
      paddingTop: 10,
      paddingRight: 20,
      paddingBottom: 10,
      paddingLeft: 20,
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "FIXED",
      cornerRadius: v.radiusBase,
      fills: [{ type: "SOLID", color: v.surface, tokenRef: "surface" }],
      strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
      strokeWeight: 1,
      children: ["Home", "Search", "Activity", "Profile"].map((label, idx) => ({
        id: uid("tab"),
        name: `Tab / ${label}`,
        type: "TEXT",
        width: 56,
        height: 20,
        layoutSizingHorizontal: "HUG",
        layoutSizingVertical: "HUG",
        characters: label,
        fills: [{ type: "SOLID", color: idx === 0 ? v.primary : v.textMuted, tokenRef: idx === 0 ? "primary" : "textMuted" }],
        textStyle: { fontFamily: v.fontBody, fontSize: 12, fontWeight: idx === 0 ? 700 : 500, lineHeight: 18, textAlign: "CENTER" },
      })),
    }),
  },
];

export function createStarterRootFrame(
  kit: DesignKitId = "simple-ds",
  viewport: DesignViewport = "desktop",
  vars?: DesignVariables
): DesignNode {
  const v = vars || createVariablesForKit(kit, "light");
  const dims = VIEWPORT_DIMENSIONS[viewport];
  const nav = ASSET_COMPONENTS[0].build(v);
  const hero = ASSET_COMPONENTS[1].build(v);
  const m1 = ASSET_COMPONENTS[2].build(v);
  const m2 = ASSET_COMPONENTS[2].build(v);
  const m3 = ASSET_COMPONENTS[2].build(v);

  // Customize metric cards slightly so the starter canvas looks alive & realistic
  if (m2.children?.[0] && m2.children[1] && m2.children[2]) {
    m2.children[0].characters = "Active Workspaces";
    m2.children[1].characters = "4,812";
    m2.children[2].characters = "+24.1% active weekly";
  }
  if (m3.children?.[0] && m3.children[1] && m3.children[2]) {
    m3.children[0].characters = "Conversion Rate";
    m3.children[1].characters = "6.84%";
    m3.children[2].characters = "+1.2 pts vs target";
  }

  return {
    id: uid("root"),
    name: viewport === "mobile" ? "Mobile Screen / Home" : "Desktop / Product Overview",
    type: "FRAME",
    width: dims.width,
    height: dims.height,
    layoutMode: "VERTICAL",
    primaryAxisAlignItems: "MIN",
    counterAxisAlignItems: "STRETCH",
    itemSpacing: Math.round(24 * v.spacingScale),
    paddingTop: Math.round(28 * v.spacingScale),
    paddingRight: Math.round(viewport === "mobile" ? 16 : 36 * v.spacingScale),
    paddingBottom: Math.round(28 * v.spacingScale),
    paddingLeft: Math.round(viewport === "mobile" ? 16 : 36 * v.spacingScale),
    layoutSizingHorizontal: "FIXED",
    layoutSizingVertical: "FIXED",
    clipsContent: true,
    fills: [{ type: "SOLID", color: v.bg, tokenRef: "bg" }],
    children: [
      nav,
      hero,
      {
        id: uid("row"),
        name: viewport === "mobile" ? "Metrics Stack" : "KPI Grid Row",
        type: "FRAME",
        width: dims.width - 72,
        height: 140,
        layoutMode: viewport === "mobile" ? "VERTICAL" : "HORIZONTAL",
        primaryAxisAlignItems: "MIN",
        counterAxisAlignItems: "STRETCH",
        itemSpacing: Math.round(16 * v.spacingScale),
        layoutSizingHorizontal: "FILL",
        layoutSizingVertical: "HUG",
        children: [m1, m2, m3],
      },
    ],
  };
}

export function createStarterDocument(
  name = "First Draft Workspace",
  kit: DesignKitId = "simple-ds",
  viewport?: DesignViewport,
  mode: "light" | "dark" = "light"
): DesignDocument {
  const vars = createVariablesForKit(kit, mode);
  const vp = viewport || DESIGN_KIT_PRESETS[kit].defaultViewport;
  const pageId = uid("page");
  return {
    id: uid("doc"),
    name,
    updatedAt: new Date().toISOString(),
    kit,
    variables: vars,
    activePageId: pageId,
    pages: [
      {
        id: pageId,
        name: "Page 1 · Overview",
        viewport: vp,
        root: createStarterRootFrame(kit, vp, vars),
      },
    ],
  };
}

export function createEmptyDocument(
  name = "Untitled Design",
  kit: DesignKitId = "simple-ds",
  viewport?: DesignViewport,
  mode: "light" | "dark" = "light"
): DesignDocument {
  const vars = createVariablesForKit(kit, mode);
  const vp = viewport || DESIGN_KIT_PRESETS[kit].defaultViewport;
  const dims = VIEWPORT_DIMENSIONS[vp];
  const pageId = uid("page");
  return {
    id: uid("doc"),
    name,
    updatedAt: new Date().toISOString(),
    kit,
    variables: vars,
    activePageId: pageId,
    pages: [
      {
        id: pageId,
        name: "Page 1",
        viewport: vp,
        root: {
          id: uid("root"),
          name: vp === "mobile" ? "Mobile Screen" : vp === "tablet" ? "Tablet Screen" : "Desktop Frame",
          type: "FRAME",
          width: dims.width,
          height: dims.height,
          layoutMode: "VERTICAL",
          primaryAxisAlignItems: "MIN",
          counterAxisAlignItems: "STRETCH",
          itemSpacing: Math.round(20 * vars.spacingScale),
          paddingTop: Math.round(28 * vars.spacingScale),
          paddingRight: Math.round(vp === "mobile" ? 16 : 32 * vars.spacingScale),
          paddingBottom: Math.round(28 * vars.spacingScale),
          paddingLeft: Math.round(vp === "mobile" ? 16 : 32 * vars.spacingScale),
          layoutSizingHorizontal: "FIXED",
          layoutSizingVertical: "FIXED",
          clipsContent: true,
          fills: [{ type: "SOLID", color: vars.bg, tokenRef: "bg" }],
          children: [],
        },
      },
    ],
  };
}

const VALID_TYPES = new Set<DesignNodeType>([
  "FRAME",
  "GROUP",
  "COMPONENT",
  "INSTANCE",
  "RECTANGLE",
  "ELLIPSE",
  "TEXT",
  "VECTOR",
]);

export function normalizeDesignNode(raw: any, vars: DesignVariables, isRoot = false): DesignNode {
  const type: DesignNodeType = VALID_TYPES.has(raw?.type) ? raw.type : "FRAME";
  const id = typeof raw?.id === "string" && raw.id.trim() ? raw.id.trim() : uid(type.toLowerCase());
  const name = typeof raw?.name === "string" && raw.name.trim() ? raw.name.trim() : type;
  const width = Math.max(8, Math.min(2400, Number(raw?.width) || (isRoot ? 1200 : 200)));
  const height = Math.max(8, Math.min(4000, Number(raw?.height) || (isRoot ? 820 : type === "TEXT" ? 24 : 80)));

  const layoutMode: LayoutMode =
    raw?.layoutMode === "HORIZONTAL" || raw?.layoutMode === "VERTICAL" || raw?.layoutMode === "NONE"
      ? raw.layoutMode
      : type === "FRAME" || type === "COMPONENT" || type === "INSTANCE"
        ? "VERTICAL"
        : "NONE";

  const fills: DesignPaint[] | undefined = Array.isArray(raw?.fills)
    ? raw.fills
        .filter((f: any) => f && (f.color || f.tokenRef || f.imageUrl))
        .map((f: any) => {
          const isImage = f.type === "IMAGE" && typeof f.imageUrl === "string" && f.imageUrl.trim().length > 0;
          const isGrad = !isImage && f.type === "GRADIENT_LINEAR" && (f.gradientToColor || f.gradientToTokenRef);
          return {
            type: isImage ? ("IMAGE" as const) : isGrad ? ("GRADIENT_LINEAR" as const) : ("SOLID" as const),
            color: typeof f.color === "string" ? f.color : vars.surface,
            opacity: typeof f.opacity === "number" ? f.opacity : 1,
            ...(f.tokenRef ? { tokenRef: f.tokenRef } : {}),
            ...(isGrad && typeof f.gradientToColor === "string" ? { gradientToColor: f.gradientToColor } : {}),
            ...(isGrad && f.gradientToTokenRef ? { gradientToTokenRef: f.gradientToTokenRef } : {}),
            ...(isGrad && typeof f.gradientAngle === "number" ? { gradientAngle: f.gradientAngle } : {}),
            ...(isImage ? { imageUrl: f.imageUrl, imageFit: f.imageFit === "contain" ? ("contain" as const) : ("cover" as const) } : {}),
          };
        })
    : isRoot
      ? [{ type: "SOLID", color: vars.bg, tokenRef: "bg" }]
      : type === "TEXT" || type === "VECTOR"
        ? [{ type: "SOLID", color: vars.text, tokenRef: "text" }]
        : undefined;

  const strokes: DesignPaint[] | undefined = Array.isArray(raw?.strokes)
    ? raw.strokes
        .filter((s: any) => s && (s.color || s.tokenRef))
        .map((s: any) => ({
          type: "SOLID" as const,
          color: typeof s.color === "string" ? s.color : vars.border,
          opacity: typeof s.opacity === "number" ? s.opacity : 1,
          ...(s.tokenRef ? { tokenRef: s.tokenRef } : {}),
        }))
    : undefined;

  const validStrokeSides = new Set<StrokeSides>(["ALL", "TOP", "BOTTOM", "LEFT", "RIGHT"]);

  const node: DesignNode = {
    id,
    name,
    type,
    visible: raw?.visible !== false,
    locked: Boolean(raw?.locked),
    x: typeof raw?.x === "number" ? raw.x : 0,
    y: typeof raw?.y === "number" ? raw.y : 0,
    width,
    height,
    ...(typeof raw?.minHeight === "number" && raw.minHeight > 0 ? { minHeight: Math.round(raw.minHeight) } : {}),
    layoutMode,
    ...(raw?.layoutWrap === "WRAP"
      ? {
          layoutWrap: "WRAP" as const,
          ...(typeof raw?.counterAxisSpacing === "number"
            ? { counterAxisSpacing: Math.max(0, Math.min(200, raw.counterAxisSpacing)) }
            : {}),
        }
      : {}),
    primaryAxisAlignItems:
      raw?.primaryAxisAlignItems === "CENTER" ||
      raw?.primaryAxisAlignItems === "MAX" ||
      raw?.primaryAxisAlignItems === "SPACE_BETWEEN"
        ? raw.primaryAxisAlignItems
        : "MIN",
    counterAxisAlignItems:
      raw?.counterAxisAlignItems === "CENTER" ||
      raw?.counterAxisAlignItems === "MAX" ||
      raw?.counterAxisAlignItems === "STRETCH"
        ? raw.counterAxisAlignItems
        : isRoot
          ? "STRETCH"
          : "MIN",
    itemSpacing: typeof raw?.itemSpacing === "number" ? Math.max(0, Math.min(200, raw.itemSpacing)) : 12,
    paddingTop: typeof raw?.paddingTop === "number" ? Math.max(0, raw.paddingTop) : isRoot ? 28 : 0,
    paddingRight: typeof raw?.paddingRight === "number" ? Math.max(0, raw.paddingRight) : isRoot ? 32 : 0,
    paddingBottom: typeof raw?.paddingBottom === "number" ? Math.max(0, raw.paddingBottom) : isRoot ? 28 : 0,
    paddingLeft: typeof raw?.paddingLeft === "number" ? Math.max(0, raw.paddingLeft) : isRoot ? 32 : 0,
    layoutSizingHorizontal:
      raw?.layoutSizingHorizontal === "FILL" || raw?.layoutSizingHorizontal === "HUG" || raw?.layoutSizingHorizontal === "FIXED"
        ? raw.layoutSizingHorizontal
        : isRoot
          ? "FIXED"
          : type === "TEXT"
            ? "HUG"
            : type === "VECTOR"
              ? "FIXED"
              : "FILL",
    layoutSizingVertical:
      raw?.layoutSizingVertical === "FILL" || raw?.layoutSizingVertical === "HUG" || raw?.layoutSizingVertical === "FIXED"
        ? raw.layoutSizingVertical
        : isRoot
          ? "HUG"
          : type === "VECTOR"
            ? "FIXED"
            : "HUG",
    clipsContent: isRoot ? true : Boolean(raw?.clipsContent),
    ...(fills ? { fills } : {}),
    ...(strokes ? { strokes } : {}),
    strokeWeight: typeof raw?.strokeWeight === "number" ? raw.strokeWeight : strokes?.length ? 1 : 0,
    ...(validStrokeSides.has(raw?.strokeSides) && raw.strokeSides !== "ALL"
      ? { strokeSides: raw.strokeSides as StrokeSides }
      : {}),
    cornerRadius:
      typeof raw?.cornerRadius === "number"
        ? Math.max(0, raw.cornerRadius)
        : type === "ELLIPSE"
          ? 9999
          : 0,
    opacity: typeof raw?.opacity === "number" ? Math.max(0, Math.min(1, raw.opacity)) : 1,
    ...(Array.isArray(raw?.effects) ? { effects: raw.effects } : {}),
    ...(type === "TEXT"
      ? {
          characters: typeof raw?.characters === "string" ? raw.characters : "Text layer",
          textStyle: {
            fontFamily: raw?.textStyle?.fontFamily || vars.fontBody,
            fontSize: Math.max(10, Math.min(96, Number(raw?.textStyle?.fontSize) || 14)),
            fontWeight: ([400, 500, 600, 700, 800].includes(Number(raw?.textStyle?.fontWeight))
              ? Number(raw?.textStyle.fontWeight)
              : 400) as 400 | 500 | 600 | 700 | 800,
            lineHeight: Math.max(12, Math.min(120, Number(raw?.textStyle?.lineHeight) || 20)),
            letterSpacing: typeof raw?.textStyle?.letterSpacing === "number" ? raw.textStyle.letterSpacing : 0,
            textAlign:
              raw?.textStyle?.textAlign === "CENTER" || raw?.textStyle?.textAlign === "RIGHT"
                ? raw.textStyle.textAlign
                : "LEFT",
            ...(raw?.textStyle?.textTransform === "UPPERCASE" ||
            raw?.textStyle?.textTransform === "LOWERCASE" ||
            raw?.textStyle?.textTransform === "CAPITALIZE"
              ? { textTransform: raw.textStyle.textTransform }
              : {}),
          },
        }
      : {}),
    ...(raw?.layoutPositioning === "ABSOLUTE" ? { layoutPositioning: "ABSOLUTE" as const } : {}),
    ...(raw?.individualPadding ? { individualPadding: true } : {}),
    ...(raw?.cornerRadii && typeof raw.cornerRadii === "object"
      ? {
          cornerRadii: {
            topLeft: Math.max(0, Number(raw.cornerRadii.topLeft) || 0),
            topRight: Math.max(0, Number(raw.cornerRadii.topRight) || 0),
            bottomRight: Math.max(0, Number(raw.cornerRadii.bottomRight) || 0),
            bottomLeft: Math.max(0, Number(raw.cornerRadii.bottomLeft) || 0),
          },
        }
      : {}),
    ...(raw?.constraints && typeof raw.constraints === "object" ? { constraints: raw.constraints } : {}),
    ...(raw?.blendMode ? { blendMode: raw.blendMode } : {}),
    ...(typeof raw?.componentKey === "string" ? { componentKey: raw.componentKey } : {}),
    ...(typeof raw?.masterComponentId === "string" ? { masterComponentId: raw.masterComponentId } : {}),
    ...(typeof raw?.componentSetId === "string" ? { componentSetId: raw.componentSetId } : {}),
    ...(raw?.variantProperties && typeof raw.variantProperties === "object"
      ? { variantProperties: raw.variantProperties }
      : {}),
    ...(raw?.variantDefinitions && typeof raw.variantDefinitions === "object"
      ? { variantDefinitions: raw.variantDefinitions }
      : {}),
    ...(Array.isArray(raw?.interactions) ? { interactions: raw.interactions } : {}),
    ...(typeof raw?.svgPath === "string" ? { svgPath: raw.svgPath } : {}),
  };

  if (Array.isArray(raw?.children) && raw.children.length > 0) {
    node.children = raw.children.map((child: any) => normalizeDesignNode(child, vars, false));
  } else if (type === "FRAME" || type === "GROUP" || type === "COMPONENT" || type === "INSTANCE") {
    node.children = [];
  }

  return node;
}

export function findNodeById(root: DesignNode, id: string): DesignNode | null {
  if (root.id === id) return root;
  if (!root.children) return null;
  for (const child of root.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return null;
}

export function findParentNode(root: DesignNode, targetId: string): DesignNode | null {
  if (!root.children) return null;
  for (const child of root.children) {
    if (child.id === targetId) return root;
    const deeper = findParentNode(child, targetId);
    if (deeper) return deeper;
  }
  return null;
}

export function updateNodeById(
  root: DesignNode,
  targetId: string,
  updater: (node: DesignNode) => DesignNode
): DesignNode {
  if (root.id === targetId) {
    return updater(root);
  }
  if (!root.children || root.children.length === 0) return root;
  let changed = false;
  const nextChildren = root.children.map((child) => {
    const next = updateNodeById(child, targetId, updater);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children: nextChildren } : root;
}

export function insertChildNode(root: DesignNode, parentId: string, newNode: DesignNode): DesignNode {
  return updateNodeById(root, parentId, (parent) => ({
    ...parent,
    children: [...(parent.children || []), newNode],
  }));
}

export function deleteNodeById(root: DesignNode, targetId: string): DesignNode {
  if (root.id === targetId) return root;
  if (!root.children) return root;
  const filtered = root.children.filter((c) => c.id !== targetId);
  if (filtered.length !== root.children.length) {
    return { ...root, children: filtered };
  }
  return {
    ...root,
    children: root.children.map((c) => deleteNodeById(c, targetId)),
  };
}

export function cloneNodeWithFreshIds(node: DesignNode, renameSuffix = " Copy"): DesignNode {
  return {
    ...node,
    id: uid(node.type.toLowerCase()),
    name: `${node.name}${renameSuffix}`,
    fills: node.fills ? node.fills.map((f) => ({ ...f })) : undefined,
    strokes: node.strokes ? node.strokes.map((s) => ({ ...s })) : undefined,
    effects: node.effects ? node.effects.map((e) => ({ ...e })) : undefined,
    textStyle: node.textStyle ? { ...node.textStyle } : undefined,
    children: node.children ? node.children.map((c) => cloneNodeWithFreshIds(c, "")) : undefined,
  };
}

export function duplicateNodeById(root: DesignNode, targetId: string): { root: DesignNode; clonedId: string | null } {
  if (root.id === targetId || !root.children) return { root, clonedId: null };
  const idx = root.children.findIndex((c) => c.id === targetId);
  if (idx !== -1) {
    const cloned = cloneNodeWithFreshIds(root.children[idx], " Copy");
    const nextChildren = [...root.children];
    nextChildren.splice(idx + 1, 0, cloned);
    return { root: { ...root, children: nextChildren }, clonedId: cloned.id };
  }
  for (let i = 0; i < root.children.length; i++) {
    const res = duplicateNodeWithFreshIdsAttempt(root.children[i], targetId);
    if (res.clonedId) {
      const nextChildren = [...root.children];
      nextChildren[i] = res.root;
      return { root: { ...root, children: nextChildren }, clonedId: res.clonedId };
    }
  }
  return { root, clonedId: null };
}

function duplicateNodeWithFreshIdsAttempt(node: DesignNode, targetId: string) {
  return duplicateNodeById(node, targetId);
}

export function moveNodeSibling(root: DesignNode, targetId: string, direction: "up" | "down"): DesignNode {
  if (!root.children) return root;
  const idx = root.children.findIndex((c) => c.id === targetId);
  if (idx !== -1) {
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= root.children.length) return root;
    const next = [...root.children];
    const [item] = next.splice(idx, 1);
    next.splice(swapIdx, 0, item);
    return { ...root, children: next };
  }
  return {
    ...root,
    children: root.children.map((c) => moveNodeSibling(c, targetId, direction)),
  };
}

export function applyVariablesToTree(
  node: DesignNode,
  vars: DesignVariables,
  options?: { updateRadius?: boolean; updateFonts?: boolean }
): DesignNode {
  const nextFills = node.fills?.map((f) => ({
    ...f,
    ...(f.tokenRef && vars[f.tokenRef] ? { color: vars[f.tokenRef] } : {}),
    ...(f.gradientToTokenRef && vars[f.gradientToTokenRef]
      ? { gradientToColor: vars[f.gradientToTokenRef] }
      : {}),
  }));
  const nextStrokes = node.strokes?.map((s) =>
    s.tokenRef && vars[s.tokenRef] ? { ...s, color: vars[s.tokenRef] } : s
  );
  let nextRadius = node.cornerRadius;
  if (options?.updateRadius && node.type !== "ELLIPSE" && (node.cornerRadius ?? 0) > 0) {
    nextRadius =
      node.type === "INSTANCE" || node.componentKey?.startsWith("button")
        ? Math.max(4, Math.round(vars.radiusBase * 0.75))
        : vars.radiusBase;
  }
  let nextTextStyle = node.textStyle;
  if (options?.updateFonts && node.type === "TEXT" && node.textStyle) {
    const isHeading = node.textStyle.fontSize >= 17 || node.textStyle.fontWeight >= 700;
    nextTextStyle = {
      ...node.textStyle,
      fontFamily: isHeading ? vars.fontDisplay : vars.fontBody,
    };
  }
  return {
    ...node,
    ...(nextFills ? { fills: nextFills } : {}),
    ...(nextStrokes ? { strokes: nextStrokes } : {}),
    cornerRadius: nextRadius,
    ...(nextTextStyle ? { textStyle: nextTextStyle } : {}),
    ...(node.children
      ? { children: node.children.map((c) => applyVariablesToTree(c, vars, options)) }
      : {}),
  };
}

export interface FlattenedLayer {
  node: DesignNode;
  depth: number;
  parentId: string | null;
}

export function flattenNodeTree(
  node: DesignNode,
  collapsedIds: Set<string>,
  depth = 0,
  parentId: string | null = null
): FlattenedLayer[] {
  const rows: FlattenedLayer[] = [{ node, depth, parentId }];
  if (node.children && node.children.length > 0 && !collapsedIds.has(node.id)) {
    for (const child of node.children) {
      rows.push(...flattenNodeTree(child, collapsedIds, depth + 1, node.id));
    }
  }
  return rows;
}

export function moveNodeToParent(
  root: DesignNode,
  draggedId: string,
  targetParentId: string,
  insertIndex?: number
): DesignNode {
  if (draggedId === targetParentId) return root;
  let extracted: DesignNode | null = null;

  function remove(node: DesignNode): DesignNode {
    if (!node.children) return node;
    const nextChildren: DesignNode[] = [];
    for (const c of node.children) {
      if (c.id === draggedId) {
        extracted = c;
      } else {
        nextChildren.push(remove(c));
      }
    }
    return { ...node, children: nextChildren };
  }

  const cleanedRoot = remove(root);
  if (!extracted) return root;

  function insert(node: DesignNode): DesignNode {
    if (node.id === targetParentId) {
      const children = [...(node.children || [])];
      const idx = typeof insertIndex === "number" ? Math.max(0, Math.min(children.length, insertIndex)) : children.length;
      children.splice(idx, 0, extracted!);
      return { ...node, children };
    }
    if (!node.children) return node;
    return {
      ...node,
      children: node.children.map(insert),
    };
  }

  return insert(cleanedRoot);
}

export function instantiateComponentNode(master: DesignNode): DesignNode {
  const cloned = cloneNodeWithFreshIds(master, "");
  return {
    ...cloned,
    type: "INSTANCE",
    name: `${master.name} Instance`,
    masterComponentId: master.id,
    ...(master.variantProperties ? { variantProperties: { ...master.variantProperties } } : {}),
  };
}

export function detachInstanceNode(node: DesignNode): DesignNode {
  if (node.type !== "INSTANCE") return node;
  const next: DesignNode = {
    ...node,
    type: "FRAME",
  };
  delete next.masterComponentId;
  return next;
}

export function syncInstancesWithMaster(node: DesignNode, master: DesignNode): DesignNode {
  if (node.type === "INSTANCE" && node.masterComponentId === master.id) {
    const fresh = cloneNodeWithFreshIds(master, "");
    return {
      ...fresh,
      id: node.id,
      name: node.name,
      type: "INSTANCE",
      masterComponentId: master.id,
      x: node.x,
      y: node.y,
      interactions: node.interactions,
      variantProperties: node.variantProperties || master.variantProperties,
    };
  }
  if (!node.children || node.children.length === 0) return node;
  let changed = false;
  const nextChildren = node.children.map((c) => {
    const updated = syncInstancesWithMaster(c, master);
    if (updated !== c) changed = true;
    return updated;
  });
  return changed ? { ...node, children: nextChildren } : node;
}

export function collectDocumentComponents(doc: DesignDocument): DesignNode[] {
  const byId = new Map<string, DesignNode>();
  if (!doc) return [];
  for (const c of doc.components || []) {
    if (c && c.id) byId.set(c.id, c);
  }
  const visit = (n: DesignNode | null | undefined) => {
    if (!n) return;
    if (n.type === "COMPONENT" && !byId.has(n.id)) {
      byId.set(n.id, n);
    }
    if (Array.isArray(n.children)) {
      n.children.forEach(visit);
    }
  };
  if (Array.isArray(doc.pages)) {
    doc.pages.forEach((p) => {
      if (p && p.root) visit(p.root);
    });
  }
  return Array.from(byId.values());
}

export type AlignCommand =
  | "LEFT"
  | "CENTER_H"
  | "RIGHT"
  | "TOP"
  | "CENTER_V"
  | "BOTTOM"
  | "DISTRIBUTE_H"
  | "DISTRIBUTE_V";

export function alignNodesInParent(
  root: DesignNode,
  selectedIds: string[],
  command: AlignCommand
): DesignNode {
  if (selectedIds.length === 0) return root;
  const targetSet = new Set(selectedIds);

  const transformNode = (parent: DesignNode): DesignNode => {
    if (!parent.children || parent.children.length === 0) return parent;
    const matching = parent.children.filter((c) => targetSet.has(c.id));
    if (matching.length > 0) {
      if (matching.length === 1) {
        const child = matching[0];
        const pw = parent.width - (parent.paddingLeft || 0) - (parent.paddingRight || 0);
        const ph = parent.height - (parent.paddingTop || 0) - (parent.paddingBottom || 0);
        const px = parent.layoutMode === "NONE" || child.layoutPositioning === "ABSOLUTE" ? 0 : parent.paddingLeft || 0;
        const py = parent.layoutMode === "NONE" || child.layoutPositioning === "ABSOLUTE" ? 0 : parent.paddingTop || 0;
        let nextX = child.x || 0;
        let nextY = child.y || 0;
        if (command === "LEFT") nextX = px;
        if (command === "CENTER_H") nextX = px + Math.round((pw - child.width) / 2);
        if (command === "RIGHT") nextX = px + Math.max(0, pw - child.width);
        if (command === "TOP") nextY = py;
        if (command === "CENTER_V") nextY = py + Math.round((ph - child.height) / 2);
        if (command === "BOTTOM") nextY = py + Math.max(0, ph - child.height);
        return {
          ...parent,
          children: parent.children.map((c) => (c.id === child.id ? { ...c, x: nextX, y: nextY } : c)),
        };
      }

      const minX = Math.min(...matching.map((m) => m.x || 0));
      const maxRight = Math.max(...matching.map((m) => (m.x || 0) + m.width));
      const minY = Math.min(...matching.map((m) => m.y || 0));
      const maxBottom = Math.max(...matching.map((m) => (m.y || 0) + m.height));
      const centerX = Math.round((minX + maxRight) / 2);
      const centerY = Math.round((minY + maxBottom) / 2);

      const updates = new Map<string, Partial<DesignNode>>();
      if (command === "DISTRIBUTE_H" && matching.length >= 3) {
        const sorted = [...matching].sort((a, b) => (a.x || 0) - (b.x || 0));
        const totalWidth = sorted.reduce((acc, n) => acc + n.width, 0);
        const span = maxRight - minX;
        const gap = Math.max(0, (span - totalWidth) / (sorted.length - 1));
        let cursor = minX;
        for (const item of sorted) {
          updates.set(item.id, { x: Math.round(cursor) });
          cursor += item.width + gap;
        }
      } else if (command === "DISTRIBUTE_V" && matching.length >= 3) {
        const sorted = [...matching].sort((a, b) => (a.y || 0) - (b.y || 0));
        const totalHeight = sorted.reduce((acc, n) => acc + n.height, 0);
        const span = maxBottom - minY;
        const gap = Math.max(0, (span - totalHeight) / (sorted.length - 1));
        let cursor = minY;
        for (const item of sorted) {
          updates.set(item.id, { y: Math.round(cursor) });
          cursor += item.height + gap;
        }
      } else {
        for (const item of matching) {
          if (command === "LEFT") updates.set(item.id, { x: minX });
          if (command === "CENTER_H") updates.set(item.id, { x: Math.round(centerX - item.width / 2) });
          if (command === "RIGHT") updates.set(item.id, { x: maxRight - item.width });
          if (command === "TOP") updates.set(item.id, { y: minY });
          if (command === "CENTER_V") updates.set(item.id, { y: Math.round(centerY - item.height / 2) });
          if (command === "BOTTOM") updates.set(item.id, { y: maxBottom - item.height });
        }
      }

      return {
        ...parent,
        children: parent.children.map((c) => (updates.has(c.id) ? { ...c, ...updates.get(c.id)! } : c)),
      };
    }

    return {
      ...parent,
      children: parent.children.map(transformNode),
    };
  };

  return transformNode(root);
}

export function exportW3CDesignTokens(vars: DesignVariables): string {
  const payload = {
    $schema: "https://tr.designtokens.org/format/",
    $metadata: {
      palette: vars.paletteName,
      kit: vars.kit,
      mode: vars.mode,
    },
    color: {
      bg: { $type: "color", $value: vars.bg },
      surface: { $type: "color", $value: vars.surface },
      surfaceAlt: { $type: "color", $value: vars.surfaceAlt },
      text: { $type: "color", $value: vars.text },
      textMuted: { $type: "color", $value: vars.textMuted },
      primary: { $type: "color", $value: vars.primary },
      primaryText: { $type: "color", $value: vars.primaryText },
      border: { $type: "color", $value: vars.border },
    },
    dimension: {
      radiusBase: { $type: "dimension", $value: `${vars.radiusBase}px` },
      spacingScale: { $type: "number", $value: vars.spacingScale },
    },
    fontFamily: {
      display: { $type: "fontFamily", $value: vars.fontDisplay },
      body: { $type: "fontFamily", $value: vars.fontBody },
    },
  };
  return JSON.stringify(payload, null, 2);
}


