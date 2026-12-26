import React, { useMemo, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type { BrainEntry, BrainEntryCategory, BrainSettings } from "../../shared/botTypes";

type BrainFilter = "all" | "pinned" | BrainEntryCategory;

const CATEGORY_LABELS: Record<BrainEntryCategory, string> = {
  fact: "Fact",
  decision: "Decision",
  preference: "Preference",
  procedure: "Rule",
  context: "Context",
};

const FILTER_OPTIONS: Array<{ id: BrainFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "pinned", label: "Pinned" },
  { id: "fact", label: "Facts" },
  { id: "decision", label: "Decisions" },
  { id: "procedure", label: "Rules" },
  { id: "preference", label: "Preferences" },
  { id: "context", label: "Context" },
];

interface BotBrainTabProps {
  entries: BrainEntry[];
  settings: BrainSettings;
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export const BotBrainTab: React.FC<BotBrainTabProps> = ({
  entries,
  settings,
  onRefresh,
  notify,
}) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BrainFilter>("all");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<BrainEntryCategory>("fact");
  const [tagsText, setTagsText] = useState("");
  const [content, setContent] = useState("");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [maxInjectedDraft, setMaxInjectedDraft] = useState(String(settings.maxInjectedEntries));
  const [savingSettings, setSavingSettings] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter === "pinned" && !entry.pinned) return false;
      if (filter !== "all" && filter !== "pinned" && entry.category !== filter) return false;
      if (!q) return true;
      const hay = `${entry.title} ${entry.content} ${entry.authorName} ${entry.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [entries, filter, query]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setCategory("fact");
    setTagsText("");
    setContent("");
    setPinned(false);
    setShowForm(false);
  };

  const openCreate = () => {
    setEditingId(null);
    setTitle("");
    setCategory("fact");
    setTagsText("");
    setContent("");
    setPinned(false);
    setShowForm(true);
  };

  const openEdit = (entry: BrainEntry) => {
    setEditingId(entry.id);
    setTitle(entry.title);
    setCategory(entry.category);
    setTagsText(entry.tags.join(", "));
    setContent(entry.content);
    setPinned(entry.pinned);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      notify("Enter a title and note content");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        content: content.trim(),
        category,
        tags: tagsText,
        pinned,
      };
      if (editingId) {
        await botsApi.updateBrainEntry(editingId, payload);
        notify("Note updated");
      } else {
        await botsApi.addBrainEntry(payload);
        notify("Note saved to Brain");
      }
      resetForm();
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || "Could not save note");
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (entry: BrainEntry) => {
    try {
      await botsApi.updateBrainEntry(entry.id, { pinned: !entry.pinned });
      await onRefresh();
      notify(entry.pinned ? "Note unpinned" : "Note pinned for every bot turn");
    } catch (err: any) {
      notify(err?.message || "Could not update note");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await botsApi.deleteBrainEntry(id);
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      await onRefresh();
      notify("Note deleted");
    } catch (err: any) {
      notify(err?.message || "Could not delete note");
    }
  };

  const handleToggleSetting = async (
    key: "enabled" | "requireApprovalForBotWrites" | "blockSecrets",
    value: boolean
  ) => {
    setSavingSettings(true);
    try {
      await botsApi.updateBrainSettings({ [key]: value });
      await onRefresh();
      notify("Brain settings updated");
    } catch (err: any) {
      notify(err?.message || "Could not update settings");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveMaxInjected = async () => {
    const parsed = Number.parseInt(maxInjectedDraft, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 20) {
      notify("Enter a number between 1 and 20");
      setMaxInjectedDraft(String(settings.maxInjectedEntries));
      return;
    }
    setSavingSettings(true);
    try {
      await botsApi.updateBrainSettings({ maxInjectedEntries: parsed });
      await onRefresh();
      notify("Brain settings updated");
    } catch (err: any) {
      notify(err?.message || "Could not update settings");
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-slate-500">
          Shared notes available to every bot.
        </p>
        <button
          type="button"
          onClick={() => (showForm && !editingId ? resetForm() : openCreate())}
          className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer shrink-0"
        >
          {showForm && !editingId ? "Cancel" : "New note"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-slate-900">
              {editingId ? "Edit note" : "New shared note"}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              maxLength={120}
              className="sm:col-span-6 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 focus:outline-none text-[13px] text-slate-900"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as BrainEntryCategory)}
              className="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 focus:outline-none text-[13px] text-slate-900"
            >
              {(Object.keys(CATEGORY_LABELS) as BrainEntryCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Tags (comma-separated)"
              className="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 focus:outline-none text-[13px] text-slate-900"
            />
          </div>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write a fact, decision, preference, or rule all bots should follow."
            rows={4}
            maxLength={4000}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 focus:outline-none text-[13px] text-slate-900 resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-[12.5px] text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              Pin to every bot turn
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer disabled:opacity-45"
              >
                {saving ? "Saving..." : "Save note"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                filter === opt.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notes..."
          className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-slate-400 focus:outline-none text-[12.5px] text-slate-900"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 rounded-xl border border-slate-200 bg-white text-center text-[13px] text-slate-500">
          {entries.length === 0
            ? "No shared notes yet. Add a note to share context across every bot."
            : "No notes match your search."}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {filtered.map((entry) => (
            <div
              key={entry.id}
              className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h3 className="text-[13.5px] font-semibold text-slate-900">
                    {entry.title}
                  </h3>
                  <span className="text-[11.5px] text-slate-500">
                    {CATEGORY_LABELS[entry.category]}
                  </span>
                  <span className="text-[11.5px] text-slate-400">
                    by {entry.authorName}
                  </span>
                  {entry.pinned && (
                    <span className="text-[11.5px] font-medium text-slate-700">
                      Pinned
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-slate-600 leading-relaxed whitespace-pre-wrap break-words">
                  {entry.content}
                </p>
                {entry.tags.length > 0 && (
                  <p className="text-[11.5px] text-slate-400 pt-0.5">
                    {entry.tags.join(", ")}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleTogglePin(entry)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer"
                >
                  {entry.pinned ? "Unpin" : "Pin"}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(entry)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer"
                >
                  Edit
                </button>
                {confirmDeleteId === entry.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleDelete(entry.id)}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-medium cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1 rounded-md text-[12px] text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(entry.id)}
                    className="px-2.5 py-1 rounded-md text-[12px] font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => {
            setMaxInjectedDraft(String(settings.maxInjectedEntries));
            setShowSettings((v) => !v);
          }}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
        >
          <span className="text-[12.5px] font-medium text-slate-800">Settings</span>
          <span className="text-[12px] text-slate-400">
            {showSettings ? "Hide" : "Show"}
          </span>
        </button>

        {showSettings && (
          <div className="px-4 py-3.5 border-t border-slate-100 space-y-3">
            <label className="flex items-center justify-between gap-3 text-[12.5px] text-slate-700 cursor-pointer">
              <span>Share with all bots</span>
              <input
                type="checkbox"
                checked={settings.enabled}
                disabled={savingSettings}
                onChange={(e) => void handleToggleSetting("enabled", e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-[12.5px] text-slate-700 cursor-pointer">
              <span>Require approval for bot writes</span>
              <input
                type="checkbox"
                checked={settings.requireApprovalForBotWrites}
                disabled={savingSettings}
                onChange={(e) =>
                  void handleToggleSetting("requireApprovalForBotWrites", e.target.checked)
                }
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-[12.5px] text-slate-700 cursor-pointer">
              <span>Block secrets &amp; API keys</span>
              <input
                type="checkbox"
                checked={settings.blockSecrets}
                disabled={savingSettings}
                onChange={(e) => void handleToggleSetting("blockSecrets", e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
            </label>
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-[12.5px] text-slate-700">Max notes per turn</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={maxInjectedDraft}
                  onChange={(e) => setMaxInjectedDraft(e.target.value)}
                  className="w-16 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 focus:outline-none text-[12.5px] text-slate-900 text-center"
                />
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => void handleSaveMaxInjected()}
                  className="px-3 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer disabled:opacity-45"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
