import React, { useState, useMemo } from "react";
import {
  DESIGN_PALETTES,
  resolvePaintColor,
  type DesignNode,
  type DesignTokenKey,
  type DesignVariables,
  type LayoutMode,
  type LayoutSizing,
  type PrimaryAxisAlign,
  type CounterAxisAlign,
} from "../../shared/figmaTypes";
import { compileNodeToHtmlCss, compileNodeToReactTailwind } from "../../utils/figmaCodegen";
import { copyText } from "../../utils/clipboard";

interface DesignInspectorPanelProps {
  root: DesignNode;
  selectedNode: DesignNode;
  vars: DesignVariables;
  isRootSelected: boolean;
  aiBusy: boolean;
  lastAiExplanation: string;
  onUpdateNode: (id: string, patch: Partial<DesignNode>) => void;
  onUpdateVariables: (
    patch: Partial<DesignVariables>,
    options?: { updateRadius?: boolean; updateFonts?: boolean; scaleSpacing?: number }
  ) => void;
  onApplyAiEdit: (instruction: string) => Promise<void>;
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

export const DesignInspectorPanel: React.FC<DesignInspectorPanelProps> = ({
  root,
  selectedNode,
  vars,
  isRootSelected,
  aiBusy,
  lastAiExplanation,
  onUpdateNode,
  onUpdateVariables,
  onApplyAiEdit,
  notify,
}) => {
  const [tab, setTab] = useState<"design" | "first-draft" | "code">("design");
  const [editPrompt, setEditPrompt] = useState("");
  const [codeLang, setCodeLang] = useState<"tsx" | "html" | "json">("tsx");
  const [codeScope, setCodeScope] = useState<"selected" | "root">("selected");

  const activeFill = selectedNode.fills?.[0];
  const resolvedFillColor = activeFill ? resolvePaintColor(activeFill, vars) : vars.surface;
  const activeStroke = selectedNode.strokes?.[0];
  const resolvedStrokeColor = activeStroke ? resolvePaintColor(activeStroke, vars) : vars.border;
  const hasShadow = Boolean(selectedNode.effects?.some((e) => e.visible !== false && e.type === "DROP_SHADOW"));
  const activeShadow = selectedNode.effects?.find((e) => e.type === "DROP_SHADOW");

  const compiledCode = useMemo(() => {
    const target = codeScope === "root" ? root : selectedNode;
    if (codeLang === "tsx") return compileNodeToReactTailwind(target, vars);
    if (codeLang === "html") return compileNodeToHtmlCss(target, vars, target.name);
    return JSON.stringify(target, null, 2);
  }, [codeLang, codeScope, root, selectedNode, vars]);

  const handleDownloadCode = () => {
    const ext = codeLang === "tsx" ? "tsx" : codeLang === "html" ? "html" : "json";
    const slug = (codeScope === "root" ? root.name : selectedNode.name)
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

  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200 text-[12.5px] text-slate-800">
      {/* Modern Segmented Inspector Tab Bar */}
      <div className="p-2 border-b border-slate-100 bg-slate-50/80 shrink-0">
        <div className="flex bg-slate-200/70 p-1 rounded-xl gap-1">
          {(
            [
              { id: "design", label: "Inspect" },
              { id: "first-draft", label: "✦ First Draft" },
              { id: "code", label: "Code" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex-1 py-1.5 text-[11.5px] font-semibold rounded-lg transition-all cursor-pointer ${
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
          {/* Layer Summary & Dimensions */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[13px] text-slate-900 truncate">{selectedNode.name}</span>
              <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                {selectedNode.type}
              </span>
            </div>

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
                  min={8}
                  value={Math.round(selectedNode.width)}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      width: Math.max(8, Number(e.target.value) || 8),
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
                  min={8}
                  value={Math.round(selectedNode.height)}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      height: Math.max(8, Number(e.target.value) || 8),
                      layoutSizingVertical: "FIXED",
                    })
                  }
                  className="w-full bg-transparent outline-none font-mono text-[12px] tabular-nums text-slate-800"
                />
              </label>
            </div>

            {!isRootSelected && (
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
            )}
          </div>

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

                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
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
                </>
              )}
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
            </div>
          )}

          {/* Appearance (Radius & Opacity) */}
          <div className="p-4 space-y-3">
            <span className="text-[12px] font-bold text-slate-900 block">Appearance</span>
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
            </div>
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
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
                  <input
                    type="color"
                    value={resolvedFillColor.startsWith("#") && resolvedFillColor.length === 7 ? resolvedFillColor : "#ffffff"}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        fills: [{ type: "SOLID", color: e.target.value, opacity: activeFill.opacity ?? 1 }],
                      })
                    }
                    className="w-6 h-6 rounded-lg border border-slate-200 cursor-pointer p-0 bg-transparent"
                  />
                  <span className="font-mono text-[11.5px] text-slate-700 uppercase flex-1 font-medium">
                    {resolvedFillColor}
                  </span>
                </div>
                <select
                  value={activeFill.tokenRef || ""}
                  onChange={(e) => {
                    const tok = e.target.value as "" | DesignTokenKey;
                    onUpdateNode(selectedNode.id, {
                      fills: [
                        {
                          type: "SOLID",
                          color: tok ? vars[tok] : resolvedFillColor,
                          opacity: activeFill.opacity ?? 1,
                          ...(tok ? { tokenRef: tok } : {}),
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
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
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

      {/* DEV INSPECT / CODEGEN TAB */}
      {tab === "code" && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 border-b border-slate-100 space-y-2.5 shrink-0 bg-slate-50/50">
            <div className="flex gap-1 bg-slate-200/70 p-1 rounded-xl">
              {(
                [
                  { id: "tsx", label: "React + Tailwind" },
                  { id: "html", label: "HTML + CSS" },
                  { id: "json", label: "Scene JSON" },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setCodeLang(l.id)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                    codeLang === l.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2">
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
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    copyText(compiledCode);
                    notify("Copied code to clipboard");
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-semibold text-slate-700 cursor-pointer shadow-2xs"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCode}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-[11.5px] font-semibold text-white cursor-pointer shadow-sm"
                >
                  Export
                </button>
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
