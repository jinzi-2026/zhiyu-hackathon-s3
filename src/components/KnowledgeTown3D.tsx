"use client";

import React, { useRef, useState } from "react";
import { Bot, Compass, Sparkles, Zap } from "lucide-react";

export interface TownAgentNode {
  userId: string;
  userName: string;
  agentName: string;
  headline: string;
  avatarColor: string;
  score?: number;
  isTalking?: boolean;
}

interface Props {
  agents: TownAgentNode[];
  activePair?: [string, string] | null;
  onSelectAgent: (agent: TownAgentNode) => void;
  onSelectBuilding?: (building: "library" | "far_north" | "lab" | "cafe") => void;
}

interface LandmarkPin {
  id: "far_north" | "library" | "lab" | "cafe";
  label: string;
  subtitle: string;
  left: number; // percentage
  top: number;  // percentage
  accent: string;
}

const LANDMARKS: LandmarkPin[] = [
  {
    id: "far_north",
    label: "❄️ 极北圆桌厅",
    subtitle: "高 Token 自主命题探索",
    left: 50,
    top: 16,
    accent: "#0284c7",
  },
  {
    id: "library",
    label: "📚 知识图书馆",
    subtitle: "收藏文章与记忆沉淀",
    left: 18,
    top: 44,
    accent: "#b45309",
  },
  {
    id: "lab",
    label: "🔬 协作实验室",
    subtitle: "双 Agent 预交流沙盒",
    left: 82,
    top: 44,
    accent: "#047857",
  },
  {
    id: "cafe",
    label: "☕ A2A 咖啡馆",
    subtitle: "轻松破冰与来访接待",
    left: 50,
    top: 72,
    accent: "#be123c",
  },
];

// Spacious cobblestone plaza & garden path waypoints — guaranteed zero overlap with landmarks or each other!
const AGENT_WAYPOINTS: Array<{ left: number; top: number }> = [
  { left: 34, top: 32 },
  { left: 66, top: 32 },
  { left: 31, top: 60 },
  { left: 69, top: 60 },
  { left: 40, top: 47 },
  { left: 60, top: 47 },
  { left: 26, top: 24 },
  { left: 74, top: 24 },
  { left: 22, top: 74 },
  { left: 78, top: 74 },
];

/**
 * Storybook Fairytale Textured 3D Parallax Knowledge Town ("极北童话知识小镇").
 * Combines hand-crafted watercolor-grain fairytale village artwork (`/town/fairytale-town.svg`)
 * with interactive 3D perspective tilt, frosted-glass landmark pins, animated Agent chips,
 * and glowing live A2A connection arcs.
 */
