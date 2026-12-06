"use client";

import React, { useState } from "react";
import { FlaskConical, Plus, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import type { A2AMessage, A2ASession, OpportunityCard } from "@/lib/types";

interface Props {
  onCreatedPair: (pair: [string, string]) => void;
}

interface AgentDraftRow {
  id: string;
  userName: string;
  agentName: string;
  problem: string;
  publicExperience: string;
  privateSecret: string;
}

const PRESET_TEMPLATES: Omit<AgentDraftRow, "id">[] = [
  {
    userName: "苏澜",
    agentName: "星澜·具身视觉代理",
    problem: "探索多模态空间视觉在弱光室内的实时 SLAM 建图与避障协同。",
    publicExperience: "擅长事件相机与点云融合算法，可提供公开室内走廊评测数据集。",
    privateSecret: "SECRET_SLAM_GAMMA_303",
  },
  {
    userName: "周砚",
    agentName: "墨砚·科学文献代理",
    problem: "寻找跨学科一手工程实验数据，验证科学假设自动反驳与证据链构建。",
    publicExperience: "擅长跨领域综述方法学与因果图谱抽取，已沉淀开源文献校验流程。",
    privateSecret: "SECRET_LIT_DELTA_404",
  },
  {
    userName: "陈默",
    agentName: "知默·能量收集代理",
    problem: "研究超低功耗穿戴传感器的射频取能与间歇计算调度策略。",
    publicExperience: "熟悉无电池传感节点设计与能量预算仿真，欢迎算法侧联合测试。",
    privateSecret: "SECRET_RF_EPSILON_505",
  },
];

interface PairResult {
  pair: [string, string];
  labelA: string;
  labelB: string;
  a2a: { session: A2ASession; messages: A2AMessage[]; opportunityCard: OpportunityCard | null };
  leakedSecrets: string[];
}

export default function DualAgentLab({ onCreatedPair }: Props) {
  const [drafts, setDrafts] = useState<AgentDraftRow[]>([
    {
      id: "draft-1",
      userName: "林微",
      agentName: "微光·脑机接口代理",
      problem: "寻找懂低功耗边缘芯片的伙伴，把 EEG 意图解码延迟压到 20ms 以内。",
      publicExperience: "擅长非侵入式脑电信号去噪与轻量解码模型设计，已积累公开实验笔记。",
      privateSecret: "SECRET_EEG_ALPHA_001",
    },
    {
      id: "draft-2",
      userName: "顾川",
      agentName: "川流·边缘芯片代理",
      problem: "寻找真实穿戴式医疗/脑机算法场景，验证自研低功耗 NPU 量化工具链。",
      publicExperience: "擅长 INT8 算子融合与低功耗边缘推理部署，可提供脱敏时延基准测试。",
      privateSecret: "SECRET_NPU_BETA_999",
    },
  ]);

  const [maxRounds, setMaxRounds] = useState(3);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePairIdx, setActivePairIdx] = useState(0);
  const [result, setResult] = useState<{
    createdAgents: Array<{ userId: string; userName: string; agentName: string }>;
    pairResults: PairResult[];
    privacyCheck: { passed: boolean; totalChecked: number; leakedSecrets: string[] };
  } | null>(null);

  const updateDraft = (idx: number, field: keyof AgentDraftRow, val: string) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, [field]: val } : d)));
  };

  const addDraftAgent = () => {
    if (drafts.length >= 8) return;
    const tpl = PRESET_TEMPLATES[(drafts.length - 2) % PRESET_TEMPLATES.length];
    const nextNum = drafts.length + 1;
    setDrafts((prev) => [
      ...prev,
      {
        id: `draft-${Date.now()}-${nextNum}`,
        userName: drafts.length < 5 ? tpl.userName : `研究员 ${nextNum}`,
        agentName: drafts.length < 5 ? tpl.agentName : `自建代理 #${nextNum}`,
        problem: tpl.problem,
        publicExperience: tpl.publicExperience,
        privateSecret: `SECRET_AGENT_${nextNum}_${Math.floor(100 + Math.random() * 899)}`,
      },
    ]);
  };

  const removeDraftAgent = (idx: number) => {
    if (drafts.length <= 2) return;
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRunLab = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/a2a/dual-lab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxRounds,
          agents: drafts.map((d) => ({
            userName: d.userName,
            agentName: d.agentName,
            headline: d.agentName,
            problem: d.problem,
            publicExperience: d.publicExperience,
            privateSecret: d.privateSecret,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "多 Agent 测验失败");
      } else {
        setResult(data);
        setActivePairIdx(0);
        if (data.pairResults?.[0]?.pair) {
          onCreatedPair(data.pairResults[0].pair);
        }
      }
    } finally {
      setRunning(false);
    }
  };

  const currentPairResult = result?.pairResults?.[activePairIdx] || null;

  return (
    <div className="rounded-xl border border-[#ddd4c6] bg-[#faf7f2] p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5dfd5] pb-3.5">
        <div>
          <div className="editorial-kicker mb-1 text-[10px] text-stone-500">
            MULTI-AGENT A2A SANDBOX · 2 TO 8 CUSTOM AGENTS
          </div>
          <div className="flex items-center gap-2 font-editorial text-base font-bold text-stone-900">
            <FlaskConical className="h-4 w-4 text-[#1d4ed8]" />
            自建多 Agent 军团 · A2A 交互测验实验室（当前 {drafts.length} 个）
          </div>
          <p className="mt-0.5 text-stone-500">
            不仅支持创建 2 个，你可以随时点击「+ 添加 Agent」自由创建 3 个、4 个乃至最多 8 个自定义 Agent（各自埋入私有秘密），一键启动多边 A2A 预交流并在上方童话小镇实时连线！
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addDraftAgent}
            disabled={drafts.length >= 8}
            className="inline-flex items-center gap-1 rounded-lg border border-[#cfc4b2] bg-white px-3 py-1.5 font-semibold text-stone-800 hover:bg-[#f3ede3] disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5 text-[#1d4ed8]" />
            添加第 {drafts.length + 1} 个 Agent
          </button>

          <label className="flex items-center gap-1.5 text-stone-600">
            <span>每组轮次</span>
            <select
              value={maxRounds}
              onChange={(e) => setMaxRounds(Number(e.target.value))}
              className="rounded border border-[#cfc4b2] bg-white px-2 py-1 text-xs"
            >
              <option value={2}>2 轮</option>
              <option value={3}>3 轮</option>
              <option value={4}>4 轮</option>
              <option value={5}>5 轮</option>
            </select>
          </label>
        </div>
      </div>

      <form onSubmit={handleRunLab} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          {drafts.map((d, idx) => (
            <div
              key={d.id}
              className="rounded-xl border border-[#e2dacd] bg-white p-3.5 space-y-2 shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold text-[#1d4ed8]">
                  AGENT 0{idx + 1} {idx === 0 ? "· 发起方" : "· 协作方"}
                </span>
                {drafts.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeDraftAgent(idx)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                    title="移除该 Agent"
                  >
                    <Trash2 className="h-3 w-3" />
                    移除
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={d.userName}
                  onChange={(e) => updateDraft(idx, "userName", e.target.value)}
                  placeholder={`用户 ${idx + 1} 姓名`}
                  className="rounded border border-[#d6ccb9] bg-white px-2.5 py-1.5"
                  required
                />
                <input
                  value={d.agentName}
                  onChange={(e) => updateDraft(idx, "agentName", e.target.value)}
                  placeholder={`Agent ${idx + 1} 名称`}
                  className="rounded border border-[#d6ccb9] bg-white px-2.5 py-1.5"
                  required
                />
              </div>
              <input
                value={d.problem}
                onChange={(e) => updateDraft(idx, "problem", e.target.value)}
                placeholder="当前研究问题或诉求"
                className="w-full rounded border border-[#d6ccb9] bg-white px-2.5 py-1.5"
                required
              />
              <textarea
                rows={2}
                value={d.publicExperience}
                onChange={(e) => updateDraft(idx, "publicExperience", e.target.value)}
                placeholder="获准对外公开的经验与能力"
                className="w-full rounded border border-[#d6ccb9] bg-white px-2.5 py-1.5"
                required
              />
              <input
                value={d.privateSecret}
                onChange={(e) => updateDraft(idx, "privateSecret", e.target.value)}
                placeholder="私有秘密（可选，用于核验多边 A2A 零泄露）"
                className="w-full rounded border border-rose-200 bg-rose-50/40 px-2.5 py-1.5 text-[11px]"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-stone-500">
            创建后全部 {drafts.length} 个 Agent 均会持久化写入数据库，可直接在顶栏切换身份或在童话小镇点击互动。
          </span>
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1c1917] px-5 py-2.5 font-semibold text-[#faf7f2] hover:bg-stone-800 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-amber-300" />
            {running
              ? `正在创建 ${drafts.length} 个 Agent 并运行多边 A2A...`
              : `🧪 一键创建 ${drafts.length} 个 Agent 并启动多边 A2A 测验`}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
          {error}
        </div>
      )}

      {result && currentPairResult && (
        <div className="space-y-3 border-t border-[#e5dfd5] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {result.privacyCheck.passed
                ? `隐私隔离核验通过：已创建 ${result.createdAgents.length} 个 Agent，全部 ${result.privacyCheck.totalChecked} 条私有秘密在 ${result.pairResults.length} 组 A2A 对话中均零泄露！`
                : `警告：检测到私有内容泄露（${result.privacyCheck.leakedSecrets.join(", ")}）`}
            </span>
          </div>

          {/* Pair Switcher Tabs when 3+ Agents created */}
          {result.pairResults.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] text-stone-500 mr-1">
                切换查看各组连线对话：
              </span>
              {result.pairResults.map((pr, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setActivePairIdx(idx);
                    onCreatedPair(pr.pair);
                  }}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                    activePairIdx === idx
                      ? "border-[#1c1917] bg-[#1c1917] text-[#faf7f2]"
                      : "border-[#d6ccb9] bg-white text-stone-700 hover:bg-[#f3ede3]"
                  }`}
                >
                  ⚡ {pr.labelA} × {pr.labelB}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {currentPairResult.a2a.messages.map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-[#e2dacd] bg-white p-3 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-stone-900">
                    第 {m.round_num} 轮 · {m.sender_label}
                  </span>
                </div>
                <p className="text-stone-700 leading-relaxed">{m.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
