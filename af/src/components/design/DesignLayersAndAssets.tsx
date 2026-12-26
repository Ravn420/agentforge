import React, { useState, useMemo, useRef } from "react";
import {
  ASSET_COMPONENTS,
  DESIGN_PALETTES,
  FIGMA_ICON_PATHS,
  FONT_PAIRINGS,
  flattenNodeTree,
  type AssetComponentDefinition,
  type DesignNode,
  type DesignPage,
  type DesignTokenKey,
  type DesignVariables,
} from "../../shared/figmaTypes";
import {
  CANVA_SHAPE_ELEMENTS,
  CANVA_TEMPLATES,
  CANVA_TEXT_PRESETS,
  buildImageNode,
  buildVectorIconNode,
  type CanvaDragPayload,
  type CanvaTemplateCategory,
  type CanvaTemplateItem,
} from "../../utils/canvaTemplates";

interface DesignLayersAndAssetsProps {
  root: DesignNode;
  pages?: DesignPage[];
  activePageId?: string;
  selectedId: string | null;
  selectedIds?: string[];
  hoveredId: string | null;
  vars: DesignVariables;
  components?: DesignNode[];
  onSelect: (id: string, shiftKey?: boolean) => void;
  onHover: (id: string | null) => void;
  onSelectPage?: (pageId: string) => void;
  onAddPage?: () => void;
  onDeletePage?: (pageId: string) => void;
  onRenamePage?: (pageId: string, name: string) => void;
  onRenameNode: (id: string, name: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLocked: (id: string) => void;
  onDuplicateNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onMoveSibling: (id: string, direction: "up" | "down") => void;
  onMoveNodeToParent: (draggedId: string, targetParentId: string) => void;
  onGroupNode: (id: string) => void;
  onMakeComponent?: (id: string) => void;
  onInsertComponentInstance?: (master: DesignNode) => void;
  onInsertAsset: (asset: AssetComponentDefinition) => void;
  onInsertNode?: (node: DesignNode) => void;
  onUpdateVariables: (
    patch: Partial<DesignVariables>,
    options?: { updateRadius?: boolean; updateFonts?: boolean }
  ) => void;
  onExportTokens?: () => void;
  notify?: (msg: string) => void;
}

type StudioLeftTab = "design" | "elements" | "layers" | "brand";

const NODE_TYPE_ICONS: Record<string, string> = {
  FRAME: "⊞",
  GROUP: "◫",
  COMPONENT: "❖",
  INSTANCE: "◇",
  TEXT: "T",
  RECTANGLE: "▢",
  ELLIPSE: "◯",
  VECTOR: "★",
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

const TemplateMiniPreview: React.FC<{
  kind: CanvaTemplateItem["previewKind"];
  vars: DesignVariables;
}> = ({ kind, vars }) => {
  const accent = vars.primary;
  const surface = vars.surface;
  const alt = vars.surfaceAlt;
  const border = vars.border;
  const text = vars.text;
  const muted = vars.textMuted;

  return (
    <div
      className="w-full h-16 rounded-lg border overflow-hidden p-1.5 flex flex-col justify-center gap-1 shrink-0"
      style={{ backgroundColor: vars.bg, borderColor: border }}
      aria-hidden="true"
    >
      {kind === "hero-split" && (
        <div className="flex items-center gap-1.5 h-full">
          <div className="flex-1 space-y-1">
            <div className="h-1.5 w-8 rounded-xs" style={{ backgroundColor: accent }} />
            <div className="h-2.5 w-full rounded-xs" style={{ backgroundColor: text, opacity: 0.85 }} />
            <div className="h-1.5 w-4/5 rounded-xs" style={{ backgroundColor: muted, opacity: 0.5 }} />
            <div className="flex gap-1 pt-0.5">
              <div className="h-2.5 w-8 rounded-xs" style={{ backgroundColor: accent }} />
              <div className="h-2.5 w-8 rounded-xs border" style={{ backgroundColor: alt, borderColor: border }} />
            </div>
          </div>
          <div
            className="w-16 h-full rounded-md border"
            style={{ backgroundColor: alt, borderColor: border }}
          />
        </div>
      )}
      {kind === "feature-grid" && (
        <div className="grid grid-cols-3 gap-1 h-full">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-sm border p-1 flex flex-col gap-1"
              style={{ backgroundColor: surface, borderColor: border }}
            >
              <div className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: accent }} />
              <div className="h-1.5 w-full rounded-xs" style={{ backgroundColor: text, opacity: 0.75 }} />
              <div className="h-1 w-3/4 rounded-xs" style={{ backgroundColor: muted, opacity: 0.45 }} />
            </div>
          ))}
        </div>
      )}
      {kind === "pricing-grid" && (
        <div className="grid grid-cols-3 gap-1 h-full items-stretch">
          {[false, true, false].map((hl, i) => (
            <div
              key={i}
              className="rounded-sm border p-1 flex flex-col justify-between"
              style={{ backgroundColor: surface, borderColor: hl ? accent : border }}
            >
              <div className="h-1.5 w-6 rounded-xs" style={{ backgroundColor: hl ? accent : text, opacity: 0.8 }} />
              <div className="h-2 w-8 rounded-xs" style={{ backgroundColor: text, opacity: 0.9 }} />
              <div className="h-2 w-full rounded-xs" style={{ backgroundColor: hl ? accent : alt }} />
            </div>
          ))}
        </div>
      )}
      {kind === "stats-row" && (
        <div className="grid grid-cols-4 gap-1 h-full py-1">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-sm border p-1 flex flex-col justify-between"
              style={{ backgroundColor: surface, borderColor: border }}
            >
              <div className="h-1 w-5 rounded-xs" style={{ backgroundColor: muted, opacity: 0.55 }} />
              <div className="h-2 w-7 rounded-xs" style={{ backgroundColor: text, opacity: 0.9 }} />
              <div className="h-1 w-4 rounded-xs" style={{ backgroundColor: accent }} />
            </div>
          ))}
        </div>
      )}
      {kind === "auth-card" && (
        <div className="flex justify-center h-full">
          <div
            className="w-24 h-full rounded-md border p-1.5 flex flex-col justify-between"
            style={{ backgroundColor: surface, borderColor: border }}
          >
            <div className="h-1.5 w-10 rounded-xs" style={{ backgroundColor: text, opacity: 0.85 }} />
            <div className="h-2.5 w-full rounded-xs border" style={{ backgroundColor: alt, borderColor: border }} />
            <div className="h-2.5 w-full rounded-xs" style={{ backgroundColor: accent }} />
          </div>
        </div>
      )}
      {kind === "cta-banner" && (
        <div
          className="h-10 rounded-md px-2 flex items-center justify-between gap-2"
          style={{ backgroundColor: accent }}
        >
          <div className="space-y-1 flex-1">
            <div className="h-2 w-24 rounded-xs" style={{ backgroundColor: vars.primaryText }} />
            <div className="h-1.5 w-32 rounded-xs opacity-70" style={{ backgroundColor: vars.primaryText }} />
          </div>
          <div className="h-4 w-12 rounded-xs" style={{ backgroundColor: surface }} />
        </div>
      )}
      {kind === "activity-feed" && (
        <div
          className="h-full rounded-md border p-1 flex flex-col justify-between"
          style={{ backgroundColor: surface, borderColor: border }}
        >
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-3 rounded-xs px-1 flex items-center justify-between" style={{ backgroundColor: alt }}>
              <div className="h-1.5 w-16 rounded-xs" style={{ backgroundColor: text, opacity: 0.7 }} />
              <div className="h-1 w-6 rounded-xs" style={{ backgroundColor: muted, opacity: 0.6 }} />
            </div>
          ))}
        </div>
      )}
      {kind === "search-bar" && (
        <div
          className="h-8 rounded-md border px-2 flex items-center justify-between gap-2"
          style={{ backgroundColor: surface, borderColor: border }}
        >
          <div className="flex items-center gap-1.5 flex-1">
            <div className="w-2.5 h-2.5 rounded-full border" style={{ borderColor: muted }} />
            <div className="h-1.5 w-20 rounded-xs" style={{ backgroundColor: muted, opacity: 0.5 }} />
          </div>
          <div className="h-4 w-10 rounded-xs" style={{ backgroundColor: alt }} />
        </div>
      )}
      {kind === "mobile-header" && (
        <div className="flex justify-center">
          <div
            className="w-36 h-8 rounded-md border px-2 flex items-center justify-between"
            style={{ backgroundColor: surface, borderColor: border }}
          >
            <div className="h-2 w-14 rounded-xs" style={{ backgroundColor: text, opacity: 0.85 }} />
            <div className="w-4 h-4 rounded-full" style={{ backgroundColor: alt }} />
          </div>
        </div>
      )}
      {kind === "mobile-promo" && (
        <div className="flex justify-center h-full">
          <div
            className="w-36 h-full rounded-md p-1.5 flex flex-col justify-between"
            style={{ backgroundColor: accent }}
          >
            <div className="h-1.5 w-14 rounded-xs opacity-75" style={{ backgroundColor: vars.primaryText }} />
            <div className="h-3 w-20 rounded-xs" style={{ backgroundColor: vars.primaryText }} />
            <div className="h-1 w-24 rounded-xs opacity-75" style={{ backgroundColor: vars.primaryText }} />
          </div>
        </div>
      )}
      {(kind === "testimonial" || kind === "footer") && (
        <div className="h-6 rounded-md border" style={{ backgroundColor: surface, borderColor: border }} />
      )}
    </div>
  );
};

