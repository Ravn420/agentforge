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
  type: "SOLID";
  color: string;
  opacity?: number;
  tokenRef?: DesignTokenKey;
}

export interface DesignEffect {
  type: "DROP_SHADOW";
  color: string;
  offsetX: number;
  offsetY: number;
  blur: number;
  spread?: number;
  visible?: boolean;
}

export interface DesignTextStyle {
  fontFamily?: string;
  fontSize: number;
  fontWeight: 400 | 500 | 600 | 700 | 800;
  lineHeight: number;
  letterSpacing?: number;
  textAlign?: "LEFT" | "CENTER" | "RIGHT";
}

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
  layoutMode?: LayoutMode;
  primaryAxisAlignItems?: PrimaryAxisAlign;
  counterAxisAlignItems?: CounterAxisAlign;
  itemSpacing?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  layoutSizingHorizontal?: LayoutSizing;
  layoutSizingVertical?: LayoutSizing;
  clipsContent?: boolean;
  fills?: DesignPaint[];
  strokes?: DesignPaint[];
  strokeWeight?: number;
  cornerRadius?: number;
  opacity?: number;
  effects?: DesignEffect[];
  characters?: string;
  textStyle?: DesignTextStyle;
  componentKey?: string;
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
  name: string;
  updatedAt: string;
  kit: DesignKitId;
  variables: DesignVariables;
  activePageId: string;
  pages: DesignPage[];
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
        .filter((f: any) => f && (f.color || f.tokenRef))
        .map((f: any) => ({
          type: "SOLID" as const,
          color: typeof f.color === "string" ? f.color : vars.surface,
          opacity: typeof f.opacity === "number" ? f.opacity : 1,
          ...(f.tokenRef ? { tokenRef: f.tokenRef } : {}),
        }))
    : isRoot
      ? [{ type: "SOLID", color: vars.bg, tokenRef: "bg" }]
      : type === "TEXT"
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
    layoutMode,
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
            : "FILL",
    layoutSizingVertical:
      raw?.layoutSizingVertical === "FILL" || raw?.layoutSizingVertical === "HUG" || raw?.layoutSizingVertical === "FIXED"
        ? raw.layoutSizingVertical
        : isRoot
          ? "FIXED"
          : "HUG",
    clipsContent: isRoot ? true : Boolean(raw?.clipsContent),
    ...(fills ? { fills } : {}),
    ...(strokes ? { strokes } : {}),
    strokeWeight: typeof raw?.strokeWeight === "number" ? raw.strokeWeight : strokes?.length ? 1 : 0,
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
              ? Number(raw.textStyle.fontWeight)
              : 400) as 400 | 500 | 600 | 700 | 800,
            lineHeight: Math.max(12, Math.min(120, Number(raw?.textStyle?.lineHeight) || 20)),
            letterSpacing: typeof raw?.textStyle?.letterSpacing === "number" ? raw.textStyle.letterSpacing : 0,
            textAlign:
              raw?.textStyle?.textAlign === "CENTER" || raw?.textStyle?.textAlign === "RIGHT"
                ? raw.textStyle.textAlign
                : "LEFT",
          },
        }
      : {}),
    ...(typeof raw?.componentKey === "string" ? { componentKey: raw.componentKey } : {}),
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
  const nextFills = node.fills?.map((f) =>
    f.tokenRef && vars[f.tokenRef] ? { ...f, color: vars[f.tokenRef] } : f
  );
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

