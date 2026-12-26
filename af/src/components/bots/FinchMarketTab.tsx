import React, { useCallback, useEffect, useRef, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type {
  FinchConnectionStatus,
  FinchMarketItem,
  FinchMcpTool,
  FinchTaskItem,
} from "../../shared/finchTypes";

interface FinchMarketTabProps {
  onRefresh: () => Promise<void>;
  onOpenManager: () => void;
  onOpenKanban: () => void;
  onOpenApprovals: () => void;
  onOpenSkills: () => void;
  notify: (msg: string) => void;
}

type FinchSubTab = "tasks" | "agents" | "skills" | "mcp";

function isSafeHttpsUrl(url?: string): boolean {
  return Boolean(url && url.startsWith("https://"));
}

export const FinchMarketTab: React.FC<FinchMarketTabProps> = ({
  onRefresh,
  onOpenManager,
  onOpenKanban,
  onOpenApprovals,
  onOpenSkills,
  notify,
}) => {
  const [subTab, setSubTab] = useState<FinchSubTab>("tasks");
  const [status, setStatus] = useState<FinchConnectionStatus | null>(null);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [showBearerForm, setShowBearerForm] = useState(false);
  const [bearerInput, setBearerInput] = useState("");
  const [bearerBusy, setBearerBusy] = useState(false);

  const [query, setQuery] = useState("");
  const [priceFilter, setPriceFilter] = useState<"any" | "free" | "paid">("any");

  const [tasks, setTasks] = useState<FinchTaskItem[]>([]);
  const [agents, setAgents] = useState<FinchMarketItem[]>([]);
  const [skills, setSkills] = useState<FinchMarketItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const [selectedTool, setSelectedTool] = useState<FinchMcpTool | null>(null);
  const [toolArgsJson, setToolArgsJson] = useState("{}");
  const [confirmSpendOrWrite, setConfirmSpendOrWrite] = useState(false);
  const [toolRunning, setToolRunning] = useState(false);
  const [toolOutput, setToolOutput] = useState<string | null>(null);
  const [queuedApprovalId, setQueuedApprovalId] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const s = await botsApi.finchStatus();
      setStatus(s);
    } catch {
      // Keep previous status if probe fails transiently
    }
  }, []);

  const loadCatalog = useCallback(
    async (targetTab: FinchSubTab, searchQuery: string, price: "any" | "free" | "paid") => {
      if (targetTab === "mcp") return;
      setLoadingFeed(true);
      setFeedError(null);
      try {
        if (targetTab === "tasks") {
          const res = await botsApi.finchTasks(searchQuery);
          setTasks(res.items || []);
        } else if (targetTab === "agents") {
          const [marketRes, svcRes] = await Promise.allSettled([
            botsApi.finchMarketSearch({ kind: "agent", q: searchQuery, price }),
            botsApi.finchAgentCatalog(searchQuery),
          ]);
          const seen = new Set<string>();
          const merged: FinchMarketItem[] = [];
          if (marketRes.status === "fulfilled") {
            for (const item of marketRes.value.items || []) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          if (svcRes.status === "fulfilled") {
            for (const item of svcRes.value.items || []) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
              }
            }
          }
          if (marketRes.status === "rejected" && svcRes.status === "rejected") {
            throw new Error(
              (marketRes.reason as Error)?.message || "Could not load Finch agents"
            );
          }
          setAgents(merged);
        } else if (targetTab === "skills") {
          const res = await botsApi.finchMarketSearch({
            kind: "skill",
            q: searchQuery,
            price,
          });
          setSkills(res.items || []);
        }
      } catch (err: any) {
        setFeedError(err?.message || "Failed to load Finch Market data.");
      } finally {
        setLoadingFeed(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    void loadCatalog(subTab, query, priceFilter);
  }, [subTab, priceFilter, loadCatalog]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleOAuthMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data;
      if (!data || typeof data !== "object" || data.provider !== "finch") return;

      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      popupRef.current = null;
      setOauthBusy(false);

      if (data.type === "OAUTH_AUTH_SUCCESS") {
        notify("Finch Market connected via OAuth 2.1");
        void loadStatus();
      } else if (data.type === "OAUTH_AUTH_ERROR") {
        notify(data.error || "Finch OAuth authorization failed");
      }
    };

    window.addEventListener("message", handleOAuthMessage);
    return () => window.removeEventListener("message", handleOAuthMessage);
  }, [loadStatus, notify]);

  const handleStartOAuth = async () => {
    setOauthBusy(true);
    try {
      const { url } = await botsApi.finchAuthUrl();
      const popup = window.open(url, "finch_oauth", "width=620,height=740");
      if (!popup) {
        setOauthBusy(false);
        notify("Popup was blocked. Allow popups for this site or paste a Bearer token.");
        return;
      }
      popupRef.current = popup;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          popupRef.current = null;
          setOauthBusy(false);
          void loadStatus();
        }
      }, 450);
    } catch (err: any) {
      setOauthBusy(false);
      notify(err?.message || "Could not start Finch OAuth flow.");
    }
  };

  const handleConnectBearer = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = bearerInput.trim();
    if (!token) {
      notify("Paste a Finch Bearer token or API key first.");
      return;
    }
    setBearerBusy(true);
    try {
      const next = await botsApi.finchConnectBearer(token);
      setStatus(next);
      setBearerInput("");
      setShowBearerForm(false);
      notify("Connected Finch Remote MCP");
    } catch (err: any) {
      notify(err?.message || "Failed to validate Finch token.");
    } finally {
      setBearerBusy(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      const next = await botsApi.finchDisconnect();
      setStatus(next);
      setSelectedTool(null);
      setToolOutput(null);
      notify("Disconnected Finch session");
    } catch (err: any) {
      notify(err?.message || "Failed to disconnect Finch.");
    }
  };

  const handleRefreshMcp = async () => {
    try {
      const next = await botsApi.finchRefreshMcp();
      setStatus(next);
      notify(`Synced ${next.mcpToolsCount} Finch MCP tool(s)`);
    } catch (err: any) {
      notify(err?.message || "Failed to refresh Finch MCP tools.");
    }
  };

  const handleAdoptTask = async (task: FinchTaskItem, delegateToManager: boolean) => {
    setBusyActionId(`${task.id}:${delegateToManager ? "mgr" : "board"}`);
    try {
      const res = await botsApi.finchAdoptTask({
        taskId: task.id,
        title: task.title,
        description: task.description || task.goal || task.title,
        rewardAmount: task.rewardAmount,
        rewardCurrency: task.rewardCurrency,
        url: task.url,
        delegateToManager,
      });
      await onRefresh();
      if (delegateToManager) {
        notify(`Delegated "${res.title}" to Manager bot`);
        onOpenManager();
      } else {
        notify(`Added "${res.title}" to Kanban Board`);
        onOpenKanban();
      }
    } catch (err: any) {
      notify(err?.message || "Failed to adopt Finch task.");
    } finally {
      setBusyActionId(null);
    }
  };

  const handleImportSkill = async (item: FinchMarketItem) => {
    setBusyActionId(`skill:${item.id}`);
    try {
      const res = await botsApi.finchImportSkill({
        id: item.id,
        slug: item.slug,
        name: item.name,
        summary: item.summary,
        category: item.category,
        priceDisplay: item.priceDisplay,
        url: item.url,
      });
      await onRefresh();
      notify(`Imported skill "${res.skill.name}" into Bots Studio`);
      onOpenSkills();
    } catch (err: any) {
      notify(err?.message || "Failed to import Finch skill.");
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRunMcpTool = async () => {
    if (!selectedTool) return;
    let parsedArgs: Record<string, unknown> = {};
    try {
      const raw = toolArgsJson.trim();
      parsedArgs = raw ? JSON.parse(raw) : {};
      if (!parsedArgs || typeof parsedArgs !== "object" || Array.isArray(parsedArgs)) {
        throw new Error("Tool arguments must be a JSON object.");
      }
    } catch (err: any) {
      notify(err?.message || "Invalid JSON arguments.");
      return;
    }

    setToolRunning(true);
    setQueuedApprovalId(null);
    setToolOutput(null);
    try {
      const res = await botsApi.finchCallTool(
        selectedTool.name,
        parsedArgs,
        confirmSpendOrWrite
      );
      if (res.status === "approval_queued") {
        setQueuedApprovalId(res.approvalId || "pending");
        setToolOutput(res.summary);
        await onRefresh();
        notify("Action queued in Approvals for review");
      } else {
        setToolOutput(
          typeof res.result === "string"
            ? res.result
            : JSON.stringify(res.result, null, 2)
        );
        notify(`Executed ${selectedTool.name}`);
      }
    } catch (err: any) {
      setToolOutput(`Error: ${err?.message || "Tool call failed"}`);
      notify(err?.message || "Finch MCP tool execution failed.");
    } finally {
      setToolRunning(false);
    }
  };

  const callbackUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/auth/finch/callback`
      : status?.redirectUri || "";

  return (
    <div className="space-y-6">
      {/* Connection Header Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-[16px] font-semibold tracking-tight text-slate-900">
                Finch Market & Remote MCP
              </h2>
              {status?.connected ? (
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                  Connected{status.accountLabel ? ` · ${status.accountLabel}` : ""}
                </span>
              ) : (
                <span className="text-[11.5px] font-medium text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                  Public catalog mode
                </span>
              )}
            </div>
            <p className="text-[12.5px] text-slate-600 leading-relaxed max-w-2xl">
              Browse live skills, agents, and USDC bounty tasks from{" "}
              <span className="font-mono text-[12px] text-slate-800">finchtech.ai</span>, delegate
              bounties to your Manager bot, or connect via OAuth 2.1 + PKCE to run authenticated
              Remote MCP tools with approval gating.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {status?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleRefreshMcp()}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer"
                >
                  Sync MCP ({status.mcpToolsCount})
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[12px] font-medium text-rose-700 cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleStartOAuth()}
                  disabled={oauthBusy}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[12.5px] font-medium cursor-pointer"
                >
                  {oauthBusy ? "Authorizing…" : "Connect Finch OAuth"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBearerForm((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 cursor-pointer"
                >
                  {showBearerForm ? "Hide Token" : "Use Bearer Token"}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Metadata bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-500">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              MCP endpoint:{" "}
              <code className="font-mono text-slate-700">https://www.finchtech.ai/mcp</code>
            </span>
            {status?.connected && (
              <>
                <span>
                  Auth rail:{" "}
                  <strong className="font-medium text-slate-700">
                    {status.authRail || status.authMode}
                  </strong>
                </span>
                <span>
                  Scopes:{" "}
                  <strong className="font-medium text-slate-700">
                    {status.grantedScopes.length > 0
                      ? status.grantedScopes.join(", ")
                      : "default"}
                  </strong>
                </span>
              </>
            )}
          </div>
          {callbackUrl && (
            <span className="font-mono text-[11px] text-slate-500 truncate max-w-full">
              OAuth callback: {callbackUrl}
            </span>
          )}
        </div>

        {showBearerForm && !status?.connected && (
          <form
            onSubmit={(e) => void handleConnectBearer(e)}
            className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="password"
              value={bearerInput}
              onChange={(e) => setBearerInput(e.target.value)}
              placeholder="Paste Finch Bearer access token or API key (stored server-side only)"
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[12.5px] text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-slate-900"
            />
            <button
              type="submit"
              disabled={bearerBusy || !bearerInput.trim()}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[12.5px] font-medium cursor-pointer shrink-0"
            >
              {bearerBusy ? "Connecting…" : "Connect Token"}
            </button>
          </form>
        )}
      </section>

      {/* Catalog Controls & Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              { id: "tasks", label: "Tasks & Bounties", count: tasks.length || undefined },
              { id: "agents", label: "Agents", count: agents.length || undefined },
              { id: "skills", label: "Skills", count: skills.length || undefined },
              {
                id: "mcp",
                label: "MCP Tools",
                count: status?.connected ? status.mcpToolsCount : undefined,
              },
            ] as Array<{ id: FinchSubTab; label: string; count?: number }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
              {t.count !== undefined ? (
                <span className="ml-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                  {t.count}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {subTab !== "mcp" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadCatalog(subTab, query, priceFilter);
            }}
            className="flex items-center gap-2 flex-wrap"
          >
            {(subTab === "agents" || subTab === "skills") && (
              <select
                value={priceFilter}
                onChange={(e) =>
                  setPriceFilter(e.target.value as "any" | "free" | "paid")
                }
                aria-label="Filter by price"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] text-slate-700 outline-none focus:border-slate-900"
              >
                <option value="any">Any price</option>
                <option value="free">Free only</option>
                <option value="paid">Paid only</option>
              </select>
            )}
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search Finch ${subTab}…`}
              className="w-52 sm:w-64 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] text-slate-900 placeholder-slate-400 outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 cursor-pointer"
            >
              Search
            </button>
          </form>
        )}
      </div>

      {/* Feed Error */}
      {feedError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700 flex items-center justify-between gap-3">
          <span>{feedError}</span>
          <button
            type="button"
            onClick={() => void loadCatalog(subTab, query, priceFilter)}
            className="px-2.5 py-1 rounded-md border border-rose-200 bg-white text-rose-700 text-[12px] font-medium cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Tasks & Bounties */}
      {subTab === "tasks" && (
        <div className="space-y-3">
          {loadingFeed ? (
            <div className="py-12 flex items-center justify-center">
              <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
            </div>
          ) : tasks.length === 0 ? (
            <div className="py-12 text-center rounded-xl border border-dashed border-slate-200 bg-white text-[13px] text-slate-500">
              No live Finch tasks match your filter right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {tasks.map((task) => {
                const mgrBusy = busyActionId === `${task.id}:mgr`;
                const boardBusy = busyActionId === `${task.id}:board`;
                return (
                  <article
                    key={task.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-[14px] font-semibold text-slate-900 leading-snug">
                          {task.title}
                        </h3>
                        <span className="text-[12px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 tabular-nums">
                          {task.rewardAmount} {task.rewardCurrency}
                        </span>
                      </div>

                      <p className="text-[12.5px] text-slate-600 leading-relaxed line-clamp-3">
                        {task.description || task.goal || "Open Finch Market task."}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        <span>Status: {task.status}</span>
                        {task.escrowStatus && <span>Escrow: {task.escrowStatus}</span>}
                        {task.requesterUsername && <span>By @{task.requesterUsername}</span>}
                        {task.participationModel && <span>Mode: {task.participationModel}</span>}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={Boolean(busyActionId)}
                          onClick={() => void handleAdoptTask(task, true)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[12px] font-medium cursor-pointer"
                        >
                          {mgrBusy ? "Delegating…" : "Delegate to Manager"}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyActionId)}
                          onClick={() => void handleAdoptTask(task, false)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-[12px] font-medium cursor-pointer"
                        >
                          {boardBusy ? "Adding…" : "Add to Board"}
                        </button>
                      </div>
                      {isSafeHttpsUrl(task.url) && (
                        <a
                          href={task.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11.5px] font-medium text-slate-500 hover:text-slate-900"
                        >
                          View on Finch →
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Agents */}
      {subTab === "agents" && (
        <div>
          {loadingFeed ? (
            <div className="py-12 flex items-center justify-center">
              <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
            </div>
          ) : agents.length === 0 ? (
            <div className="py-12 text-center rounded-xl border border-dashed border-slate-200 bg-white text-[13px] text-slate-500">
              No Finch Market agents matched your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {agents.map((agent) => (
                <article
                  key={agent.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-[14px] font-semibold text-slate-900 truncate">
                          {agent.name}
                        </h3>
                        {agent.creator && (
                          <div className="text-[11.5px] text-slate-500 truncate">
                            by {agent.creator}
                          </div>
                        )}
                      </div>
                      <span className="text-[11.5px] font-mono font-medium text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                        {agent.priceDisplay}
                      </span>
                    </div>

                    <p className="text-[12.5px] text-slate-600 leading-relaxed line-clamp-3">
                      {agent.summary || "Live service listed on Finch Agent Market."}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      {agent.onlineStatus && <span>Status: {agent.onlineStatus}</span>}
                      {agent.grantOperations && (
                        <span className="text-emerald-700 font-medium">{agent.grantOperations}</span>
                      )}
                      {agent.category && <span>{agent.category}</span>}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={busyActionId === `skill:${agent.id}`}
                      onClick={() => void handleImportSkill(agent)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 cursor-pointer"
                    >
                      Save Reference Skill
                    </button>
                    {isSafeHttpsUrl(agent.url) && (
                      <a
                        href={agent.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11.5px] font-medium text-slate-500 hover:text-slate-900"
                      >
                        Listing →
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Skills */}
      {subTab === "skills" && (
        <div>
          {loadingFeed ? (
            <div className="py-12 flex items-center justify-center">
              <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
            </div>
          ) : skills.length === 0 ? (
            <div className="py-12 text-center rounded-xl border border-dashed border-slate-200 bg-white text-[13px] text-slate-500">
              No Finch Market skills matched your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {skills.map((skill) => {
                const importing = busyActionId === `skill:${skill.id}`;
                return (
                  <article
                    key={skill.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-[14px] font-semibold text-slate-900 truncate">
                            {skill.name}
                          </h3>
                          {skill.category && (
                            <div className="text-[11.5px] text-slate-500 truncate">
                              {skill.category}
                              {skill.audit ? ` · Audit: ${skill.audit}` : ""}
                            </div>
                          )}
                        </div>
                        <span className="text-[11.5px] font-mono font-medium text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                          {skill.priceDisplay}
                        </span>
                      </div>

                      <p className="text-[12.5px] text-slate-600 leading-relaxed line-clamp-3">
                        {skill.summary || "Installable Finch Market skill manifest."}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={Boolean(busyActionId)}
                        onClick={() => void handleImportSkill(skill)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[12px] font-medium cursor-pointer"
                      >
                        {importing ? "Importing…" : "Import to Bots Studio"}
                      </button>
                      {isSafeHttpsUrl(skill.url) && (
                        <a
                          href={skill.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11.5px] font-medium text-slate-500 hover:text-slate-900"
                        >
                          Skill Page →
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Remote MCP Tools */}
      {subTab === "mcp" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-slate-900">
                Remote MCP Tools
              </span>
              {status?.connected && (
                <button
                  type="button"
                  onClick={() => void handleRefreshMcp()}
                  className="text-[11.5px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Refresh
                </button>
              )}
            </div>

            {!status?.connected ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-[12.5px] text-slate-600">
                  Connect Finch via OAuth 2.1 or a Bearer token above to discover and invoke live
                  Remote MCP tools.
                </p>
                <button
                  type="button"
                  onClick={() => void handleStartOAuth()}
                  disabled={oauthBusy}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Connect Finch OAuth
                </button>
              </div>
            ) : status.mcpTools.length === 0 ? (
              <div className="p-6 text-center text-[12.5px] text-slate-500">
                Connected, but no MCP tools were returned yet. Click Sync MCP above.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {status.mcpTools.map((tool) => {
                  const active = selectedTool?.name === tool.name;
                  return (
                    <button
                      key={tool.name}
                      type="button"
                      onClick={() => {
                        setSelectedTool(tool);
                        setToolArgsJson("{}");
                        setToolOutput(null);
                        setQueuedApprovalId(null);
                      }}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        active ? "bg-slate-50" : "hover:bg-slate-50/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12.5px] font-semibold text-slate-900 truncate">
                          {tool.name}
                        </span>
                        <span
                          className={`text-[10.5px] font-medium px-1.5 py-0.5 rounded border shrink-0 ${
                            tool.isWriteOrSpend
                              ? "text-amber-800 bg-amber-50 border-amber-200"
                              : "text-slate-600 bg-slate-100 border-slate-200"
                          }`}
                        >
                          {tool.isWriteOrSpend ? "Approval-gated" : "Read-only"}
                        </span>
                      </div>
                      {tool.description && (
                        <p className="text-[11.5px] text-slate-500 mt-1 line-clamp-2">
                          {tool.description}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-4">
            {selectedTool ? (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-mono text-[13.5px] font-semibold text-slate-900">
                      {selectedTool.name}
                    </h3>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                        selectedTool.isWriteOrSpend
                          ? "text-amber-800 bg-amber-50 border-amber-200"
                          : "text-emerald-700 bg-emerald-50 border-emerald-200"
                      }`}
                    >
                      {selectedTool.isWriteOrSpend
                        ? "External Write / Spend Protected"
                        : "Safe Read-Only"}
                    </span>
                  </div>
                  {selectedTool.description && (
                    <p className="text-[12.5px] text-slate-600">{selectedTool.description}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-slate-700">
                    Arguments (JSON)
                  </label>
                  <textarea
                    value={toolArgsJson}
                    onChange={(e) => setToolArgsJson(e.target.value)}
                    rows={5}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[12px] text-slate-900 outline-none focus:bg-white focus:border-slate-900"
                  />
                </div>

                {selectedTool.isWriteOrSpend && (
                  <label className="flex items-start gap-2.5 text-[12px] text-slate-700 bg-amber-50/70 border border-amber-200 rounded-lg p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmSpendOrWrite}
                      onChange={(e) => setConfirmSpendOrWrite(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Confirm external write or USDC spend right now (leave unchecked to queue in{" "}
                      <strong>Tasks → Approvals</strong> first).
                    </span>
                  </label>
                )}

                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    disabled={toolRunning}
                    onClick={() => void handleRunMcpTool()}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[12.5px] font-medium cursor-pointer"
                  >
                    {toolRunning ? "Running…" : "Run Tool"}
                  </button>
                  {queuedApprovalId && (
                    <button
                      type="button"
                      onClick={onOpenApprovals}
                      className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[12px] font-medium cursor-pointer"
                    >
                      Open Approvals Queue →
                    </button>
                  )}
                </div>

                {toolOutput && (
                  <div className="space-y-1">
                    <div className="text-[11.5px] font-medium text-slate-500">Response</div>
                    <pre className="rounded-lg border border-slate-200 bg-slate-950 text-slate-100 p-3 font-mono text-[11.5px] whitespace-pre-wrap break-words max-h-72 overflow-y-auto">
                      {toolOutput}
                    </pre>
                  </div>
                )}
              </>
            ) : (
              <div className="py-16 text-center text-[12.5px] text-slate-500">
                Select a Finch Remote MCP tool on the left to inspect its status and execute it.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
