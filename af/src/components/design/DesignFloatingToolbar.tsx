import React, { useEffect, useRef, useState } from "react";
import {
  resolvePaintColor,
  type DesignNode,
  type DesignTokenKey,
  type DesignVariables,
} from "../../shared/figmaTypes";

interface DesignFloatingToolbarProps {
  node: DesignNode;
  parentNode: DesignNode | null;
  vars: DesignVariables;
  anchorRect: { left: number; top: number; width: number; height: number } | null;
  stageWidth: number;
  onUpdateNode: (id: string, patch: Partial<DesignNode>, recordHistory?: boolean) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onMoveSibling: (id: string, direction: "up" | "down") => void;
  onToggleFreePosition: (id: string) => void;
  onStartEditText: (id: string) => void;
  notify: (msg: string) => void;
}

const TOKEN_SWATCHES: Array<{ key: DesignTokenKey; label: string }> = [
  { key: "primary", label: "Accent" },
  { key: "surface", label: "Surface" },
  { key: "surfaceAlt", label: "Surface Alt" },
  { key: "text", label: "Ink" },
  { key: "primaryText", label: "On Accent" },
];

export const DesignFloatingToolbar: React.FC<DesignFloatingToolbarProps> = ({
  node,
  parentNode,
  vars,
  anchorRect,
  stageWidth,
  onUpdateNode,
  onDuplicate,
  onDelete,
  onMoveSibling,
  onToggleFreePosition,
  onStartEditText,
  notify,
}) => {
  const [fillMenuOpen, setFillMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFillMenuOpen(false);
  }, [node.id]);

  useEffect(() => {
    if (!fillMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setFillMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFillMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [fillMenuOpen]);

  if (!anchorRect) return null;

  const isText = node.type === "TEXT";
  const isVector = node.type === "VECTOR";
  const isContainer =
    node.type === "FRAME" ||
    node.type === "GROUP" ||
    node.type === "COMPONENT" ||
    node.type === "INSTANCE";
  const isFreePos = parentNode?.layoutMode === "NONE" || node.layoutPositioning === "ABSOLUTE";

  const activeFill = node.fills?.[0];
  const resolvedFill = activeFill ? resolvePaintColor(activeFill, vars) : vars.surface;
  const displayFillHex = resolvedFill.startsWith("#") ? resolvedFill.slice(0, 7) : "#0d99ff";

  const fontSize = node.textStyle?.fontSize || 14;
  const isBold = (node.textStyle?.fontWeight || 400) >= 700;
  const textAlign = node.textStyle?.textAlign || "LEFT";

  const isNarrow = stageWidth < 640;
  const estimatedWidth = isText ? 420 : isContainer ? 440 : 350;
  const rawCenter = anchorRect.left + anchorRect.width / 2;
  const clampedLeft = isNarrow
    ? 8
    : Math.max(
        12,
        Math.min(Math.max(12, stageWidth - estimatedWidth - 12), rawCenter - estimatedWidth / 2)
      );
  const placeBelow = anchorRect.top < 58;
  const topPos = isNarrow
    ? 8
    : placeBelow
      ? anchorRect.top + anchorRect.height + 10
      : anchorRect.top - 48;

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("Please select an image file");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUpdateNode(node.id, {
          fills: [
            {
              type: "IMAGE",
              color: vars.surfaceAlt,
              tokenRef: "surfaceAlt",
              imageUrl: reader.result,
              imageFit: "cover",
            },
          ],
          clipsContent: true,
        });
        notify(`Applied image to "${node.name}"`);
      }
    };
    reader.readAsDataURL(file);
  };

  const cycleRadius = () => {
    const curr = node.cornerRadius || 0;
    const next = curr === 0 ? 8 : curr <= 10 ? 16 : curr < 999 ? 9999 : 0;
    onUpdateNode(node.id, { cornerRadius: next, cornerRadii: undefined });
  };

  return (
    <div
      ref={toolbarRef}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={
        isNarrow
          ? { left: "8px", right: "8px" }
          : {
              left: `${Math.round(clampedLeft)}px`,
              top: `${Math.round(Math.max(8, topPos))}px`,
            }
      }
      className={`${
        isNarrow ? "fixed bottom-[calc(74px+env(safe-area-inset-bottom))]" : "absolute"
      } z-40 flex items-center gap-1 px-1.5 py-1 rounded-xl bg-white/95 backdrop-blur-md border border-slate-200/95 shadow-[0_10px_28px_rgba(15,23,42,0.16)] text-slate-800 select-none max-w-[calc(100%-16px)] overflow-x-auto`}
    >
      {/* Free Position vs Auto Flow */}
      {parentNode && parentNode.layoutMode !== "NONE" && (
        <button
          type="button"
          onClick={() => onToggleFreePosition(node.id)}
          title={
            isFreePos
              ? "Switch back to Auto Layout flow"
              : "Detach into Free Drag positioning (move anywhere)"
          }
          className={`min-h-[36px] sm:min-h-0 h-8 px-2.5 sm:px-2 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
            isFreePos
              ? "bg-sky-50 text-sky-700 border border-sky-200"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          {isFreePos ? "Free Move" : "Auto Flow"}
        </button>
      )}

      {/* Container layout quick switch */}
      {isContainer && (
        <div className="flex items-center bg-slate-100 rounded-lg p-0.5 shrink-0">
          {(
            [
              { mode: "VERTICAL", label: "Stack", title: "Vertical Auto Layout" },
              { mode: "HORIZONTAL", label: "Row", title: "Horizontal Auto Layout" },
              { mode: "NONE", label: "Free", title: "Freeform Canvas Container" },
            ] as const
          ).map((item) => {
            const active = (node.layoutMode || "NONE") === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                title={item.title}
                onClick={() => onUpdateNode(node.id, { layoutMode: item.mode })}
                className={`h-8 sm:h-7 px-2.5 sm:px-2 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  active ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Fill / Color Popover Trigger */}
      <div className="relative shrink-0">
        <button
          type="button"
          onClick={() => setFillMenuOpen((v) => !v)}
          title="Quick Fill Color & Swatches"
          className="h-9 sm:h-8 px-2.5 sm:px-2 rounded-lg hover:bg-slate-100 flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
        >
          <span
            className="w-4 h-4 rounded-md border border-slate-300 shrink-0"
            style={{
              backgroundColor: activeFill?.type === "IMAGE" ? vars.surfaceAlt : resolvedFill,
              backgroundImage:
                activeFill?.type === "IMAGE" && activeFill.imageUrl
                  ? `url("${activeFill.imageUrl}")`
                  : undefined,
              backgroundSize: "cover",
            }}
          />
          <span className="hidden sm:inline">{isText ? "Color" : "Fill"}</span>
        </button>

        {fillMenuOpen && (
          <div className="fixed inset-x-4 bottom-[calc(126px+env(safe-area-inset-bottom))] sm:inset-auto sm:bottom-auto sm:absolute sm:left-0 sm:top-full sm:mt-1.5 sm:w-52 bg-white rounded-xl border border-slate-200 shadow-xl p-3 sm:p-2.5 z-50 space-y-2">
            <div className="flex items-center justify-between text-[12px] sm:text-[11px] font-semibold text-slate-500">
              <span>{isText ? "Text Color" : "Surface Fill"}</span>
              {!isText && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateNode(node.id, { fills: [] });
                    setFillMenuOpen(false);
                  }}
                  className="text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 sm:gap-1.5">
              {TOKEN_SWATCHES.map((sw) => (
                <button
                  key={sw.key}
                  type="button"
                  title={sw.label}
                  onClick={() => {
                    onUpdateNode(node.id, {
                      fills: [{ type: "SOLID", color: vars[sw.key], tokenRef: sw.key }],
                    });
                    setFillMenuOpen(false);
                  }}
                  style={{ backgroundColor: vars[sw.key] }}
                  className="w-8 h-8 sm:w-6 sm:h-6 rounded-lg border border-slate-300 cursor-pointer hover:scale-105 transition-transform"
                />
              ))}
              <label
                title="Custom color picker"
                className="w-8 h-8 sm:w-6 sm:h-6 rounded-lg border border-slate-300 overflow-hidden cursor-pointer flex items-center justify-center bg-slate-50 text-[10px] font-bold"
              >
                <input
                  type="color"
                  value={displayFillHex}
                  onChange={(e) =>
                    onUpdateNode(node.id, {
                      fills: [{ type: "SOLID", color: e.target.value }],
                    })
                  }
                  className="w-10 h-10 -m-1 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Text-specific quick controls */}
      {isText && (
        <>
          <div className="flex items-center bg-slate-100 rounded-lg px-0.5 h-8 shrink-0">
            <button
              type="button"
              title="Decrease font size"
              onClick={() => {
                const next = Math.max(10, fontSize - 2);
                onUpdateNode(node.id, {
                  textStyle: {
                    ...(node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                    fontSize: next,
                    lineHeight: Math.round(next * 1.35),
                  },
                });
              }}
              className="w-6 h-7 rounded-md hover:bg-white text-[13px] font-semibold cursor-pointer"
            >
              −
            </button>
            <span className="px-1.5 text-[11px] font-mono tabular-nums font-semibold text-slate-700">
              {fontSize}
            </span>
            <button
              type="button"
              title="Increase font size"
              onClick={() => {
                const next = Math.min(72, fontSize + 2);
                onUpdateNode(node.id, {
                  textStyle: {
                    ...(node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                    fontSize: next,
                    lineHeight: Math.round(next * 1.35),
                  },
                });
              }}
              className="w-6 h-7 rounded-md hover:bg-white text-[13px] font-semibold cursor-pointer"
            >
              +
            </button>
          </div>

          <button
            type="button"
            title="Toggle Bold"
            onClick={() =>
              onUpdateNode(node.id, {
                textStyle: {
                  ...(node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                  fontWeight: isBold ? 400 : 700,
                },
              })
            }
            className={`w-8 h-8 rounded-lg text-[12px] font-bold cursor-pointer shrink-0 ${
              isBold ? "bg-slate-900 text-white" : "hover:bg-slate-100 text-slate-700"
            }`}
          >
            B
          </button>

          <button
            type="button"
            title="Cycle text alignment"
            onClick={() => {
              const nextAlign =
                textAlign === "LEFT" ? "CENTER" : textAlign === "CENTER" ? "RIGHT" : "LEFT";
              onUpdateNode(node.id, {
                textStyle: {
                  ...(node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 }),
                  textAlign: nextAlign,
                },
              });
            }}
            className="h-8 px-2 rounded-lg hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0 whitespace-nowrap"
          >
            {textAlign === "CENTER" ? "Center" : textAlign === "RIGHT" ? "Right" : "Left"}
          </button>

          <button
            type="button"
            title="Edit text inline"
            onClick={() => onStartEditText(node.id)}
            className="h-8 px-2 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-[11px] font-semibold cursor-pointer shrink-0"
          >
            Edit
          </button>
        </>
      )}

      {/* Shape / Container quick radius & image upload */}
      {!isText && !isVector && node.type !== "ELLIPSE" && (
        <>
          <button
            type="button"
            title="Cycle corner radius (0 / 8 / 16 / Pill)"
            onClick={cycleRadius}
            className="h-8 px-2 rounded-lg hover:bg-slate-100 text-[11px] font-mono tabular-nums text-slate-700 cursor-pointer shrink-0 whitespace-nowrap"
          >
            R {node.cornerRadius && node.cornerRadius >= 999 ? "Full" : node.cornerRadius || 0}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleImageFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            title="Upload or replace image fill"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-2 rounded-lg hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0 whitespace-nowrap"
          >
            Image
          </button>
        </>
      )}

      <span className="w-px h-4 bg-slate-200 mx-0.5 shrink-0" />

      {/* Universal Layer Order & Actions */}
      <button
        type="button"
        aria-label="Move layer earlier"
        title="Move earlier in stack / backward"
        onClick={() => onMoveSibling(node.id, "up")}
        className="w-7 h-8 rounded-lg hover:bg-slate-100 text-slate-700 text-[12px] font-semibold cursor-pointer shrink-0"
      >
        ↑
      </button>
      <button
        type="button"
        aria-label="Move layer later"
        title="Move later in stack / forward"
        onClick={() => onMoveSibling(node.id, "down")}
        className="w-7 h-8 rounded-lg hover:bg-slate-100 text-slate-700 text-[12px] font-semibold cursor-pointer shrink-0"
      >
        ↓
      </button>
      <button
        type="button"
        aria-label="Duplicate element"
        title="Duplicate (Ctrl+D)"
        onClick={() => onDuplicate(node.id)}
        className="w-7 h-8 rounded-lg hover:bg-slate-100 text-slate-700 text-[12px] font-semibold cursor-pointer shrink-0"
      >
        ⧉
      </button>
      <button
        type="button"
        aria-label={node.locked ? "Unlock element" : "Lock element"}
        title={node.locked ? "Unlock element" : "Lock element"}
        onClick={() => onUpdateNode(node.id, { locked: !node.locked })}
        className={`w-7 h-8 rounded-lg text-[12px] cursor-pointer shrink-0 ${
          node.locked ? "bg-amber-50 text-amber-700" : "hover:bg-slate-100 text-slate-600"
        }`}
      >
        {node.locked ? "🔒" : "🔓"}
      </button>
      <button
        type="button"
        aria-label="Delete element"
        title="Delete (Backspace)"
        onClick={() => onDelete(node.id)}
        className="w-7 h-8 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600 text-[12px] font-bold cursor-pointer shrink-0"
      >
        ✕
      </button>
    </div>
  );
};
