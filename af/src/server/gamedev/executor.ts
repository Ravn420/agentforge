import crypto from "crypto";
import type { GameDevActionResult, GameDevConnectorSpec } from "../../shared/gameDevTypes";
import { getGameDevConnector } from "./registry";
import {
  assertSafeId,
  assertSafeSlug,
  formatHttpError,
  getConnectorCredentials,
  getGooglePlayAccessToken,
  parseJsonObject,
  safeFetchBinary,
  safeFetchText,
  signAppStoreConnectJwt,
  validateEndpointUrl,
} from "./security";
import {
  analyzeNarrativeScript,
  buildAudioLoopPlan,
  generateGameCiWorkflow,
  simulateEconomyBalance,
  validateSkeletonJson,
  validateTileMapJson,
} from "./handlers/localTools";

const enc = encodeURIComponent;

function okRes(
  connectorId: string,
  actionId: string,
  start: number,
  data: unknown,
  upstreamStatus?: number
): GameDevActionResult {
  return { ok: true, connectorId, actionId, upstreamStatus, durationMs: Date.now() - start, data };
}

function fromHttp(
  label: string,
  connectorId: string,
  actionId: string,
  start: number,
  res: { ok: boolean; status: number; data: unknown; rawText: string }
): GameDevActionResult {
  return res.ok
    ? okRes(connectorId, actionId, start, res.data, res.status)
    : {
        ok: false,
        connectorId,
        actionId,
        upstreamStatus: res.status,
        durationMs: Date.now() - start,
        error: formatHttpError(label, res.status, res.data, res.rawText),
      };
}

function requireField(creds: Record<string, string>, key: string, label: string): string {
  const val = String(creds[key] || "").trim();
  if (!val) throw new Error(`${label} is required. Configure it in Settings first.`);
  return val;
}

async function runMcpBridgeAction(
  spec: GameDevConnectorSpec,
  creds: Record<string, string>,
  actionId: string,
  args: Record<string, unknown>,
  start: number
): Promise<GameDevActionResult> {
  const bridgeUrl = validateEndpointUrl(
    requireField(creds, "bridgeUrl", `${spec.name} Bridge URL`),
    `${spec.name} Bridge URL`,
    true
  );
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (creds.bridgeToken) headers.Authorization = `Bearer ${creds.bridgeToken}`;
  const body =
    actionId === "mcp.listTools"
      ? { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
      : {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: assertSafeId(args.toolName, "Tool Name"),
            arguments: parseJsonObject(args.arguments, "Arguments JSON"),
          },
        };
  const res = await safeFetchText(bridgeUrl, { method: "POST", headers, body: JSON.stringify(body) });
  return fromHttp(spec.name, spec.id, actionId, start, res);
}

