import React, { useState, useMemo } from "react";
import {
  DESIGN_PALETTES,
  FIGMA_ICON_PATHS,
  exportW3CDesignTokens,
  flattenNodeTree,
  resolvePaintColor,
  uid,
  type AlignCommand,
  type BlendMode,
  type ConstraintHorizontal,
  type ConstraintVertical,
  type CounterAxisAlign,
  type DesignEffect,
  type DesignInteraction,
  type DesignNode,
  type DesignPage,
  type DesignTokenKey,
  type DesignVariables,
  type LayoutMode,
  type LayoutSizing,
  type PrimaryAxisAlign,
  type StrokeSides,
} from "../../shared/figmaTypes";
import { compileNodeToHtmlCss, compileNodeToReactTailwind } from "../../utils/figmaCodegen";
import {
  formatSkeleCode,
  type DesignCorpusEntry,
  type DesignIntegrityAudit,
} from "../../utils/figmaLayoutEngine";
import { copyText } from "../../utils/clipboard";

interface DesignInspectorPanelProps {
  root: DesignNode;
  selectedNode: DesignNode;
  vars: DesignVariables;
  isRootSelected: boolean;
  pages?: DesignPage[];
  activePageId?: string;
  components?: DesignNode[];
  selectedCount?: number;
  aiBusy: boolean;
  lastAiExplanation: string;
  onUpdateNode: (id: string, patch: Partial<DesignNode>) => void;
  onUpdateVariables: (
    patch: Partial<DesignVariables>,
    options?: { updateRadius?: boolean; updateFonts?: boolean; scaleSpacing?: number }
  ) => void;
  onApplyAiEdit: (instruction: string) => Promise<void>;
  onImplementDesign?: () => void;
  implementBusy?: boolean;
  onMakeComponent?: (id: string) => void;
  onDetachInstance?: (id: string) => void;
  onSyncInstances?: (masterId: string) => void;
  onAlignNodes?: (cmd: AlignCommand) => void;
  onPreviewPrototype?: () => void;
  audit?: DesignIntegrityAudit | null;
  previewWidth?: number | null;
  onPreviewWidthChange?: (width: number | null) => void;
  onSelectNode?: (id: string) => void;
  onRecoverTokens?: () => void;
  onRepairLayoutDrift?: () => void;
  corpusEntries?: DesignCorpusEntry[];
  onSaveToCorpus?: (promptText: string) => Promise<void>;
  onLoadCorpusEntry?: (entry: DesignCorpusEntry) => void;
  onDeleteCorpusEntry?: (id: string) => Promise<void>;
  corpusBusy?: boolean;
  notify: (msg: string) => void;
}

const TOKEN_OPTIONS: Array<{ value: "" | DesignTokenKey; label: string }> = [
  { value: "", label: "Custom Hex" },
  { value: "bg", label: "Token: Background" },
  { value: "surface", label: "Token: Card Surface" },
  { value: "surfaceAlt", label: "Token: Surface Alt" },
  { value: "text", label: "Token: Primary Text" },
  { value: "textMuted", label: "Token: Muted Text" },
  { value: "primary", label: "Token: Primary Accent" },
  { value: "primaryText", label: "Token: On Primary" },
  { value: "border", label: "Token: Border Hairline" },
];

const BLEND_MODES: BlendMode[] = ["NORMAL", "MULTIPLY", "SCREEN", "OVERLAY", "DARKEN", "LIGHTEN"];

