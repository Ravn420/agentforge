export interface Agent {
  id: string;
  name: string;
  emoji: string;
  role: string;
  goal: string;
  skill: string;
  tags: string[];
}

export interface CrewPreset {
  id: string;
  label: string;
  ids: string[];
}

export const AGENTS: Agent[] = [
  { id: "atlas", name: "Atlas", emoji: "🧭", role: "Planner", goal: "Break any task into a crisp, sequenced spec", skill: "scope · sequence · estimate", tags: ["plan", "feature"] },
  { id: "scout", name: "Scout", emoji: "🔭", role: "Researcher", goal: "Find and verify every relevant source", skill: "search · cite · cross-check", tags: ["research", "docs"] },
  { id: "nova", name: "Nova", emoji: "🏛️", role: "Architect", goal: "Design systems that scale cleanly", skill: "diagram · api-design · tradeoffs", tags: ["design", "feature"] },
  { id: "pixel", name: "Pixel", emoji: "🎨", role: "Frontend Dev", goal: "Ship polished, responsive UI", skill: "react · css · a11y", tags: ["frontend", "feature"] },
  { id: "bolt", name: "Bolt", emoji: "⚡", role: "Backend Dev", goal: "Build fast, reliable services", skill: "api · db · caching", tags: ["backend", "feature"] },
  { id: "forge", name: "Forge", emoji: "🔥", role: "Refactorer", goal: "Make existing code faster and cleaner", skill: "profile · dedupe · optimize", tags: ["perf", "audit"] },
  { id: "probe", name: "Probe", emoji: "🧪", role: "QA Engineer", goal: "Catch bugs before users do", skill: "test · fuzz · reproduce", tags: ["test", "bughunt"] },
  { id: "sentry", name: "Sentry", emoji: "🚨", role: "Security Analyst", goal: "Find and close every vulnerability", skill: "audit · threat-model · patch", tags: ["security", "audit", "bughunt"] },
  { id: "terra", name: "Terra", emoji: "🏗️", role: "DevOps Engineer", goal: "Automate build, ship, and scale", skill: "ci-cd · docker · infra", tags: ["devops", "feature"] },
  { id: "vega", name: "Vega", emoji: "📊", role: "Data Analyst", goal: "Turn raw data into decisions", skill: "query · visualize · interpret", tags: ["data", "research", "audit"] },
  { id: "scribe", name: "Scribe", emoji: "📜", role: "Writer", goal: "Turn findings into crisp reports", skill: "synth · format · cite", tags: ["docs", "research"] },
  { id: "warden", name: "Warden", emoji: "🛡️", role: "Reviewer", goal: "QA, safety, and ship-blocking checks", skill: "audit · approve · block", tags: ["review", "bughunt", "audit"] },
  { id: "iris", name: "Iris", emoji: "🎯", role: "Query Architect", goal: "Decompose the question into sharp, answerable sub-questions", skill: "decompose · scope · rank", tags: ["deepresearch"] },
  { id: "tracer", name: "Tracer", emoji: "🕸️", role: "Source Hunter", goal: "Cast a wide net across providers, then read the best sources deep", skill: "search · crawl · retrieve", tags: ["deepresearch"] },
  { id: "sift", name: "Sift", emoji: "⚖️", role: "Evidence Weigher", goal: "Score every claim by source strength and recency", skill: "cross-check · score · flag", tags: ["deepresearch"] },
  { id: "verify", name: "Verify", emoji: "✅", role: "Fact Checker", goal: "No claim ships without a corroborating source", skill: "corroborate · debunk · cite", tags: ["deepresearch"] },
  { id: "synth", name: "Synth", emoji: "🧠", role: "Synthesist", goal: "Merge verified findings into one coherent, cited report", skill: "synthesize · structure · draft", tags: ["deepresearch"] },
  { id: "mosaic", name: "Mosaic", emoji: "🧩", role: "Question Mapper", goal: "Chart how each sub-question connects to the next", skill: "map · relate · order", tags: ["deepresearch"] },
  { id: "radar", name: "Radar", emoji: "📡", role: "Provider Scout", goal: "Pick the right search providers per sub-question", skill: "route · tune · fan-out", tags: ["deepresearch"] },
  { id: "digger", name: "Digger", emoji: "📖", role: "Deep Reader", goal: "Read the best sources end to end, not just snippets", skill: "crawl · parse · bookmark", tags: ["deepresearch"] },
  { id: "prism", name: "Prism", emoji: "💠", role: "Extractor", goal: "Split documents into quotable, citable evidence", skill: "segment · quote · tag", tags: ["deepresearch"] },
  { id: "clash", name: "Clash", emoji: "⚡", role: "Contradiction Hunter", goal: "Surface claims that disagree — and why", skill: "diff · debate · flag", tags: ["deepresearch"] },
  { id: "beacon", name: "Beacon", emoji: "🚨", role: "Gap Detector", goal: "Flag what nobody has answered yet", skill: "probe · list · expose", tags: ["deepresearch"] },
  { id: "stitch", name: "Stitch", emoji: "🧵", role: "Report Assembler", goal: "Stitch sections, citations, and figures into one artifact", skill: "compose · layout · polish", tags: ["deepresearch"] },
  { id: "spark", name: "Spark", emoji: "💡", role: "Idea Machine", goal: "Generate volume and variety, defer all judgment", skill: "diverge · combine · recombine", tags: ["brainstorm"] },
  { id: "lens", name: "Lens", emoji: "🔮", role: "Lateral Thinker", goal: "Import winning patterns from other domains", skill: "analogy · reframe · import", tags: ["brainstorm"] },
  { id: "devil", name: "Devil", emoji: "😈", role: "Devil's Advocate", goal: "Stress-test every idea and kill the weak ones early", skill: "challenge · poke · kill", tags: ["brainstorm"] },
  { id: "judge", name: "Judge", emoji: "🏛️", role: "Idea Judge", goal: "Score surviving ideas against the goal and constraints", skill: "criteria · score · rank", tags: ["brainstorm"] },
  { id: "quill", name: "Quill", emoji: "✍️", role: "Narrator", goal: "Distill the room into one thesis and an idea board", skill: "synthesize · capture · frame", tags: ["brainstorm"] },
  { id: "cipher", name: "Cipher", emoji: "🛡️", role: "Binary Auditor", goal: "Inventory native libraries and exported JNI methods", skill: "elf · jni · symbols", tags: ["apk", "audit"] },
  { id: "spectre", name: "Spectre", emoji: "🔬", role: "Traffic Reviewer", goal: "List API hosts already present in the package", skill: "endpoints · headers · log", tags: ["apk", "audit"] },
  { id: "phantom", name: "Phantom", emoji: "🕵️", role: "Surface Mapper", goal: "List exported components and permission gaps", skill: "manifest · components · permissions", tags: ["apk", "audit"] },
  { id: "nexus", name: "Nexus", emoji: "💎", role: "Billing Reviewer", goal: "Locate purchase and license checks without changing them", skill: "billing · manifest · review", tags: ["apk", "audit"] },
  { id: "vector", name: "Vector", emoji: "🤖", role: "Device Lab", goal: "Check the ADB bridge and connected devices", skill: "adb · logcat · devices", tags: ["apk", "audit"] },
  { id: "dexscout", name: "DexScout", emoji: "🔍", role: "Disassembler", goal: "Extract and disassemble Dalvik bytecode and resources", skill: "smali · baksmali · dex · xml", tags: ["apk", "disassemble"] },
  { id: "flowseeker", name: "FlowSeeker", emoji: "🌊", role: "Analyst", goal: "Audit manifest and analyze control flow for vulnerabilities", skill: "audit · flow · manifest · logic", tags: ["apk", "analyze"] },
  { id: "bytesmith", name: "ByteSmith", emoji: "🛠️", role: "Editor", goal: "Patch smali code and modify app resources", skill: "patch · inject · edit · assets", tags: ["apk", "edit"] },
  { id: "apkforge", name: "ApkForge", emoji: "📦", role: "Reassembler", goal: "Rebuild, zipalign, and sign the modified APK", skill: "rebuild · sign · align · v3-sign", tags: ["apk", "reassemble"] },
];

