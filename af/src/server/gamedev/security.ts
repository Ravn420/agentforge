import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { GameDevConnectorSpec, GameDevMaskedConfig } from "../../shared/gameDevTypes";

const DATA_DIR = path.resolve(process.cwd(), "data", "gamedev");
const STORE_FILE = path.join(DATA_DIR, "config.json");

const SAFE_ID_RE = /^[a-zA-Z0-9._:@/-]{1,160}$/;
const DEFAULT_TIMEOUT_MS = 18_000;
const MAX_TEXT_BYTES = 2_000_000;
const MAX_BINARY_BYTES = 5_000_000;

export type RawConnectorStore = Record<
  string,
  {
    fields: Record<string, string>;
    updatedAt: string;
  }
>;

function readStore(): RawConnectorStore {
  try {
    if (!fs.existsSync(STORE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: RawConnectorStore): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), { encoding: "utf8", mode: 0o600 });
}

function envKeyFor(connectorId: string, fieldKey: string): string {
  const c = connectorId.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase();
  const f = fieldKey.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[^a-zA-Z0-9]/g, "_").toUpperCase();
  return `GAMEDEV_${c}_${f}`;
}

export function getConnectorCredentials(spec: GameDevConnectorSpec): Record<string, string> {
  const store = readStore();
  const saved = store[spec.id]?.fields || {};
  const out: Record<string, string> = {};
  for (const field of spec.fields) {
    const fileVal = typeof saved[field.key] === "string" ? saved[field.key].trim() : "";
    const envVal = String(process.env[envKeyFor(spec.id, field.key)] || "").trim();
    out[field.key] = fileVal || envVal;
  }
  return out;
}

export function isConnectorConfigured(spec: GameDevConnectorSpec): boolean {
  if (!spec.requiresKey) return true;
  const creds = getConnectorCredentials(spec);
  const requiredFields = spec.fields.filter((f) => f.required);
  if (requiredFields.length > 0) {
    return requiredFields.every((f) => Boolean(creds[f.key]));
  }
  return Object.values(creds).some(Boolean);
}

function maskPreview(val: string): string {
  const s = String(val || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "••••••";
  return `${s.slice(0, 3)}…${s.slice(-3)}`;
}

export function getMaskedConnectorConfig(spec: GameDevConnectorSpec): GameDevMaskedConfig {
  const store = readStore();
  const creds = getConnectorCredentials(spec);
  const values: Record<string, string> = {};
  const secretFlags: Record<string, { saved: boolean; preview: string }> = {};
  for (const field of spec.fields) {
    if (field.secret) {
      secretFlags[field.key] = {
        saved: Boolean(creds[field.key]),
        preview: creds[field.key] ? maskPreview(creds[field.key]) : "",
      };
    } else {
      values[field.key] = creds[field.key] || "";
    }
  }
  const configured = isConnectorConfigured(spec);
  return {
    id: spec.id,
    name: spec.name,
    configured,
    ready: configured,
    updatedAt: store[spec.id]?.updatedAt || null,
    values,
    secretFlags,
  };
}

export function isPrivateOrMetadataHost(hostname: string, allowLoopback: boolean): boolean {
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
    if (a === 169 && b === 254) return true;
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

export function validateEndpointUrl(
  rawUrl: string,
  label: string,
  allowLoopback: boolean
): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} must be a valid URL starting with https://`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`${label} only allows http:// or https:// URLs.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must not embed credentials inside the URL.`);
  }
  if (isPrivateOrMetadataHost(parsed.hostname, allowLoopback)) {
    throw new Error(
      allowLoopback
        ? `${label} cannot target cloud metadata or private internal network addresses.`
        : `${label} must point to a public https:// host.`
    );
  }
  const hostBare = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isLoopback = hostBare === "localhost" || hostBare === "127.0.0.1" || hostBare === "::1";
  if (parsed.protocol === "http:" && !(allowLoopback && isLoopback)) {
    throw new Error(`${label} must use https:// for remote hosts.`);
  }
  return parsed.toString().replace(/\/+$/, "");
}

export function saveConnectorCredentials(
  spec: GameDevConnectorSpec,
  incoming: Record<string, unknown>
): GameDevMaskedConfig {
  const store = readStore();
  const prev = store[spec.id]?.fields || {};
  const next: Record<string, string> = { ...prev };
  const allowLoopback =
    spec.architecture === "mcp_bridge" ||
    spec.architecture === "waapi_bridge" ||
    spec.id === "nakama";

  for (const field of spec.fields) {
    if (incoming[field.key] === undefined) continue;
    const raw = String(incoming[field.key] ?? "").trim();
    if (raw.length > 8192) {
      throw new Error(`${field.label} exceeds maximum allowed length.`);
    }
    if (field.secret && raw === "") {
      // Keep existing saved secret when blank
      continue;
    }
    if (
      raw &&
      (field.key.toLowerCase().includes("url") || field.key.toLowerCase().includes("endpoint"))
    ) {
      next[field.key] = validateEndpointUrl(raw, field.label, allowLoopback);
    } else {
      next[field.key] = raw;
    }
  }

  store[spec.id] = {
    fields: next,
    updatedAt: new Date().toISOString(),
  };
  writeStore(store);
  return getMaskedConnectorConfig(spec);
}

