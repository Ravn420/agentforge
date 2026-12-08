import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";

export const previewRouter = express.Router();

// In-memory cache for rendered HTML documents
interface PreviewDoc {
  id: string;
  html: string;
  title: string;
  createdAt: number;
}

const previewDocsCache = new Map<string, PreviewDoc>();
const MAX_DOCS = 50;
const DOC_TTL_MS = 60 * 60 * 1000; // 1 hour

function cleanupOldDocs() {
  const now = Date.now();
  for (const [id, doc] of previewDocsCache.entries()) {
    if (now - doc.createdAt > DOC_TTL_MS) {
      previewDocsCache.delete(id);
    }
  }
  if (previewDocsCache.size > MAX_DOCS) {
    const oldestKey = previewDocsCache.keys().next().value;
    if (oldestKey) previewDocsCache.delete(oldestKey);
  }
}

/**
 * Injects console interception bridge and basic developer conveniences
 */
function prepareHtmlWithBridge(rawHtml: string, title = "AgentForge Canvas Preview"): string {
  const bridgeScript = `
    <script>
      (function() {
        const _log = console.log;
        const _warn = console.warn;
        const _error = console.error;
        const _info = console.info;

        function serializeArg(arg) {
          try {
            if (arg === null) return 'null';
            if (arg === undefined) return 'undefined';
            if (typeof arg === 'object') return JSON.stringify(arg);
            return String(arg);
          } catch (e) {
            return String(arg);
          }
        }

        function forward(level, args) {
          try {
            const formatted = Array.from(args).map(serializeArg).join(' ');
            window.parent.postMessage({
              type: 'AGENTFORGE_PREVIEW_LOG',
              level: level,
              message: formatted,
              timestamp: Date.now()
            }, '*');
          } catch(e) {}
        }

        console.log = function(...args) { _log.apply(console, args); forward('log', args); };
        console.warn = function(...args) { _warn.apply(console, args); forward('warn', args); };
        console.error = function(...args) { _error.apply(console, args); forward('error', args); };
        console.info = function(...args) { _info.apply(console, args); forward('info', args); };

        window.addEventListener('error', function(event) {
          forward('error', [event.message + ' at ' + (event.filename || '') + ':' + event.lineno]);
        });
      })();
    </script>
  `;

  let html = rawHtml.trim();
  if (!html.toLowerCase().includes("<html")) {
    html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
  <style>body { font-family: 'Inter', sans-serif; }</style>
</head>
<body class="bg-slate-50 text-slate-900 antialiased min-h-screen">
  ${html}
</body>
</html>`;
  }

  // Inject script right before </head> or </body>
  if (html.includes("</head>")) {
    return html.replace("</head>", `${bridgeScript}\n</head>`);
  } else if (html.includes("</body>")) {
    return html.replace("</body>", `${bridgeScript}\n</body>`);
  }
  return `${bridgeScript}\n${html}`;
}

/**
 * POST /api/preview/render-doc
 * Registers an HTML document to preview via iframe
 */
previewRouter.post("/api/preview/render-doc", (req, res) => {
  try {
    cleanupOldDocs();
    const { html, title } = req.body || {};
    if (!html || typeof html !== "string") {
      return res.status(400).json({ error: "Missing or invalid 'html' in request body" });
    }

    const docId = crypto.randomBytes(8).toString("hex");
    const preparedHtml = prepareHtmlWithBridge(html, title || "Live Preview");

    previewDocsCache.set(docId, {
      id: docId,
      html: preparedHtml,
      title: title || "Live Preview",
      createdAt: Date.now(),
    });

    res.json({
      success: true,
      id: docId,
      previewUrl: `/api/preview/doc/${docId}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to create preview document" });
  }
});

/**
 * GET /api/preview/doc/:id
 * Serves the registered preview document with proper Content-Type
 */
previewRouter.get("/api/preview/doc/:id", (req, res) => {
  const { id } = req.params;
  const doc = previewDocsCache.get(id);
  if (!doc) {
    return res.status(404).send(`
      <!DOCTYPE html>
      <html>
        <head><title>Preview Expired</title><script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script></head>
        <body class="p-8 font-sans bg-slate-50 text-slate-800 flex items-center justify-center min-h-screen">
          <div class="max-w-md text-center p-6 bg-white rounded-xl shadow border border-slate-200">
            <h2 class="text-lg font-semibold text-rose-600 mb-2">Preview Document Expired</h2>
            <p class="text-sm text-slate-600 mb-4">This preview session is no longer available. Return to the canvas to re-render.</p>
          </div>
        </body>
      </html>
    `);
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.removeHeader("X-Frame-Options");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.send(doc.html);
});

/**
 * GET /api/preview/workspace-files
 * Discovers HTML, JSX, TSX, CSS or web files available for preview
 */
previewRouter.get("/api/preview/workspace-files", async (_req, res) => {
  try {
    const rootDir = process.cwd();
    const results: Array<{ name: string; path: string; size: number; ext: string }> = [];

    const searchDirs = [
      rootDir,
      path.join(rootDir, "public"),
      path.join(rootDir, "af", "public"),
      path.join(rootDir, "workspace"),
      path.join(rootDir, "data", "uploads"),
    ];

    const allowedExts = new Set([".html", ".htm", ".svg", ".json", ".md"]);

    for (const dir of searchDirs) {
      if (!fs.existsSync(dir)) continue;
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile()) continue;
          const ext = path.extname(entry.name).toLowerCase();
          if (allowedExts.has(ext)) {
            const fullPath = path.join(dir, entry.name);
            const stat = await fs.promises.stat(fullPath);
            const relPath = path.relative(rootDir, fullPath);
            results.push({
              name: entry.name,
              path: relPath,
              size: stat.size,
              ext,
            });
          }
        }
      } catch {
        // Skip unreadable directories
      }
    }

    res.json({ files: results });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to list workspace preview files" });
  }
});
