import crypto from "crypto";
import fs from "fs";
import path from "path";
import type {
  UnityActionResult,
  UnityCapability,
  UnityCommandPreset,
  UnityMaskedConfig,
  UnityServiceCheck,
  UnitySqlTemplate,
  UnityTestResult,
} from "../../shared/unityTypes";

export interface UnityStoredConfig {
  organizationId: string;
  projectId: string;
  environmentId: string;
  environmentName: string;
  serviceAccountKeyId: string;
  serviceAccountSecretKey: string;
  buildApiKey: string;
  plasticServerUrl: string;
  plasticOrg: string;
  levelPlaySecretKey: string;
  levelPlayRefreshToken: string;
  vivoxDomain: string;
  vivoxIssuer: string;
  vivoxSecret: string;
  mcpBridgeUrl: string;
  mcpToken: string;
  updatedAt: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), "data", "unity");
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const REQUEST_TIMEOUT_MS = 15_000;

const SAFE_ID_RE = /^[a-zA-Z0-9._:@-]{1,128}$/;
const SAFE_REPO_RE = /^[a-zA-Z0-9._/-]{1,160}$/;
const NUMERIC_ID_RE = /^\d{1,12}$/;

const EMPTY_CONFIG: UnityStoredConfig = {
  organizationId: "",
  projectId: "",
  environmentId: "",
  environmentName: "production",
  serviceAccountKeyId: "",
  serviceAccountSecretKey: "",
  buildApiKey: "",
  plasticServerUrl: "",
  plasticOrg: "",
  levelPlaySecretKey: "",
  levelPlayRefreshToken: "",
  vivoxDomain: "",
  vivoxIssuer: "",
  vivoxSecret: "",
  mcpBridgeUrl: "",
  mcpToken: "",
  updatedAt: null,
};

function envFallback(key: string): string {
  return String(process.env[key] || "").trim();
}

function readRawFileConfig(): Partial<UnityStoredConfig> {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function loadUnityConfig(): UnityStoredConfig {
  const file = readRawFileConfig();
  return {
    organizationId: String(file.organizationId || envFallback("UNITY_ORG_ID")).trim(),
    projectId: String(file.projectId || envFallback("UNITY_PROJECT_ID")).trim(),
    environmentId: String(file.environmentId || envFallback("UNITY_ENVIRONMENT_ID")).trim(),
    environmentName: String(file.environmentName || envFallback("UNITY_ENVIRONMENT_NAME") || "production").trim(),
    serviceAccountKeyId: String(file.serviceAccountKeyId || envFallback("UNITY_SERVICE_ACCOUNT_KEY_ID")).trim(),
    serviceAccountSecretKey: String(
      file.serviceAccountSecretKey || envFallback("UNITY_SERVICE_ACCOUNT_SECRET_KEY")
    ).trim(),
    buildApiKey: String(file.buildApiKey || envFallback("UNITY_BUILD_API_KEY")).trim(),
    plasticServerUrl: String(file.plasticServerUrl || envFallback("UNITY_PLASTIC_SERVER_URL")).trim(),
    plasticOrg: String(file.plasticOrg || envFallback("UNITY_PLASTIC_ORG")).trim(),
    levelPlaySecretKey: String(file.levelPlaySecretKey || envFallback("UNITY_LEVELPLAY_SECRET_KEY")).trim(),
    levelPlayRefreshToken: String(
      file.levelPlayRefreshToken || envFallback("UNITY_LEVELPLAY_REFRESH_TOKEN")
    ).trim(),
    vivoxDomain: String(file.vivoxDomain || envFallback("UNITY_VIVOX_DOMAIN")).trim(),
    vivoxIssuer: String(file.vivoxIssuer || envFallback("UNITY_VIVOX_ISSUER")).trim(),
    vivoxSecret: String(file.vivoxSecret || envFallback("UNITY_VIVOX_SECRET")).trim(),
    mcpBridgeUrl: String(file.mcpBridgeUrl || envFallback("UNITY_MCP_BRIDGE_URL")).trim(),
    mcpToken: String(file.mcpToken || envFallback("UNITY_MCP_TOKEN")).trim(),
    updatedAt: typeof file.updatedAt === "string" ? file.updatedAt : null,
  };
}

function maskKeyId(val: string): string {
  const clean = String(val || "").trim();
  if (!clean) return "";
  if (clean.length <= 6) return "••••••";
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

export function getMaskedUnityConfig(): UnityMaskedConfig {
  const c = loadUnityConfig();
  const hasServiceAccount = Boolean(c.serviceAccountKeyId && c.serviceAccountSecretKey);
  const connected = Boolean(
    c.organizationId &&
      c.projectId &&
      (hasServiceAccount || c.buildApiKey || (c.levelPlaySecretKey && c.levelPlayRefreshToken))
  );
  return {
    connected,
    organizationId: c.organizationId,
    projectId: c.projectId,
    environmentId: c.environmentId,
    environmentName: c.environmentName || "production",
    plasticServerUrl: c.plasticServerUrl,
    plasticOrg: c.plasticOrg,
    vivoxDomain: c.vivoxDomain,
    vivoxIssuer: c.vivoxIssuer,
    mcpBridgeUrl: c.mcpBridgeUrl,
    hasServiceAccount,
    serviceAccountKeyIdMasked: maskKeyId(c.serviceAccountKeyId),
    hasBuildApiKey: Boolean(c.buildApiKey),
    hasLevelPlay: Boolean(c.levelPlaySecretKey && c.levelPlayRefreshToken),
    hasVivoxSecret: Boolean(c.vivoxSecret),
    hasMcpToken: Boolean(c.mcpToken),
    updatedAt: c.updatedAt,
  };
}

function isPrivateOrMetadataHost(hostname: string, allowLoopback: boolean): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (h === "metadata.google.internal" || h.endsWith(".metadata.internal")) return true;
  if (h === "0.0.0.0" || h === "::") return true;
  if (h === "localhost" || h === "127.0.0.1" || h === "::1") {
    return !allowLoopback;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 169 && b === 254) return true; // cloud metadata / link-local
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return !allowLoopback;
    if (a === 0) return true;
  }
  if (h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
  return false;
}

export function validateExternalEndpointUrl(
  rawUrl: string,
  options: { allowLoopback?: boolean; label: string }
): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${options.label} must be a valid URL starting with https:// (or http:// for a local bridge).`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`${options.label} only supports http:// or https:// URLs.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${options.label} must not embed credentials inside the URL.`);
  }
  if (isPrivateOrMetadataHost(parsed.hostname, Boolean(options.allowLoopback))) {
    throw new Error(
      options.allowLoopback
        ? `${options.label} cannot point to cloud metadata or private internal network addresses.`
        : `${options.label} must point to a public cloud host (https://).`
    );
  }
  if (
    parsed.protocol === "http:" &&
    !(options.allowLoopback && ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "")))
  ) {
    throw new Error(`${options.label} must use https:// for remote hosts.`);
  }
  return parsed.toString().replace(/\/+$/, "");
}

