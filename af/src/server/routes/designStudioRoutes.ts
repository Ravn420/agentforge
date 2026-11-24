import express from "express";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import {
  ai,
  CANDIDATE_MODELS,
  executeUniversalModelCompletion,
  fetchWithTimeout,
  normalizeGeminiModel,
} from "../llmService";
import {
  applyVariablesToTree,
  createVariablesForKit,
  normalizeDesignNode,
  VIEWPORT_DIMENSIONS,
  type DesignDocument,
  type DesignKitId,
  type DesignNode,
  type DesignVariables,
  type DesignViewport,
} from "../../shared/figmaTypes";

const AF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DESIGNS_DIR = path.join(AF_ROOT, "data", "designs");

async function ensureDesignsDir() {
  await fs.mkdir(DESIGNS_DIR, { recursive: true });
}

function sanitizeDocId(id: string): string {
  return String(id || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 80);
}

function extractJsonObject(raw: string): any {
  const cleaned = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first !== -1 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1));
    }
    throw new Error("Model output did not contain valid scene graph JSON.");
  }
}

async function runStructuredJsonModel(
  systemInstruction: string,
  userPrompt: string,
  preferredModel?: string
): Promise<any> {
  const requested = String(preferredModel || "gemini-4-hydrogen").trim();
  const isGemini = !requested || requested.toLowerCase().includes("gemini");

  if (isGemini && ai) {
    const normalized = normalizeGeminiModel(requested);
    const models = Array.from(new Set([normalized, ...CANDIDATE_MODELS]));
    let lastErr: any = null;
    for (const modelName of models) {
      try {
        const res = await fetchWithTimeout(
          ai.models.generateContent({
            model: modelName,
            contents: userPrompt,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
            },
          }),
          45000
        );
        const txt = res?.text?.trim();
        if (txt) return extractJsonObject(txt);
      } catch (err: any) {
        lastErr = err;
        const msg = String(err?.message || err || "");
        if (err?.status === 403 || err?.status === 400 || msg.includes("API_KEY_INVALID")) {
          throw new Error("Gemini API key is invalid or lacks permission.");
        }
      }
    }
    // Fall back to universal pool if Gemini pool throttled
    const fallbackText = await executeUniversalModelCompletion({
      model: "venice-uncensored",
      prompt: `${systemInstruction}\n\n${userPrompt}\n\nRespond ONLY with valid JSON.`,
    }).catch(() => null);
    if (fallbackText) return extractJsonObject(fallbackText);
    throw lastErr instanceof Error ? lastErr : new Error("Design generation timed out or hit rate limits.");
  }

  const text = await executeUniversalModelCompletion({
    model: requested,
    prompt: `${systemInstruction}\n\n${userPrompt}\n\nRespond ONLY with valid JSON.`,
    messages: [
      { role: "system", content: systemInstruction },
      { role: "user", content: userPrompt },
    ],
  });
  if (!text) throw new Error("Selected model returned an empty design response.");
  return extractJsonObject(text);
}

const FIRST_DRAFT_SYSTEM_PROMPT = `You are a Figma First Draft UI Architecture Engine.
Generate structured, realistic, editable UI scene graphs modeled directly after Figma's Scene Graph & Auto Layout system.

Rules you MUST obey:
1. Return a single JSON object with keys: "name" (string), "summary" (short 1-sentence architectural summary), and "root" (a root FRAME DesignNode).
2. Every layout container MUST use Figma Auto Layout:
   - "type": "FRAME" | "COMPONENT" | "INSTANCE" | "TEXT" | "RECTANGLE" | "ELLIPSE"
   - "layoutMode": "VERTICAL" | "HORIZONTAL" (use "NONE" only for non-container shapes or overlapping cards)
   - "primaryAxisAlignItems": "MIN" | "CENTER" | "MAX" | "SPACE_BETWEEN"
   - "counterAxisAlignItems": "MIN" | "CENTER" | "MAX" | "STRETCH"
   - "itemSpacing": number (gap in px)
   - "paddingTop", "paddingRight", "paddingBottom", "paddingLeft": numbers in px
   - "layoutSizingHorizontal": "FIXED" | "HUG" | "FILL"
   - "layoutSizingVertical": "FIXED" | "HUG" | "FILL"
3. Bind visual colors to design tokens using "tokenRef" inside fills and strokes:
   - Valid tokenRef values: "bg", "surface", "surfaceAlt", "text", "textMuted", "primary", "primaryText", "border".
   - Fill example: [{ "type": "SOLID", "color": "#ffffff", "tokenRef": "surface" }]
   - Text fill example: [{ "type": "SOLID", "color": "#0f172a", "tokenRef": "text" }]
   - Button fill example: [{ "type": "SOLID", "color": "#0d99ff", "tokenRef": "primary" }] with child TEXT tokenRef "primaryText".
4. Every TEXT node MUST have:
   - "characters": realistic domain copy (never "Lorem ipsum" or placeholder gibberish)
   - "textStyle": { "fontSize": number, "fontWeight": 400|500|600|700|800, "lineHeight": number, "textAlign": "LEFT"|"CENTER"|"RIGHT" }
5. Structure cleanly with 3-5 meaningful sections (e.g. Header Nav Bar, Hero / Summary Strip, Multi-column Cards / Feature Grid / Form / Data Rows, Footer or Bottom Bar) nested 2-4 levels deep so every piece is individually inspectable and editable in Layers & Design Inspector.`;

