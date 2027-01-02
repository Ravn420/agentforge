import React from "react";
import type { BotsSnapshot, OfficePodLayout } from "../../../shared/botTypes";
import {
  ACTIVITY_META,
  BotActivityState,
  OFFICE_DIMS,
  ZONE_POSITIONS,
  getBotAccentColor,
  getDeskSlots,
  getStandupSeat,
  resolveBotActivity,
} from "./officeLayout";

export type FloorplanSelection =
  | { kind: "bot"; botId: string }
  | { kind: "kanban" }
  | { kind: "kanban_card"; taskId: string }
  | { kind: "brain" }
  | { kind: "standup" }
  | { kind: "approvals" }
  | { kind: "mcp" }
  | { kind: "gym" }
  | { kind: "janitor" }
  | { kind: "research" }
  | { kind: "brainstorm" }
  | { kind: "development" }
  | null;

interface Office2DFloorplanProps {
  snapshot: BotsSnapshot;
  customPods?: OfficePodLayout[];
  standupMode: boolean;
  selected: FloorplanSelection;
  onSelect: (sel: FloorplanSelection) => void;
  ephemeralStates: Record<string, { state: BotActivityState; reason: string; expiresAt: number }>;
  handoffLines: Array<{ id: string; fromBotId: string; toBotId: string }>;
  residualTotal: number;
  nightTone: boolean;
}

const PAD = 1.2;
const VIEW_W = OFFICE_DIMS.width + PAD * 2;
const VIEW_H = OFFICE_DIMS.depth + PAD * 2;

function toSvgX(x: number): number {
  return x - OFFICE_DIMS.minX + PAD;
}
function toSvgY(z: number): number {
  return z + OFFICE_DIMS.halfD + PAD;
}