const DesignInspectorPanelInner: React.FC<DesignInspectorPanelProps> = ({
  root,
  selectedNode,
  vars,
  isRootSelected,
  pages = [],
  activePageId,
  components = [],
  selectedCount = 1,
  aiBusy,
  lastAiExplanation,
  onUpdateNode,
  onUpdateVariables,
  onApplyAiEdit,
  onImplementDesign,
  implementBusy = false,
  onMakeComponent,
  onDetachInstance,
  onSyncInstances,
  onAlignNodes,
  onPreviewPrototype,
  audit = null,
  previewWidth = null,
  onPreviewWidthChange,
  onSelectNode,
  onRecoverTokens,
  onRepairLayoutDrift,
  corpusEntries = [],
  onSaveToCorpus,
  onLoadCorpusEntry,
  onDeleteCorpusEntry,
  corpusBusy = false,
  notify,
}) => {
  const [tab, setTab] = useState<"design" | "prototype" | "first-draft" | "verify" | "code">("design");
  const [editPrompt, setEditPrompt] = useState("");
  const [corpusPrompt, setCorpusPrompt] = useState("");
  const [codeLang, setCodeLang] = useState<"tsx" | "html" | "skele" | "json" | "tokens">("tsx");
  const [codeScope, setCodeScope] = useState<"selected" | "root">("selected");
  const [newVariantKey, setNewVariantKey] = useState("");
  const [newVariantValue, setNewVariantValue] = useState("");

  const activeFill = selectedNode.fills?.[0];
  const resolvedFillColor = activeFill ? resolvePaintColor(activeFill, vars) : vars.surface;
  const activeStroke = selectedNode.strokes?.[0];
  const resolvedStrokeColor = activeStroke ? resolvePaintColor(activeStroke, vars) : vars.border;
  const effects = selectedNode.effects || [];

  const masterComponent = useMemo(() => {
    if (selectedNode.type !== "INSTANCE" || !selectedNode.masterComponentId) return null;
    return components.find((c) => c.id === selectedNode.masterComponentId) || null;
  }, [components, selectedNode.masterComponentId, selectedNode.type]);

  const scrollTargetNodes = useMemo(
    () => flattenNodeTree(root, new Set()).filter((r) => r.node.id !== root.id),
    [root]
  );

  const compiledCode = useMemo(() => {
    if (codeLang === "tokens") return exportW3CDesignTokens(vars);
    const target = codeScope === "root" ? root : selectedNode;
    if (codeLang === "tsx") return compileNodeToReactTailwind(target, vars);
    if (codeLang === "html") return compileNodeToHtmlCss(target, vars, target.name);
    if (codeLang === "skele") return formatSkeleCode(target, vars);
    return JSON.stringify(target, null, 2);
  }, [codeLang, codeScope, root, selectedNode, vars]);

  const handleDownloadCode = () => {
    const ext =
      codeLang === "tsx"
        ? "tsx"
        : codeLang === "html"
          ? "html"
          : codeLang === "tokens"
            ? "tokens.json"
            : codeLang === "skele"
              ? "skele.json"
              : "json";
    const slug = (codeLang === "tokens" ? "design-tokens" : codeScope === "root" ? root.name : selectedNode.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const blob = new Blob([compiledCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug || "design"}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Downloaded ${a.download}`);
  };

  const handleSubmitEdit = async (promptText?: string) => {
    const q = (promptText ?? editPrompt).trim();
    if (!q || aiBusy) return;
    await onApplyAiEdit(q);
    if (!promptText) setEditPrompt("");
  };

  const canAutoLayout =
    selectedNode.type === "FRAME" ||
    selectedNode.type === "COMPONENT" ||
    selectedNode.type === "INSTANCE" ||
    selectedNode.type === "GROUP";

  const canBeComponent = selectedNode.type === "FRAME" || selectedNode.type === "GROUP";

  const handleAddEffect = (type: DesignEffect["type"]) => {
    const preset: DesignEffect =
      type === "DROP_SHADOW"
        ? { type: "DROP_SHADOW", color: "#00000018", offsetX: 0, offsetY: 6, blur: 18, spread: 0, visible: true }
        : type === "INNER_SHADOW"
          ? { type: "INNER_SHADOW", color: "#00000020", offsetX: 0, offsetY: 2, blur: 6, spread: 0, visible: true }
          : type === "LAYER_BLUR"
            ? { type: "LAYER_BLUR", color: "#00000000", offsetX: 0, offsetY: 0, blur: 8, visible: true }
            : { type: "BACKGROUND_BLUR", color: "#00000000", offsetX: 0, offsetY: 0, blur: 12, visible: true };
    onUpdateNode(selectedNode.id, { effects: [...effects, preset] });
  };

  const handleAddInteraction = () => {
    const fallbackDest = pages.find((p) => p.id !== activePageId)?.id || pages[0]?.id;
    const next: DesignInteraction = {
      id: uid("int"),
      trigger: "ON_CLICK",
      action: fallbackDest ? "NAVIGATE_TO" : "BACK",
      ...(fallbackDest ? { destinationPageId: fallbackDest } : {}),
      transition: "DISSOLVE",
    };
    onUpdateNode(selectedNode.id, {
      interactions: [...(selectedNode.interactions || []), next],
    });
  };

  const variantEntries = Object.entries(selectedNode.variantProperties || {});
  const masterDefs = masterComponent?.variantDefinitions || selectedNode.variantDefinitions || {};

  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200 text-[12.5px] text-slate-800">
      {/* Segmented Inspector Tab Bar */}
      <div className="p-2 border-b border-slate-100 bg-slate-50/80 shrink-0">
        <div className="flex bg-slate-200/70 p-1 rounded-xl gap-0.5">
          {(
            [
              { id: "design", label: "Inspect" },
              { id: "prototype", label: "Proto" },
              { id: "first-draft", label: "AI" },
              {
                id: "verify",
                label:
                  audit && audit.issues.length > 0
                    ? `Verify (${audit.issues.length})`
                    : "Verify",
              },
              { id: "code", label: "Code" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex-1 py-1.5 text-[10.5px] font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap px-1 ${
                tab === t.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* DESIGN INSPECTOR TAB */}
      {tab === "design" && (
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {/* Layer Summary, Alignment & Dimensions */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[13px] text-slate-900 truncate">
                {selectedCount > 1 ? `${selectedCount} Layers Selected` : selectedNode.name}
              </span>
              <span
                className={`font-mono text-[10.5px] font-semibold shrink-0 px-1.5 py-0.5 rounded ${
                  selectedNode.type === "COMPONENT" || selectedNode.type === "INSTANCE"
                    ? "bg-purple-50 text-purple-700"
                    : "text-slate-500"
                }`}
              >
                {selectedNode.type}
              </span>
            </div>

            {!isRootSelected && onAlignNodes && (
              <div className="space-y-1.5">
                <div className="flex items-center bg-slate-100 p-1 rounded-xl gap-0.5">
                  {(
                    [
                      { cmd: "LEFT", label: "⇤", title: "Align Left" },
                      { cmd: "CENTER_H", label: "↔", title: "Align Horizontal Center" },
                      { cmd: "RIGHT", label: "⇥", title: "Align Right" },
                      { cmd: "TOP", label: "⊤", title: "Align Top" },
                      { cmd: "CENTER_V", label: "↕", title: "Align Vertical Center" },
                      { cmd: "BOTTOM", label: "⊥", title: "Align Bottom" },
                    ] as Array<{ cmd: AlignCommand; label: string; title: string }>
                  ).map((a) => (
                    <button
                      key={a.cmd}
                      type="button"
                      title={a.title}
                      onClick={() => onAlignNodes(a.cmd)}
                      className="flex-1 py-1 rounded-lg text-[12px] font-semibold text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs cursor-pointer transition-all"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                {selectedCount >= 3 && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAlignNodes("DISTRIBUTE_H")}
                      className="py-1 px-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[10.5px] font-semibold text-slate-600 cursor-pointer"
                    >
                      Distribute H
                    </button>
                    <button
                      type="button"
                      onClick={() => onAlignNodes("DISTRIBUTE_V")}
                      className="py-1 px-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[10.5px] font-semibold text-slate-600 cursor-pointer"
                    >
                      Distribute V
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                <span className="text-[11px] text-slate-400 font-mono font-semibold">X</span>
                <input
                  type="number"
                  value={Math.round(selectedNode.x || 0)}
                  onChange={(e) => onUpdateNode(selectedNode.id, { x: Number(e.target.value) || 0 })}
                  className="w-full bg-transparent outline-none font-mono text-[12px] tabular-nums text-slate-800"
                />
              </label>
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                <span className="text-[11px] text-slate-400 font-mono font-semibold">Y</span>
                <input
                  type="number"
                  value={Math.round(selectedNode.y || 0)}
                  onChange={(e) => onUpdateNode(selectedNode.id, { y: Number(e.target.value) || 0 })}
                  className="w-full bg-transparent outline-none font-mono text-[12px] tabular-nums text-slate-800"
                />
              </label>
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                <span className="text-[11px] text-slate-400 font-mono font-semibold">W</span>
                <input
                  type="number"
                  min={1}
                  value={Math.round(selectedNode.width)}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      width: Math.max(1, Number(e.target.value) || 8),
                      layoutSizingHorizontal: "FIXED",
                    })
                  }
                  className="w-full bg-transparent outline-none font-mono text-[12px] tabular-nums text-slate-800"
                />
              </label>
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                <span className="text-[11px] text-slate-400 font-mono font-semibold">H</span>
                <input
                  type="number"
                  min={1}
                  value={Math.round(selectedNode.height)}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      height: Math.max(1, Number(e.target.value) || 8),
                      layoutSizingVertical: "FIXED",
                    })
                  }
                  className="w-full bg-transparent outline-none font-mono text-[12px] tabular-nums text-slate-800"
                />
              </label>
            </div>

            {!isRootSelected && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">H Resizing</span>
                    <select
                      value={selectedNode.layoutSizingHorizontal || "FILL"}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          layoutSizingHorizontal: e.target.value as LayoutSizing,
                        })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11.5px] outline-none"
                    >
                      <option value="FIXED">Fixed width</option>
                      <option value="HUG">Hug contents</option>
                      <option value="FILL">Fill container</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">V Resizing</span>
                    <select
                      value={selectedNode.layoutSizingVertical || "HUG"}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          layoutSizingVertical: e.target.value as LayoutSizing,
                        })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11.5px] outline-none"
                    >
                      <option value="FIXED">Fixed height</option>
                      <option value="HUG">Hug contents</option>
                      <option value="FILL">Fill container</option>
                    </select>
                  </label>
                </div>

                {/* Flow vs Absolute Positioning inside Auto Layout */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] font-medium text-slate-500">Positioning</span>
                  <div className="flex bg-slate-100 p-0.5 rounded-lg gap-0.5">
                    {(["AUTO", "ABSOLUTE"] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => onUpdateNode(selectedNode.id, { layoutPositioning: pos })}
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer transition-all ${
                          (selectedNode.layoutPositioning || "AUTO") === pos
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {pos === "AUTO" ? "Auto Flow" : "Absolute"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Responsive Constraints */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10.5px] font-medium text-slate-500">Constraint H</span>
                    <select
                      value={selectedNode.constraints?.horizontal || "LEFT"}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          constraints: {
                            vertical: selectedNode.constraints?.vertical || "TOP",
                            horizontal: e.target.value as ConstraintHorizontal,
                          },
                        })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-[11px] outline-none"
                    >
                      <option value="LEFT">Left</option>
                      <option value="RIGHT">Right</option>
                      <option value="CENTER">Center</option>
                      <option value="LEFT_RIGHT">Left & Right</option>
                      <option value="SCALE">Scale</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] font-medium text-slate-500">Constraint V</span>
                    <select
                      value={selectedNode.constraints?.vertical || "TOP"}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          constraints: {
                            horizontal: selectedNode.constraints?.horizontal || "LEFT",
                            vertical: e.target.value as ConstraintVertical,
                          },
                        })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-[11px] outline-none"
                    >
                      <option value="TOP">Top</option>
                      <option value="BOTTOM">Bottom</option>
                      <option value="CENTER">Center</option>
                      <option value="TOP_BOTTOM">Top & Bottom</option>
                      <option value="SCALE">Scale</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Component & Variant Controls */}
          {!isRootSelected && (canBeComponent || selectedNode.type === "COMPONENT" || selectedNode.type === "INSTANCE") && (
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold text-slate-900">
                  {selectedNode.type === "COMPONENT"
                    ? "❖ Master Component"
                    : selectedNode.type === "INSTANCE"
                      ? "◇ Component Instance"
                      : "Component"}
                </span>
                {canBeComponent && onMakeComponent && (
                  <button
                    type="button"
                    onClick={() => onMakeComponent(selectedNode.id)}
                    className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    ❖ Create Component
                  </button>
                )}
                {selectedNode.type === "COMPONENT" && onSyncInstances && (
                  <button
                    type="button"
                    onClick={() => onSyncInstances(selectedNode.id)}
                    className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Sync Instances
                  </button>
                )}
                {selectedNode.type === "INSTANCE" && onDetachInstance && (
                  <button
                    type="button"
                    onClick={() => onDetachInstance(selectedNode.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Detach
                  </button>
                )}
              </div>

              {/* Variant Properties Editor / Switcher */}
              {(selectedNode.type === "COMPONENT" || selectedNode.type === "INSTANCE") && (
                <div className="space-y-2 pt-1">
                  {Object.keys(masterDefs).length > 0 && (
                    <div className="space-y-1.5">
                      {Object.entries(masterDefs).map(([propKey, options]) => (
                        <label key={propKey} className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-500 capitalize truncate">
                            {propKey}
                          </span>
                          <select
                            value={selectedNode.variantProperties?.[propKey] || options[0] || ""}
                            onChange={(e) =>
                              onUpdateNode(selectedNode.id, {
                                variantProperties: {
                                  ...(selectedNode.variantProperties || {}),
                                  [propKey]: e.target.value,
                                },
                              })
                            }
                            className="bg-purple-50/70 border border-purple-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-purple-900 outline-none"
                          >
                            {options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}

                  {variantEntries.length > 0 && Object.keys(masterDefs).length === 0 && (
                    <div className="space-y-1">
                      {variantEntries.map(([k, v]) => (
                        <div key={k} className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono text-purple-700 bg-purple-50 px-2 py-1 rounded-md truncate max-w-[90px]">
                            {k}
                          </span>
                          <input
                            value={v}
                            onChange={(e) =>
                              onUpdateNode(selectedNode.id, {
                                variantProperties: {
                                  ...(selectedNode.variantProperties || {}),
                                  [k]: e.target.value,
                                },
                              })
                            }
                            className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                          />
                          {selectedNode.type === "COMPONENT" && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...(selectedNode.variantProperties || {}) };
                                delete next[k];
                                onUpdateNode(selectedNode.id, { variantProperties: next });
                              }}
                              className="text-slate-400 hover:text-rose-600 px-1 cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedNode.type === "COMPONENT" && (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={newVariantKey}
                        onChange={(e) => setNewVariantKey(e.target.value)}
                        placeholder="Prop (e.g. size)"
                        className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                      />
                      <input
                        value={newVariantValue}
                        onChange={(e) => setNewVariantValue(e.target.value)}
                        placeholder="Val (md,lg)"
                        className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const k = newVariantKey.trim();
                          const rawV = newVariantValue.trim();
                          if (!k || !rawV) return;
                          const opts = rawV
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          onUpdateNode(selectedNode.id, {
                            variantProperties: {
                              ...(selectedNode.variantProperties || {}),
                              [k]: opts[0] || rawV,
                            },
                            ...(opts.length > 1
                              ? {
                                  variantDefinitions: {
                                    ...(selectedNode.variantDefinitions || {}),
                                    [k]: opts,
                                  },
                                }
                              : {}),
                          });
                          setNewVariantKey("");
                          setNewVariantValue("");
                        }}
                        className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-[11px] font-semibold cursor-pointer"
                      >
                        + Prop
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Auto Layout */}
          {canAutoLayout && (
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-slate-900">Auto Layout</span>
                <div className="flex bg-slate-100 p-1 rounded-xl gap-0.5">
                  {(
                    [
                      { m: "NONE", label: "None" },
                      { m: "HORIZONTAL", label: "Row ⇄" },
                      { m: "VERTICAL", label: "Col ⇅" },
                    ] as Array<{ m: LayoutMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.m}
                      type="button"
                      onClick={() => onUpdateNode(selectedNode.id, { layoutMode: opt.m })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                        (selectedNode.layoutMode || "NONE") === opt.m
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {(selectedNode.layoutMode || "NONE") !== "NONE" && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-500">Main Axis</span>
                      <select
                        value={selectedNode.primaryAxisAlignItems || "MIN"}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            primaryAxisAlignItems: e.target.value as PrimaryAxisAlign,
                          })
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11.5px] outline-none"
                      >
                        <option value="MIN">Start</option>
                        <option value="CENTER">Center</option>
                        <option value="MAX">End</option>
                        <option value="SPACE_BETWEEN">Space Between</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-500">Cross Axis</span>
                      <select
                        value={selectedNode.counterAxisAlignItems || "MIN"}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            counterAxisAlignItems: e.target.value as CounterAxisAlign,
                          })
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11.5px] outline-none"
                      >
                        <option value="MIN">Start</option>
                        <option value="CENTER">Center</option>
                        <option value="MAX">End</option>
                        <option value="STRETCH">Stretch</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 flex-1">
                      <span className="text-[11px] text-slate-400 font-medium">Gap</span>
                      <input
                        type="number"
                        min={0}
                        value={Math.round(selectedNode.itemSpacing || 0)}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            itemSpacing: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-transparent outline-none font-mono text-[11.5px] tabular-nums text-slate-800"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          individualPadding: !selectedNode.individualPadding,
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all ${
                        selectedNode.individualPadding
                          ? "bg-blue-50 border-blue-300 text-blue-700"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {selectedNode.individualPadding ? "4-Side Pad" : "Linked Pad"}
                    </button>
                  </div>

                  {selectedNode.individualPadding ? (
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { key: "paddingTop", label: "T" },
                          { key: "paddingRight", label: "R" },
                          { key: "paddingBottom", label: "B" },
                          { key: "paddingLeft", label: "L" },
                        ] as const
                      ).map((side) => (
                        <label
                          key={side.key}
                          className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5"
                        >
                          <span className="text-[10px] text-slate-400 font-mono">{side.label}</span>
                          <input
                            type="number"
                            min={0}
                            value={Math.round(selectedNode[side.key] || 0)}
                            onChange={(e) =>
                              onUpdateNode(selectedNode.id, {
                                [side.key]: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full bg-transparent outline-none font-mono text-[11px] tabular-nums text-slate-800"
                          />
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                        <span className="text-[11px] text-slate-400 font-medium">Pad X</span>
                        <input
                          type="number"
                          min={0}
                          value={Math.round(selectedNode.paddingLeft || 0)}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            onUpdateNode(selectedNode.id, { paddingLeft: v, paddingRight: v });
                          }}
                          className="w-full bg-transparent outline-none font-mono text-[11.5px] tabular-nums text-slate-800"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                        <span className="text-[11px] text-slate-400 font-medium">Pad Y</span>
                        <input
                          type="number"
                          min={0}
                          value={Math.round(selectedNode.paddingTop || 0)}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            onUpdateNode(selectedNode.id, { paddingTop: v, paddingBottom: v });
                          }}
                          className="w-full bg-transparent outline-none font-mono text-[11.5px] tabular-nums text-slate-800"
                        />
                      </label>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          layoutWrap: selectedNode.layoutWrap === "WRAP" ? "NO_WRAP" : "WRAP",
                          ...(selectedNode.layoutWrap !== "WRAP" && selectedNode.counterAxisSpacing === undefined
                            ? { counterAxisSpacing: selectedNode.itemSpacing || 12 }
                            : {}),
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all ${
                        selectedNode.layoutWrap === "WRAP"
                          ? "bg-blue-50 border-blue-300 text-blue-700"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {selectedNode.layoutWrap === "WRAP" ? "Wrap: ON" : "Wrap: OFF"}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          clipsContent: !selectedNode.clipsContent,
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all ${
                        selectedNode.clipsContent
                          ? "bg-slate-900 border-slate-900 text-white"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {selectedNode.clipsContent ? "Clip Content" : "Overflow Visible"}
                    </button>
                  </div>

                  {selectedNode.layoutWrap === "WRAP" && (
                    <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                      <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">Row Gap</span>
                      <input
                        type="number"
                        min={0}
                        value={Math.round(selectedNode.counterAxisSpacing ?? selectedNode.itemSpacing ?? 0)}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            counterAxisSpacing: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-transparent outline-none font-mono text-[11.5px] tabular-nums text-slate-800"
                      />
                    </label>
                  )}
                </>
              )}
            </div>
          )}

          {/* Vector Icon Picker */}
          {selectedNode.type === "VECTOR" && (
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-slate-900">Vector Icon Library</span>
                <label className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5 w-20">
                  <span className="text-[10px] text-slate-400">Stroke</span>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    step={0.5}
                    value={selectedNode.strokeWeight || 2}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        strokeWeight: Math.max(1, Math.min(4, Number(e.target.value) || 2)),
                      })
                    }
                    className="w-full bg-transparent outline-none font-mono text-[11px]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {Object.entries(FIGMA_ICON_PATHS).map(([iconName, pathD]) => {
                  const active = selectedNode.svgPath === pathD;
                  return (
                    <button
                      key={iconName}
                      type="button"
                      title={iconName}
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          svgPath: pathD,
                          name: `Icon / ${iconName}`,
                        })
                      }
                      className={`h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-all ${
                        active
                          ? "bg-blue-50 border-blue-500 text-blue-700"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-slate-300"
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="15"
                        height="15"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d={pathD} />
                      </svg>
                    </button>
                  );
                })}
              </div>
              <input
                value={selectedNode.svgPath || ""}
                onChange={(e) => onUpdateNode(selectedNode.id, { svgPath: e.target.value })}
                placeholder="Custom SVG path d=..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono text-[10.5px] outline-none"
              />
            </div>
          )}

          {/* Typography Section (TEXT nodes) */}
          {selectedNode.type === "TEXT" && (
            <div className="p-4 space-y-3">
              <span className="text-[12px] font-bold text-slate-900 block">Typography</span>
              <textarea
                rows={3}
                value={selectedNode.characters || ""}
                onChange={(e) => onUpdateNode(selectedNode.id, { characters: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[12px] outline-none focus:border-blue-500 resize-none shadow-2xs"
              />
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-500">Size</span>
                  <input
                    type="number"
                    min={10}
                    max={96}
                    value={selectedNode.textStyle?.fontSize || 14}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        textStyle: {
                          ...(selectedNode.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                          fontSize: Math.max(10, Number(e.target.value) || 14),
                        },
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono text-[11.5px] tabular-nums outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-500">Weight</span>
                  <select
                    value={selectedNode.textStyle?.fontWeight || 400}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        textStyle: {
                          ...(selectedNode.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                          fontWeight: Number(e.target.value) as 400 | 500 | 600 | 700 | 800,
                        },
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-[11.5px] outline-none"
                  >
                    <option value={400}>Regular</option>
                    <option value={500}>Medium</option>
                    <option value={600}>Semibold</option>
                    <option value={700}>Bold</option>
                    <option value={800}>Extra</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-500">Line</span>
                  <input
                    type="number"
                    min={12}
                    max={120}
                    value={selectedNode.textStyle?.lineHeight || 20}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        textStyle: {
                          ...(selectedNode.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                          lineHeight: Math.max(12, Number(e.target.value) || 20),
                        },
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono text-[11.5px] tabular-nums outline-none"
                  />
                </label>
              </div>
              <div className="flex bg-slate-100 p-1 rounded-xl gap-0.5">
                {(["LEFT", "CENTER", "RIGHT"] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    onClick={() =>
                      onUpdateNode(selectedNode.id, {
                        textStyle: {
                          ...(selectedNode.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                          textAlign: al,
                        },
                      })
                    }
                    className={`flex-1 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                      (selectedNode.textStyle?.textAlign || "LEFT") === al
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {al}
                  </button>
                ))}
              </div>
              <div className="flex bg-slate-100 p-1 rounded-xl gap-0.5">
                {(
                  [
                    { val: "NONE", label: "Aa" },
                    { val: "UPPERCASE", label: "AA" },
                    { val: "CAPITALIZE", label: "Title" },
                  ] as const
                ).map((tr) => (
                  <button
                    key={tr.val}
                    type="button"
                    onClick={() =>
                      onUpdateNode(selectedNode.id, {
                        textStyle: {
                          ...(selectedNode.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                          textTransform: tr.val,
                        },
                      })
                    }
                    className={`flex-1 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                      (selectedNode.textStyle?.textTransform || "NONE") === tr.val
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Appearance (Opacity, Blend Mode, Radius / Independent Corners) */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-slate-900">Appearance</span>
              {selectedNode.type !== "ELLIPSE" && selectedNode.type !== "TEXT" && (
                <button
                  type="button"
                  onClick={() => {
                    const base = Math.round(selectedNode.cornerRadius || 0);
                    onUpdateNode(selectedNode.id, {
                      cornerRadii: selectedNode.cornerRadii
                        ? undefined
                        : { topLeft: base, topRight: base, bottomRight: base, bottomLeft: base },
                    });
                  }}
                  className="text-[10.5px] text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                >
                  {selectedNode.cornerRadii ? "Unified Radius" : "4-Corner Radius"}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                <span className="text-[11px] text-slate-400 font-medium">Opacity</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={Math.round((selectedNode.opacity ?? 1) * 100)}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      opacity: Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100,
                    })
                  }
                  className="w-full bg-transparent outline-none font-mono text-[12px] tabular-nums text-slate-800"
                />
                <span className="text-[11px] text-slate-400">%</span>
              </label>

              {!selectedNode.cornerRadii ? (
                <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                  <span className="text-[11px] text-slate-400 font-medium">Radius</span>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={Math.round(selectedNode.cornerRadius || 0)}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        cornerRadius: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full bg-transparent outline-none font-mono text-[12px] tabular-nums text-slate-800"
                  />
                </label>
              ) : (
                <div className="flex items-center justify-center text-[11px] text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                  4-Corner Mode
                </div>
              )}
            </div>

            {selectedNode.cornerRadii && (
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { key: "topLeft", label: "TL" },
                    { key: "topRight", label: "TR" },
                    { key: "bottomRight", label: "BR" },
                    { key: "bottomLeft", label: "BL" },
                  ] as const
                ).map((c) => (
                  <label
                    key={c.key}
                    className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1"
                  >
                    <span className="text-[9.5px] text-slate-400 font-mono">{c.label}</span>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={Math.round(selectedNode.cornerRadii?.[c.key] || 0)}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          cornerRadii: {
                            ...selectedNode.cornerRadii!,
                            [c.key]: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                      className="w-full bg-transparent outline-none font-mono text-[11px] tabular-nums text-slate-800"
                    />
                  </label>
                ))}
              </div>
            )}

            <label className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">Blend Mode</span>
              <select
                value={selectedNode.blendMode || "NORMAL"}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, { blendMode: e.target.value as BlendMode })
                }
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-[11px] outline-none font-medium text-slate-700"
              >
                {BLEND_MODES.map((bm) => (
                  <option key={bm} value={bm}>
                    {bm}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Fill */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-slate-900">Fill</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateNode(selectedNode.id, {
                    fills: activeFill ? [] : [{ type: "SOLID", color: vars.surface, tokenRef: "surface" }],
                  })
                }
                className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
              >
                {activeFill ? "Remove" : "+ Add"}
              </button>
            </div>
            {activeFill && (
              <div className="space-y-2">
                {selectedNode.type !== "TEXT" && selectedNode.type !== "VECTOR" && (
                  <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                    {(["SOLID", "GRADIENT_LINEAR"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          onUpdateNode(selectedNode.id, {
                            fills: [
                              {
                                ...activeFill,
                                type: mode,
                                ...(mode === "GRADIENT_LINEAR"
                                  ? {
                                      gradientToColor: activeFill.gradientToColor || vars.surfaceAlt,
                                      gradientAngle: activeFill.gradientAngle ?? 135,
                                    }
                                  : {}),
                              },
                            ],
                          })
                        }
                        className={`flex-1 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                          activeFill.type === mode
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {mode === "SOLID" ? "Solid" : "Linear Gradient"}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                  <input
                    type="color"
                    value={resolvedFillColor.startsWith("#") && resolvedFillColor.length === 7 ? resolvedFillColor : "#ffffff"}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        fills: [
                          {
                            ...activeFill,
                            tokenRef: undefined,
                            color: e.target.value,
                            opacity: activeFill.opacity ?? 1,
                          },
                        ],
                      })
                    }
                    className="w-6 h-6 rounded-lg border border-slate-200 cursor-pointer p-0 bg-transparent"
                  />
                  <span className="font-mono text-[11.5px] text-slate-700 uppercase flex-1 font-medium">
                    {resolvedFillColor}
                  </span>
                </div>

                {activeFill.type === "GRADIENT_LINEAR" && (
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 flex-1">
                      <input
                        type="color"
                        value={
                          (activeFill.gradientToTokenRef ? vars[activeFill.gradientToTokenRef] : activeFill.gradientToColor || vars.surfaceAlt)
                            .slice(0, 7)
                        }
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            fills: [
                              {
                                ...activeFill,
                                gradientToTokenRef: undefined,
                                gradientToColor: e.target.value,
                              },
                            ],
                          })
                        }
                        className="w-5 h-5 rounded-md border border-slate-200 cursor-pointer p-0 bg-transparent"
                      />
                      <span className="font-mono text-[11px] text-slate-600 uppercase truncate">
                        To {activeFill.gradientToTokenRef || activeFill.gradientToColor || vars.surfaceAlt}
                      </span>
                    </div>
                    <label className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 w-20">
                      <input
                        type="number"
                        min={0}
                        max={360}
                        value={activeFill.gradientAngle ?? 135}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            fills: [{ ...activeFill, gradientAngle: Number(e.target.value) || 0 }],
                          })
                        }
                        className="w-full bg-transparent outline-none font-mono text-[11px] text-slate-800"
                      />
                      <span className="text-[10px] text-slate-400">°</span>
                    </label>
                  </div>
                )}

                <select
                  value={activeFill.tokenRef || ""}
                  onChange={(e) => {
                    const tok = e.target.value as "" | DesignTokenKey;
                    onUpdateNode(selectedNode.id, {
                      fills: [
                        {
                          ...activeFill,
                          type: activeFill.type,
                          color: tok ? vars[tok] : resolvedFillColor,
                          opacity: activeFill.opacity ?? 1,
                          ...(tok ? { tokenRef: tok } : { tokenRef: undefined }),
                        },
                      ],
                    });
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11.5px] outline-none font-medium text-slate-700"
                >
                  {TOKEN_OPTIONS.map((t) => (
                    <option key={t.label} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Stroke & Multi-Effects Stack */}
          {selectedNode.type !== "TEXT" && (
            <div className="p-4 space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold text-slate-900">Stroke</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateNode(selectedNode.id, {
                        strokes: activeStroke ? [] : [{ type: "SOLID", color: vars.border, tokenRef: "border" }],
                        strokeWeight: activeStroke ? 0 : 1,
                      })
                    }
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                  >
                    {activeStroke ? "Remove" : "+ Add"}
                  </button>
                </div>
                {activeStroke && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 flex-1">
                        <input
                          type="color"
                          value={resolvedStrokeColor.startsWith("#") && resolvedStrokeColor.length === 7 ? resolvedStrokeColor : "#e2e8f0"}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, {
                              strokes: [{ type: "SOLID", color: e.target.value, opacity: activeStroke.opacity ?? 1 }],
                            })
                          }
                          className="w-5 h-5 rounded-md border border-slate-200 cursor-pointer p-0 bg-transparent"
                        />
                        <span className="font-mono text-[11px] text-slate-700 uppercase truncate">
                          {resolvedStrokeColor}
                        </span>
                      </div>
                      <label className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 w-20">
                        <span className="text-[10.5px] text-slate-400">W</span>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={selectedNode.strokeWeight || 1}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, {
                              strokeWeight: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full bg-transparent outline-none font-mono text-[11px] text-slate-800"
                        />
                      </label>
                    </div>
                    <select
                      value={selectedNode.strokeSides || "ALL"}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          strokeSides: e.target.value as StrokeSides,
                        })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-[11.5px] outline-none font-medium text-slate-700"
                    >
                      <option value="ALL">All Sides</option>
                      <option value="BOTTOM">Bottom Divider</option>
                      <option value="TOP">Top Divider</option>
                      <option value="LEFT">Left Divider</option>
                      <option value="RIGHT">Right Divider</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Multi-Effect Stack (Drop Shadow, Inner Shadow, Layer Blur, Background Blur) */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-slate-900">Effects</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleAddEffect("DROP_SHADOW")}
                      className="px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-[10.5px] font-semibold text-slate-700 cursor-pointer"
                    >
                      + Shadow
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddEffect("BACKGROUND_BLUR")}
                      className="px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-[10.5px] font-semibold text-slate-700 cursor-pointer"
                    >
                      + Blur
                    </button>
                  </div>
                </div>

                {effects.map((eff, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between gap-1.5">
                      <select
                        value={eff.type}
                        onChange={(e) => {
                          const next = [...effects];
                          next[idx] = { ...eff, type: e.target.value as DesignEffect["type"] };
                          onUpdateNode(selectedNode.id, { effects: next });
                        }}
                        className="bg-white border border-slate-200 rounded-lg px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 outline-none"
                      >
                        <option value="DROP_SHADOW">Drop Shadow</option>
                        <option value="INNER_SHADOW">Inner Shadow</option>
                        <option value="LAYER_BLUR">Layer Blur</option>
                        <option value="BACKGROUND_BLUR">Background Blur</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...effects];
                            next[idx] = { ...eff, visible: eff.visible === false };
                            onUpdateNode(selectedNode.id, { effects: next });
                          }}
                          className="text-[11px] px-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                          title={eff.visible === false ? "Show effect" : "Hide effect"}
                        >
                          {eff.visible === false ? "◌" : "◉"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = effects.filter((_, i) => i !== idx);
                            onUpdateNode(selectedNode.id, { effects: next });
                          }}
                          className="text-[11px] px-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(eff.type === "DROP_SHADOW" || eff.type === "INNER_SHADOW") && (
                        <>
                          <label className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1">
                            <span className="text-[9.5px] text-slate-400">X</span>
                            <input
                              type="number"
                              value={eff.offsetX}
                              onChange={(e) => {
                                const next = [...effects];
                                next[idx] = { ...eff, offsetX: Number(e.target.value) || 0 };
                                onUpdateNode(selectedNode.id, { effects: next });
                              }}
                              className="w-full bg-transparent outline-none font-mono text-[10.5px]"
                            />
                          </label>
                          <label className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1">
                            <span className="text-[9.5px] text-slate-400">Y</span>
                            <input
                              type="number"
                              value={eff.offsetY}
                              onChange={(e) => {
                                const next = [...effects];
                                next[idx] = { ...eff, offsetY: Number(e.target.value) || 0 };
                                onUpdateNode(selectedNode.id, { effects: next });
                              }}
                              className="w-full bg-transparent outline-none font-mono text-[10.5px]"
                            />
                          </label>
                        </>
                      )}
                      <label className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1">
                        <span className="text-[9.5px] text-slate-400">Blur</span>
                        <input
                          type="number"
                          min={0}
                          value={eff.blur}
                          onChange={(e) => {
                            const next = [...effects];
                            next[idx] = { ...eff, blur: Math.max(0, Number(e.target.value) || 0) };
                            onUpdateNode(selectedNode.id, { effects: next });
                          }}
                          className="w-full bg-transparent outline-none font-mono text-[10.5px]"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PROTOTYPE INTERACTIONS TAB */}
      {tab === "prototype" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {onPreviewPrototype && (
            <button
              type="button"
              onClick={onPreviewPrototype}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-semibold cursor-pointer shadow-sm flex items-center justify-center gap-2 transition-colors"
            >
              <span>▶ Present Interactive Prototype</span>
            </button>
          )}

          <div className="flex items-center justify-between">
            <div>
              <span className="text-[12px] font-bold text-slate-900 block">Interactions</span>
              <span className="text-[11px] text-slate-500 truncate block max-w-[160px]">
                Target: {selectedNode.name}
              </span>
            </div>
            <button
              type="button"
              onClick={handleAddInteraction}
              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold cursor-pointer"
            >
              + Add Flow
            </button>
          </div>

          {(selectedNode.interactions || []).length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-200 text-center text-[11.5px] text-slate-500 space-y-1.5">
              <p>No prototype triggers on this layer yet.</p>
              <p className="text-[10.5px] text-slate-400">
                Add a click or hover flow to navigate between pages, open overlays, or scroll.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {(selectedNode.interactions || []).map((inter, idx) => (
                <div key={inter.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-blue-700">⚡ Flow #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          interactions: (selectedNode.interactions || []).filter((i) => i.id !== inter.id),
                        })
                      }
                      className="text-[11px] text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10.5px] text-slate-500">Trigger</span>
                      <select
                        value={inter.trigger}
                        onChange={(e) => {
                          const next = (selectedNode.interactions || []).map((i) =>
                            i.id === inter.id
                              ? { ...i, trigger: e.target.value as DesignInteraction["trigger"] }
                              : i
                          );
                          onUpdateNode(selectedNode.id, { interactions: next });
                        }}
                        className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                      >
                        <option value="ON_CLICK">On Click</option>
                        <option value="ON_HOVER">On Hover</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10.5px] text-slate-500">Action</span>
                      <select
                        value={inter.action}
                        onChange={(e) => {
                          const next = (selectedNode.interactions || []).map((i) =>
                            i.id === inter.id
                              ? { ...i, action: e.target.value as DesignInteraction["action"] }
                              : i
                          );
                          onUpdateNode(selectedNode.id, { interactions: next });
                        }}
                        className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                      >
                        <option value="NAVIGATE_TO">Navigate To</option>
                        <option value="OPEN_OVERLAY">Open Overlay</option>
                        <option value="SCROLL_TO">Scroll To Layer</option>
                        <option value="BACK">Back</option>
                      </select>
                    </label>
                  </div>

                  {(inter.action === "NAVIGATE_TO" || inter.action === "OPEN_OVERLAY") && (
                    <label className="space-y-1 block">
                      <span className="text-[10.5px] text-slate-500">Destination Page</span>
                      <select
                        value={inter.destinationPageId || ""}
                        onChange={(e) => {
                          const next = (selectedNode.interactions || []).map((i) =>
                            i.id === inter.id ? { ...i, destinationPageId: e.target.value } : i
                          );
                          onUpdateNode(selectedNode.id, { interactions: next });
                        }}
                        className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                      >
                        {pages.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {inter.action === "SCROLL_TO" && (
                    <label className="space-y-1 block">
                      <span className="text-[10.5px] text-slate-500">Target Layer</span>
                      <select
                        value={inter.destinationNodeId || ""}
                        onChange={(e) => {
                          const next = (selectedNode.interactions || []).map((i) =>
                            i.id === inter.id ? { ...i, destinationNodeId: e.target.value } : i
                          );
                          onUpdateNode(selectedNode.id, { interactions: next });
                        }}
                        className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                      >
                        <option value="">Select target layer…</option>
                        {scrollTargetNodes.map((item) => (
                          <option key={item.node.id} value={item.node.id}>
                            {item.node.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="space-y-1 block">
                    <span className="text-[10.5px] text-slate-500">Animation</span>
                    <select
                      value={inter.transition || "DISSOLVE"}
                      onChange={(e) => {
                        const next = (selectedNode.interactions || []).map((i) =>
                          i.id === inter.id
                            ? { ...i, transition: e.target.value as DesignInteraction["transition"] }
                            : i
                        );
                        onUpdateNode(selectedNode.id, { interactions: next });
                      }}
                      className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                    >
                      <option value="INSTANT">Instant</option>
                      <option value="DISSOLVE">Dissolve</option>
                      <option value="SLIDE_LEFT">Slide Left</option>
                    </select>
                  </label>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FIRST DRAFT AI + GLOBAL SLIDERS TAB */}
      {tab === "first-draft" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold text-slate-900">Make Changes (AI)</span>
              <span className="text-[10.5px] font-mono text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md truncate max-w-[140px]">
                {isRootSelected ? "Canvas Frame" : selectedNode.name}
              </span>
            </div>
            <textarea
              rows={3}
              value={editPrompt}
              onChange={(e) => setEditPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleSubmitEdit();
                }
              }}
              placeholder={
                isRootSelected
                  ? "e.g. Add a 3-tier pricing row below the hero and switch to dark mode..."
                  : `e.g. Make "${selectedNode.name}" more compact with stronger contrast...`
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[12px] outline-none focus:border-blue-500 resize-none shadow-2xs"
            />
            <button
              type="button"
              disabled={aiBusy || !editPrompt.trim()}
              onClick={() => handleSubmitEdit()}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold disabled:opacity-45 cursor-pointer transition-colors shadow-sm"
            >
              {aiBusy ? "Applying AI changes..." : "Apply AI Edit"}
            </button>
            {lastAiExplanation && (
              <p className="text-[11.5px] text-slate-700 bg-blue-50/80 border border-blue-200 rounded-xl p-3 leading-relaxed">
                {lastAiExplanation}
              </p>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                "Switch to dark mode",
                "Tighten spacing & padding",
                "Add a pricing tier row",
                "Elevate primary CTA contrast",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={aiBusy}
                  onClick={() => handleSubmitEdit(chip)}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer font-medium"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <span className="text-[11.5px] font-semibold text-slate-500 block">
              Theme Palette
            </span>
            <div className="grid grid-cols-2 gap-2">
              {DESIGN_PALETTES.map((pal) => {
                const modeTokens = vars.mode === "dark" ? pal.dark : pal.light;
                const active = vars.paletteName === pal.name;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => onUpdateVariables({ paletteName: pal.name, ...modeTokens })}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-[11.5px] cursor-pointer transition-all ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white font-semibold shadow-sm"
                        : "border-slate-200 hover:bg-slate-50 text-slate-700 bg-white"
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0 border border-black/10 shadow-2xs"
                      style={{ backgroundColor: modeTokens.primary }}
                    />
                    <span className="truncate">{pal.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11.5px]">
                <span className="font-semibold text-slate-700">Corner Radius Scale</span>
                <span className="font-mono tabular-nums text-slate-500 font-medium">{vars.radiusBase}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={2}
                value={vars.radiusBase}
                onChange={(e) =>
                  onUpdateVariables({ radiusBase: Number(e.target.value) }, { updateRadius: true })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11.5px]">
                <span className="font-semibold text-slate-700">Spacing Density</span>
                <span className="font-mono tabular-nums text-slate-500 font-medium">{vars.spacingScale}x</span>
              </div>
              <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                {[
                  { val: 0.8, label: "Compact" },
                  { val: 1, label: "Default" },
                  { val: 1.25, label: "Relaxed" },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      onUpdateVariables(
                        { spacingScale: opt.val },
                        { scaleSpacing: opt.val / (vars.spacingScale || 1) }
                      )
                    }
                    className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                      Math.abs(vars.spacingScale - opt.val) < 0.05
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VERIFY INTEGRITY, RESIZE STRESS TEST & CORPUS TAB */}
      {tab === "verify" && (
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {/* Responsive Width Stress-Test Scrubber */}
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold text-slate-900">Recursive Resize Preview</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700">
                  {previewWidth ?? Math.round(root.width)}px
                </span>
                {previewWidth !== null && onPreviewWidthChange && (
                  <button
                    type="button"
                    onClick={() => onPreviewWidthChange(null)}
                    className="text-[10.5px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            {onPreviewWidthChange && (
              <>
                <input
                  type="range"
                  min={360}
                  max={1280}
                  step={10}
                  aria-label="Preview responsive width"
                  value={previewWidth ?? Math.round(root.width)}
                  onChange={(e) => onPreviewWidthChange(Number(e.target.value))}
                  className="w-full accent-[#0d99ff] cursor-pointer"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  {[390, 768, 1200].map((w) => {
                    const active = (previewWidth ?? Math.round(root.width)) === w;
                    return (
                      <button
                        key={w}
                        type="button"
                        onClick={() => onPreviewWidthChange(w)}
                        className={`py-1 rounded-lg border text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white font-semibold"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        {w}px
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Deterministic Audit Metrics */}
          {audit && (
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-slate-900">Structural Verification</span>
                <span className="font-mono text-[12px] font-bold tabular-nums text-slate-900">
                  {audit.overallIntegrityPct}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="border border-slate-200 rounded-xl p-2.5 bg-slate-50/70">
                  <div className="text-[10.5px] text-slate-500">Token Recovery</div>
                  <div className="text-[13px] font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                    {audit.tokenRecoveryPct}% · {audit.boundPaints}/{audit.totalPaints}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-xl p-2.5 bg-slate-50/70">
                  <div className="text-[10.5px] text-slate-500">WCAG Contrast AA</div>
                  <div className="text-[13px] font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                    {audit.contrastPassPct}% · {audit.contrastPassed}/{audit.contrastTotal}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
                {audit.resizeScores.map((row) => (
                  <button
                    key={row.width}
                    type="button"
                    onClick={() => onPreviewWidthChange?.(row.width)}
                    className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <span className="text-[11px] font-medium text-slate-700">{row.label}</span>
                    <span
                      className={`text-[11px] font-mono tabular-nums font-semibold ${
                        row.passed ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {row.passed
                        ? "0 drift"
                        : `${row.overflowCount} drift · ${row.clipCount} clip`}
                    </span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                {onRecoverTokens && (
                  <button
                    type="button"
                    onClick={onRecoverTokens}
                    className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-800 cursor-pointer transition-colors"
                  >
                    Recover Tokens
                  </button>
                )}
                {onRepairLayoutDrift && (
                  <button
                    type="button"
                    onClick={onRepairLayoutDrift}
                    className="py-2 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Fix Layout Drift
                  </button>
                )}
              </div>

              {audit.issues.length === 0 ? (
                <p className="text-[11px] text-emerald-700 font-medium pt-1">
                  All checked constraints, contrast ratios, and token bindings pass cleanly.
                </p>
              ) : (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Detected Issues ({audit.issues.length})
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {audit.issues.slice(0, 20).map((issue) => (
                      <button
                        key={issue.id}
                        type="button"
                        onClick={() => onSelectNode?.(issue.nodeId)}
                        className="w-full text-left p-2 rounded-xl border border-slate-200 hover:border-sky-400 bg-white hover:bg-slate-50 transition-colors cursor-pointer space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                          <span className="font-semibold text-slate-800 truncate">{issue.nodeName}</span>
                          <span
                            className={`font-mono uppercase text-[9.5px] font-semibold shrink-0 ${
                              issue.severity === "error" ? "text-rose-600" : "text-amber-700"
                            }`}
                          >
                            {issue.category}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-slate-600 leading-snug">{issue.message}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Proprietary Prompt-to-Component Corpus */}
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-slate-900">Proprietary Corpus</span>
              <span className="font-mono text-[10.5px] tabular-nums text-slate-500">
                {corpusEntries.length} saved
              </span>
            </div>

            {onSaveToCorpus && (
              <div className="space-y-2">
                <input
                  value={corpusPrompt}
                  onChange={(e) => setCorpusPrompt(e.target.value)}
                  placeholder={`Prompt label (default: ${root.name})`}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11.5px] outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  disabled={corpusBusy}
                  onClick={async () => {
                    const label = corpusPrompt.trim() || `${root.name} responsive layout`;
                    await onSaveToCorpus(label);
                    setCorpusPrompt("");
                  }}
                  className="w-full py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
                >
                  {corpusBusy ? "Saving Skele-Code..." : "Save Verified Design to Corpus"}
                </button>
              </div>
            )}

            {corpusEntries.length > 0 && (
              <div className="space-y-1.5 pt-1 max-h-48 overflow-y-auto">
                {corpusEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="border border-slate-200 rounded-xl p-2.5 bg-white space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-semibold text-slate-900 truncate">
                        {entry.title}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-slate-500 shrink-0">
                        {entry.integrityPct}% · {entry.viewport}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 line-clamp-2">{entry.prompt}</div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      {onDeleteCorpusEntry && (
                        <button
                          type="button"
                          onClick={() => void onDeleteCorpusEntry(entry.id)}
                          className="text-[10.5px] text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                      {onLoadCorpusEntry && (
                        <button
                          type="button"
                          onClick={() => onLoadCorpusEntry(entry)}
                          className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                        >
                          Open Tree
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DEV INSPECT / CODEGEN TAB */}
      {tab === "code" && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 border-b border-slate-100 space-y-2.5 shrink-0 bg-slate-50/50">
            <div className="flex gap-1 bg-slate-200/70 p-1 rounded-xl">
              {(
                [
                  { id: "tsx", label: "React" },
                  { id: "html", label: "HTML" },
                  { id: "skele", label: "Skele" },
                  { id: "json", label: "JSON" },
                  { id: "tokens", label: "Tokens" },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setCodeLang(l.id)}
                  className={`flex-1 py-1.5 rounded-lg text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                    codeLang === l.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2">
              {codeLang !== "tokens" ? (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setCodeScope("selected")}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      codeScope === "selected"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeScope("root")}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      codeScope === "root"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Full Frame
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-medium text-slate-500">W3C Design Tokens</span>
              )}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    copyText(compiledCode);
                    notify("Copied code to clipboard");
                  }}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer shadow-2xs"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCode}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer shadow-2xs"
                >
                  Export
                </button>
                {onImplementDesign && (
                  <button
                    type="button"
                    disabled={implementBusy}
                    onClick={onImplementDesign}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-[11px] font-semibold text-white cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
                  >
                    {implementBusy ? "Writing…" : "Implement"}
                  </button>
                )}
              </div>
            </div>
          </div>

          <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-800 bg-slate-900/5 whitespace-pre">
            {compiledCode}
          </pre>
        </div>
      )}
    </div>
  );
};

export const DesignInspectorPanel = React.memo(DesignInspectorPanelInner);
