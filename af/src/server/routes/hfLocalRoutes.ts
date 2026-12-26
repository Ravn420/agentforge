import { Router, type Request, type Response } from "express";
import {
  VERIFIED_LOCAL_HF_MODELS,
  type CuratedLocalHfModel,
  type LocalHfModelInfo,
  type LocalModelCategory,
  type QuantDtype,
} from "../../shared/localModelsTypes";

export const hfLocalRouter = Router();

const CACHE_TTL_MS = 5 * 60 * 1000;
const HF_FETCH_TIMEOUT_MS = 8000;

interface CacheEntry {
  fetchedAt: number;
  models: LocalHfModelInfo[];
}

const cache = new Map<string, CacheEntry>();

function inferDtypeFromFilename(filename: string): { dtype: QuantDtype; isAlias: boolean } | null {
  const lower = filename.toLowerCase();
  if (!lower.includes(".onnx")) return null;
  if (lower.includes("_q4f16.onnx")) return { dtype: "q4f16", isAlias: false };
  if (lower.includes("_q4.onnx")) return { dtype: "q4", isAlias: false };
  if (lower.includes("_int8.onnx")) return { dtype: "int8", isAlias: false };
  if (lower.includes("_quantized.onnx")) return { dtype: "int8", isAlias: true };
  if (lower.includes("_uint8.onnx")) return { dtype: "uint8", isAlias: false };
  if (lower.includes("_fp16.onnx")) return { dtype: "fp16", isAlias: false };
  if (
    lower.endsWith("model.onnx") ||
    lower.endsWith("model.onnx_data") ||
    lower.includes("decoder_model_merged.onnx")
  ) {
    return { dtype: "fp32", isAlias: false };
  }
  return null;
}

function parseExactDtypeSizes(siblings: any[]): {
  availableDtypes: QuantDtype[];
  sizeMbByDtype: Partial<Record<QuantDtype, number>>;
} {
  const primaryBytes = new Map<QuantDtype, number>();
  const aliasBytes = new Map<QuantDtype, number>();
  let sharedConfigBytes = 0;

  for (const s of siblings || []) {
    const rfilename = String(s?.rfilename || "");
    const size = Number(s?.size || 0);
    if (!rfilename || !Number.isFinite(size) || size <= 0) continue;

    if (!rfilename.includes(".onnx")) {
      if (rfilename.endsWith(".json") || rfilename.endsWith(".model")) {
        sharedConfigBytes += size;
      }
      continue;
    }

    const match = inferDtypeFromFilename(rfilename);
    if (!match) continue;
    const target = match.isAlias ? aliasBytes : primaryBytes;
    target.set(match.dtype, (target.get(match.dtype) || 0) + size);
  }

  const sizeMbByDtype: Partial<Record<QuantDtype, number>> = {};
  const availableDtypes: QuantDtype[] = [];
  const order: QuantDtype[] = ["q4f16", "q4", "int8", "uint8", "fp16", "fp32"];

  for (const dtype of order) {
    const bytes = primaryBytes.get(dtype) || aliasBytes.get(dtype);
    if (bytes && bytes > 5 * 1024 * 1024) {
      sizeMbByDtype[dtype] = Math.round((bytes + sharedConfigBytes) / (1024 * 1024));
      availableDtypes.push(dtype);
    }
  }

  return { availableDtypes, sizeMbByDtype };
}

function inferParamsFromName(id: string): { paramsB: number; paramsLabel: string } {
  const match = id.match(/(\d+(?:\.\d+)?)\s*([mMbB])(?![a-zA-Z0-9])/);
  if (match) {
    const val = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (Number.isFinite(val) && val > 0) {
      if (unit === "m") {
        return { paramsB: Number((val / 1000).toFixed(3)), paramsLabel: `${val}M` };
      }
      return { paramsB: val, paramsLabel: `${val}B` };
    }
  }
  return { paramsB: 1.0, paramsLabel: "Unknown" };
}

