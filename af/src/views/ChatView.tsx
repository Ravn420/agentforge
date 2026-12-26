import React from "react";
import type { ChatMessage } from "../api";
import type { ModelCatalogItem } from "../data/catalog";
import { FilePicker, AttachedFilePills, type AttachedFile } from "../FilePicker";
import { ICONS } from "../components/Icons";
import { StatusBar, SubHeader } from "../components/CommonUI";
import { ModelSelectorMenu } from "../components/ModelSelectorMenu";
import { AppPreviewCanvas } from "../components/preview/AppPreviewCanvas";
import {
  resolveEffectiveSystemPrompt,
  type ModelSystemPromptMap,
} from "../shared/modelPromptTypes";
import type {
  LocalModelLoadProgress,
  LocalRunProgress,
} from "../shared/localModelsTypes";
import {
  LocalLoadProgressCard,
  LocalRunProgressBar,
} from "../components/LocalModelProgressBar";

interface ChatViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  onNewTask?: () => void;
  chatMessages: ChatMessage[];
  liveAction: string;
  agentTyping: boolean;
  speakText: (text: string) => void;
  chatAttachedFiles: AttachedFile[];
  setChatAttachedFiles: React.Dispatch<React.SetStateAction<AttachedFile[]>>;
  onUploadProgress: (filename: string, percent: number) => void;
  models: ModelCatalogItem[];
  selectedModel: string;
  currentModelObj: ModelCatalogItem;
  showChatModelMenu: boolean;
  setShowChatModelMenu: React.Dispatch<React.SetStateAction<boolean>>;
  onSelectModel: (modelId: string) => void;
  chatDraft: string;
  setChatDraft: (val: string) => void;
  sendChatMessage: () => void;
  onStopReply?: () => void;
  chatTab: "chat" | "preview";
  setChatTab: (tab: "chat" | "preview") => void;
  modelSystemPrompts?: ModelSystemPromptMap;
  onEditSystemPrompt?: (modelId: string, label?: string) => void;
  localLoadProgress?: LocalModelLoadProgress | null;
  localRunProgress?: LocalRunProgress | null;
  onOpenView?: (view: string, botsTab?: string) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  onBack,
  onOpenSidebar,
  onNewTask,
  chatMessages,
  liveAction,
  agentTyping,
  speakText,
  chatAttachedFiles,
  setChatAttachedFiles,
  onUploadProgress,
  models,
  selectedModel,
  currentModelObj,
  showChatModelMenu,
  setShowChatModelMenu,
  onSelectModel,
  chatDraft,
  setChatDraft,
  sendChatMessage,
  onStopReply,
  chatTab,
  setChatTab,
  modelSystemPrompts = {},
  onEditSystemPrompt,
  localLoadProgress = null,
  localRunProgress = null,
  onOpenView,
}) => {
  const hasCustomPrompt = resolveEffectiveSystemPrompt(selectedModel, modelSystemPrompts).hasCustom;
  return (
    <div className={`absolute inset-0 z-[15] bg-white flex flex-col ${chatTab === "preview" ? "overflow-hidden" : ""}`}>
      <StatusBar />
      <SubHeader
        title={(chatMessages.find((m) => m.role === "user")?.content || "Tasks Chat").slice(0, 42)}
        onBack={onBack}
        onOpenSidebar={onOpenSidebar}
        action={
          onNewTask ? (
            <button
              type="button"
              onClick={onNewTask}
              className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              + New
            </button>
          ) : undefined
        }
      />

      {/* Tabs for Chat vs Live Canvas Preview */}
      <div className="px-4 py-2 border-b border-gray-100 bg-white shrink-0">
        <div className="grid grid-cols-2 p-0.5 bg-gray-100 rounded-lg">
          <button
            type="button"
            onClick={() => setChatTab("chat")}
            className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
              chatTab === "chat" ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Chat & Prompt
          </button>
          <button
            type="button"
            onClick={() => setChatTab("preview")}
            className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
              chatTab === "preview" ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            📱 Live Canvas Preview
          </button>
        </div>
      </div>

      {chatTab === "preview" ? (
        <div className="flex-1 w-full h-full relative overflow-hidden flex flex-col">
          <AppPreviewCanvas
            initialUrl="/"
            projectName="Tasks Chat Preview"
          />
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
            {chatMessages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                    m.role === "user" ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-800"
                  }`}
                >
                  {m.content}
                  {m.role === "agent" && (
                    <button
                      type="button"
                      onClick={() => speakText(m.content)}
                      className="mt-1.5 text-[11px] text-gray-500 hover:text-slate-900 flex items-center gap-1 transition-colors cursor-pointer font-medium"
                      title="Read aloud"
                    >
                      Read aloud
                    </button>
                  )}
                </div>
                {m.role === "agent" && Array.isArray(m.actionReceipts) && m.actionReceipts.length > 0 && (
                  <div className="mt-1.5 max-w-[88%] flex flex-col gap-1.5">
                    {m.actionReceipts.map((r) => (
                      <div
                        key={r.id}
                        className={`flex items-start justify-between gap-2.5 rounded-xl border px-3 py-2 text-[11.5px] ${
                          r.status === "ok"
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                            : "border-rose-200 bg-rose-50/70 text-rose-900"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <span
                              className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                                r.status === "ok" ? "bg-emerald-500" : "bg-rose-500"
                              }`}
                            />
                            <span className="truncate">{r.label}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] leading-snug opacity-90 break-words">
                            {r.summary}
                          </div>
                        </div>
                        {r.targetView && onOpenView && (
                          <button
                            type="button"
                            onClick={() => onOpenView(r.targetView!, r.targetBotsTab)}
                            className="shrink-0 rounded-lg border border-black/10 bg-white px-2 py-1 text-[10.5px] font-medium text-gray-800 hover:bg-gray-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Open →
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {localLoadProgress && (
              <div className="max-w-[92%] my-1">
                <LocalLoadProgressCard
                  modelName={currentModelObj?.name}
                  progress={localLoadProgress}
                  onStop={onStopReply}
                />
              </div>
            )}

            {localRunProgress && !localLoadProgress && (
              <div className="max-w-[92%] my-1">
                <LocalRunProgressBar
                  progress={localRunProgress}
                  modelName={currentModelObj?.name}
                  onStop={onStopReply}
                />
              </div>
            )}

            {liveAction && !localLoadProgress && !localRunProgress && (
              <div className="flex justify-start my-1">
                <div className="text-gray-500 text-[12px] flex items-center gap-2 py-1">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-slate-900 animate-spin shrink-0" />
                  <span>{liveAction}</span>
                  {onStopReply && (
                    <button
                      type="button"
                      onClick={onStopReply}
                      className="ml-1 px-2 py-0.5 rounded-md border border-gray-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-[10.5px] font-medium text-gray-600 transition-colors cursor-pointer"
                    >
                      Stop
                    </button>
                  )}
                </div>
              </div>
            )}

            {agentTyping && !liveAction && !localLoadProgress && !localRunProgress && (
              <div className="flex justify-start">
                <div className="bg-gray-100 rounded-2xl px-4 py-3 flex gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: "0.15s" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: "0.3s" }} />
                </div>
              </div>
            )}
          </div>

          <div className="px-4 pb-5 pt-2 border-t border-gray-100 bg-white">
            <AttachedFilePills
              attachedFiles={chatAttachedFiles}
              onRemoveFile={(id) => setChatAttachedFiles((f) => f.filter((x) => x.id !== id))}
            />
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-2 py-1.5 focus-within:border-slate-900 transition-colors">
              <FilePicker
                attachedFiles={chatAttachedFiles}
                onAddFiles={(files) => setChatAttachedFiles((f) => [...f, ...files])}
                onRemoveFile={(id) => setChatAttachedFiles((f) => f.filter((x) => x.id !== id))}
                onProgress={onUploadProgress}
                compact={true}
              />

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowChatModelMenu((v) => !v)}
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
                    className={`transition-transform duration-200 ${showChatModelMenu ? "rotate-180 text-slate-900" : "text-gray-400"}`}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {showChatModelMenu && (
                  <ModelSelectorMenu
                    models={models}
                    selectedModel={selectedModel}
                    onSelect={onSelectModel}
                    onClose={() => setShowChatModelMenu(false)}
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
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !agentTyping) sendChatMessage();
                }}
                placeholder={`Reply with ${currentModelObj.name}…`}
                className="flex-1 min-w-0 bg-transparent outline-none text-[13.5px] text-gray-900 placeholder-gray-400 px-1.5"
              />

              {agentTyping && onStopReply ? (
                <button
                  type="button"
                  onClick={onStopReply}
                  className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-rose-600 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                  aria-label="Stop reply"
                  title="Stop reply"
                >
                  <span className="w-3 h-3 rounded-[2px] bg-white inline-block" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={sendChatMessage}
                  disabled={agentTyping || !chatDraft.trim()}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                    agentTyping || !chatDraft.trim()
                      ? "bg-gray-100 text-gray-400"
                      : "bg-slate-900 text-white hover:bg-slate-800"
                  }`}
                  aria-label="Send reply"
                >
                  {ICONS.send}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
