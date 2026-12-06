"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Brain,
  Check,
  Eye,
  EyeOff,
  History,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type { MemoryItem } from "@/lib/types";
import MemoryGraphView from "./MemoryGraphView";

interface Props {
  userId: string;
  onRefreshSession: () => Promise<void>;
}

const TYPE_LABEL: Record<MemoryItem["memory_type"], string> = {
  long_term_profile: "长期信息",
  episodic_event: "事件记忆",
  active_goal: "当前目标/状态",
  knowledge_reflection: "知识总结与反思",
};

const EPISTEMIC_LABEL: Record<MemoryItem["epistemic_tag"], { label: string; cls: string }> = {
  user_stated: { label: "用户陈述", cls: "bg-blue-50 text-blue-700" },
  evidence_backed: { label: "有资料依据", cls: "bg-emerald-50 text-emerald-700" },
  model_inferred: { label: "模型推断（未实测）", cls: "bg-amber-50 text-amber-800" },
  peer_claimed: { label: "对方声明（待核实）", cls: "bg-purple-50 text-purple-700" },
};

const STATUS_LABEL: Record<MemoryItem["status"], { label: string; cls: string }> = {
  pending_confirm: { label: "待确认", cls: "bg-amber-100 text-amber-900" },
  conflict: { label: "存在冲突·需裁决", cls: "bg-rose-100 text-rose-900" },
  active: { label: "有效", cls: "bg-emerald-100 text-emerald-800" },
  superseded: { label: "已被替代", cls: "bg-slate-200 text-slate-600" },
  revoked: { label: "已撤销共享", cls: "bg-rose-50 text-rose-700" },
};

