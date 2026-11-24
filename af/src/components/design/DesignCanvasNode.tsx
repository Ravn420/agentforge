import React, { useState, useRef, useEffect } from "react";
import {
  resolvePaintColor,
  hexWithOpacity,
  type DesignNode,
  type DesignVariables,
} from "../../shared/figmaTypes";

interface DesignCanvasNodeProps {
  node: DesignNode;
  vars: DesignVariables;
  selectedId: string | null;
  hoveredId: string | null;
  editingTextId: string | null;
  isRoot?: boolean;
  parentLayout?: "NONE" | "HORIZONTAL" | "VERTICAL";
  zoom: number;
  activeTool: string;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onStartEditText: (id: string | null) => void;
  onUpdateNode: (id: string, patch: Partial<DesignNode>) => void;
}

function mapJustify(align?: DesignNode["primaryAxisAlignItems"]): React.CSSProperties["justifyContent"] {
  switch (align) {
    case "CENTER":
      return "center";
    case "MAX":
      return "flex-end";
    case "SPACE_BETWEEN":
      return "space-between";
    default:
      return "flex-start";
  }
}

function mapAlign(align?: DesignNode["counterAxisAlignItems"]): React.CSSProperties["alignItems"] {
  switch (align) {
    case "CENTER":
      return "center";
    case "MAX":
      return "flex-end";
    case "STRETCH":
      return "stretch";
    default:
      return "flex-start";
  }
}

