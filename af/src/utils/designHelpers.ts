import {
  uid,
  type DesignAvailableModel,
  type DesignDocument,
  type DesignNode,
  type DesignVariables,
} from "../shared/figmaTypes";

const LOCAL_DOCS_KEY = "af_design_documents_v4";

export const FALLBACK_GUI_MODELS: DesignAvailableModel[] = [
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "Google",
    badge: "Free · Best",
    reason: "Best structured Auto Layout JSON & token synthesis",
  },
];

export function loadLocalDocs(): DesignDocument[] {
  try {
    const raw = localStorage.getItem(LOCAL_DOCS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalDocs(docs: DesignDocument[]) {
  try {
    localStorage.setItem(LOCAL_DOCS_KEY, JSON.stringify(docs.slice(0, 20)));
  } catch {
    // ignore quota errors
  }
}

export function scaleSpacingRecursive(node: DesignNode, factor: number): DesignNode {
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

export type PrimitiveKind = "FRAME" | "RECTANGLE" | "ELLIPSE" | "TEXT" | "VECTOR" | "LINE";

export function buildPrimitiveNode(kind: PrimitiveKind, vars: DesignVariables): DesignNode {
  if (kind === "FRAME") {
    return {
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
      cornerRadius: vars.radiusBase,
      fills: [{ type: "SOLID", color: vars.surface, tokenRef: "surface" }],
      strokes: [{ type: "SOLID", color: vars.border, tokenRef: "border" }],
      strokeWeight: 1,
      children: [],
    };
  }
  if (kind === "RECTANGLE") {
    return {
      id: uid("rect"),
      name: "Rectangle",
      type: "RECTANGLE",
      width: 160,
      height: 96,
      cornerRadius: Math.max(4, Math.round(vars.radiusBase * 0.75)),
      fills: [{ type: "SOLID", color: vars.surfaceAlt, tokenRef: "surfaceAlt" }],
      strokes: [{ type: "SOLID", color: vars.border, tokenRef: "border" }],
      strokeWeight: 1,
      layoutSizingHorizontal: "FIXED",
      layoutSizingVertical: "FIXED",
    };
  }
  if (kind === "ELLIPSE") {
    return {
      id: uid("oval"),
      name: "Ellipse",
      type: "ELLIPSE",
      width: 64,
      height: 64,
      cornerRadius: 9999,
      fills: [{ type: "SOLID", color: vars.primary, tokenRef: "primary" }],
      layoutSizingHorizontal: "FIXED",
      layoutSizingVertical: "FIXED",
    };
  }
  if (kind === "LINE") {
    return {
      id: uid("line"),
      name: "Divider Line",
      type: "RECTANGLE",
      width: 320,
      height: 1,
      cornerRadius: 0,
      fills: [{ type: "SOLID", color: vars.border, tokenRef: "border" }],
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "FIXED",
    };
  }
  if (kind === "VECTOR") {
    return {
      id: uid("vec"),
      name: "Vector Icon",
      type: "VECTOR",
      width: 24,
      height: 24,
      strokeWeight: 2,
      svgPath: "M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1z",
      fills: [{ type: "SOLID", color: vars.primary, tokenRef: "primary" }],
      layoutSizingHorizontal: "FIXED",
      layoutSizingVertical: "FIXED",
    };
  }
  return {
    id: uid("text"),
    name: "Text Layer",
    type: "TEXT",
    width: 240,
    height: 28,
    characters: "Double-click to edit text",
    layoutSizingHorizontal: "HUG",
    layoutSizingVertical: "HUG",
    fills: [{ type: "SOLID", color: vars.text, tokenRef: "text" }],
    textStyle: {
      fontFamily: vars.fontBody,
      fontSize: 16,
      fontWeight: 600,
      lineHeight: 24,
      textAlign: "LEFT",
    },
  };
}

export function buildNodeIndex(root: DesignNode | null): Map<string, DesignNode> {
  const index = new Map<string, DesignNode>();
  if (!root) return index;
  const stack: DesignNode[] = [root];
  while (stack.length > 0) {
    const current = stack.pop()!;
    index.set(current.id, current);
    if (current.children && current.children.length > 0) {
      for (let i = 0; i < current.children.length; i++) {
        stack.push(current.children[i]);
      }
    }
  }
  return index;
}
