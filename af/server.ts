process.env.DISABLE_HMR = "true";
import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { llmRouter } from "./src/server/routes/llmRoutes";
import { copilotGatewayRouter } from "./src/server/routes/copilotGatewayRoutes";
import { chatResearchRouter } from "./src/server/routes/chatResearchRoutes";
import { brainstormRouter } from "./src/server/routes/brainstormRoutes";
import { crewTasksConnectorsRouter } from "./src/server/routes/crewTasksConnectorsRoutes";
import { clawMediaAuditRouter } from "./src/server/routes/clawMediaAuditRoutes";
import { androidReforgeRouter } from "./src/server/routes/androidReforgeRoutes";
import { designStudioRouter } from "./src/server/routes/designStudioRoutes";
import { terminalRouter } from "./src/server/routes/terminalRoutes";
import { previewRouter } from "./src/server/routes/previewRoutes";
import { botRouter } from "./src/server/routes/botRoutes";
import { unityRouter } from "./src/server/routes/unityRoutes";
import { gameDevRouter } from "./src/server/routes/gameDevRoutes";
import { vmRouter } from "./src/server/routes/vmRoutes";
import { externalAgentRouter } from "./src/server/routes/externalAgentRoutes";
import { hfLocalRouter } from "./src/server/routes/hfLocalRoutes";
import { finchRouter } from "./src/server/routes/finchRoutes";

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "500mb" }));
  app.use(express.urlencoded({ limit: "500mb", extended: true }));

  app.use(llmRouter);
  app.use(copilotGatewayRouter);
  app.use(chatResearchRouter);
  app.use(brainstormRouter);
  app.use(crewTasksConnectorsRouter);
  app.use(clawMediaAuditRouter);
  app.use(androidReforgeRouter);
  app.use(designStudioRouter);
  app.use(terminalRouter);
  app.use(previewRouter);
  app.use(botRouter);
  app.use(unityRouter);
  app.use(gameDevRouter);
  app.use(vmRouter);
  app.use(externalAgentRouter);
  app.use(hfLocalRouter);
  app.use(finchRouter);

  // Catch-all for unhandled /api/* routes to return JSON 404 instead of HTML fallback
  app.use("/api/*", (req, res) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.baseUrl || req.path}` });
  });

  // JSON error handler for API routes
  app.use("/api", (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("API error handler caught:", err);
    res.status(err.status || 500).json({ error: err?.message || "Internal server error" });
  });

  const serverRoot = path.dirname(fileURLToPath(import.meta.url));
  const distDir = path.join(serverRoot, "dist");
  if (process.env.NODE_ENV === "production" && fs.existsSync(distDir)) {
    app.use(
      "/assets",
      express.static(path.join(distDir, "assets"), {
        maxAge: "1y",
        immutable: true,
        etag: true,
      })
    );
    app.use(
      express.static(distDir, {
        etag: true,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      root: serverRoot,
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  await new Promise<void>((resolve) => {
    const server = app.listen(port, "0.0.0.0", () => {
      console.log(`agentforge listening on 0.0.0.0:${port}`);
      resolve();
    });
    server.requestTimeout = 0;
    server.headersTimeout = 0;
    server.timeout = 0;
    server.keepAliveTimeout = 120_000;
  });
}

startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
