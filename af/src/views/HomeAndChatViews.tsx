import React, { Suspense, lazy, useState } from "react";
import type { User } from "firebase/auth";
import type { ModelCatalogItem } from "../data/catalog";
import { SLASH_COMMANDS, CONNECTOR_GROUPS } from "../data/catalog";
import { FilePicker, AttachedFilePills, type AttachedFile } from "../FilePicker";
import { PWAInstallButton } from "../PWAInstallButton";
import { ICONS } from "../components/Icons";
import { StatusBar } from "../components/CommonUI";
import { ModelSelectorMenu } from "../components/ModelSelectorMenu";
import {
  DESIGN_KIT_PRESETS,
  type DesignKitId,
  type DesignViewport,
} from "../shared/figmaTypes";
import type { DesignStudioLaunchConfig } from "./DesignStudioView";
import {
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";

const MediaStudioModal = lazy(() =>
  import("../MediaStudioModal").then((m) => ({ default: m.MediaStudioModal }))
);

interface HomeViewProps {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onOpenSidebar: () => void;
  onOpenSettings: () => void;
  onOpenDesignStudio: (config: Omit<DesignStudioLaunchConfig, "nonce">) => void;
  showMediaStudio: boolean;
  setShowMediaStudio: (v: boolean) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  homeAttachedFiles: AttachedFile[];
  setHomeAttachedFiles: React.Dispatch<React.SetStateAction<AttachedFile[]>>;
  showCommandPalette: boolean;
  setShowCommandPalette: (v: boolean) => void;
  prompt: string;
  setPrompt: (p: string) => void;
  runSlash: (cmd: string) => boolean;
  handleSend: () => void;
  models: ModelCatalogItem[];
  selectedModel: string;
  currentModelObj: ModelCatalogItem;
  showModelMenu: boolean;
  setShowModelMenu: React.Dispatch<React.SetStateAction<boolean>>;
  onSelectModel: (modelId: string) => void;
  onUploadProgress: (filename: string, percent: number) => void;
  notify: (msg: string) => void;
  modelSystemPrompts?: ModelSystemPromptMap;
  onEditSystemPrompt?: (modelId: string, label?: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  authReady,
  authBusy,
  onSignIn,
  onOpenSidebar,
  onOpenSettings,
  onOpenDesignStudio,
  showMediaStudio,
  setShowMediaStudio,
  activeTab,
  setActiveTab,
  homeAttachedFiles,
  setHomeAttachedFiles,
  showCommandPalette,
  setShowCommandPalette,
  prompt,
  setPrompt,
  runSlash,
  handleSend,
  models,
  selectedModel,
  currentModelObj,
  showModelMenu,
  setShowModelMenu,
  onSelectModel,
  onUploadProgress,
  notify,
  modelSystemPrompts = {},
  onEditSystemPrompt,
}) => {
  const hasCustomPrompt = resolveEffectiveSystemPrompt(selectedModel, modelSystemPrompts).hasCustom;
  const [designPrompt, setDesignPrompt] = useState("");
  const [designKit, setDesignKit] = useState<DesignKitId>("simple-ds");
  const [designViewport, setDesignViewport] = useState<DesignViewport>("desktop");
  const [designMode, setDesignMode] = useState<"light" | "dark">("light");
  const [plusMenuMode, setPlusMenuMode] = useState<"none" | "main" | "agents" | "connectors">("none");

  return (
    <>
      <StatusBar />
      <div className="relative z-10 flex items-center justify-between px-4 py-3 text-gray-800 bg-white">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="p-2 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
          aria-label="Open sidebar menu"
        >
          {ICONS.menu}
        </button>

        <div className="flex items-center gap-1.5">
          <PWAInstallButton />
          {user ? (
            <button
              type="button"
              onClick={onOpenSidebar}
              className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 transition-colors cursor-pointer"
              title={`Signed in as ${user.email || user.displayName}`}
            >
              {user.photoURL ? (
                <img src={user.photoURL} alt={user.displayName || "Account"} className="w-5 h-5 rounded-full" />
              ) : (
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-semibold flex items-center justify-center">
                  {(user.displayName?.[0] || user.email?.[0] || "U").toUpperCase()}
                </span>
              )}
              <span className="text-[11px] font-medium text-slate-700 max-w-[72px] truncate hidden sm:inline">
                {user.displayName?.split(" ")[0] || "Account"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy || !authReady}
              className="px-2.5 py-1 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-slate-800 font-medium text-[11.5px] transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              title="Sign in with Google"
            >
              <span>{authBusy ? "..." : "Sign in"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowMediaStudio(true)}
            className="px-2.5 py-1 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-slate-800 font-medium text-[12px] transition-colors cursor-pointer whitespace-nowrap"
            title="Open Media Studio"
          >
            Media
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
            aria-label="Settings"
          >
            {ICONS.gear}
          </button>
        </div>
      </div>

      {showMediaStudio && (
        <Suspense fallback={null}>
          <MediaStudioModal onClose={() => setShowMediaStudio(false)} notify={notify} />
        </Suspense>
      )}

      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center overflow-y-auto">
        {activeTab === "Project" ? (
          <div className="-mt-8 px-2">
            <div className="relative w-24 h-20 mx-auto mb-5 flex items-center justify-center">
              <svg viewBox="0 0 48 48" width="84" height="84" fill="none">
                <path d="M10 20h28c0 5-3.5 8-8 8h-3v4h4v3H17v-3h4v-4h-3c-4.5 0-8-3-8-8z" fill="#2563eb" />
                <path d="M24 6l2.1 4.9 4.9 2.1-4.9 2.1L24 20l-2.1-4.9-4.9-2.1 4.9-2.1L24 6z" fill="#FFD166" />
              </svg>
            </div>
            <h1 className="text-[22px] leading-snug font-semibold text-gray-900">
              {user?.displayName
                ? `Hi ${user.displayName.split(" ")[0]}, what should we build today?`
                : "Welcome to AgentForge. What should we build today?"}
            </h1>
            <p className="text-[12px] text-gray-500 mt-2.5">
              Type “/” for Design Studio, Deep Research, Crew Missions, Brainstorm, or Android Reforge.
            </p>
          </div>
        ) : activeTab === "Design" ? (
          <div className="w-full py-2 text-left space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[11px] font-semibold mb-1">
                  <span>❖</span>
                  <span>Figma Engine</span>
                </div>
                <h2 className="text-[17px] font-bold text-gray-950 tracking-tight">GUI Creation & Editing</h2>
                <p className="text-[12px] text-gray-500 mt-0.5">
                  Canvas layout with drag-and-drop components, Auto Layout stacks, and live code export.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenDesignStudio({ mode: "open" })}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer shadow-sm transition-all hover:shadow"
              >
                Open Studio →
              </button>
            </div>

            {/* Quick First Draft Generation Card */}
            <div className="rounded-2xl border border-gray-200/80 bg-gray-50/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-gray-700 flex items-center gap-1">
                  <span>✦</span> First Draft AI Prompt
                </span>
                <span className="text-[10.5px] text-gray-400 font-mono">Gemini-powered</span>
              </div>

              <textarea
                rows={2}
                value={designPrompt}
                onChange={(e) => setDesignPrompt(e.target.value)}
                placeholder="Describe your interface (e.g. Modern analytics dashboard with KPI cards and sidebar navigation)..."
                className="w-full rounded-xl border border-gray-200 bg-white p-2.5 text-[12px] text-gray-900 placeholder:text-gray-400 outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500 transition-all resize-none"
              />

              {/* Quick Prompt Suggestions */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  "SaaS Analytics & KPI Cards",
                  "Mobile E-commerce Feed",
                  "Billing & Pricing Tiers",
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setDesignPrompt(sample)}
                    className="text-[10.5px] font-medium bg-white hover:bg-gray-100 text-gray-600 border border-gray-200/80 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
                  >
                    + {sample}
                  </button>
                ))}
              </div>

              {/* Viewport & Preset Controls */}
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                <select
                  value={designKit}
                  onChange={(e) => setDesignKit(e.target.value as DesignKitId)}
                  aria-label="Design System Kit"
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] text-gray-800 outline-none cursor-pointer"
                >
                  {Object.values(DESIGN_KIT_PRESETS).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
                <select
                  value={designViewport}
                  onChange={(e) => setDesignViewport(e.target.value as DesignViewport)}
                  aria-label="Target Viewport"
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] text-gray-800 outline-none cursor-pointer"
                >
                  <option value="desktop">Desktop 1200px</option>
                  <option value="tablet">Tablet 768px</option>
                  <option value="mobile">Mobile 390px</option>
                </select>
                <select
                  value={designMode}
                  onChange={(e) => setDesignMode(e.target.value as "light" | "dark")}
                  aria-label="Color Mode"
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] text-gray-800 outline-none cursor-pointer"
                >
                  <option value="light">Light Mode</option>
                  <option value="dark">Dark Mode</option>
                </select>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const p =
                      designPrompt.trim() ||
                      "Modern SaaS product analytics dashboard with header, KPI summary cards, and action hero";
                    onOpenDesignStudio({
                      mode: "generate",
                      prompt: p,
                      kit: designKit,
                      viewport: designViewport,
                      themeMode: designMode,
                    });
                  }}
                  className="flex-1 py-2 rounded-xl bg-[#0d99ff] hover:bg-sky-600 text-white text-[12px] font-semibold transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                >
                  <span>✦</span>
                  <span>Generate First Draft</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenDesignStudio({
                      mode: "blank",
                      kit: designKit,
                      viewport: designViewport,
                      themeMode: designMode,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Blank Canvas
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full py-6">
            <div className="w-12 h-12 mx-auto mb-4 rounded-2xl bg-gray-100 text-slate-900 flex items-center justify-center">
              {activeTab === "Slides" ? ICONS.slides : activeTab === "Swarm" ? ICONS.swarm : ICONS.folder}
            </div>
            <h2 className="text-[18px] font-semibold text-gray-900 mb-1">{activeTab}</h2>
            <p className="text-[13px] text-gray-500 leading-relaxed max-w-[260px] mx-auto">
              {activeTab === "Slides" && "Generate and edit slide decks from project files."}
              {activeTab === "Swarm" && "Run parallel multi-agent tasks with automatic routing."}
              {activeTab === "Files" && "Browse and inspect workspace files across projects."}
            </p>
          </div>
        )}
      </div>

      <div className="px-4 pb-3">
        <div className="flex bg-gray-100 rounded-xl p-1 gap-0.5">
          {["Project", "Design", "Slides", "Swarm", "Files"].map((t) => (
            <button
              type="button"
              key={t}
              onClick={() => setActiveTab(t)}
              className={`flex-1 py-2 rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === t ? "bg-white text-gray-900 shadow-xs font-semibold" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 pb-5 pt-1 relative">
        <AttachedFilePills
          attachedFiles={homeAttachedFiles}
          onRemoveFile={(id) => setHomeAttachedFiles((f) => f.filter((x) => x.id !== id))}
        />
        {showCommandPalette && prompt.startsWith("/") && (
          <div className="absolute bottom-full left-4 right-4 mb-2 bg-white rounded-2xl border border-gray-200 shadow-lg overflow-hidden z-20 max-h-[260px] overflow-y-auto divide-y divide-gray-100">
            {SLASH_COMMANDS.filter((c) => c.cmd.startsWith(prompt.split(" ")[0])).map((c) => (
              <button
                type="button"
                key={c.cmd}
                onClick={() => runSlash(c.cmd)}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-left transition-colors cursor-pointer"
              >
                <span className="text-[12.5px] font-mono font-semibold text-blue-600 shrink-0">{c.cmd}</span>
                <span className="text-[12px] text-gray-500 flex-1 truncate">{c.desc}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-2 py-1.5 shadow-2xs focus-within:border-slate-900 transition-colors">
          <div className="relative">
            <button
              type="button"
              onClick={() => setPlusMenuMode((m) => (m === "none" ? "main" : "none"))}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors shrink-0 cursor-pointer"
              title="Add Agents or Connectors"
              aria-label="Add agents or connectors"
            >
              {ICONS.plus}
            </button>

            {plusMenuMode !== "none" && (
              <div className="absolute bottom-full left-0 mb-2 w-64 bg-white rounded-2xl border border-gray-200 shadow-xl overflow-hidden z-30 py-1 divide-y divide-gray-100">
                {plusMenuMode === "main" && (
                  <>
                    <div className="px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider bg-gray-50">
                      Add to Task
                    </div>
                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => setPlusMenuMode("agents")}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-gray-50 flex items-center justify-between text-[13px] text-gray-900 cursor-pointer transition-colors"
                      >
                        <span className="font-medium flex items-center gap-2">
                          <span>🤖</span> External Agents
                        </span>
                        <span className="text-gray-400">›</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlusMenuMode("connectors")}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-gray-50 flex items-center justify-between text-[13px] text-gray-900 cursor-pointer transition-colors"
                      >
                        <span className="font-medium flex items-center gap-2">
                          <span>🔌</span> Connectors & Data
                        </span>
                        <span className="text-gray-400">›</span>
                      </button>
                    </div>
                  </>
                )}

                {plusMenuMode === "agents" && (
                  <>
                    <div className="px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider bg-gray-50 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setPlusMenuMode("main")}
                        className="text-blue-600 hover:underline cursor-pointer"
                      >
                        ← Back
                      </button>
                      <span>External Agents</span>
                    </div>
                    <div className="max-h-60 overflow-y-auto py-1">
                      {[
                        { id: "grok", name: "xAI Grok", badge: "xAI" },
                        { id: "openai", name: "OpenAI GPT-4o", badge: "OpenAI" },
                        { id: "anthropic", name: "Anthropic Claude 3.5", badge: "Claude" },
                        { id: "gemini", name: "Google Gemini 2.5", badge: "Gemini" },
                        { id: "deepseek", name: "DeepSeek Chat", badge: "DeepSeek" },
                        { id: "mistral", name: "Mistral Large", badge: "Mistral" },
                        { id: "manus", name: "Manus AI v2", badge: "Manus" },
                        { id: "a2a", name: "A2A Protocol Peer", badge: "A2A" },
                      ].map((ag) => (
                        <button
                          key={ag.id}
                          type="button"
                          onClick={() => {
                            setPrompt(`@${ag.id} `);
                            setPlusMenuMode("none");
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-gray-50 flex items-center justify-between text-[13px] text-gray-900 cursor-pointer transition-colors"
                        >
                          <span className="font-medium">{ag.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">{ag.badge}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {plusMenuMode === "connectors" && (
                  <>
                    <div className="px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider bg-gray-50 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setPlusMenuMode("main")}
                        className="text-blue-600 hover:underline cursor-pointer"
                      >
                        ← Back
                      </button>
                      <span>Connectors</span>
                    </div>
                    <div className="max-h-60 overflow-y-auto py-1 divide-y divide-gray-50">
                      {CONNECTOR_GROUPS.map((g) => (
                        <div key={g.group} className="py-1">
                          <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                            {g.group}
                          </div>
                          {g.items.map((c) => (
                            <button
                              key={c.name}
                              type="button"
                              onClick={() => {
                                setPrompt(`#connector:${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")} `);
                                setPlusMenuMode("none");
                              }}
                              className="w-full px-3.5 py-2 text-left hover:bg-gray-50 flex items-center justify-between text-[12.5px] text-gray-900 cursor-pointer transition-colors"
                            >
                              <span className="font-medium">{c.name}</span>
                              <span className="text-[11px] text-gray-400 truncate max-w-[120px]">{c.desc}</span>
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setShowCommandPalette(true);
              setPrompt("/");
            }}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-gray-700 font-bold hover:bg-gray-100 transition-colors shrink-0 cursor-pointer border border-gray-200 text-[14px]"
            title="Skills & Commands (/)"
            aria-label="Open skills"
          >
            /
          </button>

          <FilePicker
            attachedFiles={homeAttachedFiles}
            onAddFiles={(files) => setHomeAttachedFiles((f) => [...f, ...files])}
            onRemoveFile={(id) => setHomeAttachedFiles((f) => f.filter((x) => x.id !== id))}
            onProgress={onUploadProgress}
            compact={true}
          />

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowModelMenu((v) => !v)}
              className="px-2 h-8 rounded-lg bg-gray-50 hover:bg-gray-100 flex items-center gap-1 text-gray-700 transition-colors cursor-pointer border border-gray-200 text-[11px] font-medium"
              title={`Active Model: ${currentModelObj.name} (${currentModelObj.provider})`}
              aria-label="Select AI Model"
            >
              <span>Model</span>
              <svg
                viewBox="0 0 24 24"
                width="10"
                height="10"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className={`transition-transform duration-200 ${showModelMenu ? "rotate-180 text-slate-900" : "text-gray-400"}`}
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>

            {showModelMenu && (
              <ModelSelectorMenu
                models={models}
                selectedModel={selectedModel}
                onSelect={onSelectModel}
                onClose={() => setShowModelMenu(false)}
                modelSystemPrompts={modelSystemPrompts}
                onEditSystemPrompt={onEditSystemPrompt}
              />
            )}
          </div>

          {onEditSystemPrompt && (
            <button
              type="button"
              onClick={() => onEditSystemPrompt(selectedModel, currentModelObj.name)}
              className={`px-2 h-8 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                hasCustomPrompt
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
              }`}
              title={
                hasCustomPrompt
                  ? `Custom system prompt active for ${currentModelObj.name} (click to edit)`
                  : `Edit system prompt for ${currentModelObj.name}`
              }
              aria-label="Edit model system prompt"
            >
              <span>Prompt</span>
              {hasCustomPrompt && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              )}
            </button>
          )}

          <input
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              setShowCommandPalette(e.target.value.startsWith("/"));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSend();
              if (e.key === "Escape") setShowCommandPalette(false);
            }}
            placeholder={`Ask ${currentModelObj.name}…`}
            className="flex-1 min-w-0 bg-transparent outline-none text-[13.5px] text-gray-900 placeholder-gray-400 px-1.5"
          />

          <button
            type="button"
            onClick={handleSend}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              prompt.trim() ? "bg-slate-900 text-white hover:bg-slate-800" : "bg-gray-100 text-gray-400"
            }`}
            aria-label="Send"
          >
            {ICONS.send}
          </button>
        </div>
      </div>
    </>
  );
};
