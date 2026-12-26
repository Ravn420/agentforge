import React, { useMemo, useState } from "react";
import type { ModelCatalogItem } from "../data/catalog";
import { StatusBar, SubHeader } from "../components/CommonUI";
import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  getProviderKeyForModel,
  getProviderScopeId,
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";

export interface SystemPromptsDrawerProps {
  onClose: () => void;
  onOpenSidebar: () => void;
  models: ModelCatalogItem[];
  providers: Array<{ id: string; name: string; icon?: string; desc?: string }>;
  prompts: ModelSystemPromptMap;
  onEditModelPrompt: (modelId: string, label?: string) => void;
  onDeletePrompt: (modelId: string) => Promise<boolean>;
}

export const SystemPromptsDrawer: React.FC<SystemPromptsDrawerProps> = ({
  onClose,
  onOpenSidebar,
  models,
  providers,
  prompts,
  onEditModelPrompt,
  onDeletePrompt,
}) => {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"all" | "custom" | "providers" | "models">("all");

  const activeCustomCount = useMemo(
    () => Object.values(prompts).filter((p) => p.enabled && p.systemPrompt.trim()).length,
    [prompts]
  );

  const filteredProviders = useMemo(() => {
    if (tab === "models") return [];
    const q = search.trim().toLowerCase();
    const seen = new Set<string>();
    return providers.filter((p) => {
      if (!p?.id) return false;
      const pid = getProviderScopeId(p.id);
      if (seen.has(pid)) return false;
      seen.add(pid);
      const entry = prompts[pid];
      if (tab === "custom" && !entry) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (entry?.systemPrompt || "").toLowerCase().includes(q)
      );
    });
  }, [providers, prompts, search, tab]);

  const filteredModels = useMemo(() => {
    if (tab === "providers") return [];
    const q = search.trim().toLowerCase();
    const seen = new Set<string>();
    return models.filter((m) => {
      if (!m?.id || seen.has(m.id)) return false;
      seen.add(m.id);
      const entry = prompts[m.id];
      const provKey = getProviderKeyForModel(m.id);
      const provEntry = provKey ? prompts[getProviderScopeId(provKey)] : undefined;
      if (tab === "custom" && !entry) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        (entry?.systemPrompt || "").toLowerCase().includes(q) ||
        (provEntry?.systemPrompt || "").toLowerCase().includes(q)
      );
    });
  }, [models, prompts, search, tab]);

  return (
    <div className="absolute inset-0 z-[20] bg-white flex flex-col">
      <StatusBar />
      <SubHeader title="Model System Prompts" onBack={onClose} onOpenSidebar={onOpenSidebar} />

      <div className="px-4 py-3 border-b border-gray-100 bg-white space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11.5px] text-gray-500">
            Customize instructions for any connected model or set a default per provider.
          </p>
          <span className="text-[11px] font-mono tabular-nums text-emerald-700 shrink-0">
            {activeCustomCount} active
          </span>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search models, providers, or prompt text..."
          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-[12px] outline-none focus:border-slate-900 focus:bg-white transition-colors"
        />

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: "all", label: "All" },
              { id: "custom", label: `Custom (${Object.keys(prompts).length})` },
              { id: "providers", label: `Providers (${providers.length})` },
              { id: "models", label: `Models (${models.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 tabular-nums ${
                tab === item.id
                  ? "bg-slate-900 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {filteredProviders.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider px-0.5">
              Provider Defaults
            </h3>
            <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
              {filteredProviders.map((p) => {
                const scopeId = getProviderScopeId(p.id);
                const entry = prompts[scopeId];
                const preview = entry?.systemPrompt?.trim() || DEFAULT_CHAT_SYSTEM_PROMPT;
                return (
                  <div
                    key={scopeId}
                    className="p-3 flex items-start justify-between gap-3 hover:bg-gray-50/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onEditModelPrompt(scopeId, `${p.name} (All models)`)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] shrink-0">{p.icon || "🤖"}</span>
                        <span className="text-[13px] font-semibold text-gray-900 truncate">
                          {p.name}
                        </span>
                        {entry?.jailbreakEnabled && (
                          <span className="text-[10px] font-mono text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded shrink-0 font-semibold">
                            🔓 Jailbreak
                          </span>
                        )}
                        {entry?.enabled ? (
                          <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                            Custom
                          </span>
                        ) : entry ? (
                          <span className="text-[10px] font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">
                            Paused
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-gray-400 shrink-0">
                            Default
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 font-mono truncate mt-1">
                        {preview}
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditModelPrompt(scopeId, `${p.name} (All models)`)}
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 text-[11px] font-medium text-gray-800 cursor-pointer"
                      >
                        Edit
                      </button>
                      {entry && (
                        <button
                          type="button"
                          onClick={() => onDeletePrompt(scopeId)}
                          className="px-2 py-1.5 rounded-lg text-[11px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Reset provider prompt"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {filteredModels.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider px-0.5">
              Connected Models
            </h3>
            <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
              {filteredModels.map((m) => {
                const entry = prompts[m.id];
                const effective = resolveEffectiveSystemPrompt(m.id, prompts);
                return (
                  <div
                    key={m.id}
                    className="p-3 flex items-start justify-between gap-3 hover:bg-gray-50/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onEditModelPrompt(m.id, m.name)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-semibold text-gray-900 truncate">
                          {m.name}
                        </span>
                        <span className="text-[10.5px] text-gray-400">· {m.provider}</span>
                        {entry?.jailbreakEnabled && (
                          <span className="text-[10px] font-mono text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded shrink-0 font-semibold">
                            🔓 Jailbreak
                          </span>
                        )}
                        {effective.source === "model" && (
                          <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                            Custom
                          </span>
                        )}
                        {entry && !entry.enabled && (
                          <span className="text-[10px] font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">
                            Paused
                          </span>
                        )}
                        {effective.source === "provider" && (
                          <span className="text-[10px] font-mono text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded shrink-0">
                            Inherited
                          </span>
                        )}
                        {effective.jailbreakEnabled && effective.source !== "model" && !entry?.jailbreakEnabled && (
                          <span className="text-[10px] font-mono text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded shrink-0 font-semibold">
                            🔓 Jailbreak
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 font-mono truncate mt-1">
                        {effective.prompt}
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditModelPrompt(m.id, m.name)}
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 text-[11px] font-medium text-gray-800 cursor-pointer"
                      >
                        Edit
                      </button>
                      {entry && (
                        <button
                          type="button"
                          onClick={() => onDeletePrompt(m.id)}
                          className="px-2 py-1.5 rounded-lg text-[11px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Reset model prompt"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {filteredProviders.length === 0 && filteredModels.length === 0 && (
          <div className="py-10 text-center text-[12px] text-gray-400">
            {tab === "custom"
              ? "No custom system prompts saved yet. Switch to All to edit any model."
              : `No models or providers match "${search}".`}
          </div>
        )}
      </div>
    </div>
  );
};
