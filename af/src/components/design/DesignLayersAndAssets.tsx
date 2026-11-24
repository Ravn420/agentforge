import React, { useState, useMemo } from "react";
import {
  ASSET_COMPONENTS,
  DESIGN_PALETTES,
  FONT_PAIRINGS,
  flattenNodeTree,
  type AssetComponentDefinition,
  type DesignNode,
  type DesignTokenKey,
  type DesignVariables,
} from "../../shared/figmaTypes";

interface DesignLayersAndAssetsProps {
  root: DesignNode;
  selectedId: string | null;
  hoveredId: string | null;
  vars: DesignVariables;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onRenameNode: (id: string, name: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLocked: (id: string) => void;
  onDuplicateNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onMoveSibling: (id: string, direction: "up" | "down") => void;
  onMoveNodeToParent: (draggedId: string, targetParentId: string) => void;
  onGroupNode: (id: string) => void;
  onInsertAsset: (asset: AssetComponentDefinition) => void;
  onUpdateVariables: (patch: Partial<DesignVariables>, options?: { updateRadius?: boolean; updateFonts?: boolean }) => void;
}

const NODE_TYPE_ICONS: Record<string, string> = {
  FRAME: "⊞",
  GROUP: "◫",
  COMPONENT: "❖",
  INSTANCE: "◇",
  TEXT: "T",
  RECTANGLE: "▢",
  ELLIPSE: "◯",
  VECTOR: "〰",
};

const COLOR_TOKENS: Array<{ key: DesignTokenKey; label: string }> = [
  { key: "primary", label: "Primary Accent" },
  { key: "primaryText", label: "On Primary Text" },
  { key: "bg", label: "Canvas Background" },
  { key: "surface", label: "Card Surface" },
  { key: "surfaceAlt", label: "Surface Alt" },
  { key: "text", label: "Primary Text" },
  { key: "textMuted", label: "Muted Text" },
  { key: "border", label: "Border Hairline" },
];

export const DesignLayersAndAssets: React.FC<DesignLayersAndAssetsProps> = ({
  root,
  selectedId,
  hoveredId,
  vars,
  onSelect,
  onHover,
  onRenameNode,
  onToggleVisible,
  onToggleLocked,
  onDuplicateNode,
  onDeleteNode,
  onMoveSibling,
  onMoveNodeToParent,
  onGroupNode,
  onInsertAsset,
  onUpdateVariables,
}) => {
  const [tab, setTab] = useState<"layers" | "assets" | "variables">("layers");
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [assetQuery, setAssetQuery] = useState("");
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const layers = useMemo(() => flattenNodeTree(root, collapsedIds), [root, collapsedIds]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    if (!q) return ASSET_COMPONENTS;
    return ASSET_COMPONENTS.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
    );
  }, [assetQuery]);

  return (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 select-none text-[12.5px] text-slate-800">
      {/* Modern Segmented Tab Bar */}
      <div className="p-2 border-b border-slate-100 bg-slate-50/80 shrink-0">
        <div className="flex bg-slate-200/70 p-1 rounded-xl gap-1">
          {(["layers", "assets", "variables"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`flex-1 py-1.5 text-[11.5px] font-semibold capitalize rounded-lg transition-all cursor-pointer ${
                tab === t
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Layers Tab */}
      {tab === "layers" && (
        <div className="flex-1 overflow-y-auto py-2 flex flex-col">
          <div className="flex items-center justify-between px-3.5 py-1.5 mb-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              Layers Tree
            </span>
            {selectedId && selectedId !== root.id && (
              <button
                type="button"
                onClick={() => onGroupNode(selectedId)}
                title="Group into Auto Layout Frame"
                className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
              >
                + Group Frame
              </button>
            )}
          </div>

          <div className="flex-1 space-y-0.5 px-1">
            {layers.map(({ node, depth }) => {
              const hasChildren = Boolean(node.children && node.children.length > 0);
              const isCollapsed = collapsedIds.has(node.id);
              const isSelected = selectedId === node.id;
              const isHovered = hoveredId === node.id;
              const isComponent = node.type === "COMPONENT" || node.type === "INSTANCE";
              const isRoot = node.id === root.id;
              const isDragOver = dragOverId === node.id;

              return (
                <div
                  key={node.id}
                  draggable={!isRoot}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", node.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragOverId !== node.id) setDragOverId(node.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === node.id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverId(null);
                    const draggedId = e.dataTransfer.getData("text/plain");
                    if (draggedId) {
                      onMoveNodeToParent(draggedId, node.id);
                    }
                  }}
                  onClick={() => onSelect(node.id)}
                  onDoubleClick={() => {
                    setRenamingId(node.id);
                    setRenameDraft(node.name);
                  }}
                  onMouseEnter={() => onHover(node.id)}
                  onMouseLeave={() => onHover(null)}
                  style={{ paddingLeft: `${10 + depth * 14}px` }}
                  className={`group flex items-center gap-2 pr-2.5 py-1.5 rounded-lg cursor-pointer transition-colors relative ${
                    isDragOver ? "bg-blue-100 border-y border-blue-500" : ""
                  } ${
                    isSelected
                      ? isComponent
                        ? "bg-purple-100/70 text-purple-950 font-semibold shadow-2xs"
                        : "bg-blue-50 text-blue-950 font-semibold shadow-2xs"
                      : isHovered
                        ? "bg-slate-100/80"
                        : "hover:bg-slate-50"
                  } ${node.visible === false ? "opacity-45" : ""}`}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCollapse(node.id);
                      }}
                      className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-slate-700 shrink-0"
                      aria-label={isCollapsed ? "Expand group" : "Collapse group"}
                    >
                      <svg
                        viewBox="0 0 16 16"
                        width="10"
                        height="10"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        className={`transition-transform ${isCollapsed ? "-rotate-90" : ""}`}
                      >
                        <path d="M4 6l4 4 4-4" />
                      </svg>
                    </button>
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}

                  <span
                    className={`font-mono text-[11px] w-5 text-center shrink-0 ${
                      isComponent ? "text-purple-600" : isSelected ? "text-blue-600" : "text-slate-400"
                    }`}
                  >
                    {node.layoutMode && node.layoutMode !== "NONE"
                      ? node.layoutMode === "HORIZONTAL"
                        ? "⇄"
                        : "⇅"
                      : NODE_TYPE_ICONS[node.type] || "•"}
                  </span>

                  {renamingId === node.id ? (
                    <input
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={() => {
                        if (renameDraft.trim()) onRenameNode(node.id, renameDraft.trim());
                        setRenamingId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          if (renameDraft.trim()) onRenameNode(node.id, renameDraft.trim());
                          setRenamingId(null);
                        } else if (e.key === "Escape") {
                          setRenamingId(null);
                        }
                      }}
                      className="flex-1 min-w-0 bg-white border border-blue-500 rounded px-1.5 py-0.5 text-[12px] outline-none"
                    />
                  ) : (
                    <span className="flex-1 min-w-0 truncate text-[12px]">{node.name}</span>
                  )}

                  {/* Quick Row Actions */}
                  <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                    {!isRoot && (
                      <>
                        <button
                          type="button"
                          title="Move Up"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveSibling(node.id, "up");
                          }}
                          className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-200"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          title="Move Down"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveSibling(node.id, "down");
                          }}
                          className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-200"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          title="Duplicate Layer"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateNode(node.id);
                          }}
                          className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-200"
                        >
                          ⧉
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      title={node.locked ? "Unlock" : "Lock"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLocked(node.id);
                      }}
                      className={`p-1 rounded hover:bg-slate-200 ${node.locked ? "text-amber-600" : "text-slate-400 hover:text-slate-800"}`}
                    >
                      {node.locked ? "🔒" : "🔓"}
                    </button>
                    <button
                      type="button"
                      title={node.visible === false ? "Show" : "Hide"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleVisible(node.id);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-200"
                    >
                      {node.visible === false ? "◌" : "◉"}
                    </button>
                    {!isRoot && (
                      <button
                        type="button"
                        title="Delete Layer"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteNode(node.id);
                        }}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-100"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Assets Tab (Draggable for canvas drop placement) */}
      {tab === "assets" && (
        <div className="flex-1 flex flex-col min-h-0 p-3">
          <div className="mb-3">
            <input
              value={assetQuery}
              onChange={(e) => setAssetQuery(e.target.value)}
              placeholder="Search components..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[12px] outline-none focus:border-blue-500 shadow-2xs"
            />
          </div>
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
            <p className="text-[11px] text-slate-500 px-0.5 leading-relaxed">
              Drag components onto the canvas or click to insert.
            </p>
            {filteredAssets.map((asset) => (
              <div
                key={asset.key}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/json", JSON.stringify(asset));
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => onInsertAsset(asset)}
                className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-blue-500 hover:shadow-sm transition-all cursor-grab active:cursor-grabbing bg-white group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[12.5px] text-slate-900 group-hover:text-blue-600 transition-colors">
                    {asset.name}
                  </span>
                  <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-purple-50 text-purple-700">
                    {asset.category}
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-500 mt-1 leading-normal">{asset.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Variables / Design Tokens Tab */}
      {tab === "variables" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
              Theme Mode
            </div>
            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
              {(["light", "dark"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    const palette =
                      DESIGN_PALETTES.find((p) => p.name === vars.paletteName) || DESIGN_PALETTES[0];
                    const modeTokens = m === "dark" ? palette.dark : palette.light;
                    onUpdateVariables({ mode: m, ...modeTokens });
                  }}
                  className={`py-2 rounded-lg text-[12px] font-semibold capitalize transition-all cursor-pointer ${
                    vars.mode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {m} Mode
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
              Color Tokens
            </div>
            <div className="space-y-2">
              {COLOR_TOKENS.map(({ key, label }) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-slate-200 hover:border-slate-300 bg-white shadow-2xs"
                >
                  <span className="text-[12px] font-medium text-slate-700 truncate">{label}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums uppercase">
                      {vars[key]}
                    </span>
                    <input
                      type="color"
                      value={vars[key].startsWith("#") && vars[key].length === 7 ? vars[key] : "#0d99ff"}
                      onChange={(e) => onUpdateVariables({ [key]: e.target.value })}
                      className="w-6 h-6 rounded-lg border border-slate-200 cursor-pointer p-0 bg-transparent"
                    />
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
              Typography Pairings
            </div>
            <div className="space-y-2">
              {FONT_PAIRINGS.map((pair) => {
                const active = vars.fontDisplay === pair.display && vars.fontBody === pair.body;
                return (
                  <button
                    key={pair.id}
                    type="button"
                    onClick={() =>
                      onUpdateVariables(
                        { fontDisplay: pair.display, fontBody: pair.body },
                        { updateFonts: true }
                      )
                    }
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-[12px] transition-all cursor-pointer ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white font-semibold shadow-md"
                        : "border-slate-200 hover:bg-slate-50 text-slate-700 bg-white"
                    }`}
                  >
                    {pair.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
