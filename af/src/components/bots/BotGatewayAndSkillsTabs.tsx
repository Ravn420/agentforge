import React, { useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type {
  BotProfile,
  BotSkillManifest,
  BotToolMeta,
  McpGatewayStatus,
} from "../../shared/botTypes";

interface SkillsAndToolsTabProps {
  skills: BotSkillManifest[];
  tools: BotToolMeta[];
  bots: BotProfile[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
  section?: "skills" | "tools";
}

export const BotSkillsAndToolsTab: React.FC<SkillsAndToolsTabProps> = ({
  skills,
  tools,
  bots,
  onRefresh,
  notify,
  section = "skills",
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [showRunner, setShowRunner] = useState<string | null>(null);
  const [skillId, setSkillId] = useState("");
  const [skillName, setSkillName] = useState("");
  const [skillDesc, setSkillDesc] = useState("");
  const [skillBody, setSkillBody] = useState("");
  const [forkPrompt, setForkPrompt] = useState("Run a quick review and list the top 3 actions.");
  const [forkBotId, setForkBotId] = useState(bots[0]?.id || "atlas");
  const [forkOutput, setForkOutput] = useState<string | null>(null);
  const [forkBusyId, setForkBusyId] = useState<string | null>(null);

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim() || !skillBody.trim()) {
      notify("Enter a name and instructions");
      return;
    }
    try {
      await botsApi.saveSkill({
        id:
          skillId.trim() ||
          skillName
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-"),
        name: skillName.trim(),
        description: skillDesc.trim() || "Custom skill",
        body: skillBody.trim(),
      });
      setSkillId("");
      setSkillName("");
      setSkillDesc("");
      setSkillBody("");
      setShowCreate(false);
      await onRefresh();
      notify("Skill saved");
    } catch (err: any) {
      notify(err?.message || "Failed to save skill");
    }
  };

  const handleFork = async (id: string) => {
    setForkBusyId(id);
    try {
      const res = await botsApi.forkSkill(id, forkBotId, forkPrompt.trim());
      setForkOutput(res.reply);
      await onRefresh();
      notify("Skill run completed");
    } catch (err: any) {
      notify(err?.message || "Could not run skill");
    } finally {
      setForkBusyId(null);
    }
  };

  if (section === "tools") {
    return (
      <div className="space-y-3 max-w-4xl">
        <p className="text-[12.5px] text-slate-500">
          Actions bots can use when chatting or running tasks.
        </p>
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {tools.map((t) => (
            <div
              key={t.id}
              className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-slate-900">{t.name}</div>
                <div className="text-[12px] text-slate-500">{t.description}</div>
              </div>
              <span
                className={`text-[12px] font-medium whitespace-nowrap shrink-0 ${
                  t.requireApproval ? "text-amber-700" : "text-emerald-700"
                }`}
              >
                {t.requireApproval ? "Needs approval" : "Automatic"}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12.5px] text-slate-500">
          Reusable instruction packs you can attach to any bot or run once.
        </p>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer shrink-0"
        >
          {showCreate ? "Cancel" : "New skill"}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleSaveSkill}
          className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              placeholder="Skill name"
              className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none"
            />
            <input
              value={skillDesc}
              onChange={(e) => setSkillDesc(e.target.value)}
              placeholder="Short description"
              className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none"
            />
            <input
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
              placeholder="ID (optional)"
              className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] font-mono outline-none"
            />
          </div>
          <textarea
            value={skillBody}
            onChange={(e) => setSkillBody(e.target.value)}
            rows={4}
            placeholder="Instructions for how bots should use this skill..."
            className="w-full p-3 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none resize-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer"
            >
              Save skill
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
        {skills.map((sk) => {
          const isOpen = showRunner === sk.id;
          return (
            <div key={sk.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-slate-900">{sk.name}</div>
                  <p className="text-[12.5px] text-slate-600 mt-0.5">{sk.description}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRunner(isOpen ? null : sk.id);
                      setForkOutput(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 cursor-pointer"
                  >
                    {isOpen ? "Close" : "Try it"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await botsApi.deleteSkill(sk.id);
                      await onRefresh();
                      notify(`Removed "${sk.name}"`);
                    }}
                    className="px-2 py-1 text-slate-400 hover:text-rose-600 text-[12px] cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={forkBotId}
                      onChange={(e) => setForkBotId(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-[12.5px]"
                    >
                      {bots.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.emoji} {b.name}
                        </option>
                      ))}
                    </select>
                    <input
                      value={forkPrompt}
                      onChange={(e) => setForkPrompt(e.target.value)}
                      placeholder="What should the bot do?"
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
                    />
                    <button
                      type="button"
                      disabled={forkBusyId === sk.id}
                      onClick={() => handleFork(sk.id)}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium cursor-pointer disabled:opacity-50"
                    >
                      {forkBusyId === sk.id ? "Running..." : "Run"}
                    </button>
                  </div>
                  {forkOutput && (
                    <div className="p-3 rounded-lg bg-slate-50 text-[12.5px] text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {forkOutput}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface McpGatewayTabProps {
  status: McpGatewayStatus;
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}

export const BotMcpGatewayTab: React.FC<McpGatewayTabProps> = ({
  status,
  onRefresh,
  notify,
}) => {
  const [showAddClient, setShowAddClient] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showDevConsole, setShowDevConsole] = useState(false);
  const [clientName, setClientName] = useState("");
  const [redirectUri, setRedirectUri] = useState("http://127.0.0.1:4100/callback");
  const [rpcOutput, setRpcOutput] = useState<string>("");
  const [askPrompt, setAskPrompt] = useState("Summarize current system readiness in 2 bullet points.");
  const [testing, setTesting] = useState(false);

  const handleRegisterClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      notify("Enter an app name");
      return;
    }
    try {
      const reg = await botsApi.registerOAuthClient({
        client_name: clientName.trim(),
        redirect_uris: [redirectUri.trim()],
      });
      setClientName("");
      setShowAddClient(false);
      await onRefresh();
      notify(`Added "${reg.client_name}" (waiting for approval)`);
    } catch (err: any) {
      notify(err?.message || "Could not add app");
    }
  };

  const runRpcTest = async (method: string, params?: Record<string, unknown>) => {
    setTesting(true);
    try {
      const res = await botsApi.testMcpLocal({
        jsonrpc: "2.0",
        id: Date.now(),
        method,
        params,
      });
      setRpcOutput(JSON.stringify(res, null, 2));
      await onRefresh();
    } catch (err: any) {
      setRpcOutput(`Error: ${err?.message || "Request failed"}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Clean Status Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">
            External connections (MCP)
          </h3>
          <p className="text-[12px] text-slate-500">
            {status.healthy ? "Ready" : "Needs attention"} ·{" "}
            <span className="font-mono tabular-nums">{status.totalCalls}</span> calls ·{" "}
            <span className="font-mono tabular-nums">{status.activeConcurrent}</span> active
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddClient((v) => !v)}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer"
        >
          {showAddClient ? "Cancel" : "Add app"}
        </button>
      </div>

      {/* Add App Form */}
      {showAddClient && (
        <form
          onSubmit={handleRegisterClient}
          className="p-4 rounded-xl border border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
        >
          <input
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="App name (e.g. Desktop Bridge)"
            className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] outline-none"
          />
          <input
            value={redirectUri}
            onChange={(e) => setRedirectUri(e.target.value)}
            placeholder="http://127.0.0.1:4100/callback"
            className="sm:col-span-6 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] font-mono outline-none"
          />
          <button
            type="submit"
            className="sm:col-span-2 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer"
          >
            Add
          </button>
        </form>
      )}

      {/* Connected Apps */}
      <div className="space-y-2">
        <h4 className="text-[13px] font-semibold text-slate-900">
          Connected apps ({status.clients.length})
        </h4>
        {status.clients.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-white text-center text-[12.5px] text-slate-500">
            No external apps connected yet.
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
            {status.clients.map((cl) => (
              <div
                key={cl.clientId}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-slate-900">
                    {cl.clientName}
                  </div>
                  <div className="text-[11.5px] text-slate-500">
                    {cl.status === "approved"
                      ? "Approved"
                      : cl.status === "revoked"
                        ? "Revoked"
                        : "Waiting for approval"}{" "}
                    · {cl.tokenCount} active token(s)
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {cl.status !== "approved" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await botsApi.approveOAuthClient(cl.clientId);
                        await onRefresh();
                        notify(`Approved "${cl.clientName}"`);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] font-medium cursor-pointer"
                    >
                      Approve
                    </button>
                  )}
                  {cl.status !== "revoked" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await botsApi.revokeOAuthClient(cl.clientId);
                        await onRefresh();
                        notify(`Revoked "${cl.clientName}"`);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-white hover:bg-rose-50 text-[12px] font-medium cursor-pointer"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Advanced Sections */}
      <div className="pt-2 space-y-2 border-t border-slate-200">
        <button
          type="button"
          onClick={() => setShowDevConsole((v) => !v)}
          className="w-full py-2 flex items-center justify-between text-left text-[12.5px] font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
        >
          <span>Test connection</span>
          <span className="text-slate-400">{showDevConsole ? "Hide" : "Show"}</span>
        </button>

        {showDevConsole && (
          <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => runRpcTest("initialize")}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] hover:bg-slate-50 cursor-pointer"
              >
                Ping
              </button>
              <button
                type="button"
                disabled={testing}
                onClick={() => runRpcTest("tools/list")}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] hover:bg-slate-50 cursor-pointer"
              >
                List tools
              </button>
              <button
                type="button"
                disabled={testing}
                onClick={() =>
                  runRpcTest("tools/call", { name: "agentforge_status", arguments: {} })
                }
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] cursor-pointer"
              >
                Check status
              </button>
            </div>

            <div className="flex gap-2">
              <input
                value={askPrompt}
                onChange={(e) => setAskPrompt(e.target.value)}
                placeholder="Test prompt..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[12.5px] outline-none"
              />
              <button
                type="button"
                disabled={testing}
                onClick={() =>
                  runRpcTest("tools/call", {
                    name: "agentforge_ask",
                    arguments: { prompt: askPrompt.trim(), botId: "atlas" },
                  })
                }
                className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-[12px] font-medium cursor-pointer disabled:opacity-50"
              >
                {testing ? "Calling..." : "Send"}
              </button>
            </div>

            {rpcOutput && (
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-56">
                {rpcOutput}
              </pre>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full py-2 flex items-center justify-between text-left text-[12.5px] font-medium text-slate-700 hover:text-slate-900 cursor-pointer border-t border-slate-100"
        >
          <span>Security checks & limits</span>
          <span className="text-slate-400">{showAdvanced ? "Hide" : "Show"}</span>
        </button>

        {showAdvanced && (
          <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3 text-[12px]">
            <div className="text-slate-500 font-mono">
              {status.endpointPath} · {status.discoveryPath}
            </div>
            <ul className="space-y-1.5">
              {status.startupChecks.map((chk) => (
                <li key={chk.id} className="flex items-start gap-2 text-slate-700">
                  <span className={chk.ok ? "text-emerald-700 font-semibold" : "text-rose-600 font-semibold"}>
                    {chk.ok ? "✓" : "✕"}
                  </span>
                  <span>
                    <span className="font-medium text-slate-900">{chk.label}</span> — {chk.detail}
                  </span>
                </li>
              ))}
            </ul>
            <div className="pt-2 border-t border-slate-100 text-slate-500 font-mono flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
              <span>Prompt: {status.limits.maxPromptChars} chars</span>
              <span>Output: {status.limits.maxOutputChars} chars</span>
              <span>Timeout: {status.limits.timeoutMs / 1000}s</span>
              <span>Rate: {status.limits.rateLimitPerMinute}/min</span>
              <span>Max concurrent: {status.limits.maxConcurrent}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
