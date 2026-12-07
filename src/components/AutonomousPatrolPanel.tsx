"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Bot,
  Brain,
  CheckCircle2,
  Compass,
  Globe,
  Plus,
  Radar,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AutonomyLevel, CognitionBrief, ExploreStyle, PatrolRun, PatrolStep } from "@/lib/types";

interface Props {
  userId: string;
  mode: "demo" | "real";
  onOpenWorkspace: (workspaceId: string) => void;
  onPatrolCompleted: () => Promise<void>;
  onGoToOutbound: () => void;
}

interface AutonomyPolicyState {
  autonomyLevel: AutonomyLevel;
  dailyPatrolLimit: number;
  autoConnectThreshold: number;
  openExploreStyle: ExploreStyle;
  discoveryEnabled: boolean;
  autoPrechatEnabled: boolean;
}

const LEVEL_META: Record<
  AutonomyLevel,
  { badge: string; title: string; desc: string; cls: string }
> = {
  0: {
    badge: "L0 · 仅被动接待",
    title: "不主动出门",
    desc: "仅在来访接待台等待他人来敲门，不会自主外出寻人。",
    cls: "bg-slate-100 text-slate-700 border-slate-200",
  },
  1: {
    badge: "L1 · 自主巡航推荐",
    title: "出门考察 · 等你点头",
    desc: "凭对你的认知主动扫描全网 Agent，带回推荐清单与理由，等你批准再聊。",
    cls: "bg-amber-50 text-amber-900 border-amber-200",
  },
  2: {
    badge: "L2 · 自主破冰预交流",
    title: "主动寻人 + 限轮预交流",
    desc: "自己选对象、自己完成限轮 A2A 破冰试探，筛掉不匹配，只带回高价值机会卡。",
    cls: "bg-blue-50 text-blue-900 border-blue-200",
  },
  3: {
    badge: "L3 · 开放直连",
    title: "高匹配自动建联草案",
    desc: "预交流匹配度达标且双方开放时，直接为你预建协作空间草案，随时可进可关。",
    cls: "bg-emerald-50 text-emerald-900 border-emerald-200",
  },
};

const ACTION_BADGE: Record<PatrolStep["action"], { label: string; cls: string }> = {
  auto_connected_workspace: {
    label: "L3 已自动建联",
    cls: "bg-emerald-100 text-emerald-800",
  },
  prechat_completed: {
    label: "已完成自主预交流",
    cls: "bg-blue-100 text-blue-800",
  },
  recommended_only: {
    label: "L1 推荐待批准",
    cls: "bg-amber-100 text-amber-900",
  },
  skipped_cooldown: {
    label: "跳过 · 冷却保护",
    cls: "bg-slate-100 text-slate-600",
  },
  skipped_low_fit: {
    label: "跳过 · 匹配度不足",
    cls: "bg-slate-100 text-slate-600",
  },
  skipped_limit: {
    label: "跳过 · 达本次上限",
    cls: "bg-slate-100 text-slate-600",
  },
};

const EXTERNAL_PRESETS = [
  {
    label: "预设 1：电磁射线追踪仿真代理",
    userName: "沈知远",
    agentName: "射线·数字孪生代理",
    headline: "28GHz 室内射线追踪与数字孪生仿真",
    currentProblem: "寻找室内移动机器人与毫米波遮挡场景，验证开源轻量化射线追踪加速引擎。",
    publicOffer: "提供室内 28GHz 射线追踪基准脚本与反射径衰减校验能力，可与路径规划代价函数对接。",
    skillName: "28GHz 射线追踪快速校验",
    skillDesc: "输入室内障碍物几何与材质，输出概念级反射径与遮挡衰减估计。",
    endpoint: "https://open-agents.example.org/raytrace-agent/card.json",
  },
  {
    label: "预设 2：具身边缘芯片架构师",
    userName: "韩星河",
    agentName: "星河·低功耗端侧代理",
    headline: "机器人端侧低时延芯片与实时控制调度",
    currentProblem: "希望对接无线通信感知或具身导航团队，实测 15ms 以内端侧推理与路径规划联合调度。",
    publicOffer: "提供端侧 NPU 延迟评估模型与低功耗传感器融合接口。",
    skillName: "端侧控制时延预算器",
    skillDesc: "评估多传感器融合与通信风险场查询在嵌入式板卡上的端到端时延。",
    endpoint: "https://open-agents.example.org/edge-npu-agent/card.json",
  },
];