function inferCategory(id: string, tags: string[]): LocalModelCategory {
  const text = `${id} ${tags.join(" ")}`.toLowerCase();
  if (text.includes("coder") || text.includes("code")) return "coding";
  if (text.includes("r1") || text.includes("reason") || text.includes("qwen3")) return "reasoning";
  const { paramsB } = inferParamsFromName(id);
  if (paramsB > 0 && paramsB <= 0.4) return "tiny";
  return "general";
}

function toPrettyName(repoId: string): { author: string; name: string } {
  const parts = repoId.split("/");
  const author = parts.length > 1 ? parts[0] : "huggingface";
  const rawName = parts.length > 1 ? parts[1] : repoId;
  const clean = rawName
    .replace(/-ONNX$/i, "")
    .replace(/-onnx$/i, "")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { author, name: clean || repoId };
}

async function fetchJsonWithTimeout(url: string): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HF_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "AgentForge/2.0 (on-device-model-finder)",
      },
    });
    if (!res.ok) {
      throw new Error(`Hugging Face Hub returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function enrichCuratedModel(curated: CuratedLocalHfModel): Promise<LocalHfModelInfo> {
  const hfUrl = `https://huggingface.co/${curated.id}`;
  try {
    const data = await fetchJsonWithTimeout(
      `https://huggingface.co/api/models/${encodeURIComponent(curated.id).replace(/%2F/g, "/")}?blobs=true`
    );
    const { availableDtypes, sizeMbByDtype } = parseExactDtypeSizes(data?.siblings);
    const hasLiveSizes = availableDtypes.length > 0;
    return {
      ...curated,
      downloads: typeof data?.downloads === "number" ? data.downloads : curated.downloads,
      likes: typeof data?.likes === "number" ? data.likes : curated.likes,
      availableDtypes: hasLiveSizes ? availableDtypes : curated.availableDtypes,
      sizeMbByDtype: hasLiveSizes ? { ...curated.sizeMbByDtype, ...sizeMbByDtype } : curated.sizeMbByDtype,
      lastModified: typeof data?.lastModified === "string" ? data.lastModified : undefined,
      pipelineTag: typeof data?.pipeline_tag === "string" ? data.pipeline_tag : "text-generation",
      gated: Boolean(data?.gated),
      liveMetadata: true,
      curated: true,
      hfUrl,
    };
  } catch {
    return {
      ...curated,
      liveMetadata: false,
      curated: true,
      hfUrl,
    };
  }
}

async function searchLiveHfModels(query: string, limit: number): Promise<LocalHfModelInfo[]> {
  const params = new URLSearchParams({
    filter: "onnx,text-generation",
    sort: "downloads",
    direction: "-1",
    limit: String(Math.min(Math.max(limit, 4), 24)),
    search: query,
    full: "false",
  });
  const list = await fetchJsonWithTimeout(`https://huggingface.co/api/models?${params.toString()}`);
  if (!Array.isArray(list)) return [];

  const curatedById = new Map(VERIFIED_LOCAL_HF_MODELS.map((m) => [m.id.toLowerCase(), m]));
  const targets = list
    .filter((item: any) => item?.id && !item.private && !item.gated)
    .slice(0, Math.min(limit, 12));

  const enriched = await Promise.all(
    targets.map(async (item: any): Promise<LocalHfModelInfo | null> => {
      const id = String(item.id);
      const existing = curatedById.get(id.toLowerCase());
      if (existing) {
        return enrichCuratedModel(existing);
      }
      try {
        const detail = await fetchJsonWithTimeout(
          `https://huggingface.co/api/models/${encodeURIComponent(id).replace(/%2F/g, "/")}?blobs=true`
        );
        const { availableDtypes, sizeMbByDtype } = parseExactDtypeSizes(detail?.siblings);
        // Only include repos with verified transformers.js ONNX weights we can actually load
        if (availableDtypes.length === 0) return null;
        const { author, name } = toPrettyName(id);
        const { paramsB, paramsLabel } = inferParamsFromName(id);
        const tags = Array.isArray(detail?.tags)
          ? detail.tags.slice(0, 6).map((t: unknown) => String(t))
          : [];
        return {
          id,
          name,
          author,
          paramsB,
          paramsLabel,
          category: inferCategory(id, tags),
          description: `Live ONNX text-generation model from ${author} on Hugging Face.`,
          tags,
          availableDtypes,
          sizeMbByDtype,
          contextLength: 4096,
          downloads: typeof detail?.downloads === "number" ? detail.downloads : Number(item.downloads || 0),
          likes: typeof detail?.likes === "number" ? detail.likes : Number(item.likes || 0),
          lastModified: typeof detail?.lastModified === "string" ? detail.lastModified : undefined,
          pipelineTag: typeof detail?.pipeline_tag === "string" ? detail.pipeline_tag : "text-generation",
          gated: Boolean(detail?.gated),
          liveMetadata: true,
          curated: false,
          hfUrl: `https://huggingface.co/${id}`,
        };
      } catch {
        return null;
      }
    })
  );

  return enriched.filter((m): m is LocalHfModelInfo => Boolean(m));
}

hfLocalRouter.get("/api/hf/local-models", async (req: Request, res: Response) => {
  try {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const rawLimit = Number(req.query.limit || 18);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 30) : 18;
    const cacheKey = `${rawQ.toLowerCase()}:${limit}`;

    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return res.json({
        success: true,
        cached: true,
        query: rawQ,
        fetchedAt: new Date(cached.fetchedAt).toISOString(),
        liveCount: cached.models.filter((m) => m.liveMetadata).length,
        models: cached.models,
      });
    }

    let models: LocalHfModelInfo[] = [];
    let hubError: string | undefined;

    if (!rawQ) {
      const results = await Promise.all(
        VERIFIED_LOCAL_HF_MODELS.map((m) => enrichCuratedModel(m))
      );
      models = results;
    } else {
      const qLower = rawQ.toLowerCase();
      const matchingCurated = VERIFIED_LOCAL_HF_MODELS.filter(
        (m) =>
          m.id.toLowerCase().includes(qLower) ||
          m.name.toLowerCase().includes(qLower) ||
          m.description.toLowerCase().includes(qLower) ||
          m.category.toLowerCase().includes(qLower) ||
          m.tags.some((t) => t.toLowerCase().includes(qLower))
      );

      let liveSearchModels: LocalHfModelInfo[] = [];
      try {
        liveSearchModels = await searchLiveHfModels(rawQ, limit);
      } catch (err: any) {
        hubError = err?.message || "Could not reach Hugging Face Hub search API";
      }

      const curatedEnriched = await Promise.all(
        matchingCurated.map((m) => enrichCuratedModel(m))
      );

      const seen = new Set<string>();
      const merged: LocalHfModelInfo[] = [];
      for (const m of [...curatedEnriched, ...liveSearchModels]) {
        const k = m.id.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        merged.push(m);
      }
      models = merged;
    }

    const fetchedAt = Date.now();
    if (models.length > 0 && models.some((m) => m.liveMetadata)) {
      cache.set(cacheKey, { fetchedAt, models });
    }

    return res.json({
      success: true,
      cached: false,
      query: rawQ,
      fetchedAt: new Date(fetchedAt).toISOString(),
      liveCount: models.filter((m) => m.liveMetadata).length,
      ...(hubError ? { warning: hubError } : {}),
      models,
    });
  } catch (err: any) {
    console.error("Error in GET /api/hf/local-models:", err);
    return res.json({
      success: true,
      cached: false,
      query: "",
      fetchedAt: new Date().toISOString(),
      liveCount: 0,
      warning: err?.message || "Hugging Face Hub unreachable; showing verified catalog metadata.",
      models: VERIFIED_LOCAL_HF_MODELS.map((m) => ({
        ...m,
        liveMetadata: false,
        curated: true,
        hfUrl: `https://huggingface.co/${m.id}`,
      })),
    });
  }
});
