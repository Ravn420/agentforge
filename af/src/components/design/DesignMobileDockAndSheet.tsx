import React from "react";
import {
  ASSET_COMPONENTS,
  type AssetComponentDefinition,
  type DesignNode,
} from "../../shared/figmaTypes";
import type { PrimitiveKind } from "../../utils/designHelpers";
import { CANVA_TEMPLATES } from "../../utils/canvaTemplates";
import { DesignLayersAndAssets } from "./DesignLayersAndAssets";
import { DesignInspectorPanel } from "./DesignInspectorPanel";

export type MobileStudioDrawer = "layers" | "inspect" | "add" | null;

interface DesignMobileDockAndSheetProps {
  activeTool: "select" | "hand";
  mobileDrawer: MobileStudioDrawer;
  selectedNode: DesignNode;
  layersProps: React.ComponentProps<typeof DesignLayersAndAssets>;
  inspectorProps: React.ComponentProps<typeof DesignInspectorPanel>;
  onToggleTool: () => void;
  onSetDrawer: (drawer: MobileStudioDrawer) => void;
  onFitCanvas: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
  onPreviewPrototype?: () => void;
  onInsertPrimitive: (kind: PrimitiveKind) => void;
  onInsertAsset: (asset: AssetComponentDefinition) => void;
  onInsertNode?: (node: DesignNode) => void;
}