export const DesignCanvasNode: React.FC<DesignCanvasNodeProps> = ({
  node,
  vars,
  selectedId,
  hoveredId,
  editingTextId,
  isRoot = false,
  parentLayout = "VERTICAL",
  zoom,
  activeTool,
  onSelect,
  onHover,
  onStartEditText,
  onUpdateNode,
}) => {
  const [draftText, setDraftText] = useState(node.characters || "");
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraftText(node.characters || "");
  }, [node.characters]);

  useEffect(() => {
    if (editingTextId === node.id && textAreaRef.current) {
      textAreaRef.current.focus();
      textAreaRef.current.select();
    }
  }, [editingTextId, node.id]);

  if (node.visible === false) return null;

  const isSelected = selectedId === node.id;
  const isHovered = hoveredId === node.id && !isSelected;
  const isEditing = editingTextId === node.id;
  const isInteractiveTool = activeTool === "select";

  const fill = node.fills?.[0];
  const fillColor = fill ? hexWithOpacity(resolvePaintColor(fill, vars), fill.opacity ?? 1) : undefined;
  const stroke = node.strokes?.[0];
  const strokeColor = stroke ? hexWithOpacity(resolvePaintColor(stroke, vars), stroke.opacity ?? 1) : undefined;
  const hasStroke = Boolean(stroke && (node.strokeWeight ?? 1) > 0 && strokeColor && strokeColor !== "transparent");

  const shadow = node.effects?.find((e) => e.visible !== false && e.type === "DROP_SHADOW");
  const lm = node.layoutMode || "NONE";

  const boxStyle: React.CSSProperties = {
    boxSizing: "border-box",
    position: !isRoot && parentLayout === "NONE" ? "absolute" : "relative",
    ...( !isRoot && parentLayout === "NONE" ? { left: node.x || 0, top: node.y || 0 } : {} ),
    opacity: typeof node.opacity === "number" ? node.opacity : 1,
  };

  if (node.type === "TEXT") {
    const ts = node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 };
    boxStyle.color = fillColor || vars.text;
    boxStyle.fontFamily = `'${ts.fontFamily || vars.fontBody}', system-ui, sans-serif`;
    boxStyle.fontSize = `${ts.fontSize}px`;
    boxStyle.fontWeight = ts.fontWeight;
    boxStyle.lineHeight = `${ts.lineHeight}px`;
    if (ts.letterSpacing) boxStyle.letterSpacing = `${ts.letterSpacing}px`;
    boxStyle.textAlign = ts.textAlign === "CENTER" ? "center" : ts.textAlign === "RIGHT" ? "right" : "left";
    boxStyle.whiteSpace = "pre-line";
    boxStyle.wordBreak = "break-word";
    if (node.layoutSizingHorizontal === "FILL") {
      boxStyle.width = parentLayout === "HORIZONTAL" ? undefined : "100%";
      if (parentLayout === "HORIZONTAL") {
        boxStyle.flex = "1 1 0%";
        boxStyle.minWidth = 0;
      }
    } else if (node.layoutSizingHorizontal === "FIXED") {
      boxStyle.width = `${node.width}px`;
    } else {
      boxStyle.width = "fit-content";
    }
  } else {
    // Frame / Shape / Component / Instance sizing
    if (isRoot || node.layoutSizingHorizontal === "FIXED" || parentLayout === "NONE") {
      boxStyle.width = `${node.width}px`;
      if (parentLayout === "HORIZONTAL") boxStyle.flexShrink = 0;
    } else if (node.layoutSizingHorizontal === "FILL") {
      if (parentLayout === "HORIZONTAL") {
        boxStyle.flex = "1 1 0%";
        boxStyle.minWidth = 0;
      } else {
        boxStyle.width = "100%";
      }
    } else {
      boxStyle.width = "fit-content";
    }

    if (isRoot || node.layoutSizingVertical === "FIXED" || parentLayout === "NONE") {
      boxStyle.height = `${node.height}px`;
      if (parentLayout === "VERTICAL") boxStyle.flexShrink = 0;
    } else if (node.layoutSizingVertical === "FILL") {
      if (parentLayout === "VERTICAL") {
        boxStyle.flex = "1 1 0%";
        boxStyle.minHeight = 0;
      } else {
        boxStyle.height = "100%";
      }
    } else {
      boxStyle.height = "fit-content";
    }

    if (lm === "HORIZONTAL" || lm === "VERTICAL") {
      boxStyle.display = "flex";
      boxStyle.flexDirection = lm === "HORIZONTAL" ? "row" : "column";
      boxStyle.justifyContent = mapJustify(node.primaryAxisAlignItems);
      boxStyle.alignItems = mapAlign(node.counterAxisAlignItems);
      boxStyle.gap = `${node.itemSpacing || 0}px`;
    }

    if (node.paddingTop || node.paddingRight || node.paddingBottom || node.paddingLeft) {
      boxStyle.padding = `${node.paddingTop || 0}px ${node.paddingRight || 0}px ${node.paddingBottom || 0}px ${node.paddingLeft || 0}px`;
    }

    if (fillColor && fillColor !== "transparent") boxStyle.backgroundColor = fillColor;
    if (hasStroke && strokeColor) {
      boxStyle.border = `${node.strokeWeight || 1}px solid ${strokeColor}`;
    }
    if (node.type === "ELLIPSE") {
      boxStyle.borderRadius = "9999px";
    } else if (node.cornerRadius) {
      boxStyle.borderRadius = `${node.cornerRadius}px`;
    }
    if (node.clipsContent) boxStyle.overflow = "hidden";
    if (shadow) {
      boxStyle.boxShadow = `${shadow.offsetX}px ${shadow.offsetY}px ${shadow.blur}px ${shadow.spread || 0}px ${shadow.color}`;
    }
  }

  const startDragMove = (e: React.MouseEvent) => {
    if (!isInteractiveTool || node.locked || isRoot || parentLayout !== "NONE" || isEditing) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = node.x || 0;
    const origY = node.y || 0;

    const onMove = (ev: MouseEvent) => {
      const dx = Math.round((ev.clientX - startX) / zoom);
      const dy = Math.round((ev.clientY - startY) / zoom);
      onUpdateNode(node.id, { x: origX + dx, y: origY + dy });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startResize = (
    e: React.MouseEvent,
    handle: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w"
  ) => {
    if (node.locked) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = node.width;
    const origH = node.height;
    const origLeft = node.x || 0;
    const origTop = node.y || 0;

    const onMove = (ev: MouseEvent) => {
      const dx = Math.round((ev.clientX - startX) / zoom);
      const dy = Math.round((ev.clientY - startY) / zoom);
      let nextW = origW;
      let nextH = origH;
      let nextX = origLeft;
      let nextY = origTop;

      if (handle.includes("e")) nextW = Math.max(24, origW + dx);
      if (handle.includes("s")) nextH = Math.max(16, origH + dy);
      if (handle.includes("w")) {
        nextW = Math.max(24, origW - dx);
        if (parentLayout === "NONE") nextX = origLeft + dx;
      }
      if (handle.includes("n")) {
        nextH = Math.max(16, origH - dy);
        if (parentLayout === "NONE") nextY = origTop + dy;
      }

      const patch: Partial<DesignNode> = {
        width: nextW,
        height: nextH,
        ...(handle.includes("e") || handle.includes("w") ? { layoutSizingHorizontal: "FIXED" } : {}),
        ...(handle.includes("n") || handle.includes("s") ? { layoutSizingVertical: "FIXED" } : {}),
        ...(parentLayout === "NONE" ? { x: nextX, y: nextY } : {}),
      };
      onUpdateNode(node.id, patch);
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (!isInteractiveTool) return;
    e.stopPropagation();
    onSelect(node.id);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (!isInteractiveTool) return;
    e.stopPropagation();
    if (node.type === "TEXT" && !node.locked) {
      onStartEditText(node.id);
    } else {
      onSelect(node.id);
    }
  };

  const outlineColor =
    node.type === "COMPONENT" || node.type === "INSTANCE" ? "#9747ff" : "#0d99ff";

  return (
    <div
      data-node-id={node.id}
      style={boxStyle}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onMouseDown={startDragMove}
      onMouseEnter={(e) => {
        if (!isInteractiveTool) return;
        e.stopPropagation();
        onHover(node.id);
      }}
      onMouseLeave={(e) => {
        if (!isInteractiveTool) return;
        e.stopPropagation();
        if (hoveredId === node.id) onHover(null);
      }}
      className={isInteractiveTool ? "cursor-pointer select-none" : ""}
    >
      {/* Inline Text Editing */}
      {node.type === "TEXT" && isEditing ? (
        <textarea
          ref={textAreaRef}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onBlur={() => {
            onUpdateNode(node.id, { characters: draftText });
            onStartEditText(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setDraftText(node.characters || "");
              onStartEditText(null);
            } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              onUpdateNode(node.id, { characters: draftText });
              onStartEditText(null);
            }
          }}
          rows={Math.max(1, draftText.split("\n").length)}
          style={{
            font: "inherit",
            color: "inherit",
            textAlign: "inherit",
            lineHeight: "inherit",
            letterSpacing: "inherit",
          }}
          className="w-full bg-transparent outline-none ring-2 ring-[#0d99ff] rounded-xs resize-none p-0 m-0"
        />
      ) : node.type === "TEXT" ? (
        node.characters || ""
      ) : (
        node.children?.map((child) => (
          <DesignCanvasNode
            key={child.id}
            node={child}
            vars={vars}
            selectedId={selectedId}
            hoveredId={hoveredId}
            editingTextId={editingTextId}
            parentLayout={lm}
            zoom={zoom}
            activeTool={activeTool}
            onSelect={onSelect}
            onHover={onHover}
            onStartEditText={onStartEditText}
            onUpdateNode={onUpdateNode}
          />
        ))
      )}

      {/* Hover Outline */}
      {isHovered && (
        <div
          className="pointer-events-none absolute inset-0 z-20"
          style={{ border: `1.5px solid ${outlineColor}` }}
        >
          <span
            className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-medium text-white rounded-xs whitespace-nowrap"
            style={{ backgroundColor: outlineColor }}
          >
            {node.name}
          </span>
        </div>
      )}

      {/* Active Selection Box + 8 Handles */}
      {isSelected && !isEditing && (
        <div
          className="pointer-events-none absolute inset-0 z-30"
          style={{ border: `2px solid ${outlineColor}` }}
        >
          <span
            className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-semibold text-white rounded-xs whitespace-nowrap flex items-center gap-1"
            style={{ backgroundColor: outlineColor }}
          >
            {node.name}
            {node.locked ? " (Locked)" : ""}
          </span>

          {!isRoot && !node.locked && (
            <>
              {(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const).map((h) => {
                const posClass =
                  h === "nw"
                    ? "-top-1 -left-1 cursor-nwse-resize"
                    : h === "n"
                      ? "-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize"
                      : h === "ne"
                        ? "-top-1 -right-1 cursor-nesw-resize"
                        : h === "e"
                          ? "top-1/2 -translate-y-1/2 -right-1 cursor-ew-resize"
                          : h === "se"
                            ? "-bottom-1 -right-1 cursor-nwse-resize"
                            : h === "s"
                              ? "-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize"
                              : h === "sw"
                                ? "-bottom-1 -left-1 cursor-nesw-resize"
                                : "top-1/2 -translate-y-1/2 -left-1 cursor-ew-resize";
                return (
                  <div
                    key={h}
                    onMouseDown={(e) => startResize(e, h)}
                    className={`pointer-events-auto absolute w-2 h-2 bg-white border border-[#0d99ff] rounded-[1px] ${posClass}`}
                  />
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
};
