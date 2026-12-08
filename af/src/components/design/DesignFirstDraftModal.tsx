import React, { useState } from "react";
import { DESIGN_KIT_PRESETS, type DesignKitId, type DesignViewport } from "../../shared/figmaTypes";

interface DesignFirstDraftModalProps {
  open: boolean;
  aiBusy: boolean;
  prompt: string;
  kit: DesignKitId;
  viewport: DesignViewport;
  mode: "light" | "dark";
  onPromptChange: (value: string) => void;
  onKitChange: (kit: DesignKitId) => void;
  onViewportChange: (vp: DesignViewport) => void;
  onModeChange: (mode: "light" | "dark") => void;
  onClose: () => void;
  onSubmit: () => void;
}

interface CuratedPreset {
  id: string;
  label: string;
  prompt: string;
  kit: DesignKitId;
  viewport: DesignViewport;
  mode: "light" | "dark";
}

const CURATED_PRESETS: CuratedPreset[] = [
  {
    id: "saas-ops",
    label: "📊 SaaS Cloud Observability",
    prompt:
      "Enterprise cloud observability console with 3-zone top navigation, command header with time range tabs, 4 KPI cards (P95 latency, availability, throughput, error budget), active microservices deployment data table with status badges, and incident audit log.",
    kit: "saas-wireframe",
    viewport: "desktop",
    mode: "light",
  },
  {
    id: "crypto-terminal",
    label: "💳 Fintech & Crypto Terminal",
    prompt:
      "High-density dark mode crypto trading terminal with net asset value hero card ($142.8k, +6.24%), quick send/swap action row, 3 asset trend cards (BTC, ETH, SOL), and live order book ledger with realistic trade volumes.",
    kit: "saas-wireframe",
    viewport: "desktop",
    mode: "dark",
  },
  {
    id: "ecommerce-store",
    label: "🛍️ Luxury E-Commerce Storefront",
    prompt:
      "Editorial architectural lighting and design object storefront with 3-zone top bar, curated hero banner with CTA buttons, category filter tabs, 3-column product showcase cards with star ratings and Add to Bag buttons, and trust proof metrics.",
    kit: "simple-ds",
    viewport: "desktop",
    mode: "light",
  },
  {
    id: "ai-dev-hub",
    label: "⚡ AI Developer Console",
    prompt:
      "AI inference platform dashboard with API key quota card, model latency meters, token consumption histogram, 4 live deployment endpoints table, and real-time inference request stream.",
    kit: "saas-wireframe",
    viewport: "desktop",
    mode: "dark",
  },
  {
    id: "mobile-banking",
    label: "📱 Mobile Banking Hub",
    prompt:
      "Modern 390px mobile banking wallet with user greeting header, virtual debit card preview ($24,680.50), 4 circular quick actions (Send, Request, Pay, Analytics), recent merchant activity feed, and fixed 4-tab bottom navigation bar.",
    kit: "mobile-app",
    viewport: "mobile",
    mode: "light",
  },
];

