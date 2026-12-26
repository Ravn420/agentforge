export type UnityCapabilityGroup =
  | "DevOps"
  | "Live-Ops"
  | "Assets & Design"
  | "Multiplayer & Voice"
  | "Analytics & Ads"
  | "Editor & CLI";

export interface UnityParamSpec {
  name: string;
  label: string;
  type: "string" | "json" | "select";
  required?: boolean;
  placeholder?: string;
  options?: string[];
  description?: string;
}

export interface UnityCapability {
  id: string;
  group: UnityCapabilityGroup;
  name: string;
  description: string;
  requiresApproval: boolean;
  credentialGroup: "serviceAccount" | "buildApi" | "levelPlay" | "vivox" | "mcpBridge" | "none";
  params: UnityParamSpec[];
}

export interface UnityMaskedConfig {
  connected: boolean;
  organizationId: string;
  projectId: string;
  environmentId: string;
  environmentName: string;
  plasticServerUrl: string;
  plasticOrg: string;
  vivoxDomain: string;
  vivoxIssuer: string;
  mcpBridgeUrl: string;
  hasServiceAccount: boolean;
  serviceAccountKeyIdMasked: string;
  hasBuildApiKey: boolean;
  hasLevelPlay: boolean;
  hasVivoxSecret: boolean;
  hasMcpToken: boolean;
  updatedAt: string | null;
}

export interface UnityServiceCheck {
  service: string;
  configured: boolean;
  ok: boolean;
  status?: number;
  message: string;
}

export interface UnityTestResult {
  ok: boolean;
  checkedAt: string;
  checks: UnityServiceCheck[];
}

export interface UnityActionResult {
  ok: boolean;
  action: string;
  upstreamStatus?: number;
  durationMs: number;
  data?: unknown;
  error?: string;
  hint?: string;
}

export interface UnitySqlTemplate {
  id: string;
  title: string;
  description: string;
  sql: string;
}

export interface UnityCommandPreset {
  id: string;
  category: "Testing" | "Build" | "Assets" | "MCP Bridge";
  title: string;
  description: string;
  command: string;
}
