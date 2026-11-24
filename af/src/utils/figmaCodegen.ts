import {
  resolvePaintColor,
  hexWithOpacity,
  type DesignNode,
  type DesignVariables,
} from "../shared/figmaTypes";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mapPrimaryAlignTailwind(align?: DesignNode["primaryAxisAlignItems"]): string {
  switch (align) {
    case "CENTER":
      return "justify-center";
    case "MAX":
      return "justify-end";
    case "SPACE_BETWEEN":
      return "justify-between";
    default:
      return "justify-start";
  }
}

function mapCounterAlignTailwind(align?: DesignNode["counterAxisAlignItems"]): string {
  switch (align) {
    case "CENTER":
      return "items-center";
    case "MAX":
      return "items-end";
    case "STRETCH":
      return "items-stretch";
    default:
      return "items-start";
  }
}

function mapPrimaryAlignCss(align?: DesignNode["primaryAxisAlignItems"]): string {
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

function mapCounterAlignCss(align?: DesignNode["counterAxisAlignItems"]): string {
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

function renderNodeToReactJsx(
  node: DesignNode,
  vars: DesignVariables,
  indent = 2,
  parentLayout: "NONE" | "HORIZONTAL" | "VERTICAL" = "VERTICAL"
): string {
  if (node.visible === false) return "";
  const pad = " ".repeat(indent);

  const fill = node.fills?.[0];
  const bgHex = fill ? resolvePaintColor(fill, vars) : "";
  const bgCss = fill ? hexWithOpacity(bgHex, fill.opacity ?? 1) : "";

  const stroke = node.strokes?.[0];
  const strokeHex = stroke ? resolvePaintColor(stroke, vars) : "";
  const hasStroke = Boolean(stroke && (node.strokeWeight ?? 1) > 0 && strokeHex !== "transparent");

  const classes: string[] = [];
  const styleProps: Record<string, string | number> = {};

  if (parentLayout === "NONE") {
    classes.push("absolute");
    styleProps.left = `${Math.round(node.x || 0)}px`;
    styleProps.top = `${Math.round(node.y || 0)}px`;
  }

  if (node.type === "TEXT") {
    const ts = node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 };
    if (bgHex && bgHex !== "transparent") {
      styleProps.color = bgCss;
    }
    if (node.layoutSizingHorizontal === "FILL") classes.push("w-full");
    classes.push(`text-[${ts.fontSize}px]`);
    if (ts.fontWeight >= 700) classes.push("font-bold");
    else if (ts.fontWeight === 600) classes.push("font-semibold");
    else if (ts.fontWeight === 500) classes.push("font-medium");
    if (ts.textAlign === "CENTER") classes.push("text-center");
    else if (ts.textAlign === "RIGHT") classes.push("text-right");
    classes.push("whitespace-pre-line");
    styleProps.lineHeight = `${ts.lineHeight}px`;
    if (ts.letterSpacing) styleProps.letterSpacing = `${ts.letterSpacing}px`;

    const styleAttr =
      Object.keys(styleProps).length > 0 ? ` style={${JSON.stringify(styleProps)}}` : "";
    return `${pad}<p className="${classes.join(" ")}"${styleAttr}>${escapeHtml(
      node.characters || ""
    )}</p>`;
  }

  // Sizing
  if (node.layoutSizingHorizontal === "FILL") {
    if (parentLayout === "HORIZONTAL") classes.push("flex-1 min-w-0");
    else classes.push("w-full");
  } else if (node.layoutSizingHorizontal === "HUG") {
    classes.push("w-fit");
  } else {
    classes.push(`w-[${Math.round(node.width)}px]`);
  }

  if (node.layoutSizingVertical === "FILL") {
    if (parentLayout === "VERTICAL") classes.push("flex-1 min-h-0");
    else classes.push("h-full");
  } else if (node.layoutSizingVertical === "HUG") {
    classes.push("h-fit");
  } else {
    classes.push(`h-[${Math.round(node.height)}px]`);
  }

  // Auto Layout
  const lm = node.layoutMode || "NONE";
  if (lm === "HORIZONTAL" || lm === "VERTICAL") {
    classes.push("flex", lm === "HORIZONTAL" ? "flex-row" : "flex-col");
    classes.push(mapPrimaryAlignTailwind(node.primaryAxisAlignItems));
    classes.push(mapCounterAlignTailwind(node.counterAxisAlignItems));
    if (node.itemSpacing) classes.push(`gap-[${Math.round(node.itemSpacing)}px]`);
  } else if (node.children && node.children.length > 0) {
    classes.push("relative");
  }

  // Padding
  const pt = node.paddingTop || 0;
  const pr = node.paddingRight || 0;
  const pb = node.paddingBottom || 0;
  const pl = node.paddingLeft || 0;
  if (pt === pr && pr === pb && pb === pl && pt > 0) {
    classes.push(`p-[${Math.round(pt)}px]`);
  } else {
    if (pt > 0) classes.push(`pt-[${Math.round(pt)}px]`);
    if (pr > 0) classes.push(`pr-[${Math.round(pr)}px]`);
    if (pb > 0) classes.push(`pb-[${Math.round(pb)}px]`);
    if (pl > 0) classes.push(`pl-[${Math.round(pl)}px]`);
  }

  if (node.type === "ELLIPSE") {
    classes.push("rounded-full");
  } else if ((node.cornerRadius || 0) > 0) {
    classes.push(`rounded-[${Math.round(node.cornerRadius || 0)}px]`);
  }

  if (node.clipsContent) classes.push("overflow-hidden");
  if (bgCss && bgCss !== "transparent") styleProps.backgroundColor = bgCss;
  if (hasStroke) {
    styleProps.border = `${node.strokeWeight || 1}px solid ${hexWithOpacity(strokeHex, stroke?.opacity ?? 1)}`;
  }
  const activeShadow = node.effects?.find((e) => e.visible !== false && e.type === "DROP_SHADOW");
  if (activeShadow) {
    styleProps.boxShadow = `${activeShadow.offsetX}px ${activeShadow.offsetY}px ${activeShadow.blur}px ${activeShadow.spread || 0}px ${activeShadow.color}`;
  }
  if (typeof node.opacity === "number" && node.opacity < 0.999) {
    styleProps.opacity = Number(node.opacity.toFixed(2));
  }

  const styleAttr =
    Object.keys(styleProps).length > 0 ? ` style={${JSON.stringify(styleProps)}}` : "";

  const renderedChildren = (node.children || [])
    .map((c) => renderNodeToReactJsx(c, vars, indent + 2, lm))
    .filter(Boolean);

  if (renderedChildren.length === 0) {
    return `${pad}<div className="${classes.join(" ")}"${styleAttr} />`;
  }

  return `${pad}<div className="${classes.join(" ")}"${styleAttr}>\n${renderedChildren.join("\n")}\n${pad}</div>`;
}

export function compileNodeToReactTailwind(node: DesignNode, vars: DesignVariables): string {
  const componentName =
    node.name
      .replace(/[^a-zA-Z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join("") || "GeneratedDesign";

  const jsx = renderNodeToReactJsx(node, vars, 4, "VERTICAL");
  return `import React from "react";

export function ${componentName}() {
  return (
${jsx}
  );
}
`;
}

function styleObjectToString(styles: Record<string, string | number>): string {
  return Object.entries(styles)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${v}`)
    .join("; ");
}

function renderNodeToHtml(
  node: DesignNode,
  vars: DesignVariables,
  indent = 4,
  parentLayout: "NONE" | "HORIZONTAL" | "VERTICAL" = "VERTICAL"
): string {
  if (node.visible === false) return "";
  const pad = " ".repeat(indent);

  const fill = node.fills?.[0];
  const bgHex = fill ? resolvePaintColor(fill, vars) : "";
  const bgCss = fill ? hexWithOpacity(bgHex, fill.opacity ?? 1) : "";
  const stroke = node.strokes?.[0];
  const strokeHex = stroke ? resolvePaintColor(stroke, vars) : "";
  const hasStroke = Boolean(stroke && (node.strokeWeight ?? 1) > 0 && strokeHex !== "transparent");

  const styles: Record<string, string | number> = {
    "box-sizing": "border-box",
  };
  if (parentLayout === "NONE") {
    styles.position = "absolute";
    styles.left = `${Math.round(node.x || 0)}px`;
    styles.top = `${Math.round(node.y || 0)}px`;
  }

  if (node.type === "TEXT") {
    const ts = node.textStyle || { fontSize: 14, fontWeight: 400, lineHeight: 20 };
    styles.margin = "0";
    if (bgCss && bgCss !== "transparent") styles.color = bgCss;
    styles["font-family"] = `'${ts.fontFamily || vars.fontBody}', system-ui, sans-serif`;
    styles["font-size"] = `${ts.fontSize}px`;
    styles["font-weight"] = ts.fontWeight;
    styles["line-height"] = `${ts.lineHeight}px`;
    styles["white-space"] = "pre-line";
    if (ts.letterSpacing) styles["letter-spacing"] = `${ts.letterSpacing}px`;
    if (ts.textAlign) styles["text-align"] = ts.textAlign.toLowerCase();
    if (node.layoutSizingHorizontal === "FILL") styles.width = "100%";
    return `${pad}<p style="${styleObjectToString(styles)}">${escapeHtml(node.characters || "")}</p>`;
  }

  if (node.layoutSizingHorizontal === "FILL") {
    if (parentLayout === "HORIZONTAL") {
      styles.flex = "1 1 0%";
      styles["min-width"] = "0";
    } else {
      styles.width = "100%";
    }
  } else if (node.layoutSizingHorizontal === "HUG") {
    styles.width = "fit-content";
  } else {
    styles.width = `${Math.round(node.width)}px`;
  }

  if (node.layoutSizingVertical === "FILL") {
    if (parentLayout === "VERTICAL") {
      styles.flex = "1 1 0%";
      styles["min-height"] = "0";
    } else {
      styles.height = "100%";
    }
  } else if (node.layoutSizingVertical === "HUG") {
    styles.height = "fit-content";
  } else {
    styles.height = `${Math.round(node.height)}px`;
  }

  const lm = node.layoutMode || "NONE";
  if (lm === "HORIZONTAL" || lm === "VERTICAL") {
    styles.display = "flex";
    styles["flex-direction"] = lm === "HORIZONTAL" ? "row" : "column";
    styles["justify-content"] = mapPrimaryAlignCss(node.primaryAxisAlignItems);
    styles["align-items"] = mapCounterAlignCss(node.counterAxisAlignItems);
    if (node.itemSpacing) styles.gap = `${Math.round(node.itemSpacing)}px`;
  } else if (node.children && node.children.length > 0) {
    styles.position = styles.position || "relative";
  }

  if (node.paddingTop || node.paddingRight || node.paddingBottom || node.paddingLeft) {
    styles.padding = `${Math.round(node.paddingTop || 0)}px ${Math.round(node.paddingRight || 0)}px ${Math.round(node.paddingBottom || 0)}px ${Math.round(node.paddingLeft || 0)}px`;
  }

  if (node.type === "ELLIPSE") styles["border-radius"] = "9999px";
  else if (node.cornerRadius) styles["border-radius"] = `${Math.round(node.cornerRadius)}px`;
  if (node.clipsContent) styles.overflow = "hidden";
  if (bgCss && bgCss !== "transparent") styles["background-color"] = bgCss;
  if (hasStroke) {
    styles.border = `${node.strokeWeight || 1}px solid ${hexWithOpacity(strokeHex, stroke?.opacity ?? 1)}`;
  }
  const shadow = node.effects?.find((e) => e.visible !== false && e.type === "DROP_SHADOW");
  if (shadow) {
    styles["box-shadow"] = `${shadow.offsetX}px ${shadow.offsetY}px ${shadow.blur}px ${shadow.spread || 0}px ${shadow.color}`;
  }
  if (typeof node.opacity === "number" && node.opacity < 0.999) {
    styles.opacity = Number(node.opacity.toFixed(2));
  }

  const kids = (node.children || [])
    .map((c) => renderNodeToHtml(c, vars, indent + 2, lm))
    .filter(Boolean);

  if (kids.length === 0) {
    return `${pad}<div style="${styleObjectToString(styles)}"></div>`;
  }
  return `${pad}<div style="${styleObjectToString(styles)}">\n${kids.join("\n")}\n${pad}</div>`;
}

export function compileNodeToHtmlCss(node: DesignNode, vars: DesignVariables, title = "Figma Export"): string {
  const body = renderNodeToHtml(node, vars, 4, "VERTICAL");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&family=Plus+Jakarta+Sans:wght@400;600;700;800&family=Public+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    body { margin: 0; padding: 32px; background: #e5e7eb; display: flex; justify-content: center; font-family: 'Public Sans', system-ui, sans-serif; }
  </style>
</head>
<body>
${body}
</body>
</html>
`;
}
