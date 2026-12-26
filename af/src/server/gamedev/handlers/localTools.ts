import { parseJsonObject } from "../security";

/* ========== 1. LDtk & Tiled Map Validator ========== */
export function validateTileMapJson(rawJson: unknown): Record<string, unknown> {
  const doc = parseJsonObject(rawJson, "Map JSON");

  // Detect LDtk
  if (Array.isArray(doc.levels) && ("jsonVersion" in doc || "__header__" in doc)) {
    const levels = doc.levels as Array<Record<string, unknown>>;
    const defs = (doc.defs || {}) as Record<string, unknown>;
    const tilesets = Array.isArray(defs.tilesets) ? defs.tilesets : [];
    const entitiesDef = Array.isArray(defs.entities) ? defs.entities : [];
    const warnings: string[] = [];
    const levelSummaries = levels.map((lvl) => {
      const layers = Array.isArray(lvl.layerInstances) ? (lvl.layerInstances as Array<Record<string, unknown>>) : [];
      let entityCount = 0;
      let intGridNonZero = 0;
      for (const l of layers) {
        if (Array.isArray(l.entityInstances)) entityCount += l.entityInstances.length;
        if (Array.isArray(l.intGridCsv)) {
          for (const v of l.intGridCsv) if (Number(v) > 0) intGridNonZero++;
        }
      }
      const w = Number(lvl.pxWid || 0);
      const h = Number(lvl.pxHei || 0);
      if (w <= 0 || h <= 0) warnings.push(`Level "${String(lvl.identifier || "unnamed")}" has zero width or height.`);
      return {
        identifier: lvl.identifier || "unnamed",
        widthPx: w,
        heightPx: h,
        layers: layers.length,
        entities: entityCount,
        solidIntGridCells: intGridNonZero,
      };
    });
    if (tilesets.length === 0) warnings.push("No tileset definitions found in defs.tilesets.");
    return {
      format: "LDtk",
      jsonVersion: doc.jsonVersion || "unknown",
      levelCount: levels.length,
      tilesetCount: tilesets.length,
      entityDefCount: entitiesDef.length,
      levels: levelSummaries,
      warnings,
      valid: warnings.length === 0,
    };
  }

  // Detect Tiled JSON
  if (Array.isArray(doc.layers) && ("tilewidth" in doc || "width" in doc)) {
    const layers = doc.layers as Array<Record<string, unknown>>;
    const tilesets = Array.isArray(doc.tilesets) ? (doc.tilesets as Array<Record<string, unknown>>) : [];
    const width = Number(doc.width || 0);
    const height = Number(doc.height || 0);
    const tilewidth = Number(doc.tilewidth || 0);
    const tileheight = Number(doc.tileheight || 0);
    const warnings: string[] = [];
    const layerSummaries = layers.map((l) => {
      const lType = String(l.type || "unknown");
      const objCount = Array.isArray(l.objects) ? l.objects.length : 0;
      const dataLen = Array.isArray(l.data) ? l.data.length : 0;
      if (lType === "tilelayer" && width > 0 && height > 0 && dataLen > 0 && dataLen !== width * height) {
        warnings.push(`Layer "${String(l.name || "unnamed")}" data length (${dataLen}) != width*height (${width * height}).`);
      }
      return { name: l.name || "unnamed", type: lType, visible: l.visible !== false, objects: objCount, tiles: dataLen };
    });
    if (tilesets.length === 0) warnings.push("No tilesets referenced in this Tiled map.");
    if (width <= 0 || height <= 0) warnings.push("Map width/height must be positive.");
    return {
      format: "Tiled JSON",
      orientation: doc.orientation || "orthogonal",
      mapSizeTiles: { width, height },
      tileSizePx: { tilewidth, tileheight },
      pixelBounds: { width: width * tilewidth, height: height * tileheight },
      tilesetCount: tilesets.length,
      layers: layerSummaries,
      warnings,
      valid: warnings.length === 0,
    };
  }

  throw new Error("Unrecognized map format. Paste an LDtk (.ldtk JSON) or Tiled (.json) map object.");
}

