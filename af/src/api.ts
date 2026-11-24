import type {
  DesignDocument,
  DesignKitId,
  DesignNode,
  DesignVariables,
  DesignViewport,
} from "./shared/figmaTypes";

export interface ChatMessage {
  role: string;
  content: string;
}

export interface BrainstormMessage {
  a: string;
  kind: string;
  text: string;
}

export interface BrainstormIdea {
  id?: string;
  title: string;
  desc?: string;
  mechanism?: string;
  advantage?: string;
  firstStep?: string;
  chained_task_eligible?: boolean;
  chainedRoadmap?: Array<{
    stepNumber?: number;
    action?: string;
    keyOutput?: string;
    potentialRisk?: string;
  }>;
  bucket?: "quick_wins" | "moonshots" | "unconventional" | "ai_first";
  bucketLabel?: string;
  impactScore?: number;
  effortScore?: number;
  costSpeedRating?: string;
  technique?: string;
  by?: string[];
}

export interface BrainstormBucket {
  id: "quick_wins" | "moonshots" | "unconventional" | "ai_first";
  label: string;
  description: string;
  ideas: BrainstormIdea[];
}

export interface ProblemPerspective {
  label: string;
  reframing: string;
}

export interface ValidationStep {
  task: string;
  timeframe: string;
  method: string;
}

export interface BrainstormEngineResult {
  topic: string;
  technique: string;
  model: string;
  unchained?: boolean;
  phase1_problemDeconstruction: {
    coreChallenge: string;
    perspectives: ProblemPerspective[];
    underlyingConstraints: string[];
    missingVariables: string[];
  };
  phase2_ideaGeneration: {
    buckets: BrainstormBucket[];
    totalIdeas: number;
  };
  phase3_matrix: {
    quadrants: {
      quickWinsCount: number;
      strategicBetsCount: number;
      fillInsCount: number;
      reconsiderCount: number;
    };
    summary: string;
  };
  phase4_convergence: {
    recommendedStartingPoint: {
      title: string;
      reason: string;
      ideaId?: string;
    };
    actionableNextSteps: ValidationStep[];
    probingQuestions: string[];
  };
  messages: BrainstormMessage[];
  ideas: BrainstormIdea[];
}

export interface TaskItem {
  id: string | number;
  emoji: string;
  name: string;
  when: string;
  status: string;
}

export interface ClawFile {
  name: string;
  size: string;
  source: string;
  isApk?: boolean;
  isBinary?: boolean;
  isArchive?: boolean;
}

/** Shared JSON HTTP helper. */
async function requestJson<T = any>(url: string, init?: RequestInit, fallbackMsg?: string): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    const detail = data?.error || data?.message;
    if (detail) {
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
    }
    if (fallbackMsg) {
      throw new Error(`${fallbackMsg} (HTTP ${res.status})`);
    }
    throw new Error(text ? `HTTP ${res.status}: ${text.slice(0, 300)}` : `HTTP ${res.status}`);
  }
  return data as T;
}

function jsonPost(body?: unknown): RequestInit {
  return body === undefined
    ? { method: "POST" }
    : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      };
}

/** Shared JSON helper with fallback object for background polling endpoints. */
async function safeJson<T>(url: string, fallback: T | ((err: any) => T), init?: RequestInit): Promise<T> {
  try {
    return await requestJson<T>(url, init);
  } catch (err) {
    return typeof fallback === "function" ? (fallback as (e: any) => T)(err) : fallback;
  }
}

function xhrRawUpload<T = any>(url: string, file: File, onProgress?: (percent: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error("Invalid server response"));
        }
      } else {
        reject(new Error(`Upload failed: ${xhr.statusText || `HTTP ${xhr.status}`}`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.send(file);
  });
}

