import dns from "dns/promises";
import net from "net";
import type { LinkPreviewMeta } from "../../shared/botTypes";

const PREVIEW_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const MAX_BODY_BYTES = 128 * 1024;
const FETCH_TIMEOUT_MS = 3_500;

const previewCache = new Map<string, { meta: LinkPreviewMeta; expiresAt: number }>();

export function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true; // link-local
    }
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d{1,6});/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 1114111 ? String.fromCodePoint(n) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaTag(html: string, nameOrProp: string): string | undefined {
  const escaped = nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']{1,400})["'][^>]*>`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']{1,400})["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtmlEntities(m[1]).slice(0, 220);
  }
  return undefined;
}

export function validatePublicHttpUrl(rawUrl: string): URL {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || trimmed.length > 1000) {
    throw new Error("Invalid URL.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid URL format.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentialed URLs are not allowed.");
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("Private or local hosts are blocked.");
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new Error("Private IP addresses are blocked.");
  }
  return parsed;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = validatePublicHttpUrl(rawUrl);
  const addrs = await dns.lookup(parsed.hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateOrReservedIp(a.address))) {
    throw new Error("Resolved host is not a public address.");
  }
  return parsed;
}

export async function fetchSafeLinkPreview(rawUrl: string): Promise<LinkPreviewMeta> {
  const parsed = validatePublicHttpUrl(rawUrl);
  const canonicalUrl = parsed.toString();
  const domain = parsed.hostname.replace(/^www\./i, "");

  const cached = previewCache.get(canonicalUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.meta;
  }

  // DNS-level SSRF protection against private/loopback/metadata IPs
  const addrs = await dns.lookup(parsed.hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateOrReservedIp(a.address))) {
    throw new Error("Resolved host is not a public address.");
  }

  const fallbackMeta: LinkPreviewMeta = {
    url: canonicalUrl,
    domain,
    title: domain,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(canonicalUrl, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent": "AgentForge-LinkPreview/1.0",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      },
    });

    if (!res.ok) {
      return fallbackMeta;
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("text/html")) {
      return fallbackMeta;
    }

    const reader = res.body?.getReader();
    let html = "";
    if (reader) {
      const decoder = new TextDecoder("utf-8", { fatal: false });
      let bytes = 0;
      while (bytes < MAX_BODY_BYTES) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        html += decoder.decode(chunk.value, { stream: true });
        if (html.toLowerCase().includes("</head>")) break;
      }
      void reader.cancel().catch(() => {});
    }

    const titleMatch = html.match(/<title[^>]*>([\s\S]{1,300}?)<\/title>/i);
    const title =
      extractMetaTag(html, "og:title") ||
      (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]).slice(0, 140) : "") ||
      domain;
    const description =
      extractMetaTag(html, "og:description") || extractMetaTag(html, "description");
    const siteName = extractMetaTag(html, "og:site_name") || domain;

    const meta: LinkPreviewMeta = {
      url: canonicalUrl,
      domain,
      title: title.slice(0, 140),
      description: description ? description.slice(0, 220) : undefined,
      siteName: siteName ? siteName.slice(0, 60) : undefined,
    };

    if (previewCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = previewCache.keys().next().value;
      if (oldestKey) previewCache.delete(oldestKey);
    }
    previewCache.set(canonicalUrl, {
      meta,
      expiresAt: Date.now() + PREVIEW_CACHE_TTL_MS,
    });
    return meta;
  } catch {
    return fallbackMeta;
  } finally {
    clearTimeout(timer);
  }
}
