import React, { useState, useEffect, useRef, useMemo } from "react";
import api from "./api";
import { FilePicker, AttachedFilePills, AttachedFile } from "./FilePicker";
import { ResearchSynapse } from "./ResearchSynapse";

export interface DeepResearchViewProps {
  initialQuery?: string;
  selectedModel?: string;
  onSelectModel?: (modelId: string) => void;
  onBack: () => void;
  onSendToBrainstorm?: (topic: string) => void;
  onDelegateToCrew?: (goal: string) => void;
  notify?: (msg: string) => void;
}

interface ResearchSourceItem {
  title: string;
  url: string;
  snippet?: string;
  summary?: string;
  relevance?: number;
  domain?: string;
  provider?: string;
  publishedDate?: string;
  source_tier?: "primary" | "academic" | "reference" | "community" | "web";
  read_full_page?: boolean;
}

interface ResearchFindingItem {
  topic: string;
  claim: string;
  source_title: string;
  source_url: string;
  confidence: number;
  type: "verified" | "contrasting" | "statistic" | "emerging";
}

interface ResearchContradictionItem {
  topic: string;
  side_a: string;
  side_b: string;
  source_a?: string;
  source_b?: string;
  resolution_note?: string;
}

interface CitationAuditSummary {
  total_citations: number;
  valid_citations: number;
  invalid_citations_stripped: number;
  unique_sources_cited: number;
  total_sources: number;
  citation_coverage_pct: number;
  support_rate_pct: number;
  issues: string[];
}

interface QualityScoreSummary {
  overall: number;
  source_diversity: number;
  citation_integrity: number;
  corroboration: number;
  coverage: number;
  unique_domains: number;
  authoritative_sources: number;
  full_pages_read: number;
  warnings: string[];
}

interface CoverageSnapshotItem {
  round: number;
  coverage: number;
  new_sources: number;
  contradictions_found: number;
  note: string;
}

interface FollowUpTurnItem {
  id: string;
  question: string;
  answer: string;
  model_used: string;
  created_at: number;
  invalid_citations_stripped: number;
}

