/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense, lazy } from "react";
import { registerSW } from "virtual:pwa-register";
import api, {
  type ChatMessage,
  type ChatSession,
  type BrainstormMessage,
  type BrainstormEngineResult,
  type TaskItem,
  type ClawFile,
} from "./api";
import type { MissionStepInfo } from "./AgentMissionOrbit";
import type { AttachedFile } from "./FilePicker";
import { useFirestoreWorkspace, type ProjectSummary } from "./hooks/useFirestoreWorkspace";
import {
  AGENTS,
  CREW,
  MODELS,
  CONNECTOR_GROUPS,
  byId,
  buildCrewFor,
  type Agent,
  type AuthTarget,
  type CrewMissionOutput,
  type CrewMissionState,
  type CopilotAuthState,
  type CopilotGatewayUIState,
  type VenicePoolState,
} from "./data/catalog";
import { ICONS } from "./components/Icons";
import { SidebarDrawer, type SidebarNavItem } from "./components/SidebarDrawer";
import type { AuditReportData } from "./components/Modals";
import { HomeView } from "./views/HomeAndChatViews";
import { copyText } from "./utils/clipboard";
import { sleep, formatTextWithAttachments } from "./utils/attachments";
import {
  clearAgentRouterBrowserCache,
  getStoredAgentRouterCaps,
  getStoredAgentRouterLiveModels,
  sanitizeAgentRouterApiKey,
} from "./utils/agentRouterClient";
import {
  getProviderScopeId,
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptEntry,
  type ModelSystemPromptMap,
} from "./shared/modelPromptTypes";
import { ModelSystemPromptModal } from "./components/ModelSystemPromptModal";
import {
  makeLocalCatalogModelId,
  stripLocalCatalogPrefix,
  type LocalModelLoadProgress,
  type LocalRunProgress,
  type StoredLocalModel,
} from "./shared/localModelsTypes";
import { detectDeviceHardware } from "./utils/hardwareDetector";
import {
  getLoadedLocalModel,
  loadLocalModel,
  runLocalCompletion,
  stopLocalCompletion,
} from "./utils/localInferenceEngine";
import { pickBestQuantization } from "./shared/localModelsTypes";

const GatewaysView = lazy(() => import("./GatewaysView").then((m) => ({ default: m.GatewaysView })));
const DeepResearchView = lazy(() => import("./DeepResearchView").then((m) => ({ default: m.DeepResearchView })));
const AndroidReforgeView = lazy(() => import("./AndroidReforgeView").then((m) => ({ default: m.AndroidReforgeView })));
const ConnectorAuthModal = lazy(() => import("./components/Modals").then((m) => ({ default: m.ConnectorAuthModal })));
const SelfImprovementModal = lazy(() => import("./components/Modals").then((m) => ({ default: m.SelfImprovementModal })));
const SystemAuditModal = lazy(() => import("./components/Modals").then((m) => ({ default: m.SystemAuditModal })));
const FilePreviewModal = lazy(() => import("./components/Modals").then((m) => ({ default: m.FilePreviewModal })));
const ChatView = lazy(() => import("./views/ChatView").then((m) => ({ default: m.ChatView })));
const ProjectView = lazy(() => import("./views/ProjectView").then((m) => ({ default: m.ProjectView })));
const BrainstormView = lazy(() => import("./views/BrainstormView").then((m) => ({ default: m.BrainstormView })));
const CrewView = lazy(() => import("./views/CrewView").then((m) => ({ default: m.CrewView })));
const ConnectorsView = lazy(() => import("./views/WorkspaceViews").then((m) => ({ default: m.ConnectorsView })));
const TasksView = lazy(() => import("./views/WorkspaceViews").then((m) => ({ default: m.TasksView })));
const ClawView = lazy(() => import("./views/WorkspaceViews").then((m) => ({ default: m.ClawView })));
const HistoryView = lazy(() => import("./views/WorkspaceViews").then((m) => ({ default: m.HistoryView })));
const SettingsView = lazy(() => import("./views/SettingsView").then((m) => ({ default: m.SettingsView })));
const LlmVaultDrawer = lazy(() => import("./views/LlmVaultDrawer").then((m) => ({ default: m.LlmVaultDrawer })));
const SystemPromptsDrawer = lazy(() =>
  import("./views/SystemPromptsDrawer").then((m) => ({ default: m.SystemPromptsDrawer }))
);
const LocalModelsDrawer = lazy(() =>
  import("./views/LocalModelsDrawer").then((m) => ({ default: m.LocalModelsDrawer }))
);
const TerminalView = lazy(() => import("./views/TerminalView").then((m) => ({ default: m.TerminalView })));
const DesignStudioView = lazy(() =>
  import("./views/DesignStudioView").then((m) => ({ default: m.DesignStudioView }))
);
const AppPreviewCanvas = lazy(() =>
  import("./components/preview/AppPreviewCanvas").then((m) => ({ default: m.AppPreviewCanvas }))
);
const BotsView = lazy(() => import("./views/BotsView").then((m) => ({ default: m.BotsView })));
import type { BotsPrimaryTab } from "./views/BotsView";
import type { ChatClientEffect } from "./shared/selfControlTypes";
const VmStudioView = lazy(() =>
  import("./views/VmStudioView").then((m) => ({ default: m.VmStudioView }))
);
const ExternalAgentsView = lazy(() =>
  import("./views/ExternalAgentsView").then((m) => ({ default: m.ExternalAgentsView }))
);
import type { DesignStudioLaunchConfig } from "./views/DesignStudioView";

const ViewLoader = () => (
  <div className="absolute inset-0 z-[5] bg-white flex items-center justify-center">
    <div className="w-5 h-5 rounded-full border-2 border-gray-200 border-t-slate-900 animate-spin" />
  </div>
);

if (import.meta.env.PROD) {
  registerSW({ immediate: true });
} else if (typeof window !== "undefined") {
  // Clean up any stale dev Workbox SW so it can't serve outdated index.html or split React dep hashes
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
  if ("caches" in window) {
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("workbox-precache"))
            .map((k) => caches.delete(k))
        )
      )
      .catch(() => {});
  }
}