/* ========== 2. Ink & Twine Narrative Graph Validator ========== */
export function analyzeNarrativeScript(rawText: string, formatHint = "auto"): Record<string, unknown> {
  const text = String(rawText || "").trim();
  if (!text) throw new Error("Paste Ink or Twee/Twine script content to analyze.");

  const isTwee = formatHint === "twee" || (formatHint === "auto" && /^::\s+\S+/m.test(text));
  if (isTwee) {
    const blocks = text.split(/^::\s+/m).filter((b) => b.trim());
    const passages: Array<{ name: string; body: string; links: string[]; words: number }> = [];
    const names = new Set<string>();
    for (const blk of blocks) {
      const nl = blk.indexOf("\n");
      const header = (nl === -1 ? blk : blk.slice(0, nl)).trim();
      const name = header.split(/\s*[\[{]/)[0].trim();
      const body = nl === -1 ? "" : blk.slice(nl + 1).trim();
      if (!name || name === "StoryTitle" || name === "StoryData") continue;
      names.add(name);
      const links: string[] = [];
      const linkRe = /\[\[([^\]]+)\]\]/g;
      let m: RegExpExecArray | null;
      while ((m = linkRe.exec(body))) {
        const inner = m[1];
        const target = inner.includes("->")
          ? inner.split("->").pop()!.trim()
          : inner.includes("|")
          ? inner.split("|").pop()!.trim()
          : inner.trim();
        if (target) links.push(target);
      }
      const words = body.replace(/\[\[[^\]]+\]\]/g, "").split(/\s+/).filter(Boolean).length;
      passages.push({ name, body, links, words });
    }
    const referenced = new Set<string>();
    const brokenLinks: Array<{ from: string; to: string }> = [];
    const deadEnds: string[] = [];
    for (const p of passages) {
      if (p.links.length === 0) deadEnds.push(p.name);
      for (const l of p.links) {
        referenced.add(l);
        if (!names.has(l)) brokenLinks.push({ from: p.name, to: l });
      }
    }
    const entry = passages[0]?.name;
    const orphans = passages.filter((p) => p.name !== entry && !referenced.has(p.name)).map((p) => p.name);
    const totalWords = passages.reduce((sum, p) => sum + p.words, 0);
    const stringTable = passages.map((p, idx) => ({
      id: `passage_${idx + 1}_${p.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      key: p.name,
      sourceText: p.body.replace(/\[\[[^\]]+\]\]/g, "").trim().slice(0, 500),
    }));
    return {
      format: "Twine / Twee",
      passages: passages.length,
      totalWords,
      estimatedVoMinutes: Number((totalWords / 145).toFixed(2)),
      brokenLinks,
      orphans,
      deadEnds,
      healthy: brokenLinks.length === 0,
      localizationStringTable: stringTable.slice(0, 100),
    };
  }

  // Ink script parser
  const lines = text.split(/\r?\n/);
  const knots = new Set<string>();
  const diverts: Array<{ line: number; target: string }> = [];
  const variables: string[] = [];
  const stringTable: Array<{ id: string; text: string }> = [];
  let choiceCount = 0;
  let totalWords = 0;

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("//")) return;
    const knotMatch = line.match(/^={2,}\s*([a-zA-Z0-9_]+)\s*=*$/);
    if (knotMatch) {
      knots.add(knotMatch[1]);
      return;
    }
    const varMatch = line.match(/^VAR\s+([a-zA-Z0-9_]+)\s*=/);
    if (varMatch) {
      variables.push(varMatch[1]);
      return;
    }
    if (/^[+*]+\s*/.test(line)) choiceCount++;
    const divRe = /->\s*([a-zA-Z0-9_]+)/g;
    let dm: RegExpExecArray | null;
    while ((dm = divRe.exec(line))) {
      const target = dm[1];
      if (!["END", "DONE"].includes(target)) diverts.push({ line: idx + 1, target });
    }
    const cleanDialogue = line.replace(/^[+*#\-\s]+/, "").replace(/->\s*[a-zA-Z0-9_]+/g, "").replace(/\[|\]/g, "").trim();
    if (cleanDialogue && !cleanDialogue.startsWith("~") && !cleanDialogue.startsWith("EXTERNAL")) {
      totalWords += cleanDialogue.split(/\s+/).filter(Boolean).length;
      if (stringTable.length < 100) {
        stringTable.push({ id: `ink_l${idx + 1}`, text: cleanDialogue.slice(0, 300) });
      }
    }
  });

  const brokenDiverts = diverts.filter((d) => !knots.has(d.target));
  return {
    format: "Ink",
    knots: Array.from(knots),
    knotCount: knots.size,
    choiceCount,
    variables,
    totalWords,
    estimatedVoMinutes: Number((totalWords / 145).toFixed(2)),
    brokenDiverts,
    healthy: brokenDiverts.length === 0,
    localizationStringTable: stringTable,
  };
}

/* ========== 3. Spine / Rive Skeleton JSON Validator ========== */
export function validateSkeletonJson(rawJson: unknown): Record<string, unknown> {
  const doc = parseJsonObject(rawJson, "Skeleton JSON");
  const bones = Array.isArray(doc.bones) ? (doc.bones as Array<Record<string, unknown>>) : [];
  const slots = Array.isArray(doc.slots) ? (doc.slots as Array<Record<string, unknown>>) : [];
  const skins = Array.isArray(doc.skins)
    ? doc.skins
    : doc.skins && typeof doc.skins === "object"
    ? Object.keys(doc.skins as Record<string, unknown>)
    : [];
  const animations =
    doc.animations && typeof doc.animations === "object" && !Array.isArray(doc.animations)
      ? (doc.animations as Record<string, unknown>)
      : {};
  const events =
    doc.events && typeof doc.events === "object" && !Array.isArray(doc.events)
      ? Object.keys(doc.events as Record<string, unknown>)
      : [];

  if (bones.length === 0 && slots.length === 0 && Object.keys(animations).length === 0) {
    throw new Error("Expected a Spine skeleton JSON containing bones, slots, and animations.");
  }

  const boneNames = new Set(bones.map((b) => String(b.name || "")).filter(Boolean));
  const warnings: string[] = [];
  for (const b of bones) {
    if (b.parent && !boneNames.has(String(b.parent))) {
      warnings.push(`Bone "${String(b.name)}" references missing parent "${String(b.parent)}".`);
    }
  }
  for (const s of slots) {
    if (s.bone && !boneNames.has(String(s.bone))) {
      warnings.push(`Slot "${String(s.name)}" references missing bone "${String(s.bone)}".`);
    }
  }
  const animationNames = Object.keys(animations);
  const meta = (doc.skeleton || {}) as Record<string, unknown>;
  return {
    format: "Spine Skeleton JSON",
    spineVersion: meta.spine || "unknown",
    dimensions: { width: meta.width || 0, height: meta.height || 0 },
    boneCount: bones.length,
    slotCount: slots.length,
    skinCount: skins.length,
    animationNames,
    eventNames: events,
    warnings,
    valid: warnings.length === 0,
  };
}

/* ========== 4. Deterministic Economy Balance Simulator (Machinations-style) ========== */
export function simulateEconomyBalance(args: Record<string, unknown>): Record<string, unknown> {
  const days = Math.max(1, Math.min(365, Number(args.days || 30) || 30));
  const startingBalance = Math.max(0, Number(args.startingBalance ?? 100) || 0);
  const dailyFaucet = Math.max(0, Number(args.dailyFaucet ?? 120) || 0);
  const dailySink = Math.max(0, Number(args.dailySink ?? 95) || 0);
  const inflationPerDayPct = Math.max(-50, Math.min(50, Number(args.inflationPerDayPct ?? 0) || 0));
  const currencyName = String(args.currencyName || "Gold").trim().slice(0, 40) || "Gold";

  let balance = startingBalance;
  let totalEarned = 0;
  let totalSpent = 0;
  let depletedOnDay: number | null = null;
  const series: Array<{ day: number; faucet: number; sink: number; net: number; balance: number }> = [];

  for (let d = 1; d <= days; d++) {
    const mult = Math.pow(1 + inflationPerDayPct / 100, d - 1);
    const faucet = Number((dailyFaucet * mult).toFixed(2));
    const sink = Number(dailySink.toFixed(2));
    const net = Number((faucet - sink).toFixed(2));
    balance = Number((balance + net).toFixed(2));
    if (balance <= 0 && depletedOnDay === null) depletedOnDay = d;
    if (balance < 0) balance = 0;
    totalEarned += faucet;
    totalSpent += sink;
    if (d === 1 || d % Math.max(1, Math.floor(days / 10)) === 0 || d === days) {
      series.push({ day: d, faucet, sink, net, balance });
    }
  }

  const sinkSourceRatio = totalEarned > 0 ? Number((totalSpent / totalEarned).toFixed(3)) : 0;
  let diagnosis = "Balanced (healthy faucet-to-sink tension).";
  if (depletedOnDay !== null) {
    diagnosis = `Deflation / Starvation: balance hits 0 on Day ${depletedOnDay}. Increase faucets or lower sink cost.`;
  } else if (sinkSourceRatio < 0.7) {
    diagnosis = "Inflation risk: players accumulate unspent currency rapidly. Add recurring sinks or cosmetic drains.";
  } else if (sinkSourceRatio > 1.05) {
    diagnosis = "Tight economy: sinks exceed faucets; monitor progression friction closely.";
  }

  return {
    currencyName,
    days,
    startingBalance,
    endingBalance: balance,
    totalEarned: Number(totalEarned.toFixed(2)),
    totalSpent: Number(totalSpent.toFixed(2)),
    sinkSourceRatio,
    depletedOnDay,
    diagnosis,
    checkpoints: series,
  };
}

/* ========== 5. GameCI Workflow YAML Generator ========== */
export function generateGameCiWorkflow(args: Record<string, unknown>): Record<string, unknown> {
  const engine = String(args.engine || "unity").toLowerCase();
  const platform = String(args.platform || "WebGL").trim();
  const includeTests = String(args.includeTests ?? "true") !== "false";
  const branch = String(args.branch || "main").replace(/[^a-zA-Z0-9._/-]/g, "") || "main";

  if (engine === "godot") {
    const yaml = `name: Godot CI (${platform})
on:
  push:
    branches: [${branch}]
  pull_request:
jobs:
  export:
    runs-on: ubuntu-latest
    container:
      image: barichello/godot-ci:4.4
    steps:
      - uses: actions/checkout@v4
      - name: Export ${platform}
        run: |
          mkdir -p build/${platform.toLowerCase()}
          godot --headless --export-release "${platform}" build/${platform.toLowerCase()}/game
      - uses: actions/upload-artifact@v4
        with:
          name: godot-${platform.toLowerCase()}
          path: build/${platform.toLowerCase()}
`;
    return { engine: "godot", platform, filename: ".github/workflows/godot-ci.yml", yaml };
  }

  const testJob = includeTests
    ? `  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: game-ci/unity-test-runner@v4
        env:
          UNITY_LICENSE: \${{ secrets.UNITY_LICENSE }}
        with:
          testMode: all
          githubToken: \${{ secrets.GITHUB_TOKEN }}
`
    : "";

  const yaml = `name: Unity GameCI (${platform})
on:
  push:
    branches: [${branch}]
  pull_request:
jobs:
${testJob}  build:
    ${includeTests ? "needs: test\n    " : ""}runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          lfs: true
      - uses: game-ci/unity-builder@v4
        env:
          UNITY_LICENSE: \${{ secrets.UNITY_LICENSE }}
        with:
          targetPlatform: ${platform}
          buildsPath: build
      - uses: actions/upload-artifact@v4
        with:
          name: unity-${platform.toLowerCase()}
          path: build/${platform}
`;
  return { engine: "unity", platform, filename: ".github/workflows/unity-gameci.yml", yaml };
}

/* ========== 6. Suno / Udio Audio Cue & Seamless Loop FFmpeg Planner ========== */
export function buildAudioLoopPlan(args: Record<string, unknown>): Record<string, unknown> {
  const inputFile = String(args.inputFile || "theme.wav").replace(/[^a-zA-Z0-9._-]/g, "_") || "theme.wav";
  const outputFile = String(args.outputFile || "theme_loop.ogg").replace(/[^a-zA-Z0-9._-]/g, "_") || "theme_loop.ogg";
  const crossfadeSec = Math.max(0.25, Math.min(8, Number(args.crossfadeSec || 2) || 2));
  const targetLufs = Math.max(-24, Math.min(-9, Number(args.targetLufs || -14) || -14));

  return {
    inputFile,
    outputFile,
    crossfadeSec,
    targetLufs,
    normalizeAndConvert: `ffmpeg -i "${inputFile}" -af "loudnorm=I=${targetLufs}:TP=-1.5:LRA=11" -c:a libvorbis -q:a 5 "${outputFile}"`,
    seamlessCrossfade: `ffmpeg -i "${inputFile}" -filter_complex "[0:a]asplit=2[a][b];[a]atrim=start=${crossfadeSec},asetpts=PTS-STARTPTS[main];[b]atrim=end=${crossfadeSec},asetpts=PTS-STARTPTS[tail];[main][tail]acrossfade=d=${crossfadeSec}:c1=tri:c2=tri,loudnorm=I=${targetLufs}:TP=-1.5:LRA=11[out]" -map "[out]" "${outputFile}"`,
    licensingNote:
      "Confirm active paid commercial rights on Suno or Udio before shipping tracks in commercial builds; verify loop points inside FMOD, Wwise, or your engine audio importer.",
  };
}