export const CREW_PRESETS: CrewPreset[] = [
  { id: "research", label: "🔬 Deep Research", ids: ["iris", "mosaic", "tracer", "radar", "digger", "prism", "sift", "verify", "clash", "beacon", "synth", "stitch"] },
  { id: "brainstorm", label: "💬 Brainstorm", ids: ["spark", "lens", "devil", "judge", "quill"] },
  { id: "feature", label: "🏗️ Feature Build", ids: ["atlas", "nova", "pixel", "bolt", "probe", "warden"] },
  { id: "bughunt", label: "🐞 Bug Hunt", ids: ["probe", "sentry", "forge", "warden"] },
  { id: "audit", label: "🔍 Code Audit", ids: ["sentry", "vega", "forge", "warden"] },
  { id: "docs", label: "📝 Docs Sprint", ids: ["scout", "scribe", "warden"] },
  { id: "blackhat", label: "🔍 Security Review", ids: ["cipher", "spectre", "phantom", "nexus", "vector"] },
  { id: "apk", label: "📱 APK Engineering", ids: ["dexscout", "flowseeker", "bytesmith", "apkforge", "warden"] },
];

export const byId = (id: string): Agent | undefined => AGENTS.find((a) => a.id === id);

export const buildCrewFor = (presetId: string): Agent[] => {
  const preset = CREW_PRESETS.find((p) => p.id === presetId) || CREW_PRESETS[0];
  return preset.ids.map(byId).filter((a): a is Agent => Boolean(a));
};