function renderInlineMarkdown(
  text: string,
  onJumpSource?: (sourceIndex: number) => void
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\[(\d+(?:\s*,\s*\d+)*)\])/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`b-${keyCounter++}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(<em key={`i-${keyCounter++}`}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`c-${keyCounter++}`}
          className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (match[2] && match[3]) {
      parts.push(
        <a
          key={`a-${keyCounter++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-700 hover:text-sky-900 underline underline-offset-2"
        >
          {match[2]}
        </a>
      );
    } else if (match[4]) {
      const nums = match[4]
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      for (const idx of nums) {
        parts.push(
          <button
            key={`cit-${keyCounter++}`}
            type="button"
            onClick={() => onJumpSource?.(idx)}
            title={`View source [${idx}]`}
            className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 mx-0.5 text-[10px] font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded align-baseline cursor-pointer transition-colors"
          >
            {idx}
          </button>
        );
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

const FormattedMarkdownReport: React.FC<{
  markdown: string;
  onJumpSource?: (sourceIndex: number) => void;
}> = ({ markdown, onJumpSource }) => {
  const blocks = useMemo(() => {
    const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
    const nodes: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const raw = lines[i];
      const trimmed = raw.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      if (trimmed.startsWith("```")) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        nodes.push(
          <pre
            key={`pre-${key++}`}
            className="my-3 p-3.5 rounded-xl bg-slate-950 text-slate-100 font-mono text-[12px] leading-relaxed overflow-x-auto"
          >
            <code>{codeLines.join("\n")}</code>
          </pre>
        );
        continue;
      }

      if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
        const tableLines: string[][] = [];
        while (i < lines.length) {
          const t = lines[i].trim();
          if (t.startsWith("|") && t.endsWith("|")) {
            tableLines.push(t.slice(1, -1).split("|").map((c) => c.trim()));
            i++;
          } else {
            break;
          }
        }
        if (tableLines.length > 0) {
          const headers = tableLines[0];
          const bodyRows = tableLines
            .slice(1)
            .filter((row) => !row.every((cell) => /^[:\-|\s]+$/.test(cell)));
          nodes.push(
            <div key={`tbl-${key++}`} className="my-4 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    {headers.map((h, hIdx) => (
                      <th key={hIdx} className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                        {renderInlineMarkdown(h, onJumpSource)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bodyRows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-slate-100 last:border-0">
                      {headers.map((_, cIdx) => (
                        <td key={cIdx} className="py-2 px-3 text-slate-700 align-top leading-relaxed">
                          {renderInlineMarkdown(row[cIdx] || "", onJumpSource)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        continue;
      }

      if (trimmed === "---" || trimmed === "***") {
        nodes.push(<hr key={`hr-${key++}`} className="my-5 border-slate-200" />);
        i++;
        continue;
      }

      const h3 = trimmed.match(/^###\s+(.+)$/);
      if (h3) {
        nodes.push(
          <h3 key={`h3-${key++}`} className="text-[15px] font-semibold text-slate-900 mt-5 mb-1.5">
            {renderInlineMarkdown(h3[1], onJumpSource)}
          </h3>
        );
        i++;
        continue;
      }

      const h2 = trimmed.match(/^##\s+(.+)$/);
      if (h2) {
        nodes.push(
          <h2
            key={`h2-${key++}`}
            className="text-[17px] font-bold text-slate-900 mt-6 mb-2 pb-1.5 border-b border-slate-100"
          >
            {renderInlineMarkdown(h2[1], onJumpSource)}
          </h2>
        );
        i++;
        continue;
      }

      const h1 = trimmed.match(/^#\s+(.+)$/);
      if (h1) {
        nodes.push(
          <h1 key={`h1-${key++}`} className="text-[20px] font-bold text-slate-950 mt-2 mb-3">
            {renderInlineMarkdown(h1[1], onJumpSource)}
          </h1>
        );
        i++;
        continue;
      }

      if (trimmed.startsWith("> ")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith("> ")) {
          quoteLines.push(lines[i].trim().slice(2));
          i++;
        }
        nodes.push(
          <blockquote
            key={`bq-${key++}`}
            className="my-3 pl-3.5 border-l-2 border-sky-500 text-[13.5px] text-slate-600 italic leading-relaxed"
          >
            {renderInlineMarkdown(quoteLines.join(" "), onJumpSource)}
          </blockquote>
        );
        continue;
      }

      if (/^[-*]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
          i++;
        }
        nodes.push(
          <ul key={`ul-${key++}`} className="my-2.5 ml-5 list-disc space-y-1.5 text-[14px] text-slate-700 leading-relaxed">
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item, onJumpSource)}</li>
            ))}
          </ul>
        );
        continue;
      }

      if (/^\d+[.)]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
          i++;
        }
        nodes.push(
          <ol key={`ol-${key++}`} className="my-2.5 ml-5 list-decimal space-y-1.5 text-[14px] text-slate-700 leading-relaxed">
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item, onJumpSource)}</li>
            ))}
          </ol>
        );
        continue;
      }

      const paraLines: string[] = [trimmed];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,3}\s|[-*]\s|\d+[.)]\s|>\s|```|\||---|\*\*\*)/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      nodes.push(
        <p key={`p-${key++}`} className="my-2.5 text-[14px] text-slate-700 leading-[1.7]">
          {renderInlineMarkdown(paraLines.join(" "), onJumpSource)}
        </p>
      );
    }

    return nodes;
  }, [markdown, onJumpSource]);

  return <div className="space-y-0.5">{blocks}</div>;
};

export const DeepResearchView: React.FC<DeepResearchViewProps> = ({
  initialQuery = "",
  selectedModel = "gemini-4-hydrogen",
  onSelectModel,
  onBack,
  onSendToBrainstorm,
  onDelegateToCrew,
  notify = (m) => console.log(m),
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [researchModel, setResearchModel] = useState<string>(selectedModel || "gemini-4-hydrogen");

  useEffect(() => {
    if (selectedModel && selectedModel !== researchModel) {
      setResearchModel(selectedModel);
    }
  }, [selectedModel]);

  const handleModelChange = (newModel: string) => {
    setResearchModel(newModel);
    onSelectModel?.(newModel);
  };

  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [category, setCategory] = useState<"general" | "product" | "comparison" | "howto" | "factcheck">("general");
  const [searchProvider, setSearchProvider] = useState("DuckDuckGo (Live Web)");
  const [depthRounds, setDepthRounds] = useState(3);
  const [activeTab, setActiveTab] = useState<"workspace" | "library">("workspace");

  // Plan state
  const [plan, setPlan] = useState<string[]>([]);
  const [newPlanStep, setNewPlanStep] = useState("");
  const [isPlanning, setIsPlanning] = useState(false);

  // Active Job Execution state
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string>("idle");
  const [jobStage, setJobStage] = useState<string>("probing");
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [currentRound, setCurrentRound] = useState(0);
  const [progressPercent, setProgressPercent] = useState(0);
  const [stageMessage, setStageMessage] = useState("");
  const [activityLogs, setActivityLogs] = useState<Array<{ time: number; type: string; message: string }>>([]);
  const [sources, setSources] = useState<ResearchSourceItem[]>([]);
  const [findings, setFindings] = useState<ResearchFindingItem[]>([]);
  const [contradictions, setContradictions] = useState<ResearchContradictionItem[]>([]);
  const [gaps, setGaps] = useState<string[]>([]);
  const [coverageHistory, setCoverageHistory] = useState<CoverageSnapshotItem[]>([]);
  const [citationAudit, setCitationAudit] = useState<CitationAuditSummary | null>(null);
  const [qualityScore, setQualityScore] = useState<QualityScoreSummary | null>(null);
  const [earlyStoppedReason, setEarlyStoppedReason] = useState<string>("");
  const [followUpQuestions, setFollowUpQuestions] = useState<string[]>([]);
  const [followUpTurns, setFollowUpTurns] = useState<FollowUpTurnItem[]>([]);
  const [followUpInput, setFollowUpInput] = useState("");
  const [followUpBusy, setFollowUpBusy] = useState(false);

  const [liveSourcesCount, setLiveSourcesCount] = useState(0);
  const [liveFindingsCount, setLiveFindingsCount] = useState(0);
  const [liveReadCount, setLiveReadCount] = useState(0);
  const [liveCoveragePct, setLiveCoveragePct] = useState(0);
  const [liveContradictionsCount, setLiveContradictionsCount] = useState(0);
  const [liveGapsCount, setLiveGapsCount] = useState(0);
  const [reportMarkdown, setReportMarkdown] = useState<string>("");
  const [reportStats, setReportStats] = useState<any>(null);
  const [showLiveSynapse, setShowLiveSynapse] = useState(true);

  // Completed Report display controls
  const [reportTab, setReportTab] = useState<"visual" | "matrix" | "audit" | "sources" | "synapse" | "markdown">("visual");
  const [findingTypeFilter, setFindingTypeFilter] = useState<"all" | "verified" | "statistic" | "contrasting" | "emerging">("all");
  const [sourceFilter, setSourceFilter] = useState("");
  const [highlightedSourceIdx, setHighlightedSourceIdx] = useState<number | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [showFullscreenReport, setShowFullscreenReport] = useState(false);

  // Research Engine Settings drawer
  const [showSettings, setShowSettings] = useState(false);
  const [searchDepth, setSearchDepth] = useState<"basic" | "advanced">("advanced");
  const [concurrency, setConcurrency] = useState(2);
  const [dateFreshness, setDateFreshness] = useState<"any" | "day" | "week" | "month" | "year">("any");
  const [citationStyle, setCitationStyle] = useState<"numeric" | "apa" | "chicago">("numeric");
  const [maxTimePerSession, setMaxTimePerSession] = useState(300);
  const [autoStopThreshold, setAutoStopThreshold] = useState(85);
  const [domainAllowText, setDomainAllowText] = useState("");
  const [domainBlockText, setDomainBlockText] = useState("");
  const [searxngUrlInput, setSearxngUrlInput] = useState("");
  const [tavilyKeyInput, setTavilyKeyInput] = useState("");
  const [braveKeyInput, setBraveKeyInput] = useState("");
  const [exaKeyInput, setExaKeyInput] = useState("");
  const [hasTavilyKey, setHasTavilyKey] = useState(false);
  const [hasBraveKey, setHasBraveKey] = useState(false);
  const [hasExaKey, setHasExaKey] = useState(false);
  const [hasGoogleCseKey, setHasGoogleCseKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Library state
  const [libraryList, setLibraryList] = useState<any[]>([]);
  const [librarySearch, setLibrarySearch] = useState("");
  const [librarySort, setLibrarySort] = useState("recent");
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const pollingTimerRef = useRef<any>(null);
  const completedLoadedRef = useRef<string | null>(null);
  const reportCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialQuery && initialQuery !== query) {
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  useEffect(() => {
    fetch("/api/research/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cfg) return;
        if (cfg.searchDepth === "basic" || cfg.searchDepth === "advanced") setSearchDepth(cfg.searchDepth);
        if (cfg.extractionConcurrency) setConcurrency(Number(cfg.extractionConcurrency) || 2);
        if (["any", "day", "week", "month", "year"].includes(cfg.dateFreshness)) setDateFreshness(cfg.dateFreshness);
        if (["numeric", "apa", "chicago"].includes(cfg.citationStyle)) setCitationStyle(cfg.citationStyle);
        if (cfg.maxTimePerSession) setMaxTimePerSession(Number(cfg.maxTimePerSession) || 300);
        if (typeof cfg.autoStopConsensusThreshold === "number") {
          setAutoStopThreshold(Math.round(cfg.autoStopConsensusThreshold * 100));
        }
        if (Array.isArray(cfg.domainAllowlist)) setDomainAllowText(cfg.domainAllowlist.join(", "));
        if (Array.isArray(cfg.domainBlocklist)) setDomainBlockText(cfg.domainBlocklist.join(", "));
        if (typeof cfg.searxngBaseUrl === "string") setSearxngUrlInput(cfg.searxngBaseUrl);
        setHasTavilyKey(Boolean(cfg.hasTavilyKey));
        setHasBraveKey(Boolean(cfg.hasBraveKey));
        setHasExaKey(Boolean(cfg.hasExaKey));
        setHasGoogleCseKey(Boolean(cfg.hasGoogleCseKey));
      })
      .catch(() => {});

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (pollingTimerRef.current) {
        clearInterval(pollingTimerRef.current);
        pollingTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (activeTab === "library") {
      fetchLibrary();
    }
  }, [activeTab, librarySearch, librarySort]);

  const fetchLibrary = async () => {
    setLoadingLibrary(true);
    try {
      const q = librarySearch ? `&search=${encodeURIComponent(librarySearch)}` : "";
      const res = await fetch(`/api/research/library?sort=${librarySort}${q}`);
      if (res.ok) {
        const data = await res.json();
        setLibraryList(data.research || []);
      }
    } catch (e) {
      console.warn("Library load error:", e);
    } finally {
      setLoadingLibrary(false);
    }
  };

  const formatQueryWithFiles = (rawQuery: string, files: AttachedFile[]) => {
    if (!files || files.length === 0) return rawQuery;
    const fileCtx = files
      .map((f) => `[Attached File: ${f.name} (${f.source || f.type})]\n\`\`\`\n${f.content || "(No text content)"}\n\`\`\``)
      .join("\n\n");
    return rawQuery ? `${fileCtx}\n\nResearch Inquiry: ${rawQuery}` : fileCtx;
  };

  const mergeActivityLogs = (incoming: Array<{ time: number; type: string; message: string }>) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    setActivityLogs((prev) => {
      const seen = new Set(prev.map((l) => `${l.time}-${l.message}`));
      const next = [...prev];
      for (const item of incoming) {
        const key = `${item.time}-${item.message}`;
        if (!seen.has(key)) {
          seen.add(key);
          next.push(item);
        }
      }
      return next.slice(-50);
    });
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const body: Record<string, any> = {
        searchDepth,
        extractionConcurrency: concurrency,
        dateFreshness,
        citationStyle,
        maxTimePerSession,
        autoStopConsensusThreshold: autoStopThreshold / 100,
        searxngBaseUrl: searxngUrlInput.trim(),
        domainAllowlist: domainAllowText,
        domainBlocklist: domainBlockText,
      };
      if (tavilyKeyInput.trim()) body.tavilyApiKey = tavilyKeyInput.trim();
      if (braveKeyInput.trim()) body.braveApiKey = braveKeyInput.trim();
      if (exaKeyInput.trim()) body.exaApiKey = exaKeyInput.trim();
      const res = await fetch("/api/research/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        setHasTavilyKey(Boolean(data.hasTavilyKey));
        setHasBraveKey(Boolean(data.hasBraveKey));
        setHasExaKey(Boolean(data.hasExaKey));
        setHasGoogleCseKey(Boolean(data.hasGoogleCseKey));
        if (Array.isArray(data.domainAllowlist)) setDomainAllowText(data.domainAllowlist.join(", "));
        if (Array.isArray(data.domainBlocklist)) setDomainBlockText(data.domainBlocklist.join(", "));
        setTavilyKeyInput("");
        setBraveKeyInput("");
        setExaKeyInput("");
        setShowSettings(false);
        notify("Research engine configuration saved.");
      } else {
        const err = await res.json().catch(() => null);
        notify(err?.error || "Failed to save research configuration.");
      }
    } catch {
      notify("Failed to save research configuration.");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetConfig = async () => {
    try {
      const res = await fetch("/api/research/config/reset", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setSearchDepth(data.searchDepth || "advanced");
        setDateFreshness(data.dateFreshness || "any");
        setCitationStyle(data.citationStyle || "numeric");
        setMaxTimePerSession(Number(data.maxTimePerSession) || 300);
        setAutoStopThreshold(Math.round((data.autoStopConsensusThreshold || 0.85) * 100));
        if (Array.isArray(data.domainAllowlist)) setDomainAllowText(data.domainAllowlist.join(", "));
        if (Array.isArray(data.domainBlocklist)) setDomainBlockText(data.domainBlocklist.join(", "));
        notify("Reset research settings to defaults.");
      }
    } catch {
      notify("Could not reset settings.");
    }
  };

  const handleGeneratePlan = async () => {
    const q = formatQueryWithFiles(query.trim(), attachedFiles);
    if (!q) {
      notify("Please enter a research question or attach a file first.");
      return;
    }
    setIsPlanning(true);
    try {
      const generated = await api.generateResearchPlan(q, category, researchModel);
      setPlan(generated);
      notify("Research plan drafted. You can edit, add, or reorder steps.");
    } catch (e: any) {
      notify(`Failed to draft research plan: ${e?.message || "Upstream AI unavailable"}`);
    } finally {
      setIsPlanning(false);
    }
  };

  const stopListeners = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (pollingTimerRef.current) {
      clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
  };

  const handleStartResearch = async () => {
    const q = formatQueryWithFiles(query.trim(), attachedFiles);
    if (!q) {
      notify("Please enter a research topic or attach a file first.");
      return;
    }
    stopListeners();
    completedLoadedRef.current = null;
    setAttachedFiles([]);
    setErrorDetail("");
    setJobStatus("running");
    setJobStage("planning");
    setProgressPercent(6);
    setCurrentRound(0);
    setStageMessage("Initializing multi-source research pipeline...");
    setActivityLogs([{ time: Date.now(), type: "start", message: `Launched deep research run for "${query.trim().slice(0, 100)}"` }]);
    setSources([]);
    setFindings([]);
    setContradictions([]);
    setGaps([]);
    setCoverageHistory([]);
    setCitationAudit(null);
    setQualityScore(null);
    setEarlyStoppedReason("");
    setFollowUpQuestions([]);
    setFollowUpTurns([]);
    setFollowUpInput("");
    setLiveSourcesCount(0);
    setLiveFindingsCount(0);
    setLiveReadCount(0);
    setLiveCoveragePct(0);
    setLiveContradictionsCount(0);
    setLiveGapsCount(0);
    setReportMarkdown("");
    setReportStats(null);
    setReportTab("visual");
    setHighlightedSourceIdx(null);

    try {
      const data = await api.startDeepResearch({
        query: q,
        category,
        search_provider: searchProvider,
        max_rounds: depthRounds,
        sub_questions: plan.length > 0 ? plan : undefined,
        model: researchModel,
      });
      const jobId = data.session_id;
      setActiveJobId(jobId);
      if (Array.isArray(data.sub_questions) && data.sub_questions.length > 0) {
        setPlan(data.sub_questions);
      }
      connectToStream(jobId);
      startFallbackPolling(jobId);
    } catch (err: any) {
      const msg = err?.message || "Failed to start deep research";
      setErrorDetail(msg);
      setJobStatus("error");
      notify(`Research error: ${msg}`);
    }
  };

  const applyResearchCompletionPayload = (jobId: string, data: any) => {
    completedLoadedRef.current = jobId;
    setReportMarkdown(data.report || data.result || data.report_markdown || "");
    setSources(data.sources || []);
    setFindings(data.findings || data.raw_findings || []);
    setContradictions(Array.isArray(data.contradictions) ? data.contradictions : []);
    setGaps(Array.isArray(data.gaps) ? data.gaps : []);
    setCoverageHistory(Array.isArray(data.coverage_history) ? data.coverage_history : []);
    setCitationAudit(data.citation_audit || null);
    setQualityScore(data.quality_score || null);
    setEarlyStoppedReason(data.early_stopped_reason || "");
    setFollowUpQuestions(Array.isArray(data.follow_up_questions) ? data.follow_up_questions : []);
    setFollowUpTurns(Array.isArray(data.follow_up_turns) ? data.follow_up_turns : []);
    setReportStats(data.stats || null);
    if (Array.isArray(data.sub_questions) && data.sub_questions.length > 0) setPlan(data.sub_questions);
    if (Array.isArray(data.activity_log)) mergeActivityLogs(data.activity_log);
    setJobStatus("done");
    setProgressPercent(100);
  };

  const startFallbackPolling = (jobId: string) => {
    if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);

    pollingTimerRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/research/status/${jobId}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.status) setJobStatus(data.status);
        if (data.progress?.stage) setJobStage(data.progress.stage);
        if (data.progress?.percent !== undefined) setProgressPercent(data.progress.percent);
        if (data.current_round !== undefined) setCurrentRound(data.current_round);
        if (data.progress?.message) setStageMessage(data.progress.message);
        if (typeof data.sources_count === "number") setLiveSourcesCount(data.sources_count);
        if (typeof data.findings_count === "number") setLiveFindingsCount(data.findings_count);
        if (typeof data.read_count === "number") setLiveReadCount(data.read_count);
        if (typeof data.progress?.coverage_pct === "number") setLiveCoveragePct(data.progress.coverage_pct);
        if (typeof data.contradictions_count === "number") setLiveContradictionsCount(data.contradictions_count);
        if (typeof data.gaps_count === "number") setLiveGapsCount(data.gaps_count);
        if (Array.isArray(data.coverage_history)) setCoverageHistory(data.coverage_history);
        if (Array.isArray(data.sub_questions) && data.sub_questions.length > 0) setPlan(data.sub_questions);
        if (Array.isArray(data.latest_sources) && data.latest_sources.length > 0) {
          setSources(data.latest_sources);
        }
        if (Array.isArray(data.activity_log)) mergeActivityLogs(data.activity_log);

        if (data.status === "done") {
          stopListeners();
          loadCompletedResult(jobId);
        } else if (data.status === "error" || data.status === "cancelled") {
          stopListeners();
          setJobStatus(data.status);
          if (data.status === "error") {
            const msg = data.error || data.progress?.message || "Deep research failed.";
            setErrorDetail(msg);
            notify(msg);
          }
        }
      } catch (e) {
        console.warn("Polling status error:", e);
      }
    }, 1800);
  };

  const connectToStream = (jobId: string) => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    const es = new EventSource(`/api/research/stream/${jobId}`);
    eventSourceRef.current = es;

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.status) setJobStatus(data.status);
        if (data.stage) setJobStage(data.stage);
        if (data.percent !== undefined) setProgressPercent(data.percent);
        if (data.round !== undefined) setCurrentRound(data.round);
        if (data.message) setStageMessage(data.message);
        if (typeof data.sources_count === "number") setLiveSourcesCount(data.sources_count);
        if (typeof data.findings_count === "number") setLiveFindingsCount(data.findings_count);
        if (typeof data.read_count === "number") setLiveReadCount(data.read_count);
        if (typeof data.coverage_pct === "number") setLiveCoveragePct(data.coverage_pct);
        if (typeof data.contradictions_count === "number") setLiveContradictionsCount(data.contradictions_count);
        if (typeof data.gaps_count === "number") setLiveGapsCount(data.gaps_count);
        if (Array.isArray(data.coverage_history)) setCoverageHistory(data.coverage_history);
        if (Array.isArray(data.sub_questions) && data.sub_questions.length > 0) setPlan(data.sub_questions);
        if (Array.isArray(data.latest_sources) && data.latest_sources.length > 0) {
          setSources(data.latest_sources);
        }
        if (Array.isArray(data.activity_log)) {
          mergeActivityLogs(data.activity_log);
        } else if (data.message) {
          mergeActivityLogs([{ time: Date.now(), type: data.stage || "info", message: data.message }]);
        }

        if (data.status === "done") {
          stopListeners();
          if (data.report) {
            applyResearchCompletionPayload(jobId, data);
            notify("Deep Research complete! Executive report ready.");
            setTimeout(() => reportCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
          } else {
            loadCompletedResult(jobId);
          }
        } else if (data.status === "error" || data.status === "cancelled" || data.final) {
          stopListeners();
          if (data.status === "error") {
            const msg = data.error || data.message || "Deep research failed.";
            setErrorDetail(msg);
            setJobStatus("error");
            notify(msg);
          }
        }
      } catch (e) {
        console.warn("SSE parse error:", e);
      }
    };

    es.onerror = () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  };

  const loadCompletedResult = async (jobId: string) => {
    if (completedLoadedRef.current === jobId) return;
    completedLoadedRef.current = jobId;
    try {
      const res = await fetch(`/api/research/result-peek/${jobId}`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data.status === "error") {
          setJobStatus("error");
          setErrorDetail(data.error || "Deep research failed.");
          return;
        }
        applyResearchCompletionPayload(jobId, data);
        notify("Deep Research complete! Executive report ready.");
        setTimeout(() => reportCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
      } else {
        completedLoadedRef.current = null;
      }
    } catch (e) {
      completedLoadedRef.current = null;
      console.warn("Result peek error:", e);
    }
  };

  const handleCancelResearch = async () => {
    if (!activeJobId) return;
    try {
      await fetch(`/api/research/cancel/${activeJobId}`, { method: "POST" });
      stopListeners();
      setJobStatus("cancelled");
      notify("Research run cancelled.");
    } catch (e) {
      console.warn("Cancel error:", e);
    }
  };

  const handleAskFollowUp = async (questionOverride?: string) => {
    if (!activeJobId || followUpBusy) return;
    const question = (questionOverride ?? followUpInput).trim();
    if (!question) return;
    setFollowUpBusy(true);
    try {
      const res = await fetch(`/api/research/${encodeURIComponent(activeJobId)}/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, model: researchModel }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data?.error || "Could not answer follow-up.");
        return;
      }
      if (data?.turn) {
        setFollowUpTurns((prev) => [...prev, data.turn]);
        setFollowUpInput("");
      }
    } catch {
      notify("Follow-up request failed.");
    } finally {
      setFollowUpBusy(false);
    }
  };

  const handleLoadSavedReport = async (id: string) => {
    try {
      const res = await fetch(`/api/research/detail/${id}`);
      if (res.ok) {
        const data = await res.json();
        stopListeners();
        setActiveJobId(id);
        setQuery(data.query || "");
        setCategory(data.category || "general");
        applyResearchCompletionPayload(id, data);
        setErrorDetail(data.error || "");
        setJobStatus(data.status === "error" ? "error" : "done");
        setActiveTab("workspace");
        setReportTab("visual");
        notify(`Loaded saved report: "${data.query}"`);
      }
    } catch {
      notify("Failed to load saved report.");
    }
  };

  const handleDeleteSavedReport = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/research/${id}`, { method: "DELETE" });
      if (res.ok) {
        setLibraryList((prev) => prev.filter((item) => item.id !== id));
        notify("Report deleted from library.");
      }
    } catch {
      notify("Failed to delete report.");
    }
  };

  const handleCopyMarkdown = async () => {
    if (!reportMarkdown) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportMarkdown);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = reportMarkdown;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
      notify("Markdown report copied.");
    } else {
      notify("Clipboard access unavailable.");
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([reportMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${query.slice(0, 30).replace(/[^\w\s-]/g, "").replace(/\s+/g, "_") || "Deep"}_Research_Report.md`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Markdown report downloaded.");
  };

  const handleJumpToSource = (sourceIdx: number) => {
    if (sourceIdx < 1 || sourceIdx > sources.length) return;
    const targetIdx = sourceIdx - 1;
    setHighlightedSourceIdx(targetIdx);
    setSourceFilter("");
    setReportTab("sources");
    setTimeout(() => {
      document.getElementById(`research-source-${targetIdx}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  };

  const filteredFindings = useMemo(() => {
    if (findingTypeFilter === "all") return findings;
    return findings.filter((f) => f.type === findingTypeFilter);
  }, [findings, findingTypeFilter]);

  const filteredSources = useMemo(() => {
    const term = sourceFilter.trim().toLowerCase();
    if (!term) return sources.map((s, idx) => ({ s, idx }));
    return sources
      .map((s, idx) => ({ s, idx }))
      .filter(
        ({ s }) =>
          (s.title || "").toLowerCase().includes(term) ||
          (s.domain || "").toLowerCase().includes(term) ||
          (s.snippet || "").toLowerCase().includes(term)
      );
  }, [sources, sourceFilter]);

  const reportHtmlUrl = activeJobId ? `/api/research/report/${activeJobId}` : "#";

  const CATEGORIES = [
    { id: "general", label: "General" },
    { id: "product", label: "Product" },
    { id: "comparison", label: "Comparison" },
    { id: "howto", label: "How-to" },
    { id: "factcheck", label: "Fact check" },
  ];

  const SEARCH_PROVIDERS = [
    { id: "DuckDuckGo (Live Web)", name: "Live Web Multi-Source" },
    { id: "Google Search Grounding", name: "Google Grounding + Web" },
    { id: "Tavily Search API", name: hasTavilyKey ? "Tavily (Configured)" : "Tavily (Key Req.)" },
    { id: "Brave Search API", name: hasBraveKey ? "Brave (Configured)" : "Brave (Key Req.)" },
    { id: "SearXNG", name: searxngUrlInput ? "SearXNG (Configured)" : "SearXNG (URL Req.)" },
    { id: "Google CSE", name: hasGoogleCseKey ? "Google CSE (Configured)" : "Google CSE (Key Req.)" },
  ];

  return (
    <div className="absolute inset-0 z-[15] bg-slate-50 flex flex-col font-sans overflow-hidden text-slate-900">
      <div className="h-12 px-3 flex items-center justify-between gap-2 shrink-0 bg-white border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onBack}
            className="h-8 px-2.5 rounded-lg text-[12px] text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            Back
          </button>
          <h2 className="text-[14px] font-semibold tracking-tight whitespace-nowrap">Deep Research</h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className={`h-8 px-2.5 rounded-lg text-[12px] border cursor-pointer ${
              showSettings ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Engine
          </button>
          <div className="flex items-center p-0.5 rounded-lg bg-slate-100 text-[12px]">
            <button
              onClick={() => setActiveTab("workspace")}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                activeTab === "workspace" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              New
            </button>
            <button
              onClick={() => setActiveTab("library")}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                activeTab === "library" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              Saved
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        {activeTab === "workspace" ? (
          <div className="max-w-3xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5">
            {showSettings && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                      Research Engine Settings
                    </span>
                    <div className="text-[11px] text-slate-400 mt-0.5">Active model: {researchModel}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="text-[12px] text-slate-400 hover:text-slate-900 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-500 block font-medium">Research AI Model</span>
                    <select
                      value={researchModel}
                      onChange={(e) => handleModelChange(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-800 font-semibold cursor-pointer outline-none focus:border-slate-400"
                    >
                      <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Free · Best)</option>
                      <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (Free · Fast)</option>
                      <option value="claude-3-5-sonnet">Claude Sonnet 4.5 (AgentRouter · UI)</option>
                      <option value="deepseek-v3">DeepSeek V3 (Pool · Layout)</option>
                      <option value="deepseek-r1">DeepSeek R1 671B (Pool · Reasoning)</option>
                      <option value="gpt-5">GPT-5 (AgentRouter · GPT)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Search depth</span>
                    <select
                      value={searchDepth}
                      onChange={(e) => setSearchDepth(e.target.value as "basic" | "advanced")}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    >
                      <option value="advanced">Advanced (multi-index + page reading)</option>
                      <option value="basic">Basic (fast snippets)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Parallel workers</span>
                    <select
                      value={concurrency}
                      onChange={(e) => setConcurrency(Number(e.target.value) || 2)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    >
                      <option value={1}>1 (Sequential)</option>
                      <option value={2}>2 (Balanced parallel)</option>
                      <option value={3}>3 (Fast parallel)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Date freshness</span>
                    <select
                      value={dateFreshness}
                      onChange={(e) => setDateFreshness(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    >
                      <option value="any">Any time</option>
                      <option value="day">Past 24 hours</option>
                      <option value="week">Past week</option>
                      <option value="month">Past month</option>
                      <option value="year">Past year</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Citation style</span>
                    <select
                      value={citationStyle}
                      onChange={(e) => setCitationStyle(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    >
                      <option value="numeric">Numeric ([1] Title)</option>
                      <option value="apa">APA</option>
                      <option value="chicago">Chicago</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Session time budget (sec)</span>
                    <input
                      type="number"
                      min={60}
                      max={900}
                      value={maxTimePerSession}
                      onChange={(e) => setMaxTimePerSession(Math.min(900, Math.max(60, Number(e.target.value) || 300)))}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Early-stop coverage (%)</span>
                    <input
                      type="number"
                      min={65}
                      max={98}
                      value={autoStopThreshold}
                      onChange={(e) => setAutoStopThreshold(Math.min(98, Math.max(65, Number(e.target.value) || 85)))}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">
                      Tavily API Key {hasTavilyKey ? "(saved)" : "(optional)"}
                    </span>
                    <input
                      type="password"
                      value={tavilyKeyInput}
                      onChange={(e) => setTavilyKeyInput(e.target.value)}
                      placeholder={hasTavilyKey ? "Configured — enter new key to replace" : "tvly-..."}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">
                      Brave Search Key {hasBraveKey ? "(saved)" : "(optional)"}
                    </span>
                    <input
                      type="password"
                      value={braveKeyInput}
                      onChange={(e) => setBraveKeyInput(e.target.value)}
                      placeholder={hasBraveKey ? "Configured — enter new key to replace" : "BSA..."}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">
                      Exa API Key {hasExaKey ? "(saved)" : "(optional)"}
                    </span>
                    <input
                      type="password"
                      value={exaKeyInput}
                      onChange={(e) => setExaKeyInput(e.target.value)}
                      placeholder={hasExaKey ? "Configured — enter new key to replace" : "exa-..."}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">SearXNG base URL (optional)</span>
                    <input
                      type="url"
                      value={searxngUrlInput}
                      onChange={(e) => setSearxngUrlInput(e.target.value)}
                      placeholder="https://searx.be"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Trusted domains (comma-separated)</span>
                    <input
                      type="text"
                      value={domainAllowText}
                      onChange={(e) => setDomainAllowText(e.target.value)}
                      placeholder="arxiv.org, nature.com, github.com"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Blocked domains (comma-separated)</span>
                    <input
                      type="text"
                      value={domainBlockText}
                      onChange={(e) => setDomainBlockText(e.target.value)}
                      placeholder="pinterest.com"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleResetConfig}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-[12px] hover:bg-slate-50 cursor-pointer"
                  >
                    Reset defaults
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveConfig}
                    disabled={savingConfig}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {savingConfig ? "Saving…" : "Save settings"}
                  </button>
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs transition-all duration-200 hover:shadow-md">
              <AttachedFilePills
                attachedFiles={attachedFiles}
                onRemoveFile={(id) => setAttachedFiles((f) => f.filter((x) => x.id !== id))}
              />
              <div className="relative">
                <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Inquiry</label>
                <textarea
                  rows={3}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && query.trim() && jobStatus !== "running") {
                      e.preventDefault();
                      handleStartResearch();
                    }
                  }}
                  placeholder="What should this research answer?"
                  className="mt-1.5 w-full pr-10 bg-transparent text-[15px] sm:text-[16px] leading-snug text-slate-900 placeholder-slate-400 focus:outline-none resize-none transition-all"
                />
                <div className="absolute right-0 top-0">
                  <FilePicker
                    attachedFiles={attachedFiles}
                    onAddFiles={(files) => setAttachedFiles((f) => [...f, ...files])}
                    onRemoveFile={(id) => setAttachedFiles((f) => f.filter((x) => x.id !== id))}
                    compact={true}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id as typeof category)}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-medium border transition-all duration-200 cursor-pointer active:scale-95 ${
                      category === c.id
                        ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                        : "bg-white text-slate-600 border-slate-200 hover:border-slate-400 hover:bg-slate-50"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-3 pt-3 border-t border-slate-100 text-[12px] text-slate-500">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 min-w-0">
                    <span className="shrink-0 font-medium text-slate-700">Model</span>
                    <select
                      value={researchModel}
                      onChange={(e) => handleModelChange(e.target.value)}
                      className="min-w-0 max-w-[195px] bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-800 font-semibold focus:outline-none cursor-pointer"
                    >
                      <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Best)</option>
                      <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (Fast)</option>
                      <option value="claude-3-5-sonnet">Claude Sonnet 4.5</option>
                      <option value="deepseek-v3">DeepSeek V3</option>
                      <option value="deepseek-r1">DeepSeek R1 671B</option>
                      <option value="gpt-5">GPT-5</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 min-w-0">
                    <span className="shrink-0">Source</span>
                    <select
                      value={searchProvider}
                      onChange={(e) => setSearchProvider(e.target.value)}
                      className="min-w-0 max-w-[160px] bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700 focus:outline-none"
                    >
                      {SEARCH_PROVIDERS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 shrink-0">
                    <span>Rounds</span>
                    <input
                      type="number"
                      min={3}
                      max={25}
                      value={depthRounds}
                      onChange={(e) => setDepthRounds(Math.min(25, Math.max(3, Number(e.target.value) || 3)))}
                      className="w-14 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-900 tabular-nums focus:outline-none"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleGeneratePlan}
                    disabled={isPlanning || jobStatus === "running"}
                    className="text-slate-600 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
                  >
                    {isPlanning ? "Drafting…" : plan.length > 0 ? "Redraft plan" : "Draft plan"}
                  </button>
                  {plan.length > 0 && jobStatus !== "running" && (
                    <button
                      type="button"
                      onClick={() => setPlan([])}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      Clear plan
                    </button>
                  )}
                  {jobStatus === "running" && (
                    <button
                      type="button"
                      onClick={handleCancelResearch}
                      className="text-rose-600 hover:text-rose-700 cursor-pointer"
                    >
                      Stop
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleStartResearch}
                    disabled={jobStatus === "running" || (!query.trim() && attachedFiles.length === 0)}
                    className="ml-auto text-[13px] font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg px-3.5 py-1.5 cursor-pointer"
                  >
                    {jobStatus === "running"
                      ? `Round ${Math.max(1, currentRound)} of ${depthRounds}`
                      : "Start research"}
                  </button>
                </div>
              </div>
            </div>

            {plan.length > 0 && jobStatus !== "running" && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    Research Plan ({plan.length} angles)
                  </span>
                  <span className="text-[11px] text-slate-400">Used directly on run</span>
                </div>
                <ol className="space-y-2.5 text-[13px] text-slate-700">
                  {plan.map((step, i) => (
                    <li key={i} className="group flex items-start gap-2">
                      <span className="w-5 pt-1 shrink-0 text-slate-400 tabular-nums">{i + 1}</span>
                      <textarea
                        rows={3}
                        value={step}
                        onChange={(e) => {
                          const next = [...plan];
                          next[i] = e.target.value;
                          setPlan(next);
                        }}
                        className="flex-1 min-w-0 bg-transparent border border-transparent focus:border-slate-200 focus:bg-slate-50 rounded px-1.5 py-1 leading-relaxed text-slate-800 outline-none resize-none"
                      />
                      <button
                        type="button"
                        onClick={() => setPlan((p) => p.filter((_, idx) => idx !== i))}
                        className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 text-[12px] text-slate-400 hover:text-rose-600 px-1 pt-1 cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ol>
                <input
                  type="text"
                  value={newPlanStep}
                  onChange={(e) => setNewPlanStep(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newPlanStep.trim()) {
                      setPlan([...plan, newPlanStep.trim()]);
                      setNewPlanStep("");
                    }
                  }}
                  placeholder="Add a research angle and press Enter"
                  className="mt-3 w-full bg-transparent text-[13px] text-slate-800 placeholder-slate-400 outline-none border-t border-slate-100 pt-3"
                />
              </div>
            )}

            {jobStatus === "running" && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-slate-800 font-medium truncate">{stageMessage || "Researching…"}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowLiveSynapse((v) => !v)}
                      className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      {showLiveSynapse ? "Hide graph" : "Show graph"}
                    </button>
                    <span className="text-slate-500 tabular-nums font-medium">{progressPercent}%</span>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-slate-900 transition-all duration-300"
                    style={{ width: `${Math.max(4, progressPercent)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-500 tabular-nums">
                  <span>{Math.max(sources.length, liveSourcesCount)} sources</span>
                  <span aria-hidden="true">·</span>
                  <span>{liveReadCount} full-text read</span>
                  <span aria-hidden="true">·</span>
                  <span>{Math.max(findings.length, liveFindingsCount)} claims</span>
                  <span aria-hidden="true">·</span>
                  <span>{liveCoveragePct}% coverage</span>
                  <span aria-hidden="true">·</span>
                  <span>{liveContradictionsCount} conflicts</span>
                  <span aria-hidden="true">·</span>
                  <span>{liveGapsCount} open gaps</span>
                </div>
                {showLiveSynapse && (
                  <ResearchSynapse
                    query={query}
                    status={jobStage || jobStatus}
                    round={currentRound}
                    maxRounds={depthRounds}
                    sourcesCount={Math.max(sources.length, liveSourcesCount)}
                    findingsCount={Math.max(findings.length, liveFindingsCount)}
                    subQuestions={plan}
                    sources={sources}
                    compact={true}
                  />
                )}
                <div className="space-y-1.5 max-h-36 overflow-y-auto border-t border-slate-100 pt-2.5">
                  {activityLogs.slice(-6).map((log, i) => (
                    <div key={i} className="text-[12px] text-slate-500 truncate">
                      {log.message}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {jobStatus === "error" && (
              <div className="bg-white border border-rose-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-semibold text-rose-700">Deep Research did not complete</div>
                    <p className="text-[13px] text-slate-700 mt-1 leading-relaxed">
                      {errorDetail || stageMessage || "The upstream research pipeline encountered an error."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartResearch}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] font-medium hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
                {activityLogs.length > 0 && (
                  <div className="border-t border-rose-100 pt-2.5 space-y-1 max-h-36 overflow-y-auto">
                    {activityLogs.slice(-8).map((log, i) => (
                      <div key={i} className="text-[11px] font-mono text-slate-500 truncate">
                        {log.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {jobStatus === "done" && (
              <div ref={reportCardRef} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13px]">
                    {([
                      ["visual", "Report"],
                      ["matrix", `Evidence (${findings.length})`],
                      ["audit", `Audit (${contradictions.length + gaps.length})`],
                      ["sources", `Sources (${sources.length})`],
                      ["synapse", "Synapse"],
                      ["markdown", "Markdown"],
                    ] as const).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setReportTab(id)}
                        className={`cursor-pointer whitespace-nowrap ${
                          reportTab === id ? "text-slate-900 font-semibold" : "text-slate-400 hover:text-slate-700"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-slate-100 text-[12px] text-slate-500">
                    <button type="button" onClick={handleCopyMarkdown} className="hover:text-slate-900 cursor-pointer">
                      {copiedReport ? "Copied" : "Copy"}
                    </button>
                    <button type="button" onClick={() => setShowFullscreenReport(true)} className="hover:text-slate-900 cursor-pointer">
                      Full screen
                    </button>
                    <button type="button" onClick={handleDownloadMarkdown} className="hover:text-slate-900 cursor-pointer">
                      Download MD
                    </button>
                    {activeJobId && (
                      <a
                        href={`/api/research/export/${activeJobId}?format=json`}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        Export JSON
                      </a>
                    )}
                    <a href={reportHtmlUrl} target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 cursor-pointer">
                      HTML
                    </a>
                    {onSendToBrainstorm && (
                      <button type="button" onClick={() => onSendToBrainstorm(query)} className="hover:text-slate-900 cursor-pointer">
                        Brainstorm
                      </button>
                    )}
                    {onDelegateToCrew && (
                      <button
                        type="button"
                        onClick={() => onDelegateToCrew(`Mission kickoff based on research: ${query}`)}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        Assign
                      </button>
                    )}
                  </div>
                </div>

                {!reportMarkdown && (
                  <div className="px-4 py-8 text-[13px] text-slate-500">The report has not come back yet.</div>
                )}

                {reportMarkdown && reportTab === "visual" && (
                  <div className="px-4 sm:px-6 py-5 space-y-5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-400 tabular-nums border-b border-slate-100 pb-3">
                      <span>{reportStats?.duration_seconds || 0}s</span>
                      <span>·</span>
                      <span>{reportStats?.rounds_executed || depthRounds} rounds</span>
                      <span>·</span>
                      <span>{sources.length} sources</span>
                      <span>·</span>
                      <span>{findings.length} verified claims</span>
                      {reportStats?.model_used && (
                        <>
                          <span>·</span>
                          <span className="truncate">{reportStats.model_used}</span>
                        </>
                      )}
                    </div>

                    {qualityScore && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 py-3 border-b border-slate-100 text-[12px] tabular-nums">
                        <div>
                          <div className="text-slate-400">Quality score</div>
                          <div className="text-[16px] font-semibold text-slate-900 mt-0.5">{qualityScore.overall}/100</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Unique domains</div>
                          <div className="text-[16px] font-semibold text-slate-900 mt-0.5">{qualityScore.unique_domains}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Citation integrity</div>
                          <div className="text-[16px] font-semibold text-slate-900 mt-0.5">{qualityScore.citation_integrity}%</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Corroboration</div>
                          <div className="text-[16px] font-semibold text-slate-900 mt-0.5">{qualityScore.corroboration}%</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Coverage</div>
                          <div className="text-[16px] font-semibold text-slate-900 mt-0.5">{qualityScore.coverage}%</div>
                        </div>
                      </div>
                    )}

                    {earlyStoppedReason && (
                      <div className="text-[12px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
                        {earlyStoppedReason}
                      </div>
                    )}

                    <FormattedMarkdownReport markdown={reportMarkdown} onJumpSource={handleJumpToSource} />

                    {/* Grounded Follow-up Q&A */}
                    <section className="pt-5 border-t border-slate-200 space-y-3">
                      <div className="text-[12px] font-semibold text-slate-800">Follow-up on this report</div>

                      {followUpTurns.length > 0 && (
                        <div className="space-y-3">
                          {followUpTurns.map((turn) => (
                            <div key={turn.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                              <div className="text-[12.5px] font-semibold text-slate-900">{turn.question}</div>
                              <div className="text-[13px] text-slate-700 leading-relaxed">
                                <FormattedMarkdownReport markdown={turn.answer} onJumpSource={handleJumpToSource} />
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                {turn.model_used}
                                {turn.invalid_citations_stripped > 0
                                  ? ` · ${turn.invalid_citations_stripped} invalid citation stripped`
                                  : ""}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {followUpQuestions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {followUpQuestions.map((fq, idx) => (
                            <button
                              key={idx}
                              type="button"
                              disabled={followUpBusy}
                              onClick={() => void handleAskFollowUp(fq)}
                              className="text-left px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[12px] text-slate-700 cursor-pointer disabled:opacity-50"
                            >
                              {fq}
                            </button>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleAskFollowUp();
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          value={followUpInput}
                          onChange={(e) => setFollowUpInput(e.target.value)}
                          placeholder="Ask a follow-up question grounded in these sources…"
                          className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12.5px] text-slate-900 outline-none focus:border-slate-400"
                        />
                        <button
                          type="submit"
                          disabled={followUpBusy || !followUpInput.trim()}
                          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {followUpBusy ? "Answering…" : "Ask"}
                        </button>
                      </form>
                    </section>
                  </div>
                )}

                {reportTab === "matrix" && (
                  <div className="space-y-3">
                    <div className="px-4 pt-3 flex flex-wrap gap-1.5 text-[12px]">
                      {(["all", "verified", "statistic", "contrasting", "emerging"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setFindingTypeFilter(t)}
                          className={`px-2.5 py-1 rounded-full border cursor-pointer ${
                            findingTypeFilter === t
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          {t === "all"
                            ? `All (${findings.length})`
                            : t === "verified"
                              ? "Verified"
                              : t === "statistic"
                                ? "Metrics"
                                : t === "contrasting"
                                  ? "Tradeoffs"
                                  : "Emerging"}
                        </button>
                      ))}
                    </div>
                    {filteredFindings.length === 0 ? (
                      <div className="px-4 py-8 text-[13px] text-slate-500 text-center">No claims match this filter.</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[13px]">
                          <thead>
                            <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-400">
                              <th className="py-2.5 px-4 font-medium">Topic</th>
                              <th className="py-2.5 px-4 font-medium">Claim</th>
                              <th className="py-2.5 px-4 font-medium">Type</th>
                              <th className="py-2.5 px-4 font-medium">Confidence</th>
                              <th className="py-2.5 px-4 font-medium">Source</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredFindings.map((f, i) => (
                              <tr key={i} className="border-b border-slate-100 last:border-0">
                                <td className="py-3 px-4 text-slate-900 align-top max-w-[140px]">{f.topic}</td>
                                <td className="py-3 px-4 text-slate-600 align-top leading-relaxed">{f.claim}</td>
                                <td className="py-3 px-4 align-top whitespace-nowrap">
                                  <span
                                    className={`text-[12px] font-medium ${
                                      f.type === "verified"
                                        ? "text-emerald-700"
                                        : f.type === "contrasting"
                                          ? "text-amber-700"
                                          : f.type === "emerging"
                                            ? "text-violet-700"
                                            : "text-sky-700"
                                    }`}
                                  >
                                    {f.type === "verified"
                                      ? "Verified"
                                      : f.type === "contrasting"
                                        ? "Tradeoff"
                                        : f.type === "emerging"
                                          ? "Emerging"
                                          : "Metric"}
                                  </span>
                                </td>
                                <td className="py-3 px-4 align-top text-[12px] text-slate-500 tabular-nums">
                                  {Math.round((f.confidence || 0.75) * 100)}%
                                </td>
                                <td className="py-3 px-4 align-top max-w-[160px]">
                                  {f.source_url ? (
                                    <a
                                      href={f.source_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-slate-700 hover:text-slate-900 underline underline-offset-2 line-clamp-2"
                                    >
                                      {f.source_title || f.source_url}
                                    </a>
                                  ) : (
                                    <span className="text-slate-400">{f.source_title || "Synthesis"}</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {reportTab === "audit" && (
                  <div className="p-4 sm:p-5 space-y-6 text-[13px]">
                    {/* Citation Verification Audit */}
                    <section className="space-y-2.5">
                      <h3 className="text-[12px] font-semibold text-slate-800">Citation Verification</h3>
                      {citationAudit ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px] tabular-nums">
                            <div>
                              <div className="text-slate-400">Valid citations</div>
                              <div className="font-semibold text-emerald-700 text-[15px]">{citationAudit.valid_citations}</div>
                            </div>
                            <div>
                              <div className="text-slate-400">Stripped invalid</div>
                              <div className={`font-semibold text-[15px] ${citationAudit.invalid_citations_stripped > 0 ? "text-amber-700" : "text-slate-900"}`}>
                                {citationAudit.invalid_citations_stripped}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">Sources cited</div>
                              <div className="font-semibold text-slate-900 text-[15px]">
                                {citationAudit.unique_sources_cited}/{citationAudit.total_sources}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">Support rate</div>
                              <div className="font-semibold text-slate-900 text-[15px]">{citationAudit.support_rate_pct}%</div>
                            </div>
                          </div>
                          {qualityScore && qualityScore.warnings.length > 0 && (
                            <ul className="list-disc ml-5 text-[12px] text-amber-800 space-y-1 pt-2 border-t border-slate-200">
                              {qualityScore.warnings.map((w, idx) => (
                                <li key={idx}>{w}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : (
                        <div className="text-[12px] text-slate-500">No audit data recorded for this report.</div>
                      )}
                    </section>

                    {/* Contradictions */}
                    <section className="space-y-2.5">
                      <h3 className="text-[12px] font-semibold text-slate-800">
                        Contradictions Detected ({contradictions.length})
                      </h3>
                      {contradictions.length === 0 ? (
                        <div className="text-[12px] text-slate-500">No direct contradictions were flagged across retrieved sources.</div>
                      ) : (
                        <div className="space-y-2.5">
                          {contradictions.map((c, idx) => (
                            <div key={idx} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-1.5 text-[12.5px]">
                              <div className="font-semibold text-slate-900">{c.topic}</div>
                              <div className="text-slate-700"><span className="font-medium text-slate-900">View A:</span> {c.side_a}</div>
                              <div className="text-slate-700"><span className="font-medium text-slate-900">View B:</span> {c.side_b}</div>
                              {c.resolution_note && (
                                <div className="text-[12px] text-slate-600 pt-1 border-t border-amber-200/70">{c.resolution_note}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Open Knowledge Gaps */}
                    <section className="space-y-2">
                      <h3 className="text-[12px] font-semibold text-slate-800">
                        Open Knowledge Gaps ({gaps.length})
                      </h3>
                      {gaps.length === 0 ? (
                        <div className="text-[12px] text-slate-500">No major open gaps flagged.</div>
                      ) : (
                        <ul className="list-disc ml-5 text-[12.5px] text-slate-700 space-y-1.5">
                          {gaps.map((g, idx) => (
                            <li key={idx}>{g}</li>
                          ))}
                        </ul>
                      )}
                    </section>

                    {/* Round-by-Round Coverage Progression */}
                    {coverageHistory.length > 0 && (
                      <section className="space-y-2">
                        <h3 className="text-[12px] font-semibold text-slate-800">Coverage Progression</h3>
                        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                          {coverageHistory.map((snap, idx) => (
                            <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px]">
                              <div className="min-w-0">
                                <span className="font-semibold text-slate-900 tabular-nums">Round {snap.round}</span>
                                <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                                <span className="text-slate-600">{snap.note}</span>
                              </div>
                              <div className="text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                                {snap.coverage}% · +{snap.new_sources} src
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                )}

                {reportTab === "sources" && (
                  <div>
                    <div className="px-4 py-3 border-b border-slate-100">
                      <input
                        type="text"
                        value={sourceFilter}
                        onChange={(e) => setSourceFilter(e.target.value)}
                        placeholder="Filter sources by domain, title, or snippet…"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[12px] text-slate-800 outline-none focus:border-slate-400"
                      />
                    </div>
                    {filteredSources.length === 0 ? (
                      <div className="px-4 py-8 text-[13px] text-slate-500 text-center">No retrieved web sources matched.</div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {filteredSources.map(({ s, idx }) => (
                          <div
                            id={`research-source-${idx}`}
                            key={`${s.url}-${idx}`}
                            className={`px-4 sm:px-5 py-3.5 flex gap-3 transition-colors ${
                              highlightedSourceIdx === idx ? "bg-sky-50/70" : ""
                            }`}
                          >
                            <span className="text-[12px] font-semibold text-slate-400 tabular-nums w-5 shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[13px] font-medium text-slate-900 hover:underline break-words"
                              >
                                {s.title || s.url}
                              </a>
                              <p className="text-[12px] text-slate-500 mt-1 line-clamp-3 leading-relaxed">
                                {s.snippet || s.summary || "Cited web reference."}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                <span>{s.domain || "web"}</span>
                                {s.source_tier && (
                                  <>
                                    <span>·</span>
                                    <span className="capitalize">{s.source_tier}</span>
                                  </>
                                )}
                                {s.read_full_page && (
                                  <>
                                    <span>·</span>
                                    <span className="text-emerald-700 font-medium">Full text read</span>
                                  </>
                                )}
                                {s.provider && (
                                  <>
                                    <span>·</span>
                                    <span>{s.provider}</span>
                                  </>
                                )}
                                <span>·</span>
                                <span className="tabular-nums">{s.relevance || 85}% match</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {reportTab === "synapse" && (
                  <div className="p-4 sm:p-5">
                    <ResearchSynapse
                      query={query}
                      status="done"
                      round={reportStats?.rounds_executed || depthRounds}
                      maxRounds={depthRounds}
                      sourcesCount={sources.length}
                      findingsCount={findings.length}
                      subQuestions={plan}
                      sources={sources}
                    />
                  </div>
                )}

                {reportTab === "markdown" && (
                  <pre className="m-4 sm:m-5 p-4 bg-slate-950 text-slate-200 rounded-xl font-mono text-[12px] leading-relaxed overflow-x-auto whitespace-pre-wrap">
                    {reportMarkdown}
                  </pre>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-4">
            <div className="flex items-center gap-2 sm:gap-3">
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search saved research"
                className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[13px] text-slate-900 outline-none focus:border-slate-400"
              />
              <select
                value={librarySort}
                onChange={(e) => setLibrarySort(e.target.value)}
                className="text-[12px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700 shrink-0"
              >
                <option value="recent">Most recent</option>
                <option value="sources">Most sources</option>
                <option value="alpha">Alphabetical</option>
              </select>
            </div>

            {loadingLibrary ? (
              <div className="py-16 text-center text-[13px] text-slate-400">Loading saved reports…</div>
            ) : libraryList.length === 0 ? (
              <div className="py-16 text-center bg-white rounded-2xl border border-slate-200 px-6">
                <div className="text-[14px] font-medium text-slate-800">No saved reports</div>
                <div className="text-[12px] text-slate-500 mt-1">Finished research is kept here.</div>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {libraryList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleLoadSavedReport(item.id)}
                    className="px-4 py-3.5 cursor-pointer hover:bg-slate-50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-[14px] font-medium text-slate-900 line-clamp-2">{item.query}</h3>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSavedReport(item.id, e)}
                        className="text-[12px] text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                    <div className="mt-1.5 text-[12px] text-slate-400">
                      {item.category} · {item.source_count} sources · {item.duration} ·{" "}
                      {new Date(item.completed_at || item.started_at).toLocaleDateString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {showFullscreenReport && activeJobId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex flex-col p-3 sm:p-6">
          <div className="bg-white rounded-2xl overflow-hidden shadow-xl flex flex-col flex-1 border border-slate-200">
            <div className="px-4 h-12 flex items-center justify-between border-b border-slate-200 gap-2">
              <span className="text-[13px] font-medium text-slate-800 truncate max-w-md">{query || "Report"}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={reportHtmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 text-[12px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Open in new tab
                </a>
                <button
                  type="button"
                  onClick={() => setShowFullscreenReport(false)}
                  className="px-2.5 py-1 text-[12px] rounded-lg bg-slate-900 text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <iframe
              src={`/api/research/report/${activeJobId}`}
              className="flex-1 w-full h-full border-none bg-slate-50"
              title="Research report"
            />
          </div>
        </div>
      )}
    </div>
  );
};