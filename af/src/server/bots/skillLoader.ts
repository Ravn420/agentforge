import fs from "fs";
import path from "path";
import { AF_ROOT, sanitizeIdentifier } from "./botStore";
import type { BotPlatform, BotSkillManifest } from "../../shared/botTypes";

export const SKILLS_DIR = path.join(AF_ROOT, "skills");

const VALID_PLATFORMS: BotPlatform[] = ["web", "mcp", "cli", "routines", "group_chat"];

function parseFrontmatter(raw: string): {
  meta: Record<string, string>;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { meta: {}, body: normalized.trim() };
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return { meta: {}, body: normalized.trim() };
  }
  const header = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5).trim();
  const meta: Record<string, string> = {};
  for (const line of header.split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key) meta[key] = val;
  }
  return { meta, body };
}

function parseList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parsePlatforms(raw: string | undefined): BotPlatform[] {
  const list = parseList(raw).map((p) => p.toLowerCase());
  const valid = list.filter((p): p is BotPlatform =>
    (VALID_PLATFORMS as string[]).includes(p)
  );
  return valid.length > 0 ? valid : ["web", "mcp", "group_chat"];
}

export function loadSkillsList(platform?: BotPlatform): BotSkillManifest[] {
  if (!fs.existsSync(SKILLS_DIR)) {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });
    return [];
  }
  const out: BotSkillManifest[] = [];
  for (const entry of fs.readdirSync(SKILLS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const safeId = sanitizeIdentifier(entry.name);
    if (!safeId) continue;
    const skillMdPath = path.resolve(SKILLS_DIR, entry.name, "SKILL.md");
    if (!skillMdPath.startsWith(SKILLS_DIR + path.sep)) continue;
    if (!fs.existsSync(skillMdPath)) continue;
    try {
      const stat = fs.statSync(skillMdPath);
      const raw = fs.readFileSync(skillMdPath, "utf8");
      const { meta, body } = parseFrontmatter(raw);
      const platforms = parsePlatforms(meta.platforms);
      if (platform && !platforms.includes(platform)) continue;
      out.push({
        id: safeId,
        name: meta.name || safeId,
        description: meta.description || "Agent skill plugin",
        version: meta.version || "1.0.0",
        platforms,
        tools: parseList(meta.tools),
        body,
        sourcePath: `skills/${entry.name}/SKILL.md`,
        updatedAt: stat.mtime.toISOString(),
      });
    } catch {
      // Skip malformed skill manifest
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function getSkillById(skillId: string): BotSkillManifest | null {
  const clean = sanitizeIdentifier(skillId);
  if (!clean) return null;
  return loadSkillsList().find((s) => s.id === clean) || null;
}

export function saveSkillManifest(input: {
  id: string;
  name: string;
  description: string;
  version?: string;
  platforms?: BotPlatform[];
  tools?: string[];
  body: string;
}): BotSkillManifest {
  const safeId = sanitizeIdentifier(input.id || input.name, 48);
  if (!safeId) throw new Error("Skill ID must contain letters or numbers.");
  const targetDir = path.resolve(SKILLS_DIR, safeId);
  if (!targetDir.startsWith(SKILLS_DIR + path.sep)) {
    throw new Error("Skill directory escapes skills root.");
  }
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const name = String(input.name || safeId).trim().slice(0, 80);
  const description = String(input.description || "Custom AgentForge skill").trim().slice(0, 300);
  const version = String(input.version || "1.0.0").trim().slice(0, 24);
  const platforms = (input.platforms && input.platforms.length > 0
    ? input.platforms
    : ["web", "mcp", "group_chat"]
  ).filter((p): p is BotPlatform => (VALID_PLATFORMS as string[]).includes(p));
  const tools = Array.isArray(input.tools)
    ? input.tools.map((t) => sanitizeIdentifier(t, 48)).filter(Boolean)
    : [];
  const body = String(input.body || "").trim().slice(0, 8000);

  const md = [
    "---",
    `name: ${name.replace(/[\r\n]+/g, " ")}`,
    `description: ${description.replace(/[\r\n]+/g, " ")}`,
    `version: ${version.replace(/[\r\n]+/g, " ")}`,
    `platforms: ${platforms.join(", ")}`,
    `tools: ${tools.join(", ")}`,
    "---",
    body,
    "",
  ].join("\n");

  const skillFile = path.join(targetDir, "SKILL.md");
  fs.writeFileSync(skillFile, md, "utf8");
  const saved = getSkillById(safeId);
  if (!saved) throw new Error("Failed to reload saved skill.");
  return saved;
}

export function deleteSkillManifest(skillId: string): boolean {
  const safeId = sanitizeIdentifier(skillId, 48);
  if (!safeId) return false;
  const targetDir = path.resolve(SKILLS_DIR, safeId);
  if (!targetDir.startsWith(SKILLS_DIR + path.sep) || !fs.existsSync(targetDir)) {
    return false;
  }
  fs.rmSync(targetDir, { recursive: true, force: true });
  return true;
}