export function clearConnectorCredentials(spec: GameDevConnectorSpec): GameDevMaskedConfig {
  const store = readStore();
  if (store[spec.id]) {
    delete store[spec.id];
    writeStore(store);
  }
  return getMaskedConnectorConfig(spec);
}

export function assertSafeId(value: unknown, label: string): string {
  const clean = String(value ?? "").trim();
  if (!clean) throw new Error(`${label} is required.`);
  if (!SAFE_ID_RE.test(clean) || clean.includes("..")) {
    throw new Error(`${label} contains invalid characters.`);
  }
  return clean;
}

export function assertSafeSlug(value: unknown, label: string): string {
  const clean = String(value ?? "").trim();
  if (!clean) throw new Error(`${label} is required.`);
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(clean) || clean.includes("..")) {
    throw new Error(`${label} contains invalid characters.`);
  }
  return clean;
}

export function parseJsonObject(raw: unknown, label: string): Record<string, unknown> {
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

export function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Real ES256 JWT signer for App Store Connect API (.p8 PKCS#8 private key).
 */
export function signAppStoreConnectJwt(params: {
  issuerId: string;
  keyId: string;
  privateKeyPem: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "ES256", kid: params.keyId, typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({
      iss: params.issuerId,
      iat: now,
      exp: now + 900,
      aud: "appstoreconnect-v1",
    })
  );
  const signingInput = `${header}.${payload}`;
  const pem = params.privateKeyPem.includes("\\n")
    ? params.privateKeyPem.replace(/\\n/g, "\n")
    : params.privateKeyPem;
  const sig = crypto.sign("sha256", Buffer.from(signingInput), {
    key: pem,
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${base64Url(sig)}`;
}

/**
 * Real RS256 Google Service Account JWT → OAuth2 access_token exchange.
 */
export async function getGooglePlayAccessToken(serviceAccountJson: string): Promise<string> {
  const sa = parseJsonObject(serviceAccountJson, "Service Account JSON");
  const clientEmail = String(sa.client_email || "").trim();
  const privateKeyRaw = String(sa.private_key || "");
  if (!clientEmail || !privateKeyRaw) {
    throw new Error("Google Service Account JSON must contain client_email and private_key.");
  }
  const pem = privateKeyRaw.includes("\\n") ? privateKeyRaw.replace(/\\n/g, "\n") : privateKeyRaw;
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  const sig = signer.sign(pem);
  const assertion = `${signingInput}.${base64Url(sig)}`;

  const res = await safeFetchText("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(formatHttpError("Google OAuth2", res.status, res.data, res.rawText));
  }
  const obj = res.data as Record<string, unknown>;
  const token = String(obj?.access_token || "").trim();
  if (!token) throw new Error("Google OAuth2 token response did not include access_token.");
  return token;
}

export async function safeFetchText(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<{ ok: boolean; status: number; data: unknown; rawText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      redirect: "error",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "AgentForge-GameStudio/1.0",
        ...(init.headers || {}),
      },
    });
    const text = await res.text();
    const capped = text.length > MAX_TEXT_BYTES ? `${text.slice(0, MAX_TEXT_BYTES)}...[truncated]` : text;
    let data: unknown = capped;
    if (text && text.length <= MAX_TEXT_BYTES) {
      try {
        data = JSON.parse(text);
      } catch {
        // leave plain text
      }
    }
    return { ok: res.ok, status: res.status, data, rawText: capped };
  } finally {
    clearTimeout(timer);
  }
}

export async function safeFetchBinary(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<{ ok: boolean; status: number; base64?: string; mime?: string; errorText?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      redirect: "error",
      signal: controller.signal,
      headers: {
        "User-Agent": "AgentForge-GameStudio/1.0",
        ...(init.headers || {}),
      },
    });
    if (!res.ok) {
      const errorText = (await res.text()).slice(0, 600);
      return { ok: false, status: res.status, errorText };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BINARY_BYTES) {
      return { ok: false, status: 413, errorText: "Audio response exceeds 5 MB limit." };
    }
    return {
      ok: true,
      status: res.status,
      base64: buf.toString("base64"),
      mime: res.headers.get("content-type") || "audio/mpeg",
    };
  } finally {
    clearTimeout(timer);
  }
}

export function formatHttpError(
  label: string,
  status: number,
  data: unknown,
  rawText: string
): string {
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    const detail = o.detail || o.error_description || o.error || o.message || o.title;
    if (detail) {
      return `${label} HTTP ${status}: ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 260)}`;
    }
  }
  const snippet = String(rawText || "").trim().slice(0, 240);
  return snippet ? `${label} HTTP ${status}: ${snippet}` : `${label} HTTP ${status}.`;
}