export const designStudioRouter = express.Router();

designStudioRouter.post("/api/design/generate", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt) {
      return res.status(400).json({ error: "A design prompt is required." });
    }
    const kit = (req.body?.kit || "simple-ds") as DesignKitId;
    const viewport = (req.body?.viewport || "desktop") as DesignViewport;
    const mode = req.body?.mode === "dark" ? "dark" : "light";
    const model = req.body?.model ? String(req.body.model) : "gemini-4-hydrogen";

    const vars: DesignVariables = createVariablesForKit(kit, mode);
    const dims = VIEWPORT_DIMENSIONS[viewport] || VIEWPORT_DIMENSIONS.desktop;

    const userPrompt = `Design Request: "${prompt}"
Kit Style: ${kit} (${mode} mode)
Target Viewport: ${viewport} (${dims.width}x${dims.height}px)
Active Design Tokens:
- bg: ${vars.bg}
- surface: ${vars.surface}
- surfaceAlt: ${vars.surfaceAlt}
- text: ${vars.text}
- textMuted: ${vars.textMuted}
- primary: ${vars.primary}
- primaryText: ${vars.primaryText}
- border: ${vars.border}
- radiusBase: ${vars.radiusBase}px

Root frame MUST have width=${dims.width}, height=${dims.height}, layoutSizingHorizontal="FIXED", layoutSizingVertical="FIXED", clipsContent=true, and fills=[{"type":"SOLID","color":"${vars.bg}","tokenRef":"bg"}].
If viewport is "mobile", keep horizontal grids stacked cleanly (max 2 columns or vertical) and include a touch-friendly header and bottom navigation or CTA.`;

    const parsed = await runStructuredJsonModel(FIRST_DRAFT_SYSTEM_PROMPT, userPrompt, model);
    const rawRoot = parsed?.root || parsed;
    const normalizedRoot = applyVariablesToTree(
      normalizeDesignNode(
        {
          ...rawRoot,
          width: dims.width,
          height: dims.height,
          layoutSizingHorizontal: "FIXED",
          layoutSizingVertical: "FIXED",
        },
        vars,
        true
      ),
      vars
    );

    return res.json({
      success: true,
      name: String(parsed?.name || prompt.slice(0, 48)).trim(),
      summary: String(parsed?.summary || `Generated ${viewport} First Draft layout`).trim(),
      variables: vars,
      viewport,
      root: normalizedRoot,
    });
  } catch (err: any) {
    console.error("[design/generate] failed:", err);
    return res.status(503).json({
      error: err?.message || "Failed to generate Figma First Draft scene graph.",
    });
  }
});

