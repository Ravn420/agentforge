import type { AttachedFile } from "../FilePicker";

export const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

export function formatTextWithAttachments(text: string, files: AttachedFile[]): string {
  if (!files || files.length === 0) return text;
  const fileCtx = files
    .map((f) => {
      if (f.type === "image" && f.dataUrl) {
        return `[Attached Image: ${f.name} (${f.size || "Local Upload"})]\nData URL: ${f.dataUrl.slice(0, 120)}...`;
      }
      if (f.type === "apk" || f.type === "binary" || f.type === "archive") {
        return `[Attached Binary/Package: ${f.name} (${f.size || "Local Grabber"}) - Source: ${f.source || "Local"}]\n${f.content || "(Binary Header Inspected & Persisted)"}`;
      }
      return `[Attached File: ${f.name} (${f.source || f.type})]\n\`\`\`\n${f.content || "(No text content)"}\n\`\`\``;
    })
    .join("\n\n");
  return text ? `${fileCtx}\n\nPrompt: ${text}` : fileCtx;
}
