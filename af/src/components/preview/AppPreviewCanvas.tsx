import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Monitor,
  Smartphone,
  Tablet,
  Laptop,
  Maximize2,
  RotateCcw,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  Crosshair,
  Code2,
  Terminal,
  Grid,
  Moon,
  Sun,
  Layers,
  ArrowRight,
  Sparkles,
  Copy,
  Check,
  MousePointer2,
  Hand,
  ChevronDown,
  RefreshCw,
  FolderOpen,
  X,
  FileCode,
  LayoutGrid,
} from "lucide-react";

export type DevicePreset = "desktop" | "laptop" | "tablet" | "mobile" | "custom";

interface ViewportDimension {
  width: number;
  height: number;
  label: string;
  preset: DevicePreset;
  bezelRadius: string;
}

const PRESETS: Record<DevicePreset, ViewportDimension> = {
  desktop: { width: 1440, height: 900, label: "Desktop (1440 × 900)", preset: "desktop", bezelRadius: "rounded-xl" },
  laptop: { width: 1024, height: 768, label: "Laptop (1024 × 768)", preset: "laptop", bezelRadius: "rounded-lg" },
  tablet: { width: 768, height: 1024, label: "Tablet (768 × 1024)", preset: "tablet", bezelRadius: "rounded-[28px]" },
  mobile: { width: 390, height: 844, label: "Mobile (390 × 844)", preset: "mobile", bezelRadius: "rounded-[40px]" },
  custom: { width: 1200, height: 800, label: "Custom Responsive", preset: "custom", bezelRadius: "rounded-xl" },
};

export interface ConsoleLogItem {
  id: string;
  level: "log" | "info" | "warn" | "error";
  message: string;
  timestamp: number;
}