const DesignMobileDockAndSheetInner: React.FC<DesignMobileDockAndSheetProps> = ({
  activeTool,
  mobileDrawer,
  selectedNode,
  layersProps,
  inspectorProps,
  onToggleTool,
  onSetDrawer,
  onFitCanvas,
  onUndo,
  canUndo = false,
  onPreviewPrototype,
  onInsertPrimitive,
  onInsertAsset,
  onInsertNode,
}) => {
  return (
    <>
      <div className="lg:hidden fixed bottom-[max(10px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-16px)] overflow-x-auto bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-xl px-1.5 py-1 flex items-center gap-1 text-[12px] font-semibold text-slate-700">
        <button
          type="button"
          onClick={onToggleTool}
          className={`min-h-[44px] px-3 py-1.5 rounded-xl flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98] ${
            activeTool === "select" ? "bg-slate-900 text-white shadow-xs" : "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
          }`}
        >
          <span>{activeTool === "select" ? "Select" : "Pan"}</span>
        </button>

        <button
          type="button"
          onClick={() => onSetDrawer(mobileDrawer === "add" ? null : "add")}
          className={`min-h-[44px] px-3 py-1.5 rounded-xl flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98] ${
            mobileDrawer === "add" ? "bg-sky-50 text-sky-700 ring-1 ring-sky-300" : "bg-slate-100 text-slate-800"
          }`}
        >
          <span>+ Add</span>
        </button>

        <button
          type="button"
          onClick={() => onSetDrawer(mobileDrawer === "layers" ? null : "layers")}
          className={`min-h-[44px] px-3 py-1.5 rounded-xl flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98] ${
            mobileDrawer === "layers" ? "bg-sky-50 text-sky-700 ring-1 ring-sky-300" : "bg-slate-100 text-slate-800"
          }`}
        >
          <span>Layers</span>
        </button>

        <button
          type="button"
          onClick={() => onSetDrawer(mobileDrawer === "inspect" ? null : "inspect")}
          className={`min-h-[44px] px-3 py-1.5 rounded-xl flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98] ${
            mobileDrawer === "inspect" ? "bg-sky-50 text-sky-700 ring-1 ring-sky-300" : "bg-slate-100 text-slate-800"
          }`}
        >
          <span>Style</span>
        </button>

        {onUndo && (
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            title="Undo"
            className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center text-[15px]"
          >
            ↶
          </button>
        )}

        {onPreviewPrototype && (
          <button
            type="button"
            onClick={onPreviewPrototype}
            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            title="Present Interactive Prototype"
          >
            ▶
          </button>
        )}

        <button
          type="button"
          onClick={onFitCanvas}
          className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          title="Fit Canvas to Screen"
        >
          Fit
        </button>
      </div>

      {mobileDrawer && (
        <div
          onClick={() => onSetDrawer(null)}
          className="lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex flex-col justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl border-t border-slate-200 shadow-2xl max-h-[84dvh] flex flex-col overflow-hidden"
          >
            <div className="relative flex items-center justify-between px-4 py-3 border-b border-slate-100 shrink-0">
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto absolute left-1/2 -translate-x-1/2 top-2" />
              <span className="text-[14px] font-bold text-slate-900 mt-1.5 truncate pr-2">
                {mobileDrawer === "layers"
                  ? "Scene Layers & Tokens"
                  : mobileDrawer === "inspect"
                    ? `Properties · ${selectedNode.name}`
                    : "Insert Element or Component"}
              </span>
              <button
                type="button"
                onClick={() => onSetDrawer(null)}
                className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 active:bg-slate-300 flex items-center justify-center text-slate-600 text-sm font-bold cursor-pointer transition-colors shrink-0"
                aria-label="Close panel"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0 pb-[max(16px,env(safe-area-inset-bottom))]">
              {mobileDrawer === "layers" && (
                <DesignLayersAndAssets
                  {...layersProps}
                  onSelect={(id, shiftKey) => {
                    layersProps.onSelect(id, shiftKey);
                    onSetDrawer(null);
                  }}
                  onInsertAsset={(asset) => {
                    onInsertAsset(asset);
                    onSetDrawer(null);
                  }}
                />
              )}

              {mobileDrawer === "inspect" && <DesignInspectorPanel {...inspectorProps} />}

              {mobileDrawer === "add" && (
                <div className="p-4 space-y-3.5">
                  <div className="text-[12px] font-semibold text-slate-600">
                    Basic Primitives
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { kind: "FRAME", badge: "#", bg: "bg-blue-100 text-blue-600", title: "Auto Frame", desc: "Auto Layout flexbox" },
                        { kind: "TEXT", badge: "T", bg: "bg-emerald-100 text-emerald-600", title: "Text Layer", desc: "Editable typography" },
                        { kind: "RECTANGLE", badge: "□", bg: "bg-purple-100 text-purple-600", title: "Rectangle", desc: "Shape or card fill" },
                        { kind: "ELLIPSE", badge: "○", bg: "bg-amber-100 text-amber-600", title: "Ellipse", desc: "Avatar or badge" },
                        { kind: "VECTOR", badge: "★", bg: "bg-sky-100 text-sky-600", title: "Vector Icon", desc: "Swappable SVG icon" },
                        { kind: "LINE", badge: "—", bg: "bg-slate-200 text-slate-700", title: "Divider Line", desc: "1px hairline rule" },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => {
                          onInsertPrimitive(item.kind);
                          onSetDrawer(null);
                        }}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                      >
                        <span className={`w-8 h-8 rounded-lg ${item.bg} font-bold flex items-center justify-center text-sm shrink-0`}>
                          {item.badge}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-slate-900 truncate">{item.title}</div>
                          <div className="text-[10.5px] text-slate-500 truncate">{item.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>

                  {onInsertNode && (
                    <>
                      <div className="text-[12px] font-semibold text-slate-600 pt-1">
                        Section Templates
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {CANVA_TEMPLATES.slice(0, 6).map((tpl) => (
                          <button
                            key={tpl.key}
                            type="button"
                            onClick={() => {
                              onInsertNode(tpl.build(layersProps.vars));
                              onSetDrawer(null);
                            }}
                            className="p-2.5 rounded-xl border border-slate-200 hover:border-sky-500 hover:bg-sky-50/50 flex items-center justify-between text-left cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 pr-2">
                              <div className="text-[12px] font-semibold text-slate-900 truncate">{tpl.name}</div>
                              <div className="text-[10.5px] text-slate-500 truncate">
                                {tpl.category} · {tpl.description}
                              </div>
                            </div>
                            <span className="text-[11px] font-semibold text-sky-600 shrink-0 whitespace-nowrap">+ Add</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <div className="text-[12px] font-semibold text-slate-600 pt-1">
                    Pre-Built Components
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ASSET_COMPONENTS.map((asset) => (
                      <button
                        key={asset.key}
                        type="button"
                        onClick={() => {
                          onInsertAsset(asset);
                          onSetDrawer(null);
                        }}
                        className="p-2.5 rounded-xl border border-slate-200 hover:border-sky-500 hover:bg-sky-50/50 flex items-center justify-between text-left cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="text-[12px] font-semibold text-slate-900 truncate">{asset.name}</div>
                          <div className="text-[10.5px] text-slate-500 truncate">
                            {asset.category} · {asset.description}
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-sky-600 shrink-0 whitespace-nowrap">+ Add</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const DesignMobileDockAndSheet = React.memo(DesignMobileDockAndSheetInner);