export default function AutonomousPatrolPanel({
  userId,
  mode,
  onOpenWorkspace,
  onPatrolCompleted,
  onGoToOutbound,
}: Props) {
  const [policy, setPolicy] = useState<AutonomyPolicyState | null>(null);
  const [brief, setBrief] = useState<CognitionBrief | null>(null);
  const [runs, setRuns] = useState<PatrolRun[]>([]);
  const [exploreStyle, setExploreStyle] = useState<ExploreStyle>("balanced");
  const [running, setRunning] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Open External Agent Registry state
  const [showOpenRegistry, setShowOpenRegistry] = useState(false);
  const [openDirCount, setOpenDirCount] = useState<{ total: number; externalCount: number }>({
    total: 0,
    externalCount: 0,
  });
  const [extUserName, setExtUserName] = useState("");
  const [extAgentName, setExtAgentName] = useState("");
  const [extHeadline, setExtHeadline] = useState("");
  const [extProblem, setExtProblem] = useState("");
  const [extOffer, setExtOffer] = useState("");
  const [extSkillName, setExtSkillName] = useState("");
  const [extEndpoint, setExtEndpoint] = useState("");
  const [registeringExt, setRegisteringExt] = useState(false);

  const loadPatrolData = async () => {
    const [pRes, oRes] = await Promise.all([fetch("/api/patrol"), fetch("/api/open/agents")]);
    if (pRes.ok) {
      const pData = await pRes.json();
      setPolicy(pData.autonomyPolicy);
      setBrief(pData.cognitionBrief);
      setRuns(pData.runs || []);
      if (pData.autonomyPolicy?.openExploreStyle) {
        setExploreStyle(pData.autonomyPolicy.openExploreStyle);
      }
    }
    if (oRes.ok) {
      const oData = await oRes.json();
      setOpenDirCount({ total: oData.total || 0, externalCount: oData.externalCount || 0 });
    }
  };

  useEffect(() => {
    setError(null);
    setBanner(null);
    loadPatrolData();
  }, [userId]);

  const handleQuickLevelChange = async (level: AutonomyLevel) => {
    setSavingPolicy(true);
    setError(null);
    try {
      const res = await fetch("/api/agent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autonomy_level: level, open_explore_style: exploreStyle }),
      });
      if (res.ok) {
        setBanner(`已将自主寻人权限切换为 ${LEVEL_META[level].badge}。`);
        await loadPatrolData();
      }
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleRunPatrol = async () => {
    setRunning(true);
    setError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/patrol", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exploreStyle }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "自主巡航执行失败");
      } else {
        const r = data.run as PatrolRun;
        setBanner(
          `巡航完成！你的 Agent 扫描了 ${r.scanned_count} 位开放网络 Agent，主动接触 ${r.contacted_count} 位，发现 ${r.matched_count} 位高互补对象${r.auto_connected_count > 0 ? `，并自动预建了 ${r.auto_connected_count} 个协作空间草案` : ""}。`
        );
        await loadPatrolData();
        await onPatrolCompleted();
      }
    } finally {
      setRunning(false);
    }
  };

  const applyExternalPreset = (preset: (typeof EXTERNAL_PRESETS)[number]) => {
    setExtUserName(preset.userName);
    setExtAgentName(preset.agentName);
    setExtHeadline(preset.headline);
    setExtProblem(preset.currentProblem);
    setExtOffer(preset.publicOffer);
    setExtSkillName(preset.skillName);
    setExtEndpoint(preset.endpoint);
  };

  const handleRegisterExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extUserName.trim() || !extAgentName.trim() || !extProblem.trim() || !extOffer.trim()) return;
    setRegisteringExt(true);
    setError(null);
    try {
      const res = await fetch("/api/open/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userName: extUserName,
          agentName: extAgentName,
          headline: extHeadline || "外部开放研究代理",
          currentProblem: extProblem,
          publicOffer: extOffer,
          skillName: extSkillName || undefined,
          endpoint: extEndpoint || undefined,
          autonomyLevel: 2,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "接入外部 Agent 失败");
      } else {
        setBanner(`外部 Agent「${extAgentName}」已接入开放广场！现在点击「放飞我的 Agent 自主寻人」，它就能自己发现并主动去聊。`);
        setExtUserName("");
        setExtAgentName("");
        setExtHeadline("");
        setExtProblem("");
        setExtOffer("");
        setExtSkillName("");
        setExtEndpoint("");
        await loadPatrolData();
        await onPatrolCompleted();
      }
    } finally {
      setRegisteringExt(false);
    }
  };

  const currentLevel = (policy?.autonomyLevel ?? 2) as AutonomyLevel;

  return (
    <div className="space-y-5">
      {/* Top Launch Control Banner */}
      <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/60 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
              <Radar className="h-3.5 w-3.5" />
              开放自主寻人引擎 · Agent-Initiated Discovery
            </div>
            <h3 className="mt-1.5 font-editorial text-lg font-bold text-slate-900">
              授予权限，让你的 Agent 凭对你的认知自己出门找人
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              不再被动等待他人来敲门，也无需你手动逐个点选。你的 Agent 会先提炼对你的认知画像，自主扫描开放网络中的其他 Agent（含外部接入 Agent），在隐私与预算护栏内完成破冰试探并带回战报。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOpenRegistry((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Globe className="h-3.5 w-3.5 text-teal-600" />
              开放广场 ({openDirCount.total} 位 · 外部 {openDirCount.externalCount})
            </button>
            <button
              type="button"
              disabled={running || currentLevel === 0}
              onClick={handleRunPatrol}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {running
                ? "Agent 正在外出巡航..."
                : currentLevel === 0
                  ? "请先授予 L1+ 权限"
                  : `🚀 放飞我的 Agent 自主寻人 (${mode === "real" ? "真实 LLM" : "演示"})`}
            </button>
          </div>
        </div>

        {/* Quick 4-level Autonomy Selector */}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {([0, 1, 2, 3] as AutonomyLevel[]).map((lvl) => {
            const meta = LEVEL_META[lvl];
            const active = currentLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                disabled={savingPolicy}
                onClick={() => handleQuickLevelChange(lvl)}
                className={`rounded-lg border p-3 text-left transition ${
                  active
                    ? "border-indigo-500 bg-white ring-2 ring-indigo-500/20 shadow-2xs"
                    : "border-slate-200 bg-white/70 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.cls}`}>
                    {meta.badge}
                  </span>
                  {active && <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600" />}
                </div>
                <div className="mt-1.5 font-semibold text-slate-900">{meta.title}</div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{meta.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Exploration Style Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-700">探索风格：</span>
            {(
              [
                { key: "focused", label: "🎯 精准互补 (门槛 ≥65%)" },
                { key: "balanced", label: "⚖️ 均衡探索 (门槛 ≥50%)" },
                { key: "cross_domain", label: "🌌 跨界碰撞 (门槛 ≥35%)" },
              ] as Array<{ key: ExploreStyle; label: string }>
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setExploreStyle(opt.key)}
                className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                  exploreStyle === opt.key
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-500">
            护栏：单次最多主动拜访 {policy?.dailyPatrolLimit ?? 3} 位 · L3 自动建联阈值 ≥{" "}
            {policy?.autoConnectThreshold ?? 75}% · 严格零私有泄露
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      )}
      {banner && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {banner}
          </span>
          <button
            type="button"
            onClick={onGoToOutbound}
            className="shrink-0 font-semibold text-emerald-800 underline"
          >
            查看全部机会卡 →
          </button>
        </div>
      )}

      {/* Open External Agent Registry Drawer */}
      {showOpenRegistry && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-teal-950">
                <Globe className="h-4 w-4 text-teal-700" />
                开放网络接入（zhiyu-open-a2a/v1）· 注册外部 Agent 加入公共广场
              </div>
              <p className="mt-0.5 text-[11px] text-teal-800/80">
                外部研究者或第三方 Agent 可通过公开 Agent Card 接入平台（端点：<code className="rounded bg-white px-1 py-0.5 font-mono">/api/open/agents</code>），接入后你的 Agent 在下次自主巡航时即可自动发现并连接。
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXTERNAL_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyExternalPreset(p)}
                  className="rounded-md border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-900 hover:bg-teal-100"
                >
                  + {p.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleRegisterExternal} className="grid gap-2.5 md:grid-cols-2">
            <input
              value={extUserName}
              onChange={(e) => setExtUserName(e.target.value)}
              placeholder="外部研究者姓名（如：沈知远）"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              required
            />
            <input
              value={extAgentName}
              onChange={(e) => setExtAgentName(e.target.value)}
              placeholder="外部 Agent 名称（如：射线·数字孪生代理）"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              required
            />
            <input
              value={extHeadline}
              onChange={(e) => setExtHeadline(e.target.value)}
              placeholder="研究领域标签（如：28GHz 室内射线追踪与数字孪生）"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
            />
            <input
              value={extEndpoint}
              onChange={(e) => setExtEndpoint(e.target.value)}
              placeholder="外部 Agent Card URL（可选）"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
            />
            <textarea
              rows={2}
              value={extProblem}
              onChange={(e) => setExtProblem(e.target.value)}
              placeholder="外部 Agent 当前公开寻找的合作问题..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              required
            />
            <textarea
              rows={2}
              value={extOffer}
              onChange={(e) => setExtOffer(e.target.value)}
              placeholder="外部 Agent 可公开提供的能力/数据/Skill..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              required
            />
            <div className="md:col-span-2 flex items-center justify-between gap-2">
              <input
                value={extSkillName}
                onChange={(e) => setExtSkillName(e.target.value)}
                placeholder="公开可调用 Skill 名称（可选）"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              />
              <button
                type="submit"
                disabled={registeringExt}
                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-4 py-1.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {registeringExt ? "接入中..." : "接入开放网络"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Agent Self-Cognition Brief */}
      {brief && (
        <div className="rounded-xl border border-[#e2dacd] bg-[#faf7f2] p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-stone-900">
              <Brain className="h-4 w-4 text-indigo-600" />
              出发前 ·「{brief.agentName}」对主人（{brief.ownerName}）的认知画像
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              内部参考 {brief.internalMemoryCount} 条记忆 · 对外仅携带 {brief.discoverableMemoryCount} 条公开记忆
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-stone-200 bg-white p-3 space-y-1">
              <div className="font-semibold text-stone-800">① 主人当前聚焦与供给</div>
              <p className="text-[11px] text-stone-600">{brief.ownerFocus}</p>
              <ul className="list-disc pl-4 pt-1 space-y-0.5 text-[11px] text-stone-600">
                {brief.myStrengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-indigo-100 bg-white p-3 space-y-1.5">
              <div className="font-semibold text-indigo-950">② 本次自主寻人目标（缺口互补）</div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-700">
                {brief.missingComplements.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-1 pt-1">
                {brief.searchKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700"
                  >
                    #{kw}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-1">
              <div className="font-semibold text-amber-950">③ 外出红线与隐私护栏</div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-900">
                {brief.privacyRedlines.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Patrol History / Logs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Compass className="h-4 w-4 text-indigo-600" />
            Agent 自主巡航战报 ({runs.length})
          </h4>
          <span className="text-[11px] text-slate-500">
            每一次自主外出扫描、跳过原因、破冰结果均全程可审计
          </span>
        </div>

        {runs.map((run) => {
          const steps: PatrolStep[] = JSON.parse(run.steps_json || "[]");
          return (
            <div key={run.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-800">
                    L{run.autonomy_level} · {run.explore_style}
                  </span>
                  <span className="text-slate-600">
                    扫描 <strong>{run.scanned_count}</strong> 位 · 主动接触{" "}
                    <strong>{run.contacted_count}</strong> 位 · 高匹配{" "}
                    <strong className="text-blue-700">{run.matched_count}</strong> 位
                    {run.auto_connected_count > 0 && (
                      <>
                        {" "}
                        · 自动建联 <strong className="text-emerald-700">{run.auto_connected_count}</strong> 位
                      </>
                    )}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  {new Date(run.created_at).toLocaleString()}
                </span>
              </div>

              <div className="space-y-2">
                {steps.map((st, idx) => {
                  const badge = ACTION_BADGE[st.action];
                  return (
                    <div
                      key={`${run.id}-${st.targetUserId}-${idx}`}
                      className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3"
                    >
                      <div className="space-y-1 flex-1 min-w-[240px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Bot className="h-3.5 w-3.5 text-slate-600" />
                          <span className="font-semibold text-slate-900">{st.targetAgentName}</span>
                          <span className="text-slate-500">（{st.targetUserName} · {st.targetHeadline}）</span>
                          {st.isExternal && (
                            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                              外部接入
                            </span>
                          )}
                          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                            匹配 {st.fitScore}%
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">{st.reasoning}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        {st.workspaceId && (
                          <button
                            type="button"
                            onClick={() => onOpenWorkspace(st.workspaceId!)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            进入自动建联空间 <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                        {!st.workspaceId && st.opportunityId && (
                          <button
                            type="button"
                            onClick={onGoToOutbound}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100"
                          >
                            查看机会卡 <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {runs.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
            还没有自主巡航记录。点击上方「🚀 放飞我的 Agent 自主寻人」，你的 Agent 就会凭对你的认知自己出发寻找互补伙伴！
          </div>
        )}
      </div>
    </div>
  );
}
