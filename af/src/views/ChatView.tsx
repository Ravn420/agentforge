import React from "react";
import type { ChatMessage } from "../api";
import type { ModelCatalogItem } from "../data/catalog";
import { FilePicker, AttachedFilePills, type AttachedFile } from "../FilePicker";
import { ICONS } from "../components/Icons";
import { StatusBar, SubHeader } from "../components/CommonUI";
import { ModelSelectorMenu } from "../components/ModelSelectorMenu";
import { AppPreviewCanvas } from "../components/preview/AppPreviewCanvas";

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
  chatTab: "chat" | "preview";
  setChatTab: (tab: "chat" | "preview") => void;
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
  chatTab,
  setChatTab,
}) => {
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
              </div>
            ))}

            {liveAction && (
              <div className="flex justify-start my-1">
                <div className="text-gray-500 text-[12px] flex items-center gap-2 py-1">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-slate-900 animate-spin shrink-0" />
                  <span>{liveAction}</span>
                </div>
              </div>
            )}

            {agentTyping && !liveAction && (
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
                  />
                )}
              </div>

              <input
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") sendChatMessage();
                }}
                placeholder={`Reply with ${currentModelObj.name}…`}
                className="flex-1 min-w-0 bg-transparent outline-none text-[13.5px] text-gray-900 placeholder-gray-400 px-1.5"
              />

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
            </div>
          </div>
        </>
      )}
    </div>
  );
};
