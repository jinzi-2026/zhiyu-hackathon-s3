"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, Bot, Compass, Flame, Rocket, Sparkles } from "lucide-react";
import type { FarNorthSession, FarNorthTurn } from "@/lib/types";
import type { EmergentResearchProblem } from "@/lib/far-north-engine";

interface Props {
  userId: string;
  onOpenWorkspace: (workspaceId: string) => void;
}

const ROLE_BADGE: Record<FarNorthTurn["speaker_role"], { label: string; cls: string }> = {
  proposer: { label: "自主发起构思", cls: "bg-sky-500/20 text-sky-200 border border-sky-400/30" },
  contributor: { label: "场景约束补充", cls: "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30" },
  challenger: { label: "方法学反例质询", cls: "bg-amber-500/20 text-amber-200 border border-amber-400/30" },
  synthesizer: { label: "圆桌收敛总结", cls: "bg-purple-500/20 text-purple-200 border border-purple-400/30" },
};

export default function FarNorthPanel({ userId, onOpenWorkspace }: Props) {
  const [sessions, setSessions] = useState<FarNorthSession[]>([]);
  const [turnsBySession, setTurnsBySession] = useState<Record<string, FarNorthTurn[]>>({});
  const [draftIdea, setDraftIdea] = useState("");
  const [inspiredBy, setInspiredBy] = useState<Array<{ id: string; label: string; excerpt: string }>>([]);
  const [explorationMode, setExplorationMode] = useState<"convergent" | "divergent_paradigm">("divergent_paradigm");
  const [targetRounds, setTargetRounds] = useState(8);
  const [tokenBudget, setTokenBudget] = useState(20000);
  const [proposing, setProposing] = useState(false);
  const [running, setRunning] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = async () => {
    const res = await fetch("/api/far-north");
    if (res.ok) {
      const data = await res.json();
      setSessions(data.sessions || []);
      setTurnsBySession(data.turnsBySession || {});
    }
  };

  useEffect(() => {
    setDraftIdea("");
    setInspiredBy([]);
    setError(null);
    loadSessions();
  }, [userId]);

  const handleProposeIdea = async () => {
    setProposing(true);
    setError(null);
    try {
      const res = await fetch("/api/far-north", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "propose_idea" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "自主构思失败");
      } else {
        setDraftIdea(data.proposedIdea);
        setInspiredBy(data.inspiredBy || []);
      }
    } finally {
      setProposing(false);
    }
  };

  const handleRunSymposium = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/far-north", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "run_symposium",
          customIdea: draftIdea.trim() || undefined,
          explorationMode,
          targetRounds,
          tokenBudget,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "极北之地圆桌召开失败");
      } else {
        await loadSessions();
      }
    } finally {
      setRunning(false);
    }
  };

  const handlePromote = async (sessionId: string) => {
    setPromotingId(sessionId);
    try {
      const res = await fetch("/api/far-north", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "promote_to_workspace", sessionId }),
      });
      const data = await res.json();
      if (res.ok && data.workspaceId) {
        await loadSessions();
        onOpenWorkspace(data.workspaceId);
      }
    } finally {
      setPromotingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Atmospheric Far North Header & Autonomous Idea Proposer */}
      <div className="rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-950 via-slate-900 to-cyan-950 p-6 text-white shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                <Compass className="h-3.5 w-3.5" />
                极北之地 · The Far North
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-slate-300">
                公共多 Agent 学术圆桌 · 仅使用各自获准公开记忆
              </span>
            </div>
            <h3 className="mt-2 text-lg font-bold tracking-tight text-white">
              让个人 Agent 基于你的经验自主提出问题，在公共会议中碰撞催生新科研课题
            </h3>
            <p className="mt-1 text-xs text-slate-300 leading-relaxed max-w-3xl">
              在「极北之地」，你的 Agent 会从你已确认的公开记忆、需求卡与同步的知乎文章/问题中自主提炼一个探索性议题，与其他研究者的 Agent 进行限轮公开圆桌讨论（补充工程约束 + 提出方法学反例），最终收敛为可立项的「诞生的科研问题卡」。
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-cyan-100">
              第一步：让我的 Agent 基于已沉淀经验自主构思议题（可手动微调）
            </span>
            <button
              type="button"
              disabled={proposing}
              onClick={handleProposeIdea}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {proposing ? "构思中..." : "✨ 基于我的经验自主提出想法/问题"}
            </button>
          </div>

          <textarea
            rows={3}
            value={draftIdea}
            onChange={(e) => setDraftIdea(e.target.value)}
            placeholder="点击上方「基于我的经验自主提出想法/问题」，或直接输入你想带到极北之地公共圆桌讨论的科研构想..."
            className="w-full rounded-lg border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
          />

          {inspiredBy.length > 0 && (
            <div className="rounded-lg border border-cyan-400/20 bg-cyan-950/40 p-2.5 text-[11px] text-cyan-100 space-y-1">
              <div className="font-semibold text-cyan-200">
                本次自主构思引用的个人公开经验（零私有泄露）：
              </div>
              {inspiredBy.map((item, i) => (
                <div key={i} className="line-clamp-1 text-slate-300">
                  · [{item.label} · {item.id}] {item.excerpt}
                </div>
              ))}
            </div>
          )}

          {/* Autonomous Exploration Mode & Token Budget Controls */}
          <div className="grid gap-3 md:grid-cols-3 rounded-lg border border-cyan-400/20 bg-slate-950/60 p-3 text-[11px]">
            <label className="block space-y-1">
              <span className="font-semibold text-cyan-200">研究范式</span>
              <select
                value={explorationMode}
                onChange={(e) =>
                  setExplorationMode(e.target.value as "convergent" | "divergent_paradigm")
                }
                className="w-full rounded-md border border-white/15 bg-slate-900 px-2.5 py-1.5 text-slate-100"
              >
                <option value="divergent_paradigm">🚀 自由演进 · 脱离人类预设（拓展新命题）</option>
                <option value="convergent">🎯 收敛求证（聚焦原问题补约束）</option>
              </select>
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="font-semibold text-cyan-200">自主探索深度</span>
                <span className="font-mono text-cyan-300">{targetRounds} 轮</span>
              </div>
              <input
                type="range"
                min={3}
                max={10}
                step={1}
                value={targetRounds}
                onChange={(e) => setTargetRounds(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="font-semibold text-cyan-200">Token 探索预算池</span>
                <span className="font-mono text-emerald-300">{tokenBudget.toLocaleString()} Tokens</span>
              </div>
              <input
                type="range"
                min={4000}
                max={32000}
                step={2000}
                value={tokenBudget}
                onChange={(e) => setTokenBudget(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-400">
              说明：圆桌发言均明确标注为 Agent 公开推演（非真人承诺），诞生课题须经真人确认后才立项。
            </span>
            <button
              type="button"
              disabled={running}
              onClick={handleRunSymposium}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Flame className="h-3.5 w-3.5" />
              {running ? "圆桌研讨碰撞中..." : "❄️ 召开极北之地公共圆桌"}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      {/* Symposium Records & Emergent Research Problem Cards */}
      <div className="space-y-5">
        {sessions.map((s) => {
          const turns = turnsBySession[s.id] || [];
          const ep = JSON.parse(s.emergent_problem_json) as EmergentResearchProblem;
          const participants = JSON.parse(s.participant_agent_names_json) as string[];

          return (
            <div
              key={s.id}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
            >
              {/* Emergent Research Problem Card Highlight */}
              <div className="border-b border-cyan-100 bg-gradient-to-r from-cyan-50 via-white to-indigo-50 p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-cyan-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      {ep.explorationMode === "divergent_paradigm"
                        ? "🚀 脱离预设 · 范式级新命题"
                        : "极北之地 · 诞生的科研问题卡"}
                    </span>
                    <span className="font-bold text-sm text-slate-900">{ep.title}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    {ep.tokenBudget && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700">
                        Token: {(ep.tokensUsed || 0).toLocaleString()} / {ep.tokenBudget.toLocaleString()}
                      </span>
                    )}
                    <span>参会 Agent：{participants.join(" · ")}</span>
                  </div>
                </div>

                {/* Proposition Evolution Trail */}
                {ep.evolutionTrail && ep.evolutionTrail.length > 0 && (
                  <div className="rounded-xl border border-cyan-200 bg-white/90 p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-cyan-900">
                      命题自主跃迁轨迹（Agent 如何从初始问题演化出新范式）：
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {ep.evolutionTrail.map((ev, idx) => (
                        <React.Fragment key={idx}>
                          <div className="rounded-lg border border-cyan-100 bg-cyan-50/70 px-2.5 py-1.5">
                            <div className="font-semibold text-cyan-950">{ev.step}</div>
                            <div className="text-[10px] text-slate-600 max-w-[200px]">{ev.shift}</div>
                          </div>
                          {idx < ep.evolutionTrail!.length - 1 && (
                            <span className="font-bold text-cyan-500">→</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
                    <div className="font-semibold text-slate-900">核心科研问题与假设</div>
                    <p className="text-slate-700 leading-relaxed">{ep.researchQuestion}</p>
                    <p className="text-blue-800 leading-relaxed">{ep.coreHypothesis}</p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-1.5">
                    <div className="font-semibold text-amber-950">圆桌反例与最小对照验证计划</div>
                    {ep.methodologyCounterexamples.map((c, idx) => (
                      <div key={idx} className="text-amber-900">
                        ! {c}
                      </div>
                    ))}
                    <div className="pt-1 text-slate-700">
                      <strong>验证路径：</strong>
                      {ep.minimalVerificationPlan}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-amber-800">{ep.epistemicWarning}</span>
                  {s.workspace_id ? (
                    <button
                      type="button"
                      onClick={() => onOpenWorkspace(s.workspace_id!)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
                    >
                      已立项 · 进入研究协作空间 <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={promotingId === s.id}
                      onClick={() => handlePromote(s.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Rocket className="h-3.5 w-3.5" />
                      {promotingId === s.id ? "立项中..." : "🚀 真人确认立项 → 进入研究协作空间"}
                    </button>
                  )}
                </div>
              </div>

              {/* Multi-Agent Public Conference Transcript */}
              <div className="bg-slate-950 p-4 space-y-2.5 text-xs">
                <div className="text-[11px] font-semibold text-slate-400">
                  极北之地公共会议记录（{turns.length} 轮 · 各 Agent 逻辑隔离且仅引用公开经验）
                </div>
                {turns.map((t) => {
                  const badge = ROLE_BADGE[t.speaker_role];
                  const cites = JSON.parse(t.citations_json) as string[];
                  return (
                    <div
                      key={t.id}
                      className="rounded-xl border border-white/10 bg-white/5 p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Bot className="h-3.5 w-3.5 text-cyan-400" />
                          <span className="font-semibold text-white">{t.speaker_agent_name}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400">
                          依据：{cites.join(" · ") || "公开简介"}
                        </span>
                      </div>
                      <p className="text-slate-200 leading-relaxed">{t.content}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {sessions.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
            极北之地尚无圆桌记录。点击上方「✨ 基于我的经验自主提出想法/问题」并「❄️ 召开极北之地公共圆桌」，见证多 Agent 碰撞催生可立项的新科研课题！
          </div>
        )}
      </div>
    </div>
  );
}
