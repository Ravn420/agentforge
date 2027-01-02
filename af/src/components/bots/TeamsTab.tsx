import React, { useEffect, useMemo, useState } from "react";
import { botsApi } from "../../utils/botsApi";
import type {
  BotProfile,
  BotTeam,
  BotTeamMember,
  BotTeamMode,
  BotTeamRunRecord,
  BotToolMeta,
} from "../../shared/botTypes";
import { ToolAssignmentPicker } from "./ToolAssignmentPicker";

interface TeamsTabProps {
  bots: BotProfile[];
  teams: BotTeam[];
  tools: BotToolMeta[];
  onRefresh: () => Promise<void>;
  onOpenGroupChat: (roomId: string) => void;
  notify: (msg: string) => void;
}

interface TeamBlueprint {
  key: string;
  label: string;
  name: string;
  emoji: string;
  taskFocus: string;
  mode: BotTeamMode;
  missionPrompt: string;
  preferredBotIds: string[];
  defaultRoles: Record<string, string>;
  leadBotId?: string;
}

const TEAM_EMOJIS = ["🎮", "🚀", "🛠️", "🔍", "🎨", "🛡️", "📋", "⚡", "🧠", "🎯"];

const STARTER_BLUEPRINTS: TeamBlueprint[] = [
  {
    key: "game-launch",
    label: "Game Launch Squad",
    name: "Game Launch Squad",
    emoji: "🎮",
    taskFocus: "Design, build plan, and ship-readiness for game features and releases",
    mode: "sequential",
    missionPrompt:
      "Coordinate feature planning, player-facing UX, backend/build architecture, and release readiness. Flag dependencies and concrete acceptance criteria before shipping.",
    preferredBotIds: ["atlas", "pixel", "bolt", "warden"],
    defaultRoles: {
      atlas: "Lead Producer",
      pixel: "UX & UI Designer",
      bolt: "Systems Engineer",
      warden: "Release QA",
    },
    leadBotId: "atlas",
  },
  {
    key: "bug-triage",
    label: "Bug Triage & QA",
    name: "Bug Triage & QA",
    emoji: "🛠️",
    taskFocus: "Root-cause analysis, fix design, and security regression checks",
    mode: "sequential",
    missionPrompt:
      "Reproduce and isolate root causes from evidence, propose the smallest safe fix, verify edge cases and security impact, and list exact verification checks.",
    preferredBotIds: ["scout", "bolt", "sentry"],
    defaultRoles: {
      scout: "Investigator",
      bolt: "Fix Architect",
      sentry: "Regression Auditor",
    },
    leadBotId: "bolt",
  },
  {
    key: "design-narrative",
    label: "Design & Narrative",
    name: "Design & Narrative",
    emoji: "🎨",
    taskFocus: "Independent creative, mechanics, and player-flow proposals",
    mode: "roundtable",
    missionPrompt:
      "Offer distinct, original proposals covering structure, user/player experience, and technical feasibility. Highlight trade-offs clearly so the Lead can synthesize one strong direction.",
    preferredBotIds: ["atlas", "scout", "pixel"],
    defaultRoles: {
      atlas: "Creative Lead",
      scout: "World & Research",
      pixel: "Experience Designer",
    },
    leadBotId: "atlas",
  },
  {
    key: "security-release",
    label: "Security & Release Audit",
    name: "Security & Release Audit",
    emoji: "🛡️",
    taskFocus: "Pre-release safety review, permissions, and go/no-go sign-off",
    mode: "sequential",
    missionPrompt:
      "Audit trust boundaries, input validation, credential isolation, pending approvals, and release checklists. End with a clear go or no-go recommendation.",
    preferredBotIds: ["sentry", "bolt", "warden"],
    defaultRoles: {
      sentry: "Security Lead",
      bolt: "Backend Reviewer",
      warden: "Release Gatekeeper",
    },
    leadBotId: "warden",
  },
];