export default function MemoryTab({ userId, onRefreshSession }: Props) {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [viewMode, setViewMode] = useState<"list" | "graph">("list");
  const [ltmEnabled, setLtmEnabled] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewQuery, setPreviewQuery] = useState("");
  const [previewResult, setPreviewResult] = useState<{
    memories: MemoryItem[];
    blockedReason?: string;
  } | null>(null);

  // Live Memory -> Behavior Impact snapshot + Before/After diff
  const [impact, setImpact] = useState<{
    longTermMemoryEnabled: boolean;
    activePublicCount: number;
    supersededCount: number;
    topRecommendation: {
      userName: string;
      agentName: string;
      score: number;
      primaryReason: string;
    } | null;
    inboundPolicyVerdict: string;
    restrictsImpl: boolean;
  } | null>(null);
  const [previousImpact, setPreviousImpact] = useState<{
    topScore: number | null;
    topName: string | null;
    restrictsImpl: boolean;
  } | null>(null);

  // Inline supersede editor
  const [supersedingId, setSupersedingId] = useState<string | null>(null);
  const [supersedeText, setSupersedeText] = useState("");

  // Quick add memory
  const [newContent, setNewContent] = useState("");
  const [newType, setNewType] = useState<MemoryItem["memory_type"]>("active_goal");
  const [newVis, setNewVis] = useState<"private" | "discoverable">("discoverable");

  const loadMemories = async (query?: string) => {
    const url =
      query !== undefined
        ? `/api/memories?previewQuery=${encodeURIComponent(query)}`
        : "/api/memories";
    const [res, impRes] = await Promise.all([fetch(url), fetch("/api/behavior-impact")]);
    const data = await res.json();
    const impData = impRes.ok ? await impRes.json() : null;
    setMemories(data.memories || []);
    setLtmEnabled(Boolean(data.longTermMemoryEnabled));
    if (impData) setImpact(impData);
    if (data.retrievalPreview !== undefined && data.retrievalPreview !== null) {
      setPreviewResult(data.retrievalPreview);
    }
  };

  const handleQuickBehaviorChangeDemo = async () => {
    const targetMem = memories.find(
      (m) => m.status === "active" && (m.memory_type === "active_goal" || m.memory_type === "long_term_profile")
    );
    if (!targetMem) {
      setNotice("当前没有可替代的有效目标记忆。");
      return;
    }
    if (impact) {
      setPreviousImpact({
        topScore: impact.topRecommendation?.score ?? null,
        topName: impact.topRecommendation?.userName ?? null,
        restrictsImpl: impact.restrictsImpl,
      });
    }
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "supersede",
        memoryId: targetMem.id,
        content: "我现在只做跨学科文献分析与方法评审，暂时不接任何代码或硬件实验实现。",
        visibility: "discoverable",
      }),
    });
    if (res.ok) {
      setNotice(
        `已完成真实状态替代（旧记忆 ${targetMem.id} 标为「已被替代」退出检索），下方「记忆 → 行为变化对照」已实时更新！`
      );
      await loadMemories();
    }
  };

  useEffect(() => {
    setPreviewResult(null);
    setNotice(null);
    loadMemories();
  }, [userId]);

  const handleConfirm = async (
    id: string,
    visibility: "private" | "discoverable",
    supersedeOldId?: string | null
  ) => {
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "confirm", memoryId: id, visibility, supersedeOldId }),
    });
    if (res.ok) {
      setNotice(`已确认记忆生效（可见范围：${visibility === "discoverable" ? "允许对外发现" : "仅私有"}）。`);
      await loadMemories();
    }
  };

  const handleSupersedeSubmit = async (oldId: string) => {
    if (!supersedeText.trim()) return;
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "supersede",
        memoryId: oldId,
        content: supersedeText,
        visibility: "discoverable",
      }),
    });
    if (res.ok) {
      setSupersedingId(null);
      setSupersedeText("");
      setNotice("已建立替代关系：旧状态已标为「已被替代」并移出对外检索，新状态将影响后续匹配。");
      await loadMemories();
    }
  };

  const handleRevoke = async (id: string) => {
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", memoryId: id }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.notice);
      await loadMemories();
    }
  };

  const handleToggleVisibility = async (m: MemoryItem) => {
    const next = m.visibility === "discoverable" ? "private" : "discoverable";
    await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_visibility", memoryId: m.id, visibility: next }),
    });
    await loadMemories();
  };

  const handleDelete = async (id: string) => {
    await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", memoryId: id }),
    });
    setNotice("已删除该条记忆及关联缓存。");
    await loadMemories();
  };

  const handleToggleLtm = async () => {
    await fetch("/api/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ long_term_memory_enabled: !ltmEnabled }),
    });
    await loadMemories(previewQuery);
    await onRefreshSession();
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        content: newContent,
        memoryType: newType,
        visibility: newVis,
      }),
    });
    if (res.ok) {
      setNewContent("");
      setNotice("已录入新记忆，将在新会话检索中生效。");
      await loadMemories();
    }
  };

  const pendingOrConflict = memories.filter(
    (m) => m.status === "pending_confirm" || m.status === "conflict"
  );
  const restMemories = memories.filter(
    (m) => m.status !== "pending_confirm" && m.status !== "conflict"
  );

  return (
    <div className="space-y-6">
      {/* Header Explanation + Master Switch */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Brain className="h-5 w-5 text-blue-600" />
            Agent 为什么这样理解我（可解释记忆层）
          </div>
          <p className="text-xs text-slate-500">
            区分长期信息、事件记忆、当前目标与模型反思；每条记忆保留来源、时间、状态与共享边界，支持纠正替代、撤销共享与彻底删除。
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleLtm}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
            ltmEnabled
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
              : "bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100"
          }`}
        >
          {ltmEnabled ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          {ltmEnabled ? "长期记忆：已开启（点击关闭）" : "长期记忆：已关闭（停止提取与检索）"}
        </button>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{notice}</span>
        </div>
      )}

      {/* Live Memory -> Behavior Impact Inspector */}
      {impact && (
        <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/70 via-white to-blue-50/70 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-indigo-950">
                记忆 → 行为变化实时对照器（验证记忆不是静态资料页，而是真实驱动推荐与接待）
              </div>
              <div className="text-[11px] text-slate-600">
                每次确认、纠正替代、撤销共享或关闭长期记忆，下方匹配推荐与来访接待策略均会实时重算。
              </div>
            </div>
            <button
              type="button"
              onClick={handleQuickBehaviorChangeDemo}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700"
            >
              一键演示：纠正为「只做文献，暂不接实验」→ 观察行为变化
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
              <div className="text-[11px] text-slate-500">当前生效公开记忆 / 已替代旧记忆</div>
              <div className="text-sm font-bold text-slate-900">
                {impact.activePublicCount} 条生效 · {impact.supersededCount} 条已退出
              </div>
              <div className="text-[11px] text-slate-500">
                长期记忆总开关：{impact.longTermMemoryEnabled ? "已开启" : "已关闭（不参与检索）"}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
              <div className="text-[11px] text-slate-500">当前驱动的最高互补推荐</div>
              {impact.topRecommendation ? (
                <>
                  <div className="font-semibold text-blue-800">
                    {impact.topRecommendation.userName}（互补度 {impact.topRecommendation.score}%）
                  </div>
                  <div className="line-clamp-2 text-[11px] text-slate-600">
                    {impact.topRecommendation.primaryReason}
                  </div>
                </>
              ) : (
                <div className="text-slate-500">暂无公开候选对象</div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
              <div className="text-[11px] text-slate-500">来访接待台实时策略</div>
              <div
                className={`font-semibold ${
                  impact.restrictsImpl ? "text-amber-800" : "text-emerald-800"
                }`}
              >
                {impact.inboundPolicyVerdict}
              </div>
              {previousImpact && (
                <div className="rounded bg-amber-50 px-2 py-1 text-[10px] text-amber-900">
                  变更前：{previousImpact.restrictsImpl ? "限制实验" : "开放联合实验"} → 变更后：
                  {impact.restrictsImpl ? "自动婉拒实验/外包来访" : "开放联合实验"}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cross-Session Retrieval Inspector + Quick Add */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-900">
            新会话检索预览（验证：先权限过滤，再按目标/状态/时间排序）
          </div>
          <div className="flex gap-2">
            <input
              value={previewQuery}
              onChange={(e) => setPreviewQuery(e.target.value)}
              placeholder="输入一个新会话问题，查看 Agent 会检索哪些记忆..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => loadMemories(previewQuery)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
            >
              <Search className="h-3.5 w-3.5" />
              测试检索
            </button>
          </div>
          {previewResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
              {previewResult.blockedReason ? (
                <div className="text-rose-700 font-medium">
                  检索已跳过：{previewResult.blockedReason}（返回 0 条长期记忆）
                </div>
              ) : (
                <>
                  <div className="text-slate-600">
                    本次命中 <span className="font-semibold text-slate-900">{previewResult.memories.length}</span> 条有效记忆：
                  </div>
                  {previewResult.memories.map((m) => (
                    <div key={m.id} className="rounded border border-slate-200 bg-white p-2 text-[11px]">
                      <span className="font-mono text-slate-400 mr-1.5">[{m.id}]</span>
                      <span className="text-slate-800">{m.content}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        <form onSubmit={handleCreateManual} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
          <div className="font-semibold text-slate-900">手动新增一条已确认记忆</div>
          <textarea
            rows={2}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="例如：我现在只做文献分析，暂时不接硬件实验实现"
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
            required
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as MemoryItem["memory_type"])}
                className="rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="active_goal">当前目标/状态</option>
                <option value="long_term_profile">长期信息</option>
                <option value="episodic_event">事件记忆</option>
                <option value="knowledge_reflection">知识总结</option>
              </select>
              <select
                value={newVis}
                onChange={(e) => setNewVis(e.target.value as "private" | "discoverable")}
                className="rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="discoverable">允许对外发现</option>
                <option value="private">仅自己可见</option>
              </select>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
            >
              添加记忆
            </button>
          </div>
        </form>
      </div>

      {/* Pending Confirmation & Conflicts */}
      {pendingOrConflict.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            待确认候选记忆与冲突裁决（{pendingOrConflict.length}）
          </div>
          <div className="space-y-3">
            {pendingOrConflict.map((m) => (
              <div key={m.id} className="rounded-lg border border-amber-200 bg-white p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_LABEL[m.status].cls}`}>
                    {STATUS_LABEL[m.status].label}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                    {TYPE_LABEL[m.memory_type]}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 ${EPISTEMIC_LABEL[m.epistemic_tag].cls}`}>
                    {EPISTEMIC_LABEL[m.epistemic_tag].label}
                  </span>
                  {m.conflict_with_id && (
                    <span className="text-rose-700 font-medium">
                      与旧记忆 {m.conflict_with_id} 存在潜在冲突，请确认是否替代
                    </span>
                  )}
                </div>
                <p className="text-slate-800 leading-relaxed">{m.content}</p>
                <div className="text-[11px] text-slate-500">
                  来源：{m.source_ref_type} {m.source_ref_id ? `(${m.source_ref_id})` : ""} · 摘录：{m.source_excerpt}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleConfirm(m.id, "discoverable", m.conflict_with_id)}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    确认生效并允许对外发现
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirm(m.id, "private", m.conflict_with_id)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    确认但仅自己可见
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    className="rounded-md px-2.5 py-1.5 text-rose-600 hover:bg-rose-50"
                  >
                    丢弃
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* All Structured Memories — List or Evolution Graph */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-slate-900">
            全部结构化记忆（{restMemories.length}）
          </div>
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`rounded-md px-3 py-1 font-medium ${
                viewMode === "list" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              列表管理视图
            </button>
            <button
              type="button"
              onClick={() => setViewMode("graph")}
              className={`rounded-md px-3 py-1 font-medium ${
                viewMode === "graph" ? "bg-blue-600 text-white shadow-xs" : "text-blue-700"
              }`}
            >
              演化图谱视图
            </button>
          </div>
        </div>

        {viewMode === "graph" ? (
          <MemoryGraphView memories={memories} />
        ) : (
          restMemories.map((m) => (
          <div
            key={m.id}
            className={`rounded-xl border p-4 text-xs space-y-2 ${
              m.status === "superseded" || m.status === "revoked"
                ? "border-slate-200 bg-slate-50/80 opacity-80"
                : "border-slate-200 bg-white"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_LABEL[m.status].cls}`}>
                  {STATUS_LABEL[m.status].label}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                  {TYPE_LABEL[m.memory_type]}
                </span>
                <span className={`rounded-full px-2 py-0.5 ${EPISTEMIC_LABEL[m.epistemic_tag].cls}`}>
                  {EPISTEMIC_LABEL[m.epistemic_tag].label}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${
                    m.visibility === "discoverable"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {m.visibility === "discoverable" ? "对外可发现" : "仅私有"}
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                {m.id} · 事件时间 {m.event_time.slice(0, 10)}
              </span>
            </div>

            <p className="text-sm text-slate-800 leading-relaxed">{m.content}</p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span>
                来源：{m.source_ref_type}
                {m.source_ref_id ? ` #${m.source_ref_id}` : ""}
              </span>
              {m.source_excerpt && <span>依据摘录：{m.source_excerpt}</span>}
              {m.supersedes_id && (
                <span className="inline-flex items-center gap-1 text-blue-700">
                  <History className="h-3 w-3" /> 替代旧记忆 {m.supersedes_id}
                </span>
              )}
            </div>

            {m.status === "active" && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSupersedingId(m.id);
                    setSupersedeText(m.content);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  纠正并替代
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleVisibility(m)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                >
                  切换为{m.visibility === "discoverable" ? "仅私有" : "对外可发现"}
                </button>
                {m.visibility === "discoverable" && (
                  <button
                    type="button"
                    onClick={() => handleRevoke(m.id)}
                    className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                  >
                    撤销共享
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(m.id)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3 w-3" />
                  删除
                </button>
              </div>
            )}

            {supersedingId === m.id && (
              <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50/50 p-3 space-y-2">
                <div className="font-medium text-blue-900">
                  输入更新后的状态（旧记录将保留为「已被替代」并退出后续匹配）：
                </div>
                <textarea
                  rows={2}
                  value={supersedeText}
                  onChange={(e) => setSupersedeText(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white p-2 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSupersedingId(null)}
                    className="px-2.5 py-1 text-slate-600"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSupersedeSubmit(m.id)}
                    className="rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700"
                  >
                    保存替代关系
                  </button>
                </div>
              </div>
            )}
          </div>
        ))
        )}
      </div>
    </div>
  );
}