export const api = {
  async reply(history: ChatMessage[], modelId?: string): Promise<string> {
    const data = await requestJson<{ reply?: string }>(
      "/api/chat/reply",
      jsonPost({ history, model: modelId }),
      "Request failed"
    );
    const text = typeof data?.reply === "string" ? data.reply.trim() : "";
    if (!text) throw new Error("The model returned an empty reply.");
    return text;
  },

  async generateResearchPlan(query: string): Promise<string[]> {
    const data = await requestJson<{ plan?: string[] }>("/api/research/plan", jsonPost({ query }));
    if (!Array.isArray(data.plan) || data.plan.length === 0) {
      throw new Error("Research planner did not return any steps.");
    }
    return data.plan;
  },

  startDeepResearch(params: { query: string; category?: string; search_provider?: string; max_rounds?: number }): Promise<any> {
    return requestJson("/api/research/start", jsonPost(params));
  },

  getResearchResult(id: string): Promise<any> {
    return requestJson(`/api/research/result-peek/${id}`, jsonPost());
  },

  async getResearchLibrary(search?: string, sort = "recent"): Promise<any[]> {
    const q = search ? `&search=${encodeURIComponent(search)}` : "";
    const data = await requestJson<{ research?: any[] }>(`/api/research/library?sort=${sort}${q}`);
    return data.research || [];
  },

  cancelResearch(id: string): Promise<any> {
    return requestJson(`/api/research/cancel/${id}`, jsonPost());
  },

  brainstorm(
    topic: string,
    options?: { technique?: string; model?: string; unchained?: boolean }
  ): Promise<BrainstormEngineResult> {
    return requestJson<BrainstormEngineResult>(
      "/api/brainstorm",
      jsonPost({
        topic,
        technique: options?.technique || "multi_lens",
        model: options?.model || "gemini-4-hydrogen",
        unchained: Boolean(options?.unchained),
      }),
      "Brainstorm failed"
    );
  },

  async getSelfImprovement(): Promise<{ version: string; patches: any[]; latest: any }> {
    return safeJson("/api/self-improvement/patches", { version: "v2.0.0", patches: [], latest: null });
  },

  authenticateConnector(
    name: string,
    active: boolean,
    authType?: string,
    credentials?: Record<string, string>
  ) {
    return requestJson("/api/connectors/auth", jsonPost({ name, active, authType, credentials }), `Failed to update ${name}`);
  },

  createTask(task: Omit<TaskItem, "id">): Promise<TaskItem> {
    return requestJson<TaskItem>("/api/tasks", jsonPost(task));
  },

  async deleteTask(id: string | number) {
    const data = await requestJson<{ id: string | number }>(`/api/tasks/${id}`, { method: "DELETE" });
    return data.id;
  },

  async scanSources(): Promise<ClawFile[]> {
    const data = await requestJson<ClawFile[]>("/api/claw/scan");
    return Array.isArray(data) ? data : [];
  },

  getClawFile(path: string): Promise<{ path: string; content: string }> {
    return requestJson(`/api/claw/file?path=${encodeURIComponent(path)}`);
  },

  uploadClawStream(
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<{ success: boolean; name: string; size: string; isApk?: boolean; summary?: string; message?: string }> {
    return xhrRawUpload(`/api/claw/upload-stream?filename=${encodeURIComponent(file.name)}`, file, onProgress);
  },

  analyzeGhidra(path: string): Promise<{ success: boolean; jobId: string }> {
    return requestJson("/api/claw/ghidra-analyze", jsonPost({ path }));
  },

  getGhidraStatus(jobId: string): Promise<{ id: string; status: string; progress: number; result?: string; error?: string }> {
    return requestJson(`/api/claw/ghidra-status/${jobId}`);
  },

  getEngineStatus(): Promise<any> {
    return safeJson("/api/engine/status", {
      cacheSize: 0,
      totalRequests: 0,
      cacheHits: 0,
      hitRate: "0%",
      rateLimitsHit: 0,
      proxyHealth: "Unavailable",
      proxyPool: [],
      error: true,
    });
  },

  rotateIdentity(): Promise<any> {
    return safeJson("/api/engine/rotate-identity", { success: false, message: "Could not hop identity" }, jsonPost());
  },

  addProxy(url: string): Promise<any> {
    return safeJson("/api/engine/proxies", (err) => ({ success: false, message: err?.message || "Could not add proxy" }), jsonPost({ url }));
  },

  getLlmProviders(): Promise<any[]> {
    return safeJson("/api/llm/providers", []);
  },

  testLlmProvider(providerId: string, apiKey: string): Promise<any> {
    return safeJson(
      "/api/llm/test-provider",
      (err) => ({ success: false, message: err?.message || "Failed to connect to provider API." }),
      jsonPost({ providerId, apiKey })
    );
  },

  getCopilotDeviceCode(): Promise<{
    userCode: string;
    rawUserCode?: string;
    deviceCode: string;
    verificationUri: string;
    expiresIn: number;
    interval?: number;
    message?: string;
  }> {
    return requestJson("/api/copilot/device-code", jsonPost());
  },

  verifyCopilotAuth(deviceCode?: string, token?: string): Promise<{
    success: boolean;
    connected: boolean;
    pending?: boolean;
    username: string;
    plan: string;
    modelCount: number;
    sampleModels: string[];
    message: string;
    token?: string;
  }> {
    return requestJson("/api/copilot/verify-token", jsonPost({ deviceCode, token }));
  },

  getCopilotStatus(): Promise<{ connected: boolean; username: string; plan: string; modelCount: number; sampleModels: string[] }> {
    return safeJson("/api/copilot/status", {
      connected: false,
      username: "",
      plan: "",
      modelCount: 0,
      sampleModels: [],
    });
  },

  disconnectCopilot(): Promise<{ success: boolean }> {
    return requestJson("/api/copilot/disconnect", jsonPost());
  },

  getCopilotGateway(): Promise<{
    enabled: boolean;
    apiKey: string;
    connectedUser: string;
    copilotConnected: boolean;
    totalCalls: number;
    totalTokens: number;
    activeClients: Array<{ id: string; name: string; ip: string; lastSeen: string; userAgent: string; requests: number }>;
    requestHistory: Array<{ id: string; timestamp: string; model: string; client: string; promptTokens: number; completionTokens: number; latencyMs: number; status: number }>;
    models: string[];
    endpoints: { chatCompletions: string; models: string; completions: string; embeddings: string };
  }> {
    return requestJson("/api/copilot/gateway");
  },

  regenerateCopilotGatewayKey(): Promise<{ success: boolean; apiKey: string }> {
    return requestJson("/api/copilot/gateway/regenerate-key", jsonPost());
  },

  toggleCopilotGateway(enabled: boolean): Promise<{ success: boolean; enabled: boolean }> {
    return requestJson("/api/copilot/gateway/toggle", jsonPost({ enabled }));
  },

  async testCopilotGateway(model: string, prompt: string, apiKey: string): Promise<any> {
    try {
      const startTime = performance.now();
      const res = await fetch("/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.7,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const latencyMs = Math.round(performance.now() - startTime);
      return { ok: res.ok, status: res.status, data, latencyMs };
    } catch (err: any) {
      return { ok: false, status: 500, error: err?.message || "Failed to call Copilot Gateway API" };
    }
  },

  getVenicePoolStatus(): Promise<any> {
    return safeJson("/api/venice/pool-status", {
      success: false,
      pool: [],
      totalAccounts: 0,
      activeCount: 0,
      coolingCount: 0,
      totalCompletions: 0,
    });
  },

  provisionVeniceDisposable(): Promise<any> {
    return safeJson("/api/venice/provision-disposable", (err) => ({ success: false, message: err?.message || "Failed to provision" }), jsonPost());
  },

  rotateVeniceAccount(): Promise<any> {
    return safeJson("/api/venice/rotate", (err) => ({ success: false, message: err?.message || "Failed to rotate" }), jsonPost());
  },

  clearVeniceCooldowns(): Promise<any> {
    return safeJson("/api/venice/clear-cooldowns", (err) => ({ success: false, message: err?.message || "Failed to clear cooldowns" }), jsonPost());
  },

  fillVeniceRoster(targetCount = 25): Promise<any> {
    return safeJson("/api/venice/fill-roster", (err) => ({ success: false, message: err?.message || "Failed to fill roster" }), jsonPost({ targetCount }));
  },

  addVeniceAccount(name: string, token: string): Promise<any> {
    return safeJson("/api/venice/add-account", (err) => ({ success: false, message: err?.message || "Failed to add account" }), jsonPost({ name, token }));
  },

  deleteVeniceAccount(id: string): Promise<any> {
    return safeJson("/api/venice/delete-account", (err) => ({ success: false, message: err?.message || "Failed to delete account" }), jsonPost({ id }));
  },

  callVeniceCompletion(model: string, prompt: string, messages?: ChatMessage[], temperature = 0.7): Promise<any> {
    return safeJson(
      "/api/venice/completions",
      (err) => ({ success: false, text: `Error calling Venice completions: ${err?.message || "Request failed"}` }),
      jsonPost({ model, prompt, messages, temperature })
    );
  },

  getSelfImprovementMissionStatus(): Promise<{ activeJob: any; history: any[] }> {
    return safeJson("/api/self-improvement/status", { activeJob: null, history: [] });
  },

  openVeniceWizard(): Promise<{ success: boolean; url?: string; message?: string }> {
    return safeJson("/api/venice-lane/wizard", (err) => ({ success: false, message: err?.message || "Could not open the wizard." }), jsonPost());
  },

  startSelfImprovementMission(brainstormRounds?: number, userPrompt?: string): Promise<any> {
    return safeJson("/api/self-improvement/start", { success: false, message: "Failed starting mission." }, jsonPost({ brainstormRounds, userPrompt }));
  },

  cancelSelfImprovementMission(): Promise<any> {
    return safeJson("/api/self-improvement/cancel", { success: false }, jsonPost());
  },

  rollbackSelfImprovementFix(jobId: string, filePath: string): Promise<any> {
    return safeJson("/api/self-improvement/rollback", (err) => ({ success: false, message: err?.message || "Rollback failed" }), jsonPost({ jobId, filePath }));
  },

  searchSelfImprovementMemory(query: string): Promise<any> {
    return safeJson(`/api/self-improvement/memory-search?q=${encodeURIComponent(query)}`, { query, total: 0, vectorResults: [] });
  },

  startContinuousBrainstorm(topic: string, mode: "Standard" | "Unchained"): Promise<any> {
    return requestJson("/api/continuous-brainstorm/start", jsonPost({ topic, mode }));
  },

  getContinuousBrainstormSession(sessionId: string): Promise<any> {
    return requestJson(`/api/continuous-brainstorm/session/${encodeURIComponent(sessionId)}`);
  },

  tickContinuousBrainstorm(sessionId: string): Promise<any> {
    return requestJson("/api/continuous-brainstorm/tick", jsonPost({ sessionId }));
  },

  stopContinuousBrainstorm(sessionId: string): Promise<any> {
    return requestJson("/api/continuous-brainstorm/stop", jsonPost({ sessionId }));
  },

  getSystemAudit(): Promise<{
    geminiConfigured: boolean;
    venicePoolCount: number;
    copilotConnected: boolean;
    copilotUsername: string;
    firestoreRulesPresent: boolean;
    agentsCount: number;
    presetsCount: number;
    activeConnectorsCount: number;
    pwaConfigured: boolean;
    gatewayEnabled: boolean;
    gatewayCalls: number;
    timestamp: string;
  }> {
    return requestJson("/api/system/audit");
  },

  getContinuousSessions(): Promise<any> {
    return safeJson("/api/continuous-brainstorm/sessions", { sessions: [] });
  },

  disassembleApk(apkName: string, model?: string): Promise<any> {
    return requestJson("/api/android-reforge/disassemble", jsonPost({ apkName, model }));
  },

  editApk(instruction: string, currentCode: string, smaliCode?: string, manifestXml?: string, model?: string): Promise<any> {
    return requestJson("/api/android-reforge/edit", jsonPost({ instruction, currentCode, smaliCode, manifestXml, model }));
  },

  rebuildApk(data: {
    apkName: string;
    jadxCode?: string;
    smaliCode?: string;
    fridaScript?: string;
    keystoreType?: "debug" | "release";
    keyAlias?: string;
    keyPassword?: string;
    v1Signing?: boolean;
    v2Signing?: boolean;
    v3Signing?: boolean;
  }): Promise<any> {
    return requestJson("/api/android-reforge/rebuild", jsonPost(data));
  },

  signApk(data: {
    apkName: string;
    keystoreType: "debug" | "release";
    keyAlias?: string;
    keyPassword?: string;
    v1Signing?: boolean;
    v2Signing?: boolean;
    v3Signing?: boolean;
  }): Promise<any> {
    return requestJson("/api/android-reforge/sign", jsonPost(data));
  },

  uploadApk(formData: FormData): Promise<any> {
    return requestJson("/api/android-reforge/upload", { method: "POST", body: formData });
  },

  uploadApkWithProgress(
    formData: FormData,
    onProgress?: (percent: number, loaded: number, total: number) => void
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/android-reforge/upload");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100), event.loaded, event.total);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new Error("Invalid server response JSON"));
          }
        } else {
          reject(new Error(`Upload failed with status HTTP ${xhr.status}`));
        }
      };
      xhr.onerror = () => reject(new Error("Network error during APK upload"));
      xhr.send(formData);
    });
  },

  uploadApkStream(
    file: File,
    onProgress?: (percent: number, loaded: number, total: number, speedMbPerSec: number, etaSeconds: number) => void
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/android-reforge/upload-stream?filename=${encodeURIComponent(file.name)}`);
      xhr.timeout = 0;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");

      const startTime = performance.now();
      let lastTime = startTime;
      let lastLoaded = 0;
      let rollingSpeed = 0;

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || !onProgress) return;
        const now = performance.now();
        const timeDelta = (now - lastTime) / 1000;
        if (timeDelta < 0.1 && event.loaded !== event.total) return;
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        const bytesDelta = event.loaded - lastLoaded;
        const currentSpeed = bytesDelta / (1024 * 1024) / (timeDelta || 0.001);
        rollingSpeed = rollingSpeed === 0 ? currentSpeed : rollingSpeed * 0.7 + currentSpeed * 0.3;
        lastTime = now;
        lastLoaded = event.loaded;
        const remainingBytes = event.total - event.loaded;
        const speedBytes = rollingSpeed * 1024 * 1024 || 1;
        const etaSeconds = Math.max(0, Math.round(remainingBytes / speedBytes));
        onProgress(percent, event.loaded, event.total, Number(rollingSpeed.toFixed(1)), etaSeconds);
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new Error("Invalid server response JSON"));
          }
        } else {
          reject(new Error(`Stream upload failed with status HTTP ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new Error("Network error during APK stream upload"));
      xhr.send(file);
    });
  },

  uploadApkSample(filename: string): Promise<any> {
    return requestJson("/api/android-reforge/upload-sample", jsonPost({ filename }));
  },

  executeToolchain(tool: string, apkName?: string, options?: any): Promise<any> {
    return requestJson("/api/android-reforge/toolchain/execute", jsonPost({ tool, apkName, options }));
  },

  async runPipelineStage(stage: string, apkName?: string): Promise<any> {
    const body = await requestJson<any>("/api/android-reforge/pipeline/run-stage", jsonPost({ stage, apkName }));
    if (body.success === false && body.status !== "ready" && body.status !== "not-run") {
      throw new Error(body.error || body.message || "Stage did not complete.");
    }
    return body;
  },

  runAgentTask(instruction: string, apkName?: string, model?: string): Promise<any> {
    return requestJson("/api/android-reforge/agent/run-task", jsonPost({ instruction, apkName, model }));
  },

  generateAuditReport(apkName?: string, format: "markdown" | "json" = "markdown", context?: any): Promise<any> {
    return requestJson("/api/android-reforge/report/generate", jsonPost({ apkName, format, context }));
  },

  listLocalWorkspaceApks(): Promise<any> {
    return requestJson("/api/android-reforge/list-local-workspace-apks");
  },

  loadLocalWorkspaceApk(filename: string): Promise<any> {
    return requestJson("/api/android-reforge/load-local-workspace-apk", jsonPost({ filename }));
  },

  generateDesignDraft(params: {
    prompt: string;
    kit?: DesignKitId;
    viewport?: DesignViewport;
    mode?: "light" | "dark";
    model?: string;
  }): Promise<{
    success: boolean;
    name: string;
    summary: string;
    variables: DesignVariables;
    viewport: DesignViewport;
    root: DesignNode;
  }> {
    return requestJson("/api/design/generate", jsonPost(params), "First Draft generation failed");
  },

  editDesignWithAI(params: {
    instruction: string;
    targetNode: DesignNode;
    variables: DesignVariables;
    isRoot: boolean;
    model?: string;
  }): Promise<{
    success: boolean;
    explanation: string;
    updatedVariables?: DesignVariables;
    updatedNode: DesignNode;
  }> {
    return requestJson("/api/design/edit", jsonPost(params), "AI design edit failed");
  },

  async listDesignDocuments(): Promise<DesignDocument[]> {
    const data = await safeJson<{ documents?: DesignDocument[] }>("/api/design/documents", { documents: [] });
    return Array.isArray(data.documents) ? data.documents : [];
  },

  saveDesignDocument(document: DesignDocument): Promise<{ success: boolean; document: DesignDocument }> {
    return requestJson("/api/design/documents", jsonPost({ document }), "Failed to save design");
  },

  deleteDesignDocument(id: string): Promise<{ success: boolean; id: string }> {
    return requestJson(`/api/design/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};

export default api;
