import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  resolvePaintColor,
  resolvePaintBackground,
  hexWithOpacity,
  type DesignNode,
  type DesignVariables,
} from "../../shared/figmaTypes";

export interface CanvasSnapGuide {
  axis: "x" | "y";
  pos: number; // root-canvas coordinates
}

interface DesignCanvasNodeProps {
  node: DesignNode;
  vars: DesignVariables;
  selectedId: string | null;
  selectedIds?: string[];
  hoveredId: string | null;
  editingTextId: string | null;
  dropTargetId?: string | null;
  isRoot?: boolean;
  parentId?: string | null;
  parentLayout?: "NONE" | "HORIZONTAL" | "VERTICAL";
  zoom: number;
  activeTool: string;
  showLayoutGuides?: boolean;
  auditErrorNodeIds?: Set<string>;
  auditWarnNodeIds?: Set<string>;
  onSelect: (id: string, shiftKey?: boolean) => void;
  onHover: (id: string | null) => void;
  onStartEditText: (id: string | null) => void;
  onUpdateNode: (id: string, patch: Partial<DesignNode>, recordHistory?: boolean) => void;
  onCommitSnapshot?: () => void;
  onReorderChild?: (parentId: string, childId: string, targetIndex: number, recordHistory?: boolean) => void;
  onSnapGuidesChange?: (guides: CanvasSnapGuide[]) => void;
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

const DEFAULT_VECTOR_SVG_PATH =
  "M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1z";

const DesignCanvasNodeInner: React.FC<DesignCanvasNodeProps> = ({
  node,
  vars,
  selectedId,
  selectedIds,
  hoveredId,
  editingTextId,
  dropTargetId = null,
  isRoot = false,
  parentId = null,
  parentLayout = "VERTICAL",
  zoom,
  activeTool,
  showLayoutGuides = false,
  auditErrorNodeIds,
  auditWarnNodeIds,
  onSelect,
  onHover,
  onStartEditText,
  onUpdateNode,
  onCommitSnapshot,
  onReorderChild,
  onSnapGuidesChange,
}) => {
  const [draftText, setDraftText] = useState(node.characters || "");
  const [liveHud, setLiveHud] = useState<string | null>(null);
  const [isDraggingSelf, setIsDraggingSelf] = useState(false);
  const nodeRef = useRef<HTMLDivElement | null>(null);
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

  const lm = node.layoutMode || "NONE";
  const isAbsoluteInParent = !isRoot && (parentLayout === "NONE" || node.layoutPositioning === "ABSOLUTE");

  const boxStyle = useMemo<React.CSSProperties>(() => {
    const fill = node.fills?.[0];
    const fillColor = fill ? hexWithOpacity(resolvePaintColor(fill, vars), fill.opacity ?? 1) : undefined;
    const fillBg = fill ? resolvePaintBackground(fill, vars) : undefined;
    const stroke = node.strokes?.[0];
    const strokeColor = stroke ? hexWithOpacity(resolvePaintColor(stroke, vars), stroke.opacity ?? 1) : undefined;
    const hasStroke = Boolean(
      stroke && (node.strokeWeight ?? 1) > 0 && strokeColor && strokeColor !== "transparent"
    );

    const style: React.CSSProperties = {
      boxSizing: "border-box",
      position: isAbsoluteInParent ? "absolute" : "relative",
      ...(isAbsoluteInParent ? { left: node.x || 0, top: node.y || 0, zIndex: 10 } : {}),
      opacity: isDraggingSelf ? 0.72 : typeof node.opacity === "number" ? node.opacity : 1,
      ...(node.blendMode && node.blendMode !== "NORMAL"
        ? { mixBlendMode: node.blendMode.toLowerCase() as React.CSSProperties["mixBlendMode"] }
        : {}),
    };

    if (node.type === "TEXT") {
      const ts = node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 };
      style.color = fillColor || vars.text;
      style.fontFamily = `'${ts.fontFamily || vars.fontBody}', system-ui, sans-serif`;
      style.fontSize = `${ts.fontSize}px`;
      style.fontWeight = ts.fontWeight;
      style.lineHeight = `${ts.lineHeight}px`;
      if (ts.letterSpacing) style.letterSpacing = `${ts.letterSpacing}px`;
      if (ts.textTransform && ts.textTransform !== "NONE") {
        style.textTransform = ts.textTransform.toLowerCase() as React.CSSProperties["textTransform"];
      }
      style.textAlign =
        ts.textAlign === "CENTER" ? "center" : ts.textAlign === "RIGHT" ? "right" : "left";
      style.whiteSpace = "pre-line";
      style.wordBreak = "break-word";
      if (node.layoutSizingHorizontal === "FILL" && !isAbsoluteInParent) {
        style.width = parentLayout === "HORIZONTAL" ? undefined : "100%";
        if (parentLayout === "HORIZONTAL") {
          style.flex = "1 1 0%";
          style.minWidth = 0;
        }
      } else if (node.layoutSizingHorizontal === "FIXED" || isAbsoluteInParent) {
        style.width = `${node.width}px`;
      } else {
        style.width = "fit-content";
      }
      return style;
    }

    if (node.type === "VECTOR") {
      style.width = `${Math.round(node.width)}px`;
      style.height = `${Math.round(node.height)}px`;
      style.flexShrink = 0;
      style.display = "flex";
      style.alignItems = "center";
      style.justifyContent = "center";
      return style;
    }

    if (isRoot || node.layoutSizingHorizontal === "FIXED" || isAbsoluteInParent) {
      style.width = `${node.width}px`;
      if (parentLayout === "HORIZONTAL" && !isAbsoluteInParent) style.flexShrink = 0;
    } else if (node.layoutSizingHorizontal === "FILL") {
      if (parentLayout === "HORIZONTAL") {
        style.flex = "1 1 0%";
        style.minWidth = 0;
      } else {
        style.width = "100%";
      }
    } else {
      style.width = "fit-content";
    }

    if (isRoot) {
      if (node.layoutSizingVertical === "HUG") {
        style.minHeight = `${node.minHeight || node.height}px`;
        style.height = "fit-content";
      } else {
        style.height = `${node.height}px`;
      }
    } else if (node.layoutSizingVertical === "FIXED" || isAbsoluteInParent) {
      style.height = `${node.height}px`;
      if (parentLayout === "VERTICAL" && !isAbsoluteInParent) style.flexShrink = 0;
    } else if (node.layoutSizingVertical === "FILL") {
      if (parentLayout === "VERTICAL") {
        style.flex = "1 1 0%";
        style.minHeight = 0;
      } else {
        style.height = "100%";
      }
    } else {
      style.height = "fit-content";
      if (node.minHeight && node.minHeight > 0) {
        style.minHeight = `${node.minHeight}px`;
      }
    }

    if (lm === "HORIZONTAL" || lm === "VERTICAL") {
      style.display = "flex";
      style.flexDirection = lm === "HORIZONTAL" ? "row" : "column";
      style.justifyContent = mapJustify(node.primaryAxisAlignItems);
      style.alignItems = mapAlign(node.counterAxisAlignItems);
      if (node.layoutWrap === "WRAP") {
        style.flexWrap = "wrap";
        style.columnGap = `${node.itemSpacing || 0}px`;
        style.rowGap = `${node.counterAxisSpacing ?? node.itemSpacing ?? 0}px`;
      } else {
        style.gap = `${node.itemSpacing || 0}px`;
      }
    }

    if (node.paddingTop || node.paddingRight || node.paddingBottom || node.paddingLeft) {
      style.padding = `${node.paddingTop || 0}px ${node.paddingRight || 0}px ${node.paddingBottom || 0}px ${node.paddingLeft || 0}px`;
    }

    if (fill?.type === "IMAGE" && fill.imageUrl) {
      if (fillColor && fillColor !== "transparent") style.backgroundColor = fillColor;
      style.backgroundImage = `url("${fill.imageUrl}")`;
      style.backgroundSize = fill.imageFit || "cover";
      style.backgroundPosition = "center";
      style.backgroundRepeat = "no-repeat";
    } else if (fill?.type === "GRADIENT_LINEAR" && fillBg && fillBg !== "transparent") {
      style.background = fillBg;
    } else if (fillColor && fillColor !== "transparent") {
      style.backgroundColor = fillColor;
    }

    if (hasStroke && strokeColor) {
      const borderDecl = `${node.strokeWeight || 1}px solid ${strokeColor}`;
      if (node.strokeSides === "TOP") style.borderTop = borderDecl;
      else if (node.strokeSides === "BOTTOM") style.borderBottom = borderDecl;
      else if (node.strokeSides === "LEFT") style.borderLeft = borderDecl;
      else if (node.strokeSides === "RIGHT") style.borderRight = borderDecl;
      else style.border = borderDecl;
    }

    if (node.type === "ELLIPSE") {
      style.borderRadius = "9999px";
    } else if (node.cornerRadii) {
      const { topLeft, topRight, bottomRight, bottomLeft } = node.cornerRadii;
      style.borderRadius = `${topLeft}px ${topRight}px ${bottomRight}px ${bottomLeft}px`;
    } else if (node.cornerRadius) {
      style.borderRadius = `${node.cornerRadius}px`;
    }
    if (node.clipsContent) style.overflow = "hidden";

    const activeShadows = (node.effects || []).filter(
      (e) => e.visible !== false && (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW")
    );
    if (activeShadows.length > 0) {
      style.boxShadow = activeShadows
        .map(
          (e) =>
            `${e.type === "INNER_SHADOW" ? "inset " : ""}${e.offsetX}px ${e.offsetY}px ${e.blur}px ${
              e.spread || 0
            }px ${e.color}`
        )
        .join(", ");
    }
    const layerBlur = node.effects?.find((e) => e.visible !== false && e.type === "LAYER_BLUR");
    if (layerBlur && layerBlur.blur > 0) {
      style.filter = `blur(${layerBlur.blur}px)`;
    }
    const bgBlur = node.effects?.find((e) => e.visible !== false && e.type === "BACKGROUND_BLUR");
    if (bgBlur && bgBlur.blur > 0) {
      style.backdropFilter = `blur(${bgBlur.blur}px)`;
    }
    return style;
  }, [isAbsoluteInParent, isDraggingSelf, isRoot, lm, node, parentLayout, vars]);

  if (node.visible === false) return null;

  const isSelected = selectedId === node.id || Boolean(selectedIds?.includes(node.id));
  const isHovered = hoveredId === node.id && !isSelected;
  const isEditing = editingTextId === node.id;
  const isDropTarget = dropTargetId === node.id;
  const isInteractiveTool = activeTool === "select";
  const hasAuditError = Boolean(!isRoot && auditErrorNodeIds?.has(node.id));
  const hasAuditWarn = Boolean(!isRoot && !hasAuditError && auditWarnNodeIds?.has(node.id));

  const startDragMove = (e: React.MouseEvent) => {
    if (!isInteractiveTool || node.locked || isRoot || isEditing || e.button !== 0) return;
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = node.x || 0;
    const origY = node.y || 0;
    const el = nodeRef.current;
    const parentEl = el?.parentElement || null;
    const rootArtboard = el?.closest("[data-canvas-root='true']") as HTMLElement | null;
    const rootRect = rootArtboard?.getBoundingClientRect() || null;

    let dragging = false;
    let lastSwapIndex = -1;

    // Precompute sibling & parent snap targets in root canvas space when dragging freeform
    const xTargets: number[] = [];
    const yTargets: number[] = [];
    let parentLeftCanvas = 0;
    let parentTopCanvas = 0;
    const selfW = el ? el.getBoundingClientRect().width / zoom : node.width;
    const selfH = el ? el.getBoundingClientRect().height / zoom : node.height;

    if (isAbsoluteInParent && parentEl && rootRect) {
      const pRect = parentEl.getBoundingClientRect();
      parentLeftCanvas = (pRect.left - rootRect.left) / zoom;
      parentTopCanvas = (pRect.top - rootRect.top) / zoom;
      const pW = pRect.width / zoom;
      const pH = pRect.height / zoom;
      xTargets.push(parentLeftCanvas, parentLeftCanvas + pW / 2, parentLeftCanvas + pW);
      yTargets.push(parentTopCanvas, parentTopCanvas + pH / 2, parentTopCanvas + pH);

      Array.from(parentEl.children).forEach((kid) => {
        const kidEl = kid as HTMLElement;
        const kidId = kidEl.getAttribute("data-node-id");
        if (!kidId || kidId === node.id) return;
        const kr = kidEl.getBoundingClientRect();
        const kl = (kr.left - rootRect.left) / zoom;
        const kt = (kr.top - rootRect.top) / zoom;
        const kw = kr.width / zoom;
        const kh = kr.height / zoom;
        xTargets.push(kl, kl + kw / 2, kl + kw);
        yTargets.push(kt, kt + kh / 2, kt + kh);
      });
    }

    const onMove = (ev: MouseEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!dragging) {
        if (dist < 4) return;
        dragging = true;
        setIsDraggingSelf(true);
        onSelect(node.id, false);
        onCommitSnapshot?.();
      }

      if (isAbsoluteInParent) {
        let nextX = Math.round(origX + (ev.clientX - startX) / zoom);
        let nextY = Math.round(origY + (ev.clientY - startY) / zoom);
        const guides: CanvasSnapGuide[] = [];
        const threshold = 6;

        if (xTargets.length > 0) {
          const candLeft = parentLeftCanvas + nextX;
          const candCenter = candLeft + selfW / 2;
          const candRight = candLeft + selfW;
          let bestDx = threshold + 1;
          let snapGuideX: number | null = null;
          for (const t of xTargets) {
            if (Math.abs(candLeft - t) < Math.abs(bestDx)) {
              bestDx = t - candLeft;
              snapGuideX = t;
            }
            if (Math.abs(candCenter - t) < Math.abs(bestDx)) {
              bestDx = t - candCenter;
              snapGuideX = t;
            }
            if (Math.abs(candRight - t) < Math.abs(bestDx)) {
              bestDx = t - candRight;
              snapGuideX = t;
            }
          }
          if (Math.abs(bestDx) <= threshold && snapGuideX !== null) {
            nextX = Math.round(nextX + bestDx);
            guides.push({ axis: "x", pos: snapGuideX });
          }
        }

        if (yTargets.length > 0) {
          const candTop = parentTopCanvas + nextY;
          const candCenterY = candTop + selfH / 2;
          const candBottom = candTop + selfH;
          let bestDy = threshold + 1;
          let snapGuideY: number | null = null;
          for (const t of yTargets) {
            if (Math.abs(candTop - t) < Math.abs(bestDy)) {
              bestDy = t - candTop;
              snapGuideY = t;
            }
            if (Math.abs(candCenterY - t) < Math.abs(bestDy)) {
              bestDy = t - candCenterY;
              snapGuideY = t;
            }
            if (Math.abs(candBottom - t) < Math.abs(bestDy)) {
              bestDy = t - candBottom;
              snapGuideY = t;
            }
          }
          if (Math.abs(bestDy) <= threshold && snapGuideY !== null) {
            nextY = Math.round(nextY + bestDy);
            guides.push({ axis: "y", pos: snapGuideY });
          }
        }

        onSnapGuidesChange?.(guides);
        setLiveHud(`X ${nextX} · Y ${nextY}`);
        onUpdateNode(node.id, { x: nextX, y: nextY }, false);
      } else if (parentId && parentEl && onReorderChild) {
        const siblings = Array.from(parentEl.children).filter((c) =>
          (c as HTMLElement).hasAttribute("data-node-id")
        ) as HTMLElement[];
        if (siblings.length > 1) {
          const currentIndex = siblings.findIndex((s) => s.getAttribute("data-node-id") === node.id);
          if (currentIndex !== -1) {
            const isHoriz = parentLayout === "HORIZONTAL";
            const ptr = isHoriz ? ev.clientX : ev.clientY;
            let targetIndex = currentIndex;

            for (let i = 0; i < currentIndex; i++) {
              const sr = siblings[i].getBoundingClientRect();
              const edge = isHoriz ? sr.left + sr.width * 0.55 : sr.top + sr.height * 0.55;
              if (ptr < edge) {
                targetIndex = i;
                break;
              }
            }
            if (targetIndex === currentIndex) {
              for (let i = siblings.length - 1; i > currentIndex; i--) {
                const sr = siblings[i].getBoundingClientRect();
                const edge = isHoriz ? sr.left + sr.width * 0.45 : sr.top + sr.height * 0.45;
                if (ptr > edge) {
                  targetIndex = i;
                  break;
                }
              }
            }

            if (targetIndex !== currentIndex && targetIndex !== lastSwapIndex) {
              lastSwapIndex = targetIndex;
              onReorderChild(parentId, node.id, targetIndex, false);
            }
            setLiveHud(`Order #${targetIndex + 1}`);
          }
        }
      }
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (dragging) {
        setIsDraggingSelf(false);
        setLiveHud(null);
        onSnapGuidesChange?.([]);
      }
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
    const elRect = nodeRef.current?.getBoundingClientRect();
    const origW = elRect ? Math.round(elRect.width / zoom) : node.width;
    const origH = elRect ? Math.round(elRect.height / zoom) : node.height;
    const origLeft = node.x || 0;
    const origTop = node.y || 0;
    let snapshotTaken = false;

    const onMove = (ev: MouseEvent) => {
      const dx = Math.round((ev.clientX - startX) / zoom);
      const dy = Math.round((ev.clientY - startY) / zoom);
      if (!snapshotTaken && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 2) {
        snapshotTaken = true;
        onCommitSnapshot?.();
      }
      let nextW = origW;
      let nextH = origH;
      let nextX = origLeft;
      let nextY = origTop;

      if (handle.includes("e")) nextW = Math.max(24, origW + dx);
      if (handle.includes("s")) nextH = Math.max(16, origH + dy);
      if (handle.includes("w")) {
        nextW = Math.max(24, origW - dx);
        if (isAbsoluteInParent) nextX = origLeft + (origW - nextW);
      }
      if (handle.includes("n")) {
        nextH = Math.max(16, origH - dy);
        if (isAbsoluteInParent) nextY = origTop + (origH - nextH);
      }

      const patch: Partial<DesignNode> = {
        width: nextW,
        height: nextH,
        ...(handle.includes("e") || handle.includes("w") ? { layoutSizingHorizontal: "FIXED" } : {}),
        ...(handle.includes("n") || handle.includes("s") ? { layoutSizingVertical: "FIXED" } : {}),
        ...(isAbsoluteInParent ? { x: nextX, y: nextY } : {}),
      };
      setLiveHud(`${nextW} × ${nextH}`);
      onUpdateNode(node.id, patch, false);
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      setLiveHud(null);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (!isInteractiveTool) return;
    e.stopPropagation();
    onSelect(node.id, e.shiftKey);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (!isInteractiveTool) return;
    e.stopPropagation();
    if (node.type === "TEXT" && !node.locked) {
      onStartEditText(node.id);
    } else {
      onSelect(node.id, e.shiftKey);
    }
  };

  const outlineColor =
    node.type === "COMPONENT" || node.type === "INSTANCE" ? "#9747ff" : "#0d99ff";

  return (
    <div
      ref={nodeRef}
      data-node-id={node.id}
      data-canvas-root={isRoot ? "true" : undefined}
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
      className={
        isInteractiveTool
          ? isRoot
            ? "cursor-default select-none"
            : node.locked
              ? "cursor-not-allowed select-none"
              : "cursor-grab active:cursor-grabbing select-none"
          : ""
      }
    >
      {/* Inline Text Editing */}
      {node.type === "TEXT" && isEditing ? (
        <textarea
          ref={textAreaRef}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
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
      ) : node.type === "VECTOR" ? (
        <svg
          viewBox="0 0 24 24"
          width="100%"
          height="100%"
          fill="none"
          stroke={
            node.fills?.[0]
              ? hexWithOpacity(resolvePaintColor(node.fills[0], vars), node.fills[0].opacity ?? 1)
              : vars.text
          }
          strokeWidth={Math.max(1.5, Math.min(3, node.strokeWeight || 2))}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={node.svgPath || DEFAULT_VECTOR_SVG_PATH} />
        </svg>
      ) : (
        node.children?.map((child) => (
          <DesignCanvasNode
            key={child.id}
            node={child}
            vars={vars}
            selectedId={selectedId}
            selectedIds={selectedIds}
            hoveredId={hoveredId}
            editingTextId={editingTextId}
            dropTargetId={dropTargetId}
            parentId={node.id}
            parentLayout={lm}
            zoom={zoom}
            activeTool={activeTool}
            showLayoutGuides={showLayoutGuides}
            auditErrorNodeIds={auditErrorNodeIds}
            auditWarnNodeIds={auditWarnNodeIds}
            onSelect={onSelect}
            onHover={onHover}
            onStartEditText={onStartEditText}
            onUpdateNode={onUpdateNode}
            onCommitSnapshot={onCommitSnapshot}
            onReorderChild={onReorderChild}
            onSnapGuidesChange={onSnapGuidesChange}
          />
        ))
      )}

      {/* Auto Layout Padding & Guides Overlay */}
      {showLayoutGuides && (lm === "HORIZONTAL" || lm === "VERTICAL") && (isSelected || isHovered) && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            borderTop: `${node.paddingTop || 0}px solid rgba(244, 63, 94, 0.14)`,
            borderRight: `${node.paddingRight || 0}px solid rgba(244, 63, 94, 0.14)`,
            borderBottom: `${node.paddingBottom || 0}px solid rgba(244, 63, 94, 0.14)`,
            borderLeft: `${node.paddingLeft || 0}px solid rgba(244, 63, 94, 0.14)`,
          }}
        />
      )}

