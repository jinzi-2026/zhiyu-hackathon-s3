"use client";

import React, { useEffect, useState } from "react";
import {
  Bot,
  Box,
  CheckSquare,
  FileText,
  FlaskConical,
  GitBranch,
  Search,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import type {
  EpistemicTag,
  ResearchStage,
  Workspace,
  WorkspaceMessage,
  WorkspaceResearchCard,
} from "@/lib/types";
import type { DualSourceComparison, ZhihuSearchHit } from "@/lib/zhihu-cli";

interface Props {
  userId: string;
  initialWorkspaceId: string | null;
  zhihuCliAvailable: boolean;
  onArtifactCreated: () => void;
  onNavigateTab: (tab: "agent" | "memory" | "discover" | "workspace" | "artifacts") => void;
}

const STAGES: Array<{ key: ResearchStage; label: string }> = [
  { key: "problem", label: "问题定义" },
  { key: "evidence", label: "已知证据" },
  { key: "hypothesis", label: "假设" },
  { key: "method", label: "方法" },
  { key: "counterexample", label: "反例与分歧" },
  { key: "verification", label: "验证计划" },
  { key: "output", label: "阶段成果" },
];

export default function WorkspaceTab({
  userId,
  initialWorkspaceId,
  zhihuCliAvailable,
  onArtifactCreated,
  onNavigateTab,
}: Props) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialWorkspaceId);
  const [messages, setMessages] = useState<WorkspaceMessage[]>([]);
  const [cards, setCards] = useState<WorkspaceResearchCard[]>([]);
  const [workbenchView, setWorkbenchView] = useState<"cards" | "matrix">("cards");
  const [chatInput, setChatInput] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add research card form
  const [stage, setStage] = useState<ResearchStage>("hypothesis");
  const [cardTitle, setCardTitle] = useState("");
  const [cardContent, setCardContent] = useState("");
  const [cardTag, setCardTag] = useState<EpistemicTag>("model_inferred");
  const [cardSource, setCardSource] = useState("");

  // Zhihu CLI quick evidence + Dual-Source Compare Tree (inspired by 回响 & 问山)
  const [zhihuQuery, setZhihuQuery] = useState("毫米波 室内定位 机器人导航");
  const [zhihuHits, setZhihuHits] = useState<ZhihuSearchHit[]>([]);
  const [dualCompare, setDualCompare] = useState<DualSourceComparison | null>(null);
  const [zhihuLoading, setZhihuLoading] = useState(false);
  const [zhihuError, setZhihuError] = useState<string | null>(null);

  // Takeaways write-back modal
  const [showTakeaways, setShowTakeaways] = useState(false);
  const [takeaways, setTakeaways] = useState<
    Array<{
      content: string;
      writeToMemory: boolean;
      writeToKnowledge: boolean;
      visibility: "private" | "discoverable";
      memoryType: "knowledge_reflection" | "episodic_event" | "active_goal";
      epistemicTag: EpistemicTag;
    }>
  >([]);

  const loadWorkspace = async (wsId?: string | null) => {
    const q = wsId ? `?workspaceId=${encodeURIComponent(wsId)}` : "";
    const res = await fetch(`/api/workspaces${q}`);
    const data = await res.json();
    setWorkspaces(data.workspaces || []);
    setActiveId(data.activeWorkspaceId || null);
    setMessages(data.messages || []);
    setCards(data.cards || []);
  };

  useEffect(() => {
    loadWorkspace(initialWorkspaceId);
  }, [userId, initialWorkspaceId]);

  const activeWs = workspaces.find((w) => w.id === activeId) || null;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !chatInput.trim()) return;
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_message",
        workspaceId: activeId,
        content: chatInput,
      }),
    });
    if (res.ok) {
      setChatInput("");
      await loadWorkspace(activeId);
    }
  };

  const handleInvokeAgent = async (senderType: "user_agent" | "peer_agent") => {
    if (!activeId) return;
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "invoke_agent_assist",
        workspaceId: activeId,
        senderType,
        content: chatInput || activeWs?.problem_definition,
      }),
    });
    if (res.ok) {
      await loadWorkspace(activeId);
    }
  };

  const handleStormCounterexample = async () => {
    if (!activeId || !activeWs) return;
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_card",
        workspaceId: activeId,
        stage: "counterexample",
        title: "[多视角质询] 静态遮挡模型在动态行人/金属货架移动下的失效风险",
        content:
          "借鉴多视角同行评审质询：1) 若仅依赖静态承重墙几何模型，动态人员走动会造成瞬态遮挡导致代价函数滞后；2) 需增设「纯几何避障」与「静态热力图避障」两个对照组，否则无法证明通信感知联合规划的净收益。（标注：方法学质疑，待实验验证）",
        epistemicTag: "model_inferred",
        sourceRef: "STORM 多视角质询 · 需补充真实对照组实验",
      }),
    });
    if (res.ok) {
      setFeedback("已生成多视角方法学反例质疑（标注为 model_inferred），可在核验矩阵中查看。");
      await loadWorkspace(activeId);
    }
  };

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !cardTitle.trim() || !cardContent.trim()) return;
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_card",
        workspaceId: activeId,
        stage,
        title: cardTitle,
        content: cardContent,
        epistemicTag: cardTag,
        sourceRef: cardSource || "协作空间讨论",
      }),
    });
    if (res.ok) {
      setCardTitle("");
      setCardContent("");
      setCardSource("");
      await loadWorkspace(activeId);
    }
  };

  const handleExportMarkdown = () => {
    if (!activeWs) return;
    const lines = [
      `# ${activeWs.title}`,
      ``,
      `> 问题定义：${activeWs.problem_definition}`,
      ``,
      `## 一、结构化研究工作台`,
      ...cards.map(
        (c) =>
          `- **[${c.stage}] ${c.title}**（${c.epistemic_tag}｜来源：${c.source_ref}）\n  ${c.content}`
      ),
      ``,
      `## 二、协作对话记录（已严格区分发言者身份）`,
      ...messages.map((m) => `- **${m.sender_label}**：${m.content}`),
      ``,
      `---`,
      `*由「知遇 ZhiYu」协作空间导出，未运行真实实验的条目均保持待验证标注。*`,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `zhiyu-research-memo-${activeWs.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateArtifact = async (artifactType: "knowledge_card" | "diagram_2d" | "scene_3d") => {
    if (!activeId) return;
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate_artifact",
        workspaceId: activeId,
        artifactType,
      }),
    });
    if (res.ok) {
      setFeedback(`已生成成果（${artifactType}），已保存至「成果」页。`);
      onArtifactCreated();
    }
  };

  const openTakeawaysModal = () => {
    if (!activeWs) return;
    setTakeaways([
      {
        content: `通过与合作者在《${activeWs.title}》的协作，确认通信遮挡风险场与机器人局部规划器可通过结构化衰减接口耦合（尚未完成真实硬件实测，需保留待验证标注）。`,
        writeToMemory: true,
        writeToKnowledge: true,
        visibility: "discoverable",
        memoryType: "knowledge_reflection",
        epistemicTag: "model_inferred",
      },
      {
        content: `已建立可靠跨学科合作关系，下一步计划：对比纯几何避障与通信感知避障的对照基线实验。`,
        writeToMemory: true,
        writeToKnowledge: false,
        visibility: "discoverable",
        memoryType: "active_goal",
        epistemicTag: "user_stated",
      },
      {
        content: `本次协作中产生的原始讨论草稿（仅留协作空间，不写入个人长期记忆）。`,
        writeToMemory: false,
        writeToKnowledge: false,
        visibility: "private",
        memoryType: "episodic_event",
        epistemicTag: "user_stated",
      },
    ]);
    setShowTakeaways(true);
  };

  const handleConfirmTakeaways = async () => {
    if (!activeId) return;
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "confirm_takeaways",
        workspaceId: activeId,
        takeaways,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setShowTakeaways(false);
      setFeedback(
        `已完成经确认的成果写回：写入 ${data.writtenMemories?.length || 0} 条个人记忆、${
          data.writtenKnowledge?.length || 0
        } 条个人知识库记录。下一次匹配与检索将立即体现这些变化！`
      );
    }
  };

  const handleZhihuEvidenceSearch = async () => {
    if (!zhihuQuery.trim()) return;
    setZhihuLoading(true);
    setZhihuError(null);
    setDualCompare(null);
    try {
      const res = await fetch("/api/zhihu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "search_zhihu", query: zhihuQuery, count: 3 }),
      });
      const data = await res.json();
      if (!res.ok) setZhihuError(data.error || "检索失败");
      else setZhihuHits(data.hits || []);
    } finally {
      setZhihuLoading(false);
    }
  };

  const handleDualSourceCompare = async () => {
    if (!zhihuQuery.trim()) return;
    setZhihuLoading(true);
    setZhihuError(null);
    setZhihuHits([]);
    try {
      const res = await fetch("/api/zhihu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dual_compare", query: zhihuQuery }),
      });
      const data = await res.json();
      if (!res.ok) setZhihuError(data.error || "双源对照检索失败");
      else setDualCompare(data as DualSourceComparison);
    } finally {
      setZhihuLoading(false);
    }
  };

  const addZhihuHitAsEvidence = async (hit: ZhihuSearchHit) => {
    if (!activeId) return;
    await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_card",
        workspaceId: activeId,
        stage: "evidence",
        title: `[知乎证据] ${hit.title}`,
        content: `${hit.excerpt || hit.title}（作者：${hit.author}）`,
        epistemicTag: "evidence_backed",
        sourceRef: hit.url || "知乎 CLI 检索",
      }),
    });
    await loadWorkspace(activeId);
  };

  if (workspaces.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
        <FlaskConical className="mx-auto h-8 w-8 text-slate-400" />
        <div className="text-sm font-semibold text-slate-800">尚未进入任何研究协作空间</div>
        <p className="text-xs text-slate-500">
          请先在「发现」页发起限轮 A2A 预交流，并在查看匹配依据后接受机会卡片以创建协作空间。
        </p>
        <button
          type="button"
          onClick={() => onNavigateTab("discover")}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          前往发现页 →
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          <span>{feedback}</span>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab("artifacts")}
              className="font-medium underline"
            >
              查看成果
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("memory")}
              className="font-medium underline"
            >
              查看记忆变化
            </button>
          </div>
        </div>
      )}

      {/* Workspace Selector & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeId || ""}
            onChange={(e) => loadWorkspace(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}
              </option>
            ))}
          </select>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600">
            独立共享空间 · 不自动写入个人长期记忆
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => handleGenerateArtifact("knowledge_card")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-blue-600" />
            生成知识卡
          </button>
          <button
            type="button"
            onClick={() => handleGenerateArtifact("diagram_2d")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 hover:bg-slate-50"
          >
            <GitBranch className="h-3.5 w-3.5 text-purple-600" />
            生成 2D 图解
          </button>
          <button
            type="button"
            onClick={() => handleGenerateArtifact("scene_3d")}
            className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 font-medium text-blue-800 hover:bg-blue-100"
          >
            <Box className="h-3.5 w-3.5" />
            生成 3D 示意图
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-slate-600" />
            导出备忘录 (.md)
          </button>
          <button
            type="button"
            onClick={openTakeawaysModal}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            确认带走成果写回
          </button>
        </div>
      </div>

      {/* Main Split: Multi-role Chat + Structured Research Workbench */}
      <div className="grid gap-5 lg:grid-cols-5">
        {/* Chat Column */}
        <div className="lg:col-span-2 flex flex-col rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-900">
            多角色协作对话（严格区分真人 / 我的 Agent / 对方 Agent）
          </div>
          <div className="flex-1 space-y-2.5 overflow-y-auto p-4 max-h-[460px]">
            {messages.map((m) => {
              const isHuman = m.sender_type === "human";
              const isSystem = m.sender_type === "system";
              const cites = JSON.parse(m.citations_json) as string[];
              return (
                <div
                  key={m.id}
                  className={`rounded-lg border p-3 text-xs space-y-1 ${
                    isSystem
                      ? "border-slate-200 bg-slate-50 text-slate-600"
                      : isHuman
                        ? "border-blue-200 bg-blue-50/40"
                        : "border-emerald-200 bg-emerald-50/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      {isHuman ? <User className="h-3.5 w-3.5 text-blue-600" /> : <Bot className="h-3.5 w-3.5 text-emerald-600" />}
                      {m.sender_label}
                    </span>
                    <span className="text-[10px] text-slate-400">{m.created_at.slice(11, 19)}</span>
                  </div>
                  <p className="text-slate-800 leading-relaxed">{m.content}</p>
                  {cites.length > 0 && (
                    <div className="text-[10px] text-slate-500">引用依据：{cites.join(" · ")}</div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-slate-100 p-3 space-y-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleInvokeAgent("user_agent")}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100"
              >
                <Sparkles className="h-3 w-3" />
                请我的 Agent 协同梳理
              </button>
              <button
                type="button"
                onClick={() => handleInvokeAgent("peer_agent")}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
              >
                <Bot className="h-3 w-3" />
                请对方 Agent 补充约束
              </button>
            </div>
            <form onSubmit={handleSendMessage} className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="以真人身份发言..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
              >
                <Send className="h-3.5 w-3.5" />
                发送
              </button>
            </form>
          </div>
        </div>

        {/* Research Workbench Column */}
        <div className="lg:col-span-3 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                结构化研究工作台（问题 → 证据 → 假设 → 方法 → 反例 → 验证 → 成果）
              </h3>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={handleStormCounterexample}
                  className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 font-medium text-amber-900 hover:bg-amber-100"
                >
                  ⚡ 多视角反例质询
                </button>
                <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setWorkbenchView("cards")}
                    className={`rounded px-2 py-0.5 font-medium ${
                      workbenchView === "cards" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                    }`}
                  >
                    卡片流
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkbenchView("matrix")}
                    className={`rounded px-2 py-0.5 font-medium ${
                      workbenchView === "matrix" ? "bg-blue-600 text-white" : "text-blue-700"
                    }`}
                  >
                    论断-证据核验矩阵
                  </button>
                </div>
              </div>
            </div>

            {/* Epistemic Integrity Meter */}
            {(() => {
              const evCount = cards.filter((c) => c.epistemic_tag === "evidence_backed").length;
              const counterCount = cards.filter((c) => c.stage === "counterexample").length;
              const inferredCount = cards.filter((c) => c.epistemic_tag === "model_inferred").length;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-slate-800">科研严谨度自检：</span>
                    <span className="text-emerald-700 font-medium">有真实证据 {evCount}</span>
                    <span className="text-purple-700 font-medium">已记录反例 {counterCount}</span>
                    <span className="text-amber-800 font-medium">待验证推断 {inferredCount}</span>
                  </div>
                  <span className="text-[10px] text-amber-700">
                    未运行真实实验不得宣称“已验证”
                  </span>
                </div>
              );
            })()}

            {/* Cards Stream OR Elicit-style Claim-Evidence Matrix */}
            {workbenchView === "matrix" ? (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-2">阶段</th>
                      <th className="px-2.5 py-2">核心论断</th>
                      <th className="px-2.5 py-2">认知级别</th>
                      <th className="px-2.5 py-2">原始依据溯源</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cards.map((c) => {
                      const st = STAGES.find((s) => s.key === c.stage);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="px-2.5 py-2 font-medium text-blue-800 whitespace-nowrap">
                            {st?.label || c.stage}
                          </td>
                          <td className="px-2.5 py-2">
                            <div className="font-semibold text-slate-900">{c.title}</div>
                            <div className="text-slate-600 line-clamp-2">{c.content}</div>
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <span
                              className={`rounded-full px-2 py-0.5 font-medium ${
                                c.epistemic_tag === "evidence_backed"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : c.epistemic_tag === "model_inferred"
                                    ? "bg-amber-50 text-amber-800"
                                    : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              {c.epistemic_tag}
                            </span>
                          </td>
                          <td className="px-2.5 py-2 text-slate-500">{c.source_ref}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {cards.map((c) => {
                  const st = STAGES.find((s) => s.key === c.stage);
                  return (
                    <div key={c.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">
                            {st?.label || c.stage}
                          </span>
                          <span className="font-semibold text-slate-900">{c.title}</span>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                          {c.epistemic_tag}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">{c.content}</p>
                      <div className="text-[10px] text-slate-400">
                        记录者：{c.author_label} · 依据：{c.source_ref}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add Card Form */}
            <form onSubmit={handleAddCard} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
              <div className="grid gap-2 sm:grid-cols-3">
                <select
                  value={stage}
                  onChange={(e) => setStage(e.target.value as ResearchStage)}
                  className="rounded border border-slate-300 bg-white px-2 py-1"
                >
                  {STAGES.map((s) => (
                    <option key={s.key} value={s.key}>
                      阶段：{s.label}
                    </option>
                  ))}
                </select>
                <select
                  value={cardTag}
                  onChange={(e) => setCardTag(e.target.value as EpistemicTag)}
                  className="rounded border border-slate-300 bg-white px-2 py-1"
                >
                  <option value="model_inferred">模型推断/待验证</option>
                  <option value="user_stated">用户陈述</option>
                  <option value="evidence_backed">有真实证据支撑</option>
                </select>
                <input
                  value={cardSource}
                  onChange={(e) => setCardSource(e.target.value)}
                  placeholder="证据来源/引用"
                  className="rounded border border-slate-300 bg-white px-2 py-1"
                />
              </div>
              <input
                value={cardTitle}
                onChange={(e) => setCardTitle(e.target.value)}
                placeholder="条目标题（如：H1 混凝土墙体遮挡导致时延超标假设）"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
                required
              />
              <div className="flex gap-2">
                <input
                  value={cardContent}
                  onChange={(e) => setCardContent(e.target.value)}
                  placeholder="详细内容、反例或对照验证步骤..."
                  className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5"
                  required
                />
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
                >
                  写入工作台
                </button>
              </div>
            </form>
          </div>

          {/* Inline Zhihu CLI Real Evidence & Dual-Source Viewpoint Tree */}
          <div className="rounded-xl border border-blue-200 bg-white p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-blue-950">
                知乎 + 全网双源观点对照树（降低注意力消耗 · 禁止编造引用）
              </span>
              <span className="text-[10px] text-slate-500">站内一手经验 vs 外部资料分歧对照</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={zhihuQuery}
                onChange={(e) => setZhihuQuery(e.target.value)}
                placeholder="输入研究议题，调用知乎 CLI 做单源检索或双源观点对照..."
                className="flex-1 min-w-[200px] rounded border border-slate-300 px-2.5 py-1.5"
              />
              <button
                type="button"
                disabled={zhihuLoading || !zhihuCliAvailable}
                onClick={handleDualSourceCompare}
                className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <GitBranch className="h-3.5 w-3.5" />
                {zhihuLoading ? "对照中..." : "双源观点对照树"}
              </button>
              <button
                type="button"
                disabled={zhihuLoading || !zhihuCliAvailable}
                onClick={handleZhihuEvidenceSearch}
                className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                仅搜知乎
              </button>
            </div>
            {zhihuError && (
              <div className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-700">
                真实调用失败：{zhihuError}
              </div>
            )}
            {dualCompare && (
              <div className="space-y-2.5">
                <div className="grid gap-2.5 md:grid-cols-3">
                  <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5 space-y-1.5">
                    <div className="font-semibold text-blue-900">
                      ① 知乎社区一手经验 ({dualCompare.zhihuViews.length})
                    </div>
                    {dualCompare.zhihuViews.map((hit, i) => (
                      <div key={i} className="rounded bg-white p-2 border border-blue-100 space-y-1">
                        <div className="font-medium text-slate-900 line-clamp-1">{hit.title}</div>
                        <div className="text-[10px] text-slate-500 line-clamp-2">{hit.excerpt}</div>
                        <button
                          type="button"
                          onClick={() => addZhihuHitAsEvidence(hit)}
                          className="text-[10px] font-medium text-blue-700 hover:underline"
                        >
                          + 写入证据栏
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5 space-y-1.5">
                    <div className="font-semibold text-emerald-900">
                      ② 外部全网对照来源 ({dualCompare.globalViews.length})
                    </div>
                    {dualCompare.globalViews.map((hit, i) => (
                      <div key={i} className="rounded bg-white p-2 border border-emerald-100 space-y-1">
                        <div className="font-medium text-slate-900 line-clamp-1">{hit.title}</div>
                        <div className="text-[10px] text-slate-500 line-clamp-2">{hit.excerpt}</div>
                        <button
                          type="button"
                          onClick={() => addZhihuHitAsEvidence(hit)}
                          className="text-[10px] font-medium text-emerald-700 hover:underline"
                        >
                          + 写入证据栏
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 space-y-1.5">
                    <div className="font-semibold text-amber-950">③ 待验证分歧与切入议题</div>
                    {dualCompare.tensionsAndQuestions.map((t, i) => (
                      <div key={i} className="rounded bg-white p-2 border border-amber-100 text-[11px] text-slate-700">
                        {t}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="text-[10px] text-slate-500">{dualCompare.disclaimer}</div>
              </div>
            )}
            {zhihuHits.map((hit, i) => (
              <div key={i} className="flex items-start justify-between gap-2 rounded border border-slate-200 bg-slate-50 p-2">
                <div>
                  <div className="font-medium text-slate-900">{hit.title}</div>
                  <div className="line-clamp-1 text-[11px] text-slate-600">{hit.excerpt}</div>
                </div>
                <button
                  type="button"
                  onClick={() => addZhihuHitAsEvidence(hit)}
                  className="shrink-0 rounded bg-slate-900 px-2 py-1 text-[11px] text-white"
                >
                  加入证据栏
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Takeaways Confirmation Modal */}
      {showTakeaways && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                协作结束 · 确认“带走成果”写回范围
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                协作空间的共享记录不会自动进入个人永久记忆。请逐条选择哪些写回个人长期记忆、哪些归档到知识库、哪些仅留在本次协作。
              </p>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto">
              {takeaways.map((t, idx) => (
                <div key={idx} className="rounded-lg border border-slate-200 p-3 text-xs space-y-2">
                  <textarea
                    rows={2}
                    value={t.content}
                    onChange={(e) => {
                      const next = [...takeaways];
                      next[idx] = { ...t, content: e.target.value };
                      setTakeaways(next);
                    }}
                    className="w-full rounded border border-slate-300 p-2 text-xs"
                  />
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={t.writeToMemory}
                        onChange={(e) => {
                          const next = [...takeaways];
                          next[idx] = { ...t, writeToMemory: e.target.checked };
                          setTakeaways(next);
                        }}
                        className="accent-blue-600"
                      />
                      写回个人长期记忆
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={t.writeToKnowledge}
                        onChange={(e) => {
                          const next = [...takeaways];
                          next[idx] = { ...t, writeToKnowledge: e.target.checked };
                          setTakeaways(next);
                        }}
                        className="accent-emerald-600"
                      />
                      归档至个人知识库
                    </label>
                    <select
                      value={t.visibility}
                      onChange={(e) => {
                        const next = [...takeaways];
                        next[idx] = {
                          ...t,
                          visibility: e.target.value as "private" | "discoverable",
                        };
                        setTakeaways(next);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px]"
                    >
                      <option value="discoverable">允许影响后续匹配</option>
                      <option value="private">仅个人私有</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTakeaways(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmTakeaways}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700"
              >
                确认写回选中项
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