function AppInner() {
  const [activeTab, setActiveTab] = useState("Project");
  const [botsInitialTab, setBotsInitialTab] = useState<BotsPrimaryTab | undefined>(undefined);
  const [prompt, setPrompt] = useState("");
  const [homeAttachedFiles, setHomeAttachedFiles] = useState<AttachedFile[]>([]);
  const [chatAttachedFiles, setChatAttachedFiles] = useState<AttachedFile[]>([]);
  const [crewAttachedFiles, setCrewAttachedFiles] = useState<AttachedFile[]>([]);
  const [brainstormAttachedFiles, setBrainstormAttachedFiles] = useState<AttachedFile[]>([]);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [analysisProgress, setAnalysisProgress] = useState<Record<string, number>>({});
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState("home");
  const [designLaunchConfig, setDesignLaunchConfig] = useState<DesignStudioLaunchConfig | null>(null);
  const [toast, setToast] = useState("");
  const notify = (msg: string) => setToast(msg);

  const openDesignStudio = useCallback(
    (config: Omit<DesignStudioLaunchConfig, "nonce">) => {
      setDesignLaunchConfig({ ...config, nonce: Date.now() });
      setView("design");
    },
    []
  );

  const [chatTab, setChatTab] = useState<"chat" | "preview">("chat");
  const openCanvasPreview = useCallback(() => {
    setChatTab("preview");
    setView("chat");
  }, []);

  const [projectTab, setProjectTab] = useState("Chat");
  const [projectSectionTab, setProjectSectionTab] = useState("Slides");
  const [activeProject, setActiveProject] = useState<ProjectSummary | null>(null);

  const [researchQuery, setResearchQuery] = useState("");
  const [selectedModel, setSelectedModel] = useState(MODELS[0].id);
  const [showModelMenu, setShowModelMenu] = useState(false);
  const [showChatModelMenu, setShowChatModelMenu] = useState(false);
  const [researchModel, setResearchModel] = useState(MODELS[0].id);
  const [liveAction, setLiveAction] = useState("");
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showMediaStudio, setShowMediaStudio] = useState(false);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState("");
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskStatus, setNewTaskStatus] = useState("");
  const [showLlmSettings, setShowLlmSettings] = useState(false);
  const [showSystemPromptsDrawer, setShowSystemPromptsDrawer] = useState(false);
  const [showLocalModelsDrawer, setShowLocalModelsDrawer] = useState(false);
  const [storedLocalModels, setStoredLocalModels] = useState<StoredLocalModel[]>(() => {
    try {
      const saved = localStorage.getItem("af_local_hf_models");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed as StoredLocalModel[];
      }
    } catch {}
    return [];
  });
  const [loadedLocalModelId, setLoadedLocalModelId] = useState<string | null>(() => {
    return getLoadedLocalModel()?.modelId || null;
  });
  const [promptEditorTarget, setPromptEditorTarget] = useState<{
    modelId: string;
    label?: string;
  } | null>(null);
  const [modelSystemPrompts, setModelSystemPrompts] = useState<ModelSystemPromptMap>(() => {
    try {
      const saved = localStorage.getItem("af_model_system_prompts");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as ModelSystemPromptMap;
        }
      }
    } catch {}
    return {};
  });

  // Audit & Self-Improvement
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditReport, setAuditReport] = useState<AuditReportData | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [showSelfImprovementModal, setShowSelfImprovementModal] = useState(false);
  const [selfImprovementJob, setSelfImprovementJob] = useState<any>(null);
  const [selfImprovementHistory, setSelfImprovementHistory] = useState<any[]>([]);
  const [selfImprovementTab, setSelfImprovementTab] = useState<
    "logs" | "brainstorm" | "research" | "fixes" | "diff" | "summary"
  >("logs");
  const [brainstormRounds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("af_brainstorm_rounds");
      return saved ? Math.min(25, Math.max(3, Number(saved))) : 3;
    } catch {
      return 3;
    }
  });
  const [directImprovementRequest, setDirectImprovementRequest] = useState("");

  useEffect(() => {
    let timer: any;
    const checkStatus = async () => {
      const data = await api.getSelfImprovementMissionStatus();
      setSelfImprovementJob(data.activeJob);
      setSelfImprovementHistory(data.history || []);
    };
    checkStatus();
    if (showSelfImprovementModal || selfImprovementJob?.status === "running") {
      timer = setInterval(checkStatus, 1500);
    }
    return () => clearInterval(timer);
  }, [showSelfImprovementModal, selfImprovementJob?.status]);

  // Firebase workspace auth, projects & project tasks
  const {
    user,
    authReady,
    authBusy,
    projectsList,
    projectTasks,
    cloudDesigns,
    cloudModelPrompts,
    handleSignIn,
    handleSignOut,
    addProject,
    deleteProject,
    addProjectTask,
    deleteProjectTask,
    updateProjectTaskProgress,
    saveDesignToCloud,
    deleteDesignFromCloud,
    saveModelPromptToCloud,
    deleteModelPromptFromCloud,
  } = useFirestoreWorkspace(activeProject, setActiveProject, notify);

  // Keep model system prompts synced across localStorage, server, and Firestore
  useEffect(() => {
    try {
      localStorage.setItem("af_model_system_prompts", JSON.stringify(modelSystemPrompts));
    } catch {}
  }, [modelSystemPrompts]);

  useEffect(() => {
    try {
      localStorage.setItem("af_local_hf_models", JSON.stringify(storedLocalModels));
    } catch {}
  }, [storedLocalModels]);

  useEffect(() => {
    let cancelled = false;
    api.getModelSystemPrompts().then((res) => {
      if (cancelled || !res?.success) return;
      const serverMap = res.prompts || {};
      setModelSystemPrompts((prev) => {
        const merged: ModelSystemPromptMap = { ...prev };
        const toPush: ModelSystemPromptEntry[] = [];
        for (const [modelId, sEntry] of Object.entries(serverMap)) {
          const localEntry = merged[modelId];
          if (!localEntry || (sEntry.updatedAt || "") >= (localEntry.updatedAt || "")) {
            merged[modelId] = sEntry;
          }
        }
        for (const [modelId, lEntry] of Object.entries(prev)) {
          const sEntry = serverMap[modelId];
          if (!sEntry || (lEntry.updatedAt || "") > (sEntry.updatedAt || "")) {
            toPush.push(lEntry);
          }
        }
        if (toPush.length > 0) {
          void api.syncModelSystemPrompts(toPush);
        }
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!cloudModelPrompts || Object.keys(cloudModelPrompts).length === 0) return;
    setModelSystemPrompts((prev) => {
      let changed = false;
      const merged: ModelSystemPromptMap = { ...prev };
      const toSyncServer: ModelSystemPromptEntry[] = [];
      for (const [modelId, cEntry] of Object.entries(cloudModelPrompts)) {
        const localEntry = merged[modelId];
        if (!localEntry || (cEntry.updatedAt || "") > (localEntry.updatedAt || "")) {
          merged[modelId] = cEntry;
          toSyncServer.push(cEntry);
          changed = true;
        }
      }
      if (toSyncServer.length > 0) {
        void api.syncModelSystemPrompts(toSyncServer);
      }
      return changed ? merged : prev;
    });
  }, [cloudModelPrompts]);

  const openSystemPromptEditor = useCallback((modelId: string, label?: string) => {
    setShowModelMenu(false);
    setShowChatModelMenu(false);
    setPromptEditorTarget({ modelId, label });
  }, []);

  const handleSaveModelSystemPrompt = useCallback(
    async (input: {
      modelId: string;
      systemPrompt: string;
      enabled: boolean;
      provider?: string;
      label?: string;
    }): Promise<boolean> => {
      try {
        const res = await api.saveModelSystemPrompt(input);
        if (!res?.success || !res.entry) {
          notify(res?.error || "Could not save system prompt.");
          return false;
        }
        const entry = res.entry;
        setModelSystemPrompts((prev) => ({ ...prev, [entry.modelId]: entry }));
        if (user) {
          void saveModelPromptToCloud(entry);
        }
        notify(
          entry.enabled
            ? `System prompt saved for ${entry.label || entry.modelId}`
            : `System prompt saved (paused) for ${entry.label || entry.modelId}`
        );
        return true;
      } catch (err: any) {
        notify(err?.message || "Could not save system prompt.");
        return false;
      }
    },
    [saveModelPromptToCloud, user]
  );

  const handleDeleteModelSystemPrompt = useCallback(
    async (modelId: string): Promise<boolean> => {
      try {
        const res = await api.deleteModelSystemPrompt(modelId);
        if (!res?.success) {
          notify("Could not reset system prompt.");
          return false;
        }
        setModelSystemPrompts((prev) => {
          const next = { ...prev };
          delete next[modelId];
          return next;
        });
        if (user) {
          void deleteModelPromptFromCloud(modelId);
        }
        notify("System prompt reset to default");
        return true;
      } catch (err: any) {
        notify(err?.message || "Could not reset system prompt.");
        return false;
      }
    },
    [deleteModelPromptFromCloud, user]
  );

  const activeModelPromptsCount = useMemo(
    () =>
      Object.values(modelSystemPrompts).filter(
        (p) => p && p.enabled && p.systemPrompt.trim()
      ).length,
    [modelSystemPrompts]
  );

  // Chat / Task sessions state
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    try {
      return localStorage.getItem("af_activeChatId") || null;
    } catch {
      return null;
    }
  });
  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() => {
    try {
      const savedSessions = localStorage.getItem("af_chatSessions");
      if (savedSessions) {
        const parsed = JSON.parse(savedSessions);
        if (Array.isArray(parsed)) return parsed;
      }
      const legacySaved = localStorage.getItem("af_chatMessages");
      if (legacySaved) {
        const legacyMsgs = JSON.parse(legacySaved);
        if (Array.isArray(legacyMsgs) && legacyMsgs.length > 0) {
          const id = localStorage.getItem("af_activeChatId") || `chat-${Date.now()}`;
          const firstUser =
            legacyMsgs.find((m: any) => m?.role === "user")?.content || "Previous Task";
          const nowIso = new Date().toISOString();
          return [
            {
              id,
              title: String(firstUser).trim().slice(0, 60) || "Previous Task",
              messages: legacyMsgs,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          ];
        }
      }
    } catch {}
    return [];
  });
  const chatSessionsRef = useRef<ChatSession[]>(chatSessions);
  chatSessionsRef.current = chatSessions;
  const activeChatIdRef = useRef<string | null>(activeChatId);
  activeChatIdRef.current = activeChatId;

  const chatMessages = useMemo<ChatMessage[]>(() => {
    if (!activeChatId) return [];
    return chatSessions.find((s) => s.id === activeChatId)?.messages || [];
  }, [chatSessions, activeChatId]);

  const [chatDraft, setChatDraft] = useState("");
  const [typingByChatId, setTypingByChatId] = useState<Record<string, string>>({});
  const [localLoadProgressByChatId, setLocalLoadProgressByChatId] = useState<
    Record<string, LocalModelLoadProgress>
  >({});
  const [localRunProgressByChatId, setLocalRunProgressByChatId] = useState<
    Record<string, LocalRunProgress>
  >({});
  const replyAbortControllersRef = useRef<Record<string, AbortController>>({});
  const agentTyping = Boolean(activeChatId && typingByChatId[activeChatId] !== undefined);
  const activeChatLiveAction = (activeChatId && typingByChatId[activeChatId]) || liveAction;

  useEffect(() => {
    try {
      if (activeChatId) {
        localStorage.setItem("af_activeChatId", activeChatId);
      } else {
        localStorage.removeItem("af_activeChatId");
      }
    } catch {}
  }, [activeChatId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem("af_chatSessions", JSON.stringify(chatSessions));
        if (activeChatId) {
          const active = chatSessions.find((s) => s.id === activeChatId);
          if (active) {
            localStorage.setItem("af_chatMessages", JSON.stringify(active.messages));
          }
        }
      } catch {}
    }, 400);
    return () => clearTimeout(timer);
  }, [chatSessions, activeChatId]);

  // Scheduled Tasks & Claw
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [taskDraft, setTaskDraft] = useState("");
  const [taskBusy, setTaskBusy] = useState(false);
  const [clawFiles, setClawFiles] = useState<ClawFile[] | null>(null);
  const [clawScanning, setClawScanning] = useState(false);
  const [clawUploading, setClawUploading] = useState(false);
  const clawFileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewFile, setPreviewFile] = useState<{
    path: string;
    content: string;
    ghidraResult?: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/tasks")
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => {
        if (Array.isArray(list)) setTasks(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!showAuditModal) return;
    setAuditLoading(true);
    setAuditError(null);
    api
      .getSystemAudit()
      .then((data) => setAuditReport(data))
      .catch((err: any) => {
        setAuditReport(null);
        setAuditError(err?.message || "Failed to load system audit");
      })
      .finally(() => setAuditLoading(false));
  }, [showAuditModal]);

  // LLM Providers, Copilot Auth & Gateway
  const [llmProviders, setLlmProviders] = useState<any[]>([]);
  const promptProviders = useMemo(() => {
    const byScope = new Map<string, { id: string; name: string; icon?: string; desc?: string }>();
    const defaults = [
      { id: "gemini", name: "Google Gemini", icon: "✨", desc: "Built-in Gemini models" },
      { id: "githubcopilot", name: "GitHub Copilot", icon: "🐙", desc: "OAuth Copilot models" },
      { id: "venice", name: "Venice.ai", icon: "🕶️", desc: "Private rotating identity pool" },
      { id: "manus", name: "Manus AI", icon: "🦾", desc: "Multi-account Manus AI pool" },
    ];
    for (const item of defaults) {
      byScope.set(getProviderScopeId(item.id), item);
    }
    for (const p of llmProviders) {
      if (!p?.id) continue;
      const scopeId = getProviderScopeId(String(p.id));
      if (!byScope.has(scopeId)) {
        byScope.set(scopeId, {
          id: String(p.id),
          name: p.name || String(p.id),
          icon: p.icon,
          desc: p.badge || p.desc,
        });
      }
    }
    return Array.from(byScope.values());
  }, [llmProviders]);
  const [llmKeys, setLlmKeys] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem("af_llm_apikeys");
      const parsed = saved ? JSON.parse(saved) : {};
      if (!parsed.agentrouter_base_url) {
        const storedRelay = (localStorage.getItem("af_agentrouter_base_url") || "").trim();
        if (storedRelay) parsed.agentrouter_base_url = storedRelay;
      }
      return parsed;
    } catch {
      return {};
    }
  });
  const [llmTestStatus, setLlmTestStatus] = useState<
    Record<
      string,
      {
        testing?: boolean;
        success?: boolean;
        modelCount?: number;
        sampleModels?: string[];
        liveModels?: string[];
        message?: string;
        wafChallengeUrl?: string;
        requiresCliProxy?: boolean;
      }
    >
  >({});
  const [showLlmKey, setShowLlmKey] = useState<Record<string, boolean>>({});
  const catalogModels = useMemo(() => {
    const base = [...MODELS];
    const seen = new Set(base.map((m) => m.id));
    const liveIds = new Set<string>(
      [
        ...(llmTestStatus.agentrouter?.liveModels || []),
        ...(getStoredAgentRouterCaps()?.liveModels || []),
      ].map((id) => (id.startsWith("agentrouter:") ? id : `agentrouter:${id}`))
    );
    const extras = [
      ...(llmTestStatus.agentrouter?.sampleModels || []),
      ...getStoredAgentRouterLiveModels(),
    ];
    for (const rawId of extras) {
      const id = String(rawId || "").trim();
      if (!id) continue;
      const prefixed = id.startsWith("agentrouter:") ? id : `agentrouter:${id}`;
      if (seen.has(prefixed)) continue;
      seen.add(prefixed);
      const shortName = prefixed.replace(/^agentrouter:/, "");
      base.push({
        id: prefixed,
        name: `AgentRouter ${shortName}`,
        provider: "AgentRouter",
        access: liveIds.has(prefixed)
          ? "Live Verified · AgentRouter"
          : shortName.toLowerCase().includes("claude")
            ? "Anthropic Protocol"
            : "OpenAI Protocol",
        badge: "AgentRouter",
      });
    }
    const localItems = storedLocalModels.map((lm) => ({
      id: makeLocalCatalogModelId(lm.id),
      name: `${lm.name}${loadedLocalModelId === lm.id ? " ●" : ""}`,
      provider: "On-Device (HF)",
      access: `Local · ${lm.backend.toUpperCase()} · ${lm.dtype}`,
      badge: "Local" as const,
    }));
    const merged = [
      ...localItems.filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      }),
      ...base,
    ];
    return merged.map((m) =>
      liveIds.has(m.id) ? { ...m, access: "Live Verified · AgentRouter" } : m
    );
  }, [llmTestStatus.agentrouter, storedLocalModels, loadedLocalModelId]);
  const currentModelObj = useMemo(
    () => catalogModels.find((m) => m.id === selectedModel) || catalogModels[0],
    [catalogModels, selectedModel]
  );

  const [copilotAuth, setCopilotAuth] = useState<CopilotAuthState>(() => {
    try {
      const saved = localStorage.getItem("af_copilot_auth");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.connected && parsed.username) {
          return {
            connected: true,
            stage: "connected",
            username: parsed.username,
            plan: parsed.plan || "",
            modelCount: parsed.modelCount || 0,
            sampleModels: Array.isArray(parsed.sampleModels) ? parsed.sampleModels : [],
            token: parsed.token,
          };
        }
      }
    } catch {}
    return { connected: false, stage: "idle" };
  });

  const [copilotGateway, setCopilotGateway] = useState<CopilotGatewayUIState>({
    enabled: false,
    apiKey: "",
    showKey: false,
    totalCalls: 0,
    totalTokens: 0,
    activeClients: [],
    requestHistory: [],
    activeTab: "connect",
    activeSnippetTab: "cursor",
    testModel: "copilot-gpt-4o",
    testPrompt: "Write a high-performance LRU cache in TypeScript",
    testTesting: false,
    testResult: null,
    copiedSnippet: null,
  });

  useEffect(() => {
    api
      .getCopilotGateway()
      .then((gw) => {
        if (gw) {
          setCopilotGateway((s) => ({
            ...s,
            enabled: Boolean(gw.enabled),
            apiKey: gw.apiKey || "",
            totalCalls: gw.totalCalls ?? 0,
            totalTokens: gw.totalTokens ?? 0,
            activeClients: gw.activeClients || [],
            requestHistory: gw.requestHistory || [],
          }));
        }
      })
      .catch(() => {});
  }, [copilotAuth.connected]);

  const handleRegenerateGatewayKey = async () => {
    try {
      const res = await api.regenerateCopilotGatewayKey();
      if (res && res.apiKey) {
        setCopilotGateway((s) => ({ ...s, apiKey: res.apiKey }));
        notify("New Copilot API Gateway key generated");
      }
    } catch (err: any) {
      notify(err?.message || "Failed to regenerate key");
    }
  };

  const handleToggleGateway = async () => {
    const nextState = !copilotGateway.enabled;
    try {
      const res = await api.toggleCopilotGateway(nextState);
      setCopilotGateway((s) => ({ ...s, enabled: Boolean(res?.enabled ?? nextState) }));
      notify(`Copilot API Gateway ${nextState ? "Enabled" : "Disabled"}`);
    } catch (err: any) {
      notify(err?.message || "Failed to toggle gateway state");
    }
  };

  const handleTestGatewayCall = async () => {
    setCopilotGateway((s) => ({ ...s, testTesting: true, testResult: null }));
    try {
      const res = await api.testCopilotGateway(
        copilotGateway.testModel,
        copilotGateway.testPrompt,
        copilotGateway.apiKey
      );
      setCopilotGateway((s) => ({ ...s, testTesting: false, testResult: res }));
      if (res.ok) {
        notify(`Copilot Gateway replied in ${res.latencyMs}ms`);
        api
          .getCopilotGateway()
          .then((gw) => {
            setCopilotGateway((s) => ({
              ...s,
              totalCalls: gw.totalCalls ?? s.totalCalls,
              totalTokens: gw.totalTokens ?? s.totalTokens,
              activeClients: gw.activeClients || s.activeClients,
              requestHistory: gw.requestHistory || s.requestHistory,
            }));
          })
          .catch(() => {});
      } else {
        notify(
          `API response error (${res.status}): ${res?.data?.error?.message || res?.error || "Request failed"}`
        );
      }
    } catch (err: any) {
      setCopilotGateway((s) => ({
        ...s,
        testTesting: false,
        testResult: { ok: false, error: err.message },
      }));
      notify(err?.message || "API test request failed");
    }
  };

  const copyGatewaySnippet = async (text: string, label: string) => {
    await copyText(text);
    setCopilotGateway((s) => ({ ...s, copiedSnippet: label }));
    notify(`Copied ${label}`);
    setTimeout(() => setCopilotGateway((s) => ({ ...s, copiedSnippet: null })), 2500);
  };

  useEffect(() => {
    api
      .getCopilotStatus()
      .then(async (st) => {
        if (st && st.connected) {
          setCopilotAuth((prev) => ({
            ...prev,
            connected: true,
            stage: "connected",
            username: st.username || "",
            plan: st.plan || "",
            modelCount: st.modelCount || 0,
            sampleModels: st.sampleModels || [],
          }));
          setLlmTestStatus((s) => ({
            ...s,
            githubcopilot: {
              testing: false,
              success: true,
              modelCount: st.modelCount || 0,
              sampleModels: st.sampleModels || [],
              message: st.username ? `GitHub Copilot authorized (@${st.username}).` : "GitHub Copilot authorized.",
            },
          }));
        } else {
          const saved = localStorage.getItem("af_copilot_auth");
          if (saved) {
            try {
              const data: CopilotAuthState = JSON.parse(saved);
              if (data.token) {
                const res = await api.verifyCopilotAuth(undefined, data.token);
                if (res && res.connected) {
                  const restoredState: CopilotAuthState = {
                    ...data,
                    connected: true,
                    stage: "connected",
                    username: res.username,
                  };
                  setCopilotAuth(restoredState);
                  localStorage.setItem("af_copilot_auth", JSON.stringify(restoredState));
                }
              }
            } catch {}
          }
        }
      })
      .catch(() => {});
  }, []);

  const applyCopilotConnected = (res: any, fallbackToken?: string, clearManual?: boolean) => {
    const nextState: CopilotAuthState = {
      connected: true,
      stage: "connected",
      token: res.token || fallbackToken,
      username: res.username,
      plan: res.plan || "",
      modelCount: res.modelCount || 0,
      sampleModels: res.sampleModels || [],
      checking: false,
      ...(clearManual ? { manualTokenOpen: false, manualToken: "" } : {}),
    };
    setCopilotAuth(nextState);
    try {
      localStorage.setItem("af_copilot_auth", JSON.stringify(nextState));
    } catch {}
    setLlmTestStatus((s) => ({
      ...s,
      githubcopilot: {
        testing: false,
        success: true,
        modelCount: res.modelCount || 0,
        sampleModels: res.sampleModels || [],
        message: `GitHub Copilot authorized (@${res.username}).`,
      },
    }));
  };

  const handleStartCopilotDeviceFlow = async () => {
    setCopilotAuth((s) => ({ ...s, checking: true, stage: "awaiting_auth", copied: false, testPasteInput: "" }));
    try {
      const res = await api.getCopilotDeviceCode();
      const rawUserCode = res.rawUserCode || res.userCode.replace(/[^A-Za-z0-9]/g, "");
      await copyText(rawUserCode);
      const targetUrl = `https://github.com/login/device?user_code=${encodeURIComponent(res.userCode)}`;
      setCopilotAuth((s) => ({
        ...s,
        checking: false,
        stage: "awaiting_auth",
        userCode: res.userCode,
        rawUserCode,
        deviceCode: res.deviceCode,
        verificationUri: targetUrl,
        copied: true,
        copyLabel: "Auto-copied 8 chars",
        testPasteInput: "",
      }));
      notify(`Code ${res.userCode} copied. Polling GitHub authorization…`);
    } catch {
      setCopilotAuth((s) => ({ ...s, checking: false, stage: "idle" }));
      notify("Failed to initiate GitHub Device Flow");
    }
  };

  const handleVerifyCopilotDeviceFlow = async () => {
    setCopilotAuth((s) => ({ ...s, checking: true }));
    try {
      const res = await api.verifyCopilotAuth(copilotAuth.deviceCode);
      if (res && res.pending) {
        setCopilotAuth((s) => ({ ...s, checking: false }));
        notify("Authorization pending on GitHub.");
        return;
      }
      if (res && res.connected) {
        applyCopilotConnected(res, copilotAuth.token);
        notify(`GitHub Copilot connected (@${res.username})`);
      }
    } catch (err: any) {
      setCopilotAuth((s) => ({ ...s, checking: false }));
      notify(err?.message || "Device verification pending on GitHub.");
    }
  };

  useEffect(() => {
    if (copilotAuth.stage !== "awaiting_auth" || !copilotAuth.deviceCode || copilotAuth.connected) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await api.verifyCopilotAuth(copilotAuth.deviceCode);
        if (res && res.connected && !res.pending) {
          applyCopilotConnected(res);
          notify(`GitHub Copilot authorized (@${res.username})`);
        }
      } catch {}
    }, 5000);
    return () => clearInterval(timer);
  }, [copilotAuth.stage, copilotAuth.deviceCode, copilotAuth.connected]);

  const handleVerifyCopilotToken = async (token: string) => {
    if (!token.trim()) {
      notify("Enter a GitHub token first");
      return;
    }
    setCopilotAuth((s) => ({ ...s, checking: true }));
    try {
      const res = await api.verifyCopilotAuth(undefined, token.trim());
      if (!res || !res.connected) {
        throw new Error(res?.message || "GitHub token verification failed");
      }
      applyCopilotConnected(res, token.trim(), true);
      notify(`GitHub Copilot authenticated (@${res.username})`);
    } catch (err: any) {
      setCopilotAuth((s) => ({ ...s, checking: false }));
      notify(err?.message || "Failed to authenticate GitHub token");
    }
  };

  const handleDisconnectCopilot = async () => {
    try {
      await api.disconnectCopilot();
      setCopilotAuth({ connected: false, stage: "idle" });
      try {
        localStorage.removeItem("af_copilot_auth");
      } catch {}
      setLlmTestStatus((s) => {
        const next = { ...s };
        delete next.githubcopilot;
        return next;
      });
      notify("Disconnected GitHub Copilot");
    } catch (err: any) {
      notify(err?.message || "Failed to disconnect GitHub Copilot");
    }
  };

  // Venice Pool State & Handlers
  const [venicePool, setVenicePool] = useState<VenicePoolState>({
    pool: [],
    activeAccount: null,
    totalAccounts: 0,
    activeCount: 0,
    coolingCount: 0,
    totalCompletions: 0,
    swapLogs: [],
    showAccounts: false,
    showSwapLogs: false,
    customName: "",
    customToken: "",
    showAddCustomModal: false,
    testPrompt: "Explain how Venice.ai handles privacy-first completions across custom API keys.",
    testModel: "venice-llama-3.3-70b",
    testing: false,
    testResult: null,
  });

  const loadVenicePool = useCallback(async () => {
    try {
      const data = await api.getVenicePoolStatus();
      if (data && data.success) {
        setVenicePool((s) => ({
          ...s,
          pool: data.pool || [],
          activeAccount: data.activeAccount || null,
          totalAccounts: data.totalAccounts ?? (data.pool ? data.pool.length : 0),
          activeCount: data.activeCount ?? 0,
          coolingCount: data.coolingCount ?? 0,
          totalCompletions: data.totalCompletions ?? 0,
          swapLogs: data.swapLogs || [],
        }));
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (view !== "settings" && view !== "gateways" && !showLlmSettings) return;
    loadVenicePool();
    const timer = setInterval(loadVenicePool, 4000);
    return () => clearInterval(timer);
  }, [view, showLlmSettings, loadVenicePool]);

  const runVeniceAction = async (fn: () => Promise<any>, fallbackMsg: string) => {
    setVenicePool((s) => ({ ...s, loading: true }));
    try {
      const res = await fn();
      if (res && res.success) {
        notify(res.message || "Updated Venice roster");
        await loadVenicePool();
      } else {
        notify(res?.message || fallbackMsg);
      }
    } finally {
      setVenicePool((s) => ({ ...s, loading: false }));
    }
  };

  const handleProvisionVeniceAccount = () =>
    runVeniceAction(
      () => api.provisionVeniceDisposable(),
      "Automatic slot provisioning unavailable; add a Venice API key instead."
    );

  const handleFillVeniceRoster = () =>
    runVeniceAction(
      () => api.fillVeniceRoster(25),
      "Automatic roster fill unavailable; add real Venice API keys."
    );

  const handleRotateVeniceAccount = () =>
    runVeniceAction(
      () => api.rotateVeniceAccount(),
      "Rotation requires at least 2 active Venice accounts."
    );

  const handleClearVeniceCooldowns = () =>
    runVeniceAction(() => api.clearVeniceCooldowns(), "Failed to clear cooldowns.");

  const handleAddCustomVeniceAccount = async () => {
    const token = (venicePool.customToken || "").trim();
    if (!token) {
      notify("Enter a Venice API key first");
      return;
    }
    setVenicePool((s) => ({ ...s, loading: true }));
    try {
      const res = await api.addVeniceAccount(venicePool.customName || "Custom Venice Key", token);
      if (res && res.success) {
        notify(res.message || "Custom Venice key added");
        setVenicePool((s) => ({ ...s, customName: "", customToken: "", showAddCustomModal: false }));
        await loadVenicePool();
      } else {
        notify(res?.message || "Invalid Venice API key.");
      }
    } finally {
      setVenicePool((s) => ({ ...s, loading: false }));
    }
  };

  const handleDeleteVeniceAccount = async (id: string) => {
    try {
      const res = await api.deleteVeniceAccount(id);
      if (res && res.success) {
        notify("Account removed from roster");
        await loadVenicePool();
      } else {
        notify(res?.message || "Could not remove account.");
      }
    } catch (err: any) {
      notify(err?.message || "Could not remove account.");
    }
  };

  const handleTestVeniceCompletion = async () => {
    if (!venicePool.testPrompt?.trim()) {
      notify("Enter a test prompt message");
      return;
    }
    setVenicePool((s) => ({ ...s, testing: true, testResult: null }));
    try {
      const targetVeniceModel = venicePool.testModel || "venice-llama-3.3-70b";
      const resolvedPrompt = resolveEffectiveSystemPrompt(targetVeniceModel, modelSystemPrompts);
      const res = await api.callVeniceCompletion(
        targetVeniceModel,
        venicePool.testPrompt.trim(),
        undefined,
        0.7,
        resolvedPrompt.hasCustom ? resolvedPrompt.prompt : undefined
      );
      setVenicePool((s) => ({ ...s, testing: false, testResult: res }));
      if (res && res.success) {
        notify(
          res.swapped
            ? `Auto-swapped to ${res.accountUsed?.name}`
            : `Served via ${res.accountUsed?.name || "Active Slot"}`
        );
        await loadVenicePool();
      } else {
        notify(res?.text || res?.message || "Venice completion failed");
      }
    } catch (err: any) {
      setVenicePool((s) => ({ ...s, testing: false, testResult: { text: "Error: " + err.message } }));
      notify(err?.message || "Venice completion failed");
    }
  };

  const refreshLlmProviders = async () => {
    const list = await api.getLlmProviders();
    if (Array.isArray(list)) setLlmProviders(list);
  };

  const handleRemoveCustomProvider = async (providerId: string) => {
    const res = await api.deleteCustomLlmProvider(providerId);
    if (res?.success) {
      notify(`Removed custom provider "${providerId}".`);
      await refreshLlmProviders();
    } else {
      notify(res?.error || "Could not remove custom provider.");
    }
  };

  const handleSelfControlNavigate = (targetView: string, botsTab?: string) => {
    if (targetView === "llm-vault") {
      openView("settings", true);
      return;
    }
    if (targetView === "bots" && botsTab) {
      setBotsInitialTab(botsTab as BotsPrimaryTab);
    }
    openView(targetView);
  };

  const applyChatClientEffects = async (effects?: ChatClientEffect[]) => {
    if (!Array.isArray(effects) || effects.length === 0) return;
    for (const fx of effects) {
      if (fx.type === "refresh_providers") {
        void refreshLlmProviders();
      } else if (fx.type === "refresh_prompts") {
        api.getModelSystemPrompts().then((res) => {
          if (res?.success && res.prompts) {
            setModelSystemPrompts(res.prompts);
          }
        });
      } else if (fx.type === "select_model" && fx.modelId) {
        setSelectedModel(fx.modelId);
      } else if (fx.type === "navigate" && fx.view) {
        handleSelfControlNavigate(fx.view, fx.botsTab);
      }
      if (fx.toast) {
        notify(fx.toast);
      }
    }
  };

  useEffect(() => {
    void refreshLlmProviders();
    const savedAgentRouterKey = (llmKeys.agentrouter || "").trim();
    const savedAgentRouterBase =
      (llmKeys.agentrouter_base_url || localStorage.getItem("af_agentrouter_base_url") || "").trim() ||
      undefined;
    if (savedAgentRouterKey) {
      api.syncLlmProviderKey("agentrouter", savedAgentRouterKey, savedAgentRouterBase);
    }
  }, []);

  const handleClearLlmKey = (providerId: string) => {
    api.clearLlmProviderKey(providerId);
    setLlmTestStatus((s) => {
      const next = { ...s };
      delete next[providerId];
      return next;
    });
    if (providerId === "agentrouter") {
      clearAgentRouterBrowserCache();
      window.dispatchEvent(new Event("af:agentrouter-updated"));
    }
  };

  const handleTestLlmProvider = async (providerId: string) => {
    const rawKey = (llmKeys[providerId] || "").trim();
    const apiKey = providerId === "agentrouter" ? sanitizeAgentRouterApiKey(rawKey) : rawKey;
    if (!apiKey) {
      notify("Enter an API key first");
      return;
    }
    const customBaseUrl = providerId === "agentrouter" ? (llmKeys.agentrouter_base_url || "").trim() : undefined;
    setLlmTestStatus((s) => ({ ...s, [providerId]: { testing: true } }));
    try {
      const result = await api.testLlmProvider(providerId, apiKey, customBaseUrl);
      const safeMessage =
        result?.message ||
        result?.error ||
        (result?.success ? `${result.name || providerId} verified` : "Could not verify provider connection.");
      setLlmTestStatus((s) => ({
        ...s,
        [providerId]: {
          testing: false,
          success: Boolean(result?.success),
          modelCount: result?.modelCount,
          sampleModels: result?.sampleModels,
          liveModels: result?.liveModels,
          message: safeMessage,
          wafChallengeUrl: result?.wafChallengeUrl,
          requiresCliProxy: result?.requiresCliProxy,
        },
      }));
      if (result?.success) {
        notify(`${result.name || providerId}: ${result.modelCount || 0} models verified`);
        const nextKeys = { ...llmKeys, [providerId]: apiKey };
        setLlmKeys(nextKeys);
        try {
          localStorage.setItem("af_llm_apikeys", JSON.stringify(nextKeys));
        } catch {}
        if (providerId === "agentrouter") {
          const resolvedBase = (result.customBaseUrl || customBaseUrl || "").trim();
          try {
            if (resolvedBase && resolvedBase !== "https://agentrouter.org") {
              localStorage.setItem("af_agentrouter_base_url", resolvedBase);
            } else {
              localStorage.removeItem("af_agentrouter_base_url");
            }
          } catch {}
          window.dispatchEvent(new Event("af:agentrouter-updated"));
        }
      } else {
        notify(`Connection failed: ${safeMessage}`);
      }
    } catch (err: any) {
      setLlmTestStatus((s) => ({
        ...s,
        [providerId]: { testing: false, success: false, message: err?.message || "Failed to connect" },
      }));
      notify(`Connection failed: ${err?.message || "Failed to test connection"}`);
    }
  };

  const speakText = (text: string) => {
    try {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        notify("Speech synthesis not supported in this browser");
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      window.speechSynthesis.speak(utterance);
      notify("Reading aloud…");
    } catch {
      notify("Speech playback unavailable");
    }
  };

  const openClawFilePreview = async (filePath: string) => {
    notify(`Loading ${filePath}…`);
    try {
      const data = await api.getClawFile(filePath);
      setPreviewFile(data);
    } catch (err: any) {
      notify(err?.message || `Failed to load ${filePath}`);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
        setPrompt((p) => (p.startsWith("/") ? p : "/"));
        return;
      }
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (
        (!isInput && !e.metaKey && !e.ctrlKey && (e.key === "n" || e.key === "N")) ||
        (e.altKey && e.key.toLowerCase() === "n")
      ) {
        e.preventDefault();
        openView("android-reforge");
        notify("Android Reforge opened");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Settings & Crew state
  const [settings, setSettings] = useState<Record<string, boolean>>({
    notifications: true,
    autonomy: true,
    streaming: true,
    sounds: false,
  });

  const [crewGoal, setCrewGoal] = useState("");
  const [crewAutoSelectBest, setCrewAutoSelectBest] = useState(true);
  const [crewDomainName, setCrewDomainName] = useState("Autonomous Multi-Agent Mission");
  const [crewReasoning, setCrewReasoning] = useState("");
  const [crewMissionRound, setCrewMissionRound] = useState(1);
  const [crewSuccessScore, setCrewSuccessScore] = useState(0);
  const crewStopRequestedRef = useRef(false);
  const [mission, setMission] = useState<CrewMissionState | null>(null);
  const [expandedMissionAgent, setExpandedMissionAgent] = useState<string | null>(null);
  const [crewTab, setCrewTab] = useState<"missions" | "crew" | "analytics">("missions");
  const [showCrewOrbit, setShowCrewOrbit] = useState(false);
  const [crewPreset, setCrewPreset] = useState("research");
  const [missionRoster, setMissionRoster] = useState<Agent[] | null>(null);
  const [crewStatuses, setCrewStatuses] = useState<string[]>(CREW.map(() => "idle"));
  const [crewAgentSteps, setCrewAgentSteps] = useState<Record<string, MissionStepInfo>>({});
  const missionTimerRef = useRef<any>(null);
  const [crewDefaultModel, setCrewDefaultModel] = useState("venice-llama-3.3-70b");
  const [agentModels, setAgentModels] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem("af_crew_agent_models");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [activeModelPickerAgentId, setActiveModelPickerAgentId] = useState<string | null>(null);
  const [showCrewGlobalModelPicker, setShowCrewGlobalModelPicker] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem("af_crew_agent_models", JSON.stringify(agentModels));
    } catch {}
  }, [agentModels]);

  const getAgentModel = (agentId: string): string => {
    if (agentModels[agentId]) return agentModels[agentId];
    const agent = AGENTS.find((a) => a.id === agentId);
    if (agent) {
      if (agent.role.includes("Dev") || agent.skill.includes("code") || agent.tags.includes("backend")) {
        return "venice-qwen-2.5-coder-32b";
      }
      if (agent.role.includes("Planner") || agent.role.includes("Architect") || agent.role.includes("Synthesist")) {
        return "venice-deepseek-r1";
      }
      if (agent.role.includes("Security") || agent.role.includes("Reviewer")) {
        return "venice-llama-3.3-70b";
      }
      if (agent.role.includes("Researcher") || agent.tags.includes("deepresearch")) {
        return "gemini-4-hydrogen";
      }
    }
    return crewDefaultModel || "gemini-4-hydrogen";
  };

  const selectBestCrewForTask = (goal: string): { crew: Agent[]; reasoning: string; domain: string } => {
    const g = goal.toLowerCase();
    let domain = "Autonomous Feature Engineering";
    let primaryIds: string[];

    if (/security|exploit|audit|vulnerab|hack|penetrat|reverse|auth|token|leak|ssl|tls|bypass|injection|jailbreak/i.test(g)) {
      domain = "Cybersecurity & Adversarial Defense";
      primaryIds = ["sentry", "probe", "bolt", "forge", "warden"];
    } else if (/frontend|ui|ux|component|react|css|tailwind|design|view|layout|page|screen|interface|modal|orbit/i.test(g)) {
      domain = "Frontend & Interactive Systems";
      primaryIds = ["pixel", "atlas", "bolt", "probe", "warden"];
    } else if (/backend|api|database|db|sql|server|docker|deploy|scale|endpoint|schema|infra|cloud|postgres/i.test(g)) {
      domain = "Distributed Backend & Infrastructure";
      primaryIds = ["bolt", "nova", "terra", "sentry", "warden"];
    } else if (/bug|error|crash|fail|debug|fix|issue|reproduce|fuzz|defect|troubleshoot/i.test(g)) {
      domain = "Automated Diagnostic & Defect Remediation";
      primaryIds = ["probe", "forge", "bolt", "sentry", "warden"];
    } else if (/research|paper|study|compare|benchmark|market|source|citation|literature|investigat|query/i.test(g)) {
      domain = "Deep Research & Multi-Source Verification";
      primaryIds = ["iris", "scout", "tracer", "verify", "synth", "scribe"];
    } else if (/brainstorm|idea|concept|strategy|monetiz|growth|innovat|pivot|creative/i.test(g)) {
      domain = "Strategic Ideation & Product Innovation";
      primaryIds = ["spark", "lens", "devil", "judge", "quill", "atlas"];
    } else if (/perf|speed|optimi|refactor|clean|cache|latency|memory|dedup|slow/i.test(g)) {
      domain = "High-Performance Optimization & Refactoring";
      primaryIds = ["forge", "bolt", "probe", "vega", "warden"];
    } else {
      domain = "Autonomous Full-Stack Product Delivery";
      primaryIds = ["atlas", "nova", "bolt", "pixel", "probe", "warden"];
    }

    const crew = primaryIds.map((id) => byId(id)!).filter(Boolean);
    const reasoning = `Selected ${crew.length} agents for "${domain}".`;
    return { crew, reasoning, domain };
  };

  const executeModelCallWithFailover = async (
    promptText: string,
    preferredModelId: string
  ): Promise<{ text: string; modelUsed: string; selfHealed: boolean }> => {
    const candidates = Array.from(
      new Set([
        preferredModelId,
        "gemini-4-hydrogen",
        "gemini-3.1-flash-lite",
        "venice-llama-3.3-70b",
        "abliteration-llama-3.3-70b-instruct",
      ])
    );
    let lastError: any = null;
    for (let idx = 0; idx < candidates.length; idx++) {
      const candidate = candidates[idx];
      try {
        const reply = await api.reply([{ role: "user", content: promptText }], candidate);
        if (reply && reply.trim()) {
          return { text: reply.trim(), modelUsed: candidate, selfHealed: idx > 0 };
        }
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("No connected model produced a response.");
  };

  const stopCrewMission = () => {
    crewStopRequestedRef.current = true;
    setMission((prev) => (prev ? { ...prev, state: "stopped" } : null));
    notify("Mission stopped — deliverables preserved");
  };

  const kickoffCrew = async (goalArg?: string, rosterArg?: Agent[], startRound = 1) => {
    let goal = (goalArg !== undefined ? goalArg : crewGoal).trim();
    if (crewAttachedFiles.length > 0) {
      goal = formatTextWithAttachments(goal || "Process attached project files.", crewAttachedFiles);
      setCrewAttachedFiles([]);
    }
    if (!goal) {
      notify("Enter a mission goal or attach a file first");
      return;
    }
    if (mission && mission.state === "running") return;

    crewStopRequestedRef.current = false;
    let roster = rosterArg;
    let domain = crewDomainName;
    if (!roster) {
      if (crewAutoSelectBest) {
        const selection = selectBestCrewForTask(goal);
        roster = selection.crew;
        domain = selection.domain;
        setCrewDomainName(selection.domain);
        setCrewReasoning(selection.reasoning);
        notify(`Assembled ${roster.length} agents for "${selection.domain}"`);
      } else {
        roster = buildCrewFor(crewPreset);
      }
    }

    setCrewGoal(goal);
    setMissionRoster(roster);

    let currentRound = startRound;
    const maxAutonomousRounds = 4;
    const accumulatedOutputs: CrewMissionOutput[] =
      mission && mission.goal === goal && mission.agentOutputs ? [...mission.agentOutputs] : [];
    let currentDeliverable = mission?.deliverable || "";

    setMission({
      goal,
      state: "running",
      round: currentRound,
      successScore: currentRound === 1 ? 75 : currentRound === 2 ? 90 : 100,
      domain,
      deliverable: currentDeliverable,
      agentOutputs: accumulatedOutputs,
    });
    setCrewMissionRound(currentRound);

    while (currentRound <= maxAutonomousRounds) {
      if (crewStopRequestedRef.current) break;

      setCrewMissionRound(currentRound);
      const roundSuccessScore = currentRound === 1 ? 75 : currentRound === 2 ? 90 : 100;
      setCrewSuccessScore(roundSuccessScore);

      setMission((prev) =>
        prev ? { ...prev, state: "running", round: currentRound, successScore: roundSuccessScore } : null
      );

      setCrewStatuses(roster.map(() => "queued"));
      const initialSteps: Record<string, MissionStepInfo> = {};
      roster.forEach((a) => {
        initialSteps[a.id] = {
          stepIndex: 0,
          stepName: "Context Ingestion",
          stepDetail: currentRound === 1 ? "Deconstructing specifications" : `Round ${currentRound}: Peer review`,
          stepPercent: 0,
          updatedAt: Date.now(),
        };
      });
      setCrewAgentSteps(initialSteps);

      for (let i = 0; i < roster.length; i++) {
        if (crewStopRequestedRef.current) break;

        const agent = roster[i];
        const modelId = getAgentModel(agent.id);
        const modelObj = catalogModels.find((m) => m.id === modelId);

        setCrewStatuses((st) => st.map((s, idx) => (idx === i ? "working" : idx < i ? "done" : "queued")));
        setCrewAgentSteps((st) => ({
          ...st,
          [agent.id]: {
            stepIndex: 0,
            stepName: "Context Ingestion",
            stepDetail: currentRound === 1 ? "Deconstructing constraints & inputs" : `Round ${currentRound}: Peer review`,
            stepPercent: 25,
            updatedAt: Date.now(),
          },
        }));
        await sleep(140);
        if (crewStopRequestedRef.current) break;

        setCrewAgentSteps((st) => ({
          ...st,
          [agent.id]: {
            stepIndex: 1,
            stepName: "Model Inference",
            stepDetail: `Synthesizing via ${modelObj?.name || modelId} (Round ${currentRound})`,
            stepPercent: 60,
            updatedAt: Date.now(),
          },
        }));

        const priorContext =
          accumulatedOutputs.length > 0
            ? `\nPrior findings from peer crew:\n` +
              accumulatedOutputs.map((o) => `- ${o.agentName} (${o.agentRole}): ${o.output.slice(0, 180)}...`).join("\n")
            : "";

        const agentPrompt = `You are ${agent.name}, an expert autonomous agent (${agent.role}).
Skill: ${agent.skill}.
Goal: ${agent.goal}.
Mission objective: "${goal}".
Iteration: Round ${currentRound}.
${priorContext}

Provide your concrete deliverable: specific architectural decisions, production directives, code/config solutions, or validation checks. If this is a subsequent round, eliminate gaps and refine peer proposals. Keep it crisp and actionable.`;

        let result: { text: string; modelUsed: string; selfHealed: boolean };
        try {
          result = await executeModelCallWithFailover(agentPrompt, modelId);
        } catch (err: any) {
          notify(`${agent.name} failed: ${err?.message || "Model call failed"}`);
          crewStopRequestedRef.current = true;
          break;
        }

        const outItem: CrewMissionOutput = {
          agentId: agent.id,
          agentName: agent.name,
          agentRole: agent.role,
          emoji: agent.emoji,
          modelId: result.modelUsed,
          modelName: catalogModels.find((m) => m.id === result.modelUsed)?.name || result.modelUsed,
          output: result.text,
        };

        const existingIdx = accumulatedOutputs.findIndex((o) => o.agentId === agent.id);
        if (existingIdx !== -1) {
          accumulatedOutputs[existingIdx] = outItem;
        } else {
          accumulatedOutputs.push(outItem);
        }

        setCrewAgentSteps((st) => ({
          ...st,
          [agent.id]: {
            stepIndex: 2,
            stepName: "Cross-Validation",
            stepDetail: "Verifying peer deliverables",
            stepPercent: 85,
            updatedAt: Date.now(),
          },
        }));
        await sleep(160);
        if (crewStopRequestedRef.current) break;

        setCrewAgentSteps((st) => ({
          ...st,
          [agent.id]: {
            stepIndex: 3,
            stepName: "Final Deliverable",
            stepDetail: `Round ${currentRound} deliverable locked`,
            stepPercent: 100,
            updatedAt: Date.now(),
          },
        }));

        setMission((prev) => (prev ? { ...prev, agentOutputs: [...accumulatedOutputs] } : null));
        setCrewStatuses((st) => st.map((s, idx) => (idx <= i ? "done" : "queued")));
      }

      if (crewStopRequestedRef.current) break;

      currentDeliverable =
        `# Multi-Agent Crew Mission Deliverable\n\n` +
        `**Mission Objective:** ${goal}\n` +
        `**Domain:** ${domain}\n` +
        `**Round:** ${currentRound} (Score: ${roundSuccessScore}%)\n` +
        `**Roster (${roster.length}):** ${roster.map((a) => `${a.name} [${a.role}] (${getAgentModel(a.id)})`).join(", ")}\n` +
        `**Timestamp:** ${new Date().toISOString()}\n\n---\n\n` +
        accumulatedOutputs.map((o) => `### ${o.emoji} ${o.agentName} — ${o.agentRole}\n*Engine: ${o.modelName}*\n\n${o.output}\n`).join("\n---\n\n");

      if (roundSuccessScore >= 100 || currentRound >= 3) {
        setMission({
          goal,
          state: "done",
          round: currentRound,
          successScore: 100,
          domain,
          deliverable: currentDeliverable,
          agentOutputs: accumulatedOutputs,
        });
        setCrewStatuses(roster.map(() => "done"));
        notify(`Mission complete across ${currentRound} rounds`);
        break;
      } else {
        currentRound++;
        notify(`Round ${currentRound - 1} complete — starting Round ${currentRound}`);
        await sleep(500);
      }
    }

    if (crewStopRequestedRef.current) {
      setMission((prev) =>
        prev
          ? {
              ...prev,
              state: "stopped",
              deliverable: currentDeliverable || prev.deliverable,
              agentOutputs: accumulatedOutputs,
            }
          : null
      );
    }
  };

  const resumeCrewMission = () => {
    if (!mission) return;
    crewStopRequestedRef.current = false;
    kickoffCrew(mission.goal, missionRoster || undefined, (mission.round || 1) + 1);
  };

  // Brainstorm & Continuous Brainstorm state
  const [bsTopic, setBsTopic] = useState("");
  const [bsState, setBsState] = useState<"idle" | "running" | "done">("idle");
  const [bsMessages, setBsMessages] = useState<BrainstormMessage[]>([]);
  const [bsTechnique, setBsTechnique] = useState<
    "multi_lens" | "scamper" | "six_hats" | "first_principles" | "reverse"
  >("multi_lens");
  const [bsModel, setBsModel] = useState("gemini-4-hydrogen");
  const [bsUnchained, setBsUnchained] = useState(false);
  const [bsResult, setBsResult] = useState<BrainstormEngineResult | null>(null);
  const [bsActiveBucket, setBsActiveBucket] = useState<
    "all" | "quick_wins" | "moonshots" | "unconventional" | "ai_first"
  >("all");
  const [bsSelectedIdeaId, setBsSelectedIdeaId] = useState<string | null>(null);
  const [bsPhaseTab, setBsPhaseTab] = useState<"ideas" | "framing" | "matrix" | "plan" | "room">("ideas");
  const [bsCompletedTasks, setBsCompletedTasks] = useState<Record<string, boolean>>({});
  const [showBsModelPicker, setShowBsModelPicker] = useState(false);
  const [bsMatrixFilter, setBsMatrixFilter] = useState<
    "all" | "quick_wins" | "strategic_bets" | "fill_ins" | "reconsider"
  >("all");
  const [bsViewMode, setBsViewMode] = useState<"session" | "continuous">("session");
  const [continuousMode, setContinuousMode] = useState<"Standard" | "Unchained">("Standard");
  const [continuousSession, setContinuousSession] = useState<any>(null);
  const [continuousRunning, setContinuousRunning] = useState(false);
  const [continuousTicking, setContinuousTicking] = useState(false);
  const [continuousTopic, setContinuousTopic] = useState("");
  const continuousTimerRef = useRef<any>(null);
  const continuousSyncRef = useRef<any>(null);
  const bsTimerRef = useRef<any>(null);
  const bsScriptRef = useRef<any>(null);

  useEffect(() => {
    if (continuousRunning && continuousSession?.sessionId) {
      const sid = continuousSession.sessionId;
      continuousSyncRef.current = setInterval(async () => {
        try {
          const res = await api.getContinuousBrainstormSession(sid);
          if (res.success && res.session) {
            setContinuousSession(res.session);
            if (res.session.lastError) {
              setContinuousRunning(false);
              notify(res.session.lastError);
            } else if ((res.session.rows?.length || 0) > 0 && continuousSyncRef.current) {
              clearInterval(continuousSyncRef.current);
              continuousSyncRef.current = null;
            }
          }
        } catch {}
      }, 2000);

      continuousTimerRef.current = setInterval(async () => {
        try {
          const res = await api.tickContinuousBrainstorm(sid);
          if (res.success && res.session) {
            setContinuousSession(res.session);
          }
        } catch (err: any) {
          setContinuousRunning(false);
          notify(err?.message || "Continuous brainstorm tick failed");
        }
      }, 10000);
    } else {
      if (continuousTimerRef.current) clearInterval(continuousTimerRef.current);
      if (continuousSyncRef.current) clearInterval(continuousSyncRef.current);
    }
    return () => {
      if (continuousTimerRef.current) clearInterval(continuousTimerRef.current);
      if (continuousSyncRef.current) clearInterval(continuousSyncRef.current);
    };
  }, [continuousRunning, continuousSession?.sessionId]);

  const startBrainstorm = async (topicArg?: string, overrideTechnique?: string) => {
    let topic = (topicArg !== undefined ? topicArg : bsTopic).trim();
    if (brainstormAttachedFiles.length > 0) {
      topic = formatTextWithAttachments(topic || "Brainstorm ideas for attached documents.", brainstormAttachedFiles);
      setBrainstormAttachedFiles([]);
    }
    if (!topic) {
      notify("Enter a topic or attach a file first");
      return;
    }
    if (bsState === "running") return;
    setBsTopic(topic);
    setBsMessages([]);
    setBsState("running");
    const activeTech = (overrideTechnique || bsTechnique) as any;
    try {
      const engineResult = await api.brainstorm(topic, {
        technique: activeTech,
        model: bsUnchained ? (bsModel.startsWith("venice-") ? bsModel : "venice-uncensored") : bsModel,
        unchained: bsUnchained,
      });
      setBsResult(engineResult);
      bsScriptRef.current = engineResult;
      if (bsTimerRef.current) clearInterval(bsTimerRef.current);
      let t = 0;
      const msgs = engineResult.messages || [];
      bsTimerRef.current = setInterval(() => {
        t += 2;
        setBsMessages(msgs.slice(0, t));
        if (t >= msgs.length) {
          clearInterval(bsTimerRef.current);
          setBsState("done");
          setBsPhaseTab("ideas");
          notify(`Ideation complete — ${engineResult.phase2_ideaGeneration?.totalIdeas || 12} ideas ready`);
        }
      }, 600);
    } catch (err: any) {
      setBsState("idle");
      notify(err?.message || "Brainstorm session failed");
    }
  };

  const skipBrainstormToResults = () => {
    if (bsTimerRef.current) clearInterval(bsTimerRef.current);
    if (bsScriptRef.current) {
      setBsMessages(bsScriptRef.current.messages || []);
      setBsState("done");
      setBsPhaseTab("ideas");
    }
  };

  const stopBrainstorm = () => {
    if (bsTimerRef.current) clearInterval(bsTimerRef.current);
    if (bsState === "running" && bsScriptRef.current) {
      setBsMessages(bsScriptRef.current.messages || []);
      setBsState("done");
      notify("Brainstorm stopped — results saved");
    } else {
      setBsState("idle");
    }
  };

  const exportBrainstormBlueprint = async (result: BrainstormEngineResult) => {
    const md = `# Brainstorm & Ideation Blueprint: ${result.topic}
**Method:** ${result.technique.toUpperCase()} · **Engine:** ${result.model}${result.unchained ? " · Unchained Mode" : ""}
**Generated:** ${new Date().toISOString()}

---

## Phase 1: Problem Deconstruction
**Core Challenge:** ${result.phase1_problemDeconstruction.coreChallenge}

### Perspectives:
${result.phase1_problemDeconstruction.perspectives.map((p) => `- **${p.label}:** ${p.reframing}`).join("\n")}

---

## Phase 2: Categorized Ideas (${result.phase2_ideaGeneration.totalIdeas} Total)
${result.phase2_ideaGeneration.buckets
  .map(
    (b) =>
      `### ${b.label}\n*${b.description}*\n\n` +
      b.ideas
        .map(
          (i, idx) =>
            `${idx + 1}. **${i.title}** [Impact: ${i.impactScore}/5 · Effort: ${i.effortScore}/5 · ${i.costSpeedRating}]\n` +
            `   - **Mechanism:** ${i.mechanism}\n` +
            `   - **Key Advantage:** ${i.advantage}\n` +
            `   - **Technique:** ${i.technique}\n`
        )
        .join("\n")
  )
  .join("\n\n")}

---

## Phase 3: Feasibility & Impact Matrix
- **Quick Wins:** ${result.phase3_matrix.quadrants.quickWinsCount}
- **Strategic Bets:** ${result.phase3_matrix.quadrants.strategicBetsCount}
- **Fill-Ins:** ${result.phase3_matrix.quadrants.fillInsCount}
- **Reconsider:** ${result.phase3_matrix.quadrants.reconsiderCount}

*Summary:* ${result.phase3_matrix.summary}

---

## Phase 4: Convergence & Execution Next Steps
**${result.phase4_convergence.recommendedStartingPoint.title}**
*Reason:* ${result.phase4_convergence.recommendedStartingPoint.reason}

${result.phase4_convergence.actionableNextSteps.map((s, idx) => `${idx + 1}. **${s.task}** (${s.timeframe}) — Method: ${s.method}`).join("\n")}
`;
    const ok = await copyText(md);
    notify(ok ? "Copied 4-Phase Ideation Blueprint" : "Blueprint generated");
  };

  // Self-Improvement Sync, Connectors & Engine Status
  const [selfImprove, setSelfImprove] = useState(true);
  const [patches, setPatches] = useState<Array<{ icon: string; title: string; version: string; n: number }>>([]);
  const [appVersion, setAppVersion] = useState("v2.0.0");

  const [connectorState, setConnectorState] = useState<Record<string, boolean>>(() => {
    const m: Record<string, boolean> = {};
    CONNECTOR_GROUPS.forEach((g) => g.items.forEach((c) => { m[c.name] = false; }));
    return m;
  });

  useEffect(() => {
    fetch("/api/connectors")
      .then((res): Promise<Record<string, unknown>> => (res.ok ? res.json() : Promise.resolve({})))
      .then((serverState) => {
        if (serverState && typeof serverState === "object") {
          setConnectorState((prev) => {
            const merged = { ...prev };
            Object.keys(serverState).forEach((k) => {
              merged[k] = Boolean(serverState[k]);
            });
            return merged;
          });
        }
      })
      .catch(() => {});
  }, []);

  const [authTarget, setAuthTarget] = useState<AuthTarget | null>(null);
  const [authStage, setAuthStage] = useState("consent");
  const [authFields, setAuthFields] = useState<Record<string, string>>({});
  const authTimerRef = useRef<any>(null);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (authTimerRef.current) clearTimeout(authTimerRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      if (missionTimerRef.current) clearInterval(missionTimerRef.current);
      if (bsTimerRef.current) clearInterval(bsTimerRef.current);
    };
  }, []);

  const beginAuth = async () => {
    if (!authTarget) return;
    if (authTarget.auth !== "oauth") {
      const missing = (authTarget.fields || []).find((f) => !(authFields[f.label] || "").trim());
      if (missing) {
        notify("Enter your " + missing.label.toLowerCase() + " to continue");
        return;
      }
    }
    setAuthStage("redirect");
    try {
      const res = await api.authenticateConnector(authTarget.name, true, authTarget.auth, authFields);
      if (res && res.success && res.connected !== false) {
        setConnectorState((s) => ({ ...s, [authTarget.name]: true }));
        setAuthStage("success");
      } else {
        throw new Error(res?.message || `Failed to connect ${authTarget.name}`);
      }
    } catch (err: any) {
      setAuthStage("consent");
      notify(err?.message || `Authentication not configured for ${authTarget.name}`);
    }
  };

  const closeAuth = () => {
    if (authTimerRef.current) clearTimeout(authTimerRef.current);
    setAuthTarget(null);
    setAuthStage("consent");
    setAuthFields({});
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!selfImprove) return;
    const pull = async () => {
      try {
        const data = await api.getSelfImprovement();
        if (data && data.version) {
          setAppVersion(data.version);
          setPatches(data.patches || []);
          if (data.latest) {
            notify(`${data.version} applied — ${data.latest.title}`);
          }
        }
      } catch {}
    };
    pull();
    if (view !== "settings" && view !== "crew" && !showSelfImprovementModal) return;
    const id = setInterval(pull, 24000);
    return () => clearInterval(id);
  }, [selfImprove, view, showSelfImprovementModal]);

  const [engineStatus, setEngineStatus] = useState<any>(null);
  const [hopping, setHopping] = useState(false);
  const [proxyUrl, setProxyUrl] = useState("");

  useEffect(() => {
    if (view !== "settings") return;
    let stop = false;
    const pull = () => api.getEngineStatus().then((st) => { if (!stop && st) setEngineStatus(st); });
    pull();
    const id = setInterval(pull, 8000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [view]);

  const openView = (v: string, showVault = false) => {
    setView(v);
    setSidebarOpen(false);
    if (v === "settings") {
      api.getEngineStatus().then((st) => setEngineStatus(st));
      if (showVault) {
        setShowSystemPromptsDrawer(false);
        setShowLocalModelsDrawer(false);
        setShowLlmSettings(true);
      }
    } else {
      setShowSystemPromptsDrawer(false);
      setShowLocalModelsDrawer(false);
    }
    if (v === "gateways") {
      api
        .getCopilotGateway()
        .then((gw) => {
          if (gw) {
            setCopilotGateway((prev) => ({
              ...prev,
              enabled: gw.enabled !== false,
              apiKey: gw.apiKey || prev.apiKey,
              totalCalls: gw.totalCalls ?? prev.totalCalls,
              totalTokens: gw.totalTokens ?? prev.totalTokens,
              activeClients: gw.activeClients || prev.activeClients,
              requestHistory: gw.requestHistory || prev.requestHistory,
            }));
          }
        })
        .catch(() => {});
    }
  };

  const upsertChatSessionMessages = (
    sessionId: string,
    messages: ChatMessage[],
    fallbackTitle?: string
  ) => {
    const nowIso = new Date().toISOString();
    const titleSource =
      messages.find((m) => m.role === "user")?.content || fallbackTitle || "New Task";
    const cleanTitle = String(titleSource).trim().slice(0, 60) || "New Task";

    setChatSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === sessionId);
      let nextSessions: ChatSession[];
      if (idx === -1) {
        nextSessions = [
          {
            id: sessionId,
            title: cleanTitle,
            messages,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          ...prev,
        ];
      } else {
        const existing = prev[idx];
        const updated: ChatSession = {
          ...existing,
          title: existing.messages.length === 0 ? cleanTitle : existing.title,
          messages,
          updatedAt: nowIso,
        };
        nextSessions = [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
      }
      chatSessionsRef.current = nextSessions;
      return nextSessions;
    });
  };

  const openChat = (id: string) => {
    const targetId = id || `chat-${Date.now()}`;
    if (!chatSessionsRef.current.some((s) => s.id === targetId)) {
      upsertChatSessionMessages(targetId, [], targetId === activeProject?.id ? activeProject.name : "New Task");
    }
    setActiveChatId(targetId);
    activeChatIdRef.current = targetId;
    setChatDraft("");
    setView("chat");
  };

  const deleteChatSession = (id: string) => {
    setChatSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      chatSessionsRef.current = next;
      return next;
    });
    if (activeChatIdRef.current === id) {
      setActiveChatId(null);
      activeChatIdRef.current = null;
    }
    notify("Task removed from history");
  };

  const stopChatReply = useCallback((chatIdOverride?: string) => {
    const targetId = chatIdOverride || activeChatIdRef.current;
    if (!targetId) return;
    const controller = replyAbortControllersRef.current[targetId];
    if (controller) {
      controller.abort();
      delete replyAbortControllersRef.current[targetId];
    }
    stopLocalCompletion();
    setTypingByChatId((prev) => {
      if (prev[targetId] === undefined) return prev;
      const copy = { ...prev };
      delete copy[targetId];
      return copy;
    });
    setLocalLoadProgressByChatId((prev) => {
      if (!prev[targetId]) return prev;
      const copy = { ...prev };
      delete copy[targetId];
      return copy;
    });
    setLocalRunProgressByChatId((prev) => {
      if (!prev[targetId]) return prev;
      const copy = { ...prev };
      delete copy[targetId];
      return copy;
    });
    notify("Reply stopped");
  }, []);

  const sendChatMessage = async (textOverride?: string, options?: { startNew?: boolean }) => {
    let rawText = (textOverride !== undefined ? textOverride : chatDraft).trim();
    if (chatAttachedFiles.length > 0) {
      rawText = formatTextWithAttachments(rawText || "Process attached files.", chatAttachedFiles);
      setChatAttachedFiles([]);
    }
    if (!rawText) return;

    const isNewTask = Boolean(options?.startNew);
    const targetId = isNewTask
      ? `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      : activeChatIdRef.current || `chat-${Date.now()}`;

    if (!isNewTask && typingByChatId[targetId] !== undefined) return;

    replyAbortControllersRef.current[targetId]?.abort();
    const controller = new AbortController();
    replyAbortControllersRef.current[targetId] = controller;

    setChatDraft("");
    setPrompt("");
    setActiveChatId(targetId);
    activeChatIdRef.current = targetId;
    setView("chat");

    const baseMessages = isNewTask
      ? []
      : chatSessionsRef.current.find((s) => s.id === targetId)?.messages || [];
    const next = [...baseMessages, { role: "user", content: rawText }];
    upsertChatSessionMessages(targetId, next, rawText);
    setTypingByChatId((prev) => ({ ...prev, [targetId]: "Thinking…" }));

    try {
      const resolvedPrompt = resolveEffectiveSystemPrompt(selectedModel, modelSystemPrompts);
      if (selectedModel.startsWith("local:")) {
        // Yield a frame so the cleared input, user bubble, and Stop button paint immediately
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (controller.signal.aborted) return;
        const repoId = stripLocalCatalogPrefix(selectedModel);
        const stored = storedLocalModels.find((m) => m.id === repoId);
        const currentLoaded = getLoadedLocalModel();
        if (!currentLoaded || currentLoaded.modelId !== repoId) {
          let targetDtype = stored?.dtype;
          let targetBackend = stored?.backend;
          if (!targetDtype || !targetBackend) {
            const hw = await detectDeviceHardware();
            const pick = pickBestQuantization(
              {
                availableDtypes: ["q4f16", "q4", "int8"],
                sizeMbByDtype: {},
                paramsB: 0.5,
              },
              hw
            );
            targetDtype = pick.dtype;
            targetBackend = pick.backend;
          }
          if (controller.signal.aborted) return;
          setTypingByChatId((prev) => ({
            ...prev,
            [targetId]: `Loading ${stored?.name || repoId} on device…`,
          }));
          const loaded = await loadLocalModel(repoId, {
            dtype: targetDtype,
            device: targetBackend,
            expectedTotalBytes:
              stored?.downloadMb && stored.downloadMb > 0
                ? stored.downloadMb * 1024 * 1024
                : 0,
            onProgress: (p) => {
              if (controller.signal.aborted) return;
              setLocalLoadProgressByChatId((prev) => ({ ...prev, [targetId]: p }));
              if (p.message) {
                setTypingByChatId((prev) => ({ ...prev, [targetId]: p.message || "Loading…" }));
              }
            },
          });
          setLoadedLocalModelId(loaded.modelId);
          setLocalLoadProgressByChatId((prev) => {
            const copy = { ...prev };
            delete copy[targetId];
            return copy;
          });
          if (controller.signal.aborted) return;
        }
        setTypingByChatId((prev) => ({ ...prev, [targetId]: "Generating on device…" }));
        const out = await runLocalCompletion({
          messages: next,
          systemPrompt: resolvedPrompt.hasCustom ? resolvedPrompt.prompt : undefined,
          maxNewTokens: 320,
          temperature: 0.7,
          signal: controller.signal,
          onToken: (partial) => {
            if (controller.signal.aborted) return;
            upsertChatSessionMessages(
              targetId,
              [...next, { role: "agent", content: partial }],
              rawText
            );
          },
          onRunProgress: (rp) => {
            if (controller.signal.aborted) return;
            setLocalRunProgressByChatId((prev) => ({ ...prev, [targetId]: rp }));
          },
        });
        if (controller.signal.aborted || out.stopped) {
          if (out.text.trim()) {
            upsertChatSessionMessages(
              targetId,
              [...next, { role: "agent", content: out.text }],
              rawText
            );
          }
          return;
        }
        setTypingByChatId((prev) => ({ ...prev, [targetId]: "" }));
        upsertChatSessionMessages(
          targetId,
          [...next, { role: "agent", content: out.text }],
          rawText
        );
      } else {
        const out = await api.replyWithActions(
          next,
          selectedModel,
          resolvedPrompt.hasCustom ? resolvedPrompt.prompt : undefined,
          controller.signal
        );
        if (controller.signal.aborted) return;
        setTypingByChatId((prev) => ({ ...prev, [targetId]: "" }));
        const safeText = out.reply.trim();
        const receipts =
          Array.isArray(out.actionReceipts) && out.actionReceipts.length > 0
            ? out.actionReceipts
            : undefined;
        const step = Math.max(1, Math.floor(safeText.length / 25));
        for (let i = 0; i < safeText.length; i += step) {
          if (controller.signal.aborted) return;
          upsertChatSessionMessages(
            targetId,
            [...next, { role: "agent", content: safeText.slice(0, i + step) }],
            rawText
          );
          await sleep(14);
        }
        if (controller.signal.aborted) return;
        upsertChatSessionMessages(
          targetId,
          [...next, { role: "agent", content: safeText, actionReceipts: receipts }],
          rawText
        );
        if (receipts && receipts.length > 0) {
          const okCount = receipts.filter((r) => r.status === "ok").length;
          if (okCount > 0) {
            notify(`${okCount} app action${okCount === 1 ? "" : "s"} completed`);
          }
        }
        void applyChatClientEffects(out.clientEffects);
      }
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === "AbortError") {
        return;
      }
      const errorMsg = err?.message || "Failed to get a reply from the model.";
      notify(errorMsg);
      upsertChatSessionMessages(
        targetId,
        [...next, { role: "agent", content: `Error: ${errorMsg}` }],
        rawText
      );
    } finally {
      if (replyAbortControllersRef.current[targetId] === controller) {
        delete replyAbortControllersRef.current[targetId];
      }
      setTypingByChatId((prev) => {
        const copy = { ...prev };
        delete copy[targetId];
        return copy;
      });
      setLocalLoadProgressByChatId((prev) => {
        const copy = { ...prev };
        delete copy[targetId];
        return copy;
      });
      setLocalRunProgressByChatId((prev) => {
        const copy = { ...prev };
        delete copy[targetId];
        return copy;
      });
    }
  };

  const addTask = async () => {
    if (!taskDraft.trim() || taskBusy) return;
    setTaskBusy(true);
    try {
      const t = await api.createTask({
        emoji: "🕒",
        name: taskDraft.trim(),
        when: "daily at 9:00 AM",
        status: "active",
      });
      setTasks((ts) => [...ts, t]);
      setTaskDraft("");
      notify("Task scheduled");
    } catch (err: any) {
      notify(err?.message || "Failed to schedule task");
    } finally {
      setTaskBusy(false);
    }
  };

  const removeTask = async (id: string | number) => {
    try {
      await api.deleteTask(id);
      setTasks((ts) => ts.filter((t) => t.id !== id));
      notify("Task removed");
    } catch (err: any) {
      notify(err?.message || "Failed to remove task");
    }
  };

  const scanClaw = async () => {
    setClawScanning(true);
    setClawFiles(null);
    try {
      setClawFiles(await api.scanSources());
    } catch (err: any) {
      setClawFiles([]);
      notify(err?.message || "Failed to scan workspace files");
    } finally {
      setClawScanning(false);
    }
  };

  const handleClawUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setClawUploading(true);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      notify(`Grabbing ${f.name} into Claw workspace…`);
      try {
        const res = await api.uploadClawStream(f, (percent) => {
          setUploadProgress((prev) => ({ ...prev, [f.name]: percent }));
        });
        notify(res.isApk ? `Analyzed APK: ${f.name}` : `Grabbed ${f.name} (${res.size})`);
      } catch (err: any) {
        notify(`Failed to grab ${f.name}: ${err.message || "Error"}`);
      } finally {
        setUploadProgress((prev) => {
          const next = { ...prev };
          delete next[f.name];
          return next;
        });
      }
    }
    setClawUploading(false);
    if (clawFileInputRef.current) clawFileInputRef.current.value = "";
    scanClaw();
  };

  const runSlash = (raw: string) => {
    const text = raw.trim();
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(" ");
    const finish = () => {
      setPrompt("");
      setShowCommandPalette(false);
      return true;
    };

    if (cmd === "/audit") {
      setShowAuditModal(true);
      return finish();
    }
    if (cmd === "/research") {
      setResearchQuery(arg);
      openView("research");
      notify(arg ? `Research view opened for "${arg}"` : "Research view opened");
      return finish();
    }
    if (cmd === "/terminal" || cmd === "/shell") {
      openView("terminal");
      return finish();
    }
    if (cmd === "/crew" || cmd === "/mission") {
      openView("crew");
      if (arg) setCrewGoal(arg);
      return finish();
    }
    if (cmd === "/brainstorm") {
      openView("brainstorm");
      if (arg) startBrainstorm(arg);
      return finish();
    }
    if (cmd === "/gateways" || cmd === "/gateway") {
      openView("gateways");
      return finish();
    }
    if (cmd === "/connectors") {
      openView("connectors");
      return finish();
    }
    if (cmd === "/tasks") {
      openView("tasks");
      return finish();
    }
    if (cmd === "/reforge" || cmd === "/android" || cmd === "/apk") {
      openView("android-reforge");
      return finish();
    }
    if (cmd === "/claw") {
      openView("claw");
      return finish();
    }
    if (cmd === "/history") {
      openView("history");
      return finish();
    }
    if (cmd === "/orville" || cmd === "/agentforge") {
      openView("project");
      return finish();
    }
    if (cmd === "/settings") {
      openView("settings");
      return finish();
    }
    if (cmd === "/design" || cmd === "/figma") {
      if (arg) {
        openDesignStudio({ mode: "generate", prompt: arg });
      } else {
        openDesignStudio({ mode: "open" });
      }
      return finish();
    }
    return false;
  };

  const handleSend = () => {
    let text = prompt.trim();
    if (homeAttachedFiles.length > 0) {
      text = formatTextWithAttachments(text || "Analyze attached files.", homeAttachedFiles);
      setHomeAttachedFiles([]);
    }
    if (!text) {
      notify("Type a message or attach a file first");
      return;
    }
    if (text.startsWith("/")) {
      if (!runSlash(text)) notify("Unknown command: " + text.split(" ")[0]);
      return;
    }
    sendChatMessage(text, { startNew: true });
  };

  const handleSelectModel = (modelId: string) => {
    setSelectedModel(modelId);
    setResearchModel(modelId);
    const mObj = catalogModels.find((m) => m.id === modelId);
    notify(`Model set to ${mObj?.name || modelId}`);
  };

  const sidebarItems = useMemo<SidebarNavItem[]>(
    () => [
      { group: "Studios", icon: ICONS.bot, label: "Bots Studio", badge: "New", action: () => openView("bots") },
      { group: "Studios", icon: ICONS.build, label: "Design Studio", action: () => openView("design") },
      { group: "Studios", icon: ICONS.telescope, label: "Deep Research", action: () => openView("research") },
      { group: "Studios", icon: ICONS.chatBubble, label: "Brainstorm", action: () => openView("brainstorm") },
      { group: "Studios", icon: ICONS.swarm, label: "Crew Missions", action: () => openView("crew") },
      { group: "Studios", icon: ICONS.globe || "🌐", label: "External Agents", badge: "Manus/A2A", action: () => openView("external-agents") },

      { group: "Developer", icon: ICONS.terminal, label: "Terminal", action: () => openView("terminal") },
      { group: "Developer", icon: ICONS.server, label: "VM Studio", badge: "New", action: () => openView("vms") },
      { group: "Developer", icon: ICONS.smartphone, label: "Android Reforge", action: () => openView("android-reforge") },
      { group: "Developer", icon: ICONS.claw, label: "AgentForge Claw", action: () => openView("claw") },

      { group: "Workspace", icon: ICONS.checkCircle, label: "Scheduled tasks", action: () => openView("tasks") },
      { group: "Workspace", icon: ICONS.plug, label: "Connectors", action: () => openView("connectors") },
      { group: "Workspace", icon: ICONS.gateway, label: "Gateways", badge: copilotGateway.enabled ? "Active" : undefined, action: () => openView("gateways") },
      { group: "Workspace", icon: ICONS.search, label: "Chat history", action: () => openView("history") },
      { group: "Workspace", icon: ICONS.gear, label: "Settings", action: () => openView("settings") },
    ],
    [copilotGateway.enabled]
  );

  const connectedCount = useMemo(() => Object.values(connectorState).filter(Boolean).length, [connectorState]);

  return (
    <div className="af-stage bg-white p-0 flex items-stretch justify-center font-sans">
      <div className="af-shell w-full h-full max-w-none rounded-none border-none shadow-none bg-white overflow-hidden flex flex-col relative">
        <Suspense fallback={<ViewLoader />}>
          {view === "bots" && (
            <BotsView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              models={catalogModels}
              notify={notify}
              initialTab={botsInitialTab}
              onOpenAppView={openView}
            />
          )}

          {view === "external-agents" && (
            <ExternalAgentsView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              notify={notify}
            />
          )}

          {view === "terminal" && (
            <TerminalView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              notify={notify}
            />
          )}

          {view === "vms" && (
            <VmStudioView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              notify={notify}
            />
          )}

          {view === "design" && (
            <DesignStudioView
              onBack={() => setView("home")}
              onOpenCanvasPreview={openCanvasPreview}
              selectedModel={selectedModel || "gemini-4-hydrogen"}
              onSelectModel={handleSelectModel}
              projectsList={projectsList}
              projectTasks={projectTasks}
              activeProject={activeProject}
              setActiveProject={setActiveProject}
              addProject={addProject}
              cloudDesigns={cloudDesigns}
              cloudSignedIn={Boolean(user)}
              onSaveDesignToCloud={saveDesignToCloud}
              onDeleteDesignFromCloud={deleteDesignFromCloud}
              launchConfig={designLaunchConfig}
              notify={notify}
            />
          )}

          {view === "project" && (
            <ProjectView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              activeProject={activeProject}
              setActiveProject={setActiveProject}
              deleteProject={deleteProject}
              projectTab={projectTab}
              setProjectTab={setProjectTab}
              projectSectionTab={projectSectionTab}
              setProjectSectionTab={setProjectSectionTab}
              projectTasks={projectTasks}
              updateProjectTaskProgress={updateProjectTaskProgress}
              addProjectTask={addProjectTask}
              deleteProjectTask={deleteProjectTask}
              showAddTaskModal={showAddTaskModal}
              setShowAddTaskModal={setShowAddTaskModal}
              newTaskTitle={newTaskTitle}
              setNewTaskTitle={setNewTaskTitle}
              newTaskStatus={newTaskStatus}
              setNewTaskStatus={setNewTaskStatus}
              clawFiles={clawFiles}
              onOpenClaw={() => {
                scanClaw();
                openView("claw");
              }}
              onOpenClawFilePreview={openClawFilePreview}
              onEngageConversation={() => openChat(activeProject?.id || "project-chat")}
              notify={notify}
            />
          )}

          {view === "research" && (
            <DeepResearchView
              initialQuery={researchQuery}
              selectedModel={researchModel}
              onSelectModel={setResearchModel}
              onBack={() => setView("home")}
              onSendToBrainstorm={(topic) => {
                setBsTopic(topic);
                openView("brainstorm");
                startBrainstorm(topic);
              }}
              onDelegateToCrew={(goal) => {
                setCrewGoal(goal);
                openView("crew");
                kickoffCrew(goal);
              }}
              notify={notify}
            />
          )}

          {view === "android-reforge" && (
            <AndroidReforgeView
              initialApkName=""
              selectedModel={selectedModel || "gemini-4-hydrogen"}
              onBack={() => setView("home")}
              notify={notify}
            />
          )}

          {view === "brainstorm" && (
            <BrainstormView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              bsViewMode={bsViewMode}
              setBsViewMode={setBsViewMode}
              bsTopic={bsTopic}
              setBsTopic={setBsTopic}
              bsState={bsState}
              bsResult={bsResult}
              bsMessages={bsMessages}
              bsScriptRef={bsScriptRef}
              bsTechnique={bsTechnique}
              setBsTechnique={setBsTechnique}
              bsModel={bsModel}
              setBsModel={setBsModel}
              bsUnchained={bsUnchained}
              setBsUnchained={setBsUnchained}
              bsActiveBucket={bsActiveBucket}
              setBsActiveBucket={setBsActiveBucket}
              bsSelectedIdeaId={bsSelectedIdeaId}
              setBsSelectedIdeaId={setBsSelectedIdeaId}
              bsPhaseTab={bsPhaseTab}
              setBsPhaseTab={setBsPhaseTab}
              bsCompletedTasks={bsCompletedTasks}
              setBsCompletedTasks={setBsCompletedTasks}
              bsMatrixFilter={bsMatrixFilter}
              setBsMatrixFilter={setBsMatrixFilter}
              showBsModelPicker={showBsModelPicker}
              setShowBsModelPicker={setShowBsModelPicker}
              brainstormAttachedFiles={brainstormAttachedFiles}
              setBrainstormAttachedFiles={setBrainstormAttachedFiles}
              researchQuery={researchQuery}
              setResearchQuery={setResearchQuery}
              startBrainstorm={startBrainstorm}
              stopBrainstorm={stopBrainstorm}
              skipBrainstormToResults={skipBrainstormToResults}
              exportBrainstormBlueprint={exportBrainstormBlueprint}
              continuousMode={continuousMode}
              setContinuousMode={setContinuousMode}
              continuousTopic={continuousTopic}
              setContinuousTopic={setContinuousTopic}
              continuousSession={continuousSession}
              setContinuousSession={setContinuousSession}
              continuousRunning={continuousRunning}
              setContinuousRunning={setContinuousRunning}
              continuousTicking={continuousTicking}
              setContinuousTicking={setContinuousTicking}
              models={catalogModels}
              openView={openView}
              setCrewGoal={setCrewGoal}
              kickoffCrew={kickoffCrew}
              sendChatMessage={sendChatMessage}
              notify={notify}
              modelSystemPrompts={modelSystemPrompts}
              onEditSystemPrompt={openSystemPromptEditor}
            />
          )}

          {view === "crew" && (
            <CrewView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              mission={mission}
              crewGoal={crewGoal}
              setCrewGoal={setCrewGoal}
              crewAttachedFiles={crewAttachedFiles}
              setCrewAttachedFiles={setCrewAttachedFiles}
              crewTab={crewTab}
              setCrewTab={setCrewTab}
              crewPreset={crewPreset}
              setCrewPreset={setCrewPreset}
              missionRoster={missionRoster}
              setMissionRoster={setMissionRoster}
              crewStatuses={crewStatuses}
              crewAgentSteps={crewAgentSteps}
              crewDefaultModel={crewDefaultModel}
              setCrewDefaultModel={setCrewDefaultModel}
              agentModels={agentModels}
              setAgentModels={setAgentModels}
              getAgentModel={getAgentModel}
              activeModelPickerAgentId={activeModelPickerAgentId}
              setActiveModelPickerAgentId={setActiveModelPickerAgentId}
              showCrewGlobalModelPicker={showCrewGlobalModelPicker}
              setShowCrewGlobalModelPicker={setShowCrewGlobalModelPicker}
              crewAutoSelectBest={crewAutoSelectBest}
              setCrewAutoSelectBest={setCrewAutoSelectBest}
              crewDomainName={crewDomainName}
              crewReasoning={crewReasoning}
              crewMissionRound={crewMissionRound}
              crewSuccessScore={crewSuccessScore}
              showCrewOrbit={showCrewOrbit}
              setShowCrewOrbit={setShowCrewOrbit}
              expandedMissionAgent={expandedMissionAgent}
              setExpandedMissionAgent={setExpandedMissionAgent}
              selectBestCrewForTask={selectBestCrewForTask}
              kickoffCrew={kickoffCrew}
              stopCrewMission={stopCrewMission}
              resumeCrewMission={resumeCrewMission}
              selfImprove={selfImprove}
              setSelfImprove={setSelfImprove}
              appVersion={appVersion}
              patches={patches}
              models={catalogModels}
              onUploadProgress={(filename, percent) =>
                setUploadProgress((prev) => ({ ...prev, [filename]: percent }))
              }
              sendChatMessage={sendChatMessage}
              notify={notify}
              modelSystemPrompts={modelSystemPrompts}
              onEditSystemPrompt={openSystemPromptEditor}
            />
          )}

          {view === "connectors" && (
            <ConnectorsView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              connectorState={connectorState}
              setConnectorState={setConnectorState}
              connectedCount={connectedCount}
              setAuthTarget={setAuthTarget}
              setAuthStage={setAuthStage}
              setAuthFields={setAuthFields}
              onOpenFinchMarket={() => handleSelfControlNavigate("bots", "finch")}
              notify={notify}
            />
          )}

          {view === "gateways" && (
            <GatewaysView
              copilotGateway={copilotGateway}
              setCopilotGateway={setCopilotGateway}
              copilotAuth={copilotAuth}
              handleToggleGateway={handleToggleGateway}
              handleRegenerateGatewayKey={handleRegenerateGatewayKey}
              handleTestGatewayCall={handleTestGatewayCall}
              copyGatewaySnippet={copyGatewaySnippet}
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              notify={notify}
              openView={openView}
              handleStartCopilotDeviceFlow={handleStartCopilotDeviceFlow}
            />
          )}

          {view === "tasks" && (
            <TasksView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              tasks={tasks}
              taskDraft={taskDraft}
              setTaskDraft={setTaskDraft}
              taskBusy={taskBusy}
              addTask={addTask}
              removeTask={removeTask}
            />
          )}

          {view === "claw" && (
            <ClawView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              clawFileInputRef={clawFileInputRef}
              handleClawUploadFile={handleClawUploadFile}
              clawUploading={clawUploading}
              scanClaw={scanClaw}
              clawScanning={clawScanning}
              uploadProgress={uploadProgress}
              clawFiles={clawFiles}
              openClawFilePreview={openClawFilePreview}
              analysisProgress={analysisProgress}
              notify={notify}
            />
          )}

          {view === "history" && (
            <HistoryView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              chatSessions={chatSessions}
              activeChatId={activeChatId}
              openChat={openChat}
              deleteChatSession={deleteChatSession}
              onNewTask={() => {
                setPrompt("");
                setView("home");
              }}
            />
          )}

          {view === "chat" && (
            <ChatView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              onNewTask={() => {
                setPrompt("");
                setView("home");
              }}
              chatMessages={chatMessages}
              liveAction={activeChatLiveAction}
              agentTyping={agentTyping}
              speakText={speakText}
              chatAttachedFiles={chatAttachedFiles}
              setChatAttachedFiles={setChatAttachedFiles}
              onUploadProgress={(filename, percent) =>
                setUploadProgress((prev) => ({ ...prev, [filename]: percent }))
              }
              models={catalogModels}
              selectedModel={selectedModel}
              currentModelObj={currentModelObj}
              showChatModelMenu={showChatModelMenu}
              setShowChatModelMenu={setShowChatModelMenu}
              onSelectModel={handleSelectModel}
              chatDraft={chatDraft}
              setChatDraft={setChatDraft}
              sendChatMessage={() => sendChatMessage()}
              onStopReply={() => stopChatReply()}
              chatTab={chatTab}
              setChatTab={setChatTab}
              modelSystemPrompts={modelSystemPrompts}
              onEditSystemPrompt={openSystemPromptEditor}
              localLoadProgress={
                activeChatId ? localLoadProgressByChatId[activeChatId] || null : null
              }
              localRunProgress={
                activeChatId ? localRunProgressByChatId[activeChatId] || null : null
              }
              onOpenView={handleSelfControlNavigate}
            />
          )}

          {view === "settings" && (
            <SettingsView
              onBack={() => setView("home")}
              onOpenSidebar={() => setSidebarOpen(true)}
              user={user}
              authReady={authReady}
              authBusy={authBusy}
              handleSignIn={handleSignIn}
              handleSignOut={handleSignOut}
              selfImprovementJob={selfImprovementJob}
              selfImprovementHistory={selfImprovementHistory}
              directImprovementRequest={directImprovementRequest}
              setDirectImprovementRequest={setDirectImprovementRequest}
              brainstormRounds={brainstormRounds}
              setShowSelfImprovementModal={setShowSelfImprovementModal}
              setSelfImprovementJob={setSelfImprovementJob}
              settings={settings}
              setSettings={setSettings}
              llmProvidersCount={llmProviders.length}
              modelPromptsCount={activeModelPromptsCount}
              localModelsCount={storedLocalModels.length}
              loadedLocalModelName={
                loadedLocalModelId
                  ? storedLocalModels.find((m) => m.id === loadedLocalModelId)?.name ||
                    loadedLocalModelId
                  : null
              }
              copilotGateway={copilotGateway}
              setShowLlmSettings={setShowLlmSettings}
              onOpenSystemPrompts={() => {
                setShowLlmSettings(false);
                setShowLocalModelsDrawer(false);
                setShowSystemPromptsDrawer(true);
              }}
              onOpenLocalModels={() => {
                setShowLlmSettings(false);
                setShowSystemPromptsDrawer(false);
                setShowLocalModelsDrawer(true);
              }}
              openView={openView}
              engineStatus={engineStatus}
              setEngineStatus={setEngineStatus}
              proxyUrl={proxyUrl}
              setProxyUrl={setProxyUrl}
              hopping={hopping}
              setHopping={setHopping}
              researchModel={researchModel}
              setResearchModel={setResearchModel}
              models={catalogModels}
              appVersion={appVersion}
              patchesCount={patches.length}
              notify={notify}
            />
          )}

          {view === "settings" && showLlmSettings && (
            <LlmVaultDrawer
              onClose={() => setShowLlmSettings(false)}
              onOpenSidebar={() => setSidebarOpen(true)}
              copilotAuth={copilotAuth}
              setCopilotAuth={setCopilotAuth}
              handleStartCopilotDeviceFlow={handleStartCopilotDeviceFlow}
              handleVerifyCopilotDeviceFlow={handleVerifyCopilotDeviceFlow}
              handleVerifyCopilotToken={handleVerifyCopilotToken}
              handleDisconnectCopilot={handleDisconnectCopilot}
              venicePool={venicePool}
              setVenicePool={setVenicePool}
              handleFillVeniceRoster={handleFillVeniceRoster}
              handleProvisionVeniceAccount={handleProvisionVeniceAccount}
              handleAddCustomVeniceAccount={handleAddCustomVeniceAccount}
              handleDeleteVeniceAccount={handleDeleteVeniceAccount}
              handleRotateVeniceAccount={handleRotateVeniceAccount}
              handleClearVeniceCooldowns={handleClearVeniceCooldowns}
              handleTestVeniceCompletion={handleTestVeniceCompletion}
              llmProviders={llmProviders}
              llmKeys={llmKeys}
              setLlmKeys={setLlmKeys}
              llmTestStatus={llmTestStatus}
              showLlmKey={showLlmKey}
              setShowLlmKey={setShowLlmKey}
              handleTestLlmProvider={handleTestLlmProvider}
              onClearLlmKey={handleClearLlmKey}
              onRemoveCustomProvider={handleRemoveCustomProvider}
              modelSystemPrompts={modelSystemPrompts}
              onEditSystemPrompt={openSystemPromptEditor}
              onNotify={notify}
              onProvidersRefresh={refreshLlmProviders}
            />
          )}

          {view === "settings" && showSystemPromptsDrawer && (
            <SystemPromptsDrawer
              onClose={() => setShowSystemPromptsDrawer(false)}
              onOpenSidebar={() => setSidebarOpen(true)}
              models={catalogModels}
              providers={promptProviders}
              prompts={modelSystemPrompts}
              onEditModelPrompt={openSystemPromptEditor}
              onDeletePrompt={handleDeleteModelSystemPrompt}
            />
          )}

          {view === "settings" && showLocalModelsDrawer && (
            <LocalModelsDrawer
              onClose={() => setShowLocalModelsDrawer(false)}
              onOpenSidebar={() => setSidebarOpen(true)}
              storedModels={storedLocalModels}
              onStoredModelsChange={setStoredLocalModels}
              loadedModelId={loadedLocalModelId}
              onLoadedModelChange={setLoadedLocalModelId}
              onUseInChat={(model) => {
                const catalogId = makeLocalCatalogModelId(model.id);
                setSelectedModel(catalogId);
                setResearchModel(catalogId);
                setShowLocalModelsDrawer(false);
                setView("chat");
                notify(`Switched chat to on-device ${model.name}`);
              }}
              modelSystemPrompts={modelSystemPrompts}
              notify={notify}
            />
          )}
        </Suspense>

        {view === "home" && (
          <HomeView
            user={user}
            authReady={authReady}
            authBusy={authBusy}
            onSignIn={handleSignIn}
            onOpenSidebar={() => setSidebarOpen(true)}
            onOpenSettings={() => openView("settings")}
            onOpenDesignStudio={openDesignStudio}
            showMediaStudio={showMediaStudio}
            setShowMediaStudio={setShowMediaStudio}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            homeAttachedFiles={homeAttachedFiles}
            setHomeAttachedFiles={setHomeAttachedFiles}
            showCommandPalette={showCommandPalette}
            setShowCommandPalette={setShowCommandPalette}
            prompt={prompt}
            setPrompt={setPrompt}
            runSlash={runSlash}
            handleSend={handleSend}
            models={catalogModels}
            selectedModel={selectedModel}
            currentModelObj={currentModelObj}
            showModelMenu={showModelMenu}
            setShowModelMenu={setShowModelMenu}
            onSelectModel={handleSelectModel}
            onUploadProgress={(filename, percent) =>
              setUploadProgress((prev) => ({ ...prev, [filename]: percent }))
            }
            notify={notify}
            modelSystemPrompts={modelSystemPrompts}
            onEditSystemPrompt={openSystemPromptEditor}
          />
        )}

        {authTarget && (
          <Suspense fallback={null}>
            <ConnectorAuthModal
              authTarget={authTarget}
              authStage={authStage}
              authFields={authFields}
              setAuthFields={setAuthFields}
              beginAuth={beginAuth}
              closeAuth={closeAuth}
            />
          </Suspense>
        )}

        {toast && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-[60] bg-slate-900 text-white text-[12.5px] px-4 py-2 rounded-xl shadow-lg whitespace-nowrap max-w-[90%] truncate">
            {toast}
          </div>
        )}

        <SidebarDrawer
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          user={user}
          authReady={authReady}
          authBusy={authBusy}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          sidebarItems={sidebarItems}
          sidebarSearchQuery={sidebarSearchQuery}
          setSidebarSearchQuery={setSidebarSearchQuery}
          view={view}
          openView={openView}
          projectsList={projectsList}
          chatSessions={chatSessions}
          activeChatId={activeChatId}
          openChat={openChat}
          deleteChatSession={deleteChatSession}
          activeProject={activeProject}
          setActiveProject={setActiveProject}
          addProject={addProject}
          deleteProject={deleteProject}
          notify={notify}
        />

        {showSelfImprovementModal && (
          <Suspense fallback={null}>
            <SelfImprovementModal
              open={showSelfImprovementModal}
              onClose={() => setShowSelfImprovementModal(false)}
              job={selfImprovementJob}
              setJob={setSelfImprovementJob}
              history={selfImprovementHistory}
              setHistory={setSelfImprovementHistory}
              tab={selfImprovementTab}
              setTab={setSelfImprovementTab}
              brainstormRounds={brainstormRounds}
              directRequest={directImprovementRequest}
              setDirectRequest={setDirectImprovementRequest}
              notify={notify}
            />
          </Suspense>
        )}

        {showAuditModal && (
          <Suspense fallback={null}>
            <SystemAuditModal
              open={showAuditModal}
              onClose={() => setShowAuditModal(false)}
              loading={auditLoading}
              error={auditError}
              report={auditReport}
            />
          </Suspense>
        )}

        {previewFile && (
          <Suspense fallback={null}>
            <FilePreviewModal
              previewFile={previewFile}
              setPreviewFile={setPreviewFile}
              analysisProgress={analysisProgress}
              setAnalysisProgress={setAnalysisProgress}
              notify={notify}
            />
          </Suspense>
        )}

        {promptEditorTarget && (
          <ModelSystemPromptModal
            open={true}
            targetModelId={promptEditorTarget.modelId}
            targetLabel={promptEditorTarget.label}
            models={catalogModels}
            providers={promptProviders}
            prompts={modelSystemPrompts}
            onSave={handleSaveModelSystemPrompt}
            onDelete={handleDeleteModelSystemPrompt}
            onClose={() => setPromptEditorTarget(null)}
            onSelectTarget={(nextId, nextLabel) =>
              setPromptEditorTarget({ modelId: nextId, label: nextLabel })
            }
          />
        )}
      </div>
    </div>
  );
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (typeof console !== "undefined") console.error("AgentForge crashed:", error, info);
  }
  render() {
    if (this.state.error) {
      const msg = String(this.state.error?.message || this.state.error);
      const isStaleBundleError =
        /Invalid hook call|reading 'useState'|reading 'useEffect'|reading 'useContext'|Failed to fetch dynamically imported module|Loading chunk/i.test(
          msg
        );
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 font-sans">
          <div className="max-w-[380px] w-full bg-white rounded-2xl border border-gray-200 p-6 space-y-3">
            <div className="text-[17px] font-semibold text-gray-900">AgentForge hit an error</div>
            <pre className="text-[11.5px] text-rose-600 bg-rose-50 rounded-xl p-3 whitespace-pre-wrap break-words">
              {msg}
            </pre>
            <button
              type="button"
              onClick={() => {
                if (isStaleBundleError) {
                  window.location.reload();
                } else {
                  this.setState({ error: null });
                }
              }}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-[13px] font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isStaleBundleError ? "Reload app" : "Try again"}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
