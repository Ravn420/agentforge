import React, { useState } from "react";
import type { ModelCatalogItem } from "../data/catalog";

interface ModelSelectorMenuProps {
  models: ModelCatalogItem[];
  selectedModel: string;
  onSelect: (modelId: string) => void;
  onClose: () => void;
  isInline?: boolean;
}

export const ModelSelectorMenu: React.FC<ModelSelectorMenuProps> = ({
  models,
  selectedModel,
  onSelect,
  onClose,
  isInline = false,
}) => {
  const [filterCat, setFilterCat] = useState<"all" | "free" | "agentrouter" | "venice" | "copilot" | "hosted">("all");
  const [search, setSearch] = useState("");

  const filtered = models.filter((m) => {
    if (filterCat === "free" && m.badge !== "Free") return false;
    if (filterCat === "agentrouter" && m.badge !== "AgentRouter") return false;
    if (filterCat === "venice" && m.badge !== "Venice") return false;
    if (filterCat === "copilot" && m.badge !== "Copilot") return false;
    if (filterCat === "hosted" && m.badge !== "Hosted") return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        m.access.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const tabs: Array<{ id: typeof filterCat; label: string; count: number }> = [
    { id: "all", label: "All", count: models.length },
    { id: "free", label: "Free", count: models.filter((m) => m.badge === "Free").length },
    { id: "agentrouter", label: "AgentRouter", count: models.filter((m) => m.badge === "AgentRouter").length },
    { id: "venice", label: "Venice", count: models.filter((m) => m.badge === "Venice").length },
    { id: "copilot", label: "Copilot", count: models.filter((m) => m.badge === "Copilot").length },
    { id: "hosted", label: "Hosted", count: models.filter((m) => m.badge === "Hosted").length },
  ];

  return (
    <div
      className={
        isInline
          ? "w-full bg-white p-2 text-left"
          : "absolute bottom-full left-0 mb-2 w-[310px] sm:w-[340px] bg-white rounded-2xl border border-gray-200 shadow-xl overflow-hidden z-[80] p-2.5 text-left"
      }
    >
      {!isInline && (
        <div className="px-1.5 pb-2 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="text-[12.5px] font-semibold text-gray-900">Select Model</span>
            <span className="text-[10.5px] tabular-nums font-mono text-gray-400">· {models.length}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 text-[11px] px-1.5 py-0.5 rounded-md hover:bg-gray-100 cursor-pointer"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
      )}

      <div className="pt-2 pb-1.5 px-0.5">
        <div className="relative flex items-center">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter models or providers..."
            className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-[12px] outline-none focus:border-slate-900 focus:bg-white transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2 text-gray-400 hover:text-gray-600 text-[11px] cursor-pointer"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto py-1 px-0.5">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterCat(tab.id)}
            className={`px-2 py-1 text-[10.5px] rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 tabular-nums ${
              filterCat === tab.id
                ? "bg-slate-900 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      <div className="max-h-[230px] overflow-y-auto divide-y divide-gray-100 mt-1 pr-0.5">
        {filtered.length === 0 ? (
          <div className="py-6 text-center text-[11.5px] text-gray-400">
            No models match "{search}"
          </div>
        ) : (
          filtered.map((m) => {
            const isSelected = selectedModel === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onSelect(m.id);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 text-left transition-colors text-[12px] cursor-pointer ${
                  isSelected ? "bg-blue-50/70 text-blue-950 font-semibold" : "hover:bg-gray-50 text-gray-800"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate">{m.name}</span>
                    <span className="text-[10.5px] text-gray-400 font-normal shrink-0">· {m.provider}</span>
                  </div>
                  <div className="text-[10.5px] text-gray-500 font-normal truncate mt-0.5">
                    {m.access}
                  </div>
                </div>
                {isSelected ? (
                  <span className="text-blue-600 font-bold ml-2 text-[13px] shrink-0">✓</span>
                ) : (
                  <span className="text-[10px] font-mono text-gray-400 shrink-0 ml-2">{m.badge}</span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
