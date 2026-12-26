import React, { useEffect, useState } from "react";
import { StatusBar, SubHeader } from "../components/CommonUI";
import { ICONS } from "../components/Icons";
import type {
  ExternalAgentConfig,
  ExternalAgentTaskRecord,
  ExternalAgentType,
} from "../shared/botTypes";

export interface ExternalAgentsViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  notify: (msg: string) => void;
}

const AGENT_OPTIONS: { id: ExternalAgentType; name: string; desc: string; badge: string }[] = [
  { id: "manus", name: "Manus AI v2", desc: "Autonomous browser & code execution sandbox", badge: "Agent" },
  { id: "grok", name: "xAI Grok", desc: "Real-time knowledge reasoning & coding agent", badge: "xAI" },
  { id: "openai", name: "OpenAI GPT-4o", desc: "Advanced multimodal reasoning & analysis", badge: "OpenAI" },
  { id: "anthropic", name: "Anthropic Claude 3.5", desc: "Complex code engineering & multi-step audit", badge: "Anthropic" },
  { id: "gemini", name: "Google Gemini 2.5", desc: "Ultra-fast synthesis & long-context processing", badge: "Google" },
  { id: "deepseek", name: "DeepSeek Chat", desc: "High-performance coding & logic agent", badge: "DeepSeek" },
  { id: "mistral", name: "Mistral Large", desc: "Enterprise multi-lingual reasoning agent", badge: "Mistral" },
  { id: "a2a", name: "A2A Federated Peer", desc: "Decentralized agent-card JSON-RPC protocol", badge: "Protocol" },
];

