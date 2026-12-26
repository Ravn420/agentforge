import express from "express";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import {
  ai,
  AgentRouterError,
  CANDIDATE_MODELS,
  executeAgentRouterCompletion,
  executeUniversalModelCompletion,
  fetchAgentRouterModels,
  fetchWithTimeout,
  getActiveAbliterationAccount,
  hasAgentRouterKey,
  isAgentRouterModel,
  LLM_PROVIDERS_CONFIG,
  normalizeGeminiModel,
  refreshVenicePool,
  VENICE_ACCOUNT_POOL,
} from "../llmService";
import { getCopilotState } from "./copilotGatewayRoutes";
import {
  applyVariablesToTree,
  createVariablesForKit,
  normalizeDesignNode,
  VIEWPORT_DIMENSIONS,
  type DesignAvailableModel,
  type DesignDocument,
  type DesignKitId,
  type DesignNode,
  type DesignVariables,
  type DesignViewport,
  type ProjectDesignScanResult,
} from "../../shared/figmaTypes";
import { compileNodeToReactTailwind } from "../../utils/figmaCodegen";
import {
  auditDesignTreeIntegrity,
  compileToSkeleCode,
  hydrateSkeleCodeToDesignNode,
  isSkeleCodeNode,
  recoverDesignTokens,
  repairLayoutDriftAndContrast,
  type DesignCorpusEntry,
  type DesignIntegrityAudit,
} from "../../utils/figmaLayoutEngine";

const AF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WORKSPACE_ROOT = path.resolve(AF_ROOT, "..");
const DESIGNS_DIR = path.join(AF_ROOT, "data", "designs");
const CORPUS_FILE = path.join(AF_ROOT, "data", "design-corpus.json");
const GENERATED_DESIGNS_DIR = path.join(AF_ROOT, "src", "generated-designs");

const SKIP_SCAN_DIRS = new Set([
  "node_modules",
  "dist",
  "dev-dist",
  ".git",
  ".aistudio",
  ".next",
  "build",
  "coverage",
  "generated-designs",
  "data",
]);

const CODE_SCAN_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".css", ".html", ".json"]);

async function ensureDesignsDir() {
  await fs.mkdir(DESIGNS_DIR, { recursive: true });
}

