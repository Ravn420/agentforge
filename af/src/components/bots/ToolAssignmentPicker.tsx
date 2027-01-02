import React, { useMemo, useState } from "react";
import type { BotToolMeta } from "../../shared/botTypes";

type ToolCategoryKey = "workspace" | "planning" | "unity" | "gamedev" | "external" | "other";

const CATEGORY_ORDER: Array<{ key: ToolCategoryKey; label: string }> = [
  { key: "workspace", label: "Workspace & Memory" },
  { key: "planning", label: "Planning & Brain" },
  { key: "unity", label: "Unity" },
  { key: "gamedev", label: "Game Dev Connectors" },
  { key: "external", label: "External Agents" },
  { key: "other", label: "Other" },
];

function categorizeTool(toolId: string): ToolCategoryKey {
  if (toolId.startsWith("workspace_") || toolId.startsWith("memory_")) return "workspace";
  if (
    toolId.startsWith("kanban_") ||
    toolId.startsWith("brain_") ||
    toolId === "agentforge_status" ||
    toolId === "skill_fork"
  ) {
    return "planning";
  }
  if (toolId.startsWith("unity_")) return "unity";
  if (toolId.startsWith("gamedev_")) return "gamedev";
  if (toolId.startsWith("delegate_")) return "external";
  return "other";
}

interface ToolAssignmentPickerProps {
  tools: BotToolMeta[];
  selectedToolIds: string[];
  onChange: (nextIds: string[]) => void;
  onResetToAll?: () => void;
  helperText?: string;
  emptyWarning?: string;
  maxHeightClass?: string;
}

export const ToolAssignmentPicker: React.FC<ToolAssignmentPickerProps> = ({
  tools,
  selectedToolIds,
  onChange,
  onResetToAll,
  helperText,
  emptyWarning = "No tools assigned — replies will be text only.",
  maxHeightClass = "max-h-72",
}) => {
  const [query, setQuery] = useState("");
  const selectedSet = useMemo(() => new Set(selectedToolIds), [selectedToolIds]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tools;
    return tools.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [tools, query]);

  const grouped = useMemo(() => {
    const map = new Map<ToolCategoryKey, BotToolMeta[]>();
    for (const tool of filteredTools) {
      const key = categorizeTool(tool.id);
      const list = map.get(key) || [];
      list.push(tool);
      map.set(key, list);
    }
    return CATEGORY_ORDER.filter((c) => (map.get(c.key)?.length || 0) > 0).map((c) => ({
      ...c,
      items: map.get(c.key) || [],
    }));
  }, [filteredTools]);

  const toggleTool = (toolId: string) => {
    if (selectedSet.has(toolId)) {
      onChange(selectedToolIds.filter((id) => id !== toolId));
    } else {
      onChange([...selectedToolIds, toolId]);
    }
  };

  const toggleCategory = (items: BotToolMeta[]) => {
    const allChecked = items.every((t) => selectedSet.has(t.id));
    if (allChecked) {
      const removeSet = new Set(items.map((t) => t.id));
      onChange(selectedToolIds.filter((id) => !removeSet.has(id)));
    } else {
      const next = new Set(selectedToolIds);
      for (const item of items) next.add(item.id);
      onChange(Array.from(next));
    }
  };

  const activeCount = tools.filter((t) => selectedSet.has(t.id)).length;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12px] text-slate-500 min-w-0">
          <span className="font-medium text-slate-700 tabular-nums">
            {activeCount} of {tools.length}
          </span>{" "}
          assigned
          {helperText ? <span className="text-slate-400"> · {helperText}</span> : null}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onChange(tools.map((t) => t.id))}
            className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Select all
          </button>
          <button
            type="button"
            onClick={() => onChange([])}
            className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Clear
          </button>
          {onResetToAll ? (
            <button
              type="button"
              onClick={onResetToAll}
              className="px-2.5 py-1 rounded-md text-[11.5px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset to all
            </button>
          ) : null}
        </div>
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter tools by name or description..."
        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
      />

      {activeCount === 0 && (
        <p className="text-[12px] text-amber-700">{emptyWarning}</p>
      )}

      <div
        className={`${maxHeightClass} overflow-y-auto pr-1 space-y-3 border border-slate-200 rounded-lg p-3 bg-white`}
      >
        {grouped.length === 0 ? (
          <p className="text-[12px] text-slate-500 text-center py-4">
            No tools match &ldquo;{query.trim()}&rdquo;
          </p>
        ) : (
          grouped.map((group) => {
            const groupCheckedCount = group.items.filter((t) => selectedSet.has(t.id)).length;
            const allGroupChecked = groupCheckedCount === group.items.length;
            return (
              <div key={group.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                  <span className="text-[12px] font-semibold text-slate-700">
                    {group.label}{" "}
                    <span className="font-normal text-slate-400 tabular-nums">
                      ({groupCheckedCount}/{group.items.length})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleCategory(group.items)}
                    className="text-[11.5px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {allGroupChecked ? "Clear group" : "Select group"}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {group.items.map((tool) => {
                    const checked = selectedSet.has(tool.id);
                    return (
                      <label
                        key={tool.id}
                        className={`flex items-start gap-2 px-2.5 py-2 rounded-lg border text-[12px] cursor-pointer transition-colors ${
                          checked
                            ? "border-slate-300 bg-slate-50"
                            : "border-slate-100 hover:bg-slate-50/70"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTool(tool.id)}
                          className="mt-0.5 shrink-0"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="font-medium text-slate-900">{tool.name}</span>
                            {tool.requireApproval ? (
                              <span className="text-[11px] text-amber-700">approval</span>
                            ) : null}
                          </span>
                          <span className="block text-[11px] text-slate-500 line-clamp-1">
                            {tool.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