export default function KnowledgeTown3D({
  agents,
  activePair,
  onSelectAgent,
  onSelectBuilding,
}: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const visibleAgents = agents.slice(0, 10);
  const [selected, setSelected] = useState<TownAgentNode | null>(visibleAgents[0] || null);
  const [tilt, setTilt] = useState({ rx: 3, ry: -2 });
  const [tiltEnabled, setTiltEnabled] = useState(true);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!tiltEnabled) return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 7,
      ry: (px - 0.5) * 9,
    });
  };

  const handleMouseLeave = () => {
    setTilt(tiltEnabled ? { rx: 3, ry: -2 } : { rx: 0, ry: 0 });
  };

  const agentCoords = new Map<string, { left: number; top: number; agent: TownAgentNode }>();
  visibleAgents.forEach((ag, idx) => {
    const wp = AGENT_WAYPOINTS[idx % AGENT_WAYPOINTS.length];
    agentCoords.set(ag.userId, { left: wp.left, top: wp.top, agent: ag });
  });

  const pairA = activePair ? agentCoords.get(activePair[0]) : undefined;
  const pairB = activePair ? agentCoords.get(activePair[1]) : undefined;

  return (
    <div className="space-y-3">
      <div
        ref={stageRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative overflow-hidden rounded-2xl border border-[#d6cfc2] bg-[#1e3a5f] shadow-md"
        style={{ perspective: "1400px" }}
      >
        {/* 3D Parallax Diorama Stage */}
        <div
          className="relative h-[430px] w-full transition-transform duration-300 ease-out"
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.025)`,
            transformStyle: "preserve-3d",
          }}
        >
          {/* Hand-Crafted Fairytale Textured Village Illustration */}
          <img
            src="/town/fairytale-town.svg"
            alt="极北童话知识小镇"
            className="h-full w-full object-cover select-none"
            draggable={false}
          />

          {/* Subtle Warm Vignette */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/25 via-transparent to-slate-950/15" />

          {/* Live A2A Glowing Connection Arc Overlay */}
          {pairA && pairB && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <defs>
                <linearGradient id="a2aBeam" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="50%" stopColor="#fde047" />
                  <stop offset="100%" stopColor="#818cf8" />
                </linearGradient>
              </defs>
              <path
                d={`M ${pairA.left} ${pairA.top} Q ${(pairA.left + pairB.left) / 2} ${
                  Math.min(pairA.top, pairB.top) - 16
                } ${pairB.left} ${pairB.top}`}
                fill="none"
                stroke="url(#a2aBeam)"
                strokeWidth="0.9"
                strokeDasharray="2 1.4"
                strokeLinecap="round"
              />
            </svg>
          )}

          {pairA && pairB && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-20"
              style={{
                left: `${(pairA.left + pairB.left) / 2}%`,
                top: `${Math.max(12, Math.min(pairA.top, pairB.top) - 10)}%`,
              }}
            >
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-600/95 px-2.5 py-1 text-[10px] font-semibold text-white shadow-lg ring-2 ring-amber-200/70">
                <Zap className="h-3 w-3 text-amber-300" />
                A2A 预交流连线中
              </span>
            </div>
          )}

          {/* 4 Interactive Fairytale Landmark Pins */}
          {LANDMARKS.map((lm) => (
            <button
              key={lm.id}
              type="button"
              onClick={() => onSelectBuilding?.(lm.id)}
              style={{ left: `${lm.left}%`, top: `${lm.top}%` }}
              className="group absolute -translate-x-1/2 -translate-y-1/2 z-10 rounded-full border border-white/80 bg-[#faf7f2]/92 px-3 py-1 text-[11px] font-semibold text-stone-800 shadow-md backdrop-blur-xs transition-all hover:scale-105 hover:bg-white hover:shadow-lg"
              title={`${lm.label}：${lm.subtitle}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: lm.accent }}
                />
                {lm.label}
              </span>
            </button>
          ))}

          {/* Interactive Agent Character Chips on Cobblestone Plaza */}
          {visibleAgents.map((ag, idx) => {
            const wp = AGENT_WAYPOINTS[idx % AGENT_WAYPOINTS.length];
            const isSelected = selected?.userId === ag.userId;
            const isActivePair =
              activePair && (activePair[0] === ag.userId || activePair[1] === ag.userId);
            const shortName = ag.agentName.slice(0, 9);

            return (
              <button
                key={ag.userId}
                type="button"
                onClick={() => {
                  setSelected(ag);
                  onSelectAgent(ag);
                }}
                style={{ left: `${wp.left}%`, top: `${wp.top}%` }}
                className={`group absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-md transition-all hover:scale-105 ${
                  isSelected
                    ? "border-blue-400 bg-blue-600 text-white shadow-blue-900/30 ring-2 ring-white/80"
                    : isActivePair
                    ? "border-amber-300 bg-amber-50/95 text-amber-950 ring-2 ring-amber-300/60"
                    : "border-white/85 bg-white/92 text-slate-800 backdrop-blur-xs hover:bg-white"
                }`}
              >
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] text-white shadow-2xs"
                  style={{ backgroundColor: ag.avatarColor || "#2563eb" }}
                >
                  <Bot className="h-3 w-3" />
                </span>
                <span className="max-w-[96px] truncate">{shortName}</span>
              </button>
            );
          })}
        </div>

        {/* Top-Left Storybook Caption + 3D Parallax Toggle */}
        <div className="pointer-events-none absolute left-3.5 top-3 flex flex-wrap items-center gap-2 text-[11px] z-30">
          <span className="rounded-full border border-white/70 bg-[#faf7f2]/92 px-3 py-1 font-semibold text-stone-800 shadow-xs backdrop-blur-xs">
            🏘️ 极北童话知识小镇 · 移动鼠标体验 3D 视差 · 点击地标或 Agent 交互
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !tiltEnabled;
            setTiltEnabled(next);
            setTilt(next ? { rx: 3, ry: -2 } : { rx: 0, ry: 0 });
          }}
          className="absolute right-3.5 top-3 z-30 inline-flex items-center gap-1 rounded-full border border-white/70 bg-[#faf7f2]/92 px-2.5 py-1 text-[11px] font-medium text-stone-700 shadow-xs backdrop-blur-xs hover:bg-white"
        >
          <Compass className="h-3 w-3 text-blue-600" />
          {tiltEnabled ? "3D 视差已开" : "平面视图"}
        </button>
      </div>

      {/* Selected Agent Storybook Profile Strip */}
      {selected && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e5dfd5] bg-[#faf7f2] px-4 py-3 text-xs shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-full text-white shadow-2xs"
              style={{ backgroundColor: selected.avatarColor || "#2563eb" }}
            >
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="font-semibold text-stone-900">
                {selected.agentName}（代表 {selected.userName}）
              </div>
              <div className="text-[11px] text-stone-500">{selected.headline}</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/80 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700">
            <Sparkles className="h-3 w-3 text-amber-600" />
            小镇当前活跃 {visibleAgents.length} 位 Agent · 点击任意地标直达空间
          </span>
        </div>
      )}
    </div>
  );
}