function buildStarterCorpusEntries(): DesignCorpusEntry[] {
  const nowIso = new Date().toISOString();

  // 1. Enterprise SaaS & Cloud Observability Console (Desktop 1200px)
  const saasVars = createVariablesForKit("saas-wireframe", "light");
  const saasRaw = hydrateSkeleCodeToDesignNode(
    {
      t: "FRAME",
      n: "Cloud Ops Telemetry Console",
      layout: "VERTICAL",
      align: "STRETCH",
      gap: 20,
      pad: [28, 32],
      size: ["FIXED", "HUG"],
      w: 1200,
      h: 960,
      fill: "bg",
      children: [
        {
          t: "COMPONENT",
          n: "Top Global Bar",
          layout: "HORIZONTAL",
          justify: "SPACE_BETWEEN",
          align: "CENTER",
          gap: 16,
          pad: [14, 24],
          size: ["FILL", "HUG"],
          fill: "surface",
          stroke: { token: "border", weight: 1, sides: "BOTTOM" },
          radius: 8,
          children: [
            {
              t: "FRAME",
              n: "Brand Lockup",
              layout: "HORIZONTAL",
              align: "CENTER",
              gap: 10,
              children: [
                { t: "VECTOR", icon: "shield", n: "Brand Icon", size: ["FIXED", "FIXED"], w: 20, h: 20, fill: "primary" },
                { t: "TEXT", n: "Brand Wordmark", text: "Apex Cloud Ops", textStyle: { size: 16, weight: 700, line: 22 }, fill: "text" },
              ],
            },
            {
              t: "FRAME",
              n: "Nav Links",
              layout: "HORIZONTAL",
              gap: 24,
              children: [
                { t: "TEXT", text: "Clusters", textStyle: { size: 13, weight: 600 }, fill: "primary" },
                { t: "TEXT", text: "Deployments", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "Edge Routing", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "Incident Logs", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
              ],
            },
            {
              t: "FRAME",
              n: "Primary CTA",
              layout: "HORIZONTAL",
              align: "CENTER",
              pad: [8, 16],
              fill: "primary",
              radius: 6,
              children: [
                { t: "TEXT", text: "New Deployment", textStyle: { size: 13, weight: 600 }, fill: "primaryText" },
              ],
            },
          ],
        },
        {
          t: "FRAME",
          n: "Command Header",
          layout: "HORIZONTAL",
          justify: "SPACE_BETWEEN",
          align: "CENTER",
          wrap: "WRAP",
          gap: 16,
          size: ["FILL", "HUG"],
          children: [
            {
              t: "FRAME",
              n: "Title Group",
              layout: "VERTICAL",
              gap: 4,
              children: [
                { t: "TEXT", text: "Cluster Observability & Telemetry", textStyle: { size: 24, weight: 700, line: 30 }, fill: "text" },
                { t: "TEXT", text: "Real-time edge health across 4 global regions · Updated 1m ago", textStyle: { size: 13, weight: 400, line: 18 }, fill: "textMuted" },
              ],
            },
            {
              t: "FRAME",
              n: "Time Filter Tabs",
              layout: "HORIZONTAL",
              gap: 4,
              pad: 4,
              fill: "surfaceAlt",
              radius: 8,
              stroke: { token: "border", weight: 1 },
              children: [
                { t: "FRAME", pad: [6, 12], fill: "surface", radius: 6, children: [{ t: "TEXT", text: "24h", textStyle: { size: 12, weight: 600 }, fill: "text" }] },
                { t: "FRAME", pad: [6, 12], children: [{ t: "TEXT", text: "7d", textStyle: { size: 12, weight: 500 }, fill: "textMuted" }] },
                { t: "FRAME", pad: [6, 12], children: [{ t: "TEXT", text: "30d", textStyle: { size: 12, weight: 500 }, fill: "textMuted" }] },
              ],
            },
          ],
        },
        {
          t: "FRAME",
          n: "KPI Metrics Strip",
          layout: "HORIZONTAL",
          wrap: "WRAP",
          gap: 16,
          size: ["FILL", "HUG"],
          children: [
            {
              t: "FRAME",
              n: "KPI Latency",
              layout: "VERTICAL",
              gap: 6,
              pad: 18,
              size: ["FILL", "HUG"],
              w: 260,
              fill: "surface",
              stroke: { token: "border", weight: 1 },
              radius: 8,
              children: [
                { t: "TEXT", text: "P95 Edge Latency", textStyle: { size: 12, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "38.4 ms", textStyle: { size: 26, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "-4.2 ms vs baseline", textStyle: { size: 11, weight: 500 }, fill: "primary" },
              ],
            },
            {
              t: "FRAME",
              n: "KPI Availability",
              layout: "VERTICAL",
              gap: 6,
              pad: 18,
              size: ["FILL", "HUG"],
              w: 260,
              fill: "surface",
              stroke: { token: "border", weight: 1 },
              radius: 8,
              children: [
                { t: "TEXT", text: "Cluster Uptime", textStyle: { size: 12, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "99.98%", textStyle: { size: 26, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "Zero incidents (30d)", textStyle: { size: 11, weight: 500 }, fill: "textMuted" },
              ],
            },
            {
              t: "FRAME",
              n: "KPI Throughput",
              layout: "VERTICAL",
              gap: 6,
              pad: 18,
              size: ["FILL", "HUG"],
              w: 260,
              fill: "surface",
              stroke: { token: "border", weight: 1 },
              radius: 8,
              children: [
                { t: "TEXT", text: "Inbound Requests / Sec", textStyle: { size: 12, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "14,820", textStyle: { size: 26, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "+12.4% traffic growth", textStyle: { size: 11, weight: 500 }, fill: "primary" },
              ],
            },
            {
              t: "FRAME",
              n: "KPI Error Budget",
              layout: "VERTICAL",
              gap: 6,
              pad: 18,
              size: ["FILL", "HUG"],
              w: 260,
              fill: "surface",
              stroke: { token: "border", weight: 1 },
              radius: 8,
              children: [
                { t: "TEXT", text: "Error Budget", textStyle: { size: 12, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "0.02%", textStyle: { size: 26, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "98% budget remaining", textStyle: { size: 11, weight: 500 }, fill: "textMuted" },
              ],
            },
          ],
        },
        {
          t: "FRAME",
          n: "Deployments Table Section",
          layout: "VERTICAL",
          gap: 12,
          pad: 20,
          fill: "surface",
          stroke: { token: "border", weight: 1 },
          radius: 10,
          size: ["FILL", "HUG"],
          children: [
            {
              t: "FRAME",
              n: "Table Title Row",
              layout: "HORIZONTAL",
              justify: "SPACE_BETWEEN",
              align: "CENTER",
              size: ["FILL", "HUG"],
              children: [
                { t: "TEXT", text: "Active Microservice Deployments", textStyle: { size: 15, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "4 live services · 18 clusters", textStyle: { size: 12, weight: 400 }, fill: "textMuted" },
              ],
            },
            {
              t: "FRAME",
              n: "Table Headers",
              layout: "HORIZONTAL",
              justify: "SPACE_BETWEEN",
              pad: [10, 16],
              fill: "surfaceAlt",
              radius: 6,
              size: ["FILL", "HUG"],
              children: [
                { t: "TEXT", text: "SERVICE", textStyle: { size: 11, weight: 600 }, fill: "textMuted", w: 220 },
                { t: "TEXT", text: "REGION", textStyle: { size: 11, weight: 600 }, fill: "textMuted", w: 140 },
                { t: "TEXT", text: "STATUS", textStyle: { size: 11, weight: 600 }, fill: "textMuted", w: 120 },
                { t: "TEXT", text: "P95 LATENCY", textStyle: { size: 11, weight: 600 }, fill: "textMuted", w: 120 },
                { t: "TEXT", text: "DEPLOYED", textStyle: { size: 11, weight: 600 }, fill: "textMuted", w: 180 },
              ],
            },
            {
              t: "FRAME",
              n: "Row 1",
              layout: "HORIZONTAL",
              justify: "SPACE_BETWEEN",
              align: "CENTER",
              pad: [12, 16],
              stroke: { token: "border", weight: 1, sides: "BOTTOM" },
              size: ["FILL", "HUG"],
              children: [
                { t: "TEXT", text: "api-gateway-core", textStyle: { size: 13, weight: 600 }, fill: "text", w: 220 },
                { t: "TEXT", text: "us-east-1 (N. Virginia)", textStyle: { size: 13, weight: 400 }, fill: "textMuted", w: 140 },
                { t: "FRAME", pad: [4, 8], radius: 4, fill: "surfaceAlt", w: 120, children: [{ t: "TEXT", text: "Healthy", textStyle: { size: 11, weight: 600 }, fill: "primary" }] },
                { t: "TEXT", text: "24 ms", textStyle: { size: 13, weight: 600 }, fill: "text", w: 120 },
                { t: "TEXT", text: "4m ago by dev", textStyle: { size: 12, weight: 400 }, fill: "textMuted", w: 180 },
              ],
            },
            {
              t: "FRAME",
              n: "Row 2",
              layout: "HORIZONTAL",
              justify: "SPACE_BETWEEN",
              align: "CENTER",
              pad: [12, 16],
              stroke: { token: "border", weight: 1, sides: "BOTTOM" },
              size: ["FILL", "HUG"],
              children: [
                { t: "TEXT", text: "auth-session-worker", textStyle: { size: 13, weight: 600 }, fill: "text", w: 220 },
                { t: "TEXT", text: "eu-central-1 (Frankfurt)", textStyle: { size: 13, weight: 400 }, fill: "textMuted", w: 140 },
                { t: "FRAME", pad: [4, 8], radius: 4, fill: "surfaceAlt", w: 120, children: [{ t: "TEXT", text: "Healthy", textStyle: { size: 11, weight: 600 }, fill: "primary" }] },
                { t: "TEXT", text: "18 ms", textStyle: { size: 13, weight: 600 }, fill: "text", w: 120 },
                { t: "TEXT", text: "22m ago by alex", textStyle: { size: 12, weight: 400 }, fill: "textMuted", w: 180 },
              ],
            },
          ],
        },
      ],
    },
    saasVars,
    "desktop",
    true
  );
  const saasAudit = auditDesignTreeIntegrity(saasRaw, saasVars);

  // 2. Fintech & Crypto Dark Asset Terminal (Desktop 1200px Dark Mode)
  const cryptoVars = createVariablesForKit("saas-wireframe", "dark");
  const cryptoRaw = hydrateSkeleCodeToDesignNode(
    {
      t: "FRAME",
      n: "Crypto Asset Intelligence",
      layout: "VERTICAL",
      align: "STRETCH",
      gap: 20,
      pad: [28, 32],
      size: ["FIXED", "HUG"],
      w: 1200,
      h: 960,
      fill: "bg",
      children: [
        {
          t: "COMPONENT",
          n: "Terminal Nav",
          layout: "HORIZONTAL",
          justify: "SPACE_BETWEEN",
          align: "CENTER",
          pad: [14, 24],
          fill: "surface",
          stroke: { token: "border", weight: 1, sides: "BOTTOM" },
          radius: 8,
          size: ["FILL", "HUG"],
          children: [
            {
              t: "FRAME",
              layout: "HORIZONTAL",
              align: "CENTER",
              gap: 10,
              children: [
                { t: "VECTOR", icon: "wallet", size: ["FIXED", "FIXED"], w: 20, h: 20, fill: "primary" },
                { t: "TEXT", text: "Aether Terminal", textStyle: { size: 16, weight: 700 }, fill: "text" },
              ],
            },
            {
              t: "FRAME",
              layout: "HORIZONTAL",
              gap: 20,
              children: [
                { t: "TEXT", text: "Spot Markets", textStyle: { size: 13, weight: 600 }, fill: "primary" },
                { t: "TEXT", text: "Perpetuals", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "Yield Pools", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "Portfolio", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
              ],
            },
            {
              t: "FRAME",
              pad: [8, 16],
              fill: "surfaceAlt",
              radius: 6,
              stroke: { token: "border", weight: 1 },
              children: [
                { t: "TEXT", text: "0x7F21...3B42 · $142.8k", textStyle: { size: 12, weight: 600 }, fill: "text" },
              ],
            },
          ],
        },
        {
          t: "FRAME",
          n: "Balance & KPI Strip",
          layout: "HORIZONTAL",
          wrap: "WRAP",
          gap: 16,
          size: ["FILL", "HUG"],
          children: [
            {
              t: "FRAME",
              n: "Net Asset Value Hero Card",
              layout: "VERTICAL",
              gap: 8,
              pad: 22,
              fill: "surface",
              radius: 12,
              stroke: { token: "border", weight: 1 },
              size: ["FILL", "HUG"],
              w: 360,
              children: [
                { t: "TEXT", text: "TOTAL NET ASSET VALUE", textStyle: { size: 11, weight: 600 }, fill: "textMuted" },
                { t: "TEXT", text: "$142,890.45", textStyle: { size: 30, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "+$8,410.20 (+6.24%) past 24h", textStyle: { size: 12, weight: 600 }, fill: "primary" },
              ],
            },
            {
              t: "FRAME",
              n: "BTC Card",
              layout: "VERTICAL",
              gap: 6,
              pad: 18,
              fill: "surface",
              radius: 12,
              stroke: { token: "border", weight: 1 },
              w: 240,
              children: [
                { t: "TEXT", text: "Bitcoin · BTC", textStyle: { size: 12, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "$96,420.00", textStyle: { size: 22, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "+3.42% 24h volume", textStyle: { size: 11, weight: 500 }, fill: "primary" },
              ],
            },
            {
              t: "FRAME",
              n: "ETH Card",
              layout: "VERTICAL",
              gap: 6,
              pad: 18,
              fill: "surface",
              radius: 12,
              stroke: { token: "border", weight: 1 },
              w: 240,
              children: [
                { t: "TEXT", text: "Ethereum · ETH", textStyle: { size: 12, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "$3,480.12", textStyle: { size: 22, weight: 700 }, fill: "text" },
                { t: "TEXT", text: "+5.18% 24h volume", textStyle: { size: 11, weight: 500 }, fill: "primary" },
              ],
            },
          ],
        },
      ],
    },
    cryptoVars,
    "desktop",
    true
  );
  const cryptoAudit = auditDesignTreeIntegrity(cryptoRaw, cryptoVars);

  // 3. E-Commerce & Curated Storefront (Desktop 1200px)
  const ecommerceVars = createVariablesForKit("simple-ds", "light");
  const ecommerceRaw = hydrateSkeleCodeToDesignNode(
    {
      t: "FRAME",
      n: "Atelier Curated Storefront",
      layout: "VERTICAL",
      align: "STRETCH",
      gap: 24,
      pad: [28, 32],
      size: ["FIXED", "HUG"],
      w: 1200,
      h: 960,
      fill: "bg",
      children: [
        {
          t: "COMPONENT",
          n: "Store Navigation",
          layout: "HORIZONTAL",
          justify: "SPACE_BETWEEN",
          align: "CENTER",
          pad: [16, 24],
          fill: "surface",
          radius: 12,
          stroke: { token: "border", weight: 1, sides: "BOTTOM" },
          size: ["FILL", "HUG"],
          children: [
            { t: "TEXT", text: "Atelier Forma", textStyle: { size: 18, weight: 700 }, fill: "text" },
            {
              t: "FRAME",
              layout: "HORIZONTAL",
              gap: 24,
              children: [
                { t: "TEXT", text: "Lighting", textStyle: { size: 13, weight: 600 }, fill: "primary" },
                { t: "TEXT", text: "Cast Bronze", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "Stone Objects", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
                { t: "TEXT", text: "Studio Journal", textStyle: { size: 13, weight: 500 }, fill: "textMuted" },
              ],
            },
            {
              t: "FRAME",
              pad: [8, 16],
              fill: "primary",
              radius: 8,
              children: [
                { t: "TEXT", text: "Cart (2 items)", textStyle: { size: 13, weight: 600 }, fill: "primaryText" },
              ],
            },
          ],
        },
        {
          t: "FRAME",
          n: "Curated Hero",
          layout: "VERTICAL",
          gap: 12,
          pad: 32,
          fill: "surface",
          radius: 16,
          stroke: { token: "border", weight: 1 },
          size: ["FILL", "HUG"],
          children: [
            { t: "TEXT", text: "Architectural Lighting & Studio Objects", textStyle: { size: 28, weight: 700 }, fill: "text" },
            { t: "TEXT", text: "Hand-finished travertine, cast bronze, and mouth-blown opal glass engineered for enduring spaces.", textStyle: { size: 14, weight: 400, line: 22 }, fill: "textMuted" },
            {
              t: "FRAME",
              layout: "HORIZONTAL",
              gap: 12,
              children: [
                { t: "FRAME", pad: [10, 20], fill: "primary", radius: 8, children: [{ t: "TEXT", text: "Explore Collection", textStyle: { size: 13, weight: 600 }, fill: "primaryText" }] },
                { t: "FRAME", pad: [10, 20], fill: "surfaceAlt", radius: 8, stroke: { token: "border", weight: 1 }, children: [{ t: "TEXT", text: "Studio Philosophy", textStyle: { size: 13, weight: 500 }, fill: "text" }] },
              ],
            },
          ],
        },
      ],
    },
    ecommerceVars,
    "desktop",
    true
  );
  const ecommerceAudit = auditDesignTreeIntegrity(ecommerceRaw, ecommerceVars);

  // 4. Mobile Banking & Touch Experience (Mobile 390px)
  const mobileVars = createVariablesForKit("mobile-app", "light");
  const mobileRaw = hydrateSkeleCodeToDesignNode(
    {
      t: "FRAME",
      n: "Mobile Treasury Wallet",
      layout: "VERTICAL",
      align: "STRETCH",
      gap: 16,
      pad: [20, 16],
      size: ["FIXED", "HUG"],
      w: 390,
      h: 844,
      fill: "bg",
      children: [
        {
          t: "FRAME",
          n: "Status Header",
          layout: "HORIZONTAL",
          justify: "SPACE_BETWEEN",
          align: "CENTER",
          size: ["FILL", "HUG"],
          children: [
            {
              t: "FRAME",
              layout: "HORIZONTAL",
              align: "CENTER",
              gap: 10,
              children: [
                { t: "ELLIPSE", w: 32, h: 32, fill: "surfaceAlt" },
                { t: "TEXT", text: "Welcome back, Sarah", textStyle: { size: 14, weight: 600 }, fill: "text" },
              ],
            },
            { t: "VECTOR", icon: "bell", w: 20, h: 20, fill: "textMuted" },
          ],
        },
        {
          t: "FRAME",
          n: "Balance Hero Card",
          layout: "VERTICAL",
          gap: 10,
          pad: 22,
          size: ["FILL", "HUG"],
          fill: "primary",
          radius: 16,
          children: [
            { t: "TEXT", text: "TOTAL SPENDING BALANCE", textStyle: { size: 11, weight: 600 }, fill: "primaryText" },
            { t: "TEXT", text: "$24,680.50", textStyle: { size: 30, weight: 700 }, fill: "primaryText" },
            { t: "TEXT", text: "Visa Platinum ···· 4819", textStyle: { size: 12, weight: 500 }, fill: "primaryText" },
          ],
        },
        {
          t: "FRAME",
          n: "Quick Actions Strip",
          layout: "HORIZONTAL",
          justify: "SPACE_BETWEEN",
          size: ["FILL", "HUG"],
          children: [
            { t: "FRAME", pad: [10, 14], fill: "surface", radius: 10, stroke: { token: "border", weight: 1 }, children: [{ t: "TEXT", text: "Send", textStyle: { size: 12, weight: 600 }, fill: "text" }] },
            { t: "FRAME", pad: [10, 14], fill: "surface", radius: 10, stroke: { token: "border", weight: 1 }, children: [{ t: "TEXT", text: "Request", textStyle: { size: 12, weight: 600 }, fill: "text" }] },
            { t: "FRAME", pad: [10, 14], fill: "surface", radius: 10, stroke: { token: "border", weight: 1 }, children: [{ t: "TEXT", text: "Pay Bill", textStyle: { size: 12, weight: 600 }, fill: "text" }] },
            { t: "FRAME", pad: [10, 14], fill: "surface", radius: 10, stroke: { token: "border", weight: 1 }, children: [{ t: "TEXT", text: "Analytics", textStyle: { size: 12, weight: 600 }, fill: "text" }] },
          ],
        },
        {
          t: "FRAME",
          n: "Recent Transactions",
          layout: "VERTICAL",
          gap: 8,
          pad: 16,
          fill: "surface",
          radius: 12,
          stroke: { token: "border", weight: 1 },
          size: ["FILL", "HUG"],
          children: [
            { t: "TEXT", text: "Recent Activity", textStyle: { size: 14, weight: 700 }, fill: "text" },
            {
              t: "FRAME",
              layout: "HORIZONTAL",
              justify: "SPACE_BETWEEN",
              pad: [8, 0],
              size: ["FILL", "HUG"],
              children: [
                { t: "TEXT", text: "Figma Pro Subscription", textStyle: { size: 13, weight: 500 }, fill: "text" },
                { t: "TEXT", text: "-$15.00", textStyle: { size: 13, weight: 600 }, fill: "text" },
              ],
            },
            {
              t: "FRAME",
              layout: "HORIZONTAL",
              justify: "SPACE_BETWEEN",
              pad: [8, 0],
              size: ["FILL", "HUG"],
              children: [
                { t: "TEXT", text: "Whole Foods Market", textStyle: { size: 13, weight: 500 }, fill: "text" },
                { t: "TEXT", text: "-$64.20", textStyle: { size: 13, weight: 600 }, fill: "text" },
              ],
            },
          ],
        },
      ],
    },
    mobileVars,
    "mobile",
    true
  );
  const mobileAudit = auditDesignTreeIntegrity(mobileRaw, mobileVars);

  return [
    {
      id: "corpus_saas_telemetry",
      title: "Cloud Ops Telemetry Dashboard",
      prompt: "SaaS cloud observability dashboard with top bar, command header, 4 KPI metric cards, active deployments table, and clean hairline borders",
      kit: "saas-wireframe",
      viewport: "desktop",
      mode: "light",
      nodeCount: saasAudit.nodeCount,
      integrityPct: saasAudit.overallIntegrityPct,
      tokenRecoveryPct: saasAudit.tokenRecoveryPct,
      skeleCode: compileToSkeleCode(saasRaw, saasVars),
      variables: saasVars,
      createdAt: nowIso,
    },
    {
      id: "corpus_crypto_command",
      title: "Fintech & Crypto Asset Command",
      prompt: "Dark mode crypto trading terminal with net asset value hero, asset trend cards, and live order book ledger",
      kit: "saas-wireframe",
      viewport: "desktop",
      mode: "dark",
      nodeCount: cryptoAudit.nodeCount,
      integrityPct: cryptoAudit.overallIntegrityPct,
      tokenRecoveryPct: cryptoAudit.tokenRecoveryPct,
      skeleCode: compileToSkeleCode(cryptoRaw, cryptoVars),
      variables: cryptoVars,
      createdAt: nowIso,
    },
    {
      id: "corpus_ecommerce_showcase",
      title: "Atelier Curated Storefront",
      prompt: "Modern architectural lighting e-commerce store with hero banner, category filters, and product showcase cards",
      kit: "simple-ds",
      viewport: "desktop",
      mode: "light",
      nodeCount: ecommerceAudit.nodeCount,
      integrityPct: ecommerceAudit.overallIntegrityPct,
      tokenRecoveryPct: ecommerceAudit.tokenRecoveryPct,
      skeleCode: compileToSkeleCode(ecommerceRaw, ecommerceVars),
      variables: ecommerceVars,
      createdAt: nowIso,
    },
    {
      id: "corpus_mobile_wallet",
      title: "Mobile Treasury Wallet",
      prompt: "Fintech mobile wallet screen with balance hero card, quick action buttons, and recent transaction list",
      kit: "mobile-app",
      viewport: "mobile",
      mode: "light",
      nodeCount: mobileAudit.nodeCount,
      integrityPct: mobileAudit.overallIntegrityPct,
      tokenRecoveryPct: mobileAudit.tokenRecoveryPct,
      skeleCode: compileToSkeleCode(mobileRaw, mobileVars),
      variables: mobileVars,
      createdAt: nowIso,
    },
  ];
}

async function readDesignCorpus(): Promise<DesignCorpusEntry[]> {
  await fs.mkdir(path.dirname(CORPUS_FILE), { recursive: true });
  try {
    const raw = await fs.readFile(CORPUS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as DesignCorpusEntry[];
    }
  } catch {
    // Seed initial verified constraint-abiding corpus on first access
  }
  const seeded = buildStarterCorpusEntries();
  await fs.writeFile(CORPUS_FILE, JSON.stringify(seeded, null, 2), "utf-8").catch(() => {});
  return seeded;
}

async function writeDesignCorpus(entries: DesignCorpusEntry[]): Promise<void> {
  await fs.mkdir(path.dirname(CORPUS_FILE), { recursive: true });
  await fs.writeFile(CORPUS_FILE, JSON.stringify(entries.slice(0, 60), null, 2), "utf-8");
}

const CORPUS_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "into", "about",
  "app", "web", "site", "website", "page", "screen", "view", "layout", "design",
  "modern", "clean", "minimal", "simple", "new", "make", "build", "create",
  "mobile", "desktop", "tablet", "home", "interface", "ui", "ux", "using", "style",
  "dark", "light", "mode", "color", "colors", "tone", "tones",
]);

function retrieveRelevantCorpusEntries(
  entries: DesignCorpusEntry[],
  prompt: string,
  viewport: DesignViewport,
  limit = 2
): DesignCorpusEntry[] {
  const words = Array.from(
    new Set(
      prompt
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !CORPUS_STOPWORDS.has(w))
    )
  );
  if (words.length === 0) return [];
  const minMatches = words.length >= 3 ? 2 : 1;

  return [...entries]
    .map((entry) => {
      const hay = `${entry.title} ${entry.prompt} ${entry.kit}`.toLowerCase();
      let keywordMatches = 0;
      for (const w of words) {
        if (hay.includes(w)) keywordMatches += 1;
      }
      const score =
        keywordMatches * 4 +
        (entry.viewport === viewport ? 1 : 0) +
        Math.round((entry.integrityPct || 0) / 50);
      return { entry, keywordMatches, score };
    })
    .filter((x) => x.keywordMatches >= minMatches)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.entry);
}

function sanitizeDocId(id: string): string {
  return String(id || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 80);
}

function toPascalComponentName(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("");
  const base = cleaned || "GeneratedDesign";
  const safe = /^[A-Za-z_]/.test(base) ? base : `Design${base}`;
  return safe.slice(0, 64);
}

function isConfinedPath(candidatePath: string, rootDir: string): boolean {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(candidatePath);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

function isSensitiveFilename(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith(".env") ||
    lower.includes("secret") ||
    lower.includes("credential") ||
    lower.includes("privatekey") ||
    lower.endsWith(".pem") ||
    lower.endsWith(".key")
  );
}

function repairJsonSyntax(input: string): string {
  let s = String(input || "").trim();
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, "");
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();

  const firstBrace = s.indexOf("{");
  const firstBracket = s.indexOf("[");
  let startIdx = -1;
  if (firstBrace !== -1 && firstBracket !== -1) startIdx = Math.min(firstBrace, firstBracket);
  else startIdx = firstBrace !== -1 ? firstBrace : firstBracket;

  if (startIdx === -1) return s;
  const src = s.slice(startIdx);

  let out = "";
  let inString = false;
  let escape = false;
  const stack: string[] = [];

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (escape) {
      escape = false;
      out += ch;
      continue;
    }

    if (ch === "\\") {
      escape = true;
      out += ch;
      continue;
    }

    if (ch === "\"") {
      inString = !inString;
      out += ch;

      if (!inString) {
        let peek = i + 1;
        while (peek < src.length && /\s/.test(src[peek])) peek++;
        const currentContainer = stack.length ? stack[stack.length - 1] : null;
        if (
          currentContainer === "[" &&
          peek < src.length &&
          (src[peek] === "\"" || src[peek] === "{" || src[peek] === "[" || /\d/.test(src[peek]))
        ) {
          out += ",";
        }
      }
      continue;
    }

    if (inString) {
      if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else out += ch;
      continue;
    }

    // Skip single-line comments
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    // Skip multi-line comments
    if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i++;
      continue;
    }

    // Trailing comma check before closing brace/bracket
    if (ch === ",") {
      let peek = i + 1;
      while (peek < src.length && /\s/.test(src[peek])) peek++;
      if (peek < src.length && (src[peek] === "}" || src[peek] === "]")) {
        continue;
      }
    }

    // Missing comma check after closing brace or bracket
    if (ch === "}" || ch === "]") {
      out += ch;
      if (ch === "}" && stack.length && stack[stack.length - 1] === "{") stack.pop();
      if (ch === "]" && stack.length && stack[stack.length - 1] === "[") stack.pop();

      let peek = i + 1;
      while (peek < src.length && /\s/.test(src[peek])) peek++;
      if (peek < src.length && (src[peek] === "{" || src[peek] === "[" || src[peek] === "\"")) {
        out += ",";
      }
      continue;
    }

    if (ch === "{" || ch === "[") {
      stack.push(ch);
      out += ch;
      continue;
    }

    out += ch;
  }

  if (inString) out += "\"";

  // Clean trailing dangling property names or colons/commas
  out = out.replace(/,\s*"[^"]*"\s*:?\s*$/, "");
  out = out.replace(/:\s*$/, ": null");
  out = out.replace(/,\s*$/, "");

  // Auto-close any unclosed brackets or braces from stack
  while (stack.length > 0) {
    const open = stack.pop();
    out += open === "{" ? "}" : "]";
  }

  return out;
}

function isUsableParsedDesignObject(val: any): boolean {
  if (!val || typeof val !== "object" || Array.isArray(val)) return false;
  return Boolean(
    val.skeleCode ||
      val.tree ||
      val.root ||
      Array.isArray(val.children) ||
      typeof val.t === "string" ||
      typeof val.type === "string" ||
      typeof val.name === "string" ||
      Array.isArray(val.edits) ||
      Array.isArray(val.operations) ||
      Array.isArray(val.patches) ||
      val.node
  );
}

function extractJsonObject(raw: string, _contextHint = ""): any {
  const cleaned = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  // 1. Direct JSON.parse
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {}

  // 2. Outermost slice parse
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last > first) {
    try {
      const parsed = JSON.parse(cleaned.slice(first, last + 1));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {}
  }

  // 3. Resilient syntax repair (fixes missing commas in arrays/objects, unclosed strings, trailing commas, truncated brackets)
  try {
    const repaired = repairJsonSyntax(cleaned);
    const parsed = JSON.parse(repaired);
    if (isUsableParsedDesignObject(parsed)) return parsed;
  } catch {
    // 4. Progressive truncation repair to last closing token
    try {
      const repaired = repairJsonSyntax(cleaned);
      for (let j = repaired.length - 1; j >= 0; j--) {
        if (repaired[j] === "}") {
          try {
            const parsed = JSON.parse(repaired.slice(0, j + 1));
            if (isUsableParsedDesignObject(parsed)) return parsed;
          } catch {}
        }
      }
    } catch {}
  }

  throw new Error(
    "The model returned malformed or truncated design JSON. Please retry generation or choose a different model."
  );
}

const MODELS_CACHE_TTL_MS = 10_000;
let cachedModelsEntry: { models: DesignAvailableModel[]; expiresAt: number } | null = null;

export function invalidateDesignModelsCache() {
  cachedModelsEntry = null;
}

async function computeAvailableDesignModels(): Promise<DesignAvailableModel[]> {
  const now = Date.now();
  if (cachedModelsEntry && cachedModelsEntry.expiresAt > now) {
    return cachedModelsEntry.models;
  }

  const available: DesignAvailableModel[] = [];

  if (ai) {
    available.push(
      {
        id: "gemini-4-hydrogen",
        name: "Gemini 4 Hydrogen",
        provider: "Google",
        badge: "Free · Best",
        reason: "Best structured Auto Layout JSON, typography scale & design-token coherence",
      },
      {
        id: "gemini-3.1-flash-lite",
        name: "Gemini 3.1 Flash Lite",
        provider: "Google",
        badge: "Free · Fast",
        reason: "Rapid GUI prototyping and responsive layout synthesis",
      }
    );
  }

  let veniceReady = VENICE_ACCOUNT_POOL.some((a) => a.status === "active");
  if (!veniceReady) {
    const pool = await refreshVenicePool().catch(() => null);
    if ((pool?.ready ?? 0) > 0) {
      veniceReady = true;
    }
  }

  if (veniceReady) {
    available.push(
      {
        id: "venice-qwen-2.5-coder-32b",
        name: "Venice Qwen 2.5 Coder 32B",
        provider: "Venice.ai",
        badge: "Pool · Coder",
        reason: "Specialized UI code structure and React component layout trees",
      },
      {
        id: "venice-deepseek-v3",
        name: "Venice DeepSeek V3",
        provider: "Venice.ai",
        badge: "Pool · Layout",
        reason: "Multi-section layout hierarchy and structured JSON reliability",
      },
      {
        id: "venice-deepseek-r1",
        name: "Venice DeepSeek R1 671B",
        provider: "Venice.ai",
        badge: "Pool · Reasoning",
        reason: "Deep UX flow planning and complex architectural UI generation",
      },
      {
        id: "venice-llama-3.3-70b",
        name: "Venice Llama 3.3 70B",
        provider: "Venice.ai",
        badge: "Pool · Balanced",
        reason: "Clean copywriting, card grids & design system token binding",
      }
    );
  }

  if (getActiveAbliterationAccount() || (process.env.ABLITERATION_API_KEY || "").trim()) {
    available.push(
      {
        id: "abliteration-qwen-2.5-72b-instruct",
        name: "Abliteration Qwen 2.5 72B",
        provider: "Abliteration.ai",
        badge: "Pool · UI",
        reason: "High-parameter structured UI layout and component synthesis",
      },
      {
        id: "abliteration-deepseek-v3",
        name: "Abliteration DeepSeek V3",
        provider: "Abliteration.ai",
        badge: "Pool · UI",
        reason: "Structured multi-section scene graph synthesis",
      }
    );
  }

  const copilot = getCopilotState();
  if (copilot.connected && copilot.token) {
    available.push(
      {
        id: "copilot-claude-3.5-sonnet",
        name: "Copilot Claude 3.5 Sonnet",
        provider: "GitHub Copilot",
        badge: "Copilot OAuth",
        reason: "Precision design systems, responsive grids & UI microcopy",
      },
      {
        id: "copilot-gpt-4o",
        name: "Copilot GPT-4o",
        provider: "GitHub Copilot",
        badge: "Copilot OAuth",
        reason: "Strong visual hierarchy and structured Figma JSON fidelity",
      }
    );
  }

  if ((process.env.ANTHROPIC_API_KEY || "").trim()) {
    available.push({
      id: "claude-3.5-sonnet",
      name: "Claude 3.5 Sonnet",
      provider: "Anthropic",
      badge: "Hosted",
      reason: "Top-tier UI aesthetics and structured Tailwind component architecture",
    });
  }
  if ((process.env.OPENAI_API_KEY || "").trim()) {
    available.push({
      id: "gpt-4o",
      name: "GPT-4o",
      provider: "OpenAI",
      badge: "Hosted",
      reason: "Consistent JSON schema output and visual design balance",
    });
  }
  if ((process.env.DEEPSEEK_API_KEY || "").trim()) {
    available.push({
      id: "deepseek-reasoner",
      name: "DeepSeek R1",
      provider: "DeepSeek",
      badge: "Hosted",
      reason: "Deep information architecture & complex application screens",
    });
  }
  if ((process.env.MISTRAL_API_KEY || "").trim()) {
    available.push({
      id: "mistral-large-latest",
      name: "Mistral Large",
      provider: "Mistral AI",
      badge: "Hosted",
      reason: "Structured UI components and crisp copy synthesis",
    });
  }

  if (hasAgentRouterKey()) {
    const liveModels = await fetchAgentRouterModels().catch(() => []);
    const defaults = LLM_PROVIDERS_CONFIG.agentrouter?.sampleModels || [
      "agentrouter:claude-sonnet-4-5-20250929",
      "agentrouter:claude-opus-4-5-20251101",
      "agentrouter:deepseek-v3.2",
      "agentrouter:glm-4.6",
      "agentrouter:gpt-5",
    ];
    const guiCandidates: Array<{ id: string; name: string; badge: string; reason: string }> = [
      {
        id: "agentrouter:claude-sonnet-4-5-20250929",
        name: "AgentRouter Claude Sonnet 4.5",
        badge: "AgentRouter · UI",
        reason: "High-craft Auto Layout hierarchy, design tokens & SVG iconography via Anthropic protocol",
      },
      {
        id: "agentrouter:claude-opus-4-5-20251101",
        name: "AgentRouter Claude Opus 4.5",
        badge: "AgentRouter · Pro",
        reason: "Flagship multi-section product design & design system fidelity via Anthropic protocol",
      },
      {
        id: "agentrouter:deepseek-v3.2",
        name: "AgentRouter DeepSeek V3.2",
        badge: "AgentRouter · Fast",
        reason: "Structured JSON layouts and responsive component trees via OpenAI protocol",
      },
      {
        id: "agentrouter:glm-4.6",
        name: "AgentRouter GLM 4.6",
        badge: "AgentRouter · Code",
        reason: "Long-context UI generation & Tailwind component synthesis via OpenAI protocol",
      },
      {
        id: "agentrouter:gpt-5",
        name: "AgentRouter GPT-5",
        badge: "AgentRouter · GPT",
        reason: "Consistent design-token binding and visual layout structure via OpenAI protocol",
      },
    ];

    const seen = new Set<string>();
    for (const candidate of guiCandidates) {
      seen.add(candidate.id);
      available.push({
        id: candidate.id,
        name: candidate.name,
        provider: "AgentRouter",
        badge: candidate.badge,
        reason: candidate.reason,
      });
    }
    for (const rawId of liveModels) {
      const prefixed = rawId.startsWith("agentrouter:") ? rawId : `agentrouter:${rawId}`;
      if (seen.has(prefixed)) continue;
      if (!/claude|gpt|deepseek|glm|gemini/i.test(rawId)) continue;
      seen.add(prefixed);
      available.push({
        id: prefixed,
        name: `AgentRouter ${rawId}`,
        provider: "AgentRouter",
        badge: "AgentRouter · Live",
        reason: "Live model discovered from AgentRouter gateway",
      });
      if (seen.size >= defaults.length + 6) break;
    }
  }

  cachedModelsEntry = { models: available, expiresAt: now + MODELS_CACHE_TTL_MS };
  return available;
}

async function runOpenAICompatibleJson(
  url: string,
  headers: Record<string, string>,
  model: string,
  systemInstruction: string,
  userPrompt: string,
  useJsonMode = true
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const body: Record<string, any> = {
      model,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.78,
    };
    if (useJsonMode) body.response_format = { type: "json_object" };
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Model provider HTTP ${res.status}`);
    }
    const data: any = await res.json();
    const content = data?.choices?.[0]?.message?.content || "";
    if (!String(content).trim()) throw new Error("Provider returned an empty response.");
    return extractJsonObject(content);
  } finally {
    clearTimeout(timer);
  }
}

const GEMINI_COOLDOWN_MS = 10 * 60 * 1000;
const geminiModelCooldownUntil = new Map<string, number>();

async function runStructuredJsonModel(
  systemInstruction: string,
  userPrompt: string,
  preferredModel?: string
): Promise<any> {
  const requested = String(preferredModel || "gemini-4-hydrogen").trim();
  const lower = requested.toLowerCase();

  // 0. AgentRouter unified gateway (Anthropic /v1/messages for Claude, OpenAI /v1/chat/completions otherwise)
  if (isAgentRouterModel(requested)) {
    const res = await executeAgentRouterCompletion({
      model: requested,
      prompt: userPrompt,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.78,
      maxTokens: 12288,
      jsonMode: true,
      timeoutMs: 60000,
    });
    return extractJsonObject(res.rawText);
  }

  // 1. Hosted proprietary endpoints when explicitly selected & configured
  if (lower === "gpt-4o" || lower === "gpt-4o-mini") {
    const key = (process.env.OPENAI_API_KEY || "").trim();
    if (!key) throw new Error("OPENAI_API_KEY is not configured on the server.");
    return runOpenAICompatibleJson(
      "https://api.openai.com/v1/chat/completions",
      { Authorization: `Bearer ${key}` },
      requested,
      systemInstruction,
      userPrompt
    );
  }

  if (lower === "claude-3.5-sonnet" || lower === "claude-3.5-haiku") {
    const key = (process.env.ANTHROPIC_API_KEY || "").trim();
    if (!key) throw new Error("ANTHROPIC_API_KEY is not configured on the server.");
    const anthropicModel = lower === "claude-3.5-haiku" ? "claude-3-5-haiku-latest" : "claude-3-5-sonnet-latest";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: anthropicModel,
          max_tokens: 8192,
          system: `${systemInstruction}\nRespond ONLY with valid JSON.`,
          messages: [{ role: "user", content: userPrompt }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Anthropic API HTTP ${res.status}`);
      const data: any = await res.json();
      const txt = Array.isArray(data?.content)
        ? data.content.map((c: any) => c?.text || "").join("")
        : "";
      return extractJsonObject(txt);
    } finally {
      clearTimeout(timer);
    }
  }

  if (lower === "deepseek-reasoner") {
    const key = (process.env.DEEPSEEK_API_KEY || "").trim();
    if (!key) throw new Error("DEEPSEEK_API_KEY is not configured on the server.");
    return runOpenAICompatibleJson(
      "https://api.deepseek.com/chat/completions",
      { Authorization: `Bearer ${key}` },
      "deepseek-reasoner",
      systemInstruction,
      userPrompt,
      false
    );
  }

  if (lower === "mistral-large-latest") {
    const key = (process.env.MISTRAL_API_KEY || "").trim();
    if (!key) throw new Error("MISTRAL_API_KEY is not configured on the server.");
    return runOpenAICompatibleJson(
      "https://api.mistral.ai/v1/chat/completions",
      { Authorization: `Bearer ${key}` },
      "mistral-large-latest",
      systemInstruction,
      userPrompt
    );
  }

  // 2. Copilot OAuth token (uses GitHub Models inference if authorized, falls back to Gemini only if configured)
  if (lower.startsWith("copilot-")) {
    const copilot = getCopilotState();
    if (!copilot.connected || !copilot.token) {
      throw new Error("GitHub Copilot is not connected. Connect Copilot in Settings or choose another model.");
    }
    const mappedModel = lower.includes("claude")
      ? "gpt-4o"
      : lower.includes("gemini")
        ? "gemini-4-hydrogen"
        : "gpt-4o";
    if (mappedModel !== "gemini-4-hydrogen") {
      try {
        return await runOpenAICompatibleJson(
          "https://models.inference.ai.azure.com/chat/completions",
          { Authorization: `Bearer ${copilot.token}` },
          mappedModel,
          systemInstruction,
          userPrompt
        );
      } catch {
        // Fall through to Gemini if GitHub Models endpoint rejects token scope
      }
    }
  }

  // 3. Gemini models with active cooldown filtering so 503/429 models don't stall subsequent generations
  const isGemini = !requested || lower.includes("gemini");
  if (isGemini && ai) {
    const normalized = normalizeGeminiModel(requested);
    const allCandidates = Array.from(new Set([normalized, ...CANDIDATE_MODELS]));
    const now = Date.now();
    const activeCandidates = allCandidates.filter((m) => (geminiModelCooldownUntil.get(m) || 0) <= now);
    const orderedModels = activeCandidates.length > 0 ? activeCandidates : allCandidates;

    let lastErr: any = null;
    for (const modelName of orderedModels) {
      try {
        const res = await fetchWithTimeout(
          ai.models.generateContent({
            model: modelName,
            contents: userPrompt,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              temperature: 0.82,
              maxOutputTokens: 16384,
            },
          }),
          45000
        );
        const txt = res?.text?.trim();
        if (txt) {
          geminiModelCooldownUntil.delete(modelName);
          return extractJsonObject(txt);
        }
      } catch (err: any) {
        lastErr = err;
        const msg = String(err?.message || err || "");
        if (err?.status === 403 || err?.status === 400 || msg.includes("API_KEY_INVALID")) {
          throw new Error("Gemini API key is invalid or lacks permission.");
        }
        if (
          err?.status === 503 ||
          err?.status === 429 ||
          /503|429|UNAVAILABLE|overloaded|timed out|timeout/i.test(msg)
        ) {
          geminiModelCooldownUntil.set(modelName, Date.now() + GEMINI_COOLDOWN_MS);
        }
      }
    }
    // Fall back to universal pool if Gemini pool throttled
    const fallbackText = await executeUniversalModelCompletion({
      model: "venice-qwen-2.5-coder-32b",
      prompt: `${systemInstruction}\n\n${userPrompt}\n\nRespond ONLY with valid JSON.`,
    }).catch(() => null);
    if (fallbackText) return extractJsonObject(fallbackText);
    throw lastErr instanceof Error ? lastErr : new Error("Design generation timed out or hit rate limits.");
  }

  // 4. Venice / Abliteration / Universal pool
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

const SCAN_CACHE_TTL_MS = 15_000;
const scanCache = new Map<string, { result: ProjectDesignScanResult; expiresAt: number }>();

async function performRealProjectScan(params: {
  projectId: string;
  projectName: string;
  tasks: Array<{ title?: string; status?: string; progress?: number }>;
  targetPath?: string;
  forceRefresh?: boolean;
}): Promise<ProjectDesignScanResult> {
  let scanRoot = AF_ROOT;
  if (params.targetPath && typeof params.targetPath === "string" && params.targetPath.trim()) {
    const candidate = path.resolve(WORKSPACE_ROOT, params.targetPath.trim());
    if (!isConfinedPath(candidate, WORKSPACE_ROOT)) {
      throw new Error("Target scan path is outside the workspace boundary.");
    }
    const stat = await fs.stat(candidate).catch(() => null);
    if (stat?.isDirectory()) scanRoot = candidate;
  }

  const tasksKey = (Array.isArray(params.tasks) ? params.tasks : [])
    .slice(0, 12)
    .map((t) => `${t?.title || ""}:${t?.status || ""}:${t?.progress || 0}`)
    .join("|");
  const cacheKey = `${scanRoot}::${params.projectId}::${params.projectName}::${tasksKey}`;
  const now = Date.now();
  if (!params.forceRefresh) {
    const cached = scanCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }
  }

  const candidateFiles: Array<{ fullPath: string; relPath: string; ext: string }> = [];
  const routesSet = new Set<string>();
  const componentsSet = new Set<string>();
  const colorsSet = new Set<string>();
  const cssVarsSet = new Set<string>();
  const fontsSet = new Set<string>();
  let hasTailwind = false;
  const packageDependencies: string[] = [];

  for (const pkgCandidate of [path.join(scanRoot, "package.json"), path.join(AF_ROOT, "package.json")]) {
    if (!isConfinedPath(pkgCandidate, WORKSPACE_ROOT)) continue;
    try {
      const pkgRaw = await fs.readFile(pkgCandidate, "utf-8");
      const pkg = JSON.parse(pkgRaw);
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      for (const name of Object.keys(deps)) {
        if (!packageDependencies.includes(name)) packageDependencies.push(name);
        if (name.includes("tailwind")) hasTailwind = true;
      }
      break;
    } catch {
      // continue
    }
  }

  const MAX_FILES = 140;
  async function collectFiles(dir: string, depth = 0) {
    if (depth > 5 || candidateFiles.length >= MAX_FILES) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const subDirs: string[] = [];
    for (const entry of entries) {
      if (candidateFiles.length >= MAX_FILES) break;
      if (SKIP_SCAN_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
      const fullPath = path.join(dir, entry.name);
      if (!isConfinedPath(fullPath, WORKSPACE_ROOT)) continue;

      if (entry.isDirectory()) {
        subDirs.push(fullPath);
        continue;
      }
      if (!entry.isFile() || isSensitiveFilename(entry.name)) continue;

      const ext = path.extname(entry.name).toLowerCase();
      if (!CODE_SCAN_EXTS.has(ext)) continue;

      candidateFiles.push({
        fullPath,
        relPath: path.relative(WORKSPACE_ROOT, fullPath),
        ext,
      });
    }

    if (subDirs.length > 0 && candidateFiles.length < MAX_FILES) {
      await Promise.all(subDirs.map((sub) => collectFiles(sub, depth + 1)));
    }
  }

  await collectFiles(scanRoot);

  const scannedPaths = candidateFiles.map((f) => f.relPath);
  const BATCH_SIZE = 16;

  for (let i = 0; i < candidateFiles.length; i += BATCH_SIZE) {
    const batch = candidateFiles.slice(i, i + BATCH_SIZE);
    const contents = await Promise.all(
      batch.map(async (item) => {
        try {
          const stat = await fs.stat(item.fullPath);
          if (stat.size > 160_000) return null;
          const content = await fs.readFile(item.fullPath, "utf-8");
          return { ...item, content };
        } catch {
          return null;
        }
      })
    );

    for (const file of contents) {
      if (!file) continue;
      const { ext, content } = file;

      if (ext === ".css") {
        if (content.includes('@import "tailwindcss"') || content.includes("@tailwind")) {
          hasTailwind = true;
        }
        const cssVarMatches = content.match(/--[a-zA-Z0-9_-]{2,40}/g) || [];
        for (const v of cssVarMatches.slice(0, 20)) cssVarsSet.add(v);
        const fontMatches = content.match(/font-family:\s*([^;\n]+)/gi) || [];
        for (const fm of fontMatches.slice(0, 6)) {
          fontsSet.add(fm.replace(/font-family:\s*/i, "").trim().slice(0, 50));
        }
      }

      if (ext === ".html" && content.includes("fonts.googleapis.com")) {
        const familyMatches = content.match(/family=([A-Za-z0-9+_-]+)/g) || [];
        for (const fm of familyMatches) {
          fontsSet.add(fm.replace("family=", "").replace(/\+/g, " "));
        }
      }

      if (ext === ".ts" || ext === ".tsx" || ext === ".js" || ext === ".jsx") {
        const exportMatches =
          content.matchAll(/export\s+(?:const|function)\s+([A-Z][A-Za-z0-9_]{2,40})/g) || [];
        for (const m of exportMatches) {
          if (m[1]) componentsSet.add(m[1]);
        }

        const apiRouteMatches =
          content.matchAll(/\.(?:get|post|put|patch|delete)\(\s*["'](\/api\/[^"']+)["']/g) || [];
        for (const m of apiRouteMatches) {
          if (m[1]) routesSet.add(m[1]);
        }

        const viewSwitchMatches = content.matchAll(/view\s*===\s*["']([a-zA-Z0-9_-]+)["']/g) || [];
        for (const m of viewSwitchMatches) {
          if (m[1]) routesSet.add(`/${m[1]}`);
        }
      }

      if (colorsSet.size < 16) {
        const hexMatches = content.match(/#[0-9a-fA-F]{6}\b/g) || [];
        for (const hex of hexMatches.slice(0, 6)) {
          if (colorsSet.size < 16) colorsSet.add(hex.toLowerCase());
        }
      }
    }
  }

  const hasReact = packageDependencies.some((d) => d === "react" || d.startsWith("react-"));
  const hasExpress = packageDependencies.some((d) => d === "express");
  const hasFirebase = packageDependencies.some((d) => d.includes("firebase"));
  const frameworkParts = [
    hasReact ? "React 19" : null,
    hasTailwind ? "Tailwind CSS" : null,
    hasExpress ? "Express API" : null,
    hasFirebase ? "Firebase Firestore/Auth" : null,
  ].filter(Boolean);
  const framework = frameworkParts.join(" + ") || "Web Application";

  const tasksSummary = (Array.isArray(params.tasks) ? params.tasks : [])
    .filter((t) => t && t.title)
    .slice(0, 12)
    .map((t) => `${String(t.title).trim()} (${String(t.status || "Pending")}, ${Number(t.progress) || 0}%)`);

  const components = Array.from(componentsSet).slice(0, 28);
  const routes = Array.from(routesSet).slice(0, 28);
  const colors = Array.from(colorsSet).slice(0, 12);
  const fonts = Array.from(fontsSet).slice(0, 8);
  const cssVariables = Array.from(cssVarsSet).slice(0, 14);

  const recommendedScreens = Array.from(
    new Set([
      `${params.projectName} Overview Dashboard`,
      ...(tasksSummary.length > 0 ? [`${params.projectName} Task & Workflow Tracker`] : []),
      ...(components.some((c) => /Settings|Auth|Llm/i.test(c)) ? [`${params.projectName} Configuration & Access`] : []),
      `${params.projectName} Inspector & Analytics View`,
    ])
  ).slice(0, 4);

  const architectureSummary =
    `Project "${params.projectName}" runs on ${framework} across ${scannedPaths.length} scanned source files` +
    (components.length ? `, featuring ${components.slice(0, 6).join(", ")}` : "") +
    (routes.length ? ` and ${routes.length} routes/endpoints.` : ".");

  const scanBrief = [
    `Project Name: ${params.projectName} (ID: ${params.projectId || "workspace"})`,
    `Tech Stack: ${framework}`,
    `Packages: ${packageDependencies.slice(0, 18).join(", ")}`,
    components.length ? `Existing Views & Components: ${components.join(", ")}` : "",
    routes.length ? `Routes & Endpoints: ${routes.join(", ")}` : "",
    fonts.length || colors.length
      ? `Observed Design Tokens: fonts=[${fonts.join(", ")}] colors=[${colors.join(", ")}] cssVars=[${cssVariables.slice(0, 6).join(", ")}]`
      : "",
    tasksSummary.length ? `Active Project Tasks:\n- ${tasksSummary.join("\n- ")}` : "",
    `Recommended Screens: ${recommendedScreens.join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n");

  const scanResult: ProjectDesignScanResult = {
    success: true,
    projectId: params.projectId || "workspace",
    projectName: params.projectName || "Workspace",
    framework,
    scannedFilesCount: scannedPaths.length,
    scannedPaths: scannedPaths.slice(0, 40),
    routes,
    components,
    designTokens: {
      fonts,
      colors,
      cssVariables,
      hasTailwind,
    },
    packageDependencies: packageDependencies.slice(0, 30),
    tasksSummary,
    recommendedScreens,
    architectureSummary,
    scanBrief,
    scannedAt: new Date().toISOString(),
  };

  if (scanCache.size > 24) {
    scanCache.clear();
  }
  scanCache.set(cacheKey, { result: scanResult, expiresAt: Date.now() + SCAN_CACHE_TTL_MS });
  return scanResult;
}

const FIGMA_ICON_PATHS: Record<string, string> = {
  home: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z",
  dashboard: "M3 3h8v9H3zm10 0h8v5h-8zm0 7h8v11h-8zM3 14h8v7H3z",
  chart: "M4 19h16M7 16v-5m5 5V7m5 9v-7",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-3.87m-4-12a4 4 0 0 1 0 7.75",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m7.4-1.5l1.6-1.2-2-3.5-1.9.6a7.6 7.6 0 0 0-1.6-.9L15 6.5h-6l-.5 2a7.6 7.6 0 0 0-1.6.9L5 8.8l-2 3.5 1.6 1.2a7 7 0 0 0 0 1.9L3 16.6l2 3.5 1.9-.6a7.6 7.6 0 0 0 1.6.9l.5 2h6l.5-2a7.6 7.6 0 0 0 1.6-.9l1.9.6 2-3.5-1.6-1.2a7 7 0 0 0 0-1.9z",
  bell: "M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9m-4.27 13a2 2 0 0 1-3.46 0",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16m10 2l-4.35-4.35",
  plus: "M12 5v14M5 12h14",
  arrowRight: "M5 12h14m-6-6l6 6-6 6",
  check: "M20 6L9 17l-5-5",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  sparkles: "M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1z",
  wallet: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm13 5h5",
  calendar: "M4 6h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1m4-4v4m8-4v4M3 10h18",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18m0-13v5l3 2",
  folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  zap: "M13 2L3 14h9l-1 8 10-12h-9z",
  sliders: "M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M1 14h6m2-6h6m2 8h6",
};

function parseHexLuminance(hex: string): number | null {
  const clean = String(hex || "").trim().replace("#", "");
  if (clean.length !== 6 && clean.length !== 3) return null;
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
  if ([r, g, b].some((n) => Number.isNaN(n))) return null;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const la = parseHexLuminance(hexA);
  const lb = parseHexLuminance(hexB);
  if (la === null || lb === null) return 4.5;
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function normalizeHexColor(input: any): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

function applyModelPaletteToVariables(
  baseVars: DesignVariables,
  rawPalette: any,
  lockMode: boolean
): DesignVariables {
  if (!rawPalette || typeof rawPalette !== "object") return baseVars;

  const next: DesignVariables = { ...baseVars };
  const requestedMode =
    rawPalette.mode === "dark" || rawPalette.mode === "light" ? rawPalette.mode : undefined;
  const bg = normalizeHexColor(rawPalette.bg);
  const surface = normalizeHexColor(rawPalette.surface);
  const surfaceAlt = normalizeHexColor(rawPalette.surfaceAlt);
  const primary = normalizeHexColor(rawPalette.primary);
  const border = normalizeHexColor(rawPalette.border);
  const text = normalizeHexColor(rawPalette.text);
  const textMuted = normalizeHexColor(rawPalette.textMuted);
  const primaryText = normalizeHexColor(rawPalette.primaryText);

  // If the caller explicitly locked light/dark mode, ignore mismatched bg luminance
  const bgLum = bg ? parseHexLuminance(bg) : null;
  const paletteIsDark = bgLum !== null ? bgLum < 0.35 : requestedMode === "dark";
  const allowBgColors = !lockMode || (bgLum !== null && paletteIsDark === (baseVars.mode === "dark"));

  if (allowBgColors) {
    if (bg) next.bg = bg;
    if (surface) next.surface = surface;
    if (surfaceAlt) next.surfaceAlt = surfaceAlt;
    if (border) next.border = border;
    next.mode = paletteIsDark ? "dark" : "light";

    const effectiveBgLum = parseHexLuminance(next.bg) ?? (next.mode === "dark" ? 0.05 : 0.95);
    if (text && contrastRatio(text, next.bg) >= 4.2 && contrastRatio(text, next.surface) >= 4.0) {
      next.text = text;
    } else {
      next.text = effectiveBgLum < 0.35 ? "#f4f4f5" : "#18181b";
    }
    if (
      textMuted &&
      contrastRatio(textMuted, next.bg) >= 2.8 &&
      contrastRatio(textMuted, next.surface) >= 2.6
    ) {
      next.textMuted = textMuted;
    } else {
      next.textMuted = effectiveBgLum < 0.35 ? "#a1a1aa" : "#52525b";
    }
  }

  if (primary && contrastRatio(primary, next.bg) >= 1.8) {
    next.primary = primary;
    const pLum = parseHexLuminance(primary) ?? 0.5;
    if (primaryText && contrastRatio(primaryText, primary) >= 3.8) {
      next.primaryText = primaryText;
    } else {
      next.primaryText = pLum > 0.42 ? "#111827" : "#ffffff";
    }
  }

  if (typeof rawPalette.paletteName === "string" && rawPalette.paletteName.trim()) {
    next.paletteName = rawPalette.paletteName.trim().slice(0, 42);
  }
  if (typeof rawPalette.radiusBase === "number" && Number.isFinite(rawPalette.radiusBase)) {
    next.radiusBase = Math.max(0, Math.min(28, Math.round(rawPalette.radiusBase)));
  }
  if (typeof rawPalette.fontDisplay === "string" && rawPalette.fontDisplay.trim().length < 40) {
    next.fontDisplay = rawPalette.fontDisplay.trim();
  }
  if (typeof rawPalette.fontBody === "string" && rawPalette.fontBody.trim().length < 40) {
    next.fontBody = rawPalette.fontBody.trim();
  }

  return next;
}

function promptReferencesProject(prompt: string, projectName?: string): boolean {
  if (!projectName) return false;
  const cleanName = projectName.toLowerCase().trim();
  if (!cleanName || cleanName === "workspace project" || cleanName === "my project") return false;
  const lower = prompt.toLowerCase();
  if (lower.includes(cleanName)) return true;
  const tokens = cleanName.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
  return tokens.some((t) => lower.includes(t));
}

function resolveKitModeAndVariables(params: {
  prompt: string;
  projectScan?: ProjectDesignScanResult;
  requestedKit?: DesignKitId;
  requestedMode?: "light" | "dark";
  requestedViewport?: DesignViewport;
  autoDetectKitAndMode?: boolean;
  projectName?: string;
}): {
  kit: DesignKitId;
  mode: "light" | "dark";
  vars: DesignVariables;
  modeExplicitlyMentioned: boolean;
} {
  const lower = params.prompt.toLowerCase();
  let kit: DesignKitId = params.requestedKit || "simple-ds";
  let mode: "light" | "dark" = params.requestedMode === "dark" ? "dark" : "light";
  let modeExplicitlyMentioned = !params.autoDetectKitAndMode;

  if (params.autoDetectKitAndMode) {
    if (/\b(dark|night|midnight|obsidian|cyber|cyberpunk|terminal|neon|oled|noir|space|cosmos|galaxy|scifi|sci-fi|horror|cinema)\b/.test(lower)) {
      mode = "dark";
      modeExplicitlyMentioned = true;
    } else if (/\b(light|clean|bright|paper|minimal|daylight|airy|pastel|ivory|cream|washi|tea house|bakery|wedding|spa)\b/.test(lower)) {
      mode = "light";
      modeExplicitlyMentioned = true;
    }

    if (params.requestedViewport === "mobile") {
      kit = "mobile-app";
    } else if (
      /\b(dashboard|analytics|saas|admin|crm|kpi|metrics|telemetry|console|billing|table|pipeline|monitoring|soc)\b/.test(
        lower
      )
    ) {
      kit = "saas-wireframe";
    } else if (
      /\b(editorial|magazine|journal|blog|article|news|portfolio|agency|showcase|story|tea|restaurant|cafe|bakery|hotel|resort|spa|travel|museum|gallery|architecture|fashion|wedding|book)\b/.test(
        lower
      )
    ) {
      kit = "editorial-web";
    } else {
      kit = "simple-ds";
    }
  }

  const vars = createVariablesForKit(kit, mode);

  // Only inherit scanned workspace brand tokens when the user's prompt actually references that project
  if (promptReferencesProject(params.prompt, params.projectName)) {
    const scannedColors = params.projectScan?.designTokens?.colors || [];
    const candidateAccent = scannedColors.find((c) => {
      const lum = parseHexLuminance(c);
      if (lum === null) return false;
      if (lum < 0.04 || lum > 0.88) return false;
      return contrastRatio(c, vars.bg) >= 2.6;
    });

    if (candidateAccent) {
      const lum = parseHexLuminance(candidateAccent) ?? 0.5;
      vars.primary = candidateAccent;
      vars.primaryText = lum > 0.42 ? "#09090b" : "#ffffff";
    }

    const scannedFonts = params.projectScan?.designTokens?.fonts || [];
    const cleanFont = scannedFonts
      .map((f) => f.replace(/['"]/g, "").split(",")[0].trim())
      .find((f) => f && !/^(system-ui|sans-serif|monospace|serif|inherit)$/i.test(f) && f.length < 32);
    if (cleanFont) {
      vars.fontDisplay = cleanFont;
    }
  }

  return { kit, mode, vars, modeExplicitlyMentioned };
}

function pickIconSvgPath(name: string): string {
  const lower = String(name || "").toLowerCase();
  if (/home|house/.test(lower)) return FIGMA_ICON_PATHS.home;
  if (/dash|grid|overview|board/.test(lower)) return FIGMA_ICON_PATHS.dashboard;
  if (/chart|metric|graph|stat|revenue|analytics|trend/.test(lower)) return FIGMA_ICON_PATHS.chart;
  if (/user|team|member|profile|avatar|account/.test(lower)) return FIGMA_ICON_PATHS.users;
  if (/set|gear|config|pref/.test(lower)) return FIGMA_ICON_PATHS.settings;
  if (/bell|notif|alert/.test(lower)) return FIGMA_ICON_PATHS.bell;
  if (/search|find|magnif|query/.test(lower)) return FIGMA_ICON_PATHS.search;
  if (/plus|add|new|create/.test(lower)) return FIGMA_ICON_PATHS.plus;
  if (/arrow|next|go|forward/.test(lower)) return FIGMA_ICON_PATHS.arrowRight;
  if (/check|done|success|valid/.test(lower)) return FIGMA_ICON_PATHS.check;
  if (/shield|sec|lock|trust|guard/.test(lower)) return FIGMA_ICON_PATHS.shield;
  if (/wallet|pay|bill|card|price|money/.test(lower)) return FIGMA_ICON_PATHS.wallet;
  if (/cal|date|sched/.test(lower)) return FIGMA_ICON_PATHS.calendar;
  if (/clock|time|hist|recent/.test(lower)) return FIGMA_ICON_PATHS.clock;
  if (/fold|dir|file|proj|doc/.test(lower)) return FIGMA_ICON_PATHS.folder;
  if (/zap|bolt|fast|energy|flash/.test(lower)) return FIGMA_ICON_PATHS.zap;
  if (/slider|filter|tune/.test(lower)) return FIGMA_ICON_PATHS.sliders;
  return FIGMA_ICON_PATHS.sparkles;
}

function repairAndValidateFigmaTree(
  rootInput: DesignNode,
  vars: DesignVariables,
  viewport: DesignViewport,
  isRootCanvas = true
): DesignNode {
  const dims = VIEWPORT_DIMENSIONS[viewport] || VIEWPORT_DIMENSIONS.desktop;
  const seenIds = new Set<string>();
  const isMobileVp = viewport === "mobile";

  const repairNode = (
    node: DesignNode,
    parentBgHex: string,
    parentTokenRef: string | undefined,
    parentLayout: "NONE" | "HORIZONTAL" | "VERTICAL",
    isRoot: boolean,
    depth: number
  ): DesignNode => {
    // 1. Ensure globally unique node ID
    let uniqueId = node.id && node.id.trim() ? node.id.trim() : `${node.type.toLowerCase()}_${seenIds.size + 1}`;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${uniqueId}_${Math.random().toString(36).slice(2, 6)}`;
    }
    seenIds.add(uniqueId);

    // 2. Determine own background for child contrast checks
    const primaryFill = node.fills?.[0];
    const ownToken = primaryFill?.tokenRef;
    const ownBgHex =
      node.type !== "TEXT" && node.type !== "VECTOR" && primaryFill
        ? ownToken && vars[ownToken]
          ? vars[ownToken]
          : primaryFill.color || parentBgHex
        : parentBgHex;
    const effectiveToken = node.type !== "TEXT" && node.type !== "VECTOR" && ownToken ? ownToken : parentTokenRef;

    let repaired: DesignNode = {
      ...node,
      id: uniqueId,
    };

    // 3. Enforce root frame canvas sizing (HUG vertically with minHeight so rich layouts never clip)
    if (isRoot && isRootCanvas) {
      repaired = {
        ...repaired,
        width: dims.width,
        minHeight: Math.max(dims.height, Math.round(node.minHeight || node.height || dims.height)),
        height: dims.height,
        layoutSizingHorizontal: "FIXED",
        layoutSizingVertical: "HUG",
        clipsContent: true,
        paddingLeft: Math.min(isMobileVp ? 20 : 48, Math.max(isMobileVp ? 14 : 20, node.paddingLeft ?? (isMobileVp ? 16 : 32))),
        paddingRight: Math.min(isMobileVp ? 20 : 48, Math.max(isMobileVp ? 14 : 20, node.paddingRight ?? (isMobileVp ? 16 : 32))),
      };
    }

    // 4. Repair TEXT contrast & typographic scale
    if (repaired.type === "TEXT") {
      const ts = repaired.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 };
      const isHeading = ts.fontSize >= 17 || ts.fontWeight >= 700;
      const repairedLineHeight = Math.max(ts.lineHeight || 0, Math.round(ts.fontSize * 1.25));
      let nextFills = repaired.fills && repaired.fills.length > 0 ? [...repaired.fills] : [{ type: "SOLID" as const, color: vars.text, tokenRef: "text" as const }];

      if (effectiveToken === "primary") {
        nextFills = [{ type: "SOLID", color: vars.primaryText, tokenRef: "primaryText" }];
      } else {
        const currentTextColor =
          nextFills[0]?.tokenRef && vars[nextFills[0].tokenRef]
            ? vars[nextFills[0].tokenRef]
            : nextFills[0]?.color || vars.text;
        if (contrastRatio(currentTextColor, parentBgHex) < 3.0) {
          const parentLum = parseHexLuminance(parentBgHex) ?? 0.5;
          const fallbackToken = parentLum < 0.3 ? (vars.mode === "dark" ? "text" : "primaryText") : "text";
          const fallbackColor =
            parentLum < 0.3
              ? parseHexLuminance(vars.text)! > 0.5
                ? vars.text
                : "#f8fafc"
              : parseHexLuminance(vars.text)! < 0.4
                ? vars.text
                : "#0f172a";
          nextFills = [{ type: "SOLID", color: fallbackColor, ...(fallbackColor === vars[fallbackToken] ? { tokenRef: fallbackToken } : {}) }];
        }
      }

      repaired = {
        ...repaired,
        fills: nextFills,
        textStyle: {
          ...ts,
          fontFamily: ts.fontFamily || (isHeading ? vars.fontDisplay : vars.fontBody),
          lineHeight: repairedLineHeight,
        },
      };
      return repaired;
    }

    // 5. Repair VECTOR icon svgPath & stroke color contrast
    if (repaired.type === "VECTOR") {
      const validSvg =
        typeof repaired.svgPath === "string" &&
        /^[Mm]\s*-?\d/.test(repaired.svgPath.trim()) &&
        repaired.svgPath.trim().length >= 8;
      let nextFills = repaired.fills && repaired.fills.length > 0 ? [...repaired.fills] : [{ type: "SOLID" as const, color: vars.primary, tokenRef: "primary" as const }];
      if (effectiveToken === "primary") {
        nextFills = [{ type: "SOLID", color: vars.primaryText, tokenRef: "primaryText" }];
      }
      return {
        ...repaired,
        width: Math.max(12, Math.min(48, Math.round(repaired.width || 20))),
        height: Math.max(12, Math.min(48, Math.round(repaired.height || 20))),
        layoutSizingHorizontal: "FIXED",
        layoutSizingVertical: "FIXED",
        fills: nextFills,
        svgPath: validSvg ? repaired.svgPath!.trim() : pickIconSvgPath(repaired.name),
      };
    }

    // 6. Prevent horizontal squishing on Mobile 390px screens
    if ((isMobileVp || (isRoot && dims.width <= 420)) && !isRoot) {
      if ((repaired.paddingLeft || 0) > 20) repaired.paddingLeft = 16;
      if ((repaired.paddingRight || 0) > 20) repaired.paddingRight = 16;
    }

    if (Array.isArray(repaired.children) && repaired.children.length > 0) {
      const isRowWithLargeCards =
        isMobileVp &&
        repaired.layoutMode === "HORIZONTAL" &&
        repaired.layoutWrap !== "WRAP" &&
        repaired.children.length >= 2 &&
        repaired.children.some(
          (c) =>
            (c.children?.length || 0) >= 2 &&
            c.type !== "INSTANCE" &&
            !/row|actions|meta|pill|chip|header|nav/i.test(c.name)
        );

      const nextLayoutMode = isRowWithLargeCards ? "VERTICAL" : repaired.layoutMode || "NONE";
      if (isRowWithLargeCards) {
        repaired.layoutMode = "VERTICAL";
        repaired.counterAxisAlignItems = "STRETCH";
      }

      repaired.children = repaired.children.map((child) => {
        const nextChild = repairNode(
          child,
          ownBgHex,
          effectiveToken,
          nextLayoutMode,
          false,
          depth + 1
        );
        if (isRowWithLargeCards && nextChild.type !== "TEXT" && nextChild.type !== "VECTOR") {
          nextChild.layoutSizingHorizontal = "FILL";
        }
        return nextChild;
      });
    }

    return applyVariablesToTree(repaired, vars);
  };

  return repairNode(rootInput, vars.bg, "bg", "VERTICAL", true, 0);
}

function deriveResponsiveMobilePage(desktopRoot: DesignNode, vars: DesignVariables): DesignNode {
  let seq = 0;
  const transform = (node: DesignNode, isRoot: boolean, depth: number): DesignNode => {
    seq += 1;
    const baseId = `${node.type.toLowerCase()}_m${seq}`;

    if (node.type === "TEXT") {
      const ts = node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 };
      const scaledSize = ts.fontSize > 28 ? Math.max(22, Math.round(ts.fontSize * 0.72)) : ts.fontSize;
      const scaledLine = Math.max(Math.round(scaledSize * 1.25), Math.round((ts.lineHeight || scaledSize * 1.3) * (scaledSize / ts.fontSize)));
      return {
        ...node,
        id: baseId,
        textStyle: {
          ...ts,
          fontSize: scaledSize,
          lineHeight: scaledLine,
        },
      };
    }

    if (node.type === "VECTOR" || node.type === "RECTANGLE" || node.type === "ELLIPSE") {
      return {
        ...node,
        id: baseId,
        width: Math.min(358, node.width),
      };
    }

    const children = (node.children || []).map((c) => transform(c, false, depth + 1));
    const isNavHeader = /nav|header|topbar/i.test(node.name);
    const hasHeavyCards = children.some((c) => (c.children?.length || 0) >= 2 && c.type !== "INSTANCE");
    const isSmallPillRow =
      node.layoutMode === "HORIZONTAL" &&
      !hasHeavyCards &&
      children.every((c) => c.type === "TEXT" || c.type === "VECTOR" || c.componentKey?.startsWith("button"));

    let nextLayoutMode = node.layoutMode;
    let nextLayoutWrap = node.layoutWrap;
    let nextCounterAlign = node.counterAxisAlignItems;

    if (node.layoutMode === "HORIZONTAL" && !isSmallPillRow && (children.length >= 2 || hasHeavyCards)) {
      nextLayoutMode = "VERTICAL";
      nextCounterAlign = "STRETCH";
    } else if (node.layoutMode === "HORIZONTAL" && (children.length >= 3 || isNavHeader)) {
      nextLayoutWrap = "WRAP";
    }

    const adaptedChildren = children.map((c) => {
      if (nextLayoutMode === "VERTICAL" && c.type !== "TEXT" && c.type !== "VECTOR" && c.type !== "ELLIPSE") {
        return {
          ...c,
          width: Math.min(358, c.width),
          layoutSizingHorizontal: c.layoutSizingHorizontal === "HUG" && c.componentKey?.startsWith("button") ? ("HUG" as const) : ("FILL" as const),
        };
      }
      return c;
    });

    if (isRoot) {
      return {
        ...node,
        id: "root_mobile",
        name: `${node.name} (Mobile)`,
        width: 390,
        height: 844,
        minHeight: 844,
        layoutMode: "VERTICAL",
        counterAxisAlignItems: "STRETCH",
        layoutSizingHorizontal: "FIXED",
        layoutSizingVertical: "HUG",
        paddingTop: 20,
        paddingRight: 16,
        paddingBottom: 24,
        paddingLeft: 16,
        itemSpacing: Math.min(20, node.itemSpacing ?? 16),
        children: adaptedChildren,
      };
    }

    return {
      ...node,
      id: baseId,
      width: Math.min(358, node.width),
      layoutMode: nextLayoutMode,
      ...(nextLayoutWrap ? { layoutWrap: nextLayoutWrap, counterAxisSpacing: node.counterAxisSpacing ?? 10 } : {}),
      counterAxisAlignItems: nextCounterAlign,
      layoutSizingHorizontal:
        node.layoutSizingHorizontal === "FIXED" && node.width > 358 ? "FILL" : node.layoutSizingHorizontal,
      paddingTop: Math.min(24, node.paddingTop ?? 0),
      paddingRight: Math.min(18, node.paddingRight ?? 0),
      paddingBottom: Math.min(24, node.paddingBottom ?? 0),
      paddingLeft: Math.min(18, node.paddingLeft ?? 0),
      itemSpacing: Math.min(18, node.itemSpacing ?? 12),
      children: adaptedChildren,
    };
  };

  return applyVariablesToTree(transform(desktopRoot, true, 0), vars);
}

const FIRST_DRAFT_SYSTEM_PROMPT = `You are a Principal UI/UX Architect, Art Director & Skele-Code Engine.
Your mission is to design an ORIGINAL, unmistakable, domain-authentic UI scene graph where BOTH the visual identity (palette, typography, corner radius, spacing rhythm) AND the layout architecture are invented specifically for the user's request — NEVER stamped from a generic dashboard template.

Core Design Constitution:
1. Anti-Template & Originality Mandate (CRITICAL):
   - NEVER reuse a cookie-cutter "Top Nav + Command Header + 3-4 KPI Metric Cards + Data Table + Activity Feed" layout unless the user explicitly asked for an analytics/ops/admin dashboard or telemetry console!
   - Let the product's real purpose dictate the structure, reading rhythm, and section types:
     * Hospitality / restaurant / tea house / wellness / travel: atmospheric centered or asymmetric hero, signature menu/experience showcase cards, sensory story/origin split panel, reservation/booking slot selector or date/guest picker, location & hours footer.
     * Games / trivia / kids / entertainment: playful bold welcome banner with character/world/mission focus, large vibrant category or level tiles, daily challenge or streak quest card, player progress bar, prominent "Play" CTA, bottom/side navigation.
     * Editorial / magazine / portfolio / creative agency: bold oversized display headline, featured story asymmetric split, numbered index or essay grid, pull quote or manifesto strip, understated hairline dividers, contact/subscribe footer.
     * E-commerce / brand / boutique storefront: brand header with bag icon, campaign lookbook hero, curated collection cards with pricing & ratings, craftsmanship/materials split section, trust strip.
     * Productivity / scheduling / booking / social / community / recipes / learning: tailor the canvas strictly to the core interactive workflow (calendar/time-slot picker, ingredient & step columns, feed posts with media cards, kanban/task lanes, lesson path, etc.).
     * Analytics / SaaS / fintech / ops / admin / security: ONLY here should you use KPI strips, filterable tables, sparklines, and audit feeds — and still tailor every column, control, and section to that specific vertical.
   - Give every section a creative, domain-specific layer name ("Tea Ceremony Menu", "Planet Quiz Worlds", "Editorial Feature Spread", "Reservation Calendar") — NOT generic names like "Command Header", "Metrics Strip", or "Content Workspace".

2. Bespoke Palette & Typography ("palette" field REQUIRED):
   - Return a custom "palette" object tailored directly to the prompt's mood, culture, audience, and explicit color cues (e.g., serene earth tones = warm washi cream #f6f1e7 + clay/matcha #5c6f4b or #9a5b32; kids space trivia = deep cosmic indigo #0d1128 + vibrant nebula coral #ff6b4a or starlight cyan #38bdf8; brutalist architecture = concrete #efede8 + obsidian #111111; luxury watchmaker = charcoal #0e0e10 + champagne gold #c9a96e).
   - Pick fitting fonts (e.g. "Playfair Display", "Fraunces", "Lora", "Cormorant Garamond" for editorial/hospitality; "Fredoka", "Nunito", "Quicksand", "Space Grotesk" for playful/game/kids; "Plus Jakarta Sans", "Inter", "DM Sans", "Manrope" for clean modern apps; "JetBrains Mono", "IBM Plex Mono" for technical/cyber tools).
   - Match "radiusBase" to brand personality: 0-4px sharp editorial/luxury/brutalist, 8-12px crisp modern utility, 16-24px warm consumer/playful/game.
   - Respect WCAG contrast: "text" vs "bg"/"surface" >= 4.5:1; "primaryText" vs "primary" >= 4.5:1.

3. Content Authenticity & Anti-AI Slop:
   - NEVER use placeholder copy like "Text", "Card 1", "Lorem Ipsum", "Metric", "Click here", "Button".
   - Write rich, realistic, culturally authentic copy matching the exact domain (menu items & prices in appropriate currency, planet facts & trivia difficulty, essay headlines & author bylines, real times, real product names).
   - Zero-Pill Discipline: Do not wrap static metadata (dates, categories, tags, counts) in rounded pill boxes or colored capsules. Use clean unboxed text separated by typographic dots (·) or subtle slashes (/).

4. Spatial & Contrast Discipline:
   - 60-30-10 Rule: 60% canvas ("bg"), 30% structural surfaces ("surface", "surfaceAlt", "border" 1px strokes), 10% accent ("primary" strictly for primary actions and active highlights).
   - Always reference token names ("bg", "surface", "surfaceAlt", "text", "textMuted", "primary", "primaryText", "border") inside Skele-Code "fill" and "stroke.token" so the tree stays synchronized with your bespoke "palette".
   - Padding Math: Container padding >= inner child gap. Buttons: horizontal pad ~2x vertical pad (e.g. pad: [10, 22]).

5. Skele-Code Schema Specification:
   - "t": "FRAME" | "COMPONENT" | "INSTANCE" | "TEXT" | "RECTANGLE" | "ELLIPSE" | "VECTOR"
   - "n": clean descriptive domain-specific layer name
   - "layout": "VERTICAL" | "HORIZONTAL" (omit on TEXT/VECTOR)
   - "wrap": "WRAP" (set wrap="WRAP" on multi-card rows so sections reflow responsively)
   - "justify": "MIN" | "CENTER" | "MAX" | "SPACE_BETWEEN"
   - "align": "MIN" | "CENTER" | "MAX" | "STRETCH"
   - "gap": number, "rowGap": number
   - "pad": number | [v, h] | [t, r, b, l]
   - "size": ["FILL" | "HUG" | "FIXED", "FILL" | "HUG" | "FIXED"]
   - "w": number, "h": number
   - "fill": token string ("bg" | "surface" | "surfaceAlt" | "text" | "textMuted" | "primary" | "primaryText" | "border")
   - "stroke": {"token": "border", "weight": 1, "sides": "ALL" | "TOP" | "BOTTOM"}
   - "radius": number
   - "text": authentic domain copy string (when t="TEXT")
   - "textStyle": {"size": number, "weight": 400 | 500 | 600 | 700, "line": number, "align": "LEFT" | "CENTER" | "RIGHT"}
   - "icon": semantic keyword e.g. "chart" | "dashboard" | "users" | "shield" | "wallet" | "search" | "bell" | "plus" | "settings" | "check" | "zap" | "sliders" | "star" | "clock" | "calendar" | "layers" | "home" | "sparkles" (when t="VECTOR")
   - "children": nested SkeleCodeNode[]

6. STRICT JSON SYNTAX:
   - Return valid RFC 8259 JSON ONLY:
     {
       "name": string,
       "summary": string,
       "palette": {
         "paletteName": string,
         "mode": "light" | "dark",
         "bg": "#rrggbb",
         "surface": "#rrggbb",
         "surfaceAlt": "#rrggbb",
         "text": "#rrggbb",
         "textMuted": "#rrggbb",
         "primary": "#rrggbb",
         "primaryText": "#rrggbb",
         "border": "#rrggbb",
         "radiusBase": number,
         "fontDisplay": string,
         "fontBody": string
       },
       "skeleCode": SkeleCodeNode
     }
   - Separate every array item in 'children' and object key with commas.
   - NO trailing commas before '}' or ']'.`;

export const designStudioRouter = express.Router();

designStudioRouter.get("/api/design/available-models", async (_req, res) => {
  try {
    const models = await computeAvailableDesignModels();
    return res.json({ models });
  } catch (err: any) {
    return res.status(500).json({
      models: [],
      error: err?.message || "Failed to inspect available GUI design models.",
    });
  }
});

designStudioRouter.get("/api/design/corpus", async (_req, res) => {
  try {
    const entries = await readDesignCorpus();
    return res.json({ entries });
  } catch (err: any) {
    return res.status(500).json({
      entries: [],
      error: err?.message || "Failed to read design corpus.",
    });
  }
});

designStudioRouter.post("/api/design/corpus", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    const title = String(req.body?.title || "").trim() || prompt.slice(0, 48) || "Verified Component Tree";
    const root = req.body?.root as DesignNode | undefined;
    const variables = req.body?.variables as DesignVariables | undefined;
    const kit = (req.body?.kit || variables?.kit || "simple-ds") as DesignKitId;
    const viewport = (req.body?.viewport || "desktop") as DesignViewport;

    if (!prompt || !root || !variables) {
      return res.status(400).json({ error: "prompt, root, and variables are required to save to corpus." });
    }

    const audit = auditDesignTreeIntegrity(root, variables);
    const skeleCode = compileToSkeleCode(root, variables);
    const entry: DesignCorpusEntry = {
      id: `corpus_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      prompt,
      kit,
      viewport,
      mode: variables.mode === "dark" ? "dark" : "light",
      nodeCount: audit.nodeCount,
      integrityPct: audit.overallIntegrityPct,
      tokenRecoveryPct: audit.tokenRecoveryPct,
      skeleCode,
      variables,
      createdAt: new Date().toISOString(),
    };

    const existing = await readDesignCorpus();
    const next = [entry, ...existing.filter((e) => e.id !== entry.id)];
    await writeDesignCorpus(next);
    return res.json({ success: true, entry, entries: next });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to save corpus entry." });
  }
});

designStudioRouter.delete("/api/design/corpus/:id", async (req, res) => {
  try {
    const safeId = sanitizeDocId(req.params.id);
    if (!safeId) return res.status(400).json({ error: "Invalid corpus entry id." });
    const existing = await readDesignCorpus();
    const next = existing.filter((e) => e.id !== safeId);
    await writeDesignCorpus(next);
    return res.json({ success: true, id: safeId, entries: next });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to delete corpus entry." });
  }
});

designStudioRouter.post("/api/design/scan-project", async (req, res) => {
  try {
    const projectId = String(req.body?.projectId || "workspace").trim();
    const projectName = String(req.body?.projectName || "Workspace Project").trim();
    const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    const targetPath = typeof req.body?.targetPath === "string" ? req.body.targetPath : undefined;
    const forceRefresh = Boolean(req.body?.forceRefresh);

    const scanResult = await performRealProjectScan({
      projectId,
      projectName,
      tasks,
      targetPath,
      forceRefresh,
    });
    return res.json(scanResult);
  } catch (err: any) {
    console.error("[design/scan-project] failed:", err);
    return res.status(400).json({
      success: false,
      error: err?.message || "Failed to scan project codebase.",
    });
  }
});

designStudioRouter.post("/api/design/generate", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt) {
      return res.status(400).json({ error: "A design prompt is required." });
    }
    const requestedKit = (req.body?.kit || "simple-ds") as DesignKitId;
    const viewport = (req.body?.viewport || "desktop") as DesignViewport;
    const requestedMode = req.body?.mode === "dark" ? "dark" : "light";
    const autoDetectKitAndMode = Boolean(req.body?.autoDetectKitAndMode);
    const model = req.body?.model ? String(req.body.model) : "gemini-4-hydrogen";
    const projectId = req.body?.projectId ? String(req.body.projectId).trim() : undefined;
    const projectName = req.body?.projectName ? String(req.body.projectName).trim() : undefined;
    const projectScan = req.body?.projectScan as ProjectDesignScanResult | undefined;

    const { kit, mode, vars: initialVars, modeExplicitlyMentioned } = resolveKitModeAndVariables({
      prompt,
      projectScan,
      requestedKit,
      requestedMode,
      requestedViewport: viewport,
      autoDetectKitAndMode,
      projectName,
    });
    const dims = VIEWPORT_DIMENSIONS[viewport] || VIEWPORT_DIMENSIONS.desktop;
    const horizontalPadding = viewport === "mobile" ? 16 : 32;
    const innerWidth = dims.width - horizontalPadding * 2;

    const corpusAll = await readDesignCorpus().catch(() => []);
    const relevantCorpus = retrieveRelevantCorpusEntries(corpusAll, prompt, viewport, 2);
    const corpusAnchorBlock =
      relevantCorpus.length > 0
        ? `\nOptional Matching Corpus Syntax Reference (use ONLY for Skele-Code token binding & wrapping syntax — DO NOT copy its layout, sections, headings, brand, or metrics):\n${relevantCorpus
            .map(
              (c, idx) =>
                `Ref ${idx + 1} ("${c.prompt}", Integrity ${c.integrityPct}%):\n${JSON.stringify(c.skeleCode).slice(0, 1400)}`
            )
            .join("\n")}\n`
        : "";

    const referencesProject = promptReferencesProject(prompt, projectName);
    const projectContextBlock =
      referencesProject && projectScan?.scanBrief
        ? `\nTarget Project Codebase Analysis:\n${projectScan.scanBrief}\n`
        : referencesProject && projectName
          ? `\nTarget Project Name: ${projectName}${projectId ? ` (${projectId})` : ""}\n`
          : "";

    const viewportErgonomics =
      viewport === "mobile"
        ? `\nViewport Ergonomics (Mobile ${dims.width}px): Design a native touch-friendly mobile layout (vertical rhythm, >= 40px tap targets, concise copy, and navigation suited to the product — e.g. bottom tab bar or sticky primary action).`
        : viewport === "tablet"
          ? `\nViewport Ergonomics (Tablet ${dims.width}px): Design a balanced 2-column or hybrid grid experience tailored specifically to the product.`
          : `\nViewport Ergonomics (Desktop ${dims.width}px): Choose a genuinely unique layout architecture, section cadence, hero alignment, card geometry, and visual density tailored specifically to the requested product and audience.`;

    const modeInstruction = modeExplicitlyMentioned
      ? `Theme Mode Lock: MUST use ${mode} mode colors matching the request.`
      : `Theme Mode: Choose light OR dark mode based on what feels most authentic and evocative for "${prompt}".`;

    const userPrompt = `Design Request: "${prompt}"
Suggested Starting Kit: ${kit} (${modeInstruction})
Target Viewport: ${viewport} (${dims.width}px wide, inner content width = ${innerWidth}px with ${horizontalPadding}px side padding)${projectContextBlock}${corpusAnchorBlock}${viewportErgonomics}

Design Freedom Requirements:
- Invent a bespoke "palette" object (paletteName, mode, bg, surface, surfaceAlt, text, textMuted, primary, primaryText, border, radiusBase, fontDisplay, fontBody) that makes this design visually unmistakable and faithful to "${prompt}".
- Structure 4 to 6 purposeful, domain-authentic sections invented purely for "${prompt}". Do NOT fall back to a generic SaaS "Command Header + KPI Metric Strip + Data Table" unless the user explicitly asked for a dashboard/analytics/ops console.
- Name every layer specifically after the real content in this design.

Root frame MUST have:
- width=${dims.width}, minHeight=${dims.height}, height=${dims.height}
- layoutMode="VERTICAL", layoutSizingHorizontal="FIXED", layoutSizingVertical="HUG", clipsContent=true
- pad=[${viewport === "mobile" ? 20 : 28}, ${horizontalPadding}]
- fill="bg"
${
  viewport === "mobile"
    ? 'Mobile Constraint: Stack multi-card sections vertically or use wrap="WRAP", keep touch buttons >= 40px height.'
    : `Desktop Constraint: Use multi-column Auto Layout rows with wrap="WRAP" where appropriate so sections resize cleanly across ${innerWidth}px -> 768px -> 390px without horizontal drift.`
}`;

    const precomputed = req.body?.precomputedDesignJson;
    let parsed: any;
    if (precomputed !== undefined && precomputed !== null && precomputed !== "") {
      parsed = typeof precomputed === "string" ? extractJsonObject(precomputed, prompt) : precomputed;
    } else {
      try {
        parsed = await runStructuredJsonModel(FIRST_DRAFT_SYSTEM_PROMPT, userPrompt, model);
      } catch (modelErr: any) {
        if (modelErr instanceof AgentRouterError && modelErr.wafBlocked) {
          return res.status(200).json({
            error: modelErr.message,
            wafBlocked: true,
            promptSpec: {
              systemInstruction: FIRST_DRAFT_SYSTEM_PROMPT,
              userPrompt,
              model,
            },
          });
        }
        throw modelErr;
      }
    }

    const vars = applyModelPaletteToVariables(initialVars, parsed?.palette, modeExplicitlyMentioned);

    const rawCandidate = parsed?.skeleCode || parsed?.tree || parsed?.root || parsed;
    const hydratedRoot = isSkeleCodeNode(rawCandidate)
      ? hydrateSkeleCodeToDesignNode(rawCandidate, vars, viewport, true)
      : applyVariablesToTree(
          normalizeDesignNode(
            {
              ...rawCandidate,
              width: dims.width,
              height: dims.height,
              minHeight: dims.height,
              layoutSizingHorizontal: "FIXED",
              layoutSizingVertical: "HUG",
            },
            vars,
            true
          ),
          vars
        );

    let validatedRoot = repairAndValidateFigmaTree(hydratedRoot, vars, viewport, true);
    // Apply deterministic token recovery + anti-drift pass right after generation
    validatedRoot = recoverDesignTokens(validatedRoot, vars).root;
    validatedRoot = repairLayoutDriftAndContrast(validatedRoot, vars).root;

    const audit: DesignIntegrityAudit = auditDesignTreeIntegrity(validatedRoot, vars);
    const designName = String(
      parsed?.name || (projectName ? `${projectName} · ${prompt.slice(0, 28)}` : prompt.slice(0, 48))
    ).trim();

    const pages =
      viewport === "mobile"
        ? [
            {
              id: `page_${Date.now().toString(36)}_1`,
              name: "Page 1 · Mobile",
              viewport,
              root: validatedRoot,
            },
          ]
        : [
            {
              id: `page_${Date.now().toString(36)}_1`,
              name: `Page 1 · ${viewport === "tablet" ? "Tablet" : "Desktop"}`,
              viewport,
              root: validatedRoot,
            },
            {
              id: `page_${Date.now().toString(36)}_2`,
              name: "Page 2 · Mobile (390px)",
              viewport: "mobile" as DesignViewport,
              root: repairAndValidateFigmaTree(
                deriveResponsiveMobilePage(validatedRoot, vars),
                vars,
                "mobile",
                true
              ),
            },
          ];

    return res.json({
      success: true,
      name: designName,
      summary: String(parsed?.summary || `Generated ${viewport} Skele-Code layout (${audit.overallIntegrityPct}% integrity)`).trim(),
      kit,
      variables: vars,
      viewport,
      root: validatedRoot,
      pages,
      audit,
      corpusGroundedCount: relevantCorpus.length,
      projectId,
      projectName,
    });
  } catch (err: any) {
    console.error("[design/generate] failed:", err);
    return res.status(503).json({
      error: err?.message || "Failed to generate Figma First Draft scene graph.",
    });
  }
});

designStudioRouter.post("/api/design/implement", async (req, res) => {
  try {
    const doc = req.body?.document as DesignDocument | undefined;
    const pageId = req.body?.pageId ? String(req.body.pageId) : undefined;
    const requestedName = req.body?.componentName ? String(req.body.componentName) : undefined;
    if (!doc || !Array.isArray(doc.pages) || doc.pages.length === 0) {
      return res.status(400).json({ error: "A valid DesignDocument is required to implement into the project." });
    }

    const page = doc.pages.find((p) => p.id === (pageId || doc.activePageId)) || doc.pages[0];
    const componentName = toPascalComponentName(requestedName || doc.name || page.root.name);
    const compiled = compileNodeToReactTailwind({ ...page.root, name: componentName }, doc.variables);

    await fs.mkdir(GENERATED_DESIGNS_DIR, { recursive: true });
    const fileName = `${componentName}.tsx`;
    const targetFile = path.resolve(GENERATED_DESIGNS_DIR, fileName);
    if (!isConfinedPath(targetFile, GENERATED_DESIGNS_DIR)) {
      return res.status(400).json({ error: "Invalid component file path." });
    }

    const headerBanner = `// Implemented by AgentForge Design Studio${doc.projectName ? ` for project "${doc.projectName}"` : ""}\n`;
    await fs.writeFile(targetFile, headerBanner + compiled, "utf-8");

    // Regenerate clean barrel export index.ts
    const entries = await fs.readdir(GENERATED_DESIGNS_DIR);
    const componentFiles = entries
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => f.replace(/\.tsx$/, ""))
      .sort();
    const barrelContent =
      componentFiles.map((name) => `export { ${name} } from "./${name}";`).join("\n") + "\n";
    await fs.writeFile(path.join(GENERATED_DESIGNS_DIR, "index.ts"), barrelContent, "utf-8");

    const relFilePath = path.relative(WORKSPACE_ROOT, targetFile);
    const relBarrelPath = path.relative(WORKSPACE_ROOT, path.join(GENERATED_DESIGNS_DIR, "index.ts"));

    // Update persisted design document metadata if it has a valid id
    const safeId = sanitizeDocId(doc.id);
    if (safeId) {
      await ensureDesignsDir();
      const updatedDoc: DesignDocument = {
        ...doc,
        id: safeId,
        implementedPath: relFilePath,
        updatedAt: new Date().toISOString(),
      };
      await fs.writeFile(path.join(DESIGNS_DIR, `${safeId}.json`), JSON.stringify(updatedDoc, null, 2), "utf-8");
    }

    return res.json({
      success: true,
      componentName,
      filePath: relFilePath,
      barrelPath: relBarrelPath,
      tsxCode: compiled,
    });
  } catch (err: any) {
    console.error("[design/implement] failed:", err);
    return res.status(500).json({
      error: err?.message || "Failed to implement GUI component into project.",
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
Given a target DesignNode JSON subtree and current DesignVariables, apply the user's editing instruction with exceptional aesthetic taste and architectural discipline.
Return JSON with:
{
  "explanation": "1 concise sentence describing what changed",
  "updatedVariables": optional partial DesignVariables override if theme/colors/radius changed globally (e.g. switching to dark mode or changing primary color),
  "updatedNode": updated DesignNode JSON (preserve existing node "id" on untouched or updated elements; generate fresh short ids for newly added children)
}
Design Rules:
- Keep valid Auto Layout properties (layoutMode, layoutWrap, padding, itemSpacing), semantic tokenRef bindings, contrast, VECTOR svgPath icons, strokeSides dividers, and typography hierarchy.
- Zero-Pill Discipline: Never wrap static metadata or tags in pill boxes or capsules. Use clean unboxed text with typographic dot separators (·).
- Color & Contrast: Use "text" for headings/values, "textMuted" for secondary descriptions, and "primaryText" on "primary" fills.
- Realism: Ensure all text copy is domain-authentic, realistic, and purposeful—never use placeholder text.`;

    const userPrompt = `Instruction: "${instruction}"
Editing Scope: ${isRoot ? "Entire Canvas Frame" : `Selected Node ("${targetNode.name}" / ${targetNode.type})`}
Current Variables: ${JSON.stringify(vars)}
Target Node JSON:
${JSON.stringify(targetNode)}`;

    const precomputed = req.body?.precomputedDesignJson;
    let parsed: any;
    if (precomputed !== undefined && precomputed !== null && precomputed !== "") {
      parsed = typeof precomputed === "string" ? extractJsonObject(precomputed) : precomputed;
    } else {
      try {
        parsed = await runStructuredJsonModel(editSystemPrompt, userPrompt, model);
      } catch (modelErr: any) {
        if (modelErr instanceof AgentRouterError && modelErr.wafBlocked) {
          return res.status(200).json({
            error: modelErr.message,
            wafBlocked: true,
            promptSpec: {
              systemInstruction: editSystemPrompt,
              userPrompt,
              model,
            },
          });
        }
        throw modelErr;
      }
    }
    const mergedVars: DesignVariables = {
      ...vars,
      ...(parsed?.updatedVariables && typeof parsed.updatedVariables === "object"
        ? parsed.updatedVariables
        : {}),
    };

    const requestedViewport = req.body?.viewport as DesignViewport | undefined;
    const inferredVp: DesignViewport =
      requestedViewport === "mobile" || requestedViewport === "tablet" || requestedViewport === "desktop"
        ? requestedViewport
        : targetNode.width <= 440 && isRoot
          ? "mobile"
          : targetNode.width <= 820 && isRoot
            ? "tablet"
            : "desktop";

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
                minHeight: targetNode.minHeight || targetNode.height,
                layoutSizingHorizontal: "FIXED",
                layoutSizingVertical: "HUG",
              }
            : {}),
        },
        mergedVars,
        isRoot
      ),
      mergedVars
    );

    const validatedNode = repairAndValidateFigmaTree(normalizedNode, mergedVars, inferredVp, isRoot);

    return res.json({
      success: true,
      explanation: String(parsed?.explanation || "Updated design selection.").trim(),
      updatedVariables: parsed?.updatedVariables ? mergedVars : undefined,
      updatedNode: validatedNode,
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