designStudioRouter.post("/api/design/edit", async (req, res) => {
  try {
    const instruction = String(req.body?.instruction || "").trim();
    const targetNode = req.body?.targetNode as DesignNode | undefined;
    const vars = req.body?.variables as DesignVariables | undefined;
    const isRoot = Boolean(req.body?.isRoot);
    const model = req.body?.model ? String(req.body.model) : "gemini-4-hydrogen";

    if (!instruction || !targetNode || !vars) {
      return res.status(400).json({ error: "instruction, targetNode, and variables are required." });
    }

    const editSystemPrompt = `You are Figma's localized "Make changes" AI design editor.
Given a target DesignNode JSON subtree and current DesignVariables, apply the user's editing instruction cleanly.
Return JSON with:
{
  "explanation": "1 concise sentence describing what changed",
  "updatedVariables": optional partial DesignVariables override if theme/colors/radius changed globally (e.g. switching to dark mode or changing primary color),
  "updatedNode": updated DesignNode JSON (preserve existing node "id" on untouched or updated elements; generate fresh short ids for newly added children)
}
Keep valid Auto Layout properties, tokenRef bindings, contrast, and typography hierarchy.`;

    const userPrompt = `Instruction: "${instruction}"
Editing Scope: ${isRoot ? "Entire Canvas Frame" : `Selected Node ("${targetNode.name}" / ${targetNode.type})`}
Current Variables: ${JSON.stringify(vars)}
Target Node JSON:
${JSON.stringify(targetNode)}`;

    const parsed = await runStructuredJsonModel(editSystemPrompt, userPrompt, model);
    const mergedVars: DesignVariables = {
      ...vars,
      ...(parsed?.updatedVariables && typeof parsed.updatedVariables === "object"
        ? parsed.updatedVariables
        : {}),
    };

    const rawUpdated = parsed?.updatedNode || parsed?.root || parsed;
    const normalizedNode = applyVariablesToTree(
      normalizeDesignNode(
        {
          ...rawUpdated,
          id: targetNode.id,
          ...(isRoot
            ? {
                width: targetNode.width,
                height: targetNode.height,
                layoutSizingHorizontal: "FIXED",
                layoutSizingVertical: "FIXED",
              }
            : {}),
        },
        mergedVars,
        isRoot
      ),
      mergedVars
    );

    return res.json({
      success: true,
      explanation: String(parsed?.explanation || "Updated design selection.").trim(),
      updatedVariables: parsed?.updatedVariables ? mergedVars : undefined,
      updatedNode: normalizedNode,
    });
  } catch (err: any) {
    console.error("[design/edit] failed:", err);
    return res.status(503).json({
      error: err?.message || "Failed to apply AI design edit.",
    });
  }
});

designStudioRouter.get("/api/design/documents", async (_req, res) => {
  try {
    await ensureDesignsDir();
    const entries = await fs.readdir(DESIGNS_DIR);
    const docs: DesignDocument[] = [];
    for (const file of entries) {
      if (!file.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(path.join(DESIGNS_DIR, file), "utf-8");
        const doc = JSON.parse(raw) as DesignDocument;
        if (doc && doc.id && Array.isArray(doc.pages)) {
          docs.push(doc);
        }
      } catch {
        // skip corrupted file
      }
    }
    docs.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    return res.json({ documents: docs });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to list design documents." });
  }
});

designStudioRouter.post("/api/design/documents", async (req, res) => {
  try {
    const doc = req.body?.document as DesignDocument | undefined;
    if (!doc || !doc.id || !Array.isArray(doc.pages) || doc.pages.length === 0) {
      return res.status(400).json({ error: "Valid DesignDocument payload is required." });
    }
    await ensureDesignsDir();
    const safeId = sanitizeDocId(doc.id);
    if (!safeId) {
      return res.status(400).json({ error: "Invalid document id." });
    }
    const saved: DesignDocument = {
      ...doc,
      id: safeId,
      updatedAt: new Date().toISOString(),
    };
    await fs.writeFile(path.join(DESIGNS_DIR, `${safeId}.json`), JSON.stringify(saved, null, 2), "utf-8");
    return res.json({ success: true, document: saved });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save design document." });
  }
});

designStudioRouter.delete("/api/design/documents/:id", async (req, res) => {
  try {
    const safeId = sanitizeDocId(req.params.id);
    if (!safeId) return res.status(400).json({ error: "Invalid document id." });
    await ensureDesignsDir();
    const target = path.join(DESIGNS_DIR, `${safeId}.json`);
    await fs.unlink(target).catch(() => {});
    return res.json({ success: true, id: safeId });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to delete design document." });
  }
});
