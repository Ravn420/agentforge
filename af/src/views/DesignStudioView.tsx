import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import api from "../api";
import type { ProjectSummary, ProjectTaskItem } from "../hooks/useFirestoreWorkspace";
import {
  alignNodesInParent,
  applyVariablesToTree,
  collectDocumentComponents,
  createEmptyDocument,
  deleteNodeById,
  DESIGN_KIT_PRESETS,
  detachInstanceNode,
  duplicateNodeById,
  exportW3CDesignTokens,
  findParentNode,
  insertChildNode,
  instantiateComponentNode,
  moveNodeSibling,
  moveNodeToParent,
  syncInstancesWithMaster,
  uid,
  updateNodeById,
  VIEWPORT_DIMENSIONS,
  type AlignCommand,
  type AssetComponentDefinition,
  type DesignAvailableModel,
  type DesignDocument,
  type DesignKitId,
  type DesignNode,
  type DesignPage,
  type DesignVariables,
  type DesignViewport,
  type ProjectDesignScanResult,
} from "../shared/figmaTypes";
import { compileNodeToHtmlCss } from "../utils/figmaCodegen";
import {
  auditDesignTreeIntegrity,
  hydrateSkeleCodeToDesignNode,
  recoverDesignTokens,
  repairLayoutDriftAndContrast,
  simulateTreeLayoutAtWidth,
  type DesignCorpusEntry,
} from "../utils/figmaLayoutEngine";
import { copyText } from "../utils/clipboard";
import {
  buildNodeIndex,
  buildPrimitiveNode,
  FALLBACK_GUI_MODELS,
  loadLocalDocs,
  saveLocalDocs,
  scaleSpacingRecursive,
  type PrimitiveKind,
} from "../utils/designHelpers";
import { DesignCanvasNode } from "../components/design/DesignCanvasNode";
import { DesignLayersAndAssets } from "../components/design/DesignLayersAndAssets";
import { DesignInspectorPanel } from "../components/design/DesignInspectorPanel";
import { DesignModelSelect, DesignProjectPicker } from "../components/design/DesignProjectPicker";
import { DesignBlankLanding } from "../components/design/DesignBlankLanding";
import { DesignFirstDraftModal } from "../components/design/DesignFirstDraftModal";
import {
  DesignMobileDockAndSheet,
  type MobileStudioDrawer,
} from "../components/design/DesignMobileDockAndSheet";
import { DesignPrototypeModal } from "../components/design/DesignPrototypeModal";

export interface DesignStudioLaunchConfig {
  mode: "blank" | "generate" | "open";
  prompt?: string;
  kit?: DesignKitId;
  viewport?: DesignViewport;
  themeMode?: "light" | "dark";
  docId?: string;
  nonce: number;
}

interface DesignStudioViewProps {
  onBack: () => void;
  onOpenCanvasPreview?: (url?: string) => void;
  selectedModel: string;
  onSelectModel?: (modelId: string) => void;
  projectsList?: ProjectSummary[];
  projectTasks?: ProjectTaskItem[];
  activeProject?: ProjectSummary | null;
  setActiveProject?: (project: ProjectSummary | null) => void;
  addProject?: (name: string) => Promise<ProjectSummary>;
  cloudDesigns?: DesignDocument[];
  cloudSignedIn?: boolean;
  onSaveDesignToCloud?: (doc: DesignDocument) => Promise<boolean>;
  onDeleteDesignFromCloud?: (id: string) => Promise<void>;
  launchConfig?: DesignStudioLaunchConfig | null;
  notify: (msg: string) => void;
}