export const ExternalAgentsView: React.FC<ExternalAgentsViewProps> = ({
  onBack,
  onOpenSidebar,
  notify,
}) => {
  const [tasks, setTasks] = useState<ExternalAgentTaskRecord[]>([]);
  const [config, setConfig] = useState<ExternalAgentConfig>({
    manusEnabled: true,
    grokEnabled: true,
    openaiEnabled: true,
    anthropicEnabled: true,
    geminiEnabled: true,
    deepseekEnabled: true,
    mistralEnabled: true,
    a2aEnabled: true,
  });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"tasks" | "create" | "config">("tasks");

  // Create form state
  const [agentType, setAgentType] = useState<ExternalAgentType>("grok");
  const [prompt, setPrompt] = useState("");
  const [title, setTitle] = useState("");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [creating, setCreating] = useState(false);

  // Selected task detail modal
  const [selectedTask, setSelectedTask] = useState<ExternalAgentTaskRecord | null>(null);
  const [replyMessage, setReplyMessage] = useState("");
  const [replying, setReplying] = useState(false);
  const [pollingId, setPollingId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [cfgRes, tasksRes] = await Promise.all([
        fetch("/api/external-agents/config"),
        fetch("/api/external-agents/tasks"),
      ]);
      if (cfgRes.ok) {
        const c = await cfgRes.json();
        setConfig(c);
      }
      if (tasksRes.ok) {
        const t = await tasksRes.json();
        setTasks(t.tasks || []);
      }
    } catch (err: any) {
      notify(err?.message || "Failed to load external agent data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      notify("Please enter a task objective prompt.");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/external-agents/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentType,
          prompt: prompt.trim(),
          title: title.trim() || undefined,
          endpointUrl: agentType === "a2a" ? endpointUrl.trim() || undefined : undefined,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to create external agent task");
      }
      const data = await res.json();
      notify("External agent task delegated successfully!");
      setPrompt("");
      setTitle("");
      setEndpointUrl("");
      setActiveTab("tasks");
      await loadData();
      if (data.task) {
        setSelectedTask(data.task);
      }
    } catch (err: any) {
      notify(err?.message || "Error creating task");
    } finally {
      setCreating(false);
    }
  };

  const handlePollTask = async (taskId: string) => {
    setPollingId(taskId);
    try {
      const res = await fetch(`/api/external-agents/tasks/${taskId}/poll`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to poll task status");
      const data = await res.json();
      if (data.task) {
        setSelectedTask(data.task);
        setTasks((prev) => prev.map((t) => (t.id === data.task.id ? data.task : t)));
        notify("Task status updated");
      }
    } catch (err: any) {
      notify(err?.message || "Poll failed");
    } finally {
      setPollingId(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !replyMessage.trim()) return;
    setReplying(true);
    try {
      const res = await fetch(`/api/external-agents/tasks/${selectedTask.id}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: replyMessage.trim() }),
      });
      if (!res.ok) throw new Error("Failed to send message to task");
      const data = await res.json();
      if (data.task) {
        setSelectedTask(data.task);
        setTasks((prev) => prev.map((t) => (t.id === data.task.id ? data.task : t)));
        setReplyMessage("");
        notify("Message sent to agent");
      }
    } catch (err: any) {
      notify(err?.message || "Failed to send message");
    } finally {
      setReplying(false);
    }
  };

  const handleSaveConfig = async (updates: Partial<ExternalAgentConfig>) => {
    try {
      const res = await fetch("/api/external-agents/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) throw new Error("Failed to save configuration");
      const c = await res.json();
      setConfig(c);
      notify("External agent configuration updated");
    } catch (err: any) {
      notify(err?.message || "Failed to update config");
    }
  };

  return (
    <div className="absolute inset-0 z-[15] bg-white flex flex-col">
      <StatusBar />
      <SubHeader
        title="External AI Agents & LLM Services"
        onBack={onBack}
        onOpenSidebar={onOpenSidebar}
      />

      {/* Tabs bar */}
      <div className="flex border-b border-gray-200 px-4 bg-gray-50/50 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab("tasks")}
          className={`py-2.5 px-4 text-[13px] font-medium border-b-2 cursor-pointer transition-colors ${
            activeTab === "tasks"
              ? "border-slate-900 text-slate-900"
              : "border-transparent text-gray-500 hover:text-gray-900"
          }`}
        >
          Active Tasks ({tasks.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("create")}
          className={`py-2.5 px-4 text-[13px] font-medium border-b-2 cursor-pointer transition-colors ${
            activeTab === "create"
              ? "border-slate-900 text-slate-900"
              : "border-transparent text-gray-500 hover:text-gray-900"
          }`}
        >
          + Delegate Task
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("config")}
          className={`py-2.5 px-4 text-[13px] font-medium border-b-2 cursor-pointer transition-colors ${
            activeTab === "config"
              ? "border-slate-900 text-slate-900"
              : "border-transparent text-gray-500 hover:text-gray-900"
          }`}
        >
          API Keys & Services
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeTab === "tasks" && (
          <div className="space-y-3">
            {loading ? (
              <div className="py-12 text-center text-[13px] text-gray-400">Loading tasks...</div>
            ) : tasks.length > 0 ? (
              <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
                {tasks.map((task) => {
                  const statusColor =
                    task.status === "completed"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : task.status === "needs_input"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : task.status === "failed"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-blue-50 text-blue-700 border-blue-200";

                  return (
                    <div
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className="p-3.5 hover:bg-gray-50/80 cursor-pointer transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border bg-slate-100 text-slate-800 border-slate-300">
                            {task.agentType}
                          </span>
                          <span className="text-[13.5px] font-medium text-gray-900 truncate">
                            {task.title}
                          </span>
                        </div>
                        <p className="text-[12px] text-gray-500 truncate mt-1">{task.prompt}</p>
                        <div className="text-[11px] text-gray-400 mt-1 font-mono tabular-nums">
                          ID: {task.externalTaskId} · {new Date(task.updatedAt).toLocaleTimeString()}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border capitalize ${statusColor}`}
                        >
                          {task.status.replace("_", " ")}
                        </span>
                        <span className="text-gray-400">→</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-16 text-center border border-dashed border-gray-200 rounded-2xl p-6">
                <div className="text-[14px] font-medium text-gray-800 mb-1">No external tasks delegated</div>
                <p className="text-[12px] text-gray-500 mb-4">
                  Delegate autonomous coding or research tasks to Grok, OpenAI, Claude, Gemini, DeepSeek, or Manus.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("create")}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-[12.5px] font-medium hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  + Delegate First Task
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === "create" && (
          <form onSubmit={handleCreateTask} className="max-w-2xl mx-auto space-y-4 pt-2">
            <div>
              <h3 className="text-[15px] font-semibold text-gray-900 mb-1">Delegate to External LLM Agent</h3>
              <p className="text-[12.5px] text-gray-500">
                Choose a reputable LLM service or agent network to execute your objective.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-gray-700">Select Agent / LLM Service</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {AGENT_OPTIONS.map((opt) => {
                  const selected = agentType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAgentType(opt.id)}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between ${
                        selected
                          ? "border-slate-900 bg-slate-900 text-white ring-2 ring-slate-900"
                          : "border-gray-200 bg-white hover:border-gray-300 text-gray-900"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${selected ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"}`}>
                            {opt.badge}
                          </span>
                        </div>
                        <div className="text-[13px] font-semibold truncate">{opt.name}</div>
                      </div>
                      <div className={`text-[11px] mt-2 line-clamp-2 ${selected ? "text-gray-300" : "text-gray-500"}`}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {agentType === "a2a" && (
              <div className="space-y-1.5">
                <label className="text-[12px] font-medium text-gray-700">Remote Agent Endpoint URL</label>
                <input
                  type="url"
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder="https://remote-agent.example.com/api/agent"
                  className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-[13px] text-gray-900 outline-none focus:border-slate-900 font-mono"
                />
                <span className="text-[11px] text-gray-400">
                  Must be an external HTTPS endpoint (SSRF protection enabled). Leave empty for simulator.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-gray-700">Task Title (Optional)</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Architectural code review & test coverage"
                className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-[13px] text-gray-900 outline-none focus:border-slate-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-gray-700">Objective Prompt</label>
              <textarea
                rows={5}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Provide detailed instructions, architectural requirements, and expected deliverables..."
                className="w-full border border-gray-200 rounded-xl p-3.5 text-[13px] text-gray-900 outline-none focus:border-slate-900 leading-relaxed resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={creating || !prompt.trim()}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-white font-medium text-[13px] transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              {creating ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Delegating Task to {agentType.toUpperCase()}...</span>
                </>
              ) : (
                <span>Delegate Task</span>
              )}
            </button>
          </form>
        )}

        {activeTab === "config" && (
          <div className="max-w-xl mx-auto space-y-5 pt-2">
            <div>
              <h3 className="text-[15px] font-semibold text-gray-900 mb-1">LLM Services & API Keys</h3>
              <p className="text-[12.5px] text-gray-500">
                Configure API keys and toggles for Grok (xAI), OpenAI, Claude, Gemini, DeepSeek, Mistral, and Manus.
              </p>
            </div>

            <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
              {[
                { keyName: "grok", label: "xAI Grok API", envVar: "XAI_API_KEY", masked: config.grokApiKeyMasked, enabled: config.grokEnabled },
                { keyName: "openai", label: "OpenAI GPT API", envVar: "OPENAI_API_KEY", masked: config.openaiApiKeyMasked, enabled: config.openaiEnabled },
                { keyName: "anthropic", label: "Anthropic Claude API", envVar: "ANTHROPIC_API_KEY", masked: config.anthropicApiKeyMasked, enabled: config.anthropicEnabled },
                { keyName: "gemini", label: "Google Gemini API", envVar: "GEMINI_API_KEY", masked: config.geminiApiKeyMasked, enabled: config.geminiEnabled },
                { keyName: "deepseek", label: "DeepSeek API", envVar: "DEEPSEEK_API_KEY", masked: config.deepseekApiKeyMasked, enabled: config.deepseekEnabled },
                { keyName: "mistral", label: "Mistral API", envVar: "MISTRAL_API_KEY", masked: config.mistralApiKeyMasked, enabled: config.mistralEnabled },
                { keyName: "manus", label: "Manus AI v2", envVar: "MANUS_API_KEY", masked: config.manusApiKeyMasked, enabled: config.manusEnabled },
              ].map((item) => (
                <div key={item.keyName} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-medium text-gray-900">{item.label}</div>
                    <div className="text-[11px] text-gray-500 font-mono mt-0.5">
                      {item.masked ? `Configured (${item.masked})` : `${item.envVar} not set (simulation fallback)`}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={(e) => handleSaveConfig({ [`${item.keyName}Enabled`]: e.target.checked } as any)}
                    className="w-4 h-4 accent-slate-900 cursor-pointer"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-[12.5px] text-blue-900 leading-relaxed">
              <strong>Zero Hardcoded Secrets Policy:</strong> API keys are securely read from server-side environment variables (`XAI_API_KEY`, `OPENAI_API_KEY`, etc.). When an API key is not present, AgentForge seamlessly runs high-fidelity simulator fallbacks.
            </div>
          </div>
        )}
      </div>

      {/* Task Detail Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-gray-200">
            {/* Modal header */}
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/80">
              <div className="min-w-0 pr-3">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border bg-slate-100 text-slate-800 border-slate-300">
                    {selectedTask.agentType}
                  </span>
                  <h3 className="text-[14.5px] font-semibold text-gray-900 truncate">
                    {selectedTask.title}
                  </h3>
                </div>
                <div className="text-[11.5px] text-gray-500 font-mono mt-0.5">
                  Task ID: {selectedTask.externalTaskId}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handlePollTask(selectedTask.id)}
                  disabled={pollingId === selectedTask.id}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[12px] font-medium text-gray-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {pollingId === selectedTask.id ? "Polling…" : "Poll Status"}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTask(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                >
                  {ICONS.close}
                </button>
              </div>
            </div>

            {/* Modal body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-xl bg-gray-50 border border-gray-200 p-3.5 space-y-1">
                <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Objective Prompt</div>
                <div className="text-[13px] text-gray-900 leading-relaxed whitespace-pre-wrap">
                  {selectedTask.prompt}
                </div>
              </div>

              {selectedTask.currentQuestion && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">
                    Agent Needs Input / Clarification
                  </div>
                  <div className="text-[13px] text-amber-900">{selectedTask.currentQuestion}</div>
                </div>
              )}

              {/* Messages timeline */}
              <div className="space-y-3">
                <h4 className="text-[12px] font-semibold text-gray-700 uppercase tracking-wider">
                  Conversation / Execution Log ({selectedTask.messages.length})
                </h4>
                <div className="space-y-2.5">
                  {selectedTask.messages.map((m) => {
                    const isUser = m.role === "user";
                    return (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border text-[13px] leading-relaxed ${
                          isUser
                            ? "bg-blue-50/50 border-blue-100 text-blue-950 ml-4"
                            : "bg-gray-50 border-gray-200 text-gray-900 mr-4"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-medium text-gray-500 mb-1">
                          <span className="capitalize">{m.role}</span>
                          <span className="font-mono tabular-nums">
                            {new Date(m.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="whitespace-pre-wrap font-mono text-[12.5px]">{m.content}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Artifacts */}
              {selectedTask.artifacts && selectedTask.artifacts.length > 0 && (
                <div className="space-y-2 pt-2">
                  <h4 className="text-[12px] font-semibold text-gray-700 uppercase tracking-wider">
                    Generated Artifacts ({selectedTask.artifacts.length})
                  </h4>
                  <div className="grid grid-cols-1 gap-2">
                    {selectedTask.artifacts.map((art) => (
                      <div
                        key={art.id}
                        className="rounded-xl border border-gray-200 p-3 bg-white space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[12.5px] font-medium text-gray-900">
                            {art.name}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-gray-100 font-mono text-gray-600">
                            {art.type}
                          </span>
                        </div>
                        {art.content && (
                          <pre className="p-2.5 rounded-lg bg-gray-900 text-gray-100 font-mono text-[11.5px] overflow-x-auto max-h-40">
                            {art.content}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal footer / reply input */}
            <div className="p-4 border-t border-gray-100 bg-gray-50 shrink-0">
              <form onSubmit={handleSendMessage} className="flex gap-2">
                <input
                  type="text"
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder="Send instructions or answer agent question..."
                  className="flex-1 border border-gray-200 rounded-xl px-3.5 py-2.5 text-[13px] text-gray-900 outline-none focus:border-slate-900 bg-white"
                />
                <button
                  type="submit"
                  disabled={replying || !replyMessage.trim()}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-400 text-white font-medium text-[13px] transition-colors cursor-pointer shrink-0"
                >
                  {replying ? "Sending…" : "Send"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