      {/* Drop Target Highlight */}
      {isDropTarget && (
        <div
          className="pointer-events-none absolute inset-0 z-35 bg-sky-500/8"
          style={{ border: "2px dashed #0d99ff" }}
        >
          <span className="absolute -top-5 right-0 px-2 py-0.5 text-[10px] font-semibold text-white bg-[#0d99ff] rounded-xs whitespace-nowrap">
            Drop inside {node.name}
          </span>
        </div>
      )}

      {/* Deterministic Drift / Contrast Warning Outline */}
      {showLayoutGuides && !isSelected && (hasAuditError || hasAuditWarn) && (
        <div
          className="pointer-events-none absolute inset-0 z-15"
          style={{
            border: `1.5px dashed ${hasAuditError ? "#e11d48" : "#d97706"}`,
          }}
        />
      )}

      {/* Hover Outline */}
      {isHovered && !isDropTarget && (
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

      {/* Active Selection Box + 8 Handles + Live Drag/Resize HUD */}
      {isSelected && !isEditing && (
        <div
          className="pointer-events-none absolute inset-0 z-30"
          style={{ border: `2px solid ${outlineColor}` }}
        >
          <span
            className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-semibold text-white rounded-xs whitespace-nowrap flex items-center gap-1"
            style={{ backgroundColor: outlineColor }}
          >
            {node.type === "COMPONENT" ? "❖ " : node.type === "INSTANCE" ? "◇ " : ""}
            {node.name}
            {node.locked ? " (Locked)" : ""}
            {node.interactions && node.interactions.length > 0 ? ` ⚡${node.interactions.length}` : ""}
          </span>

          {liveHud && (
            <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-semibold whitespace-nowrap shadow-md">
              {liveHud}
            </span>
          )}

          {!isRoot && !node.locked && (
            <>
              {(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const).map((h) => {
                const posClass =
                  h === "nw"
                    ? "-top-1.5 -left-1.5 cursor-nwse-resize"
                    : h === "n"
                      ? "-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize"
                      : h === "ne"
                        ? "-top-1.5 -right-1.5 cursor-nesw-resize"
                        : h === "e"
                          ? "top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize"
                          : h === "se"
                            ? "-bottom-1.5 -right-1.5 cursor-nwse-resize"
                            : h === "s"
                              ? "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize"
                              : h === "sw"
                                ? "-bottom-1.5 -left-1.5 cursor-nesw-resize"
                                : "top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize";
                return (
                  <div
                    key={h}
                    onMouseDown={(e) => startResize(e, h)}
                    className={`pointer-events-auto absolute w-2.5 h-2.5 bg-white border border-[#0d99ff] rounded-[2px] shadow-2xs ${posClass}`}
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

export const DesignCanvasNode = React.memo(DesignCanvasNodeInner);
