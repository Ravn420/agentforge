import React from "react";
import { ICONS } from "./Icons";

export function StatusPill({ st, label }: { st: string; label?: string }) {
  const text = label || (st === "done" ? "Done" : st.charAt(0).toUpperCase() + st.slice(1));
  return (
    <span
      className={`shrink-0 text-[11px] font-medium ${
        st === "done" ? "text-emerald-700" : st === "working" ? "text-blue-600" : "text-slate-500"
      }`}
    >
      {st === "done" && <span className="mr-1">✓</span>}
      {text}
    </span>
  );
}

export function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      aria-pressed={on}
      className={`w-10 h-6 rounded-xl flex items-center px-0.5 transition-colors cursor-pointer shrink-0 ${
        on ? "bg-blue-600" : "bg-gray-200"
      }`}
    >
      <span
        className={`w-5 h-5 rounded-xl bg-white shadow transition-transform ${
          on ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export function Cite({ n }: { n: number }) {
  return (
    <sup className="ml-0.5 inline-flex items-center justify-center min-w-[15px] h-[15px] px-0.5 rounded bg-blue-100 text-blue-700 text-[9px] font-bold align-super cursor-pointer hover:bg-blue-200 transition-colors">
      {n}
    </sup>
  );
}

export function StatusBar() {
  return (
    <div className="flex items-center justify-between px-6 pt-3.5 pb-1 text-[12.5px] font-semibold text-gray-900 tabular-nums shrink-0">
      <span>2:38</span>
      <div className="flex items-center gap-1.5 text-gray-900" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
          <path d="M2 22h20V2L2 22z" opacity="0.9" />
        </svg>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
          <path d="M12 18.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm-4.2-4.7l1.8 1.8a3.4 3.4 0 0 1 4.8 0l1.8-1.8a6 6 0 0 0-8.4 0zM4 10l1.8 1.8a9.9 9.9 0 0 1 12.4 0L20 10a12.4 12.4 0 0 0-16 0z" />
        </svg>
        <svg viewBox="0 0 26 24" width="22" height="16" fill="none">
          <rect x="1" y="8" width="20" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
          <rect x="3" y="10" width="14" height="6" rx="1" fill="currentColor" />
          <path d="M23 11v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}

export function SubHeader({
  title,
  onBack,
  onOpenSidebar,
  action,
}: {
  title: string;
  onBack: () => void;
  onOpenSidebar: () => void;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between px-4 py-2.5 text-gray-800 border-b border-gray-100 relative z-10 bg-white shrink-0">
      <div className="flex items-center gap-1 shrink-0">
        <button type="button" onClick={onBack} className="p-2 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer" aria-label="Back">
          {ICONS.back}
        </button>
        <button type="button" onClick={onOpenSidebar} className="p-2 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer" aria-label="Open sidebar menu">
          {ICONS.menu}
        </button>
      </div>
      <span className="text-[15px] font-semibold text-gray-900 truncate mx-2 flex-1 text-center">{title}</span>
      <div className="min-w-[66px] flex justify-end shrink-0">{action || <span className="w-[66px]" />}</div>
    </div>
  );
}