export async function executeGameDevAction(
  connectorId: string,
  actionId: string,
  args: Record<string, unknown> = {},
  options: { approved?: boolean } = {}
): Promise<GameDevActionResult> {
  const start = Date.now();
  const spec = getGameDevConnector(connectorId);
  if (!spec) {
    return {
      ok: false,
      connectorId,
      actionId,
      durationMs: Date.now() - start,
      error: `Unknown game-dev connector: ${connectorId}`,
    };
  }
  const actionDef = spec.actions.find((a) => a.id === actionId);
  if (!actionDef) {
    return {
      ok: false,
      connectorId: spec.id,
      actionId,
      durationMs: Date.now() - start,
      error: `Unknown action "${actionId}" on connector "${spec.name}".`,
    };
  }
  if (actionDef.requiresApproval && !options.approved) {
    return {
      ok: false,
      connectorId: spec.id,
      actionId,
      durationMs: Date.now() - start,
      error: `"${actionDef.name}" modifies external state or consumes credits and requires explicit confirmation.`,
    };
  }

  const creds = getConnectorCredentials(spec);

  try {
    // MCP bridges share unified JSON-RPC handler
    if (spec.architecture === "mcp_bridge") {
      return await runMcpBridgeAction(spec, creds, actionId, args, start);
    }

    switch (spec.id) {
      /* ---------- LOCAL VALIDATORS / SIMULATORS ---------- */
      case "machinations":
        return okRes(spec.id, actionId, start, simulateEconomyBalance(args));
      case "ldtk_tiled":
        return okRes(spec.id, actionId, start, validateTileMapJson(args.mapJson));
      case "ink_twine":
        return okRes(
          spec.id,
          actionId,
          start,
          analyzeNarrativeScript(String(args.script || ""), String(args.format || "auto"))
        );
      case "spine_rive":
        return okRes(spec.id, actionId, start, validateSkeletonJson(args.skeletonJson));
      case "gameci":
        return okRes(spec.id, actionId, start, generateGameCiWorkflow(args));
      case "suno_udio":
        return okRes(spec.id, actionId, start, buildAudioLoopPlan(args));

      /* ---------- POLY HAVEN (OPEN CC0 PUBLIC REST) ---------- */
      case "polyhaven": {
        if (actionId === "assets.list") {
          const type = ["models", "textures", "hdris", "all"].includes(String(args.type || "models"))
            ? String(args.type || "models")
            : "models";
          const cat = String(args.category || "").trim();
          const qs = new URLSearchParams({ t: type });
          if (cat) qs.set("c", cat);
          const res = await safeFetchText(`https://api.polyhaven.com/assets?${qs.toString()}`);
          if (!res.ok) return fromHttp("Poly Haven", spec.id, actionId, start, res);
          if (!res.data || typeof res.data !== "object" || Array.isArray(res.data)) {
            return {
              ok: false,
              connectorId: spec.id,
              actionId,
              upstreamStatus: res.status,
              durationMs: Date.now() - start,
              error: "Poly Haven returned an unexpectedly large or non-JSON response. Try filtering by category.",
            };
          }
          const obj = res.data as Record<string, unknown>;
          const limit = Math.max(1, Math.min(100, Number(args.limit || 20) || 20));
          const entries = Object.entries(obj).slice(0, limit).map(([id, meta]) => ({ id, ...(meta as object) }));
          return okRes(spec.id, actionId, start, { totalAvailable: Object.keys(obj).length, items: entries }, res.status);
        }
        if (actionId === "assets.info") {
          const assetId = assertSafeSlug(args.assetId, "Asset ID");
          return fromHttp("Poly Haven", spec.id, actionId, start, await safeFetchText(`https://api.polyhaven.com/info/${enc(assetId)}`));
        }
        if (actionId === "assets.files") {
          const assetId = assertSafeSlug(args.assetId, "Asset ID");
          return fromHttp("Poly Haven", spec.id, actionId, start, await safeFetchText(`https://api.polyhaven.com/files/${enc(assetId)}`));
        }
        if (actionId === "categories.list") {
          const type = ["models", "textures", "hdris"].includes(String(args.type || "models"))
            ? String(args.type || "models")
            : "models";
          return fromHttp("Poly Haven", spec.id, actionId, start, await safeFetchText(`https://api.polyhaven.com/categories/${enc(type)}`));
        }
        break;
      }

      /* ---------- HACKNPLAN ---------- */
      case "hacknplan": {
        const key = requireField(creds, "apiKey", "API Key");
        const headers = { Authorization: `ApiKey ${key}`, "Content-Type": "application/json" };
        if (actionId === "projects.list") {
          return fromHttp("HacknPlan", spec.id, actionId, start, await safeFetchText("https://api.hacknplan.com/v0/projects", { headers }));
        }
        const pid = Number(args.projectId);
        if (!Number.isFinite(pid) || pid <= 0) throw new Error("Valid numeric Project ID is required.");
        if (actionId === "boards.list") {
          return fromHttp("HacknPlan", spec.id, actionId, start, await safeFetchText(`https://api.hacknplan.com/v0/projects/${pid}/boards`, { headers }));
        }
        if (actionId === "workitems.list") {
          const qs = args.boardId ? `?boardId=${Number(args.boardId) || 0}` : "";
          return fromHttp("HacknPlan", spec.id, actionId, start, await safeFetchText(`https://api.hacknplan.com/v0/projects/${pid}/workitems${qs}`, { headers }));
        }
        if (actionId === "workitems.create") {
          const title = String(args.title || "").trim();
          if (!title) throw new Error("Title is required.");
          return fromHttp(
            "HacknPlan",
            spec.id,
            actionId,
            start,
            await safeFetchText(`https://api.hacknplan.com/v0/projects/${pid}/workitems`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                title,
                description: String(args.description || ""),
                categoryId: Math.max(1, Number(args.categoryId || 1) || 1),
                estimatedCost: 1,
                importanceLevelId: 2,
              }),
            })
          );
        }
        if (actionId === "design.list") {
          return fromHttp("HacknPlan", spec.id, actionId, start, await safeFetchText(`https://api.hacknplan.com/v0/projects/${pid}/designelements`, { headers }));
        }
        break;
      }

      /* ---------- MIRO ---------- */
      case "miro": {
        const token = requireField(creds, "accessToken", "Access Token");
        const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
        if (actionId === "boards.list") {
          return fromHttp("Miro", spec.id, actionId, start, await safeFetchText("https://api.miro.com/v2/boards", { headers }));
        }
        const boardId = assertSafeId(args.boardId, "Board ID");
        if (actionId === "items.list") {
          return fromHttp("Miro", spec.id, actionId, start, await safeFetchText(`https://api.miro.com/v2/boards/${enc(boardId)}/items`, { headers }));
        }
        if (actionId === "sticky.create") {
          return fromHttp(
            "Miro",
            spec.id,
            actionId,
            start,
            await safeFetchText(`https://api.miro.com/v2/boards/${enc(boardId)}/sticky_notes`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                data: { content: String(args.content || "").trim(), shape: "square" },
                style: { fillColor: String(args.color || "light_yellow") },
              }),
            })
          );
        }
        break;
      }

      /* ---------- MESHY ---------- */
      case "meshy": {
        const key = requireField(creds, "apiKey", "API Key");
        const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
        if (actionId === "tasks.list") {
          return fromHttp("Meshy", spec.id, actionId, start, await safeFetchText("https://api.meshy.ai/openapi/v2/text-to-3d", { headers }));
        }
        if (actionId === "tasks.get") {
          const taskId = assertSafeSlug(args.taskId, "Task ID");
          return fromHttp("Meshy", spec.id, actionId, start, await safeFetchText(`https://api.meshy.ai/openapi/v2/text-to-3d/${enc(taskId)}`, { headers }));
        }
        if (actionId === "textTo3d.create") {
          const prompt = String(args.prompt || "").trim();
          if (!prompt) throw new Error("3D Prompt is required.");
          return fromHttp(
            "Meshy",
            spec.id,
            actionId,
            start,
            await safeFetchText("https://api.meshy.ai/openapi/v2/text-to-3d", {
              method: "POST",
              headers,
              body: JSON.stringify({ mode: "preview", prompt, art_style: String(args.artStyle || "realistic") }),
            })
          );
        }
        break;
      }

      /* ---------- TRIPO ---------- */
      case "tripo": {
        const key = requireField(creds, "apiKey", "API Key");
        const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
        if (actionId === "balance.get") {
          return fromHttp("Tripo", spec.id, actionId, start, await safeFetchText("https://api.tripo3d.ai/v2/openapi/user/balance", { headers }));
        }
        if (actionId === "tasks.get") {
          const taskId = assertSafeSlug(args.taskId, "Task ID");
          return fromHttp("Tripo", spec.id, actionId, start, await safeFetchText(`https://api.tripo3d.ai/v2/openapi/task/${enc(taskId)}`, { headers }));
        }
        if (actionId === "textTo3d.create") {
          const prompt = String(args.prompt || "").trim();
          if (!prompt) throw new Error("3D Prompt is required.");
          return fromHttp(
            "Tripo",
            spec.id,
            actionId,
            start,
            await safeFetchText("https://api.tripo3d.ai/v2/openapi/task", {
              method: "POST",
              headers,
              body: JSON.stringify({ type: "text_to_model", prompt }),
            })
          );
        }
        break;
      }

      /* ---------- SKETCHFAB ---------- */
      case "sketchfab": {
        const token = requireField(creds, "apiToken", "API Token");
        const headers = { Authorization: `Token ${token}` };
        if (actionId === "me.get") {
          return fromHttp("Sketchfab", spec.id, actionId, start, await safeFetchText("https://api.sketchfab.com/v3/me", { headers }));
        }
        if (actionId === "models.search") {
          const q = encodeURIComponent(String(args.query || "").trim());
          const dl = String(args.downloadable || "true") === "true" ? "&downloadable=true" : "";
          return fromHttp("Sketchfab", spec.id, actionId, start, await safeFetchText(`https://api.sketchfab.com/v3/search?type=models&q=${q}${dl}`, { headers }));
        }
        if (actionId === "models.download") {
          const uid = assertSafeSlug(args.uid, "Model UID");
          return fromHttp("Sketchfab", spec.id, actionId, start, await safeFetchText(`https://api.sketchfab.com/v3/models/${enc(uid)}/download`, { headers }));
        }
        break;
      }

      /* ---------- SCENARIO ---------- */
      case "scenario": {
        const apiKey = requireField(creds, "apiKey", "API Key");
        const apiSecret = requireField(creds, "apiSecret", "API Secret");
        const auth = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;
        const headers = { Authorization: auth, "Content-Type": "application/json" };
        if (actionId === "models.list") {
          return fromHttp("Scenario", spec.id, actionId, start, await safeFetchText("https://api.cloud.scenario.com/v1/models", { headers }));
        }
        const modelId = assertSafeSlug(args.modelId, "Model ID");
        if (actionId === "inferences.get") {
          const infId = assertSafeSlug(args.inferenceId, "Inference ID");
          return fromHttp("Scenario", spec.id, actionId, start, await safeFetchText(`https://api.cloud.scenario.com/v1/models/${enc(modelId)}/inferences/${enc(infId)}`, { headers }));
        }
        if (actionId === "inferences.create") {
          const prompt = String(args.prompt || "").trim();
          const numSamples = Math.max(1, Math.min(4, Number(args.numSamples || 1) || 1));
          return fromHttp(
            "Scenario",
            spec.id,
            actionId,
            start,
            await safeFetchText(`https://api.cloud.scenario.com/v1/models/${enc(modelId)}/inferences`, {
              method: "POST",
              headers,
              body: JSON.stringify({ parameters: { prompt, numSamples } }),
            })
          );
        }
        break;
      }

      /* ---------- LAYER.AI ---------- */
      case "layer_ai": {
        const key = requireField(creds, "apiKey", "API Key");
        const endpoint = validateEndpointUrl(
          creds.endpointUrl || "https://api.app.layer.ai/graphql",
          "Layer.ai Endpoint",
          false
        );
        const query =
          actionId === "me.check" ? "{ viewer { id email } }" : String(args.query || "").trim();
        return fromHttp(
          "Layer.ai",
          spec.id,
          actionId,
          start,
          await safeFetchText(endpoint, {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ query }),
          })
        );
      }

      /* ---------- CROWDIN ---------- */
      case "crowdin": {
        const token = requireField(creds, "apiToken", "Personal Access Token");
        const headers = { Authorization: `Bearer ${token}` };
        if (actionId === "projects.list") {
          return fromHttp("Crowdin", spec.id, actionId, start, await safeFetchText("https://api.crowdin.com/api/v2/projects", { headers }));
        }
        const pid = Number(args.projectId);
        if (!Number.isFinite(pid) || pid <= 0) throw new Error("Valid numeric Project ID is required.");
        if (actionId === "progress.get") {
          return fromHttp("Crowdin", spec.id, actionId, start, await safeFetchText(`https://api.crowdin.com/api/v2/projects/${pid}/languages/progress`, { headers }));
        }
        if (actionId === "strings.list") {
          const limit = Math.max(1, Math.min(100, Number(args.limit || 25) || 25));
          return fromHttp("Crowdin", spec.id, actionId, start, await safeFetchText(`https://api.crowdin.com/api/v2/projects/${pid}/strings?limit=${limit}`, { headers }));
        }
        break;
      }

      /* ---------- LOKALISE ---------- */
      case "lokalise": {
        const token = requireField(creds, "apiToken", "API Token");
        const headers = { "X-Api-Token": token };
        if (actionId === "projects.list") {
          return fromHttp("Lokalise", spec.id, actionId, start, await safeFetchText("https://api.lokalise.com/api2/projects", { headers }));
        }
        const pid = assertSafeId(args.projectId, "Project ID");
        if (actionId === "languages.list") {
          return fromHttp("Lokalise", spec.id, actionId, start, await safeFetchText(`https://api.lokalise.com/api2/projects/${enc(pid)}/languages`, { headers }));
        }
        if (actionId === "keys.list") {
          return fromHttp("Lokalise", spec.id, actionId, start, await safeFetchText(`https://api.lokalise.com/api2/projects/${enc(pid)}/keys`, { headers }));
        }
        break;
      }

      /* ---------- ELEVENLABS (VOICE + SFX WITH REAL AUDIO PREVIEW) ---------- */
      case "elevenlabs": {
        const key = requireField(creds, "apiKey", "API Key");
        if (actionId === "voices.list") {
          return fromHttp("ElevenLabs", spec.id, actionId, start, await safeFetchText("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": key } }));
        }
        if (actionId === "subscription.get") {
          return fromHttp("ElevenLabs", spec.id, actionId, start, await safeFetchText("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": key } }));
        }
        if (actionId === "tts.generate") {
          const voiceId = assertSafeSlug(args.voiceId, "Voice ID");
          const text = String(args.text || "").trim();
          if (!text) throw new Error("Dialogue text is required.");
          const bin = await safeFetchBinary(`https://api.elevenlabs.io/v1/text-to-speech/${enc(voiceId)}`, {
            method: "POST",
            headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
            body: JSON.stringify({ text, model_id: String(args.modelId || "eleven_multilingual_v2") }),
          });
          if (!bin.ok) {
            return { ok: false, connectorId: spec.id, actionId, upstreamStatus: bin.status, durationMs: Date.now() - start, error: `ElevenLabs HTTP ${bin.status}: ${bin.errorText}` };
          }
          return { ok: true, connectorId: spec.id, actionId, upstreamStatus: bin.status, durationMs: Date.now() - start, audioBase64: bin.base64, audioMime: bin.mime, data: { voiceId, characters: text.length, mime: bin.mime } };
        }
        if (actionId === "sfx.generate") {
          const text = String(args.text || "").trim();
          if (!text) throw new Error("SFX description is required.");
          const duration = Math.max(0.5, Math.min(12, Number(args.durationSeconds || 3) || 3));
          const bin = await safeFetchBinary("https://api.elevenlabs.io/v1/sound-generation", {
            method: "POST",
            headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
            body: JSON.stringify({ text, duration_seconds: duration }),
          });
          if (!bin.ok) {
            return { ok: false, connectorId: spec.id, actionId, upstreamStatus: bin.status, durationMs: Date.now() - start, error: `ElevenLabs SFX HTTP ${bin.status}: ${bin.errorText}` };
          }
          return { ok: true, connectorId: spec.id, actionId, upstreamStatus: bin.status, durationMs: Date.now() - start, audioBase64: bin.base64, audioMime: bin.mime, data: { durationSeconds: duration, mime: bin.mime } };
        }
        break;
      }

      /* ---------- FMOD & WWISE (WAAPI) ---------- */
      case "fmod_wwise": {
        const waapiUrl = validateEndpointUrl(requireField(creds, "waapiUrl", "WAAPI HTTP URL"), "WAAPI HTTP URL", true);
        const uri = actionId === "waapi.info" ? "ak.wwise.core.getInfo" : assertSafeId(args.uri, "WAAPI URI");
        const wArgs = actionId === "waapi.info" ? {} : parseJsonObject(args.args, "Args JSON");
        return fromHttp(
          "Wwise WAAPI",
          spec.id,
          actionId,
          start,
          await safeFetchText(waapiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uri, args: wArgs, options: {} }),
          })
        );
      }

      /* ---------- PLAYFAB ---------- */
      case "playfab": {
        const titleId = assertSafeSlug(requireField(creds, "titleId", "Title ID"), "Title ID");
        const secretKey = requireField(creds, "secretKey", "Developer Secret Key");
        const headers = { "X-SecretKey": secretKey, "Content-Type": "application/json" };
        const base = `https://${enc(titleId)}.playfabapi.com`;
        if (actionId === "titleData.get") {
          return fromHttp("PlayFab", spec.id, actionId, start, await safeFetchText(`${base}/Server/GetTitleData`, { method: "POST", headers, body: "{}" }));
        }
        if (actionId === "titleData.set") {
          return fromHttp("PlayFab", spec.id, actionId, start, await safeFetchText(`${base}/Server/SetTitleData`, { method: "POST", headers, body: JSON.stringify({ Key: assertSafeId(args.key, "Key"), Value: String(args.value ?? "") }) }));
        }
        if (actionId === "leaderboard.get") {
          return fromHttp("PlayFab", spec.id, actionId, start, await safeFetchText(`${base}/Server/GetLeaderboard`, { method: "POST", headers, body: JSON.stringify({ StatisticName: assertSafeId(args.statisticName, "Statistic Name"), MaxResultsCount: Math.max(1, Math.min(100, Number(args.maxResults || 20) || 20)) }) }));
        }
        if (actionId === "player.get") {
          return fromHttp("PlayFab", spec.id, actionId, start, await safeFetchText(`${base}/Server/GetPlayerProfile`, { method: "POST", headers, body: JSON.stringify({ PlayFabId: assertSafeSlug(args.playFabId, "PlayFab ID") }) }));
        }
        if (actionId === "cloudscript.exec") {
          return fromHttp("PlayFab", spec.id, actionId, start, await safeFetchText(`${base}/Server/ExecuteCloudScript`, { method: "POST", headers, body: JSON.stringify({ PlayFabId: assertSafeSlug(args.playFabId, "PlayFab ID"), FunctionName: assertSafeSlug(args.functionName, "Function Name"), FunctionParameter: parseJsonObject(args.functionParameter, "Parameter JSON") }) }));
        }
        break;
      }

      /* ---------- EPIC ONLINE SERVICES (REAL OAUTH2 CLIENT CREDENTIALS) ---------- */
      case "eos": {
        const deploymentId = assertSafeSlug(requireField(creds, "deploymentId", "Deployment ID"), "Deployment ID");
        const clientId = requireField(creds, "clientId", "Client ID");
        const clientSecret = requireField(creds, "clientSecret", "Client Secret");
        const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
        const tokenRes = await safeFetchText("https://api.epicgames.dev/auth/v1/oauth/token", {
          method: "POST",
          headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "client_credentials", deployment_id: deploymentId }).toString(),
        });
        if (!tokenRes.ok) return fromHttp("Epic Online Services", spec.id, actionId, start, tokenRes);
        const tokenObj = tokenRes.data as Record<string, unknown>;
        const accessToken = String(tokenObj?.access_token || "");
        if (actionId === "auth.verify") {
          return okRes(spec.id, actionId, start, { authenticated: Boolean(accessToken), deploymentId, expiresIn: tokenObj?.expires_in, scope: tokenObj?.scope }, tokenRes.status);
        }
        if (actionId === "sanctions.query") {
          const puid = assertSafeSlug(args.productUserId, "Product User ID");
          return fromHttp("EOS Sanctions", spec.id, actionId, start, await safeFetchText(`https://api.epicgames.dev/sanctions/v1/${enc(deploymentId)}/sanctions/${enc(puid)}`, { headers: { Authorization: `Bearer ${accessToken}` } }));
        }
        break;
      }

      /* ---------- NAKAMA ---------- */
      case "nakama": {
        const serverUrl = validateEndpointUrl(requireField(creds, "serverUrl", "Nakama Server URL"), "Nakama Server URL", true);
        const httpKey = requireField(creds, "httpKey", "HTTP Key");
        if (actionId === "health.check") {
          return fromHttp("Nakama", spec.id, actionId, start, await safeFetchText(`${serverUrl}/healthcheck`));
        }
        if (actionId === "rpc.call") {
          const rpcId = assertSafeSlug(args.rpcId, "RPC ID");
          const payload = parseJsonObject(args.payload, "Payload JSON");
          return fromHttp("Nakama", spec.id, actionId, start, await safeFetchText(`${serverUrl}/v2/rpc/${enc(rpcId)}?http_key=${enc(httpKey)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(JSON.stringify(payload)) }));
        }
        break;
      }

      /* ---------- PHOTON WEBHOOK CONTRACT ---------- */
      case "photon": {
        const appId = requireField(creds, "appId", "Photon App ID");
        const cb = String(args.callbackBaseUrl || "https://api.yourgame.com/photon").replace(/\/+$/, "");
        return okRes(spec.id, actionId, start, {
          appId,
          region: creds.region || "us",
          webhooks: {
            BaseUrl: cb,
            PathCreate: "room/create",
            PathClose: "room/close",
            PathJoin: "room/join",
            PathLeave: "room/leave",
            PathEvent: "room/event",
            PathGameProperties: "room/properties",
            CustomAuth: `${cb}/auth`,
          },
        });
      }

      /* ---------- CODEMAGIC ---------- */
      case "codemagic": {
        const token = requireField(creds, "apiToken", "API Token");
        const headers = { "x-auth-token": token, "Content-Type": "application/json" };
        if (actionId === "apps.list") {
          return fromHttp("Codemagic", spec.id, actionId, start, await safeFetchText("https://api.codemagic.io/apps", { headers }));
        }
        if (actionId === "builds.list") {
          const qs = args.appId ? `?appId=${enc(assertSafeSlug(args.appId, "App ID"))}` : "";
          return fromHttp("Codemagic", spec.id, actionId, start, await safeFetchText(`https://api.codemagic.io/builds${qs}`, { headers }));
        }
        if (actionId === "builds.start") {
          return fromHttp("Codemagic", spec.id, actionId, start, await safeFetchText("https://api.codemagic.io/builds", { method: "POST", headers, body: JSON.stringify({ appId: assertSafeSlug(args.appId, "App ID"), workflowId: assertSafeSlug(args.workflowId, "Workflow ID"), branch: String(args.branch || "main") }) }));
        }
        if (actionId === "builds.cancel") {
          const bid = assertSafeSlug(args.buildId, "Build ID");
          return fromHttp("Codemagic", spec.id, actionId, start, await safeFetchText(`https://api.codemagic.io/builds/${enc(bid)}/cancel`, { method: "POST", headers }));
        }
        break;
      }

      /* ---------- BACKTRACE ---------- */
      case "backtrace": {
        const endpoint = validateEndpointUrl(requireField(creds, "endpointUrl", "Backtrace Universe URL"), "Backtrace Universe URL", false);
        const project = assertSafeSlug(requireField(creds, "project", "Project Name"), "Project Name");
        const token = requireField(creds, "apiToken", "Query Token");
        const limit = Math.max(1, Math.min(100, Number(args.limit || 20) || 20));
        return fromHttp(
          "Backtrace",
          spec.id,
          actionId,
          start,
          await safeFetchText(`${endpoint}/api/post?universe=${enc(project)}&token=${enc(token)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: `select timestamp,fingerprint,classifiers from * limit ${limit}` }),
          })
        );
      }

      /* ---------- BUGSPLAT ---------- */
      case "bugsplat": {
        const database = assertSafeSlug(requireField(creds, "database", "Database Name"), "Database Name");
        const clientId = requireField(creds, "clientId", "Client ID");
        const clientSecret = requireField(creds, "clientSecret", "Client Secret");
        const tokRes = await safeFetchText("https://app.bugsplat.com/oauth2/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }).toString(),
        });
        if (!tokRes.ok) return fromHttp("BugSplat Auth", spec.id, actionId, start, tokRes);
        const token = String((tokRes.data as Record<string, unknown>)?.access_token || "");
        const limit = Math.max(1, Math.min(100, Number(args.limit || 15) || 15));
        return fromHttp("BugSplat", spec.id, actionId, start, await safeFetchText(`https://app.bugsplat.com/api/crashes/table-data?database=${enc(database)}&pageSize=${limit}`, { headers: { Authorization: `Bearer ${token}` } }));
      }

      /* ---------- STEAMWORKS ---------- */
      case "steamworks": {
        const appIdRaw = String(args.appId || creds.appId || "").trim();
        if (!/^\d{1,12}$/.test(appIdRaw)) throw new Error("Numeric Steam App ID is required (e.g. 480).");
        if (actionId === "players.current") {
          return fromHttp("Steamworks", spec.id, actionId, start, await safeFetchText(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${appIdRaw}`));
        }
        if (actionId === "reviews.get") {
          const limit = Math.max(1, Math.min(50, Number(args.limit || 10) || 10));
          return fromHttp("Steam Store", spec.id, actionId, start, await safeFetchText(`https://store.steampowered.com/appreviews/${appIdRaw}?json=1&num_per_page=${limit}`));
        }
        if (actionId === "achievements.global") {
          return fromHttp("Steamworks", spec.id, actionId, start, await safeFetchText(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appIdRaw}`));
        }
        if (actionId === "news.get") {
          return fromHttp("Steamworks", spec.id, actionId, start, await safeFetchText(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${appIdRaw}&count=10`));
        }
        if (actionId === "schema.get") {
          const key = requireField(creds, "publisherKey", "Publisher Web API Key");
          return fromHttp("Steamworks", spec.id, actionId, start, await safeFetchText(`https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${enc(key)}&appid=${appIdRaw}`));
        }
        break;
      }

      /* ---------- ITCH.IO ---------- */
      case "itch_io": {
        const key = requireField(creds, "apiKey", "API Key");
        if (actionId === "me.get") {
          return fromHttp("Itch.io", spec.id, actionId, start, await safeFetchText(`https://itch.io/api/1/${enc(key)}/me`));
        }
        if (actionId === "games.list") {
          return fromHttp("Itch.io", spec.id, actionId, start, await safeFetchText(`https://itch.io/api/1/${enc(key)}/my-games`));
        }
        if (actionId === "uploads.list") {
          const gid = Number(args.gameId);
          if (!Number.isFinite(gid) || gid <= 0) throw new Error("Numeric Game ID is required.");
          return fromHttp("Itch.io", spec.id, actionId, start, await safeFetchText(`https://itch.io/api/1/${enc(key)}/game/${gid}/uploads`));
        }
        break;
      }

      /* ---------- GOOGLE PLAY (REAL RS256 SERVICE ACCOUNT JWT → OAUTH2) ---------- */
      case "google_play": {
        const pkg = assertSafeSlug(requireField(creds, "packageName", "Android Package Name"), "Package Name");
        const saJson = requireField(creds, "serviceAccountJson", "Service Account JSON Key");
        const accessToken = await getGooglePlayAccessToken(saJson);
        const headers = { Authorization: `Bearer ${accessToken}` };
        const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${enc(pkg)}`;
        if (actionId === "reviews.list") {
          return fromHttp("Google Play", spec.id, actionId, start, await safeFetchText(`${base}/reviews`, { headers }));
        }
        if (actionId === "inapp.list") {
          return fromHttp("Google Play", spec.id, actionId, start, await safeFetchText(`${base}/inappproducts`, { headers }));
        }
        if (actionId === "subscriptions.list") {
          return fromHttp("Google Play", spec.id, actionId, start, await safeFetchText(`${base}/subscriptions`, { headers }));
        }
        break;
      }

      /* ---------- APP STORE CONNECT (REAL ES256 .p8 JWT) ---------- */
      case "app_store_connect": {
        const jwt = signAppStoreConnectJwt({
          issuerId: requireField(creds, "issuerId", "Issuer ID"),
          keyId: requireField(creds, "keyId", "Key ID"),
          privateKeyPem: requireField(creds, "privateKeyPem", ".p8 Private Key (PEM)"),
        });
        const headers = { Authorization: `Bearer ${jwt}` };
        if (actionId === "apps.list") {
          return fromHttp("App Store Connect", spec.id, actionId, start, await safeFetchText("https://api.appstoreconnect.apple.com/v1/apps?limit=25", { headers }));
        }
        if (actionId === "builds.list") {
          const qs = args.appId ? `&filter[app]=${enc(assertSafeSlug(args.appId, "App ID"))}` : "";
          return fromHttp("App Store Connect", spec.id, actionId, start, await safeFetchText(`https://api.appstoreconnect.apple.com/v1/builds?limit=20${qs}`, { headers }));
        }
        if (actionId === "betaGroups.list") {
          return fromHttp("App Store Connect", spec.id, actionId, start, await safeFetchText("https://api.appstoreconnect.apple.com/v1/betaGroups?limit=25", { headers }));
        }
        break;
      }

      /* ---------- MOD.IO ---------- */
      case "mod_io": {
        const gameId = Number(requireField(creds, "gameId", "Game ID"));
        if (!Number.isFinite(gameId) || gameId <= 0) throw new Error("Numeric Mod.io Game ID is required.");
        const token = requireField(creds, "accessToken", "Access Token");
        const headers = { Authorization: `Bearer ${token}` };
        if (actionId === "mods.list") {
          const qs = args.query ? `?q=${enc(String(args.query).trim())}` : "";
          return fromHttp("Mod.io", spec.id, actionId, start, await safeFetchText(`https://api.mod.io/v1/games/${gameId}/mods${qs}`, { headers }));
        }
        if (actionId === "mods.files") {
          const modId = Number(args.modId);
          if (!Number.isFinite(modId) || modId <= 0) throw new Error("Numeric Mod ID is required.");
          return fromHttp("Mod.io", spec.id, actionId, start, await safeFetchText(`https://api.mod.io/v1/games/${gameId}/mods/${modId}/files`, { headers }));
        }
        break;
      }

      /* ---------- CURSEFORGE ---------- */
      case "curseforge": {
        const gameId = Number(requireField(creds, "gameId", "Game ID"));
        if (!Number.isFinite(gameId) || gameId <= 0) throw new Error("Numeric CurseForge Game ID is required.");
        const key = requireField(creds, "apiKey", "API Key");
        const headers = { "x-api-key": key };
        if (actionId === "mods.search") {
          const q = args.query ? `&searchFilter=${enc(String(args.query).trim())}` : "";
          return fromHttp("CurseForge", spec.id, actionId, start, await safeFetchText(`https://api.curseforge.com/v1/mods/search?gameId=${gameId}&pageSize=20${q}`, { headers }));
        }
        if (actionId === "mods.get") {
          const modId = Number(args.modId);
          if (!Number.isFinite(modId) || modId <= 0) throw new Error("Numeric Mod ID is required.");
          return fromHttp("CurseForge", spec.id, actionId, start, await safeFetchText(`https://api.curseforge.com/v1/mods/${modId}`, { headers }));
        }
        break;
      }

      /* ---------- GAMEANALYTICS (REAL HMAC-SHA256 SIGNING) ---------- */
      case "gameanalytics": {
        const gameKey = assertSafeSlug(requireField(creds, "gameKey", "Game Key"), "Game Key");
        const secretKey = requireField(creds, "secretKey", "Secret Key");
        const sign = (body: string) => crypto.createHmac("sha256", secretKey).update(body).digest("base64");
        if (actionId === "init.check") {
          const body = JSON.stringify({ platform: "windows", os_version: "windows 10", sdk_version: "rest api v2" });
          return fromHttp("GameAnalytics", spec.id, actionId, start, await safeFetchText(`https://api.gameanalytics.com/v2/${enc(gameKey)}/init`, { method: "POST", headers: { Authorization: sign(body), "Content-Type": "application/json" }, body }));
        }
        if (actionId === "events.send") {
          const nowTs = Math.floor(Date.now() / 1000);
          const body = JSON.stringify([
            {
              device: "AgentForge",
              v: 2,
              user_id: assertSafeSlug(args.userId || "qa-agent-01", "User ID"),
              client_ts: nowTs,
              sdk_version: "rest api v2",
              os_version: "windows 10",
              manufacturer: "AgentForge",
              platform: "windows",
              session_id: crypto.randomUUID(),
              session_num: 1,
              category: "design",
              event_id: String(args.eventId || "QA:TestPing").trim(),
              value: Number(args.value ?? 1) || 1,
            },
          ]);
          return fromHttp("GameAnalytics", spec.id, actionId, start, await safeFetchText(`https://api.gameanalytics.com/v2/${enc(gameKey)}/events`, { method: "POST", headers: { Authorization: sign(body), "Content-Type": "application/json" }, body }));
        }
        break;
      }

      /* ---------- REVENUECAT ---------- */
      case "revenuecat": {
        const key = requireField(creds, "apiKey", "API Key");
        const headers = { Authorization: `Bearer ${key}` };
        if (actionId === "subscriber.get") {
          const uid = assertSafeSlug(args.appUserId, "App User ID");
          return fromHttp("RevenueCat", spec.id, actionId, start, await safeFetchText(`https://api.revenuecat.com/v1/subscribers/${enc(uid)}`, { headers }));
        }
        if (actionId === "offerings.get") {
          const uid = assertSafeSlug(args.appUserId, "App User ID");
          return fromHttp("RevenueCat", spec.id, actionId, start, await safeFetchText(`https://api.revenuecat.com/v1/subscribers/${enc(uid)}/offerings`, { headers }));
        }
        if (actionId === "metrics.overview") {
          const pid = assertSafeSlug(requireField(creds, "projectId", "Project ID"), "Project ID");
          return fromHttp("RevenueCat v2", spec.id, actionId, start, await safeFetchText(`https://api.revenuecat.com/v2/projects/${enc(pid)}/metrics/overview`, { headers }));
        }
        break;
      }
    }

    return {
      ok: false,
      connectorId: spec.id,
      actionId,
      durationMs: Date.now() - start,
      error: `Action handler not implemented for ${spec.id}:${actionId}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      connectorId: spec.id,
      actionId,
      durationMs: Date.now() - start,
      error: err?.name === "AbortError" ? `${spec.name} request timed out after 18s.` : err?.message || `${spec.name} action failed.`,
    };
  }
}