const startCanvaDrag = (e: React.DragEvent, payload: CanvaDragPayload) => {
  e.dataTransfer.setData("application/x-canva-block", JSON.stringify(payload));
  e.dataTransfer.setData("text/plain", payload.name);
  e.dataTransfer.effectAllowed = "copy";
};

const DesignLayersAndAssetsInner: React.FC<DesignLayersAndAssetsProps> = ({
  root,
  pages,
  activePageId,
  selectedId,
  selectedIds,
  hoveredId,
  vars,
  components = [],
  onSelect,
  onHover,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onRenamePage,
  onRenameNode,
  onToggleVisible,
  onToggleLocked,
  onDuplicateNode,
  onDeleteNode,
  onMoveSibling,
  onMoveNodeToParent,
  onGroupNode,
  onMakeComponent,
  onInsertComponentInstance,
  onInsertAsset,
  onInsertNode,
  onUpdateVariables,
  onExportTokens,
  notify,
}) => {
  const [tab, setTab] = useState<StudioLeftTab>("design");
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [pageRenameDraft, setPageRenameDraft] = useState("");
  const [templateQuery, setTemplateQuery] = useState("");
  const [templateCategory, setTemplateCategory] = useState<"All" | CanvaTemplateCategory>("All");
  const [elementQuery, setElementQuery] = useState("");
  const [imageUrlDraft, setImageUrlDraft] = useState("");
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const layers = useMemo(() => flattenNodeTree(root, collapsedIds), [root, collapsedIds]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredComponents = useMemo(() => {
    const q = templateQuery.trim().toLowerCase();
    if (!q) return components;
    return components.filter((c) => c.name.toLowerCase().includes(q));
  }, [templateQuery, components]);

  const filteredTemplates = useMemo(() => {
    const q = templateQuery.trim().toLowerCase();
    return CANVA_TEMPLATES.filter((t) => {
      if (templateCategory !== "All" && t.category !== templateCategory) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [templateCategory, templateQuery]);

  const filteredAssets = useMemo(() => {
    const q = templateQuery.trim().toLowerCase();
    return ASSET_COMPONENTS.filter((a) => {
      if (templateCategory === "Mobile" && a.category !== "Mobile") return false;
      if (templateCategory === "Cards" && a.category !== "Data") return false;
      if (templateCategory === "Forms" && a.category !== "Controls") return false;
      if (templateCategory === "Sections" && a.category !== "Layout") return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
      );
    });
  }, [templateCategory, templateQuery]);

  const filteredIcons = useMemo(() => {
    const q = elementQuery.trim().toLowerCase();
    const entries = Object.entries(FIGMA_ICON_PATHS);
    if (!q) return entries;
    return entries.filter(([name]) => name.toLowerCase().includes(q));
  }, [elementQuery]);

  const handleInsertBuiltNode = (built: DesignNode, label: string) => {
    if (onInsertNode) {
      onInsertNode(built);
      notify?.(`Inserted ${label}`);
    }
  };

  const handleUploadImageFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify?.("Select a valid image file");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const cleanName = file.name.replace(/\.[^.]+$/, "") || "Uploaded Image";
        handleInsertBuiltNode(buildImageNode(reader.result, vars, cleanName, 360, 220), cleanName);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleInsertImageUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const url = imageUrlDraft.trim();
    if (!url) return;
    handleInsertBuiltNode(buildImageNode(url, vars, "Web Image", 380, 230), "Image");
    setImageUrlDraft("");
  };

  return (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 select-none text-[12.5px] text-slate-800">
      {/* Canva-style 4-Tab Creation Studio Bar */}
      <div className="p-2 border-b border-slate-100 bg-slate-50/80 shrink-0">
        <div className="grid grid-cols-4 bg-slate-200/70 p-1 rounded-xl gap-0.5">
          {(
            [
              { id: "design", label: "Templates" },
              { id: "elements", label: "Elements" },
              { id: "layers", label: "Layers" },
              { id: "brand", label: "Brand" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-1.5 px-1 text-[11px] font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap truncate ${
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

      {/* Templates Tab (Canva Ready-to-Drag GUI Sections & Kit Components) */}
      {tab === "design" && (
        <div className="flex-1 flex flex-col min-h-0 p-3">
          <div className="space-y-2 mb-2.5 shrink-0">
            <input
              value={templateQuery}
              onChange={(e) => setTemplateQuery(e.target.value)}
              placeholder="Search sections & templates…"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[12px] outline-none focus:bg-white focus:border-sky-500 transition-colors"
            />
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {(["All", "Sections", "Cards", "Forms", "Mobile"] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTemplateCategory(cat)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    templateCategory === cat
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
            <p className="text-[11px] text-slate-500 px-0.5 leading-snug">
              Drag any block onto the canvas or click to insert into the active frame.
            </p>

            {filteredComponents.length > 0 && onInsertComponentInstance && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-purple-700 px-0.5 block">
                  Document Components ({filteredComponents.length})
                </span>
                {filteredComponents.map((comp) => (
                  <div
                    key={comp.id}
                    draggable
                    onDragStart={(e) =>
                      startCanvaDrag(e, {
                        source: "component-instance",
                        key: comp.id,
                        masterId: comp.id,
                        name: comp.name,
                      })
                    }
                    onClick={() => onInsertComponentInstance(comp)}
                    className="w-full text-left p-2.5 rounded-xl border border-purple-200 bg-purple-50/40 hover:border-purple-500 hover:bg-purple-50 transition-all cursor-grab active:cursor-grabbing flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-[12px] text-purple-950 truncate">
                      ❖ {comp.name}
                    </span>
                    <span className="text-[10.5px] font-semibold text-purple-600 shrink-0">
                      + Instance
                    </span>
                  </div>
                ))}
              </div>
            )}

            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.key}
                draggable
                onDragStart={(e) =>
                  startCanvaDrag(e, {
                    source: "template",
                    key: tpl.key,
                    name: tpl.name,
                  })
                }
                onClick={() => handleInsertBuiltNode(tpl.build(vars), tpl.name)}
                className="w-full text-left p-2.5 rounded-xl border border-slate-200 hover:border-sky-500 hover:shadow-sm transition-all cursor-grab active:cursor-grabbing bg-white group space-y-2"
              >
                <TemplateMiniPreview kind={tpl.previewKind} vars={vars} />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[12px] text-slate-900 group-hover:text-sky-600 transition-colors truncate">
                      {tpl.name}
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-400 shrink-0">
                      {tpl.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{tpl.description}</p>
                </div>
              </div>
            ))}

            {filteredAssets.length > 0 && (
              <div className="pt-1.5 border-t border-slate-100 space-y-2">
                <div className="text-[11px] font-semibold text-slate-500 px-0.5">
                  Reusable System Components
                </div>
                {filteredAssets.map((asset) => (
                  <div
                    key={asset.key}
                    draggable
                    onDragStart={(e) =>
                      startCanvaDrag(e, {
                        source: "asset",
                        key: asset.key,
                        name: asset.name,
                      })
                    }
                    onClick={() => onInsertAsset(asset)}
                    className="w-full text-left p-2.5 rounded-xl border border-slate-200 hover:border-sky-500 hover:shadow-sm transition-all cursor-grab active:cursor-grabbing bg-white group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[12px] text-slate-900 group-hover:text-sky-600 transition-colors truncate">
                        {asset.name}
                      </span>
                      <span className="text-[10.5px] font-medium text-slate-400 shrink-0">
                        {asset.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{asset.description}</p>
                  </div>
                ))}
              </div>
            )}

            {filteredTemplates.length === 0 && filteredAssets.length === 0 && (
              <div className="py-6 px-3 text-center text-[11.5px] text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No templates match “{templateQuery}”
              </div>
            )}
          </div>
        </div>
      )}

      {/* Elements Tab (Typography Presets, Shapes, Media Upload, Icons) */}
      {tab === "elements" && (
        <div className="flex-1 flex flex-col min-h-0 p-3">
          <div className="mb-2.5 shrink-0">
            <input
              value={elementQuery}
              onChange={(e) => setElementQuery(e.target.value)}
              placeholder="Search text, shapes & icons…"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[12px] outline-none focus:bg-white focus:border-sky-500 transition-colors"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {/* Media / Image Upload */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">Images & Media</div>
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleUploadImageFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="w-full py-2 px-3 rounded-xl border border-dashed border-sky-300 bg-sky-50/60 hover:bg-sky-50 text-sky-700 text-[12px] font-semibold cursor-pointer transition-colors"
              >
                Upload Image to Canvas
              </button>
              <form onSubmit={handleInsertImageUrl} className="flex gap-1">
                <input
                  value={imageUrlDraft}
                  onChange={(e) => setImageUrlDraft(e.target.value)}
                  placeholder="Paste image URL…"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11.5px] outline-none focus:bg-white focus:border-sky-500"
                />
                <button
                  type="submit"
                  disabled={!imageUrlDraft.trim()}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </form>
            </div>

            {/* Typography Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">Typography Presets</div>
              {CANVA_TEXT_PRESETS.filter(
                (t) =>
                  !elementQuery.trim() ||
                  t.name.toLowerCase().includes(elementQuery.toLowerCase()) ||
                  t.sample.toLowerCase().includes(elementQuery.toLowerCase())
              ).map((preset) => (
                <div
                  key={preset.key}
                  draggable
                  onDragStart={(e) =>
                    startCanvaDrag(e, {
                      source: "text-preset",
                      key: preset.key,
                      name: preset.name,
                    })
                  }
                  onClick={() => handleInsertBuiltNode(preset.build(vars), preset.name)}
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-sky-500 bg-white cursor-grab active:cursor-grabbing transition-all flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-bold text-slate-900 truncate">
                      {preset.name}
                    </div>
                    <div className="text-[10.5px] text-slate-500 truncate">{preset.sizeLabel}</div>
                  </div>
                  <span className="text-[11px] font-semibold text-sky-600 shrink-0">+ Add</span>
                </div>
              ))}
            </div>

            {/* Shapes & Structural Elements */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">Shapes & Containers</div>
              <div className="grid grid-cols-2 gap-1.5">
                {CANVA_SHAPE_ELEMENTS.filter(
                  (el) =>
                    !elementQuery.trim() ||
                    el.name.toLowerCase().includes(elementQuery.toLowerCase()) ||
                    el.description.toLowerCase().includes(elementQuery.toLowerCase())
                ).map((el) => (
                  <div
                    key={el.key}
                    draggable
                    onDragStart={(e) =>
                      startCanvaDrag(e, {
                        source: "element",
                        key: el.key,
                        name: el.name,
                      })
                    }
                    onClick={() => handleInsertBuiltNode(el.build(vars), el.name)}
                    className="p-2.5 rounded-xl border border-slate-200 hover:border-sky-500 bg-slate-50/70 hover:bg-white cursor-grab active:cursor-grabbing transition-all"
                  >
                    <div className="text-[11.5px] font-semibold text-slate-900 truncate">
                      {el.name}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate mt-0.5">
                      {el.description}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Vector Icons Grid */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">
                Icons ({filteredIcons.length})
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {filteredIcons.map(([iconName, svgPath]) => (
                  <button
                    key={iconName}
                    type="button"
                    draggable
                    onDragStart={(e) =>
                      startCanvaDrag(e, {
                        source: "icon",
                        key: iconName,
                        name: iconName,
                        svgPath,
                      })
                    }
                    onClick={() =>
                      handleInsertBuiltNode(buildVectorIconNode(iconName, svgPath, vars), iconName)
                    }
                    title={`Insert ${iconName} icon`}
                    className="h-10 rounded-xl border border-slate-200 hover:border-sky-500 hover:bg-sky-50/60 flex items-center justify-center text-slate-700 hover:text-sky-600 cursor-grab active:cursor-grabbing transition-colors"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d={svgPath} />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Layers Tab */}
      {tab === "layers" && (
        <div className="flex-1 overflow-y-auto py-2 flex flex-col">
          {pages && pages.length > 0 && onSelectPage && (
            <div className="px-3 pb-2.5 mb-2 border-b border-slate-100 space-y-1">
              <div className="flex items-center justify-between px-0.5 py-0.5">
                <span className="text-[11px] font-semibold text-slate-500">Pages</span>
                {onAddPage && (
                  <button
                    type="button"
                    onClick={onAddPage}
                    title="Add blank responsive page"
                    className="w-5 h-5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-900 font-bold flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                )}
              </div>
              <div className="space-y-0.5">
                {pages.map((p) => {
                  const active = p.id === activePageId;
                  return (
                    <div
                      key={p.id}
                      onClick={() => onSelectPage(p.id)}
                      onDoubleClick={() => {
                        if (onRenamePage) {
                          setRenamingPageId(p.id);
                          setPageRenameDraft(p.name);
                        }
                      }}
                      className={`group w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-[11.5px] cursor-pointer transition-colors ${
                        active
                          ? "bg-blue-50 text-blue-900 font-semibold"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      {renamingPageId === p.id ? (
                        <input
                          autoFocus
                          value={pageRenameDraft}
                          onChange={(e) => setPageRenameDraft(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={() => {
                            if (pageRenameDraft.trim() && onRenamePage) {
                              onRenamePage(p.id, pageRenameDraft.trim());
                            }
                            setRenamingPageId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              if (pageRenameDraft.trim() && onRenamePage) {
                                onRenamePage(p.id, pageRenameDraft.trim());
                              }
                              setRenamingPageId(null);
                            } else if (e.key === "Escape") {
                              setRenamingPageId(null);
                            }
                          }}
                          className="flex-1 min-w-0 bg-white border border-blue-500 rounded px-1.5 py-0.5 text-[11.5px] outline-none"
                        />
                      ) : (
                        <span className="truncate">{p.name}</span>
                      )}
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] font-mono text-slate-400 uppercase">
                          {p.viewport === "mobile" ? "390" : p.viewport === "tablet" ? "768" : "1200"}
                        </span>
                        {pages.length > 1 && onDeletePage && (
                          <button
                            type="button"
                            title="Delete page"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeletePage(p.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 px-1 text-slate-400 hover:text-rose-600 cursor-pointer"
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

          <div className="flex items-center justify-between gap-1.5 px-3 py-1.5 mb-1">
            <span className="text-[11.5px] font-semibold text-slate-500">Layers</span>
            {selectedId && selectedId !== root.id && (
              <div className="flex items-center gap-1">
                {onMakeComponent && (
                  <button
                    type="button"
                    onClick={() => onMakeComponent(selectedId)}
                    title="Create Reusable Component"
                    className="text-[10.5px] font-semibold text-purple-700 hover:text-purple-900 bg-purple-50 px-1.5 py-0.5 rounded-md cursor-pointer transition-colors"
                  >
                    ❖ Comp
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onGroupNode(selectedId)}
                  title="Group into Auto Layout Frame"
                  className="text-[10.5px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded-md cursor-pointer transition-colors"
                >
                  + Frame
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 space-y-0.5 px-1">
            {layers.map(({ node, depth }) => {
              const hasChildren = Boolean(node.children && node.children.length > 0);
              const isCollapsed = collapsedIds.has(node.id);
              const isSelected = selectedId === node.id || Boolean(selectedIds?.includes(node.id));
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
                  onClick={(e) => onSelect(node.id, e.shiftKey)}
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
                    {node.type === "COMPONENT" || node.type === "INSTANCE"
                      ? NODE_TYPE_ICONS[node.type]
                      : node.layoutMode && node.layoutMode !== "NONE"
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

                  <div
                    className={`${
                      isSelected ? "flex" : "flex lg:hidden lg:group-hover:flex"
                    } items-center gap-1 shrink-0`}
                  >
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
                      aria-label={node.locked ? "Unlock layer" : "Lock layer"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLocked(node.id);
                      }}
                      className={`p-1 rounded hover:bg-slate-200 transition-colors ${
                        node.locked ? "text-amber-600" : "text-slate-400 hover:text-slate-800"
                      }`}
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

      {/* Brand Kit / Variables Tab */}
      {tab === "brand" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* 1-Click Brand Palettes */}
          <div>
            <div className="text-[11.5px] font-semibold text-slate-500 mb-2">
              Brand Palettes (1-Click Apply)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DESIGN_PALETTES.map((pal) => {
                const modeSet = vars.mode === "dark" ? pal.dark : pal.light;
                const active = vars.paletteName === pal.name;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() =>
                      onUpdateVariables({
                        paletteName: pal.name,
                        ...modeSet,
                      })
                    }
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                      active
                        ? "border-sky-500 bg-sky-50/60"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-1 mb-1">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10"
                        style={{ backgroundColor: modeSet.primary }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10"
                        style={{ backgroundColor: modeSet.bg }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10"
                        style={{ backgroundColor: modeSet.text }}
                      />
                    </div>
                    <div className="text-[11px] font-semibold text-slate-800 truncate">
                      {pal.name}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] font-semibold text-slate-500 mb-2">Theme Mode</div>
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
            <div className="text-[11.5px] font-semibold text-slate-500 mb-2">
              Corner Roundness ({vars.radiusBase}px)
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
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>

          <div>
            <div className="text-[11.5px] font-semibold text-slate-500 mb-2">Color Tokens</div>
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
            <div className="text-[11.5px] font-semibold text-slate-500 mb-2">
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

          {onExportTokens && (
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onExportTokens}
                className="w-full py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[12px] font-semibold text-slate-800 cursor-pointer transition-colors"
              >
                Export W3C Design Tokens (.json)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const DesignLayersAndAssets = React.memo(DesignLayersAndAssetsInner);