function assertValidId(value: string, label: string): string {
  const clean = String(value || "").trim();
  if (!clean) throw new Error(`${label} is required.`);
  if (!SAFE_ID_RE.test(clean) || clean.includes("..")) {
    throw new Error(`${label} contains invalid characters.`);
  }
  return clean;
}

function assertValidRepo(value: string, label: string): string {
  const clean = String(value || "").trim();
  if (!clean) throw new Error(`${label} is required.`);
  if (!SAFE_REPO_RE.test(clean) || clean.includes("..")) {
    throw new Error(`${label} contains invalid characters.`);
  }
  return clean;
}

function persistConfig(next: UnityStoredConfig): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
}

export function saveUnityConfig(patch: Partial<UnityStoredConfig>): UnityMaskedConfig {
  const current = readRawFileConfig();
  const merged: UnityStoredConfig = {
    ...EMPTY_CONFIG,
    ...current,
  };

  if (patch.organizationId !== undefined) {
    const v = String(patch.organizationId || "").trim();
    merged.organizationId = v ? assertValidId(v, "Organization ID") : "";
  }
  if (patch.projectId !== undefined) {
    const v = String(patch.projectId || "").trim();
    merged.projectId = v ? assertValidId(v, "Project ID") : "";
  }
  if (patch.environmentId !== undefined) {
    const v = String(patch.environmentId || "").trim();
    merged.environmentId = v ? assertValidId(v, "Environment ID") : "";
  }
  if (patch.environmentName !== undefined) {
    const v = String(patch.environmentName || "").trim();
    merged.environmentName = v ? assertValidId(v, "Environment name") : "production";
  }
  if (patch.plasticOrg !== undefined) {
    const v = String(patch.plasticOrg || "").trim();
    merged.plasticOrg = v ? assertValidId(v, "Unity Version Control Org") : "";
  }
  if (patch.plasticServerUrl !== undefined) {
    merged.plasticServerUrl = validateExternalEndpointUrl(patch.plasticServerUrl, {
      allowLoopback: false,
      label: "Plastic SCM Server URL",
    });
  }
  if (patch.mcpBridgeUrl !== undefined) {
    merged.mcpBridgeUrl = validateExternalEndpointUrl(patch.mcpBridgeUrl, {
      allowLoopback: true,
      label: "Unity MCP Bridge URL",
    });
  }

  // Secret fields: only overwrite when explicitly provided (allow explicit empty string when clear flag used)
  const stringSecretKeys: Array<keyof UnityStoredConfig> = [
    "serviceAccountKeyId",
    "serviceAccountSecretKey",
    "buildApiKey",
    "levelPlaySecretKey",
    "levelPlayRefreshToken",
    "vivoxDomain",
    "vivoxIssuer",
    "vivoxSecret",
    "mcpToken",
  ];
  for (const k of stringSecretKeys) {
    if (patch[k] !== undefined) {
      const val = String(patch[k] || "").trim();
      if (val.length > 512) throw new Error(`${k} exceeds maximum allowed length.`);
      (merged as unknown as Record<string, string | null>)[k] = val;
    }
  }

  merged.updatedAt = new Date().toISOString();
  persistConfig(merged);
  return getMaskedUnityConfig();
}

export function clearUnityConfig(): UnityMaskedConfig {
  if (fs.existsSync(CONFIG_FILE)) {
    fs.unlinkSync(CONFIG_FILE);
  }
  return getMaskedUnityConfig();
}

export function isUnityConfigured(): boolean {
  return getMaskedUnityConfig().connected;
}

export function syncUnityFromConnectorAuth(credentials?: Record<string, string>): UnityMaskedConfig {
  if (!credentials || typeof credentials !== "object") {
    throw new Error("Unity credentials are required.");
  }
  const orgId = String(credentials["Organization ID"] || credentials.organizationId || "").trim();
  const projectId = String(credentials["Project ID"] || credentials.projectId || "").trim();
  const keyId = String(credentials["Service Account Key ID"] || credentials.serviceAccountKeyId || "").trim();
  const secretKey = String(
    credentials["Service Account Secret Key"] || credentials.serviceAccountSecretKey || ""
  ).trim();
  if (!orgId || !projectId || !keyId || !secretKey) {
    throw new Error(
      "Organization ID, Project ID, Service Account Key ID, and Service Account Secret Key are all required."
    );
  }
  return saveUnityConfig({
    organizationId: orgId,
    projectId,
    serviceAccountKeyId: keyId,
    serviceAccountSecretKey: secretKey,
  });
}

function getServiceAccountAuthHeader(cfg: UnityStoredConfig): string {
  if (!cfg.serviceAccountKeyId || !cfg.serviceAccountSecretKey) {
    throw new Error(
      "Unity Service Account Key ID and Secret Key are required. Configure them in Unity Studio → Settings."
    );
  }
  const encoded = Buffer.from(`${cfg.serviceAccountKeyId}:${cfg.serviceAccountSecretKey}`).toString("base64");
  return `Basic ${encoded}`;
}

function getBuildAuthHeader(cfg: UnityStoredConfig): string {
  if (!cfg.buildApiKey) {
    throw new Error(
      "Unity Build Automation API Key is required. Add it in Unity Studio → Settings (Unity Cloud → DevOps → Settings)."
    );
  }
  return `Basic ${cfg.buildApiKey}`;
}

async function fetchJsonUpstream(
  url: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: unknown; rawText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      redirect: "error",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(init.headers || {}),
      },
    });
    const rawText = await res.text();
    let data: unknown = rawText;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        // leave plain text (e.g. build logs)
      }
    } else {
      data = null;
    }
    return { ok: res.ok, status: res.status, data, rawText };
  } finally {
    clearTimeout(timer);
  }
}

function formatUpstreamError(status: number, data: unknown, rawText: string): string {
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const detail = obj.detail || obj.error || obj.message || obj.title;
    if (detail) return `Unity API returned HTTP ${status}: ${String(detail)}`;
  }
  const snippet = String(rawText || "").trim().slice(0, 220);
  return snippet
    ? `Unity API returned HTTP ${status}: ${snippet}`
    : `Unity API returned HTTP ${status}.`;
}