export const DesignFirstDraftModal: React.FC<DesignFirstDraftModalProps> = ({
  open,
  aiBusy,
  prompt,
  kit,
  viewport,
  mode,
  onPromptChange,
  onKitChange,
  onViewportChange,
  onModeChange,
  onClose,
  onSubmit,
}) => {
  const [enhancedTip, setEnhancedTip] = useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !aiBusy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [aiBusy, onClose, open]);

  const handleApplyPreset = (p: CuratedPreset) => {
    onPromptChange(p.prompt);
    onKitChange(p.kit);
    onViewportChange(p.viewport);
    onModeChange(p.mode);
    setEnhancedTip(`Loaded preset: ${p.label}`);
    setTimeout(() => setEnhancedTip(null), 3000);
  };

  const handleEnhancePrompt = () => {
    const raw = prompt.trim();
    if (!raw) {
      onPromptChange(
        "Modern analytics dashboard with a 3-zone top navigation bar, command header with time filter tabs, 4 KPI metric cards with trend indicators, active data table with status tags, and recent activity timeline."
      );
      setEnhancedTip("Injected complete 5-section UI architecture!");
      setTimeout(() => setEnhancedTip(null), 3000);
      return;
    }

    const lower = raw.toLowerCase();
    let enhanced = raw;
    if (/crypto|coin|token|wallet|trade|stock|fintech/i.test(lower)) {
      enhanced = `${raw}. Include: 3-zone top nav bar with wallet connection; total portfolio balance hero card ($142.8k, +6.24%) with deposit/swap buttons; 3 asset trend cards (BTC, ETH, SOL) with percentage deltas; live order book ledger with formatted prices; and settlement timeline.`;
    } else if (/store|shop|cart|product|retail|shoe|apparel/i.test(lower)) {
      enhanced = `${raw}. Include: top bar with brand wordmark and cart counter; curated hero banner with primary/secondary CTAs; category filter tabs; 3-column product showcase cards with prices ($129.00), ratings (4.9 ★), and Add to Bag buttons; and trust proof metrics.`;
    } else if (/mobile|ios|android|touch/i.test(lower) || viewport === "mobile") {
      enhanced = `${raw}. Include: mobile app bar with user avatar and notification bell; virtual card preview with balance; 4 circular quick action buttons; recent transaction activity feed; and fixed 4-tab bottom navigation bar.`;
    } else {
      enhanced = `${raw}. Include: 3-zone top navigation bar (brand, 4 nav links, primary action); command header with time range tabs (24h, 7d, 30d); 4 KPI metric cards with icons and percentage deltas; active microservices data table with status badges; and incident audit log.`;
    }

    onPromptChange(enhanced);
    setEnhancedTip("✨ Prompt enhanced with 5-section UI architecture!");
    setTimeout(() => setEnhancedTip(null), 3000);
  };

  if (!open) return null;

  return (
    <div
      onClick={() => !aiBusy && onClose()}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-draft-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-5 space-y-4 text-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              <h2 id="first-draft-modal-title" className="text-[16px] font-bold tracking-tight text-slate-900">
                First Draft AI · Design Studio
              </h2>
            </div>
            <p className="text-[12px] text-slate-500 mt-1">
              Assemble production-grade Figma Auto Layout scene graphs with strict token discipline, responsive constraints, and authentic copy.
            </p>
          </div>
          <button
            type="button"
            disabled={aiBusy}
            onClick={onClose}
            aria-label="Close modal"
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 text-[14px] flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
          >
            ✕
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700">UI Prompt & Specifications</span>
            <button
              type="button"
              disabled={aiBusy}
              onClick={handleEnhancePrompt}
              className="text-sky-600 hover:text-sky-700 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
              title="Add 5-zone UI architecture guidelines to your prompt"
            >
              <span>✨ Enhance Prompt</span>
            </button>
          </div>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && prompt.trim() && !aiBusy) {
                e.preventDefault();
                onSubmit();
              }
            }}
            placeholder="e.g. Enterprise B2B observability console with navigation bar, 4 KPI metric cards, active deployment status table, and recent incidents..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] outline-none focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 resize-none transition-colors text-slate-900 placeholder:text-slate-400"
          />
          {enhancedTip && (
            <p className="text-[11px] text-emerald-600 font-medium animate-in fade-in duration-200">
              {enhancedTip}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-slate-700 block">Curated Domain Presets</span>
          <div className="flex flex-wrap gap-1.5">
            {CURATED_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyPreset(p)}
                className="text-[11px] px-2.5 py-1 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer text-left transition-colors font-medium"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-700 block">Design System Kit</span>
            <select
              value={kit}
              onChange={(e) => onKitChange(e.target.value as DesignKitId)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[12px] font-medium outline-none focus:border-sky-500 text-slate-900"
            >
              {Object.values(DESIGN_KIT_PRESETS).map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-700 block">Target Viewport</span>
            <select
              value={viewport}
              onChange={(e) => onViewportChange(e.target.value as DesignViewport)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[12px] font-medium outline-none focus:border-sky-500 text-slate-900"
            >
              <option value="desktop">Desktop (1200px)</option>
              <option value="tablet">Tablet (768px)</option>
              <option value="mobile">Mobile (390px)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-700 block">Color Theme</span>
            <select
              value={mode}
              onChange={(e) => onModeChange(e.target.value as "light" | "dark")}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[12px] font-medium outline-none focus:border-sky-500 text-slate-900"
            >
              <option value="light">Light Mode</option>
              <option value="dark">Dark Mode</option>
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="text-[11px] text-slate-600 hidden sm:inline">
            Zero-pill metadata · 60-30-10 color allocation · Auto Layout
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={aiBusy}
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-[12px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={aiBusy || !prompt.trim()}
              onClick={onSubmit}
              className="px-4 py-2 rounded-lg bg-[#0d99ff] hover:bg-sky-600 text-white text-[12px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap shadow-sm"
            >
              {aiBusy ? "Generating scene graph…" : "Generate First Draft"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
