import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import api from "../api";
import {
  applyVariablesToTree,
  ASSET_COMPONENTS,
  createStarterDocument,
  deleteNodeById,
  DESIGN_KIT_PRESETS,
  duplicateNodeById,
  findNodeById,
  findParentNode,
  insertChildNode,
  moveNodeSibling,
  moveNodeToParent,
  uid,
  updateNodeById,
  VIEWPORT_DIMENSIONS,
  type AssetComponentDefinition,
  type DesignDocument,
  type DesignKitId,
  type DesignNode,
  type DesignVariables,
  type DesignViewport,
} from "../shared/figmaTypes";
import { compileNodeToHtmlCss } from "../utils/figmaCodegen";
import { DesignCanvasNode } from "../components/design/DesignCanvasNode";
import { DesignLayersAndAssets } from "../components/design/DesignLayersAndAssets";
import { DesignInspectorPanel } from "../components/design/DesignInspectorPanel";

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
  selectedModel: string;
  launchConfig?: DesignStudioLaunchConfig | null;
  notify: (msg: string) => void;
}

const LOCAL_DOCS_KEY = "af_design_documents_v4";

function loadLocalDocs(): DesignDocument[] {
  try {
    const raw = localStorage.getItem(LOCAL_DOCS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalDocs(docs: DesignDocument[]) {
  try {
    localStorage.setItem(LOCAL_DOCS_KEY, JSON.stringify(docs.slice(0, 20)));
  } catch {
    // ignore quota errors
  }
}

function scaleSpacingRecursive(node: DesignNode, factor: number): DesignNode {
  return {
    ...node,
    ...(typeof node.itemSpacing === "number"
      ? { itemSpacing: Math.max(0, Math.round(node.itemSpacing * factor)) }
      : {}),
    ...(typeof node.paddingTop === "number"
      ? { paddingTop: Math.max(0, Math.round(node.paddingTop * factor)) }
      : {}),
    ...(typeof node.paddingRight === "number"
      ? { paddingRight: Math.max(0, Math.round(node.paddingRight * factor)) }
      : {}),
    ...(typeof node.paddingBottom === "number"
      ? { paddingBottom: Math.max(0, Math.round(node.paddingBottom * factor)) }
      : {}),
    ...(typeof node.paddingLeft === "number"
      ? { paddingLeft: Math.max(0, Math.round(node.paddingLeft * factor)) }
      : {}),
    ...(node.children
      ? { children: node.children.map((c) => scaleSpacingRecursive(c, factor)) }
      : {}),
  };
}

export const DesignStudioView: React.FC<DesignStudioViewProps> = ({
  onBack,
  selectedModel,
  launchConfig,
  notify,
}) => {
  const [doc, setDoc] = useState<DesignDocument>(() => {
    const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
    const initialVp: DesignViewport = isMobile ? "mobile" : "desktop";
    const existing = loadLocalDocs();
    if (existing.length > 0) return existing[0];
    return createStarterDocument(
      isMobile ? "Mobile App · First Draft" : "Product Overview · First Draft",
      "simple-ds",
      initialVp
    );
  });
  const [savedDocs, setSavedDocs] = useState<DesignDocument[]>(() => loadLocalDocs());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<"select" | "hand">("select");
  const [zoom, setZoom] = useState<number>(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) return 0.9;
    return 0.75;
  });
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  const [historyPast, setHistoryPast] = useState<DesignDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<DesignDocument[]>([]);

  const [showFirstDraftModal, setShowFirstDraftModal] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftKit, setDraftKit] = useState<DesignKitId>("simple-ds");
  const [draftViewport, setDraftViewport] = useState<DesignViewport>("desktop");
  const [draftMode, setDraftMode] = useState<"light" | "dark">("light");
  const [aiBusy, setAiBusy] = useState(false);
  const [lastAiExplanation, setLastAiExplanation] = useState("");
  const [showDocsMenu, setShowDocsMenu] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<"layers" | "inspect" | "add" | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const handledLaunchNonceRef = useRef<number>(-1);

  const activePage = useMemo(
    () => doc.pages.find((p) => p.id === doc.activePageId) || doc.pages[0],
    [doc]
  );

  const rootNode = activePage.root;

  const selectedNode = useMemo(() => {
    if (!selectedId) return rootNode;
    return findNodeById(rootNode, selectedId) || rootNode;
  }, [rootNode, selectedId]);

  const isRootSelected = selectedNode.id === rootNode.id;

  // Keep local + server saved document list synced
  useEffect(() => {
    api.listDesignDocuments().then((remote) => {
      if (remote.length > 0) {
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
      }
    });
  }, []);

  // Auto-fit zoom cleanly on mount or viewport switch
  const fitCanvasToViewport = useCallback(
    (vpWidth = rootNode.width) => {
      const containerWidth =
        stageRef.current?.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 780);
      const padding = containerWidth < 500 ? 20 : 72;
      const target = Math.min(1.2, Math.max(0.28, (containerWidth - padding) / vpWidth));
      setZoom(Number(target.toFixed(2)));
      setPan({ x: 0, y: 0 });
    },
    [rootNode.width]
  );

  useEffect(() => {
    fitCanvasToViewport(rootNode.width);
  }, [activePage.id, fitCanvasToViewport, rootNode.width]);

  const commitDocChange = useCallback((updater: (prev: DesignDocument) => DesignDocument, recordHistory = true) => {
    setDoc((prev) => {
      const next = { ...updater(prev), updatedAt: new Date().toISOString() };
      if (recordHistory) {
        setHistoryPast((h) => [...h.slice(-29), prev]);
        setHistoryFuture([]);
      }
      return next;
    });
  }, []);

  const persistDocument = useCallback(
    async (targetDoc: DesignDocument, showToast = true) => {
      setSavedDocs((prev) => {
        const next = [targetDoc, ...prev.filter((d) => d.id !== targetDoc.id)];
        saveLocalDocs(next);
        return next;
      });
      try {
        await api.saveDesignDocument(targetDoc);
        if (showToast) notify(`Saved "${targetDoc.name}"`);
      } catch {
        if (showToast) notify(`Saved "${targetDoc.name}" locally`);
      }
    },
    [notify]
  );

  const handleGenerateFirstDraft = useCallback(
    async (opts: {
      prompt: string;
      kit: DesignKitId;
      viewport: DesignViewport;
      mode: "light" | "dark";
    }) => {
      const cleanPrompt = opts.prompt.trim();
      if (!cleanPrompt) {
        notify("Describe the UI screen you want to generate");
        return;
      }
      setAiBusy(true);
      try {
        const res = await api.generateDesignDraft({
          prompt: cleanPrompt,
          kit: opts.kit,
          viewport: opts.viewport,
          mode: opts.mode,
          model: selectedModel,
        });
        const newPageId = uid("page");
        const nextDoc: DesignDocument = {
          id: uid("doc"),
          name: res.name || cleanPrompt.slice(0, 42),
          updatedAt: new Date().toISOString(),
          kit: opts.kit,
          variables: res.variables,
          activePageId: newPageId,
          pages: [
            {
              id: newPageId,
              name: "Page 1 · First Draft",
              viewport: res.viewport,
              root: res.root,
            },
          ],
        };
        setHistoryPast((h) => [...h.slice(-29), doc]);
        setHistoryFuture([]);
        setDoc(nextDoc);
        setSelectedId(res.root.id);
        setLastAiExplanation(res.summary || "Generated editable First Draft layout.");
        setShowFirstDraftModal(false);
        setMobileDrawer(null);
        await persistDocument(nextDoc, false);
        notify(`Generated "${nextDoc.name}"`);
      } catch (err: any) {
        notify(err?.message || "First Draft generation failed");
      } finally {
        setAiBusy(false);
      }
    },
    [doc, notify, persistDocument, selectedModel]
  );

  // Process launchConfig coming from Home Design Tab or /design command
  useEffect(() => {
    if (!launchConfig || launchConfig.nonce === handledLaunchNonceRef.current) return;
    handledLaunchNonceRef.current = launchConfig.nonce;

    if (launchConfig.mode === "open" && launchConfig.docId) {
      const found = savedDocs.find((d) => d.id === launchConfig.docId);
      if (found) {
        setDoc(found);
        setSelectedId(found.pages[0]?.root.id || null);
      }
      return;
    }

    if (launchConfig.mode === "blank") {
      const kit = launchConfig.kit || "simple-ds";
      const vp = launchConfig.viewport || DESIGN_KIT_PRESETS[kit].defaultViewport;
      const blankDoc = createStarterDocument("Untitled Design", kit, vp, launchConfig.themeMode || "light");
      setDoc(blankDoc);
      setSelectedId(blankDoc.pages[0].root.id);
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
  }, [launchConfig, savedDocs, handleGenerateFirstDraft]);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const prev = past[past.length - 1];
      setHistoryFuture((f) => [doc, ...f.slice(0, 29)]);
      setDoc(prev);
      return past.slice(0, -1);
    });
  }, [doc]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((p) => [...p.slice(-29), doc]);
      setDoc(next);
      return future.slice(1);
    });
  }, [doc]);

  const updateActivePageRoot = useCallback(
    (updater: (root: DesignNode) => DesignNode, recordHistory = true) => {
      commitDocChange(
        (prev) => ({
          ...prev,
          pages: prev.pages.map((p) => (p.id === activePage.id ? { ...p, root: updater(p.root) } : p)),
        }),
        recordHistory
      );
    },
    [activePage.id, commitDocChange]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<DesignNode>) => {
      updateActivePageRoot(
        (root) => updateNodeById(root, nodeId, (n) => ({ ...n, ...patch })),
        true
      );
    },
    [updateActivePageRoot]
  );

  const handleInsertIntoSelected = useCallback(
    (newNode: DesignNode) => {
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
    },
    [rootNode, selectedNode, updateActivePageRoot]
  );

  const handleInsertPrimitive = useCallback(
    (kind: "FRAME" | "RECTANGLE" | "ELLIPSE" | "TEXT") => {
      const v = doc.variables;
      let node: DesignNode;
      if (kind === "FRAME") {
        node = {
          id: uid("frame"),
          name: "Auto Layout Frame",
          type: "FRAME",
          width: 320,
          height: 140,
          layoutMode: "VERTICAL",
          primaryAxisAlignItems: "MIN",
          counterAxisAlignItems: "MIN",
          itemSpacing: 12,
          paddingTop: 20,
          paddingRight: 20,
          paddingBottom: 20,
          paddingLeft: 20,
          layoutSizingHorizontal: "FILL",
          layoutSizingVertical: "HUG",
          cornerRadius: v.radiusBase,
          fills: [{ type: "SOLID", color: v.surface, tokenRef: "surface" }],
          strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
          strokeWeight: 1,
          children: [],
        };
      } else if (kind === "RECTANGLE") {
        node = {
          id: uid("rect"),
          name: "Rectangle",
          type: "RECTANGLE",
          width: 160,
          height: 96,
          cornerRadius: Math.max(4, Math.round(v.radiusBase * 0.75)),
          fills: [{ type: "SOLID", color: v.surfaceAlt, tokenRef: "surfaceAlt" }],
          strokes: [{ type: "SOLID", color: v.border, tokenRef: "border" }],
          strokeWeight: 1,
          layoutSizingHorizontal: "FIXED",
          layoutSizingVertical: "FIXED",
        };
      } else if (kind === "ELLIPSE") {
        node = {
          id: uid("oval"),
          name: "Ellipse",
          type: "ELLIPSE",
          width: 64,
          height: 64,
          cornerRadius: 9999,
          fills: [{ type: "SOLID", color: v.primary, tokenRef: "primary" }],
          layoutSizingHorizontal: "FIXED",
          layoutSizingVertical: "FIXED",
        };
      } else {
        node = {
          id: uid("text"),
          name: "Text Layer",
          type: "TEXT",
          width: 240,
          height: 28,
          characters: "Double-click to edit text",
          layoutSizingHorizontal: "HUG",
          layoutSizingVertical: "HUG",
          fills: [{ type: "SOLID", color: v.text, tokenRef: "text" }],
          textStyle: {
            fontFamily: v.fontBody,
            fontSize: 16,
            fontWeight: 600,
            lineHeight: 24,
            textAlign: "LEFT",
          },
        };
      }
      handleInsertIntoSelected(node);
      setActiveTool("select");
      notify(`Added ${node.name}`);
    },
    [doc.variables, handleInsertIntoSelected, notify]
  );

  const handleInsertAsset = useCallback(
    (asset: AssetComponentDefinition) => {
      const built = asset.build(doc.variables);
      handleInsertIntoSelected(built);
      notify(`Inserted ${asset.name}`);
    },
    [doc.variables, handleInsertIntoSelected, notify]
  );

  const handleDeleteSelected = useCallback(
    (targetId = selectedNode.id) => {
      if (targetId === rootNode.id) {
        notify("Root page frame cannot be deleted");
        return;
      }
      updateActivePageRoot((root) => deleteNodeById(root, targetId));
      if (selectedId === targetId) setSelectedId(rootNode.id);
    },
    [notify, rootNode.id, selectedId, selectedNode.id, updateActivePageRoot]
  );

  const handleDuplicateSelected = useCallback(
    (targetId = selectedNode.id) => {
      if (targetId === rootNode.id) return;
      let cloned: string | null = null;
      updateActivePageRoot((root) => {
        const res = duplicateNodeById(root, targetId);
        cloned = res.clonedId;
        return res.root;
      });
      if (cloned) setSelectedId(cloned);
    },
    [rootNode.id, selectedNode.id, updateActivePageRoot]
  );

  const handleGroupNode = useCallback(
    (nodeId: string) => {
      const target = findNodeById(rootNode, nodeId);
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
        function replaceInParent(n: DesignNode): DesignNode {
          if (n.id === parent.id) {
            return {
              ...n,
              children: (n.children || []).map((c) => (c.id === nodeId ? groupFrame : c)),
            };
          }
          if (!n.children) return n;
          return { ...n, children: n.children.map(replaceInParent) };
        }
        return replaceInParent(root);
      });
      setSelectedId(groupFrame.id);
      notify(`Grouped "${target.name}" into Frame`);
    },
    [doc.variables, notify, rootNode, updateActivePageRoot]
  );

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
      setAiBusy(true);
      try {
        const res = await api.editDesignWithAI({
          instruction,
          targetNode: selectedNode,
          variables: doc.variables,
          isRoot: isRootSelected,
          model: selectedModel,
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
        setLastAiExplanation(res.explanation || "Updated design");
        notify(res.explanation || "AI design edit applied");
      } catch (err: any) {
        notify(err?.message || "Failed to apply AI edit");
      } finally {
        setAiBusy(false);
      }
    },
    [activePage.id, commitDocChange, doc.variables, isRootSelected, notify, selectedModel, selectedNode]
  );

  const handleSwitchViewport = (vp: DesignViewport) => {
    const dims = VIEWPORT_DIMENSIONS[vp];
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
                layoutSizingHorizontal: "FIXED",
                layoutSizingVertical: "FIXED",
              },
            }
          : p
      ),
    }));
    fitCanvasToViewport(dims.width);
  };

  const handleAddPage = () => {
    const pageNum = doc.pages.length + 1;
    const newPageId = uid("page");
    const vp = activePage.viewport;
    const dims = VIEWPORT_DIMENSIONS[vp];
    const newRoot: DesignNode = {
      id: uid("root"),
      name: `Page ${pageNum} Frame`,
      type: "FRAME",
      width: dims.width,
      height: dims.height,
      layoutMode: "VERTICAL",
      primaryAxisAlignItems: "MIN",
      counterAxisAlignItems: "STRETCH",
      itemSpacing: 20,
      paddingTop: 32,
      paddingRight: 32,
      paddingBottom: 32,
      paddingLeft: 32,
      layoutSizingHorizontal: "FIXED",
      layoutSizingVertical: "FIXED",
      clipsContent: true,
      fills: [{ type: "SOLID", color: doc.variables.bg, tokenRef: "bg" }],
      children: [],
    };
    commitDocChange((prev) => ({
      ...prev,
      activePageId: newPageId,
      pages: [...prev.pages, { id: newPageId, name: `Page ${pageNum}`, viewport: vp, root: newRoot }],
    }));
    setSelectedId(newRoot.id);
  };

  // Keyboard shortcuts matching Figma (Undo/Redo, Tools V/H/F/R/O/T, Delete, Space Pan)
  useEffect(() => {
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

      if (inInput || editingTextId || showFirstDraftModal) return;

      if (e.code === "Space") {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === "v" || e.key === "V") setActiveTool("select");
      else if (e.key === "h" || e.key === "H") setActiveTool("hand");
      else if (e.key === "f" || e.key === "F") handleInsertPrimitive("FRAME");
      else if (e.key === "r" || e.key === "R") handleInsertPrimitive("RECTANGLE");
      else if (e.key === "o" || e.key === "O") handleInsertPrimitive("ELLIPSE");
      else if (e.key === "t" || e.key === "T") handleInsertPrimitive("TEXT");
      else if (e.key === "Backspace" || e.key === "Delete") {
        if (!isRootSelected) {
          e.preventDefault();
          handleDeleteSelected();
        }
      } else if (e.key === "Escape") {
        setSelectedId(rootNode.id);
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
    handleInsertPrimitive,
    handleRedo,
    handleUndo,
    isRootSelected,
    rootNode.id,
    showFirstDraftModal,
  ]);

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    const isPanning = activeTool === "hand" || spacePressed || e.button === 1;
    if (!isPanning) {
      setSelectedId(rootNode.id);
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

  return (
    <div className="absolute inset-0 z-20 bg-slate-100 flex flex-col overflow-hidden text-slate-900">
      {/* Top Figma Studio Header */}
      <header className="h-12 bg-white text-slate-800 px-2 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-3 shrink-0 border-b border-gray-200 shadow-2xs z-30 select-none">
        {/* Left: Back & Document Title */}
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
            className="bg-transparent hover:bg-gray-100 focus:bg-white focus:ring-1 focus:ring-sky-500 rounded-md px-1.5 py-1 text-[12px] sm:text-[13px] font-bold text-slate-900 outline-none w-28 sm:w-44 truncate transition-all"
          />

          {/* Quick Viewport Switcher */}
          <div className="flex items-center bg-gray-100 p-0.5 rounded-lg text-[10.5px] sm:text-[11px] font-semibold text-slate-600 shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchViewport("mobile")}
              className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                activePage.viewport === "mobile"
                  ? "bg-white text-sky-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Switch to Mobile Viewport (390px)"
            >
              <span>📱</span>
              <span className="hidden sm:inline">Mobile</span>
              <span className="sm:hidden">390</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchViewport("desktop")}
              className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                activePage.viewport === "desktop"
                  ? "bg-white text-sky-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Switch to Desktop Viewport (1200px)"
            >
              <span>💻</span>
              <span className="hidden sm:inline">Desktop</span>
              <span className="sm:hidden">1200</span>
            </button>
          </div>
        </div>

        {/* Center: Desktop Minimalist Tool Strip */}
        <div className="hidden lg:flex items-center gap-0.5 bg-gray-100 p-1 rounded-xl border border-gray-200/80 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTool("select")}
            title="Select & Move [V]"
            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold transition-all cursor-pointer ${
              activeTool === "select" ? "bg-white text-sky-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Move
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("hand")}
            title="Hand Pan [H]"
            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold transition-all cursor-pointer ${
              activeTool === "hand" ? "bg-white text-sky-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Hand
          </button>
          <span className="w-px h-3.5 bg-gray-300 mx-0.5" />
          <button
            type="button"
            onClick={() => handleInsertPrimitive("FRAME")}
            title="Insert Auto Layout Frame [F]"
            className="px-2 py-1 rounded-lg text-[11.5px] font-medium text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-all cursor-pointer"
          >
            + Frame
          </button>
          <button
            type="button"
            onClick={() => handleInsertPrimitive("RECTANGLE")}
            title="Insert Rectangle [R]"
            className="px-2 py-1 rounded-lg text-[11.5px] font-medium text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-all cursor-pointer"
          >
            □ Rect
          </button>
          <button
            type="button"
            onClick={() => handleInsertPrimitive("ELLIPSE")}
            title="Insert Ellipse [O]"
            className="px-2 py-1 rounded-lg text-[11.5px] font-medium text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-all cursor-pointer"
          >
            ○ Oval
          </button>
          <button
            type="button"
            onClick={() => handleInsertPrimitive("TEXT")}
            title="Insert Text Layer [T]"
            className="px-2 py-1 rounded-lg text-[11.5px] font-medium text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-all cursor-pointer"
          >
            T Text
          </button>
        </div>

        {/* Right: First Draft AI, Undo/Redo, Zoom, More Menu & Save */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowFirstDraftModal(true)}
            className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-[#0d99ff] hover:bg-sky-500 text-white text-[11px] sm:text-[12px] font-semibold cursor-pointer shadow-xs transition-all flex items-center gap-1 whitespace-nowrap"
            title="First Draft AI Generator"
          >
            <span>✦</span>
            <span className="hidden sm:inline">First Draft AI</span>
            <span className="sm:hidden">AI</span>
          </button>

          {/* Desktop Undo / Redo */}
          <div className="hidden lg:flex items-center bg-gray-100 rounded-lg p-0.5 border border-gray-200">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyPast.length === 0}
              title="Undo (Ctrl+Z)"
              className="w-7 h-7 flex items-center justify-center text-[12px] text-slate-700 hover:bg-white rounded-md disabled:opacity-30 cursor-pointer transition-colors"
            >
              ↶
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyFuture.length === 0}
              title="Redo (Ctrl+Shift+Z)"
              className="w-7 h-7 flex items-center justify-center text-[12px] text-slate-700 hover:bg-white rounded-md disabled:opacity-30 cursor-pointer transition-colors"
            >
              ↷
            </button>
          </div>

          {/* Zoom Fit */}
          <button
            type="button"
            onClick={() => fitCanvasToViewport(rootNode.width)}
            title="Fit Canvas to Screen"
            className="px-1.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-slate-700 font-mono text-[10.5px] sm:text-[11px] font-semibold cursor-pointer"
          >
            {Math.round(zoom * 100)}%
          </button>

          {/* Overflow Menu (...) for Files, Export, etc. */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowDocsMenu((v) => !v)}
              className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer text-xs"
              title="Files & Actions"
              aria-label="More menu"
            >
              •••
            </button>
            {showDocsMenu && (
              <div
                onClick={() => setShowDocsMenu(false)}
                className="absolute right-0 top-full mt-1.5 w-56 bg-white text-slate-900 rounded-2xl border border-gray-200 shadow-2xl z-50 p-2 space-y-1 animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="px-2 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  File Actions
                </div>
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
                  onClick={() => {
                    handleSwitchViewport(activePage.viewport === "mobile" ? "desktop" : "mobile");
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] font-medium hover:bg-gray-50 flex items-center justify-between text-slate-700 cursor-pointer"
                >
                  <span>Toggle Viewport</span>
                  <span className="text-[10px] text-gray-400">
                    {activePage.viewport === "mobile" ? "Switch to 1200px" : "Switch to 390px"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fresh = createStarterDocument(
                      activePage.viewport === "mobile" ? "Mobile App · First Draft" : "Untitled Draft",
                      doc.kit,
                      activePage.viewport
                    );
                    setDoc(fresh);
                    setSelectedId(fresh.pages[0].root.id);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-sky-600 hover:bg-sky-50 cursor-pointer"
                >
                  + New Blank Document
                </button>

                <div className="pt-1 border-t border-gray-100">
                  <div className="px-2 py-1 text-[10.5px] font-semibold text-slate-400">
                    Saved Documents ({savedDocs.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-0.5">
                    {savedDocs.map((d) => (
                      <div
                        key={d.id}
                        onClick={() => {
                          setDoc(d);
                          setSelectedId(d.pages[0]?.root.id || null);
                        }}
                        className={`px-2 py-1 rounded-md text-[11px] truncate cursor-pointer ${
                          d.id === doc.id ? "bg-sky-50 text-sky-800 font-semibold" : "hover:bg-gray-50 text-slate-700"
                        }`}
                      >
                        {d.name}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Quick Save */}
          <button
            type="button"
            onClick={() => persistDocument(doc, true)}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] sm:text-[11.5px] font-semibold cursor-pointer shadow-xs transition-colors shrink-0"
          >
            Save
          </button>
        </div>
      </header>

      {/* Main 3-Pane Studio Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Left Panel: Layers, Assets, Variables (Desktop Pinned) */}
        <aside className="hidden lg:flex lg:w-[244px] shrink-0 h-full overflow-hidden border-r border-gray-200">
          <div className="w-full h-full">
            <DesignLayersAndAssets
              root={rootNode}
              selectedId={selectedNode.id}
              hoveredId={hoveredId}
              vars={doc.variables}
              onSelect={(id) => {
                setSelectedId(id);
              }}
              onHover={setHoveredId}
              onRenameNode={(id, name) => handleUpdateNode(id, { name })}
              onToggleVisible={(id) => {
                const target = findNodeById(rootNode, id);
                if (target) handleUpdateNode(id, { visible: target.visible === false });
              }}
              onToggleLocked={(id) => {
                const target = findNodeById(rootNode, id);
                if (target) handleUpdateNode(id, { locked: !target.locked });
              }}
              onDuplicateNode={(id) => handleDuplicateSelected(id)}
              onDeleteNode={(id) => handleDeleteSelected(id)}
              onMoveSibling={(id, dir) => updateActivePageRoot((r) => moveNodeSibling(r, id, dir))}
              onMoveNodeToParent={(draggedId, targetParentId) =>
                updateActivePageRoot((r) => moveNodeToParent(r, draggedId, targetParentId))
              }
              onGroupNode={handleGroupNode}
              onInsertAsset={handleInsertAsset}
              onUpdateVariables={handleUpdateVariables}
            />
          </div>
        </aside>

        {/* Center Interactive Artboard Stage */}
        <main
          ref={stageRef}
          onMouseDown={handleCanvasMouseDown}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            try {
              const raw = e.dataTransfer.getData("application/json");
              if (raw) {
                const asset: AssetComponentDefinition = JSON.parse(raw);
                handleInsertAsset(asset);
              }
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
          {/* Helper Viewport Badge on Canvas for Mobile */}
          {activePage.viewport === "desktop" && (
            <div className="sm:hidden absolute top-2 left-1/2 -translate-x-1/2 z-20 bg-slate-900/80 text-white text-[10px] font-medium px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1.5 whitespace-nowrap">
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
              width: rootNode.width,
              minHeight: rootNode.height,
            }}
            className="transition-transform duration-75 shadow-[0_20px_50px_rgba(15,23,42,0.14)] rounded-xs mb-20 lg:mb-0"
          >
            <DesignCanvasNode
              node={rootNode}
              vars={doc.variables}
              selectedId={selectedNode.id}
              hoveredId={hoveredId}
              editingTextId={editingTextId}
              isRoot
              parentLayout="VERTICAL"
              zoom={zoom}
              activeTool={spacePressed ? "hand" : activeTool}
              onSelect={(id) => {
                setSelectedId(id);
                setEditingTextId(null);
              }}
              onHover={setHoveredId}
              onStartEditText={setEditingTextId}
              onUpdateNode={handleUpdateNode}
            />
          </div>
        </main>

        {/* Right Panel: Design, First Draft, Code (Desktop Pinned) */}
        <aside className="hidden lg:flex lg:w-[290px] shrink-0 h-full overflow-hidden border-l border-gray-200">
          <div className="w-full h-full">
            <DesignInspectorPanel
              root={rootNode}
              selectedNode={selectedNode}
              vars={doc.variables}
              isRootSelected={isRootSelected}
              aiBusy={aiBusy}
              lastAiExplanation={lastAiExplanation}
              onUpdateNode={handleUpdateNode}
              onUpdateVariables={handleUpdateVariables}
              onApplyAiEdit={handleApplyAiEdit}
              notify={notify}
            />
          </div>
        </aside>
      </div>

      {/* Floating Mobile Action Dock */}
      <div className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-white/95 backdrop-blur-md rounded-2xl border border-gray-200/90 shadow-xl px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
        <button
          type="button"
          onClick={() => {
            setActiveTool((t) => (t === "select" ? "hand" : "select"));
            notify(activeTool === "select" ? "Pan Hand enabled" : "Select Tool enabled");
          }}
          className={`px-2.5 py-1.5 rounded-xl flex items-center gap-1 transition-all cursor-pointer ${
            activeTool === "select" ? "bg-slate-900 text-white shadow-xs" : "bg-gray-100 text-slate-800"
          }`}
        >
          <span>{activeTool === "select" ? "↖" : "✋"}</span>
          <span>{activeTool === "select" ? "Move" : "Hand"}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileDrawer((d) => (d === "add" ? null : "add"))}
          className={`px-2.5 py-1.5 rounded-xl flex items-center gap-1 transition-all cursor-pointer ${
            mobileDrawer === "add" ? "bg-sky-50 text-sky-600 border border-sky-300" : "bg-gray-100 text-slate-800"
          }`}
        >
          <span>+</span>
          <span>Insert</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileDrawer((d) => (d === "layers" ? null : "layers"))}
          className={`px-2.5 py-1.5 rounded-xl flex items-center gap-1 transition-all cursor-pointer ${
            mobileDrawer === "layers" ? "bg-sky-50 text-sky-600 border border-sky-300" : "bg-gray-100 text-slate-800"
          }`}
        >
          <span>⊞</span>
          <span>Layers</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileDrawer((d) => (d === "inspect" ? null : "inspect"))}
          className={`px-2.5 py-1.5 rounded-xl flex items-center gap-1 transition-all cursor-pointer ${
            mobileDrawer === "inspect" ? "bg-sky-50 text-sky-600 border border-sky-300" : "bg-gray-100 text-slate-800"
          }`}
        >
          <span>⚡</span>
          <span>Inspect</span>
        </button>

        <button
          type="button"
          onClick={() => fitCanvasToViewport(rootNode.width)}
          className="px-2 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-slate-700 cursor-pointer"
          title="Fit Canvas to Screen"
        >
          Fit
        </button>
      </div>

      {/* Mobile Bottom Sheet Modal */}
      {mobileDrawer && (
        <div
          onClick={() => setMobileDrawer(null)}
          className="lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex flex-col justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl border-t border-gray-200 shadow-2xl max-h-[78vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200"
          >
            {/* Sheet Handle & Header */}
            <div className="relative flex items-center justify-between px-4 py-3 border-b border-gray-100 shrink-0">
              <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto absolute left-1/2 -translate-x-1/2 top-2" />
              <span className="text-[13px] font-bold text-slate-900 mt-1">
                {mobileDrawer === "layers"
                  ? "Scene Layers & Tokens"
                  : mobileDrawer === "inspect"
                    ? `Properties · ${selectedNode.name}`
                    : "Insert Element or Component"}
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawer(null)}
                className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-slate-600 text-xs font-bold cursor-pointer transition-colors"
                aria-label="Close panel"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0">
              {mobileDrawer === "layers" && (
                <DesignLayersAndAssets
                  root={rootNode}
                  selectedId={selectedNode.id}
                  hoveredId={hoveredId}
                  vars={doc.variables}
                  onSelect={(id) => {
                    setSelectedId(id);
                    setMobileDrawer(null);
                  }}
                  onHover={setHoveredId}
                  onRenameNode={(id, name) => handleUpdateNode(id, { name })}
                  onToggleVisible={(id) => {
                    const target = findNodeById(rootNode, id);
                    if (target) handleUpdateNode(id, { visible: target.visible === false });
                  }}
                  onToggleLocked={(id) => {
                    const target = findNodeById(rootNode, id);
                    if (target) handleUpdateNode(id, { locked: !target.locked });
                  }}
                  onDuplicateNode={(id) => handleDuplicateSelected(id)}
                  onDeleteNode={(id) => handleDeleteSelected(id)}
                  onMoveSibling={(id, dir) => updateActivePageRoot((r) => moveNodeSibling(r, id, dir))}
                  onMoveNodeToParent={(draggedId, targetParentId) =>
                    updateActivePageRoot((r) => moveNodeToParent(r, draggedId, targetParentId))
                  }
                  onGroupNode={handleGroupNode}
                  onInsertAsset={(asset) => {
                    handleInsertAsset(asset);
                    setMobileDrawer(null);
                  }}
                  onUpdateVariables={handleUpdateVariables}
                />
              )}

              {mobileDrawer === "inspect" && (
                <DesignInspectorPanel
                  root={rootNode}
                  selectedNode={selectedNode}
                  vars={doc.variables}
                  isRootSelected={isRootSelected}
                  aiBusy={aiBusy}
                  lastAiExplanation={lastAiExplanation}
                  onUpdateNode={handleUpdateNode}
                  onUpdateVariables={handleUpdateVariables}
                  onApplyAiEdit={handleApplyAiEdit}
                  notify={notify}
                />
              )}

              {mobileDrawer === "add" && (
                <div className="p-4 space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Basic Primitives
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertPrimitive("FRAME");
                        setMobileDrawer(null);
                      }}
                      className="p-3 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <span className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 font-bold flex items-center justify-center text-sm">
                        #
                      </span>
                      <div>
                        <div className="text-[12px] font-semibold text-slate-900">+ Auto Frame</div>
                        <div className="text-[10px] text-slate-500">Auto Layout flexbox</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertPrimitive("TEXT");
                        setMobileDrawer(null);
                      }}
                      className="p-3 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-600 font-bold flex items-center justify-center text-sm">
                        T
                      </span>
                      <div>
                        <div className="text-[12px] font-semibold text-slate-900">+ Text</div>
                        <div className="text-[10px] text-slate-500">Editable typography</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertPrimitive("RECTANGLE");
                        setMobileDrawer(null);
                      }}
                      className="p-3 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <span className="w-8 h-8 rounded-lg bg-purple-100 text-purple-600 font-bold flex items-center justify-center text-sm">
                        □
                      </span>
                      <div>
                        <div className="text-[12px] font-semibold text-slate-900">Rectangle</div>
                        <div className="text-[10px] text-slate-500">Shape or card fill</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertPrimitive("ELLIPSE");
                        setMobileDrawer(null);
                      }}
                      className="p-3 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-600 font-bold flex items-center justify-center text-sm">
                        ○
                      </span>
                      <div>
                        <div className="text-[12px] font-semibold text-slate-900">Ellipse</div>
                        <div className="text-[10px] text-slate-500">Avatar or badge</div>
                      </div>
                    </button>
                  </div>

                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 pt-2">
                    Pre-Built Components
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ASSET_COMPONENTS.map((asset) => (
                      <button
                        key={asset.key}
                        type="button"
                        onClick={() => {
                          handleInsertAsset(asset);
                          setMobileDrawer(null);
                        }}
                        className="p-2.5 rounded-xl border border-gray-200 hover:border-sky-500 hover:bg-sky-50/50 flex items-center justify-between text-left cursor-pointer transition-all"
                      >
                        <div>
                          <div className="text-[12px] font-semibold text-slate-900">{asset.name}</div>
                          <div className="text-[10.5px] text-slate-500">{asset.category} · {asset.description}</div>
                        </div>
                        <span className="text-[11px] font-semibold text-sky-600 shrink-0">+ Add</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* First Draft AI Prompt Modal */}
      {showFirstDraftModal && (
        <div
          onClick={() => !aiBusy && setShowFirstDraftModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[520px] bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-bold text-slate-900">Figma First Draft AI</h2>
                <p className="text-[12px] text-slate-500 mt-0.5">
                  Describe any interface to assemble a structured Auto Layout scene graph with bound design tokens.
                </p>
              </div>
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => setShowFirstDraftModal(false)}
                className="text-slate-400 hover:text-slate-800 text-[16px] px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <textarea
              rows={3}
              value={draftPrompt}
              onChange={(e) => setDraftPrompt(e.target.value)}
              placeholder="e.g. A B2B cloud observability dashboard with a navigation bar, 4 KPI metric cards, incident latency summary, and recent deployments table..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] outline-none focus:border-slate-900 resize-none"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600 block">Design System Kit</span>
                <select
                  value={draftKit}
                  onChange={(e) => setDraftKit(e.target.value as DesignKitId)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                >
                  {Object.values(DESIGN_KIT_PRESETS).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600 block">Target Frame</span>
                <select
                  value={draftViewport}
                  onChange={(e) => setDraftViewport(e.target.value as DesignViewport)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                >
                  <option value="desktop">Desktop (1200px)</option>
                  <option value="tablet">Tablet (768px)</option>
                  <option value="mobile">Mobile (390px)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600 block">Color Mode</span>
                <select
                  value={draftMode}
                  onChange={(e) => setDraftMode(e.target.value as "light" | "dark")}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                >
                  <option value="light">Light Mode</option>
                  <option value="dark">Dark Mode</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                "SaaS analytics dashboard with revenue KPIs and recent activity",
                "Fintech mobile wallet screen with balance card and quick transfers",
                "Developer API landing page with hero, 3 pricing cards & CTA",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDraftPrompt(preset)}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer text-left"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => setShowFirstDraftModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-[12px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={aiBusy || !draftPrompt.trim()}
                onClick={() =>
                  handleGenerateFirstDraft({
                    prompt: draftPrompt,
                    kit: draftKit,
                    viewport: draftViewport,
                    mode: draftMode,
                  })
                }
                className="px-4 py-2 rounded-lg bg-[#0d99ff] hover:bg-sky-600 text-white text-[12px] font-semibold disabled:opacity-45 cursor-pointer"
              >
                {aiBusy ? "Generating scene graph..." : "Generate First Draft"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