export const DesignStudioView: React.FC<DesignStudioViewProps> = ({
  onBack,
  onOpenCanvasPreview,
  selectedModel,
  onSelectModel,
  projectsList = [],
  projectTasks = [],
  activeProject = null,
  setActiveProject,
  addProject,
  cloudDesigns = [],
  cloudSignedIn = false,
  onSaveDesignToCloud,
  onDeleteDesignFromCloud,
  launchConfig,
  notify,
}) => {
  const [openDocs, setOpenDocs] = useState<DesignDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>("");
  const doc: DesignDocument | null = useMemo(
    () => openDocs.find((d) => d.id === activeDocId) || openDocs[0] || null,
    [openDocs, activeDocId]
  );

  useEffect(() => {
    if (openDocs.length === 0) {
      if (activeDocId) setActiveDocId("");
      return;
    }
    if (!activeDocId || !openDocs.some((d) => d.id === activeDocId)) {
      setActiveDocId(openDocs[0].id);
    }
  }, [activeDocId, openDocs]);

  const [savedDocs, setSavedDocs] = useState<DesignDocument[]>(() => loadLocalDocs());

  const cloudDocIds = useMemo(() => new Set(cloudDesigns.map((d) => d.id)), [cloudDesigns]);

  const allSavedDocs = useMemo(() => {
    const map = new Map<string, DesignDocument>();
    for (const d of [...cloudDesigns, ...savedDocs]) {
      const existing = map.get(d.id);
      if (!existing || (d.updatedAt || "") > (existing.updatedAt || "")) {
        map.set(d.id, d);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.updatedAt || "").localeCompare(a.updatedAt || "")
    );
  }, [cloudDesigns, savedDocs]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<"select" | "hand">("select");
  const [showLayoutGuides, setShowLayoutGuides] = useState<boolean>(true);
  const [showPrototype, setShowPrototype] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(() =>
    typeof window !== "undefined" && window.innerWidth < 768 ? 0.9 : 0.75
  );
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  const [historyPast, setHistoryPast] = useState<DesignDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<DesignDocument[]>([]);

  const [showFirstDraftModal, setShowFirstDraftModal] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState("");
  const [studioInputPrompt, setStudioInputPrompt] = useState("");
  const [draftKit, setDraftKit] = useState<DesignKitId>("simple-ds");
  const [draftViewport, setDraftViewport] = useState<DesignViewport>(() =>
    typeof window !== "undefined" && window.innerWidth < 768 ? "mobile" : "desktop"
  );
  const [draftMode, setDraftMode] = useState<"light" | "dark">("light");
  const [aiBusy, setAiBusy] = useState(false);
  const [implementBusy, setImplementBusy] = useState(false);
  const [lastAiExplanation, setLastAiExplanation] = useState("");
  const [showDocsMenu, setShowDocsMenu] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<MobileStudioDrawer>(null);
  const [previewWidth, setPreviewWidth] = useState<number | null>(null);
  const [corpusEntries, setCorpusEntries] = useState<DesignCorpusEntry[]>([]);
  const [corpusBusy, setCorpusBusy] = useState(false);

  const [availableGuiModels, setAvailableGuiModels] =
    useState<DesignAvailableModel[]>(FALLBACK_GUI_MODELS);
  const [designModel, setDesignModel] = useState<string>(selectedModel || "gemini-4-hydrogen");

  const [selectedDesignProject, setSelectedDesignProject] = useState<ProjectSummary>(
    () =>
      activeProject ||
      projectsList[0] || {
        id: "workspace-app",
        name: "AgentForge Workspace",
      }
  );
  const [scanningProject, setScanningProject] = useState(false);
  const [projectScan, setProjectScan] = useState<ProjectDesignScanResult | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const docsMenuRef = useRef<HTMLDivElement | null>(null);
  const handledLaunchNonceRef = useRef<number>(-1);
  const scanCacheRef = useRef<Map<string, ProjectDesignScanResult>>(new Map());

  useEffect(() => {
    if (!showDocsMenu) return;
    const closeOnOutside = (e: MouseEvent) => {
      if (docsMenuRef.current && !docsMenuRef.current.contains(e.target as Node)) {
        setShowDocsMenu(false);
      }
    };
    window.addEventListener("mousedown", closeOnOutside);
    return () => window.removeEventListener("mousedown", closeOnOutside);
  }, [showDocsMenu]);

  useEffect(() => {
    if (activeProject && activeProject.id !== selectedDesignProject.id) {
      setSelectedDesignProject(activeProject);
      setProjectScan(scanCacheRef.current.get(activeProject.id) || null);
    }
  }, [activeProject, selectedDesignProject.id]);

  useEffect(() => {
    let cancelled = false;
    const loadModels = () => {
      api.getAvailableDesignModels().then((models) => {
        if (cancelled || models.length === 0) return;
        setAvailableGuiModels(models);
        setDesignModel((curr) => (models.some((m) => m.id === curr) ? curr : models[0].id));
      });
    };
    loadModels();
    window.addEventListener("af:agentrouter-updated", loadModels);
    return () => {
      cancelled = true;
      window.removeEventListener("af:agentrouter-updated", loadModels);
    };
  }, []);

  const runProjectScan = useCallback(
    async (
      projectToScan: ProjectSummary,
      quiet = false,
      forceRefresh = false
    ): Promise<ProjectDesignScanResult | null> => {
      if (!forceRefresh) {
        const cached = scanCacheRef.current.get(projectToScan.id);
        if (cached) {
          setProjectScan(cached);
          return cached;
        }
      }
      setScanningProject(true);
      try {
        const tasksForProject = projectTasks
          .filter((t) => t.projectId === projectToScan.id)
          .map((t) => ({ title: t.title, status: t.status, progress: t.progress }));
        const result = await api.scanProjectForDesign({
          projectId: projectToScan.id,
          projectName: projectToScan.name,
          tasks: tasksForProject,
          forceRefresh,
        });
        scanCacheRef.current.set(projectToScan.id, result);
        setProjectScan(result);
        if (!quiet) {
          notify(
            `Scanned "${projectToScan.name}" (${result.scannedFilesCount} files · ${result.components.length} components)`
          );
        }
        return result;
      } catch (err: any) {
        if (!quiet) notify(err?.message || "Project scan failed");
        return null;
      } finally {
        setScanningProject(false);
      }
    },
    [notify, projectTasks]
  );

  useEffect(() => {
    void runProjectScan(selectedDesignProject, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectDesignProject = useCallback(
    (proj: ProjectSummary) => {
      setSelectedDesignProject(proj);
      if (setActiveProject && projectsList.some((p) => p.id === proj.id)) {
        setActiveProject(proj);
      }
      void runProjectScan(proj, false, false);
    },
    [projectsList, runProjectScan, setActiveProject]
  );

  const handleRescanProject = useCallback(() => {
    void runProjectScan(selectedDesignProject, false, true);
  }, [runProjectScan, selectedDesignProject]);

  const handleSelectModelChange = useCallback(
    (modelId: string) => {
      setDesignModel(modelId);
      onSelectModel?.(modelId);
    },
    [onSelectModel]
  );

  const handleCreateDesignProject = useMemo(() => {
    if (!addProject) return undefined;
    return async (cleanName: string) => {
      const created = await addProject(cleanName);
      setSelectedDesignProject(created);
      void runProjectScan(created, false, true);
    };
  }, [addProject, runProjectScan]);

  const setDoc = useCallback(
    (updater: DesignDocument | ((prev: DesignDocument) => DesignDocument)) => {
      setOpenDocs((prevList) => {
        const targetId = prevList.find((d) => d.id === activeDocId)?.id || prevList[0]?.id;
        if (!targetId) return prevList;
        return prevList.map((item) => {
          if (item.id !== targetId) return item;
          return typeof updater === "function" ? updater(item) : updater;
        });
      });
    },
    [activeDocId]
  );

  const openDocumentInTab = useCallback((newDoc: DesignDocument) => {
    setOpenDocs((prev) => {
      const exists = prev.some((d) => d.id === newDoc.id);
      return exists ? prev.map((d) => (d.id === newDoc.id ? newDoc : d)) : [...prev, newDoc];
    });
    setActiveDocId(newDoc.id);
    const rootId = newDoc.pages[0]?.root.id || null;
    setSelectedId(rootId);
    setSelectedIds(rootId ? [rootId] : []);
    setShowDocsMenu(false);
  }, []);

  const closeTab = useCallback(
    (tabId: string) => {
      setOpenDocs((prev) => {
        const idx = prev.findIndex((d) => d.id === tabId);
        if (idx === -1) return prev;
        const next = prev.filter((d) => d.id !== tabId);
        if (next.length === 0) {
          setActiveDocId("");
          setSelectedId(null);
          setSelectedIds([]);
        } else if (tabId === doc?.id) {
          const fallback = next[Math.max(0, idx - 1)] || next[0];
          setActiveDocId(fallback.id);
          const rootId = fallback.pages[0]?.root.id || null;
          setSelectedId(rootId);
          setSelectedIds(rootId ? [rootId] : []);
        }
        return next;
      });
    },
    [doc?.id]
  );

  const activePage: DesignPage | null = useMemo(
    () => (doc ? doc.pages.find((p) => p.id === doc.activePageId) || doc.pages[0] || null : null),
    [doc]
  );
  const rootNode: DesignNode | null = activePage?.root || null;
  const nodeIndex = useMemo(() => buildNodeIndex(rootNode), [rootNode]);
  const selectedNode: DesignNode | null = useMemo(() => {
    if (!rootNode) return null;
    if (!selectedId) return rootNode;
    return nodeIndex.get(selectedId) || rootNode;
  }, [rootNode, selectedId, nodeIndex]);
  const isRootSelected = Boolean(rootNode && selectedNode && selectedNode.id === rootNode.id);

  const documentComponents = useMemo(() => (doc ? collectDocumentComponents(doc) : []), [doc]);

  const integrityAudit = useMemo(
    () => (rootNode && doc ? auditDesignTreeIntegrity(rootNode, doc.variables) : null),
    [rootNode, doc]
  );

  const simulation = useMemo(() => {
    if (!rootNode || previewWidth === null) return null;
    return simulateTreeLayoutAtWidth(rootNode, previewWidth, rootNode.width || 1200);
  }, [rootNode, previewWidth]);

  const canvasRootNode = simulation?.resizedTree || rootNode;

  const auditErrorNodeIds = useMemo(() => {
    const ids = new Set<string>();
    if (integrityAudit) {
      for (const issue of integrityAudit.issues) {
        if (issue.severity === "error") ids.add(issue.nodeId);
      }
    }
    if (simulation) {
      for (const id of simulation.overflowNodeIds) ids.add(id);
      for (const id of simulation.clipNodeIds) ids.add(id);
    }
    return ids;
  }, [integrityAudit, simulation]);

  const auditWarnNodeIds = useMemo(() => {
    const ids = new Set<string>();
    if (integrityAudit) {
      for (const issue of integrityAudit.issues) {
        if (issue.severity === "warn") ids.add(issue.nodeId);
      }
    }
    return ids;
  }, [integrityAudit]);

  useEffect(() => {
    api.listDesignDocuments().then((remote) => {
      if (remote.length === 0) return;
      setSavedDocs((prev) => {
        const map = new Map<string, DesignDocument>();
        for (const d of [...remote, ...prev]) {
          if (!map.has(d.id)) map.set(d.id, d);
        }
        const merged = Array.from(map.values()).sort((a, b) =>
          (b.updatedAt || "").localeCompare(a.updatedAt || "")
        );
        saveLocalDocs(merged);
        return merged;
      });
    });
    api.listDesignCorpus().then((entries) => {
      if (entries.length > 0) setCorpusEntries(entries);
    });
  }, []);

  const fitCanvasToViewport = useCallback(
    (vpWidth?: number) => {
      const targetWidth = vpWidth || rootNode?.width || 1200;
      const containerWidth =
        stageRef.current?.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 780);
      const padding = containerWidth < 500 ? 20 : 72;
      const target = Math.min(1.2, Math.max(0.28, (containerWidth - padding) / targetWidth));
      setZoom(Number(target.toFixed(2)));
      setPan({ x: 0, y: 0 });
    },
    [rootNode?.width]
  );

  useEffect(() => {
    if (rootNode) fitCanvasToViewport(rootNode.width);
  }, [activePage?.id, activeDocId, fitCanvasToViewport, rootNode]);

  const commitDocChange = useCallback(
    (updater: (prev: DesignDocument) => DesignDocument, recordHistory = true) => {
      setDoc((prev) => {
        const next = { ...updater(prev), updatedAt: new Date().toISOString() };
        if (recordHistory) {
          setHistoryPast((h) => [...h.slice(-29), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    [setDoc]
  );

  const persistDocument = useCallback(
    async (targetDoc: DesignDocument, showToast = true) => {
      const stampedDoc: DesignDocument = {
        ...targetDoc,
        updatedAt: new Date().toISOString(),
      };
      setSavedDocs((prev) => {
        const next = [stampedDoc, ...prev.filter((d) => d.id !== stampedDoc.id)];
        saveLocalDocs(next);
        return next;
      });

      let localWorkspaceSaved = false;
      try {
        await api.saveDesignDocument(stampedDoc);
        localWorkspaceSaved = true;
      } catch {
        // ignore server workspace error, localStorage already persisted
      }

      let cloudSaved = false;
      if (cloudSignedIn && onSaveDesignToCloud) {
        try {
          cloudSaved = await onSaveDesignToCloud(stampedDoc);
        } catch (err: any) {
          if (showToast) {
            notify(`Saved locally; cloud sync failed (${err?.message || "Firestore error"})`);
          }
          return;
        }
      }

      if (showToast) {
        if (cloudSaved) {
          notify(`Saved "${stampedDoc.name}" (Cloud + Local)`);
        } else if (localWorkspaceSaved) {
          notify(`Saved "${stampedDoc.name}" to workspace`);
        } else {
          notify(`Saved "${stampedDoc.name}" locally`);
        }
      }
    },
    [cloudSignedIn, notify, onSaveDesignToCloud]
  );

  const handleDeleteSavedDocument = useCallback(
    async (docId: string) => {
      setSavedDocs((prev) => {
        const next = prev.filter((d) => d.id !== docId);
        saveLocalDocs(next);
        return next;
      });
      await api.deleteDesignDocument(docId).catch(() => {});
      if (cloudSignedIn && onDeleteDesignFromCloud) {
        await onDeleteDesignFromCloud(docId).catch(() => {});
      }
      notify("Deleted saved design");
    },
    [cloudSignedIn, notify, onDeleteDesignFromCloud]
  );

  const handleGenerateFirstDraft = useCallback(
    async (opts: {
      prompt: string;
      kit: DesignKitId;
      viewport: DesignViewport;
      mode: "light" | "dark";
      autoDetectKitAndMode?: boolean;
    }) => {
      const cleanPrompt = opts.prompt.trim();
      if (!cleanPrompt) {
        notify("Describe the UI screen you want to generate");
        return;
      }
      setAiBusy(true);
      try {
        let activeScan = projectScan;
        if (!activeScan || activeScan.projectId !== selectedDesignProject.id) {
          activeScan = await runProjectScan(selectedDesignProject, true);
        }

        const res = await api.generateDesignDraft({
          prompt: cleanPrompt,
          kit: opts.kit,
          viewport: opts.viewport,
          mode: opts.mode,
          autoDetectKitAndMode: Boolean(opts.autoDetectKitAndMode),
          model: designModel,
          projectId: selectedDesignProject.id,
          projectName: selectedDesignProject.name,
          projectScan: activeScan,
        });
        const generatedPages: DesignPage[] =
          Array.isArray(res.pages) && res.pages.length > 0
            ? res.pages
            : [
                {
                  id: uid("page"),
                  name: "Page 1 · First Draft",
                  viewport: res.viewport,
                  root: res.root,
                },
              ];
        const newPageId = generatedPages[0].id;
        const nextDoc: DesignDocument = {
          id: uid("doc"),
          name: res.name || cleanPrompt.slice(0, 42),
          updatedAt: new Date().toISOString(),
          kit: res.kit || opts.kit,
          variables: res.variables,
          activePageId: newPageId,
          projectId: selectedDesignProject.id,
          projectName: selectedDesignProject.name,
          projectScanSummary: activeScan?.architectureSummary,
          pages: generatedPages,
        };
        if (doc) setHistoryPast((h) => [...h.slice(-29), doc]);
        setHistoryFuture([]);
        openDocumentInTab(nextDoc);
        setLastAiExplanation(res.summary || "Generated editable First Draft layout.");
        setShowFirstDraftModal(false);
        setStudioInputPrompt("");
        setMobileDrawer(null);
        await persistDocument(nextDoc, false);
        notify(`Opened "${nextDoc.name}" in a new tab`);
      } catch (err: any) {
        notify(err?.message || "First Draft generation failed");
      } finally {
        setAiBusy(false);
      }
    },
    [
      designModel,
      doc,
      notify,
      openDocumentInTab,
      persistDocument,
      projectScan,
      runProjectScan,
      selectedDesignProject,
    ]
  );

  const handleImplementInProject = useCallback(async () => {
    if (!doc || !activePage) return;
    setImplementBusy(true);
    try {
      const targetDoc: DesignDocument = {
        ...doc,
        projectId: doc.projectId || selectedDesignProject.id,
        projectName: doc.projectName || selectedDesignProject.name,
      };
      const res = await api.implementDesignInProject({
        document: targetDoc,
        pageId: activePage.id,
      });
      commitDocChange(
        (prev) => ({
          ...prev,
          projectId: targetDoc.projectId,
          projectName: targetDoc.projectName,
          implementedPath: res.filePath,
        }),
        false
      );
      notify(`Implemented <${res.componentName} /> at ${res.filePath}`);
    } catch (err: any) {
      notify(err?.message || "Failed to implement design into project");
    } finally {
      setImplementBusy(false);
    }
  }, [activePage, commitDocChange, doc, notify, selectedDesignProject.id, selectedDesignProject.name]);

  const handleOpenCanvasPreview = useCallback(async () => {
    try {
      if (doc?.implementedPath) {
        onOpenCanvasPreview?.(doc.implementedPath);
        return;
      }
      const title = doc?.name || activePage.name || "Design Canvas Preview";
      const res = await fetch("/api/preview/render-doc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          html: `<div class="p-8 max-w-6xl mx-auto space-y-6">
            <div class="border-b pb-4">
              <div class="text-xs uppercase tracking-wider text-indigo-600 font-semibold mb-1">AgentForge Design Studio</div>
              <h1 class="text-2xl font-bold text-slate-900">${title}</h1>
              <p class="text-sm text-slate-500">Rendered in responsive canvas viewport</p>
            </div>
            <div class="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <div class="text-sm font-semibold text-slate-800 mb-1">Canvas Page: ${activePage.name}</div>
              <div class="text-xs text-slate-500">Root layer width: ${rootNode?.width || 1200}px · Layers: ${(rootNode?.children || []).length}</div>
            </div>
          </div>`,
          title,
        }),
      });
      const data = await res.json();
      if (data?.previewUrl) {
        onOpenCanvasPreview?.(data.previewUrl);
      } else {
        onOpenCanvasPreview?.("/");
      }
    } catch {
      onOpenCanvasPreview?.("/");
    }
  }, [doc, activePage, rootNode, onOpenCanvasPreview]);

  useEffect(() => {
    if (!launchConfig || launchConfig.nonce === handledLaunchNonceRef.current) return;
    handledLaunchNonceRef.current = launchConfig.nonce;

    if (launchConfig.mode === "open" && launchConfig.docId) {
      const found = allSavedDocs.find((d) => d.id === launchConfig.docId);
      if (found) openDocumentInTab(found);
      return;
    }

    if (launchConfig.mode === "blank") {
      const kit = launchConfig.kit || "simple-ds";
      const vp = launchConfig.viewport || DESIGN_KIT_PRESETS[kit].defaultViewport;
      const blankDoc = createEmptyDocument(
        "Untitled Design",
        kit,
        vp,
        launchConfig.themeMode || "light"
      );
      blankDoc.projectId = selectedDesignProject.id;
      blankDoc.projectName = selectedDesignProject.name;
      openDocumentInTab(blankDoc);
      return;
    }

    if (launchConfig.mode === "generate" && launchConfig.prompt) {
      const kit = launchConfig.kit || "simple-ds";
      const vp = launchConfig.viewport || DESIGN_KIT_PRESETS[kit].defaultViewport;
      const mode = launchConfig.themeMode || "light";
      setDraftPrompt(launchConfig.prompt);
      setDraftKit(kit);
      setDraftViewport(vp);
      setDraftMode(mode);
      void handleGenerateFirstDraft({ prompt: launchConfig.prompt, kit, viewport: vp, mode });
    }
  }, [launchConfig, allSavedDocs, handleGenerateFirstDraft, openDocumentInTab, selectedDesignProject]);

  const handleUndo = useCallback(() => {
    if (!doc) return;
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const prev = past[past.length - 1];
      setHistoryFuture((f) => [doc, ...f.slice(0, 29)]);
      setDoc(prev);
      return past.slice(0, -1);
    });
  }, [doc, setDoc]);

  const handleRedo = useCallback(() => {
    if (!doc) return;
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((p) => [...p.slice(-29), doc]);
      setDoc(next);
      return future.slice(1);
    });
  }, [doc, setDoc]);

  const updateActivePageRoot = useCallback(
    (updater: (root: DesignNode) => DesignNode, recordHistory = true) => {
      if (!activePage) return;
      commitDocChange(
        (prev) => ({
          ...prev,
          pages: prev.pages.map((p) => (p.id === activePage.id ? { ...p, root: updater(p.root) } : p)),
        }),
        recordHistory
      );
    },
    [activePage, commitDocChange]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<DesignNode>) => {
      commitDocChange((prev) => {
        const nextPages = prev.pages.map((p) =>
          p.id === prev.activePageId || (!prev.activePageId && p === prev.pages[0])
            ? { ...p, root: updateNodeById(p.root, nodeId, (n) => ({ ...n, ...patch })) }
            : p
        );
        const nextComponents = (prev.components || []).map((c) =>
          c.id === nodeId ? { ...c, ...patch } : c
        );
        return {
          ...prev,
          pages: nextPages,
          ...(prev.components ? { components: nextComponents } : {}),
        };
      }, true);
    },
    [commitDocChange]
  );

  const handleInsertIntoSelected = useCallback(
    (newNode: DesignNode) => {
      if (!rootNode) return;
      const canContainChildren = (n: DesignNode) =>
        n.type === "FRAME" || n.type === "GROUP" || n.type === "COMPONENT" || n.type === "INSTANCE";
      let targetContainerId = rootNode.id;
      if (selectedNode && canContainChildren(selectedNode)) {
        targetContainerId = selectedNode.id;
      } else if (selectedNode) {
        const parent = findParentNode(rootNode, selectedNode.id);
        if (parent && canContainChildren(parent)) targetContainerId = parent.id;
      }
      updateActivePageRoot((root) => insertChildNode(root, targetContainerId, newNode));
      setSelectedId(newNode.id);
      setSelectedIds([newNode.id]);
    },
    [rootNode, selectedNode, updateActivePageRoot]
  );

  const handleInsertPrimitive = useCallback(
    (kind: PrimitiveKind) => {
      if (!doc) return;
      const node = buildPrimitiveNode(kind, doc.variables);
      handleInsertIntoSelected(node);
      setActiveTool("select");
      notify(`Added ${node.name}`);
    },
    [doc, handleInsertIntoSelected, notify]
  );

  const handleInsertAsset = useCallback(
    (asset: AssetComponentDefinition) => {
      if (!doc) return;
      handleInsertIntoSelected(asset.build(doc.variables));
      notify(`Inserted ${asset.name}`);
    },
    [doc, handleInsertIntoSelected, notify]
  );

  const handleDeleteSelected = useCallback(
    (targetId = selectedNode?.id) => {
      if (!rootNode || !targetId) return;
      if (targetId === rootNode.id) {
        notify("Root page frame cannot be deleted");
        return;
      }
      const toDelete =
        selectedIds.length > 1 && selectedIds.includes(targetId)
          ? selectedIds.filter((id) => id !== rootNode.id)
          : [targetId];
      updateActivePageRoot((root) => {
        let next = root;
        for (const id of toDelete) {
          next = deleteNodeById(next, id);
        }
        return next;
      });
      setSelectedId(rootNode.id);
      setSelectedIds([rootNode.id]);
    },
    [notify, rootNode, selectedIds, selectedNode?.id, updateActivePageRoot]
  );

  const handleDuplicateSelected = useCallback(
    (targetId = selectedNode?.id) => {
      if (!rootNode || !targetId || targetId === rootNode.id) return;
      let cloned: string | null = null;
      updateActivePageRoot((root) => {
        const res = duplicateNodeById(root, targetId);
        cloned = res.clonedId;
        return res.root;
      });
      if (cloned) {
        setSelectedId(cloned);
        setSelectedIds([cloned]);
      }
    },
    [rootNode, selectedNode?.id, updateActivePageRoot]
  );

  const handleGroupNode = useCallback(
    (nodeId: string) => {
      if (!rootNode || !doc) return;
      const target = nodeIndex.get(nodeId);
      if (!target || target.id === rootNode.id) return;
      const parent = findParentNode(rootNode, nodeId);
      if (!parent) return;

      const v = doc.variables;
      const groupFrame: DesignNode = {
        id: uid("group"),
        name: `Group / ${target.name}`,
        type: "FRAME",
        width: target.width,
        height: target.height,
        layoutMode: "VERTICAL",
        primaryAxisAlignItems: "MIN",
        counterAxisAlignItems: "MIN",
        itemSpacing: 10,
        paddingTop: 12,
        paddingRight: 12,
        paddingBottom: 12,
        paddingLeft: 12,
        layoutSizingHorizontal: "HUG",
        layoutSizingVertical: "HUG",
        cornerRadius: v.radiusBase,
        fills: [{ type: "SOLID", color: v.surfaceAlt, tokenRef: "surfaceAlt" }],
        children: [target],
      };

      updateActivePageRoot((root) => {
        const replaceInParent = (n: DesignNode): DesignNode => {
          if (n.id === parent.id) {
            return {
              ...n,
              children: (n.children || []).map((c) => (c.id === nodeId ? groupFrame : c)),
            };
          }
          return n.children ? { ...n, children: n.children.map(replaceInParent) } : n;
        };
        return replaceInParent(root);
      });
      setSelectedId(groupFrame.id);
      setSelectedIds([groupFrame.id]);
      notify(`Grouped "${target.name}" into Frame`);
    },
    [doc, nodeIndex, notify, rootNode, updateActivePageRoot]
  );

  const handleMakeComponent = useCallback(
    (nodeId: string) => {
      if (!rootNode || !doc) return;
      const target = nodeIndex.get(nodeId);
      if (!target || target.id === rootNode.id) return;
      if (target.type === "COMPONENT") {
        notify(`"${target.name}" is already a master component`);
        return;
      }
      const masterNode: DesignNode = {
        ...target,
        type: "COMPONENT",
        variantProperties: target.variantProperties || { variant: "default" },
      };
      commitDocChange((prev) => {
        const existingComps = (prev.components || []).filter((c) => c.id !== masterNode.id);
        return {
          ...prev,
          components: [masterNode, ...existingComps],
          pages: prev.pages.map((p) =>
            p.id === prev.activePageId
              ? { ...p, root: updateNodeById(p.root, nodeId, () => masterNode) }
              : p
          ),
        };
      });
      notify(`Created component "${masterNode.name}"`);
    },
    [commitDocChange, doc, nodeIndex, notify, rootNode]
  );

  const handleDetachInstance = useCallback(
    (nodeId: string) => {
      updateActivePageRoot((root) => updateNodeById(root, nodeId, detachInstanceNode));
      notify("Detached component instance");
    },
    [notify, updateActivePageRoot]
  );

  const handleInsertComponentInstance = useCallback(
    (master: DesignNode) => {
      const instance = instantiateComponentNode(master);
      handleInsertIntoSelected(instance);
      notify(`Inserted instance of "${master.name}"`);
    },
    [handleInsertIntoSelected, notify]
  );

  const handleSyncInstances = useCallback(
    (masterId: string) => {
      if (!doc || !rootNode) return;
      const master =
        nodeIndex.get(masterId) || doc.components?.find((c) => c.id === masterId) || null;
      if (!master) return;
      commitDocChange((prev) => ({
        ...prev,
        components: [master, ...(prev.components || []).filter((c) => c.id !== master.id)],
        pages: prev.pages.map((p) => ({
          ...p,
          root: syncInstancesWithMaster(p.root, master),
        })),
      }));
      notify(`Synced instances of "${master.name}"`);
    },
    [commitDocChange, doc, nodeIndex, notify, rootNode]
  );

  const handleAlignNodes = useCallback(
    (cmd: AlignCommand) => {
      if (!rootNode) return;
      const idsToAlign =
        selectedIds.length > 0
          ? selectedIds.filter((id) => id !== rootNode.id)
          : selectedNode && selectedNode.id !== rootNode.id
            ? [selectedNode.id]
            : [];
      if (idsToAlign.length === 0) return;
      updateActivePageRoot((root) => alignNodesInParent(root, idsToAlign, cmd));
    },
    [rootNode, selectedIds, selectedNode, updateActivePageRoot]
  );

  const handleExportTokens = useCallback(() => {
    if (!doc) return;
    const json = exportW3CDesignTokens(doc.variables);
    copyText(json);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${doc.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "design"}.tokens.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Exported & copied W3C Design Tokens JSON");
  }, [doc, notify]);

  const handleUpdateVariables = useCallback(
    (
      patch: Partial<DesignVariables>,
      options?: { updateRadius?: boolean; updateFonts?: boolean; scaleSpacing?: number }
    ) => {
      commitDocChange((prev) => {
        const nextVars: DesignVariables = { ...prev.variables, ...patch };
        const nextPages = prev.pages.map((p) => {
          let nextRoot = applyVariablesToTree(p.root, nextVars, {
            updateRadius: options?.updateRadius,
            updateFonts: options?.updateFonts,
          });
          if (options?.scaleSpacing && Math.abs(options.scaleSpacing - 1) > 0.01) {
            nextRoot = scaleSpacingRecursive(nextRoot, options.scaleSpacing);
          }
          return { ...p, root: nextRoot };
        });
        return { ...prev, variables: nextVars, pages: nextPages };
      });
    },
    [commitDocChange]
  );

  const handleApplyAiEdit = useCallback(
    async (instruction: string) => {
      if (!doc || !activePage || !selectedNode) return;
      setAiBusy(true);
      try {
        const res = await api.editDesignWithAI({
          instruction,
          targetNode: selectedNode,
          variables: doc.variables,
          isRoot: isRootSelected,
          viewport: activePage.viewport,
          model: designModel,
        });
        commitDocChange((prev) => {
          const nextVars = res.updatedVariables || prev.variables;
          return {
            ...prev,
            variables: nextVars,
            pages: prev.pages.map((p) => {
              if (p.id !== activePage.id) return p;
              const patchedRoot = isRootSelected
                ? res.updatedNode
                : updateNodeById(p.root, selectedNode.id, () => res.updatedNode);
              return { ...p, root: applyVariablesToTree(patchedRoot, nextVars) };
            }),
          };
        });
        setLastAiExplanation(res.explanation || "Updated design selection.");
        notify(res.explanation || "AI design edit applied");
      } catch (err: any) {
        notify(err?.message || "Failed to apply AI edit");
      } finally {
        setAiBusy(false);
      }
    },
    [activePage, commitDocChange, designModel, doc, isRootSelected, notify, selectedNode]
  );

  const handleSwitchViewport = useCallback(
    (vp: DesignViewport) => {
      if (!activePage) return;
      const dims = VIEWPORT_DIMENSIONS[vp];
      setPreviewWidth(null);
      commitDocChange((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === activePage.id
            ? {
                ...p,
                viewport: vp,
                root: {
                  ...p.root,
                  width: dims.width,
                  height: dims.height,
                  minHeight: dims.height,
                  layoutSizingHorizontal: "FIXED",
                  layoutSizingVertical: "HUG",
                },
              }
            : p
        ),
      }));
      fitCanvasToViewport(dims.width);
    },
    [activePage, commitDocChange, fitCanvasToViewport]
  );

  const handleRecoverTokens = useCallback(() => {
    if (!doc || !activePage) return;
    let recovered = 0;
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        const res = recoverDesignTokens(p.root, prev.variables);
        recovered = res.recoveredCount;
        return { ...p, root: res.root };
      }),
    }));
    notify(recovered > 0 ? `Bound ${recovered} unbound paints to design tokens` : "All active paints already bound to tokens");
  }, [activePage, commitDocChange, doc, notify]);

  const handleRepairLayoutDrift = useCallback(() => {
    if (!doc || !activePage) return;
    let fixed = 0;
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        const res = repairLayoutDriftAndContrast(p.root, prev.variables);
        fixed = res.fixedCount;
        return { ...p, root: res.root };
      }),
    }));
    notify(fixed > 0 ? `Resolved ${fixed} responsive drift & contrast constraints` : "Layout constraints already pass all checks");
  }, [activePage, commitDocChange, doc, notify]);

  const handleSaveToCorpus = useCallback(
    async (promptText: string) => {
      if (!doc || !activePage) return;
      setCorpusBusy(true);
      try {
        const res = await api.saveDesignCorpusEntry({
          title: doc.name,
          prompt: promptText,
          root: activePage.root,
          variables: doc.variables,
          kit: doc.kit,
          viewport: activePage.viewport,
        });
        setCorpusEntries(res.entries);
        notify(`Saved "${res.entry.title}" (${res.entry.integrityPct}% integrity) to Corpus`);
      } catch (err: any) {
        notify(err?.message || "Failed to save to corpus");
      } finally {
        setCorpusBusy(false);
      }
    },
    [activePage, doc, notify]
  );

  const handleLoadCorpusEntry = useCallback(
    (entry: DesignCorpusEntry) => {
      const hydrated = hydrateSkeleCodeToDesignNode(entry.skeleCode, entry.variables, entry.viewport, true);
      const newPageId = uid("page");
      const newDoc: DesignDocument = {
        id: uid("doc"),
        name: entry.title,
        updatedAt: new Date().toISOString(),
        kit: entry.kit,
        variables: entry.variables,
        activePageId: newPageId,
        projectId: selectedDesignProject.id,
        projectName: selectedDesignProject.name,
        pages: [
          {
            id: newPageId,
            name: `Page 1 · ${entry.viewport}`,
            viewport: entry.viewport,
            root: hydrated,
          },
        ],
      };
      setPreviewWidth(null);
      openDocumentInTab(newDoc);
      notify(`Loaded corpus tree "${entry.title}"`);
    },
    [notify, openDocumentInTab, selectedDesignProject.id, selectedDesignProject.name]
  );

  const handleDeleteCorpusEntry = useCallback(
    async (id: string) => {
      try {
        const res = await api.deleteDesignCorpusEntry(id);
        setCorpusEntries(res.entries);
        notify("Removed entry from corpus");
      } catch (err: any) {
        notify(err?.message || "Failed to remove corpus entry");
      }
    },
    [notify]
  );

  const handleSwitchPage = useCallback(
    (pageId: string) => {
      if (!doc) return;
      const targetPage = doc.pages.find((p) => p.id === pageId);
      if (!targetPage) return;
      setPreviewWidth(null);
      commitDocChange((prev) => ({ ...prev, activePageId: pageId }), false);
      setSelectedId(targetPage.root.id);
      setSelectedIds([targetPage.root.id]);
      setEditingTextId(null);
    },
    [commitDocChange, doc]
  );

  const handleAddPage = useCallback(() => {
    if (!doc) return;
    const vp: DesignViewport = activePage?.viewport === "mobile" ? "desktop" : "mobile";
    const dims = VIEWPORT_DIMENSIONS[vp];
    const newPageId = uid("page");
    const newRootId = uid("root");
    const newPage: DesignPage = {
      id: newPageId,
      name: `Page ${doc.pages.length + 1} · ${vp === "mobile" ? "Mobile" : "Desktop"}`,
      viewport: vp,
      root: {
        id: newRootId,
        name: vp === "mobile" ? "Mobile Screen" : "Desktop Frame",
        type: "FRAME",
        width: dims.width,
        height: dims.height,
        minHeight: dims.height,
        layoutMode: "VERTICAL",
        primaryAxisAlignItems: "MIN",
        counterAxisAlignItems: "STRETCH",
        itemSpacing: Math.round(20 * doc.variables.spacingScale),
        paddingTop: vp === "mobile" ? 20 : 28,
        paddingRight: vp === "mobile" ? 16 : 32,
        paddingBottom: vp === "mobile" ? 24 : 32,
        paddingLeft: vp === "mobile" ? 16 : 32,
        layoutSizingHorizontal: "FIXED",
        layoutSizingVertical: "HUG",
        clipsContent: true,
        fills: [{ type: "SOLID", color: doc.variables.bg, tokenRef: "bg" }],
        children: [],
      },
    };
    commitDocChange((prev) => ({
      ...prev,
      activePageId: newPageId,
      pages: [...prev.pages, newPage],
    }));
    setSelectedId(newRootId);
    setSelectedIds([newRootId]);
    notify(`Added ${newPage.name}`);
  }, [activePage?.viewport, commitDocChange, doc, notify]);

  const handleDeletePage = useCallback(
    (pageId: string) => {
      if (!doc || doc.pages.length <= 1) return;
      const remaining = doc.pages.filter((p) => p.id !== pageId);
      const nextActive = doc.activePageId === pageId ? remaining[0] : doc.pages.find((p) => p.id === doc.activePageId) || remaining[0];
      commitDocChange((prev) => ({
        ...prev,
        activePageId: nextActive.id,
        pages: prev.pages.filter((p) => p.id !== pageId),
      }));
      setSelectedId(nextActive.root.id);
      setSelectedIds([nextActive.root.id]);
      notify("Deleted page");
    },
    [commitDocChange, doc, notify]
  );

  const handleRenamePage = useCallback(
    (pageId: string, name: string) => {
      commitDocChange((prev) => ({
        ...prev,
        pages: prev.pages.map((p) => (p.id === pageId ? { ...p, name } : p)),
      }));
    },
    [commitDocChange]
  );

  const openNewBlankTab = useCallback(() => {
    const vp = activePage?.viewport || draftViewport;
    const kit = doc?.kit || draftKit;
    const fresh = createEmptyDocument(`Blank Canvas ${openDocs.length + 1}`, kit, vp, draftMode);
    fresh.projectId = selectedDesignProject.id;
    fresh.projectName = selectedDesignProject.name;
    openDocumentInTab(fresh);
  }, [
    activePage?.viewport,
    doc?.kit,
    draftKit,
    draftMode,
    draftViewport,
    openDocs.length,
    openDocumentInTab,
    selectedDesignProject.id,
    selectedDesignProject.name,
  ]);

  useEffect(() => {
    if (!rootNode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (editingTextId) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        if (inInput || editingTextId || showFirstDraftModal) return;
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }

      if (inInput || editingTextId || showFirstDraftModal || showPrototype) return;

      if (e.code === "Space") {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === "v" || e.key === "V") setActiveTool("select");
      else if (e.key === "h" || e.key === "H") setActiveTool("hand");
      else if (e.key === "f" || e.key === "F") handleInsertPrimitive("FRAME");
      else if (e.key === "r" || e.key === "R") handleInsertPrimitive("RECTANGLE");
      else if (e.key === "o" || e.key === "O") handleInsertPrimitive("ELLIPSE");
      else if (e.key === "t" || e.key === "T") handleInsertPrimitive("TEXT");
      else if (e.key === "l" || e.key === "L") handleInsertPrimitive("LINE");
      else if (e.key === "Backspace" || e.key === "Delete") {
        if (!isRootSelected) {
          e.preventDefault();
          handleDeleteSelected();
        }
      } else if (e.key === "Escape") {
        setSelectedId(rootNode.id);
        setSelectedIds([rootNode.id]);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    editingTextId,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleInsertPrimitive,
    handleRedo,
    handleUndo,
    isRootSelected,
    rootNode,
    showFirstDraftModal,
    showPrototype,
  ]);

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (!rootNode) return;
    const isPanning = activeTool === "hand" || spacePressed || e.button === 1;
    if (!isPanning) {
      setSelectedId(rootNode.id);
      setSelectedIds([rootNode.id]);
      return;
    }
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origPan = { ...pan };
    const onMove = (ev: MouseEvent) => {
      setPan({ x: origPan.x + (ev.clientX - startX), y: origPan.y + (ev.clientY - startY) });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleExportHtml = () => {
    if (!rootNode || !doc) return;
    const html = compileNodeToHtmlCss(rootNode, doc.variables, doc.name);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${doc.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "design"}.html`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Exported standalone HTML prototype");
  };

  const handleRenameNode = useCallback(
    (id: string, name: string) => handleUpdateNode(id, { name }),
    [handleUpdateNode]
  );

  const handleToggleVisible = useCallback(
    (id: string) => {
      const target = nodeIndex.get(id);
      if (target) handleUpdateNode(id, { visible: target.visible === false });
    },
    [handleUpdateNode, nodeIndex]
  );

  const handleToggleLocked = useCallback(
    (id: string) => {
      const target = nodeIndex.get(id);
      if (target) handleUpdateNode(id, { locked: !target.locked });
    },
    [handleUpdateNode, nodeIndex]
  );

  const handleMoveSibling = useCallback(
    (id: string, dir: "up" | "down") => updateActivePageRoot((r) => moveNodeSibling(r, id, dir)),
    [updateActivePageRoot]
  );

  const handleMoveNodeToParent = useCallback(
    (draggedId: string, targetParentId: string) =>
      updateActivePageRoot((r) => moveNodeToParent(r, draggedId, targetParentId)),
    [updateActivePageRoot]
  );

  const handleCanvasSelect = useCallback(
    (id: string, shiftKey?: boolean) => {
      setEditingTextId(null);
      if (shiftKey && rootNode && id !== rootNode.id) {
        setSelectedId(id);
        setSelectedIds((prev) => {
          const clean = prev.filter((p) => p !== rootNode.id);
          if (clean.includes(id)) {
            const next = clean.filter((p) => p !== id);
            return next.length > 0 ? next : [rootNode.id];
          }
          return [...clean, id];
        });
      } else {
        setSelectedId(id);
        setSelectedIds([id]);
      }
    },
    [rootNode]
  );

  const layersPanelProps = useMemo<React.ComponentProps<typeof DesignLayersAndAssets> | null>(() => {
    if (!doc || !rootNode || !selectedNode || !activePage) return null;
    return {
      root: rootNode,
      pages: doc.pages,
      activePageId: activePage.id,
      selectedId: selectedNode.id,
      selectedIds,
      hoveredId,
      vars: doc.variables,
      components: documentComponents,
      onSelect: handleCanvasSelect,
      onHover: setHoveredId,
      onSelectPage: handleSwitchPage,
      onAddPage: handleAddPage,
      onDeletePage: handleDeletePage,
      onRenamePage: handleRenamePage,
      onRenameNode: handleRenameNode,
      onToggleVisible: handleToggleVisible,
      onToggleLocked: handleToggleLocked,
      onDuplicateNode: handleDuplicateSelected,
      onDeleteNode: handleDeleteSelected,
      onMoveSibling: handleMoveSibling,
      onMoveNodeToParent: handleMoveNodeToParent,
      onGroupNode: handleGroupNode,
      onMakeComponent: handleMakeComponent,
      onInsertComponentInstance: handleInsertComponentInstance,
      onInsertAsset: handleInsertAsset,
      onUpdateVariables: handleUpdateVariables,
      onExportTokens: handleExportTokens,
    };
  }, [
    activePage,
    doc,
    documentComponents,
    handleAddPage,
    handleCanvasSelect,
    handleDeletePage,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleExportTokens,
    handleGroupNode,
    handleInsertAsset,
    handleInsertComponentInstance,
    handleMakeComponent,
    handleMoveNodeToParent,
    handleMoveSibling,
    handleRenameNode,
    handleRenamePage,
    handleSwitchPage,
    handleToggleLocked,
    handleToggleVisible,
    handleUpdateVariables,
    hoveredId,
    rootNode,
    selectedIds,
    selectedNode,
  ]);

  const inspectorPanelProps = useMemo<React.ComponentProps<typeof DesignInspectorPanel> | null>(() => {
    if (!doc || !rootNode || !selectedNode || !activePage) return null;
    return {
      root: rootNode,
      selectedNode,
      vars: doc.variables,
      isRootSelected,
      pages: doc.pages,
      activePageId: activePage.id,
      components: documentComponents,
      selectedCount: selectedIds.length || 1,
      aiBusy,
      lastAiExplanation,
      onUpdateNode: handleUpdateNode,
      onUpdateVariables: handleUpdateVariables,
      onApplyAiEdit: handleApplyAiEdit,
      onImplementDesign: handleImplementInProject,
      implementBusy,
      onMakeComponent: handleMakeComponent,
      onDetachInstance: handleDetachInstance,
      onSyncInstances: handleSyncInstances,
      onAlignNodes: handleAlignNodes,
      onPreviewPrototype: () => setShowPrototype(true),
      audit: integrityAudit,
      previewWidth,
      onPreviewWidthChange: (w) => {
        setPreviewWidth(w);
        if (w !== null) fitCanvasToViewport(w);
        else if (rootNode) fitCanvasToViewport(rootNode.width);
      },
      onSelectNode: (id) => handleCanvasSelect(id),
      onRecoverTokens: handleRecoverTokens,
      onRepairLayoutDrift: handleRepairLayoutDrift,
      corpusEntries,
      onSaveToCorpus: handleSaveToCorpus,
      onLoadCorpusEntry: handleLoadCorpusEntry,
      onDeleteCorpusEntry: handleDeleteCorpusEntry,
      corpusBusy,
      notify,
    };
  }, [
    activePage,
    aiBusy,
    corpusBusy,
    corpusEntries,
    doc,
    documentComponents,
    fitCanvasToViewport,
    handleAlignNodes,
    handleApplyAiEdit,
    handleCanvasSelect,
    handleDeleteCorpusEntry,
    handleDetachInstance,
    handleImplementInProject,
    handleLoadCorpusEntry,
    handleMakeComponent,
    handleRecoverTokens,
    handleRepairLayoutDrift,
    handleSaveToCorpus,
    handleSyncInstances,
    handleUpdateNode,
    handleUpdateVariables,
    implementBusy,
    integrityAudit,
    isRootSelected,
    lastAiExplanation,
    notify,
    previewWidth,
    rootNode,
    selectedIds.length,
    selectedNode,
  ]);

  if (!doc || !activePage || !rootNode || !canvasRootNode || !selectedNode || !layersPanelProps || !inspectorPanelProps) {
    return (
      <DesignBlankLanding
        onBack={onBack}
        savedDocs={allSavedDocs}
        cloudDocIds={cloudDocIds}
        cloudSignedIn={cloudSignedIn}
        prompt={studioInputPrompt}
        onPromptChange={setStudioInputPrompt}
        viewport={draftViewport}
        onViewportChange={setDraftViewport}
        selectedProject={selectedDesignProject}
        projectsList={projectsList}
        scanningProject={scanningProject}
        projectScan={projectScan}
        availableModels={availableGuiModels}
        selectedModel={designModel}
        aiBusy={aiBusy}
        onSelectProject={handleSelectDesignProject}
        onRescanProject={handleRescanProject}
        onCreateProject={handleCreateDesignProject}
        onSelectModel={handleSelectModelChange}
        onSubmitPrompt={() =>
          void handleGenerateFirstDraft({
            prompt: studioInputPrompt,
            kit: draftKit,
            viewport: draftViewport,
            mode: draftMode,
            autoDetectKitAndMode: true,
          })
        }
        onOpenBlankFrame={openNewBlankTab}
        onOpenSavedDoc={openDocumentInTab}
        onDeleteSavedDoc={handleDeleteSavedDocument}
        corpusEntries={corpusEntries}
        onLoadCorpusEntry={handleLoadCorpusEntry}
      />
    );
  }

  return (
    <div className="absolute inset-0 z-20 bg-slate-100 flex flex-col overflow-hidden text-slate-900">
      {/* Top Studio Header */}
      <header className="h-12 bg-white text-slate-800 px-2 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-3 shrink-0 border-b border-gray-200 shadow-2xs z-30 select-none">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-slate-700 hover:text-slate-900 text-sm font-bold flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="Back to Home Dashboard"
            aria-label="Back to Home"
          >
            ←
          </button>

          <input
            value={doc.name}
            onChange={(e) => commitDocChange((prev) => ({ ...prev, name: e.target.value }), false)}
            aria-label="Design document title"
            className="bg-transparent hover:bg-gray-100 focus:bg-white focus:ring-1 focus:ring-sky-500 rounded-md px-1.5 py-1 text-[12px] sm:text-[13px] font-bold text-slate-900 outline-none w-24 sm:w-40 truncate transition-all"
          />

          <div className="flex items-center bg-gray-100 p-0.5 rounded-lg text-[10.5px] sm:text-[11px] font-semibold text-slate-600 shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchViewport("mobile")}
              className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md transition-all cursor-pointer whitespace-nowrap ${
                activePage.viewport === "mobile"
                  ? "bg-white text-sky-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Switch to Mobile Viewport (390px)"
            >
              <span className="hidden sm:inline">Mobile</span>
              <span className="sm:hidden">390</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchViewport("tablet")}
              className={`hidden md:inline-block px-2 py-1 rounded-md transition-all cursor-pointer whitespace-nowrap ${
                activePage.viewport === "tablet"
                  ? "bg-white text-sky-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Switch to Tablet Viewport (768px)"
            >
              Tablet
            </button>
            <button
              type="button"
              onClick={() => handleSwitchViewport("desktop")}
              className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md transition-all cursor-pointer whitespace-nowrap ${
                activePage.viewport === "desktop"
                  ? "bg-white text-sky-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Switch to Desktop Viewport (1200px)"
            >
              <span className="hidden sm:inline">Desktop</span>
              <span className="sm:hidden">1200</span>
            </button>
          </div>

          {previewWidth !== null && (
            <button
              type="button"
              onClick={() => {
                setPreviewWidth(null);
                fitCanvasToViewport(rootNode.width);
              }}
              title="Exit responsive width preview"
              className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-mono tabular-nums font-semibold cursor-pointer hover:bg-amber-100 whitespace-nowrap"
            >
              <span>{previewWidth}px</span>
              <span>×</span>
            </button>
          )}
        </div>

        <div className="hidden lg:flex items-center gap-0.5 bg-gray-100 p-1 rounded-xl border border-gray-200/80 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTool("select")}
            title="Select & Move [V]"
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
              activeTool === "select" ? "bg-white text-sky-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Move
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("hand")}
            title="Hand Pan [H]"
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
              activeTool === "hand" ? "bg-white text-sky-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Hand
          </button>
          <span className="w-px h-3.5 bg-gray-300 mx-0.5" />
          {(
            [
              { kind: "FRAME", label: "+ Frame", title: "Insert Auto Layout Frame [F]" },
              { kind: "RECTANGLE", label: "□ Rect", title: "Insert Rectangle [R]" },
              { kind: "ELLIPSE", label: "○ Oval", title: "Insert Ellipse [O]" },
              { kind: "TEXT", label: "T Text", title: "Insert Text Layer [T]" },
              { kind: "VECTOR", label: "★ Icon", title: "Insert Vector Icon" },
              { kind: "LINE", label: "— Line", title: "Insert Divider Line [L]" },
            ] as const
          ).map((item) => (
            <button
              key={item.kind}
              type="button"
              onClick={() => handleInsertPrimitive(item.kind)}
              title={item.title}
              className="px-1.5 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-all cursor-pointer whitespace-nowrap"
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLayoutGuides((g) => !g)}
            title="Toggle Auto Layout Spacing Guides"
            className={`hidden xl:inline-flex px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
              showLayoutGuides
                ? "bg-rose-50 border-rose-200 text-rose-700"
                : "bg-gray-100 border-gray-200 text-slate-600 hover:text-slate-900"
            }`}
          >
            Guides
          </button>

          <button
            type="button"
            onClick={handleOpenCanvasPreview}
            title="Open in Fully Functional Responsive Canvas Preview"
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
          >
            <span>📱 Canvas Preview</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPrototype(true)}
            title="Present Interactive Prototype"
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
          >
            ▶ Play
          </button>

          <button
            type="button"
            onClick={() => setShowFirstDraftModal(true)}
            className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-[#0d99ff] hover:bg-sky-500 text-white text-[11px] sm:text-[12px] font-semibold cursor-pointer shadow-xs transition-all whitespace-nowrap"
            title="First Draft AI Generator"
          >
            <span className="hidden sm:inline">First Draft AI</span>
            <span className="sm:hidden">AI</span>
          </button>

          <div className="hidden lg:flex items-center bg-gray-100 rounded-lg p-0.5 border border-gray-200">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyPast.length === 0}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="w-7 h-7 flex items-center justify-center text-[12px] text-slate-700 hover:bg-white rounded-md disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
            >
              ↶
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyFuture.length === 0}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
              className="w-7 h-7 flex items-center justify-center text-[12px] text-slate-700 hover:bg-white rounded-md disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
            >
              ↷
            </button>
          </div>

          <div className="flex items-center bg-gray-100 rounded-lg p-0.5 border border-gray-200/80">
            <button
              type="button"
              onClick={() => setZoom((z) => Number(Math.max(0.25, z - 0.1).toFixed(2)))}
              title="Zoom Out"
              aria-label="Zoom out"
              className="hidden sm:flex w-6 h-6 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 text-[12px] font-semibold cursor-pointer transition-colors"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => fitCanvasToViewport(rootNode.width)}
              title="Fit Canvas to Screen"
              className="px-1.5 py-0.5 rounded-md hover:bg-white text-slate-700 font-mono text-[10.5px] sm:text-[11px] font-semibold cursor-pointer tabular-nums transition-colors"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Number(Math.min(2, z + 0.1).toFixed(2)))}
              title="Zoom In"
              aria-label="Zoom in"
              className="hidden sm:flex w-6 h-6 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 text-[12px] font-semibold cursor-pointer transition-colors"
            >
              +
            </button>
          </div>

          <div ref={docsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowDocsMenu((v) => !v)}
              aria-expanded={showDocsMenu}
              className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
              title="Files & Actions"
              aria-label="More menu"
            >
              •••
            </button>
            {showDocsMenu && (
              <div
                onClick={() => setShowDocsMenu(false)}
                className="absolute right-0 top-full mt-1.5 w-60 bg-white text-slate-900 rounded-2xl border border-gray-200 shadow-2xl z-50 p-2 space-y-1"
              >
                <div className="px-2 py-1 flex items-center justify-between text-[11.5px] font-semibold text-slate-500">
                  <span>File Actions</span>
                  <span className="text-[10px] font-mono text-emerald-700">
                    {cloudSignedIn ? "Cloud Sync" : "Local"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleImplementInProject}
                  disabled={implementBusy}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] font-medium hover:bg-gray-50 flex items-center justify-between text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <span>Implement in Project</span>
                  <span className="text-[10px] text-gray-400">.tsx</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportHtml}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] font-medium hover:bg-gray-50 flex items-center justify-between text-slate-700 cursor-pointer"
                >
                  <span>Export HTML</span>
                  <span className="text-[10px] text-gray-400">.html</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportTokens}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] font-medium hover:bg-gray-50 flex items-center justify-between text-slate-700 cursor-pointer"
                >
                  <span>Export W3C Tokens</span>
                  <span className="text-[10px] text-gray-400">.json</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchViewport(activePage.viewport === "mobile" ? "desktop" : "mobile")
                  }
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] font-medium hover:bg-gray-50 flex items-center justify-between text-slate-700 cursor-pointer"
                >
                  <span>Toggle Viewport</span>
                  <span className="text-[10px] text-gray-400">
                    {activePage.viewport === "mobile" ? "Switch to 1200px" : "Switch to 390px"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openNewBlankTab}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-sky-600 hover:bg-sky-50 cursor-pointer"
                >
                  + New Blank Tab
                </button>

                <div className="pt-1 border-t border-gray-100">
                  <div className="px-2 py-1 text-[10.5px] font-semibold text-slate-400">
                    Saved Documents ({allSavedDocs.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-0.5">
                    {allSavedDocs.map((d) => (
                      <div
                        key={d.id}
                        onClick={() => openDocumentInTab(d)}
                        className={`px-2 py-1 rounded-md text-[11px] flex items-center justify-between gap-2 cursor-pointer ${
                          d.id === doc.id ? "bg-sky-50 text-sky-800 font-semibold" : "hover:bg-gray-50 text-slate-700"
                        }`}
                      >
                        <span className="truncate">{d.name}</span>
                        <span className="text-[9.5px] font-mono text-slate-400 shrink-0">
                          {cloudDocIds.has(d.id) ? "Cloud" : "Local"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={implementBusy}
            onClick={handleImplementInProject}
            title={
              doc.implementedPath
                ? `Implemented at ${doc.implementedPath}`
                : "Compile & write React+Tailwind component into project"
            }
            className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-[11.5px] font-semibold cursor-pointer shadow-xs transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
          >
            <span>{implementBusy ? "Writing…" : doc.implementedPath ? "Update Code" : "Implement"}</span>
          </button>

          <button
            type="button"
            onClick={() => persistDocument(doc, true)}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] sm:text-[11.5px] font-semibold cursor-pointer shadow-xs transition-colors shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500/40"
          >
            {cloudSignedIn ? "Save & Sync" : "Save"}
          </button>
        </div>
      </header>

      {/* Open Design Tabs Bar */}
      <div
        role="tablist"
        aria-label="Open designs"
        className="bg-slate-50 border-b border-gray-200 px-2 sm:px-3 py-1 flex items-center gap-1 overflow-x-auto shrink-0 select-none"
      >
        {openDocs.map((tabDoc) => {
          const isActive = tabDoc.id === doc.id;
          return (
            <div
              key={tabDoc.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onClick={() => {
                const targetPage =
                  tabDoc.pages.find((p) => p.id === tabDoc.activePageId) || tabDoc.pages[0];
                setActiveDocId(tabDoc.id);
                const rootId = targetPage?.root.id || null;
                setSelectedId(rootId);
                setSelectedIds(rootId ? [rootId] : []);
                setEditingTextId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  const targetPage =
                    tabDoc.pages.find((p) => p.id === tabDoc.activePageId) || tabDoc.pages[0];
                  setActiveDocId(tabDoc.id);
                  const rootId = targetPage?.root.id || null;
                  setSelectedId(rootId);
                  setSelectedIds(rootId ? [rootId] : []);
                  setEditingTextId(null);
                }
              }}
              className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] max-w-[220px] shrink-0 cursor-pointer transition-all border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${
                isActive
                  ? "bg-white border-gray-300 text-slate-900 font-semibold shadow-2xs"
                  : "bg-transparent border-transparent text-slate-500 hover:bg-white/70 hover:text-slate-800"
              }`}
            >
              <span className="truncate">{tabDoc.name}</span>
              {tabDoc.projectName && (
                <span className="hidden md:inline text-[10.5px] text-slate-400 font-normal shrink-0 max-w-[90px] truncate">
                  · {tabDoc.projectName}
                </span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tabDoc.id);
                }}
                aria-label={`Close ${tabDoc.name}`}
                className="w-5 h-5 rounded-sm hover:bg-gray-200 text-slate-400 hover:text-slate-800 flex items-center justify-center text-[11px] leading-none shrink-0 cursor-pointer transition-colors"
              >
                ×
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={openNewBlankTab}
          title="Open new blank design tab"
          aria-label="Open new blank design tab"
          className="px-2 py-1 rounded-lg text-[12px] font-bold text-slate-500 hover:text-slate-900 hover:bg-white/80 cursor-pointer shrink-0 transition-colors"
        >
          +
        </button>
      </div>

      {/* Persistent Prompt + Project + Model Bar */}
      <div className="bg-white border-b border-gray-200 px-2 sm:px-4 py-2 flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 relative z-20">
        <DesignProjectPicker
          selectedProject={selectedDesignProject}
          projectsList={projectsList}
          scanningProject={scanningProject}
          projectScan={projectScan}
          align="left"
          onSelectProject={handleSelectDesignProject}
          onRescan={handleRescanProject}
          onCreateProject={handleCreateDesignProject}
        />

        <DesignModelSelect
          value={designModel}
          models={availableGuiModels}
          compact
          onChange={handleSelectModelChange}
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleGenerateFirstDraft({
              prompt: studioInputPrompt,
              kit: draftKit,
              viewport: draftViewport,
              mode: draftMode,
              autoDetectKitAndMode: true,
            });
          }}
          className="flex-1 min-w-[210px] flex items-center gap-1.5"
        >
          <input
            value={studioInputPrompt}
            onChange={(e) => setStudioInputPrompt(e.target.value)}
            aria-label="Design prompt"
            placeholder={`Design a GUI for "${selectedDesignProject.name}"… (opens in new tab)`}
            className="flex-1 min-w-0 min-h-[38px] bg-slate-50 border border-slate-200 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 rounded-xl px-3 py-1.5 text-[12px] text-slate-900 placeholder:text-slate-400 outline-none transition-all"
          />
          <button
            type="submit"
            disabled={aiBusy || scanningProject || !studioInputPrompt.trim()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0d99ff] hover:bg-sky-600 text-white text-[12px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0 whitespace-nowrap shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50"
          >
            {aiBusy ? "Designing…" : scanningProject ? "Scanning…" : "Design"}
          </button>
        </form>
      </div>

      {/* Main 3-Pane Studio Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <aside className="hidden lg:flex lg:w-[248px] shrink-0 h-full overflow-hidden border-r border-gray-200">
          <div className="w-full h-full">
            <DesignLayersAndAssets {...layersPanelProps} />
          </div>
        </aside>

        <main
          ref={stageRef}
          onMouseDown={handleCanvasMouseDown}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            try {
              const raw = e.dataTransfer.getData("application/json");
              if (raw) handleInsertAsset(JSON.parse(raw) as AssetComponentDefinition);
            } catch {}
          }}
          style={{
            backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
          className={`flex-1 relative overflow-auto items-start justify-center p-3 sm:p-8 bg-[#f8fafc] flex ${
            activeTool === "hand" || spacePressed ? "cursor-grab active:cursor-grabbing" : ""
          }`}
        >
          {activePage.viewport === "desktop" && (
            <div className="sm:hidden absolute top-2 left-1/2 -translate-x-1/2 z-20 bg-slate-900/85 text-white text-[10.5px] font-medium px-3 py-1 rounded-lg shadow-sm flex items-center gap-1.5 whitespace-nowrap">
              <span>Desktop Artboard (1200px)</span>
              <button
                type="button"
                onClick={() => handleSwitchViewport("mobile")}
                className="text-sky-300 font-bold underline cursor-pointer"
              >
                Switch to Mobile 390px
              </button>
            </div>
          )}

          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "top center",
              width: canvasRootNode.width,
              minHeight: canvasRootNode.height,
            }}
            className="transition-transform duration-75 shadow-[0_20px_50px_rgba(15,23,42,0.14)] rounded-xs mb-20 lg:mb-0"
          >
            <DesignCanvasNode
              node={canvasRootNode}
              vars={doc.variables}
              selectedId={selectedNode.id}
              selectedIds={selectedIds}
              hoveredId={hoveredId}
              editingTextId={editingTextId}
              isRoot
              parentLayout="VERTICAL"
              zoom={zoom}
              activeTool={spacePressed ? "hand" : activeTool}
              showLayoutGuides={showLayoutGuides}
              auditErrorNodeIds={auditErrorNodeIds}
              auditWarnNodeIds={auditWarnNodeIds}
              onSelect={handleCanvasSelect}
              onHover={setHoveredId}
              onStartEditText={setEditingTextId}
              onUpdateNode={handleUpdateNode}
            />
          </div>
        </main>

        <aside className="hidden lg:flex lg:w-[296px] shrink-0 h-full overflow-hidden border-l border-gray-200">
          <div className="w-full h-full">
            <DesignInspectorPanel {...inspectorPanelProps} />
          </div>
        </aside>
      </div>

      <DesignMobileDockAndSheet
        activeTool={activeTool}
        mobileDrawer={mobileDrawer}
        selectedNode={selectedNode}
        layersProps={layersPanelProps}
        inspectorProps={inspectorPanelProps}
        onToggleTool={() => {
          setActiveTool((t) => (t === "select" ? "hand" : "select"));
          notify(activeTool === "select" ? "Pan Hand enabled" : "Select Tool enabled");
        }}
        onSetDrawer={setMobileDrawer}
        onFitCanvas={() => fitCanvasToViewport(rootNode.width)}
        onPreviewPrototype={() => setShowPrototype(true)}
        onInsertPrimitive={handleInsertPrimitive}
        onInsertAsset={handleInsertAsset}
      />

      <DesignFirstDraftModal
        open={showFirstDraftModal}
        aiBusy={aiBusy}
        prompt={draftPrompt}
        kit={draftKit}
        viewport={draftViewport}
        mode={draftMode}
        onPromptChange={setDraftPrompt}
        onKitChange={setDraftKit}
        onViewportChange={setDraftViewport}
        onModeChange={setDraftMode}
        onClose={() => setShowFirstDraftModal(false)}
        onSubmit={() =>
          void handleGenerateFirstDraft({
            prompt: draftPrompt,
            kit: draftKit,
            viewport: draftViewport,
            mode: draftMode,
          })
        }
      />

      <DesignPrototypeModal
        open={showPrototype}
        doc={doc}
        initialPageId={activePage.id}
        onClose={() => setShowPrototype(false)}
      />
    </div>
  );
};