function formatRunStatus(status?: BotTeam["lastStatus"] | BotTeamRunRecord["status"]) {
  switch (status) {
    case "ok":
      return { label: "Completed", cls: "text-emerald-700" };
    case "approval_pending":
      return { label: "Approval pending", cls: "text-amber-700" };
    case "error":
      return { label: "Error", cls: "text-rose-700" };
    default:
      return { label: "Ready", cls: "text-slate-500" };
  }
}

function formatDuration(ms?: number) {
  if (!ms || ms <= 0) return "";
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatRelativeTime(iso?: string) {
  if (!iso) return "Never run";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export const BotTeamsTab: React.FC<TeamsTabProps> = ({
  bots,
  teams,
  tools,
  onRefresh,
  onOpenGroupChat,
  notify,
}) => {
  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [emojiDraft, setEmojiDraft] = useState("🚀");
  const [focusDraft, setFocusDraft] = useState("");
  const [missionDraft, setMissionDraft] = useState("");
  const [modeDraft, setModeDraft] = useState<BotTeamMode>("sequential");
  const [membersDraft, setMembersDraft] = useState<BotTeamMember[]>([]);
  const [leadBotDraft, setLeadBotDraft] = useState("");
  const [restrictToolsDraft, setRestrictToolsDraft] = useState(false);
  const [allowedToolsDraft, setAllowedToolsDraft] = useState<string[]>([]);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete inline confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openingChatId, setOpeningChatId] = useState<string | null>(null);

  // Mission runner modal state
  const [runnerTeamId, setRunnerTeamId] = useState<string | null>(null);
  const [missionInput, setMissionInput] = useState("");
  const [runningMission, setRunningMission] = useState(false);
  const [runnerError, setRunnerError] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<BotTeamRunRecord | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const botMap = useMemo(() => {
    const map = new Map<string, BotProfile>();
    for (const b of bots) map.set(b.id, b);
    return map;
  }, [bots]);

  const runnerTeam = teams.find((t) => t.id === runnerTeamId) || null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editorOpen && !saving) setEditorOpen(false);
      else if (runnerTeamId && !runningMission) setRunnerTeamId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editorOpen, saving, runnerTeamId, runningMission]);

  const openNewTeam = () => {
    const initialMembers = bots.slice(0, Math.min(3, bots.length)).map((b) => ({
      botId: b.id,
      role: b.role,
    }));
    setEditingTeamId(null);
    setNameDraft("");
    setEmojiDraft("🚀");
    setFocusDraft("");
    setMissionDraft("");
    setModeDraft("sequential");
    setMembersDraft(initialMembers);
    setLeadBotDraft(initialMembers[0]?.botId || "");
    setRestrictToolsDraft(false);
    setAllowedToolsDraft(tools.map((t) => t.id));
    setSuggestNote(null);
    setFormError(null);
    setEditorOpen(true);
  };

  const openBlueprint = (bp: TeamBlueprint) => {
    const matched = bp.preferredBotIds
      .map((id) => botMap.get(id))
      .filter((b): b is BotProfile => Boolean(b));
    const fallback = matched.length > 0 ? matched : bots.slice(0, Math.min(3, bots.length));
    const members: BotTeamMember[] = fallback.map((b) => ({
      botId: b.id,
      role: bp.defaultRoles[b.id] || b.role,
    }));
    const lead =
      bp.leadBotId && members.some((m) => m.botId === bp.leadBotId)
        ? bp.leadBotId
        : members[0]?.botId || "";

    setEditingTeamId(null);
    setNameDraft(bp.name);
    setEmojiDraft(bp.emoji);
    setFocusDraft(bp.taskFocus);
    setMissionDraft(bp.missionPrompt);
    setModeDraft(bp.mode);
    setMembersDraft(members);
    setLeadBotDraft(lead);
    setRestrictToolsDraft(false);
    setAllowedToolsDraft(tools.map((t) => t.id));
    setSuggestNote(null);
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditTeam = (team: BotTeam) => {
    const validMembers = team.members.filter((m) => botMap.has(m.botId));
    setEditingTeamId(team.id);
    setNameDraft(team.name);
    setEmojiDraft(team.emoji || "👥");
    setFocusDraft(team.taskFocus || "");
    setMissionDraft(team.missionPrompt || "");
    setModeDraft(team.mode);
    setMembersDraft(validMembers.map((m) => ({ ...m })));
    setLeadBotDraft(
      validMembers.some((m) => m.botId === team.leadBotId)
        ? team.leadBotId
        : validMembers[0]?.botId || ""
    );
    const hasRestricted = Array.isArray(team.allowedTools);
    setRestrictToolsDraft(hasRestricted);
    setAllowedToolsDraft(
      hasRestricted ? team.allowedTools! : tools.map((t) => t.id)
    );
    setSuggestNote(null);
    setFormError(null);
    setEditorOpen(true);
  };

  const handleAutoPickTeamTools = async () => {
    setSuggestBusy(true);
    setSuggestNote(null);
    try {
      const res = await botsApi.recommendTeamCapabilities({
        name: nameDraft.trim(),
        taskFocus: focusDraft.trim(),
        missionPrompt: missionDraft.trim(),
        memberBotIds: membersDraft.map((m) => m.botId),
      });
      const rec = res.recommendation;
      setRestrictToolsDraft(true);
      setAllowedToolsDraft(rec.allowedTools);
      if (membersDraft.length === 0 && rec.recommendedBotIds.length > 0) {
        const picked = rec.recommendedBotIds
          .map((id) => botMap.get(id))
          .filter((b): b is BotProfile => Boolean(b))
          .map((b) => ({
            botId: b.id,
            role: rec.memberRoles[b.id] || b.role || "Specialist",
          }));
        setMembersDraft(picked);
        if (rec.recommendedLeadBotId) setLeadBotDraft(rec.recommendedLeadBotId);
      }
      if (!editingTeamId) {
        setModeDraft(rec.mode);
      }
      setSuggestNote(
        `Matched ${rec.allowedTools.length} tools for ${rec.domainLabel} · ${rec.mode} mode.`
      );
    } catch (err: any) {
      notify(err?.message || "Could not suggest team tools");
    } finally {
      setSuggestBusy(false);
    }
  };

  const toggleMember = (bot: BotProfile) => {
    setMembersDraft((prev) => {
      const exists = prev.some((m) => m.botId === bot.id);
      if (exists) {
        const next = prev.filter((m) => m.botId !== bot.id);
        if (leadBotDraft === bot.id) {
          setLeadBotDraft(next[0]?.botId || "");
        }
        return next;
      }
      if (prev.length >= 8) {
        notify("A team can have up to 8 bots");
        return prev;
      }
      const next = [...prev, { botId: bot.id, role: bot.role }];
      if (!leadBotDraft) setLeadBotDraft(bot.id);
      return next;
    });
  };

  const moveMember = (index: number, delta: -1 | 1) => {
    setMembersDraft((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const updateMemberRole = (botId: string, role: string) => {
    setMembersDraft((prev) =>
      prev.map((m) => (m.botId === botId ? { ...m, role } : m))
    );
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!nameDraft.trim()) {
      setFormError("Enter a team name.");
      return;
    }
    if (membersDraft.length === 0) {
      setFormError("Select at least one bot for the team.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: nameDraft.trim(),
        emoji: emojiDraft.trim() || "👥",
        taskFocus: focusDraft.trim(),
        missionPrompt: missionDraft.trim(),
        mode: modeDraft,
        leadBotId: leadBotDraft || membersDraft[0].botId,
        members: membersDraft.map((m) => ({
          botId: m.botId,
          role: m.role.trim() || botMap.get(m.botId)?.role || "Specialist",
        })),
        allowedTools: restrictToolsDraft ? allowedToolsDraft : null,
      };
      if (editingTeamId) {
        await botsApi.updateTeam(editingTeamId, payload);
        notify(`Updated "${payload.name}"`);
      } else {
        await botsApi.createTeam(payload);
        notify(`Created team "${payload.name}"`);
      }
      await onRefresh();
      setEditorOpen(false);
    } catch (err: any) {
      setFormError(err?.message || "Could not save team.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTeam = async (team: BotTeam) => {
    try {
      await botsApi.deleteTeam(team.id);
      setConfirmDeleteId(null);
      if (runnerTeamId === team.id) setRunnerTeamId(null);
      await onRefresh();
      notify(`Deleted "${team.name}"`);
    } catch (err: any) {
      notify(err?.message || "Failed to delete team");
    }
  };

  const handleOpenTeamChat = async (team: BotTeam) => {
    setOpeningChatId(team.id);
    try {
      const room = await botsApi.openTeamChat(team.id);
      await onRefresh();
      onOpenGroupChat(room.id);
      notify(`Opened chat room for "${team.name}"`);
    } catch (err: any) {
      notify(err?.message || "Could not open team chat");
    } finally {
      setOpeningChatId(null);
    }
  };

  const openRunner = (team: BotTeam) => {
    setRunnerTeamId(team.id);
    setMissionInput("");
    setRunnerError(null);
    setActiveRun(team.runHistory[0] || null);
    setShowHistory(false);
  };

  const handleRunMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runnerTeam || !missionInput.trim() || runningMission) return;
    setRunningMission(true);
    setRunnerError(null);
    try {
      const { run } = await botsApi.runTeamMission(runnerTeam.id, missionInput.trim());
      setActiveRun(run);
      setMissionInput("");
      await onRefresh();
      if (run.status === "approval_pending") {
        notify("Mission paused — review pending approval in Tasks");
      } else if (run.status === "error") {
        notify("Mission finished with errors");
      } else {
        notify(`Team finished in ${formatDuration(run.durationMs)}`);
      }
    } catch (err: any) {
      setRunnerError(err?.message || "Team mission failed.");
    } finally {
      setRunningMission(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard");
    } catch {
      notify("Copy unavailable in this browser");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-tight text-slate-900">
            Bot Teams
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Assemble dedicated squads with custom roles for specific tasks. Run them sequentially or as a roundtable.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewTeam}
          disabled={bots.length === 0}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-[12.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          New Team
        </button>
      </div>

      {/* Starter Blueprints */}
      <section className="space-y-2">
        <p className="text-[11.5px] font-medium uppercase tracking-wider text-slate-400">
          Starter blueprints
        </p>
        <div className="flex flex-wrap gap-2">
          {STARTER_BLUEPRINTS.map((bp) => (
            <button
              key={bp.key}
              type="button"
              onClick={() => openBlueprint(bp)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[12.5px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <span className="mr-1.5">{bp.emoji}</span>
              {bp.label}
            </button>
          ))}
        </div>
      </section>

      {/* Teams Grid */}
      {teams.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-white text-center space-y-2">
          <p className="text-[14px] font-semibold text-slate-900">No bot teams yet</p>
          <p className="text-[13px] text-slate-500 max-w-md mx-auto">
            Create a custom team or start from one of the blueprints above to group bots around a specific workflow.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={openNewTeam}
              disabled={bots.length === 0}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-[12.5px] font-medium whitespace-nowrap cursor-pointer"
            >
              Create first team
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teams.map((team) => {
            const validMembers = team.members.filter((m) => botMap.has(m.botId));
            const statusInfo =
              team.status === "running"
                ? { label: "Running…", cls: "text-slate-900 font-semibold" }
                : formatRunStatus(team.lastStatus);
            const canOpenChat = validMembers.length >= 2;
            const isDeleting = confirmDeleteId === team.id;

            return (
              <article
                key={team.id}
                className="p-5 rounded-xl border border-slate-200 bg-white flex flex-col gap-4"
              >
                {/* Top row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[19px] shrink-0">
                      {team.emoji || "👥"}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[14.5px] font-semibold text-slate-900 truncate">
                        {team.name}
                      </h3>
                      <p className="text-[12.5px] text-slate-500 line-clamp-2 mt-0.5">
                        {team.taskFocus || "General task squad"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Metadata strip */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500 border-y border-slate-100 py-2">
                  <span className="font-medium text-slate-700">
                    {team.mode === "sequential" ? "Sequential handoff" : "Roundtable + lead synthesis"}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="tabular-nums">
                    {validMembers.length} {validMembers.length === 1 ? "bot" : "bots"}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="tabular-nums">{team.runCount} runs</span>
                  <span className="text-slate-300">·</span>
                  <span className="tabular-nums">
                    {Array.isArray(team.allowedTools)
                      ? `${team.allowedTools.length} team tools`
                      : "All member tools"}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className={statusInfo.cls}>{statusInfo.label}</span>
                </div>

                {/* Member Roster */}
                <ul className="space-y-1.5">
                  {validMembers.map((member, idx) => {
                    const bot = botMap.get(member.botId)!;
                    const isLead = team.leadBotId === member.botId;
                    return (
                      <li
                        key={member.botId}
                        className="flex items-center justify-between gap-2 text-[12.5px] px-2.5 py-1.5 rounded-lg bg-slate-50"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {team.mode === "sequential" && (
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 w-3.5 shrink-0">
                              {idx + 1}.
                            </span>
                          )}
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                bot.status === "paused"
                                  ? "#94a3b8"
                                  : bot.identity?.accentColor || "#475569",
                            }}
                          />
                          <span className="text-[14px] shrink-0">{bot.emoji}</span>
                          <span className="font-medium text-slate-900 truncate">{bot.name}</span>
                          <span className="text-[11px] font-mono text-slate-400 hidden sm:inline shrink-0">
                            @{bot.identity?.handle || bot.id}
                          </span>
                          {bot.status === "paused" && (
                            <span className="text-[11px] font-medium text-amber-700 shrink-0">
                              Paused
                            </span>
                          )}
                          {isLead && (
                            <span className="text-[11px] font-medium text-slate-500 shrink-0">
                              Lead
                            </span>
                          )}
                        </div>
                        <span className="text-[12px] text-slate-500 truncate max-w-[48%] text-right">
                          {member.role || bot.role}
                        </span>
                      </li>
                    );
                  })}
                  {validMembers.length === 0 && (
                    <li className="text-[12.5px] text-rose-600">
                      No assigned bots available. Edit this team to add bots.
                    </li>
                  )}
                </ul>

                {/* Last summary */}
                {team.lastSummary && (
                  <p className="text-[12px] text-slate-500 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2 line-clamp-2">
                    <span className="font-medium text-slate-700 mr-1">
                      Last ({formatRelativeTime(team.lastRunAt)}):
                    </span>
                    {team.lastSummary}
                  </p>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between gap-2 pt-1 mt-auto flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openRunner(team)}
                      disabled={validMembers.length === 0 || team.status === "running"}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Run Mission
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenTeamChat(team)}
                      disabled={!canOpenChat || openingChatId === team.id}
                      title={
                        canOpenChat
                          ? "Open a live group chat with these bots"
                          : "Add at least 2 bots to open a group chat"
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {openingChatId === team.id ? "Opening…" : "Team Chat"}
                    </button>
                  </div>

                  {isDeleting ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDeleteTeam(team)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditTeam(team)}
                        className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(team.id)}
                        className="px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Team Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingTeamId ? "Edit bot team" : "Create bot team"}
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditorOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveTeam}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-[15px] font-semibold text-slate-900">
                {editingTeamId ? "Edit team" : "New bot team"}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setEditorOpen(false)}
                className="px-2.5 py-1 rounded-lg text-[12px] text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[12.5px] text-rose-700">
                  {formError}
                </div>
              )}

              {/* Name & Emoji */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 space-y-1.5">
                  <label className="block text-[12px] font-medium text-slate-700">
                    Team name
                  </label>
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="e.g. Combat Mechanics Squad"
                    maxLength={80}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    required
                  />
                </div>
                <div className="sm:col-span-4 space-y-1.5">
                  <label className="block text-[12px] font-medium text-slate-700">
                    Icon
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {TEAM_EMOJIS.slice(0, 5).map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setEmojiDraft(em)}
                        className={`w-8 h-8 rounded-lg border text-[15px] cursor-pointer ${
                          emojiDraft === em
                            ? "border-slate-900 bg-slate-100"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                    <input
                      type="text"
                      value={emojiDraft}
                      onChange={(e) => setEmojiDraft(e.target.value.slice(0, 4))}
                      aria-label="Custom emoji"
                      className="w-10 h-8 rounded-lg border border-slate-200 text-center text-[15px] focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                </div>
              </div>

              {/* Task Focus */}
              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-slate-700">
                  Dedicated task focus
                </label>
                <input
                  type="text"
                  value={focusDraft}
                  onChange={(e) => setFocusDraft(e.target.value)}
                  placeholder="What specific task or workflow is this team built for?"
                  maxLength={160}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              {/* Collaboration Mode */}
              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-slate-700">
                  Collaboration mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModeDraft("sequential")}
                    className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                      modeDraft === "sequential"
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <p className="text-[13px] font-semibold text-slate-900">
                      Sequential handoff
                    </p>
                    <p className="text-[12px] text-slate-500 mt-0.5">
                      Each bot builds on the previous teammate’s output in order.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModeDraft("roundtable")}
                    className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                      modeDraft === "roundtable"
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <p className="text-[13px] font-semibold text-slate-900">
                      Roundtable + synthesis
                    </p>
                    <p className="text-[12px] text-slate-500 mt-0.5">
                      Each bot answers independently, then the Lead synthesizes one deliverable.
                    </p>
                  </button>
                </div>
              </div>

              {/* Shared Mission Instructions */}
              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-slate-700">
                  Shared team instructions
                </label>
                <textarea
                  value={missionDraft}
                  onChange={(e) => setMissionDraft(e.target.value)}
                  rows={3}
                  maxLength={3000}
                  placeholder="Optional standards, format expectations, or constraints every member should follow."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:ring-2 focus:ring-slate-900/15 resize-y"
                />
              </div>

              {/* Select Bots */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-[12px] font-medium text-slate-700">
                    Select bots ({membersDraft.length}/8)
                  </label>
                  <span className="text-[11.5px] text-slate-400">
                    Click to add or remove
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {bots.map((bot) => {
                    const selected = membersDraft.some((m) => m.botId === bot.id);
                    return (
                      <button
                        key={bot.id}
                        type="button"
                        onClick={() => toggleMember(bot)}
                        className={`px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          selected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-[15px] shrink-0">{bot.emoji}</span>
                          <span className="min-w-0">
                            <span className="block text-[12.5px] font-medium truncate">
                              {bot.name}
                            </span>
                            <span
                              className={`block text-[11px] truncate ${
                                selected ? "text-slate-300" : "text-slate-500"
                              }`}
                            >
                              {bot.role}
                            </span>
                          </span>
                        </span>
                        <span className="text-[12px] font-medium shrink-0">
                          {selected ? "Added" : "Add"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Role & Order Assignment */}
              {membersDraft.length > 0 && (
                <div className="space-y-2">
                  <label className="block text-[12px] font-medium text-slate-700">
                    {modeDraft === "sequential"
                      ? "Handoff order, roles, and lead"
                      : "Member roles and lead"}
                  </label>
                  <div className="space-y-2">
                    {membersDraft.map((member, idx) => {
                      const bot = botMap.get(member.botId);
                      if (!bot) return null;
                      const isLead = leadBotDraft === member.botId;
                      return (
                        <div
                          key={member.botId}
                          className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50"
                        >
                          <div className="flex items-center gap-2 sm:w-40 shrink-0 min-w-0">
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 w-4">
                              {idx + 1}.
                            </span>
                            <span className="text-[15px] shrink-0">{bot.emoji}</span>
                            <span className="text-[12.5px] font-medium text-slate-900 truncate">
                              {bot.name}
                            </span>
                          </div>
                          <input
                            type="text"
                            value={member.role}
                            onChange={(e) => updateMemberRole(member.botId, e.target.value)}
                            maxLength={80}
                            placeholder="Assigned team role"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-[12.5px] focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                          />
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setLeadBotDraft(member.botId)}
                              className={`px-2 py-1 rounded-md text-[11.5px] font-medium border whitespace-nowrap cursor-pointer ${
                                isLead
                                  ? "border-slate-900 bg-slate-900 text-white"
                                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                              }`}
                            >
                              {isLead ? "Lead" : "Make lead"}
                            </button>
                            {modeDraft === "sequential" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => moveMember(idx, -1)}
                                  disabled={idx === 0}
                                  className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] text-slate-600 disabled:opacity-35 hover:bg-slate-100 cursor-pointer"
                                  aria-label={`Move ${bot.name} earlier`}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveMember(idx, 1)}
                                  disabled={idx === membersDraft.length - 1}
                                  className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11.5px] text-slate-600 disabled:opacity-35 hover:bg-slate-100 cursor-pointer"
                                  aria-label={`Move ${bot.name} later`}
                                >
                                  ↓
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Team Tool Boundary */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-slate-700">
                      Team tools
                    </label>
                    <p className="text-[11.5px] text-slate-500">
                      Optionally cap which tools members can use during this team&apos;s missions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoPickTeamTools}
                    disabled={suggestBusy}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {suggestBusy ? "Matching…" : "Auto-pick for task"}
                  </button>
                </div>
                {suggestNote && (
                  <p className="text-[11.5px] text-slate-600">{suggestNote}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRestrictToolsDraft(false)}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                      !restrictToolsDraft
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <p className="text-[12.5px] font-semibold text-slate-900">
                      Use each member&apos;s tools
                    </p>
                    <p className="text-[11.5px] text-slate-500 mt-0.5">
                      Each bot keeps its own assigned tool list.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRestrictToolsDraft(true);
                      if (allowedToolsDraft.length === 0 && !editingTeamId) {
                        setAllowedToolsDraft(tools.map((t) => t.id));
                      }
                    }}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                      restrictToolsDraft
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <p className="text-[12.5px] font-semibold text-slate-900">
                      Restrict team tools
                    </p>
                    <p className="text-[11.5px] text-slate-500 mt-0.5">
                      Only tools assigned to both the bot and team can run.
                    </p>
                  </button>
                </div>
                {restrictToolsDraft && (
                  <ToolAssignmentPicker
                    tools={tools}
                    selectedToolIds={allowedToolsDraft}
                    onChange={setAllowedToolsDraft}
                    emptyWarning="No team tools enabled — team missions will be text only."
                    maxHeightClass="max-h-56"
                  />
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => !saving && setEditorOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-[12.5px] font-medium whitespace-nowrap cursor-pointer"
              >
                {saving ? "Saving…" : editingTeamId ? "Save Changes" : "Create Team"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mission Runner Modal */}
      {runnerTeam && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Run mission for ${runnerTeam.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget && !runningMission) setRunnerTeamId(null);
          }}
        >
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[20px] shrink-0">{runnerTeam.emoji}</span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                    {runnerTeam.name}
                  </h3>
                  <p className="text-[12px] text-slate-500 truncate tabular-nums">
                    {runnerTeam.mode === "sequential"
                      ? "Sequential handoff"
                      : "Roundtable + lead synthesis"}{" "}
                    · {runnerTeam.members.length} bots ·{" "}
                    {Array.isArray(runnerTeam.allowedTools)
                      ? `${runnerTeam.allowedTools.length} team tools`
                      : "All member tools"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !runningMission && setRunnerTeamId(null)}
                className="px-2.5 py-1 rounded-lg text-[12px] text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              <form onSubmit={handleRunMission} className="space-y-3">
                <label className="block text-[12px] font-medium text-slate-700">
                  Task prompt for this team
                </label>
                <textarea
                  value={missionInput}
                  onChange={(e) => setMissionInput(e.target.value)}
                  rows={3}
                  maxLength={12000}
                  disabled={runningMission}
                  placeholder={
                    runnerTeam.taskFocus
                      ? `Describe the task for ${runnerTeam.taskFocus.toLowerCase()}…`
                      : "Describe the task you want this team to tackle together…"
                  }
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:ring-2 focus:ring-slate-900/15 resize-y"
                />
                {runnerError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[12.5px] text-rose-700">
                    {runnerError}
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-[12px] text-slate-500">
                    Runs each member live with their configured model, Brain context, and approval policy.
                  </p>
                  <button
                    type="submit"
                    disabled={runningMission || !missionInput.trim()}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-[12.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {runningMission ? "Running team…" : "Run Team Mission"}
                  </button>
                </div>
              </form>

              {runningMission && (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-3">
                  <div className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin shrink-0" />
                  <p className="text-[12.5px] text-slate-700">
                    Coordinating {runnerTeam.members.length} bots in{" "}
                    {runnerTeam.mode === "sequential" ? "sequential order" : "roundtable mode"}…
                  </p>
                </div>
              )}

              {/* Active Run Output */}
              {activeRun && !runningMission && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-[12.5px]">
                        <span className="font-semibold text-slate-900">Final deliverable</span>
                        <span className={`font-medium ${formatRunStatus(activeRun.status).cls}`}>
                          {formatRunStatus(activeRun.status).label}
                        </span>
                        <span className="text-slate-400 font-mono tabular-nums text-[11.5px]">
                          {formatDuration(activeRun.durationMs)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(activeRun.finalOutput)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11.5px] font-medium text-slate-700 cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                    <p className="text-[12px] text-slate-500">
                      Task: <span className="text-slate-700">{activeRun.prompt}</span>
                    </p>
                    <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-slate-900 bg-white border border-slate-200 rounded-lg p-3.5 max-h-72 overflow-y-auto">
                      {activeRun.finalOutput}
                    </pre>
                  </div>

                  {/* Step-by-step member outputs */}
                  <div className="space-y-2.5">
                    <h4 className="text-[12px] font-medium uppercase tracking-wider text-slate-400">
                      Member contributions ({activeRun.steps.length})
                    </h4>
                    <div className="space-y-2.5">
                      {activeRun.steps.map((step, idx) => (
                        <div
                          key={`${step.botId}-${idx}`}
                          className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[15px] shrink-0">{step.botEmoji}</span>
                              <span className="text-[13px] font-semibold text-slate-900">
                                {step.botName}
                              </span>
                              <span className="text-[12px] text-slate-500">
                                {step.isSynthesis ? `Synthesis · ${step.teamRole}` : step.teamRole}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11.5px] text-slate-400 font-mono tabular-nums">
                              {step.modelUsed && <span>{step.modelUsed}</span>}
                              {step.durationMs ? <span>{formatDuration(step.durationMs)}</span> : null}
                            </div>
                          </div>
                          {step.approvalId && (
                            <p className="text-[12px] text-amber-700">
                              Paused for approval ({step.toolUsed || "tool call"}). Review in Tasks → Approvals.
                            </p>
                          )}
                          {step.error ? (
                            <p className="text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                              {step.error}
                            </p>
                          ) : (
                            <pre className="whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed text-slate-700">
                              {step.output}
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Past Run History */}
              {runnerTeam.runHistory.length > 1 && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowHistory((v) => !v)}
                    className="text-[12.5px] font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    {showHistory
                      ? "Hide previous runs"
                      : `Previous runs (${runnerTeam.runHistory.length})`}
                  </button>
                  {showHistory && (
                    <div className="space-y-1.5">
                      {runnerTeam.runHistory.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveRun(item)}
                          className={`w-full text-left px-3 py-2 rounded-lg border text-[12.5px] flex items-center justify-between gap-3 cursor-pointer ${
                            activeRun?.id === item.id
                              ? "border-slate-900 bg-slate-50"
                              : "border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <span className="truncate text-slate-800">{item.prompt}</span>
                          <span className="flex items-center gap-2 shrink-0 text-[11.5px] tabular-nums">
                            <span className={formatRunStatus(item.status).cls}>
                              {formatRunStatus(item.status).label}
                            </span>
                            <span className="text-slate-400">
                              {formatRelativeTime(item.completedAt)}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
