import React, { useCallback, useEffect, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type { BotsSnapshot } from "../../shared/botTypes";
import type { FinchConnectionStatus, FinchMarketItem } from "../../shared/finchTypes";
import { BotMcpGatewayTab, BotSkillsAndToolsTab } from "../bots/BotGatewayAndSkillsTabs";
import { ConnectorIcon } from "../../ConnectorIcon";

const MCP_BRIDGE_SERVERS = [
  {
    name: "Unreal Engine",
    transport: "UE 5.8+ MCP Bridge",
    desc: "Actors, Blueprints, PCG & UAT build automation",
  },
  {
    name: "Godot",
    transport: "godot-mcp bridge",
    desc: "Live .tscn scene editing & GDScript execution",
  },
  {
    name: "Blender",
    transport: "mcp-for-blender bridge",
    desc: "Mesh cleanup, rigging & GLB asset export",
  },
];

interface ConnectorsSkillsTabProps {
  snapshot: BotsSnapshot | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onOpenFinchMarket?: () => void;
  notify: (msg: string) => void;
}

export const ConnectorsSkillsTab: React.FC<ConnectorsSkillsTabProps> = ({
  snapshot,
  loading,
  error,
  onRefresh,
  onOpenFinchMarket,
  notify,
}) => {
  const [mode, setMode] = useState<"installed" | "discover">("installed");
  const [searchQuery, setSearchQuery] = useState("");
  const [marketSkills, setMarketSkills] = useState<FinchMarketItem[]>([]);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  const loadMarketSkills = useCallback(async (q: string) => {
    setMarketLoading(true);
    setMarketError(null);
    try {
      const res = await botsApi.finchMarketSearch({ kind: "skill", q: q.trim() || undefined });
      setMarketSkills(res.items || []);
    } catch (err: any) {
      setMarketError(err?.message || "Failed to load Finch Market skills.");
    } finally {
      setMarketLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === "discover") {
      void loadMarketSkills(searchQuery);
    }
  }, [mode, loadMarketSkills]);

  const handleInstallMarketSkill = async (item: FinchMarketItem) => {
    setImportingId(item.id);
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
      notify(`Installed "${res.skill.name}" into Skills`);
    } catch (err: any) {
      notify(err?.message || "Could not install Finch skill.");
    } finally {
      setImportingId(null);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredSkills = (snapshot?.skills || []).filter(
    (sk) =>
      !q ||
      sk.name.toLowerCase().includes(q) ||
      sk.description.toLowerCase().includes(q) ||
      sk.id.toLowerCase().includes(q)
  );

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMode("installed")}
            className={`px-3 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              mode === "installed"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Installed
            {snapshot ? (
              <span className="ml-1.5 font-mono text-[11px] tabular-nums text-slate-400">
                {snapshot.skills.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setMode("discover")}
            className={`px-3 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              mode === "discover"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Discover Finch Skills
          </button>
        </div>

        {onOpenFinchMarket && (
          <button
            type="button"
            onClick={onOpenFinchMarket}
            className="text-[12px] font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Finch Market →
          </button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "discover") void loadMarketSkills(searchQuery);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            mode === "installed"
              ? "Filter installed skills..."
              : "Search live Finch Market skills..."
          }
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-slate-900 transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              if (mode === "discover") void loadMarketSkills("");
            }}
            className="px-2.5 py-2 text-[12px] text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Clear
          </button>
        )}
        {mode === "discover" && (
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Search
          </button>
        )}
      </form>

      {mode === "installed" ? (
        loading && !snapshot ? (
          <div className="py-12 flex items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
          </div>
        ) : error && !snapshot ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-[12px] font-medium text-rose-700 cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        ) : snapshot ? (
          filteredSkills.length === 0 && q ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl text-[13px] text-slate-500">
              No installed skills match "{searchQuery}".
            </div>
          ) : (
            <BotSkillsAndToolsTab
              skills={filteredSkills}
              tools={snapshot.tools}
              bots={snapshot.bots}
              onRefresh={onRefresh}
              notify={notify}
              section="skills"
            />
          )
        ) : null
      ) : marketLoading ? (
        <div className="py-12 flex items-center justify-center">
          <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
        </div>
      ) : marketError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700 flex items-center justify-between gap-3">
          <span>{marketError}</span>
          <button
            type="button"
            onClick={() => void loadMarketSkills(searchQuery)}
            className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-[12px] font-medium text-rose-700 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      ) : marketSkills.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl text-[13px] text-slate-500">
          No Finch Market skills matched your query.
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {marketSkills.map((item) => {
            const busy = importingId === item.id;
            return (
              <div
                key={item.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[13.5px] font-semibold text-slate-900 truncate">
                    {item.name}
                  </div>
                  <p className="text-[12px] text-slate-600 line-clamp-2">
                    {item.summary || "Installable Finch Market skill manifest."}
                  </p>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                    {item.category && <span>{item.category}</span>}
                    {item.category && <span aria-hidden="true">·</span>}
                    <span className="font-mono tabular-nums">{item.priceDisplay}</span>
                    {item.audit && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Audit: {item.audit}</span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(importingId)}
                  onClick={() => void handleInstallMarketSkill(item)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                >
                  {busy ? "Installing…" : "Install Skill"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ConnectorsMcpsTabProps {
  snapshot: BotsSnapshot | null;
  finchStatus: FinchConnectionStatus | null;
  loading: boolean;
  error: string | null;
  connectorState: Record<string, boolean>;
  onRefresh: () => Promise<void>;
  onOpenGameBridge: (connectorName: string) => void;
  onOpenFinchMarket?: () => void;
  notify: (msg: string) => void;
}

export const ConnectorsMcpsTab: React.FC<ConnectorsMcpsTabProps> = ({
  snapshot,
  finchStatus,
  loading,
  error,
  connectorState,
  onRefresh,
  onOpenGameBridge,
  onOpenFinchMarket,
  notify,
}) => {
  const [syncingFinch, setSyncingFinch] = useState(false);

  const handleSyncFinch = async () => {
    setSyncingFinch(true);
    try {
      const next = await botsApi.finchRefreshMcp();
      await onRefresh();
      notify(`Synced ${next.mcpToolsCount} Finch MCP tool(s)`);
    } catch (err: any) {
      notify(err?.message || "Failed to sync Finch MCP tools.");
    } finally {
      setSyncingFinch(false);
    }
  };

  const handleDisconnectFinch = async () => {
    try {
      await botsApi.finchDisconnect();
      await onRefresh();
      notify("Disconnected Finch Remote MCP");
    } catch (err: any) {
      notify(err?.message || "Failed to disconnect Finch.");
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
      {/* Remote & Editor MCP Servers */}
      <section className="space-y-2 max-w-4xl">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[13.5px] font-semibold text-slate-900">
              Remote & Editor MCP Servers
            </h3>
            <p className="text-[12px] text-slate-500">
              External Model Context Protocol endpoints and live editor bridges.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Refresh
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {/* Finch Remote MCP */}
          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border bg-slate-50 border-slate-200">
                <ConnectorIcon name="Finch Market" size={19} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium text-slate-900 truncate">
                  Finch Market Remote MCP
                </div>
                <div className="text-[11.5px] text-slate-500 font-mono truncate">
                  https://www.finchtech.ai/mcp
                </div>
                <div className="text-[11.5px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={
                      finchStatus?.connected
                        ? "text-emerald-700 font-medium"
                        : "text-slate-500"
                    }
                  >
                    {finchStatus?.connected
                      ? `Connected${finchStatus.accountLabel ? ` as ${finchStatus.accountLabel}` : ""}`
                      : "Not connected"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>OAuth 2.1 + PKCE</span>
                  {finchStatus?.connected && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {finchStatus.mcpToolsCount} tools synced
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {finchStatus?.connected && (
                <>
                  <button
                    type="button"
                    disabled={syncingFinch}
                    onClick={() => void handleSyncFinch()}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {syncingFinch ? "Syncing…" : "Sync Tools"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectFinch()}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-[12px] font-medium text-rose-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Disconnect
                  </button>
                </>
              )}
              {onOpenFinchMarket && (
                <button
                  type="button"
                  onClick={onOpenFinchMarket}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {finchStatus?.connected ? "Run Tools" : "Connect MCP"}
                </button>
              )}
            </div>
          </div>

          {/* Local Editor & 3D MCP Bridges */}
          {MCP_BRIDGE_SERVERS.map((bridge) => {
            const active = Boolean(connectorState[bridge.name]);
            return (
              <div
                key={bridge.name}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border bg-slate-50 border-slate-200">
                    <ConnectorIcon name={bridge.name} size={19} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium text-slate-900 truncate">
                      {bridge.name} MCP Bridge
                    </div>
                    <div className="text-[11.5px] text-slate-500 truncate">{bridge.desc}</div>
                    <div className="text-[11.5px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className={active ? "text-emerald-700 font-medium" : "text-slate-500"}>
                        {active ? "Configured" : "Not configured"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{bridge.transport}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenGameBridge(bridge.name)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                >
                  Configure Bridge
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Inbound MCP Gateway */}
      <section className="max-w-4xl pt-2 border-t border-slate-200">
        {loading && !snapshot ? (
          <div className="py-10 flex items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
          </div>
        ) : error && !snapshot ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-[12px] font-medium text-rose-700 cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        ) : snapshot ? (
          <BotMcpGatewayTab
            status={snapshot.mcpStatus}
            onRefresh={onRefresh}
            notify={notify}
          />
        ) : null}
      </section>
    </div>
  );
};
