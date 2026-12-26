export type GameDevCategory =
  | "Pre-Production & Planning"
  | "Game Engines & Level Design"
  | "3D, Procedural & Assets"
  | "2D Art & Animation"
  | "Narrative & Localization"
  | "Audio, Voice & Music"
  | "Backend & Multiplayer"
  | "CI/CD, QA & Crash Tracking"
  | "Publishing & Storefronts"
  | "Analytics & Monetization";

export type GameDevArchitecture =
  | "public_rest"
  | "rest_api"
  | "oauth2_client"
  | "jwt_es256"
  | "jwt_rs256_oauth"
  | "hmac_rest"
  | "mcp_bridge"
  | "waapi_bridge"
  | "local_tool";

export interface GameDevFieldDef {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
  multiline?: boolean;
  placeholder?: string;
  help?: string;
}

export interface GameDevParamDef {
  name: string;
  label: string;
  type: "string" | "number" | "json" | "select" | "textarea";
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  options?: string[];
}

export interface GameDevActionDef {
  id: string;
  name: string;
  description: string;
  requiresApproval: boolean;
  params: GameDevParamDef[];
}

export interface GameDevPresetDef {
  id: string;
  title: string;
  category: string;
  description: string;
  content: string;
}

export interface GameDevConnectorSpec {
  id: string;
  name: string;
  catalogGroup: "Game & 3D" | "Game Art & Audio" | "Game Narrative & Planning" | "Game Backend & Shipping";
  category: GameDevCategory;
  desc: string;
  architecture: GameDevArchitecture;
  architectureLabel: string;
  authHint: string;
  requiresKey: boolean;
  fields: GameDevFieldDef[];
  actions: GameDevActionDef[];
  presets: GameDevPresetDef[];
  notes?: string[];
}

export interface GameDevConnectorStatus {
  id: string;
  name: string;
  catalogGroup: string;
  category: GameDevCategory;
  desc: string;
  architecture: GameDevArchitecture;
  architectureLabel: string;
  requiresKey: boolean;
  configured: boolean;
  ready: boolean;
  updatedAt: string | null;
  actionCount: number;
  presetCount: number;
}

export interface GameDevMaskedConfig {
  id: string;
  name: string;
  configured: boolean;
  ready: boolean;
  updatedAt: string | null;
  values: Record<string, string>; // non-secret values only
  secretFlags: Record<string, { saved: boolean; preview: string }>;
}

export interface GameDevActionResult {
  ok: boolean;
  connectorId: string;
  actionId: string;
  upstreamStatus?: number;
  durationMs: number;
  data?: unknown;
  audioBase64?: string;
  audioMime?: string;
  error?: string;
  hint?: string;
}