export const Office2DFloorplan: React.FC<Office2DFloorplanProps> = ({
  snapshot,
  customPods,
  standupMode,
  selected,
  onSelect,
  ephemeralStates,
  handoffLines,
  residualTotal,
  nightTone,
}) => {
  const slots = getDeskSlots(snapshot.bots.length, customPods);
  const pendingApprovals = snapshot.approvals.filter((a) => a.status === "pending").length;
  const queuedCount = snapshot.kanban.filter((k) => k.column === "queued").length;

  const botPositions = new Map<string, { x: number; z: number; act: ReturnType<typeof resolveBotActivity>; accent: string }>();
  const standupBots = snapshot.bots.filter(
    (b) => resolveBotActivity(b, snapshot, standupMode, ephemeralStates[b.id]).state === "standup"
  );

  let apprIdx = 0;
  let kIdx = 0;
  let mcpIdx = 0;
  let brIdx = 0;
  let gymIdx = 0;
  let resIdx = 0;
  let bsIdx = 0;
  let devIdx = 0;

  snapshot.bots.forEach((bot, idx) => {
    const slot = slots[idx % slots.length];
    const act = resolveBotActivity(bot, snapshot, standupMode, ephemeralStates[bot.id]);
    let pos = { x: slot.seatOffset.x, z: slot.seatOffset.z };
    if (act.state === "approval") {
      pos = ZONE_POSITIONS.approvalSpots[apprIdx++ % ZONE_POSITIONS.approvalSpots.length];
    } else if (act.state === "standup") {
      const sIdx = Math.max(0, standupBots.findIndex((b) => b.id === bot.id));
      const seat = getStandupSeat(sIdx, standupBots.length);
      pos = { x: seat.x, z: seat.z };
    } else if (act.state === "queued") {
      pos = ZONE_POSITIONS.kanbanViewpoints[kIdx++ % ZONE_POSITIONS.kanbanViewpoints.length];
    } else if (act.state === "mcp_sync") {
      pos = ZONE_POSITIONS.mcpSpots[mcpIdx++ % ZONE_POSITIONS.mcpSpots.length];
    } else if (act.state === "brain_read" || act.state === "brain_write") {
      pos = ZONE_POSITIONS.brainSpots[brIdx++ % ZONE_POSITIONS.brainSpots.length];
    } else if (act.state === "skill_gym") {
      pos = ZONE_POSITIONS.gymSpots[gymIdx++ % ZONE_POSITIONS.gymSpots.length];
    } else if (act.state === "cleanup") {
      pos = ZONE_POSITIONS.janitorSpots[0];
    } else if (act.state === "deep_research") {
      pos = ZONE_POSITIONS.researchSpots[resIdx++ % ZONE_POSITIONS.researchSpots.length];
    } else if (act.state === "brainstorming") {
      pos = ZONE_POSITIONS.brainstormSpots[bsIdx++ % ZONE_POSITIONS.brainstormSpots.length];
    } else if (act.state === "development") {
      pos = ZONE_POSITIONS.developmentSpots[devIdx++ % ZONE_POSITIONS.developmentSpots.length];
    }
    const accent = `#${getBotAccentColor(bot, idx).toString(16).padStart(6, "0")}`;
    botPositions.set(bot.id, { x: pos.x, z: pos.z, act, accent });
  });

  const bgClass = nightTone ? "bg-slate-900" : "bg-[#e7edf3]";
  const floorFill = nightTone ? "#1e293b" : "#f8fafc";
  const floorStroke = nightTone ? "#334155" : "#cbd5e1";
  const labelFill = nightTone ? "#e2e8f0" : "#0f172a";
  const subFill = nightTone ? "#94a3b8" : "#64748b";
  const zoneFill = nightTone ? "#273549" : "#ffffff";
  const zoneStroke = nightTone ? "#475569" : "#cbd5e1";

  return (
    <div className={`w-full h-full flex items-center justify-center p-4 pb-28 sm:p-6 sm:pb-24 overflow-auto ${bgClass}`}>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="w-full h-full max-w-[1100px] max-h-[760px]"
        role="img"
        aria-label="Interactive 2D Agent Office floorplan"
      >
        {/* Floor boundary */}
        <rect
          x={toSvgX(OFFICE_DIMS.minX)}
          y={toSvgY(-OFFICE_DIMS.halfD)}
          width={OFFICE_DIMS.width}
          height={OFFICE_DIMS.depth}
          rx={0.5}
          fill={floorFill}
          stroke={floorStroke}
          strokeWidth={0.14}
        />

        {/* North Wing back extension floor tint & glass partition walls with open doorways */}
        <rect
          x={toSvgX(-12.0)}
          y={toSvgY(-18.5)}
          width={24}
          height={10}
          rx={0.2}
          fill={nightTone ? "#182436" : "#f1f5f9"}
          opacity={0.75}
        />
        <g stroke={nightTone ? "#64748b" : "#94a3b8"} strokeWidth={0.16} strokeLinecap="square">
          {/* Back wall partition at z = -8.5 leaving 2.2m doorways at -8.0, 0, +8.0 */}
          <line x1={toSvgX(-12.0)} y1={toSvgY(-8.5)} x2={toSvgX(-9.5)} y2={toSvgY(-8.5)} />
          <line x1={toSvgX(-6.5)} y1={toSvgY(-8.5)} x2={toSvgX(-1.5)} y2={toSvgY(-8.5)} />
          <line x1={toSvgX(1.5)} y1={toSvgY(-8.5)} x2={toSvgX(6.5)} y2={toSvgY(-8.5)} />
          <line x1={toSvgX(9.5)} y1={toSvgY(-8.5)} x2={toSvgX(12.0)} y2={toSvgY(-8.5)} />
          {/* Side room dividers at x = -4.0 and x = +4.0 */}
          <line x1={toSvgX(-4.0)} y1={toSvgY(-18.5)} x2={toSvgX(-4.0)} y2={toSvgY(-8.5)} />
          <line x1={toSvgX(4.0)} y1={toSvgY(-18.5)} x2={toSvgX(4.0)} y2={toSvgY(-8.5)} />
        </g>

        {/* Desk pods */}
        {slots.map((slot) => {
          const isEW = Math.abs(Math.sin(slot.rotationY)) > 0.7;
          const w = isEW ? 0.92 : 2.04;
          const h = isEW ? 2.04 : 0.92;
          return (
            <rect
              key={`desk-${slot.index}`}
              x={toSvgX(slot.position.x) - w / 2}
              y={toSvgY(slot.position.z) - h / 2}
              width={w}
              height={h}
              rx={0.12}
              fill={nightTone ? "#334155" : "#e2d4be"}
              stroke={zoneStroke}
              strokeWidth={0.07}
            />
          );
        })}

        {/* Zones */}
        {[
          {
            kind: "kanban" as const,
            x: ZONE_POSITIONS.kanban.x,
            z: ZONE_POSITIONS.kanban.z,
            w: 6.1,
            h: 1.5,
            label: "Kanban",
            sub: `${queuedCount} queued`,
            alert: false,
          },
          {
            kind: "brain" as const,
            x: ZONE_POSITIONS.brain.x,
            z: ZONE_POSITIONS.brain.z,
            w: 3.6,
            h: 1.4,
            label: "Brain",
            sub: `${snapshot.brain.length} notes`,
            alert: false,
          },
          {
            kind: "standup" as const,
            x: ZONE_POSITIONS.standup.x,
            z: ZONE_POSITIONS.standup.z,
            w: 4.4,
            h: 2.7,
            label: "Standup",
            sub: `${snapshot.groupChats.length} rooms`,
            alert: false,
          },
          {
            kind: "approvals" as const,
            x: ZONE_POSITIONS.approvals.x,
            z: ZONE_POSITIONS.approvals.z,
            w: 3.2,
            h: 1.2,
            label: "Approvals",
            sub: pendingApprovals > 0 ? `${pendingApprovals} pending` : "Clear",
            alert: pendingApprovals > 0,
          },
          {
            kind: "mcp" as const,
            x: ZONE_POSITIONS.mcp.x,
            z: ZONE_POSITIONS.mcp.z,
            w: 1.8,
            h: 2.5,
            label: "MCP",
            sub: snapshot.mcpStatus.healthy ? "Ready" : "Check",
            alert: !snapshot.mcpStatus.healthy,
          },
          {
            kind: "gym" as const,
            x: ZONE_POSITIONS.gym.x,
            z: ZONE_POSITIONS.gym.z,
            w: 3.0,
            h: 2.6,
            label: "Skill Gym",
            sub: `${snapshot.skills.length} skills`,
            alert: false,
          },
          {
            kind: "janitor" as const,
            x: ZONE_POSITIONS.janitor.x,
            z: ZONE_POSITIONS.janitor.z,
            w: 1.5,
            h: 2.0,
            label: "Janitor",
            sub: residualTotal > 0 ? `${residualTotal} temp` : "Clean",
            alert: residualTotal > 0,
            accent: undefined as string | undefined,
          },
          {
            kind: "research" as const,
            x: ZONE_POSITIONS.research.x,
            z: ZONE_POSITIONS.research.z,
            w: 8.2,
            h: 4.9,
            label: "Research Room",
            sub: `${snapshot.brain.length} notes · Verified`,
            alert: false,
            accent: "#0f766e",
          },
          {
            kind: "brainstorm" as const,
            x: ZONE_POSITIONS.brainstorm.x,
            z: ZONE_POSITIONS.brainstorm.z,
            w: 8.2,
            h: 4.9,
            label: "Brainstorming Lounge",
            sub: `${snapshot.groupChats.length} rooms · Ideate`,
            alert: false,
            accent: "#4f46e5",
          },
          {
            kind: "development" as const,
            x: ZONE_POSITIONS.development.x,
            z: ZONE_POSITIONS.development.z,
            w: 8.2,
            h: 4.9,
            label: "Development Office",
            sub: `${snapshot.kanban.filter((k) => k.column === "running").length} running · ${queuedCount} queued`,
            alert: false,
            accent: "#2563eb",
          },
        ].map((z) => {
          const isSel = selected?.kind === z.kind;
          const borderColor = isSel
            ? z.accent || "#0f766e"
            : z.alert
              ? "#d97706"
              : z.accent
                ? z.accent
                : zoneStroke;
          return (
            <g
              key={z.kind}
              className="cursor-pointer"
              onClick={() => onSelect({ kind: z.kind })}
            >
              <rect
                x={toSvgX(z.x) - z.w / 2}
                y={toSvgY(z.z) - z.h / 2}
                width={z.w}
                height={z.h}
                rx={0.22}
                fill={zoneFill}
                stroke={borderColor}
                strokeWidth={isSel ? 0.2 : z.accent ? 0.12 : 0.09}
              />
              {z.accent && (
                <rect
                  x={toSvgX(z.x) - z.w / 2}
                  y={toSvgY(z.z) - z.h / 2}
                  width={z.w}
                  height={0.34}
                  rx={0.14}
                  fill={z.accent}
                  opacity={0.9}
                />
              )}
              <text
                x={toSvgX(z.x)}
                y={toSvgY(z.z) - 0.12}
                textAnchor="middle"
                fontSize={z.accent ? 0.64 : 0.56}
                fontWeight={600}
                fill={labelFill}
              >
                {z.label}
              </text>
              <text
                x={toSvgX(z.x)}
                y={toSvgY(z.z) + 0.48}
                textAnchor="middle"
                fontSize={z.accent ? 0.46 : 0.42}
                fill={z.alert ? "#b45309" : subFill}
              >
                {z.sub}
              </text>
            </g>
          );
        })}

        {/* Coffee corner */}
        <g>
          <rect
            x={toSvgX(ZONE_POSITIONS.coffee.x) - 0.8}
            y={toSvgY(ZONE_POSITIONS.coffee.z) - 1.3}
            width={1.6}
            height={2.6}
            rx={0.18}
            fill={nightTone ? "#273549" : "#f1f5f9"}
            stroke={zoneStroke}
            strokeWidth={0.07}
          />
          <text
            x={toSvgX(ZONE_POSITIONS.coffee.x)}
            y={toSvgY(ZONE_POSITIONS.coffee.z) + 0.16}
            textAnchor="middle"
            fontSize={0.42}
            fill={subFill}
          >
            Coffee
          </text>
        </g>

        {/* Live handoff arcs */}
        {handoffLines.map((line) => {
          const from = botPositions.get(line.fromBotId);
          const to = botPositions.get(line.toBotId);
          if (!from || !to) return null;
          return (
            <line
              key={line.id}
              x1={toSvgX(from.x)}
              y1={toSvgY(from.z)}
              x2={toSvgX(to.x)}
              y2={toSvgY(to.z)}
              stroke="#0284c7"
              strokeWidth={0.12}
              strokeDasharray="0.3 0.2"
              opacity={0.85}
            />
          );
        })}

        {/* Bots */}
        {snapshot.bots.map((bot) => {
          const info = botPositions.get(bot.id);
          if (!info) return null;
          const isSel = selected?.kind === "bot" && selected.botId === bot.id;
          const meta = ACTIVITY_META[info.act.state];
          return (
            <g
              key={bot.id}
              className="cursor-pointer"
              onClick={() => onSelect({ kind: "bot", botId: bot.id })}
            >
              {isSel && (
                <circle
                  cx={toSvgX(info.x)}
                  cy={toSvgY(info.z)}
                  r={0.82}
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth={0.12}
                />
              )}
              <circle
                cx={toSvgX(info.x)}
                cy={toSvgY(info.z)}
                r={0.58}
                fill={info.accent}
                stroke="#ffffff"
                strokeWidth={0.1}
              />
              <text
                x={toSvgX(info.x)}
                y={toSvgY(info.z) + 0.19}
                textAnchor="middle"
                fontSize={0.48}
                fontWeight={700}
                fill="#ffffff"
              >
                {bot.name.slice(0, 1).toUpperCase()}
              </text>
              <text
                x={toSvgX(info.x)}
                y={toSvgY(info.z) + 1.05}
                textAnchor="middle"
                fontSize={0.44}
                fontWeight={600}
                fill={labelFill}
              >
                {bot.name}
              </text>
              <text
                x={toSvgX(info.x)}
                y={toSvgY(info.z) + 1.48}
                textAnchor="middle"
                fontSize={0.34}
                fill={meta.colorHex}
              >
                {meta.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
