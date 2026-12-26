import React, { useState, useEffect, useCallback } from "react";
import {
  resolvePaintColor,
  resolvePaintBackground,
  hexWithOpacity,
  type DesignDocument,
  type DesignInteraction,
  type DesignNode,
  type DesignPage,
  type DesignVariables,
} from "../../shared/figmaTypes";

interface DesignPrototypeModalProps {
  open: boolean;
  doc: DesignDocument;
  initialPageId: string;
  onClose: () => void;
}

const DEFAULT_VECTOR_SVG_PATH =
  "M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1z";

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

interface ProtoNodeProps {
  node: DesignNode;
  vars: DesignVariables;
  isRoot?: boolean;
  parentLayout?: "NONE" | "HORIZONTAL" | "VERTICAL";
  onTriggerInteractions: (interactions: DesignInteraction[]) => void;
}

const PrototypeNodeRenderer: React.FC<ProtoNodeProps> = ({
  node,
  vars,
  isRoot = false,
  parentLayout = "VERTICAL",
  onTriggerInteractions,
}) => {
  if (node.visible === false) return null;

  const lm = node.layoutMode || "NONE";
  const isAbsoluteInParent = !isRoot && (parentLayout === "NONE" || node.layoutPositioning === "ABSOLUTE");
  const fill = node.fills?.[0];
  const fillColor = fill ? hexWithOpacity(resolvePaintColor(fill, vars), fill.opacity ?? 1) : undefined;
  const fillBg = fill ? resolvePaintBackground(fill, vars) : undefined;
  const stroke = node.strokes?.[0];
  const strokeColor = stroke ? hexWithOpacity(resolvePaintColor(stroke, vars), stroke.opacity ?? 1) : undefined;
  const hasStroke = Boolean(stroke && (node.strokeWeight ?? 1) > 0 && strokeColor && strokeColor !== "transparent");

  const clickInteractions = (node.interactions || []).filter((i) => i.trigger === "ON_CLICK");
  const hoverInteractions = (node.interactions || []).filter((i) => i.trigger === "ON_HOVER");
  const isClickable = clickInteractions.length > 0;

  const style: React.CSSProperties = {
    boxSizing: "border-box",
    position: isAbsoluteInParent ? "absolute" : "relative",
    ...(isAbsoluteInParent ? { left: node.x || 0, top: node.y || 0, zIndex: 10 } : {}),
    opacity: typeof node.opacity === "number" ? node.opacity : 1,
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
    style.textAlign = ts.textAlign === "CENTER" ? "center" : ts.textAlign === "RIGHT" ? "right" : "left";
    style.whiteSpace = "pre-line";
    style.wordBreak = "break-word";
    if (node.layoutSizingHorizontal === "FILL") {
      if (parentLayout === "HORIZONTAL") {
        style.flex = "1 1 0%";
        style.minWidth = 0;
      } else {
        style.width = "100%";
      }
    } else if (node.layoutSizingHorizontal === "FIXED") {
      style.width = `${node.width}px`;
    } else {
      style.width = "fit-content";
    }
  } else if (node.type === "VECTOR") {
    style.width = `${Math.round(node.width)}px`;
    style.height = `${Math.round(node.height)}px`;
    style.flexShrink = 0;
    style.display = "flex";
    style.alignItems = "center";
    style.justifyContent = "center";
  } else {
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
      if (node.minHeight && node.minHeight > 0) style.minHeight = `${node.minHeight}px`;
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
    if (layerBlur && layerBlur.blur > 0) style.filter = `blur(${layerBlur.blur}px)`;
    const bgBlur = node.effects?.find((e) => e.visible !== false && e.type === "BACKGROUND_BLUR");
    if (bgBlur && bgBlur.blur > 0) style.backdropFilter = `blur(${bgBlur.blur}px)`;
  }

  return (
    <div
      id={`proto-node-${node.id}`}
      style={style}
      onClick={
        isClickable
          ? (e) => {
              e.stopPropagation();
              onTriggerInteractions(clickInteractions);
            }
          : undefined
      }
      onMouseEnter={
        hoverInteractions.length > 0
          ? (e) => {
              e.stopPropagation();
              onTriggerInteractions(hoverInteractions);
            }
          : undefined
      }
      className={
        isClickable
          ? "cursor-pointer transition-transform active:scale-[0.985] hover:ring-2 hover:ring-sky-400/50"
          : ""
      }
    >
      {node.type === "TEXT" ? (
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
          <PrototypeNodeRenderer
            key={child.id}
            node={child}
            vars={vars}
            parentLayout={lm}
            onTriggerInteractions={onTriggerInteractions}
          />
        ))
      )}
    </div>
  );
};

