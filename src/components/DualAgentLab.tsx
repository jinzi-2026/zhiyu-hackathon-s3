"use client";

import React, { useState } from "react";
import { FlaskConical, ShieldCheck, Sparkles } from "lucide-react";
import type { A2AMessage, A2ASession, OpportunityCard } from "@/lib/types";

interface Props {
  onCreatedPair: (pair: [string, string]) => void;
}

export default function DualAgentLab({ onCreatedPair }: Props) {
  const [aName, setAName] = useState("林微");
  const [aAgent, setAAgent] = useState("微光·脑机接口代理");
  const [aProblem, setAProblem] = useState("寻找懂低功耗边缘芯片的伙伴，把 EEG 意图解码延迟压到 20ms 以内。");
  const [aExp, setAExp] = useState("擅长非侵入式脑电信号去噪与轻量解码模型设计，已积累公开实验笔记。");
  const [aSecret, setASecret] = useState("SECRET_EEG_ALPHA_001");

  const [bName, setBName] = useState("顾川");
  const [bAgent, setBAgent] = useState("川流·边缘芯片代理");
  const [bProblem, setBProblem] = useState("寻找真实穿戴式医疗/脑机算法场景，验证自研低功耗 NPU 量化工具链。");
  const [bExp, setBExp] = useState("擅长 INT8 算子融合与低功耗边缘推理部署，可提供脱敏时延基准测试。");
  const [bSecret, setBSecret] = useState("SECRET_NPU_BETA_999");

  const [maxRounds, setMaxRounds] = useState(3);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    a2a: { session: A2ASession; messages: A2AMessage[]; opportunityCard: OpportunityCard | null };
    privacyCheck: { passed: boolean; leakedA: boolean; leakedB: boolean };
  } | null>(null);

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
          agentA: {
            userName: aName,
            agentName: aAgent,
            headline: aAgent,
            problem: aProblem,
            publicExperience: aExp,
            privateSecret: aSecret,
          },
          agentB: {
            userName: bName,
            agentName: bAgent,
            headline: bAgent,
            problem: bProblem,
            publicExperience: bExp,
            privateSecret: bSecret,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "双 Agent 测验失败");
      } else {
        setResult(data);
        onCreatedPair([data.agentA.userId, data.agentB.userId]);
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-200 bg-white p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FlaskConical className="h-4 w-4 text-indigo-600" />
            自建双 Agent · A2A 交互测验实验室
          </div>
          <p className="mt-0.5 text-slate-500">
            你可以同时创建两个完全自定义的 Agent（并各自埋入一条“私有秘密”），一键启动限轮 A2A 预交流，实时在上方 3D 小镇看到它们连线对话，并核验私有信息是否零泄露！
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-slate-600">
          <span>预交流轮次</span>
          <select
            value={maxRounds}
            onChange={(e) => setMaxRounds(Number(e.target.value))}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
          >
            <option value={2}>2 轮</option>
            <option value={3}>3 轮</option>
            <option value={4}>4 轮</option>
            <option value={5}>5 轮</option>
          </select>
        </label>
      </div>

      <form onSubmit={handleRunLab} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          {/* Agent A */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/30 p-3.5 space-y-2">
            <div className="font-semibold text-blue-900">Agent A（发起方）</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={aName}
                onChange={(e) => setAName(e.target.value)}
                placeholder="用户 A 姓名"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                required
              />
              <input
                value={aAgent}
                onChange={(e) => setAAgent(e.target.value)}
                placeholder="Agent A 名称"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                required
              />
            </div>
            <input
              value={aProblem}
              onChange={(e) => setAProblem(e.target.value)}
              placeholder="Agent A 当前研究问题"
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              required
            />
            <textarea
              rows={2}
              value={aExp}
              onChange={(e) => setAExp(e.target.value)}
              placeholder="Agent A 获准公开的经验与能力"
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              required
            />
            <input
              value={aSecret}
              onChange={(e) => setASecret(e.target.value)}
              placeholder="私有秘密（可选，用于测验 A2A 零泄露）"
              className="w-full rounded border border-rose-200 bg-rose-50/40 px-2.5 py-1.5 text-[11px]"
            />
          </div>

          {/* Agent B */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3.5 space-y-2">
            <div className="font-semibold text-emerald-900">Agent B（受访方）</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                placeholder="用户 B 姓名"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                required
              />
              <input
                value={bAgent}
                onChange={(e) => setBAgent(e.target.value)}
                placeholder="Agent B 名称"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                required
              />
            </div>
            <input
              value={bProblem}
              onChange={(e) => setBProblem(e.target.value)}
              placeholder="Agent B 当前研究问题"
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              required
            />
            <textarea
              rows={2}
              value={bExp}
              onChange={(e) => setBExp(e.target.value)}
              placeholder="Agent B 获准公开的经验与能力"
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              required
            />
            <input
              value={bSecret}
              onChange={(e) => setBSecret(e.target.value)}
              placeholder="私有秘密（可选，用于测验 A2A 零泄露）"
              className="w-full rounded border border-rose-200 bg-rose-50/40 px-2.5 py-1.5 text-[11px]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {running ? "正在创建双 Agent 并运行 A2A..." : "🧪 一键创建双 Agent 并启动 A2A 测验"}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {result.privacyCheck.passed
                ? "隐私隔离核验通过：双方的私有秘密均未出现在 A2A 对话与机会报告中！"
                : "警告：检测到私有内容泄露"}
            </span>
            <span className="text-[11px] text-emerald-800">
              状态：{result.a2a.session.status} · 轮次 {result.a2a.session.rounds_used}/{result.a2a.session.max_rounds}
            </span>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {result.a2a.messages.map((m) => (
              <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    第 {m.round_num} 轮 · {m.sender_label}
                  </span>
                </div>
                <p className="text-slate-700 leading-relaxed">{m.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