// Starter templates for the live code sandbox
const STARTER_TEMPLATES: Record<string, { title: string; html: string }> = {
  saas: {
    title: "SaaS Landing Page",
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>body { font-family: 'Inter', sans-serif; }</style>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen antialiased selection:bg-indigo-500 selection:text-white">
  <!-- Nav -->
  <nav class="border-b border-slate-800/80 bg-slate-950/60 backdrop-blur-md sticky top-0 z-50">
    <div class="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-cyan-400 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20">
          ⚡
        </div>
        <span class="font-bold text-lg tracking-tight text-white">NovaPulse</span>
      </div>
      <div class="hidden md:flex items-center gap-8 text-sm font-medium text-slate-400">
        <a href="#features" class="hover:text-white transition-colors">Features</a>
        <a href="#analytics" class="hover:text-white transition-colors">Analytics</a>
        <a href="#pricing" class="hover:text-white transition-colors">Pricing</a>
        <a href="#docs" class="hover:text-white transition-colors">Docs</a>
      </div>
      <div class="flex items-center gap-3">
        <button class="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors">Sign In</button>
        <button class="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow-md shadow-indigo-600/30 transition-all">Get Started</button>
      </div>
    </div>
  </nav>

  <!-- Hero -->
  <header class="max-w-5xl mx-auto px-6 pt-20 pb-16 text-center">
    <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-semibold mb-6">
      <span class="flex h-2 w-2 rounded-full bg-indigo-400 animate-pulse"></span>
      Introducing Real-time Agentic Intelligence v3.4
    </div>
    <h1 class="text-4xl md:text-6xl font-extrabold tracking-tight text-white leading-tight mb-6">
      Orchestrate autonomous workflows with <span class="bg-gradient-to-r from-indigo-400 via-sky-300 to-cyan-400 bg-clip-text text-transparent">sub-second precision</span>
    </h1>
    <p class="text-lg md:text-xl text-slate-400 max-w-2xl mx-auto mb-10 leading-relaxed">
      Deploy self-healing AI fleets that continuously monitor, optimize, and build production web architectures without downtime.
    </p>
    <div class="flex flex-wrap items-center justify-center gap-4">
      <button onclick="alert('⚡ Cluster initialization sequence initiated!')" class="px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-xl shadow-indigo-600/25 transition-all cursor-pointer">
        Deploy Free Fleet →
      </button>
      <button onclick="console.log('Docs opened from preview')" class="px-6 py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 font-medium border border-slate-800 transition-all cursor-pointer">
        Explore Live Sandbox
      </button>
    </div>
  </header>

  <!-- Metrics Grid -->
  <section class="max-w-6xl mx-auto px-6 py-12">
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div class="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
        <div class="text-3xl font-extrabold text-white mb-1">99.99%</div>
        <div class="text-sm font-medium text-indigo-400 mb-2">Fleet Reliability</div>
        <p class="text-xs text-slate-400 leading-normal">Zero-downtime micro-rollbacks and state sync across 24 edge regions.</p>
      </div>
      <div class="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
        <div class="text-3xl font-extrabold text-white mb-1">14ms</div>
        <div class="text-sm font-medium text-emerald-400 mb-2">Global TTFB</div>
        <p class="text-xs text-slate-400 leading-normal">Lightning-fast edge inference powered by distributed memory graphs.</p>
      </div>
      <div class="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
        <div class="text-3xl font-extrabold text-white mb-1">1.2M+</div>
        <div class="text-sm font-medium text-cyan-400 mb-2">Tasks Resolved</div>
        <p class="text-xs text-slate-400 leading-normal">Autonomous agent swarms executing real-world cloud migrations weekly.</p>
      </div>
    </div>
  </section>
</body>
</html>`,
  },
  fintech: {
    title: "Fintech Dashboard",
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>body { font-family: 'Plus Jakarta Sans', sans-serif; }</style>
</head>
<body class="bg-neutral-900 text-neutral-100 min-h-screen p-6 antialiased">
  <div class="max-w-4xl mx-auto space-y-6">
    <div class="flex items-center justify-between pb-4 border-b border-neutral-800">
      <div>
        <h1 class="text-xl font-bold text-white">Vault Capital Portfolio</h1>
        <p class="text-xs text-neutral-400">Institutional Multi-Currency Liquidity Pool</p>
      </div>
      <button onclick="console.info('Synced with ledger')" class="px-3.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 border border-neutral-700">
        Sync Ledger
      </button>
    </div>

    <!-- Balance Card -->
    <div class="p-6 rounded-2xl bg-gradient-to-br from-neutral-800/90 to-neutral-950 border border-neutral-700/60 shadow-xl space-y-4">
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold uppercase tracking-wider text-neutral-400">Total Net Liquidity</span>
        <span class="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">+18.4% YTD</span>
      </div>
      <div class="text-4xl font-extrabold text-white tracking-tight">$4,892,140.85</div>
      <div class="grid grid-cols-3 gap-4 pt-4 border-t border-neutral-800/80">
        <div>
          <div class="text-[11px] text-neutral-400">Available USD</div>
          <div class="text-sm font-semibold text-white mt-0.5">$2,140,500.00</div>
        </div>
        <div>
          <div class="text-[11px] text-neutral-400">Staked Yield</div>
          <div class="text-sm font-semibold text-white mt-0.5">$1,850,240.85</div>
        </div>
        <div>
          <div class="text-[11px] text-neutral-400">Hedging Buffer</div>
          <div class="text-sm font-semibold text-white mt-0.5">$901,400.00</div>
        </div>
      </div>
    </div>

    <!-- Transactions -->
    <div class="p-5 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-3">
      <h3 class="text-sm font-bold text-white">Recent Transactions</h3>
      <div class="divide-y divide-neutral-900 text-xs">
        <div class="py-2.5 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="w-7 h-7 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold">↓</div>
            <div>
              <div class="font-semibold text-white">Dividend Inflow - Treasury Tier A</div>
              <div class="text-[10px] text-neutral-500">Today, 14:22 EST</div>
            </div>
          </div>
          <div class="text-right font-mono font-bold text-emerald-400">+$24,500.00</div>
        </div>
        <div class="py-2.5 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="w-7 h-7 rounded-full bg-indigo-500/10 text-indigo-400 flex items-center justify-center font-bold">↑</div>
            <div>
              <div class="font-semibold text-white">Autonomous Liquidity Rebalance</div>
              <div class="text-[10px] text-neutral-500">Yesterday, 19:05 EST</div>
            </div>
          </div>
          <div class="text-right font-mono font-bold text-neutral-300">-$150,000.00</div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`,
  },
  ecommerce: {
    title: "Luxury E-Commerce",
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    .font-serif-luxury { font-family: 'Cinzel', serif; }
    body { font-family: 'Inter', sans-serif; }
  </style>
</head>
<body class="bg-stone-50 text-stone-900 min-h-screen antialiased">
  <header class="border-b border-stone-200 px-8 py-5 flex items-center justify-between bg-white/80 backdrop-blur-sm sticky top-0">
    <div class="font-serif-luxury text-xl font-bold tracking-widest text-stone-950">A E T H E R I A</div>
    <div class="flex items-center gap-6 text-xs uppercase tracking-widest text-stone-600 font-medium">
      <a href="#" class="hover:text-stone-950">Timepieces</a>
      <a href="#" class="hover:text-stone-950">Leather Goods</a>
      <a href="#" class="hover:text-stone-950">Atelier</a>
    </div>
    <div class="flex items-center gap-4 text-xs font-semibold">
      <span id="cart-counter" class="px-2 py-1 bg-stone-900 text-white rounded-full">Cart (0)</span>
    </div>
  </header>

  <main class="max-w-5xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
    <div class="aspect-square bg-gradient-to-tr from-stone-200 via-stone-100 to-amber-100 rounded-3xl p-8 flex items-center justify-center shadow-lg border border-stone-200">
      <div class="text-center space-y-4">
        <div class="w-36 h-36 mx-auto rounded-full border-4 border-amber-700/30 bg-stone-900 shadow-2xl flex items-center justify-center text-4xl">
          ⏱️
        </div>
        <div class="font-serif-luxury text-lg font-bold text-stone-800">Chronograph Monolith VIII</div>
        <div class="text-xs text-stone-500 uppercase tracking-widest">Handcrafted in Geneva · Edition of 100</div>
      </div>
    </div>

    <div class="space-y-6">
      <div class="text-xs uppercase tracking-widest text-amber-800 font-bold">Horology Series</div>
      <h1 class="font-serif-luxury text-3xl font-bold text-stone-900">The Obsidian Tourbillon Edition</h1>
      <p class="text-sm text-stone-600 leading-relaxed">
        Engineered with forged carbon, sapphire crystal dual-domes, and a 72-hour power reserve. Every piece individually serial-stamped.
      </p>
      <div class="text-2xl font-bold text-stone-900 font-mono">$18,400 <span class="text-xs text-stone-400 font-normal">USD</span></div>
      
      <div class="pt-4 flex items-center gap-4">
        <button onclick="addToCart()" class="px-8 py-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 text-white font-medium text-sm tracking-wide transition-colors cursor-pointer shadow-lg shadow-stone-950/20">
          Acquire Timepiece
        </button>
        <button class="px-5 py-3.5 rounded-xl border border-stone-300 hover:border-stone-950 text-stone-800 text-sm font-medium transition-colors cursor-pointer">
          Book Private Viewing
        </button>
      </div>
    </div>
  </main>

  <script>
    let count = 0;
    function addToCart() {
      count++;
      document.getElementById('cart-counter').innerText = 'Cart (' + count + ')';
      console.log('Item added to cart! Total: ' + count);
    }
  </script>
</body>
</html>`,
  },
};

interface AppPreviewCanvasProps {
  initialUrl?: string;
  projectName?: string;
  onClose?: () => void;
  standalone?: boolean;
}

export const AppPreviewCanvas: React.FC<AppPreviewCanvasProps> = ({
  initialUrl = "/",
  projectName,
  onClose,
  standalone = false,
}) => {
  // Navigation & URL state
  const [currentUrl, setCurrentUrl] = useState<string>(initialUrl);
  const [inputUrl, setInputUrl] = useState<string>(initialUrl);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Canvas zoom & pan state
  const [zoom, setZoom] = useState<number>(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) return 0.65;
    return 0.85;
  });
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [activeMode, setActiveMode] = useState<"interact" | "canvas">("interact");
  const [spacePressed, setSpacePressed] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
  });

  // Viewport & Layout presets
  const [activePreset, setActivePreset] = useState<DevicePreset>("desktop");
  const [customDimensions, setCustomDimensions] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 800,
  });
  const [isLandscape, setIsLandscape] = useState<boolean>(false);
  const [isMatrixMode, setIsMatrixMode] = useState<boolean>(false);
  const [showBezel, setShowBezel] = useState<boolean>(true);
  const [colorScheme, setColorScheme] = useState<"light" | "dark">("light");

  // Sandbox & Code mode
  const [sourceType, setSourceType] = useState<"url" | "sandbox" | "file">("url");
  const [sandboxCode, setSandboxCode] = useState<string>(STARTER_TEMPLATES.saas.html);
  const [activeTemplateKey, setActiveTemplateKey] = useState<string>("saas");
  const [showCodeEditor, setShowCodeEditor] = useState<boolean>(false);
  const [sandboxDocUrl, setSandboxDocUrl] = useState<string>("");

  // Dev tools & Console
  const [showConsole, setShowConsole] = useState<boolean>(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogItem[]>([]);
  const [consoleFilter, setConsoleFilter] = useState<"all" | "log" | "warn" | "error">("all");
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  // Workspace files
  const [workspaceFiles, setWorkspaceFiles] = useState<Array<{ name: string; path: string; size: number }>>([]);
  const [showFilesMenu, setShowFilesMenu] = useState<boolean>(false);

  // Refs
  const canvasRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Load workspace files on mount
  useEffect(() => {
    fetch("/api/preview/workspace-files")
      .then((res) => (res.ok ? res.json() : { files: [] }))
      .then((data) => {
        if (data.files && Array.isArray(data.files)) {
          setWorkspaceFiles(data.files);
        }
      })
      .catch(() => {});
  }, []);

  // Post sandbox code to server when modified in sandbox mode
  useEffect(() => {
    if (sourceType !== "sandbox") return;

    const timer = setTimeout(() => {
      fetch("/api/preview/render-doc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html: sandboxCode, title: "AgentForge Live Sandbox" }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.previewUrl) {
            setSandboxDocUrl(data.previewUrl);
          }
        })
        .catch(() => {});
    }, 250);

    return () => clearTimeout(timer);
  }, [sandboxCode, sourceType]);

  // Listen to postMessage console logs from iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "AGENTFORGE_PREVIEW_LOG") {
        const item: ConsoleLogItem = {
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          level: event.data.level || "log",
          message: event.data.message || "",
          timestamp: event.data.timestamp || Date.now(),
        };
        setConsoleLogs((prev) => [item, ...prev].slice(0, 100));
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // Keyboard shortcut listener for spacebar pan & tools
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }

      if (e.code === "Space" && !spacePressed) {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === "v" || e.key === "V") {
        setActiveMode("canvas");
      } else if (e.key === "i" || e.key === "I") {
        setActiveMode("interact");
      } else if (e.key === "0" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        fitToView();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false);
        setIsPanning(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [spacePressed]);

  // Compute active dimensions
  const activeDims = useMemo(() => {
    let base = PRESETS[activePreset];
    if (activePreset === "custom") {
      base = {
        ...base,
        width: customDimensions.width,
        height: customDimensions.height,
        label: `Custom (${customDimensions.width} × ${customDimensions.height})`,
      };
    }
    if (isLandscape && (activePreset === "mobile" || activePreset === "tablet")) {
      return {
        ...base,
        width: base.height,
        height: base.width,
        label: `${base.label} (Landscape)`,
      };
    }
    return base;
  }, [activePreset, customDimensions, isLandscape]);

  // Responsive Tailwind breakpoint badge
  const breakpointPill = useMemo(() => {
    const w = activeDims.width;
    if (w < 640) return { name: "xs", color: "bg-amber-500/10 text-amber-500 border-amber-500/20" };
    if (w < 768) return { name: "sm (<768px)", color: "bg-blue-500/10 text-blue-500 border-blue-500/20" };
    if (w < 1024) return { name: "md (<1024px)", color: "bg-indigo-500/10 text-indigo-500 border-indigo-500/20" };
    if (w < 1280) return { name: "lg (<1280px)", color: "bg-purple-500/10 text-purple-500 border-purple-500/20" };
    if (w < 1536) return { name: "xl (<1536px)", color: "bg-pink-500/10 text-pink-500 border-pink-500/20" };
    return { name: "2xl (≥1536px)", color: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" };
  }, [activeDims.width]);

  // Effective preview URL
  const effectivePreviewSrc = useMemo(() => {
    if (sourceType === "sandbox") {
      return sandboxDocUrl || "/api/preview/render-doc";
    }
    return currentUrl;
  }, [sourceType, sandboxDocUrl, currentUrl]);

  // Canvas Pan Handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    const isCanvasDrag =
      activeMode === "canvas" || spacePressed || e.button === 1 || e.target === canvasRef.current;

    if (isCanvasDrag) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({
      x: panStartRef.current.panX + dx,
      y: panStartRef.current.panY + dy,
    });
  };

  const handleMouseUp = () => {
    if (isPanning) setIsPanning(false);
  };

  // Wheel zoom handler
  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey || activeMode === "canvas" || spacePressed) {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      setZoom((z) => Math.max(0.2, Math.min(2.5, Number((z * zoomFactor).toFixed(3)))));
    } else {
      // Pan with 2-finger wheel scroll
      setPan((p) => ({
        x: p.x - e.deltaX,
        y: p.y - e.deltaY,
      }));
    }
  };

  // Reset view to center & fit
  const fitToView = useCallback(() => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const availableW = rect.width - 120;
    const availableH = rect.height - 140;

    let targetW = activeDims.width;
    let targetH = activeDims.height;

    if (isMatrixMode) {
      targetW = 1280 + 768 + 390 + 160;
      targetH = 1024;
    }

    const scaleW = availableW / targetW;
    const scaleH = availableH / targetH;
    const newZoom = Math.min(1.0, Math.max(0.25, Math.min(scaleW, scaleH) * 0.9));

    setZoom(Number(newZoom.toFixed(2)));
    setPan({ x: 0, y: 0 });
  }, [activeDims, isMatrixMode]);

  const handleReload = () => {
    setIsLoading(true);
    setReloadKey((k) => k + 1);
    setTimeout(() => setIsLoading(false), 500);
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let url = inputUrl.trim();
    if (!url) return;
    if (!url.startsWith("http://") && !url.startsWith("https://") && !url.startsWith("/")) {
      url = `https://${url}`;
    }
    setCurrentUrl(url);
    setSourceType("url");
    handleReload();
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(effectivePreviewSrc);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleSelectTemplate = (key: string) => {
    setActiveTemplateKey(key);
    const tmpl = STARTER_TEMPLATES[key];
    if (tmpl) {
      setSandboxCode(tmpl.html);
      setSourceType("sandbox");
    }
  };

  const filteredLogs = useMemo(() => {
    if (consoleFilter === "all") return consoleLogs;
    return consoleLogs.filter((l) => l.level === consoleFilter);
  }, [consoleLogs, consoleFilter]);

  return (
    <div className="flex flex-col h-full w-full bg-slate-950 text-slate-100 overflow-hidden select-none font-sans">
      {/* Top Main Command Bar */}
      <header className="h-14 px-4 bg-slate-900/90 border-b border-slate-800/80 backdrop-blur-md flex items-center justify-between gap-3 shrink-0 z-30">
        {/* Left: Branding & Device Presets */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 pr-3 border-r border-slate-800">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Monitor className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-tight text-white flex items-center gap-1.5">
                <span>Canvas Preview</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-400 font-mono font-medium">
                  Live
                </span>
              </div>
              <div className="text-[11px] text-slate-400 leading-none truncate max-w-[130px]">
                {projectName || "Interactive Viewport"}
              </div>
            </div>
          </div>

          {/* Viewport Presets Group */}
          <div className="flex items-center bg-slate-800/60 p-0.5 rounded-lg border border-slate-700/60">
            <button
              type="button"
              onClick={() => {
                setIsMatrixMode(false);
                setActivePreset("desktop");
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                !isMatrixMode && activePreset === "desktop"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Desktop 1440×900"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Desktop</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsMatrixMode(false);
                setActivePreset("laptop");
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                !isMatrixMode && activePreset === "laptop"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Laptop 1024×768"
            >
              <Laptop className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Laptop</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsMatrixMode(false);
                setActivePreset("tablet");
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                !isMatrixMode && activePreset === "tablet"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Tablet 768×1024"
            >
              <Tablet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tablet</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsMatrixMode(false);
                setActivePreset("mobile");
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                !isMatrixMode && activePreset === "mobile"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Mobile 390×844"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mobile</span>
            </button>

            {/* Matrix View Toggle */}
            <button
              type="button"
              onClick={() => {
                setIsMatrixMode(true);
                fitToView();
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                isMatrixMode ? "bg-indigo-600 text-white shadow-sm" : "text-slate-400 hover:text-slate-200"
              }`}
              title="Multi-Device Canvas View (Desktop + Tablet + Mobile simultaneously)"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Matrix View</span>
            </button>
          </div>

          {/* Orientation switch for mobile/tablet */}
          {!isMatrixMode && (activePreset === "mobile" || activePreset === "tablet") && (
            <button
              type="button"
              onClick={() => setIsLandscape(!isLandscape)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
              title="Rotate Device Orientation"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          {/* Breakpoint indicator badge */}
          <span
            className={`hidden xl:inline-flex items-center text-[10.5px] font-mono px-2 py-0.5 rounded-full border ${breakpointPill.color}`}
          >
            {breakpointPill.name}
          </span>
        </div>

        {/* Center: Interactive URL / Search Bar */}
        <div className="flex-1 max-w-xl mx-2">
          <form onSubmit={handleUrlSubmit} className="relative flex items-center">
            <input
              type="text"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder="Enter URL (e.g. /, /tasks, http://localhost:3000)..."
              className="w-full bg-slate-950/80 border border-slate-700/80 focus:border-indigo-500 rounded-lg pl-8 pr-16 py-1.5 text-xs font-mono text-slate-200 placeholder-slate-500 outline-none transition-all"
            />
            <div className="absolute left-2.5 text-slate-500 pointer-events-none">
              <Crosshair className="w-3.5 h-3.5" />
            </div>

            <div className="absolute right-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={handleReload}
                className={`p-1 rounded text-slate-400 hover:text-slate-200 transition-colors cursor-pointer ${
                  isLoading ? "animate-spin text-indigo-400" : ""
                }`}
                title="Reload Preview"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
              <button
                type="submit"
                className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium transition-colors cursor-pointer"
              >
                Go
              </button>
            </div>
          </form>
        </div>

        {/* Right Tools: Mode, Sandbox, Console, Popout */}
        <div className="flex items-center gap-2">
          {/* Mode Switcher: Interact vs Canvas Pan */}
          <div className="flex items-center bg-slate-800/80 p-0.5 rounded-lg border border-slate-700">
            <button
              type="button"
              onClick={() => setActiveMode("interact")}
              className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                activeMode === "interact" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
              title="Interact Mode (Click & test app directly)"
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Interact</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("canvas")}
              className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                activeMode === "canvas" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
              title="Canvas Navigation (Drag to pan, hold Space anywhere)"
            >
              <Hand className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Pan</span>
            </button>
          </div>

          {/* Live Code Sandbox Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setShowCodeEditor(!showCodeEditor);
              if (!showCodeEditor && sourceType !== "sandbox") {
                setSourceType("sandbox");
              }
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
              showCodeEditor
                ? "bg-indigo-600/20 text-indigo-300 border-indigo-500/50"
                : "bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700"
            }`}
            title="Toggle Live HTML & Tailwind Code Sandbox"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Code Sandbox</span>
          </button>

          {/* Console Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowConsole(!showConsole)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
              showConsole
                ? "bg-amber-600/20 text-amber-300 border-amber-500/50"
                : "bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700"
            }`}
            title="Inspect Live Console Logs"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Console</span>
            {consoleLogs.length > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-amber-500/30 text-amber-300 font-bold">
                {consoleLogs.length}
              </span>
            )}
          </button>

          {/* Open in New Window */}
          <a
            href={effectivePreviewSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            title="Open Preview in Standalone Browser Window"
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          {/* Close button if modal or view-level */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Canvas Workspace */}
      <div className="flex-1 relative overflow-hidden flex">
        {/* The Infinite Canvas Container */}
        <div
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          style={{
            backgroundImage: `radial-gradient(circle, rgba(71, 85, 105, 0.3) 1px, transparent 1px)`,
            backgroundSize: `${Math.round(24 * zoom)}px ${Math.round(24 * zoom)}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
          className={`flex-1 relative h-full w-full overflow-hidden bg-slate-950 ${
            activeMode === "canvas" || spacePressed || isPanning ? "cursor-grab active:cursor-grabbing" : "cursor-default"
          }`}
        >
          {/* Zoom and Transform Wrapper */}
          <div
            className="absolute origin-center transition-transform duration-75"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "center center",
              left: "50%",
              top: "50%",
              marginLeft: isMatrixMode ? `-${(1280 + 768 + 390 + 160) / 2}px` : `-${activeDims.width / 2}px`,
              marginTop: isMatrixMode ? `-512px` : `-${activeDims.height / 2}px`,
            }}
          >
            {/* MATRIX MODE: Render Desktop, Tablet, Mobile side-by-side */}
            {isMatrixMode ? (
              <div className="flex items-start gap-12">
                {/* 1. Desktop Frame */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
                    <span className="font-semibold text-white">Desktop</span>
                    <span>1280 × 800</span>
                  </div>
                  <div
                    className="relative bg-slate-900 border border-slate-700 shadow-2xl rounded-xl overflow-hidden flex flex-col"
                    style={{ width: 1280, height: 800 }}
                  >
                    {/* Desktop Browser Chrome */}
                    <div className="h-9 px-4 bg-slate-800 border-b border-slate-700 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-1.5">
                        <div className="w-3 h-3 rounded-full bg-rose-500/80"></div>
                        <div className="w-3 h-3 rounded-full bg-amber-500/80"></div>
                        <div className="w-3 h-3 rounded-full bg-emerald-500/80"></div>
                      </div>
                      <div className="flex-1 max-w-sm h-6 bg-slate-950/70 rounded-md border border-slate-700/60 px-3 flex items-center text-[11px] font-mono text-slate-300 truncate">
                        {effectivePreviewSrc}
                      </div>
                      <div className="text-slate-500 text-xs font-mono">1280px</div>
                    </div>
                    <div className="relative flex-1 w-full bg-white">
                      {(activeMode === "canvas" || spacePressed || isPanning) && (
                        <div className="absolute inset-0 z-20 bg-transparent" />
                      )}
                      <iframe
                        key={`matrix-desktop-${reloadKey}`}
                        src={effectivePreviewSrc}
                        title="Desktop Preview"
                        className="w-full h-full border-0"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Tablet Frame */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
                    <span className="font-semibold text-white">Tablet (iPad)</span>
                    <span>768 × 1024</span>
                  </div>
                  <div
                    className="relative bg-slate-900 border border-slate-700 shadow-2xl rounded-[28px] overflow-hidden flex flex-col p-2.5"
                    style={{ width: 768, height: 1024 }}
                  >
                    <div className="relative flex-1 w-full rounded-2xl overflow-hidden bg-white">
                      {(activeMode === "canvas" || spacePressed || isPanning) && (
                        <div className="absolute inset-0 z-20 bg-transparent" />
                      )}
                      <iframe
                        key={`matrix-tablet-${reloadKey}`}
                        src={effectivePreviewSrc}
                        title="Tablet Preview"
                        className="w-full h-full border-0"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Mobile Frame */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
                    <span className="font-semibold text-white">Mobile (iPhone 16)</span>
                    <span>390 × 844</span>
                  </div>
                  <div
                    className="relative bg-slate-900 border border-slate-700 shadow-2xl rounded-[40px] overflow-hidden flex flex-col p-3"
                    style={{ width: 390, height: 844 }}
                  >
                    {/* Dynamic Island */}
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 w-24 h-5 bg-black rounded-full z-30 pointer-events-none" />
                    <div className="relative flex-1 w-full rounded-[30px] overflow-hidden bg-white">
                      {(activeMode === "canvas" || spacePressed || isPanning) && (
                        <div className="absolute inset-0 z-20 bg-transparent" />
                      )}
                      <iframe
                        key={`matrix-mobile-${reloadKey}`}
                        src={effectivePreviewSrc}
                        title="Mobile Preview"
                        className="w-full h-full border-0"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* SINGLE DEVICE VIEW */
              <div
                className={`relative shadow-2xl transition-all ${
                  showBezel
                    ? activePreset === "mobile"
                      ? "p-3 bg-slate-900 border-2 border-slate-700 rounded-[44px] shadow-indigo-500/5"
                      : activePreset === "tablet"
                      ? "p-3.5 bg-slate-900 border-2 border-slate-700 rounded-[32px] shadow-indigo-500/5"
                      : "bg-slate-900 border border-slate-700 rounded-xl overflow-hidden"
                    : "border border-slate-700 bg-white"
                }`}
                style={{ width: activeDims.width, height: activeDims.height }}
              >
                {/* Desktop Browser Header Bar */}
                {showBezel && (activePreset === "desktop" || activePreset === "laptop" || activePreset === "custom") && (
                  <div className="h-10 px-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-4">
                    {/* Traffic Lights */}
                    <div className="flex items-center gap-1.5">
                      <div className="w-3 h-3 rounded-full bg-rose-500/90 shadow-sm"></div>
                      <div className="w-3 h-3 rounded-full bg-amber-500/90 shadow-sm"></div>
                      <div className="w-3 h-3 rounded-full bg-emerald-500/90 shadow-sm"></div>
                    </div>

                    {/* Window URL Bar */}
                    <div className="flex-1 max-w-lg h-7 bg-slate-950/80 rounded-md border border-slate-800 px-3 flex items-center justify-between text-xs font-mono text-slate-300">
                      <span className="truncate">{effectivePreviewSrc}</span>
                      <button
                        type="button"
                        onClick={handleCopyUrl}
                        className="text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                        title="Copy URL"
                      >
                        {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {/* Dimensions Pill */}
                    <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2">
                      <span>{activeDims.width} × {activeDims.height}</span>
                      <span className="text-slate-600">|</span>
                      <span>{Math.round(zoom * 100)}%</span>
                    </div>
                  </div>
                )}

                {/* Mobile Dynamic Island Cutout */}
                {showBezel && activePreset === "mobile" && !isLandscape && (
                  <div className="absolute top-4 left-1/2 -translate-x-1/2 w-28 h-6 bg-black rounded-full z-30 pointer-events-none flex items-center justify-end px-3">
                    <div className="w-2.5 h-2.5 rounded-full bg-blue-900/60 ring-1 ring-blue-500/20" />
                  </div>
                )}

                {/* The Actual Preview Frame */}
                <div
                  className={`relative w-full overflow-hidden bg-white ${
                    showBezel
                      ? activePreset === "mobile"
                        ? "h-full rounded-[34px]"
                        : activePreset === "tablet"
                        ? "h-full rounded-[24px]"
                        : "h-[calc(100%-40px)]"
                      : "h-full"
                  }`}
                >
                  {/* Overlay when in canvas drag/pan mode to prevent iframe swallow */}
                  {(activeMode === "canvas" || spacePressed || isPanning) && (
                    <div
                      className="absolute inset-0 z-20 bg-transparent cursor-grab active:cursor-grabbing"
                      aria-label="Canvas Pan Interceptor"
                    />
                  )}

                  <iframe
                    ref={iframeRef}
                    key={`preview-frame-${reloadKey}`}
                    src={effectivePreviewSrc}
                    title="AgentForge Canvas Preview"
                    className="w-full h-full border-0 bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Floating Canvas Quick Controls (Zoom, Reset, Fit) */}
          <div className="absolute bottom-6 left-6 z-30 flex items-center gap-1.5 bg-slate-900/90 border border-slate-800 p-1 rounded-xl shadow-2xl backdrop-blur-md">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.2, Number((z - 0.1).toFixed(2))))}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>

            <span className="px-2 text-xs font-mono text-slate-300 font-semibold min-w-[50px] text-center">
              {Math.round(zoom * 100)}%
            </span>

            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.1).toFixed(2))))}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <div className="w-[1px] h-4 bg-slate-800 mx-0.5" />

            <button
              type="button"
              onClick={() => {
                setZoom(1.0);
                setPan({ x: 0, y: 0 });
              }}
              className="px-2 py-1 rounded-md text-xs font-mono text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Reset Zoom to 100%"
            >
              100%
            </button>

            <button
              type="button"
              onClick={fitToView}
              className="px-2 py-1 rounded-md text-xs font-medium text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10 transition-colors cursor-pointer flex items-center gap-1"
              title="Fit to Screen (⌘0)"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
          </div>

          {/* Floating Info Pill (Current Mode & Space shortcut helper) */}
          <div className="absolute bottom-6 right-6 z-30 flex items-center gap-2">
            <div className="bg-slate-900/90 border border-slate-800 px-3 py-1.5 rounded-xl shadow-xl backdrop-blur-md text-xs text-slate-400 flex items-center gap-2">
              <span className="flex h-2 w-2 rounded-full bg-emerald-400"></span>
              <span>
                Mode: <strong className="text-white capitalize">{activeMode}</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-[11px] text-slate-400">Hold Space to pan</span>
            </div>
          </div>
        </div>

        {/* Slide-over / Split Live Code Sandbox Drawer */}
        {showCodeEditor && (
          <div className="w-96 border-l border-slate-800 bg-slate-900/95 flex flex-col z-30 shadow-2xl backdrop-blur-md">
            <div className="h-12 px-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Code2 className="w-4 h-4 text-indigo-400" />
                <span>Live Code Sandbox</span>
              </div>
              <button
                type="button"
                onClick={() => setShowCodeEditor(false)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Template Selector */}
            <div className="p-3 border-b border-slate-800 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Presets</div>
              <div className="grid grid-cols-3 gap-1.5">
                {Object.entries(STARTER_TEMPLATES).map(([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectTemplate(key)}
                    className={`px-2 py-1.5 rounded-lg text-xs font-medium truncate transition-colors cursor-pointer ${
                      activeTemplateKey === key && sourceType === "sandbox"
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Code Editor Textarea */}
            <div className="flex-1 p-3 flex flex-col">
              <div className="flex items-center justify-between pb-2 text-[11px] text-slate-400 font-mono">
                <span>HTML / Tailwind v4</span>
                <span className="text-emerald-400">Instant Live Sync</span>
              </div>
              <textarea
                value={sandboxCode}
                onChange={(e) => setSandboxCode(e.target.value)}
                className="flex-1 w-full p-3 bg-slate-950 font-mono text-xs text-slate-200 border border-slate-800 rounded-lg outline-none focus:border-indigo-500 resize-none selection:bg-indigo-600/40"
                spellCheck={false}
              />
            </div>
          </div>
        )}

        {/* Collapsible Console Drawer */}
        {showConsole && (
          <div className="absolute bottom-0 left-0 right-0 h-64 border-t border-slate-800 bg-slate-950/95 z-40 flex flex-col shadow-2xl backdrop-blur-lg">
            <div className="h-10 px-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Terminal className="w-3.5 h-3.5 text-amber-400" />
                  <span>Preview Console</span>
                </div>
                <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded">
                  {(["all", "log", "warn", "error"] as const).map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setConsoleFilter(filter)}
                      className={`px-2 py-0.5 rounded text-[11px] capitalize cursor-pointer ${
                        consoleFilter === filter ? "bg-slate-700 text-white font-medium" : "text-slate-400"
                      }`}
                    >
                      {filter}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConsoleLogs([])}
                  className="text-[11px] text-slate-400 hover:text-white px-2 py-1 rounded bg-slate-800 cursor-pointer"
                >
                  Clear Logs
                </button>
                <button
                  type="button"
                  onClick={() => setShowConsole(false)}
                  className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Log Stream */}
            <div className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-1">
              {filteredLogs.length === 0 ? (
                <div className="text-slate-600 text-center py-8">No console output recorded from preview.</div>
              ) : (
                filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`flex items-start gap-2 py-1 px-2 rounded ${
                      log.level === "error"
                        ? "bg-rose-950/30 text-rose-300 border-l-2 border-rose-500"
                        : log.level === "warn"
                        ? "bg-amber-950/30 text-amber-300 border-l-2 border-amber-500"
                        : "text-slate-300 hover:bg-slate-900"
                    }`}
                  >
                    <span className="text-[10px] text-slate-500 shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                    <span
                      className={`uppercase text-[9px] font-bold px-1 py-0.2 rounded shrink-0 ${
                        log.level === "error"
                          ? "bg-rose-500/20 text-rose-400"
                          : log.level === "warn"
                          ? "bg-amber-500/20 text-amber-400"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {log.level}
                    </span>
                    <span className="flex-1 break-all select-text">{log.message}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