function statusHint(status: number): string | undefined {
  if (status === 401) return "Check that your Key ID / Secret Key or API Key is valid and not revoked.";
  if (status === 403) return "Ensure the Service Account has the required Unity Cloud role for this service.";
  if (status === 404) return "Verify the Project ID, Environment ID, and resource identifier exist in Unity Cloud.";
  if (status === 429) return "Unity rate limit reached. Wait a moment and retry.";
  return undefined;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function signVivoxJwt(params: {
  issuer: string;
  secret: string;
  action: "login" | "join" | "mute" | "kick";
  fromUri: string;
  toUri?: string;
  ttlSeconds: number;
}): { token: string; payload: Record<string, string | number> } {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + Math.max(30, Math.min(3600, params.ttlSeconds));
  const jti = Math.floor(Date.now() * 1000 + Math.random() * 999);
  const header = { alg: "HS256", typ: "JWT" };
  const payload: Record<string, string | number> = {
    iss: params.issuer,
    exp,
    vxa: params.action,
    vxi: jti,
    f: params.fromUri,
  };
  if (params.toUri) payload.t = params.toUri;
  const headerSeg = base64UrlEncode(JSON.stringify(header));
  const payloadSeg = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerSeg}.${payloadSeg}`;
  const sig = crypto.createHmac("sha256", params.secret).update(signingInput).digest();
  return { token: `${signingInput}.${base64UrlEncode(sig)}`, payload };
}

export const UNITY_SQL_TEMPLATES: UnitySqlTemplate[] = [
  {
    id: "retention_cohorts",
    title: "D1 / D7 / D30 Retention Cohorts",
    description: "Classic retention curve grouped by install date from Unity Analytics EVENTS.",
    sql: `WITH installs AS (
  SELECT USER_ID, MIN(EVENT_DATE) AS install_date
  FROM EVENTS
  WHERE EVENT_NAME = 'newPlayer'
  GROUP BY 1
)
SELECT
  i.install_date,
  COUNT(DISTINCT i.USER_ID) AS cohort_size,
  ROUND(100.0 * COUNT(DISTINCT CASE WHEN DATEDIFF(day, i.install_date, e.EVENT_DATE) = 1 THEN e.USER_ID END) / NULLIF(COUNT(DISTINCT i.USER_ID), 0), 2) AS d1_pct,
  ROUND(100.0 * COUNT(DISTINCT CASE WHEN DATEDIFF(day, i.install_date, e.EVENT_DATE) = 7 THEN e.USER_ID END) / NULLIF(COUNT(DISTINCT i.USER_ID), 0), 2) AS d7_pct,
  ROUND(100.0 * COUNT(DISTINCT CASE WHEN DATEDIFF(day, i.install_date, e.EVENT_DATE) = 30 THEN e.USER_ID END) / NULLIF(COUNT(DISTINCT i.USER_ID), 0), 2) AS d30_pct
FROM installs i
LEFT JOIN EVENTS e ON i.USER_ID = e.USER_ID
GROUP BY 1
ORDER BY 1 DESC
LIMIT 30;`,
  },
  {
    id: "ftue_funnel",
    title: "FTUE Onboarding Funnel",
    description: "Drop-off across first session steps (boot → tutorial → first match).",
    sql: `SELECT
  EVENT_NAME,
  COUNT(DISTINCT USER_ID) AS players,
  COUNT(*) AS total_events
FROM EVENTS
WHERE EVENT_NAME IN ('gameStarted', 'tutorialStart', 'tutorialComplete', 'firstLevelComplete')
  AND EVENT_DATE >= DATEADD(day, -14, CURRENT_DATE())
GROUP BY 1
ORDER BY players DESC;`,
  },
  {
    id: "economy_balance",
    title: "Economy Sink / Source Ratio",
    description: "Compare virtual currency earned vs spent to detect inflation or bottlenecks.",
    sql: `SELECT
  EVENT_DATE,
  SUM(CASE WHEN EVENT_NAME = 'transaction' THEN TRY_TO_DOUBLE(EVENT_JSON:virtualCurrenciesReceived[0]:amount::string) ELSE 0 END) AS currency_earned,
  SUM(CASE WHEN EVENT_NAME = 'transaction' THEN TRY_TO_DOUBLE(EVENT_JSON:virtualCurrenciesSpent[0]:amount::string) ELSE 0 END) AS currency_spent
FROM EVENTS
WHERE EVENT_DATE >= DATEADD(day, -14, CURRENT_DATE())
GROUP BY 1
ORDER BY 1 DESC;`,
  },
  {
    id: "ad_arpu",
    title: "LevelPlay Ad Impression Revenue / DAU",
    description: "Daily ad revenue and impression volume per active player.",
    sql: `SELECT
  EVENT_DATE,
  COUNT(DISTINCT USER_ID) AS dau,
  COUNT(*) AS ad_impressions,
  ROUND(SUM(TRY_TO_DOUBLE(EVENT_JSON:adEcpmUsd::string)) / 1000.0, 4) AS est_revenue_usd,
  ROUND((SUM(TRY_TO_DOUBLE(EVENT_JSON:adEcpmUsd::string)) / 1000.0) / NULLIF(COUNT(DISTINCT USER_ID), 0), 4) AS ad_arpu_usd
FROM EVENTS
WHERE EVENT_NAME = 'adImpression'
  AND EVENT_DATE >= DATEADD(day, -30, CURRENT_DATE())
GROUP BY 1
ORDER BY 1 DESC;`,
  },
];

export const UNITY_COMMAND_PRESETS: UnityCommandPreset[] = [
  {
    id: "editmode_tests",
    category: "Testing",
    title: "Run EditMode Unit Tests",
    description: "Headless batchmode test run exporting NUnit XML results.",
    command: `unity -batchmode -projectPath "<PROJECT_PATH>" -runTests -testPlatform EditMode -testResults TestResults-EditMode.xml -quit -logFile -`,
  },
  {
    id: "playmode_tests",
    category: "Testing",
    title: "Run PlayMode Integration Tests",
    description: "Runs coroutine/frame-based gameplay tests headless.",
    command: `unity -batchmode -projectPath "<PROJECT_PATH>" -runTests -testPlatform PlayMode -testResults TestResults-PlayMode.xml -quit -logFile -`,
  },
  {
    id: "build_webgl",
    category: "Build",
    title: "Build WebGL Release",
    description: "Invokes a static C# BuildPipeline method to compile WebGL.",
    command: `unity -batchmode -nographics -projectPath "<PROJECT_PATH>" -buildTarget WebGL -executeMethod BuildScript.BuildWebGL -quit -logFile build-webgl.log`,
  },
  {
    id: "build_android",
    category: "Build",
    title: "Build Android AAB / APK",
    description: "Headless Android build invoking your project's BuildScript.BuildAndroid.",
    command: `unity -batchmode -nographics -projectPath "<PROJECT_PATH>" -buildTarget Android -executeMethod BuildScript.BuildAndroid -quit -logFile build-android.log`,
  },
  {
    id: "build_ios",
    category: "Build",
    title: "Export iOS Xcode Project",
    description: "Generates an Xcode project ready for signing and TestFlight upload.",
    command: `unity -batchmode -nographics -projectPath "<PROJECT_PATH>" -buildTarget iOS -executeMethod BuildScript.BuildiOS -quit -logFile build-ios.log`,
  },
  {
    id: "build_addressables",
    category: "Assets",
    title: "Build Addressables Content",
    description: "Compiles remote asset bundles before uploading to Unity CCD.",
    command: `unity -batchmode -nographics -projectPath "<PROJECT_PATH>" -executeMethod AddressablesBuildScript.BuildPlayerContent -quit -logFile build-addressables.log`,
  },
  {
    id: "mcp_custom_tool",
    category: "MCP Bridge",
    title: "Custom Unity McpToolRegistry C# Template",
    description: "Drop inside Assets/Editor/ to expose gameplay validators or scene tools to AgentForge bots.",
    command: `using UnityEditor;
using UnityEngine;

public static class AgentForgeGameTools
{
    [MenuItem("Tools/AgentForge/Validate Active Scene")]
    public static string ValidateActiveScene()
    {
        var missingScripts = 0;
        foreach (var go in Object.FindObjectsByType<GameObject>(FindObjectsSortMode.None))
            missingScripts += GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(go);
        return $"{{\\"scene\\":\\"{UnityEngine.SceneManagement.SceneManager.GetActiveScene().name}\\",\\"missingScripts\\":{missingScripts}}}";
    }
}`,
  },
];

export const UNITY_CAPABILITIES: UnityCapability[] = [
  // DevOps
  {
    id: "builds.listTargets",
    group: "DevOps",
    name: "List Build Targets",
    description: "List configured Unity Build Automation targets (WebGL, Android, iOS, PC, Console).",
    requiresApproval: false,
    credentialGroup: "buildApi",
    params: [],
  },
  {
    id: "builds.list",
    group: "DevOps",
    name: "List Builds",
    description: "Inspect recent builds across all targets or a specific build target ID.",
    requiresApproval: false,
    credentialGroup: "buildApi",
    params: [
      { name: "targetId", label: "Build Target ID", type: "string", placeholder: "_all (optional)" },
      { name: "perPage", label: "Limit", type: "string", placeholder: "15" },
    ],
  },
  {
    id: "builds.trigger",
    group: "DevOps",
    name: "Trigger Build",
    description: "Start a new cloud build for a target (optionally clean build).",
    requiresApproval: true,
    credentialGroup: "buildApi",
    params: [
      { name: "targetId", label: "Build Target ID", type: "string", required: true, placeholder: "android-release" },
      { name: "clean", label: "Clean Build", type: "select", options: ["false", "true"] },
    ],
  },
  {
    id: "builds.cancel",
    group: "DevOps",
    name: "Cancel Build",
    description: "Cancel a queued or running Unity Build Automation build.",
    requiresApproval: true,
    credentialGroup: "buildApi",
    params: [
      { name: "targetId", label: "Build Target ID", type: "string", required: true },
      { name: "buildNumber", label: "Build Number", type: "string", required: true },
    ],
  },
  {
    id: "builds.getLog",
    group: "DevOps",
    name: "Fetch Build Log",
    description: "Retrieve compiler output and errors for a specific build number.",
    requiresApproval: false,
    credentialGroup: "buildApi",
    params: [
      { name: "targetId", label: "Build Target ID", type: "string", required: true },
      { name: "buildNumber", label: "Build Number", type: "string", required: true },
    ],
  },
  {
    id: "ccd.listBuckets",
    group: "DevOps",
    name: "List CCD Buckets",
    description: "List Cloud Content Delivery buckets for Addressables and DLC patches.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" }],
  },
  {
    id: "ccd.listReleases",
    group: "DevOps",
    name: "List CCD Releases",
    description: "Inspect published content releases inside a CCD bucket.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [
      { name: "bucketId", label: "Bucket ID", type: "string", required: true },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "vcs.listRepos",
    group: "DevOps",
    name: "List Version Control Repos",
    description: "List Unity Version Control (Plastic SCM) repositories.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [],
  },
  {
    id: "vcs.listBranches",
    group: "DevOps",
    name: "List VCS Branches",
    description: "List branches inside a Unity Version Control repository.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "repoName", label: "Repository Name", type: "string", required: true }],
  },
  {
    id: "vcs.listChangesets",
    group: "DevOps",
    name: "List VCS Changesets",
    description: "Inspect recent changesets in a Unity Version Control repository.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "repoName", label: "Repository Name", type: "string", required: true }],
  },

  // Live-Ops
  {
    id: "remoteConfig.get",
    group: "Live-Ops",
    name: "Get Remote Config",
    description: "Fetch live Remote Config tuning keys and rules for an environment.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" }],
  },
  {
    id: "remoteConfig.update",
    group: "Live-Ops",
    name: "Update Remote Config",
    description: "Push updated game balance flags or tuning JSON to Remote Config.",
    requiresApproval: true,
    credentialGroup: "serviceAccount",
    params: [
      { name: "configId", label: "Config ID", type: "string", required: true },
      { name: "payload", label: "Config JSON Payload", type: "json", required: true, placeholder: `{"value":[{"key":"xpMultiplier","value":1.5,"type":"FLOAT"}]}` },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "cloudCode.listModules",
    group: "Live-Ops",
    name: "List Cloud Code Scripts",
    description: "List deployed server-side Cloud Code scripts for an environment.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" }],
  },
  {
    id: "cloudCode.getScript",
    group: "Live-Ops",
    name: "Inspect Cloud Code Script",
    description: "Retrieve metadata and source code for a single Cloud Code script.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [
      { name: "scriptName", label: "Script Name", type: "string", required: true },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "economy.getConfig",
    group: "Live-Ops",
    name: "Get Economy Catalog",
    description: "Read currencies, inventory items, virtual purchases, and real-money bundles.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" }],
  },
  {
    id: "cloudSave.getPlayerData",
    group: "Live-Ops",
    name: "Read Player Cloud Save",
    description: "Inspect saved player progression, inventory, or custom keys.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [
      { name: "playerId", label: "Player ID", type: "string", required: true },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "cloudSave.setPlayerData",
    group: "Live-Ops",
    name: "Write Player Cloud Save Key",
    description: "Update a specific player Cloud Save key for live support or QA testing.",
    requiresApproval: true,
    credentialGroup: "serviceAccount",
    params: [
      { name: "playerId", label: "Player ID", type: "string", required: true },
      { name: "key", label: "Key", type: "string", required: true },
      { name: "value", label: "JSON Value", type: "json", required: true, placeholder: `{"level":5}` },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "leaderboards.list",
    group: "Live-Ops",
    name: "List Leaderboards",
    description: "List all configured leaderboards in the environment.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" }],
  },
  {
    id: "leaderboards.getScores",
    group: "Live-Ops",
    name: "Get Leaderboard Scores",
    description: "Read top player scores for a leaderboard.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [
      { name: "leaderboardId", label: "Leaderboard ID", type: "string", required: true },
      { name: "limit", label: "Limit", type: "string", placeholder: "25" },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "leaderboards.deleteScore",
    group: "Live-Ops",
    name: "Delete Flagged Score",
    description: "Remove a player's score entry from a leaderboard (anti-cheat moderation).",
    requiresApproval: true,
    credentialGroup: "serviceAccount",
    params: [
      { name: "leaderboardId", label: "Leaderboard ID", type: "string", required: true },
      { name: "playerId", label: "Player ID", type: "string", required: true },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "playerAuth.getPlayer",
    group: "Live-Ops",
    name: "Lookup Player Account",
    description: "Inspect a player identity record via Unity Player Authentication.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "playerId", label: "Player ID", type: "string", required: true }],
  },

  // Assets & Design
  {
    id: "assets.search",
    group: "Assets & Design",
    name: "Search Cloud Asset Manager",
    description: "Search 3D models, textures, audio, and prefabs stored in Unity Asset Manager.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [
      { name: "query", label: "Search Query", type: "string", placeholder: "character, sword, skybox" },
      { name: "limit", label: "Limit", type: "string", placeholder: "20" },
    ],
  },
  {
    id: "assets.create",
    group: "Assets & Design",
    name: "Create Asset Entry",
    description: "Register a new asset metadata entry in Unity Cloud Asset Manager.",
    requiresApproval: true,
    credentialGroup: "serviceAccount",
    params: [
      { name: "name", label: "Asset Name", type: "string", required: true },
      { name: "type", label: "Asset Type", type: "select", options: ["3D Model", "2D Texture", "Audio", "Material", "Prefab", "Document"] },
      { name: "description", label: "Description", type: "string" },
    ],
  },
  {
    id: "localization.checkConfig",
    group: "Assets & Design",
    name: "Audit Localization Collections",
    description: "Checks Asset Manager & Remote Config for localization tables and locale keys.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" }],
  },

  // Multiplayer & Voice (Multiplay Hosting intentionally excluded — retired March 31, 2026)
  {
    id: "matchmaker.listQueues",
    group: "Multiplayer & Voice",
    name: "List Matchmaker Queues",
    description: "Inspect Matchmaker queues and ticket rules (use Cloud Code or external fleets; Multiplay Hosting retired Mar 2026).",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" }],
  },
  {
    id: "lobby.list",
    group: "Multiplayer & Voice",
    name: "List Active Lobbies",
    description: "Query live multiplayer lobbies for player counts, regions, and state.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [
      { name: "count", label: "Max Results", type: "string", placeholder: "20" },
      { name: "environmentId", label: "Environment ID", type: "string", placeholder: "uses default" },
    ],
  },
  {
    id: "vivox.signToken",
    group: "Multiplayer & Voice",
    name: "Sign Vivox Voice Token",
    description: "Generate a real HS256-signed Vivox login, join, mute, or kick token server-side.",
    requiresApproval: true,
    credentialGroup: "vivox",
    params: [
      { name: "action", label: "Token Action", type: "select", options: ["login", "join", "mute", "kick"] },
      { name: "playerId", label: "Player ID", type: "string", required: true },
      { name: "channelName", label: "Channel Name (join/mute/kick)", type: "string", placeholder: "lobby-alpha" },
      { name: "ttlSeconds", label: "TTL Seconds", type: "string", placeholder: "90" },
    ],
  },

  // Analytics & Ads
  {
    id: "diagnostics.listIssues",
    group: "Analytics & Ads",
    name: "List Crash & Exception Reports",
    description: "Fetch Cloud Diagnostics crash and exception reports for the project.",
    requiresApproval: false,
    credentialGroup: "serviceAccount",
    params: [{ name: "limit", label: "Limit", type: "string", placeholder: "20" }],
  },
  {
    id: "analytics.sendEvent",
    group: "Analytics & Ads",
    name: "Send Analytics Event",
    description: "Post a live test event to the Unity Analytics Collect API.",
    requiresApproval: true,
    credentialGroup: "none",
    params: [
      { name: "userId", label: "User ID", type: "string", required: true, placeholder: "qa-user-01" },
      { name: "eventName", label: "Event Name", type: "string", required: true, placeholder: "levelComplete" },
      { name: "eventParams", label: "Event Params JSON", type: "json", placeholder: `{"level":3,"score":4200}` },
      { name: "environmentName", label: "Environment Name", type: "string", placeholder: "production" },
    ],
  },
  {
    id: "analytics.sqlTemplates",
    group: "Analytics & Ads",
    name: "Load Analytics SQL Templates",
    description: "Reusable UGS Data Explorer SQL queries for retention, FTUE, economy, and ad ARPU.",
    requiresApproval: false,
    credentialGroup: "none",
    params: [],
  },
  {
    id: "levelplay.getReport",
    group: "Analytics & Ads",
    name: "LevelPlay Ads Revenue Report",
    description: "Pull real mediation impressions, eCPM, and revenue from ironSource/LevelPlay Reporting API.",
    requiresApproval: false,
    credentialGroup: "levelPlay",
    params: [
      { name: "startDate", label: "Start Date (YYYY-MM-DD)", type: "string", required: true, placeholder: "2026-12-01" },
      { name: "endDate", label: "End Date (YYYY-MM-DD)", type: "string", required: true, placeholder: "2026-12-20" },
      { name: "metrics", label: "Metrics", type: "string", placeholder: "revenue,impressions,eCPM,clicks" },
    ],
  },

  // Editor & CLI
  {
    id: "editor.status",
    group: "Editor & CLI",
    name: "Probe Unity MCP Bridge",
    description: "Calls tools/list on your configured Unity Editor MCP Bridge for Scene, C#, Prefab, Console & Play Mode tools.",
    requiresApproval: false,
    credentialGroup: "mcpBridge",
    params: [],
  },
  {
    id: "editor.invoke",
    group: "Editor & CLI",
    name: "Call Unity Editor MCP Tool",
    description: "Invoke a tool exposed by your running Unity Editor MCP Bridge (e.g., GameObject/Prefab/PlayMode ops).",
    requiresApproval: true,
    credentialGroup: "mcpBridge",
    params: [
      { name: "toolName", label: "MCP Tool Name", type: "string", required: true, placeholder: "get_scene_hierarchy" },
      { name: "arguments", label: "Arguments JSON", type: "json", placeholder: `{}` },
    ],
  },
  {
    id: "editor.commands",
    group: "Editor & CLI",
    name: "CLI & McpToolRegistry Presets",
    description: "Copy-ready batchmode test/build commands and C# custom tool template.",
    requiresApproval: false,
    credentialGroup: "none",
    params: [],
  },
];

function parseJsonArg(raw: unknown, label: string): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  const s = String(raw ?? "").trim();
  if (!s) return {};
  try {
    const parsed = JSON.parse(s);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`${label} must be a JSON object.`);
    }
    return parsed as Record<string, unknown>;
  } catch (err: any) {
    throw new Error(`${label} is invalid JSON: ${err?.message || "parse error"}`);
  }
}

function getEnvId(cfg: UnityStoredConfig, args: Record<string, unknown>): string {
  const chosen = String(args.environmentId || cfg.environmentId || "").trim();
  if (!chosen) {
    throw new Error(
      "Environment ID is required for this Unity service. Set a default Environment ID in Unity Studio → Settings."
    );
  }
  return assertValidId(chosen, "Environment ID");
}

async function getLevelPlayBearerToken(cfg: UnityStoredConfig): Promise<string> {
  if (!cfg.levelPlaySecretKey || !cfg.levelPlayRefreshToken) {
    throw new Error(
      "LevelPlay Secret Key and Refresh Token are required. Configure them in Unity Studio → Settings."
    );
  }
  const authRes = await fetchJsonUpstream("https://platform.ironsrc.com/partners/publisher/auth", {
    method: "GET",
    headers: {
      secretkey: cfg.levelPlaySecretKey,
      refreshToken: cfg.levelPlayRefreshToken,
    },
  });
  if (!authRes.ok) {
    throw new Error(formatUpstreamError(authRes.status, authRes.data, authRes.rawText));
  }
  const token = typeof authRes.data === "string" ? authRes.data.replace(/^"|"$/g, "").trim() : "";
  if (!token) throw new Error("LevelPlay auth endpoint did not return a bearer token.");
  return token;
}

export async function runUnityAction(
  actionId: string,
  args: Record<string, unknown> = {},
  options: { approved?: boolean } = {}
): Promise<UnityActionResult> {
  const start = Date.now();
  const cap = UNITY_CAPABILITIES.find((c) => c.id === actionId);
  if (!cap) {
    return {
      ok: false,
      action: actionId,
      durationMs: Date.now() - start,
      error: `Unknown Unity action: ${actionId}`,
    };
  }
  if (cap.requiresApproval && !options.approved) {
    return {
      ok: false,
      action: actionId,
      durationMs: Date.now() - start,
      error: `Action "${cap.name}" modifies live data or triggers a job and requires explicit confirmation.`,
    };
  }

  const cfg = loadUnityConfig();
  const enc = encodeURIComponent;

  try {
    // No-credential helpers
    if (actionId === "analytics.sqlTemplates") {
      return { ok: true, action: actionId, durationMs: Date.now() - start, data: UNITY_SQL_TEMPLATES };
    }
    if (actionId === "editor.commands") {
      return { ok: true, action: actionId, durationMs: Date.now() - start, data: UNITY_COMMAND_PRESETS };
    }

    // Build Automation
    if (actionId === "builds.listTargets") {
      const orgId = assertValidId(cfg.organizationId, "Organization ID");
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const res = await fetchJsonUpstream(
        `https://build-api.cloud.unity3d.com/api/v1/orgs/${enc(orgId)}/projects/${enc(projectId)}/buildtargets`,
        { headers: { Authorization: getBuildAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "builds.list") {
      const orgId = assertValidId(cfg.organizationId, "Organization ID");
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const targetRaw = String(args.targetId || "_all").trim();
      const targetId = assertValidId(targetRaw, "Build Target ID");
      const perPage = Math.max(1, Math.min(50, Number(args.perPage || 15) || 15));
      const res = await fetchJsonUpstream(
        `https://build-api.cloud.unity3d.com/api/v1/orgs/${enc(orgId)}/projects/${enc(projectId)}/buildtargets/${enc(targetId)}/builds?per_page=${perPage}`,
        { headers: { Authorization: getBuildAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "builds.trigger") {
      const orgId = assertValidId(cfg.organizationId, "Organization ID");
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const targetId = assertValidId(String(args.targetId || ""), "Build Target ID");
      const clean = String(args.clean || "false") === "true";
      const res = await fetchJsonUpstream(
        `https://build-api.cloud.unity3d.com/api/v1/orgs/${enc(orgId)}/projects/${enc(projectId)}/buildtargets/${enc(targetId)}/builds`,
        {
          method: "POST",
          headers: { Authorization: getBuildAuthHeader(cfg), "Content-Type": "application/json" },
          body: JSON.stringify({ clean, delay: 0 }),
        }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "builds.cancel") {
      const orgId = assertValidId(cfg.organizationId, "Organization ID");
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const targetId = assertValidId(String(args.targetId || ""), "Build Target ID");
      const buildNumber = String(args.buildNumber || "").trim();
      if (!NUMERIC_ID_RE.test(buildNumber)) throw new Error("Build Number must be numeric.");
      const res = await fetchJsonUpstream(
        `https://build-api.cloud.unity3d.com/api/v1/orgs/${enc(orgId)}/projects/${enc(projectId)}/buildtargets/${enc(targetId)}/builds/${enc(buildNumber)}`,
        { method: "DELETE", headers: { Authorization: getBuildAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data || { cancelled: true } }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "builds.getLog") {
      const orgId = assertValidId(cfg.organizationId, "Organization ID");
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const targetId = assertValidId(String(args.targetId || ""), "Build Target ID");
      const buildNumber = String(args.buildNumber || "").trim();
      if (!NUMERIC_ID_RE.test(buildNumber)) throw new Error("Build Number must be numeric.");
      const res = await fetchJsonUpstream(
        `https://build-api.cloud.unity3d.com/api/v1/orgs/${enc(orgId)}/projects/${enc(projectId)}/buildtargets/${enc(targetId)}/builds/${enc(buildNumber)}/log`,
        { headers: { Authorization: getBuildAuthHeader(cfg), Accept: "text/plain" } }
      );
      return res.ok
        ? {
            ok: true,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            data: res.rawText.slice(-16_000),
          }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // CCD
    if (actionId === "ccd.listBuckets") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/ccd/management/v1/projects/${enc(projectId)}/environments/${enc(envId)}/buckets`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "ccd.listReleases") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const bucketId = assertValidId(String(args.bucketId || ""), "Bucket ID");
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/ccd/management/v1/projects/${enc(projectId)}/environments/${enc(envId)}/buckets/${enc(bucketId)}/releases`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Unity Version Control / Plastic SCM
    if (actionId === "vcs.listRepos" || actionId === "vcs.listBranches" || actionId === "vcs.listChangesets") {
      const orgId = assertValidId(cfg.plasticOrg || cfg.organizationId, "Unity Version Control Org / Organization ID");
      const base = cfg.plasticServerUrl
        ? validateExternalEndpointUrl(cfg.plasticServerUrl, { allowLoopback: false, label: "Plastic SCM Server URL" })
        : `https://services.api.unity.com/unity-version-control/v1/orgs/${enc(orgId)}`;
      let url = `${base}/repositories`;
      if (actionId === "vcs.listBranches") {
        const repoName = assertValidRepo(String(args.repoName || ""), "Repository Name");
        url = `${base}/repositories/${enc(repoName)}/branches`;
      } else if (actionId === "vcs.listChangesets") {
        const repoName = assertValidRepo(String(args.repoName || ""), "Repository Name");
        url = `${base}/repositories/${enc(repoName)}/changesets`;
      }
      const res = await fetchJsonUpstream(url, {
        headers: { Authorization: getServiceAccountAuthHeader(cfg) },
      });
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: "Verify your Plastic SCM org name or optional regional server URL in Settings.",
          };
    }

    // Remote Config
    if (actionId === "remoteConfig.get") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/remote-config/v1/projects/${enc(projectId)}/environments/${enc(envId)}/configs`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "remoteConfig.update") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const configId = assertValidId(String(args.configId || ""), "Config ID");
      const payload = parseJsonArg(args.payload, "Config JSON Payload");
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/remote-config/v1/projects/${enc(projectId)}/environments/${enc(envId)}/configs/${enc(configId)}`,
        {
          method: "PUT",
          headers: {
            Authorization: getServiceAccountAuthHeader(cfg),
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Cloud Code
    if (actionId === "cloudCode.listModules") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/cloud-code/v1/projects/${enc(projectId)}/environments/${enc(envId)}/scripts`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "cloudCode.getScript") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const scriptName = assertValidId(String(args.scriptName || ""), "Script Name");
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/cloud-code/v1/projects/${enc(projectId)}/environments/${enc(envId)}/scripts/${enc(scriptName)}`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Economy
    if (actionId === "economy.getConfig") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/economy/v2/projects/${enc(projectId)}/environments/${enc(envId)}/configuration`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Cloud Save
    if (actionId === "cloudSave.getPlayerData") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const playerId = assertValidId(String(args.playerId || ""), "Player ID");
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/cloud-save/v1/data/projects/${enc(projectId)}/environments/${enc(envId)}/players/${enc(playerId)}/items`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "cloudSave.setPlayerData") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const playerId = assertValidId(String(args.playerId || ""), "Player ID");
      const key = assertValidId(String(args.key || ""), "Key");
      const value = parseJsonArg(args.value, "JSON Value");
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/cloud-save/v1/data/projects/${enc(projectId)}/environments/${enc(envId)}/players/${enc(playerId)}/items`,
        {
          method: "POST",
          headers: {
            Authorization: getServiceAccountAuthHeader(cfg),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ key, value }),
        }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Leaderboards
    if (actionId === "leaderboards.list") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/leaderboards/v1/projects/${enc(projectId)}/environments/${enc(envId)}/leaderboards`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "leaderboards.getScores") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const leaderboardId = assertValidId(String(args.leaderboardId || ""), "Leaderboard ID");
      const limit = Math.max(1, Math.min(100, Number(args.limit || 25) || 25));
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/leaderboards/v1/projects/${enc(projectId)}/environments/${enc(envId)}/leaderboards/${enc(leaderboardId)}/scores?limit=${limit}`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "leaderboards.deleteScore") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const leaderboardId = assertValidId(String(args.leaderboardId || ""), "Leaderboard ID");
      const playerId = assertValidId(String(args.playerId || ""), "Player ID");
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/leaderboards/v1/projects/${enc(projectId)}/environments/${enc(envId)}/leaderboards/${enc(leaderboardId)}/players/${enc(playerId)}/scores`,
        { method: "DELETE", headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data || { deleted: true } }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Player Auth lookup
    if (actionId === "playerAuth.getPlayer") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const playerId = assertValidId(String(args.playerId || ""), "Player ID");
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/player-identity/v1/projects/${enc(projectId)}/users/${enc(playerId)}`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Cloud Asset Manager
    if (actionId === "assets.search") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const limit = Math.max(1, Math.min(100, Number(args.limit || 20) || 20));
      const query = String(args.query || "").trim();
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/assets/v1/projects/${enc(projectId)}/assets/search?limit=${limit}`,
        {
          method: "POST",
          headers: {
            Authorization: getServiceAccountAuthHeader(cfg),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query: query ? { name: query } : {},
          }),
        }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "assets.create") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const name = String(args.name || "").trim();
      if (!name) throw new Error("Asset Name is required.");
      const type = String(args.type || "3D Model").trim();
      const description = String(args.description || "").trim();
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/assets/v1/projects/${enc(projectId)}/assets`,
        {
          method: "POST",
          headers: {
            Authorization: getServiceAccountAuthHeader(cfg),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ name, type, description }),
        }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Localization audit
    if (actionId === "localization.checkConfig") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const authHeader = getServiceAccountAuthHeader(cfg);
      const [rc, assets] = await Promise.all([
        fetchJsonUpstream(
          `https://services.api.unity.com/remote-config/v1/projects/${enc(projectId)}/environments/${enc(envId)}/configs`,
          { headers: { Authorization: authHeader } }
        ),
        fetchJsonUpstream(
          `https://services.api.unity.com/assets/v1/projects/${enc(projectId)}/assets/search?limit=25`,
          {
            method: "POST",
            headers: { Authorization: authHeader, "Content-Type": "application/json" },
            body: JSON.stringify({ query: { name: "local" } }),
          }
        ),
      ]);
      const ok = rc.ok || assets.ok;
      return {
        ok,
        action: actionId,
        upstreamStatus: rc.status,
        durationMs: Date.now() - start,
        data: {
          remoteConfigStatus: rc.status,
          remoteConfigPreview: rc.ok ? rc.data : formatUpstreamError(rc.status, rc.data, rc.rawText),
          assetManagerStatus: assets.status,
          assetMatches: assets.ok ? assets.data : formatUpstreamError(assets.status, assets.data, assets.rawText),
        },
        error: ok ? undefined : formatUpstreamError(rc.status, rc.data, rc.rawText),
      };
    }

    // Multiplayer: Matchmaker & Lobby (Multiplay Hosting intentionally excluded — shut down March 31, 2026)
    if (actionId === "matchmaker.listQueues") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/matchmaker/v2/projects/${enc(projectId)}/environments/${enc(envId)}/queues`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    if (actionId === "lobby.list") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envId = getEnvId(cfg, args);
      const count = Math.max(1, Math.min(100, Number(args.count || 20) || 20));
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/lobby/v1/projects/${enc(projectId)}/environments/${enc(envId)}/lobbies/query`,
        {
          method: "POST",
          headers: {
            Authorization: getServiceAccountAuthHeader(cfg),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ count }),
        }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Vivox real HS256 JWT token signing
    if (actionId === "vivox.signToken") {
      if (!cfg.vivoxDomain || !cfg.vivoxIssuer || !cfg.vivoxSecret) {
        throw new Error(
          "Vivox Domain, Issuer, and Secret Key are required. Configure them in Unity Studio → Settings."
        );
      }
      const action = String(args.action || "login") as "login" | "join" | "mute" | "kick";
      if (!["login", "join", "mute", "kick"].includes(action)) {
        throw new Error("Vivox action must be login, join, mute, or kick.");
      }
      const playerId = assertValidId(String(args.playerId || ""), "Player ID");
      const fromUri = `sip:.${cfg.vivoxIssuer}.${playerId}.@${cfg.vivoxDomain}`;
      let toUri: string | undefined;
      if (action !== "login") {
        const channelName = assertValidId(String(args.channelName || ""), "Channel Name");
        toUri = `sip:confctl-g-${cfg.vivoxIssuer}.${channelName}@${cfg.vivoxDomain}`;
      }
      const ttlSeconds = Number(args.ttlSeconds || 90) || 90;
      const signed = signVivoxJwt({
        issuer: cfg.vivoxIssuer,
        secret: cfg.vivoxSecret,
        action,
        fromUri,
        toUri,
        ttlSeconds,
      });
      return {
        ok: true,
        action: actionId,
        durationMs: Date.now() - start,
        data: {
          action,
          fromUri,
          toUri: toUri || null,
          expiresAt: new Date(Number(signed.payload.exp) * 1000).toISOString(),
          token: signed.token,
        },
      };
    }

    // Cloud Diagnostics
    if (actionId === "diagnostics.listIssues") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const limit = Math.max(1, Math.min(50, Number(args.limit || 20) || 20));
      const res = await fetchJsonUpstream(
        `https://services.api.unity.com/cloud-diagnostics/v1/projects/${enc(projectId)}/reports?limit=${limit}`,
        { headers: { Authorization: getServiceAccountAuthHeader(cfg) } }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: "Ensure Cloud Diagnostics is enabled for this Unity project and your Service Account has Diagnostics Viewer role.",
          };
    }

    // Unity Analytics Collect API
    if (actionId === "analytics.sendEvent") {
      const projectId = assertValidId(cfg.projectId, "Project ID");
      const envName = assertValidId(
        String(args.environmentName || cfg.environmentName || "production"),
        "Environment Name"
      );
      const userId = assertValidId(String(args.userId || ""), "User ID");
      const eventName = assertValidId(String(args.eventName || ""), "Event Name");
      const eventParams = parseJsonArg(args.eventParams, "Event Params JSON");
      const res = await fetchJsonUpstream(
        `https://collect.analytics.unity3d.com/api/analytics/collect/v1/projects/${enc(projectId)}/environments/${enc(envName)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventList: [
              {
                eventName,
                userID: userId,
                eventUUID: crypto.randomUUID(),
                eventTimestamp: new Date().toISOString(),
                eventParams,
              },
            ],
          }),
        }
      );
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data || { accepted: true, eventName, environmentName: envName } }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: "Verify the project has Unity Analytics enabled and environmentName matches an active environment.",
          };
    }

    // LevelPlay Ads Reporting API
    if (actionId === "levelplay.getReport") {
      const startDate = String(args.startDate || "").trim();
      const endDate = String(args.endDate || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        throw new Error("Start Date and End Date must be formatted as YYYY-MM-DD.");
      }
      const metrics = String(args.metrics || "revenue,impressions,eCPM,clicks")
        .replace(/[^a-zA-Z0-9_,]/g, "")
        .slice(0, 120);
      const token = await getLevelPlayBearerToken(cfg);
      const url = `https://platform.ironsrc.com/partners/publisher/mediation/applications/v6/stats?startDate=${enc(startDate)}&endDate=${enc(endDate)}&metrics=${enc(metrics)}`;
      const res = await fetchJsonUpstream(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: statusHint(res.status),
          };
    }

    // Unity Editor MCP Bridge
    if (actionId === "editor.status" || actionId === "editor.invoke") {
      const mcpUrl = validateExternalEndpointUrl(cfg.mcpBridgeUrl, {
        allowLoopback: true,
        label: "Unity MCP Bridge URL",
      });
      if (!mcpUrl) {
        throw new Error(
          "No Unity MCP Bridge URL configured yet. Add your Unity Editor MCP bridge endpoint (e.g. an HTTPS tunnel or local bridge URL) in Settings."
        );
      }
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.mcpToken) headers.Authorization = `Bearer ${cfg.mcpToken}`;

      const body =
        actionId === "editor.status"
          ? { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
          : {
              jsonrpc: "2.0",
              id: 2,
              method: "tools/call",
              params: {
                name: assertValidId(String(args.toolName || ""), "MCP Tool Name"),
                arguments: parseJsonArg(args.arguments, "Arguments JSON"),
              },
            };

      const res = await fetchJsonUpstream(mcpUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      return res.ok
        ? { ok: true, action: actionId, upstreamStatus: res.status, durationMs: Date.now() - start, data: res.data }
        : {
            ok: false,
            action: actionId,
            upstreamStatus: res.status,
            durationMs: Date.now() - start,
            error: formatUpstreamError(res.status, res.data, res.rawText),
            hint: "Ensure the Unity Editor MCP Bridge package is running and reachable from this server.",
          };
    }

    return {
      ok: false,
      action: actionId,
      durationMs: Date.now() - start,
      error: `Action handler not implemented: ${actionId}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      action: actionId,
      durationMs: Date.now() - start,
      error: err?.name === "AbortError" ? "Unity request timed out after 15 seconds." : err?.message || "Unity request failed.",
    };
  }
}

export async function testUnityConnectivity(): Promise<UnityTestResult> {
  const cfg = loadUnityConfig();
  const checks: UnityServiceCheck[] = [];

  // 1. Unity Cloud Service Account check (Remote Config)
  if (cfg.serviceAccountKeyId && cfg.serviceAccountSecretKey && cfg.projectId && cfg.environmentId) {
    const r = await runUnityAction("remoteConfig.get", { environmentId: cfg.environmentId });
    checks.push({
      service: "UGS Remote Config (Service Account)",
      configured: true,
      ok: r.ok,
      status: r.upstreamStatus,
      message: r.ok ? "Authenticated and fetched Remote Config." : r.error || "Failed to authenticate.",
    });
  } else {
    checks.push({
      service: "UGS Remote Config (Service Account)",
      configured: Boolean(cfg.serviceAccountKeyId && cfg.serviceAccountSecretKey),
      ok: false,
      message:
        cfg.serviceAccountKeyId && cfg.serviceAccountSecretKey
          ? "Add an Environment ID in Settings to probe live Remote Config."
          : "Not configured (add Service Account Key ID & Secret Key).",
    });
  }

  // 2. Build Automation API check
  if (cfg.buildApiKey && cfg.organizationId && cfg.projectId) {
    const r = await runUnityAction("builds.listTargets");
    checks.push({
      service: "Unity Build Automation",
      configured: true,
      ok: r.ok,
      status: r.upstreamStatus,
      message: r.ok ? "Authenticated and listed build targets." : r.error || "Failed to authenticate.",
    });
  } else {
    checks.push({
      service: "Unity Build Automation",
      configured: Boolean(cfg.buildApiKey),
      ok: false,
      message: "Optional: add Build Automation API Key to manage cloud builds & logs.",
    });
  }

  // 3. LevelPlay Ads Reporting check
  if (cfg.levelPlaySecretKey && cfg.levelPlayRefreshToken) {
    try {
      await getLevelPlayBearerToken(cfg);
      checks.push({
        service: "LevelPlay Monetization Reporting",
        configured: true,
        ok: true,
        status: 200,
        message: "Exchanged Refresh Token + Secret Key for a live bearer token.",
      });
    } catch (err: any) {
      checks.push({
        service: "LevelPlay Monetization Reporting",
        configured: true,
        ok: false,
        message: err?.message || "LevelPlay authentication failed.",
      });
    }
  } else {
    checks.push({
      service: "LevelPlay Monetization Reporting",
      configured: false,
      ok: false,
      message: "Optional: add LevelPlay Secret Key & Refresh Token for ad revenue reports.",
    });
  }

  // 4. Unity MCP Editor Bridge check
  if (cfg.mcpBridgeUrl) {
    const r = await runUnityAction("editor.status");
    checks.push({
      service: "Unity Editor MCP Bridge",
      configured: true,
      ok: r.ok,
      status: r.upstreamStatus,
      message: r.ok ? "Reached Unity Editor MCP Bridge tools/list." : r.error || "Bridge unreachable.",
    });
  } else {
    checks.push({
      service: "Unity Editor MCP Bridge",
      configured: false,
      ok: false,
      message: "Optional: add an MCP Bridge URL to control Scene, Prefabs, Console & Play Mode.",
    });
  }

  const anyConfiguredOk = checks.some((c) => c.configured && c.ok);
  return {
    ok: anyConfiguredOk,
    checkedAt: new Date().toISOString(),
    checks,
  };
}