export const DesignPrototypeModal: React.FC<DesignPrototypeModalProps> = ({
  open,
  doc,
  initialPageId,
  onClose,
}) => {
  const [history, setHistory] = useState<string[]>([initialPageId]);
  const [overlayPageId, setOverlayPageId] = useState<string | null>(null);
  const [transitionClass, setTransitionClass] = useState<string>("opacity-100 translate-x-0");
  const [lastEventNote, setLastEventNote] = useState<string>("");

  useEffect(() => {
    if (open) {
      setHistory([initialPageId]);
      setOverlayPageId(null);
      setLastEventNote("");
    }
  }, [open, initialPageId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (overlayPageId) setOverlayPageId(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, overlayPageId, onClose]);

  const currentPageId = history[history.length - 1] || doc.pages[0]?.id;
  const activePage: DesignPage | undefined =
    doc.pages.find((p) => p.id === currentPageId) || doc.pages[0];
  const overlayPage: DesignPage | undefined = overlayPageId
    ? doc.pages.find((p) => p.id === overlayPageId)
    : undefined;

  const triggerTransition = useCallback((transition?: DesignInteraction["transition"]) => {
    if (!transition || transition === "INSTANT") return;
    if (transition === "DISSOLVE") {
      setTransitionClass("opacity-0");
      requestAnimationFrame(() => setTransitionClass("opacity-100 transition-opacity duration-200"));
    } else if (transition === "SLIDE_LEFT") {
      setTransitionClass("opacity-0 translate-x-6");
      requestAnimationFrame(() =>
        setTransitionClass("opacity-100 translate-x-0 transition-all duration-200")
      );
    }
  }, []);

  const handleTriggerInteractions = useCallback(
    (interactions: DesignInteraction[]) => {
      for (const inter of interactions) {
        if (inter.action === "BACK") {
          if (overlayPageId) {
            setOverlayPageId(null);
            setLastEventNote("Closed overlay");
          } else if (history.length > 1) {
            triggerTransition(inter.transition);
            setHistory((prev) => prev.slice(0, -1));
            setLastEventNote("Navigated back");
          }
        } else if (inter.action === "NAVIGATE_TO" && inter.destinationPageId) {
          const target = doc.pages.find((p) => p.id === inter.destinationPageId);
          if (target) {
            triggerTransition(inter.transition);
            setOverlayPageId(null);
            setHistory((prev) => [...prev, target.id]);
            setLastEventNote(`Navigated to ${target.name}`);
          }
        } else if (inter.action === "OPEN_OVERLAY" && inter.destinationPageId) {
          const target = doc.pages.find((p) => p.id === inter.destinationPageId);
          if (target) {
            setOverlayPageId(target.id);
            setLastEventNote(`Opened overlay: ${target.name}`);
          }
        } else if (inter.action === "SCROLL_TO" && inter.destinationNodeId) {
          const el = document.getElementById(`proto-node-${inter.destinationNodeId}`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            setLastEventNote("Scrolled to target layer");
          }
        }
      }
    },
    [doc.pages, history.length, overlayPageId, triggerTransition]
  );

  if (!open || !activePage) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Prototype Player"
      className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-sm flex flex-col overflow-hidden text-white"
    >
      {/* Top Prototype Bar */}
      <header className="h-12 px-3 sm:px-5 border-b border-white/10 bg-slate-900/90 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
          <span className="text-[13px] font-semibold truncate">{doc.name}</span>
          <span className="hidden sm:inline text-[11.5px] text-slate-400 truncate">
            · {activePage.name}
          </span>
          {lastEventNote && (
            <span className="hidden md:inline-flex text-[11px] bg-sky-500/20 text-sky-300 px-2 py-0.5 rounded-md truncate">
              {lastEventNote}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-[45%]">
          {doc.pages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setOverlayPageId(null);
                setHistory([p.id]);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                p.id === activePage.id
                  ? "bg-white text-slate-900 font-semibold"
                  : "bg-white/10 text-slate-300 hover:bg-white/20"
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {history.length > 1 && (
            <button
              type="button"
              onClick={() => setHistory((prev) => prev.slice(0, -1))}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11.5px] font-medium cursor-pointer"
            >
              ← Back
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setHistory([initialPageId]);
              setOverlayPageId(null);
              setLastEventNote("Restarted flow");
            }}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11.5px] font-medium cursor-pointer"
          >
            Restart
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[11.5px] font-semibold cursor-pointer"
          >
            Exit Preview
          </button>
        </div>
      </header>

      {/* Interactive Viewport Stage */}
      <div className="flex-1 overflow-auto flex items-start justify-center p-4 sm:p-8 relative">
        <div
          className={`shadow-[0_25px_70px_rgba(0,0,0,0.6)] rounded-sm overflow-hidden ${transitionClass}`}
          style={{
            width: activePage.root.width,
            minHeight: activePage.root.height,
            maxWidth: "100%",
          }}
        >
          <PrototypeNodeRenderer
            node={activePage.root}
            vars={doc.variables}
            isRoot
            parentLayout="VERTICAL"
            onTriggerInteractions={handleTriggerInteractions}
          />
        </div>

        {/* Overlay Modal Layer */}
        {overlayPage && (
          <div
            onClick={() => setOverlayPageId(null)}
            className="fixed inset-0 top-12 z-20 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative shadow-2xl rounded-xl overflow-hidden max-w-full max-h-[85vh] overflow-y-auto"
            >
              <PrototypeNodeRenderer
                node={overlayPage.root}
                vars={doc.variables}
                isRoot
                parentLayout="VERTICAL"
                onTriggerInteractions={handleTriggerInteractions}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
