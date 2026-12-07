"use client";

import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  ExternalLink,
  Plus,
  Search,
  Shield,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { AgentProfile, AutonomyLevel, DemandCard, ExploreStyle, KnowledgeItem, SkillItem } from "@/lib/types";
import type { ZhihuHotItem, ZhihuSearchHit } from "@/lib/zhihu-cli";

interface Props {
  userId: string;
  zhihuCliAvailable: boolean;
  onRefreshSession: () => Promise<void>;
  onSwitchUser: (newUserId: string) => Promise<void>;
  onNavigateTab: (tab: "agent" | "memory" | "discover" | "workspace" | "artifacts") => void;
}

const VERIFY_BADGE: Record<SkillItem["verification_level"], { label: string; cls: string }> = {
  self_declared: { label: "仅自述（未验证）", cls: "bg-slate-100 text-slate-700" },
  evidence_backed: { label: "有资料依据", cls: "bg-blue-50 text-blue-700" },
  execution_verified: { label: "有执行记录", cls: "bg-emerald-50 text-emerald-700" },
};

export default function AgentTab({
  userId,
  zhihuCliAvailable,
  onRefreshSession,
  onSwitchUser,
  onNavigateTab,
}: Props) {
  const [agent, setAgent] = useState<AgentProfile | null>(null);
  const [demandCard, setDemandCard] = useState<DemandCard | null>(null);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Problem-first editable Demand Card state
  const [quickProblem, setQuickProblem] = useState("");
  const [dcNeed, setDcNeed] = useState("");
  const [dcOffer, setDcOffer] = useState("");
  const [dcHumanCap, setDcHumanCap] = useState("");
  const [dcBoundary, setDcBoundary] = useState("");
  const [soloWorking, setSoloWorking] = useState(false);

  // Edit profile state
  const [problem, setProblem] = useState("");
  const [preferences, setPreferences] = useState("");
  const [shareBoundary, setShareBoundary] = useState("");
  const [maxRounds, setMaxRounds] = useState(4);
  const [maxBudget, setMaxBudget] = useState(0.08);
  const [autonomyLevel, setAutonomyLevel] = useState<AutonomyLevel>(2);
  const [dailyPatrolLimit, setDailyPatrolLimit] = useState(3);
  const [autoConnectThreshold, setAutoConnectThreshold] = useState(75);
  const [exploreStyle, setExploreStyle] = useState<ExploreStyle>("balanced");

  // Import knowledge state (manual + article URL + .md/.txt file upload)
  const [kTitle, setKTitle] = useState("");
  const [kContent, setKContent] = useState("");
  const [kVis, setKVis] = useState<"private" | "discoverable">("private");
  const [articleUrl, setArticleUrl] = useState("");
  const [importingUrl, setImportingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // Zhihu CLI import state
  const [zhihuQuery, setZhihuQuery] = useState("毫米波 室内定位 机器人导航");
  const [zhihuHits, setZhihuHits] = useState<ZhihuSearchHit[]>([]);
  const [zhihuLoading, setZhihuLoading] = useState(false);
  const [zhihuError, setZhihuError] = useState<string | null>(null);

  // Zhihu Personal Memory Sync (my articles + favorites + questions via CLI)
  const [syncingPersonal, setSyncingPersonal] = useState(false);
  const [syncReport, setSyncReport] = useState<{
    importedKnowledgeCount: number;
    extractedMemoryCount: number;
    channels: Array<{ channel: string; ok: boolean; count: number; error: string | null }>;
    notice: string;
  } | null>(null);

  // Zhihu Hot Topics & Favorites Wakeup (inspired by MeetMind & ZhiPoint)
  const [hotItems, setHotItems] = useState<ZhihuHotItem[]>([]);
  const [hotLoading, setHotLoading] = useState(false);
  const [hotError, setHotError] = useState<string | null>(null);

  // Create new agent modal
  const [showNewAgent, setShowNewAgent] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newAgentName, setNewAgentName] = useState("");
  const [newHeadline, setNewHeadline] = useState("");
  const [newProblem, setNewProblem] = useState("");

  // Create skill modal
  const [showNewSkill, setShowNewSkill] = useState(false);
  const [sName, setSName] = useState("");
  const [sDesc, setSDesc] = useState("");
  const [sInput, setSInput] = useState("{ query: string }");
  const [sOutput, setSOutput] = useState("{ report: string }");
  const [sCond, setSCond] = useState("仅处理脱敏后的公开数据");

  // Skill sandbox runner traces & Public Agent Card preview
  const [runningSkillId, setRunningSkillId] = useState<string | null>(null);
  const [skillTraces, setSkillTraces] = useState<
    Record<string, { executedAt: string; input: Record<string, unknown>; output: Record<string, unknown> }>
  >({});
  const [showPublicPreview, setShowPublicPreview] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [aRes, kRes, dRes] = await Promise.all([
        fetch("/api/agent"),
        fetch("/api/knowledge"),
        fetch("/api/demand"),
      ]);
      const aData = await aRes.json();
      const kData = await kRes.json();
      const dData = await dRes.json();
      setAgent(aData.agent);
      setSkills(aData.skills || []);
      setKnowledge(kData.items || []);
      setDemandCard(dData.demandCard || null);
      if (dData.demandCard) {
        setQuickProblem(dData.demandCard.raw_problem);
        setDcNeed(dData.demandCard.structured_need);
        setDcOffer(dData.demandCard.what_i_offer);
        setDcHumanCap(dData.demandCard.human_capabilities_note);
        setDcBoundary(dData.demandCard.boundaries);
      }
      if (aData.agent) {
        setProblem(aData.agent.current_problem);
        setPreferences(aData.agent.preferences);
        setShareBoundary(aData.agent.share_boundary);
        setMaxRounds(aData.agent.max_prechat_rounds);
        setMaxBudget(aData.agent.max_prechat_budget_usd);
        setAutonomyLevel((aData.agent.autonomy_level ?? 2) as AutonomyLevel);
        setDailyPatrolLimit(aData.agent.daily_patrol_limit ?? 3);
        setAutoConnectThreshold(aData.agent.auto_connect_threshold ?? 75);
        setExploreStyle((aData.agent.open_explore_style ?? "balanced") as ExploreStyle);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateDemandCard = async () => {
    if (!quickProblem.trim()) return;
    setSaving(true);
    setFeedback(null);
    const res = await fetch("/api/demand", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate_from_problem", rawProblem: quickProblem }),
    });
    setSaving(false);
    if (res.ok) {
      setFeedback("已从当前真实问题生成可编辑需求卡，并提取待确认目标记忆（无需先填完整人格档案）。");
      await loadData();
      await onRefreshSession();
    }
  };

  const handleSaveDemandCard = async () => {
    setSaving(true);
    setFeedback(null);
    const res = await fetch("/api/demand", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_card",
        rawProblem: quickProblem,
        structuredNeed: dcNeed,
        whatIOffer: dcOffer,
        humanCapabilitiesNote: dcHumanCap,
        boundaries: dcBoundary,
      }),
    });
    setSaving(false);
    if (res.ok) {
      setFeedback("需求卡已更新，后续「来访接待」与「主动发现」的匹配依据将立即随之变化。");
      await loadData();
      await onRefreshSession();
    }
  };

  const handleSyncZhihuPersonalMemory = async () => {
    setSyncingPersonal(true);
    setSyncReport(null);
    setZhihuError(null);
    try {
      const res = await fetch("/api/zhihu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_personal_memory" }),
      });
      const data = await res.json();
      setSyncReport({
        importedKnowledgeCount: data.importedKnowledgeCount || 0,
        extractedMemoryCount: data.extractedMemoryCount || 0,
        channels: data.channels || [],
        notice: data.notice || "",
      });
      if (res.ok) {
        await loadData();
        await onRefreshSession();
      }
    } catch (e: unknown) {
      setZhihuError(e instanceof Error ? e.message : "同步异常");
    } finally {
      setSyncingPersonal(false);
    }
  };

  const handleLoadHotTopics = async () => {
    setHotLoading(true);
    setHotError(null);
    try {
      const res = await fetch("/api/zhihu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "hot", count: 5 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHotError(data.error || "知乎热榜获取失败");
      } else {
        setHotItems(data.items || []);
      }
    } catch (e: unknown) {
      setHotError(e instanceof Error ? e.message : "网络异常");
    } finally {
      setHotLoading(false);
    }
  };

  const handleWakeupFavoritesToDemand = async () => {
    setHotLoading(true);
    setHotError(null);
    try {
      const res = await fetch("/api/zhihu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "me_favorites" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHotError(data.error || "获取近期收藏失败");
      } else {
        const hits = (data.hits || []) as ZhihuSearchHit[];
        if (hits.length === 0) {
          setHotError("当前账号近期收藏列表为空，可先尝试“今日知乎热榜”或直接输入你的问题。");
        } else {
          setQuickProblem(`围绕我近期收藏的《${hits[0].title}》，希望梳理核心争议并找到可验证的跨学科合作切入点。`);
          setZhihuHits(hits);
          setFeedback(`已唤醒 ${hits.length} 条知乎近期收藏，首条已填入需求卡输入框，点击「生成/更新需求卡」即可激活！`);
        }
      }
    } finally {
      setHotLoading(false);
    }
  };

  const handleSoloResearchPack = async () => {
    setSoloWorking(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/demand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "solo_research_pack", rawProblem: quickProblem }),
      });
      const data = await res.json();
      if (res.ok) {
        setFeedback(
          `冷启动独立研究完成（检索了 ${data.usedKnowledgeCount} 份已有资料）：已生成「独立研究知识卡」与「2D 问题结构图谱」，请前往「成果」页查看！`
        );
      }
    } finally {
      setSoloWorking(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [userId]);

  const handleUpdateAutonomy = async (patch: {
    autonomy_level?: AutonomyLevel;
    daily_patrol_limit?: number;
    auto_connect_threshold?: number;
    open_explore_style?: ExploreStyle;
  }) => {
    setSaving(true);
    setFeedback(null);
    const res = await fetch("/api/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    setSaving(false);
    if (res.ok) {
      setFeedback("Agent 自主寻人权限已更新，可立即前往「发现 → 自主寻人巡航」放飞执行。");
      await loadData();
      await onRefreshSession();
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    setFeedback(null);
    const res = await fetch("/api/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        current_problem: problem,
        preferences,
        share_boundary: shareBoundary,
        max_prechat_rounds: maxRounds,
        max_prechat_budget_usd: maxBudget,
        autonomy_level: autonomyLevel,
        daily_patrol_limit: dailyPatrolLimit,
        auto_connect_threshold: autoConnectThreshold,
        open_explore_style: exploreStyle,
      }),
    });
    setSaving(false);
    if (res.ok) {
      setFeedback("个人 Agent 配置与授权边界已保存。");
      await loadData();
      await onRefreshSession();
    }
  };

  const handleToggle = async (
    field: "long_term_memory_enabled" | "discovery_enabled" | "auto_prechat_enabled",
    val: boolean
  ) => {
    await fetch("/api/agent", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: val }),
    });
    await loadData();
    await onRefreshSession();
  };

  const handleImportArticleUrl = async () => {
    if (!articleUrl.trim()) return;
    setImportingUrl(true);
    setUrlError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/knowledge/import-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: articleUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUrlError(data.error || "文章抓取失败");
      } else {
        setArticleUrl("");
        setFeedback(`已导入刚读过的文章《${data.item?.title || "网页文章"}》，并提取 ${data.extractedMemories?.length || 0} 条待确认候选记忆！`);
        await loadData();
      }
    } finally {
      setImportingUrl(false);
    }
  };

  const handleUploadTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await fetch("/api/knowledge/import-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: file.name, content: text.slice(0, 6000) }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback(`已导入本地文章文件《${file.name}》，并提取 ${data.extractedMemories?.length || 0} 条待确认候选记忆！`);
      await loadData();
    }
    e.target.value = "";
  };

  const handleImportKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kTitle.trim() || !kContent.trim()) return;
    setFeedback(null);
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: kTitle,
        content: kContent,
        source_type: "manual_note",
        visibility: kVis,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setKTitle("");
      setKContent("");
      setFeedback(
        `已导入知识资料，并提取 ${data.extractedMemories?.length || 0} 条待确认候选记忆${
          data.injectionFlagged ? "（已拦截资料中的潜在越权指令）" : ""
        }。请前往「记忆」页确认后再决定是否对外共享。`
      );
      await loadData();
    }
  };

  const handleZhihuAction = async (
    action: "search_zhihu" | "search_global" | "me_contents" | "me_favorites"
  ) => {
    setZhihuLoading(true);
    setZhihuError(null);
    setZhihuHits([]);
    try {
      const res = await fetch("/api/zhihu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, query: zhihuQuery, count: 4 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setZhihuError(data.error || "知乎 CLI 调用失败");
      } else {
        setZhihuHits(data.hits || []);
      }
    } catch (e: unknown) {
      setZhihuError(e instanceof Error ? e.message : "网络异常");
    } finally {
      setZhihuLoading(false);
    }
  };

  const handleSaveZhihuHitToKnowledge = async (hit: ZhihuSearchHit) => {
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `[知乎] ${hit.title}`,
        content: `${hit.excerpt || hit.title}\n（作者：${hit.author}；来源链接：${hit.url || "无"}）`,
        source_type: "zhihu_search",
        source_url: hit.url || null,
        author_note: `通过本机知乎 CLI 检索导入，仅作资料证据，不自动等同于本人立场。`,
        visibility: "private",
      }),
    });
    if (res.ok) {
      setFeedback(`已将知乎条目《${hit.title}》导入知识库并生成待确认候选记忆。`);
      await loadData();
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newAgentName.trim() || !newProblem.trim()) return;
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_name: newUserName,
        agent_name: newAgentName,
        headline: newHeadline || "跨学科研究者",
        bio: `${newUserName} 的个人研究 Agent`,
        current_problem: newProblem,
      }),
    });
    const data = await res.json();
    if (res.ok && data.userId) {
      setShowNewAgent(false);
      setNewUserName("");
      setNewAgentName("");
      setNewHeadline("");
      setNewProblem("");
      await onSwitchUser(data.userId);
    }
  };

  const handleRunSkillSandbox = async (skillId: string) => {
    setRunningSkillId(skillId);
    try {
      const res = await fetch("/api/skills/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillId }),
      });
      const data = await res.json();
      if (res.ok && data.trace) {
        setSkillTraces((prev) => ({ ...prev, [skillId]: data.trace }));
        await loadData();
        await onRefreshSession();
      }
    } finally {
      setRunningSkillId(null);
    }
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim() || !sDesc.trim()) return;
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_skill",
        name: sName,
        description: sDesc,
        input_schema: sInput,
        output_schema: sOutput,
        execution_condition: sCond,
        verification_level: "self_declared",
        visibility: "discoverable",
      }),
    });
    if (res.ok) {
      setShowNewSkill(false);
      setSName("");
      setSDesc("");
      await loadData();
    }
  };

  if (loading || !agent) {
    return <div className="py-12 text-center text-sm text-slate-500">正在加载个人 Agent...</div>;
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {feedback}
          </span>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab("memory")}
              className="font-medium text-emerald-800 underline"
            >
              前往记忆页 →
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("artifacts")}
              className="font-medium text-blue-800 underline"
            >
              查看成果 →
            </button>
          </div>
        </div>
      )}

      {/* Editorial Personal Agent Dossier Hero */}
      <div className="rounded-xl border border-[#ddd4c6] bg-[#faf7f2] p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e5dfd5] pb-4">
          <div className="flex items-start gap-3.5">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-lg text-white shadow-2xs"
              style={{ backgroundColor: agent.avatar_color }}
            >
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="editorial-kicker mb-1 text-[10px] text-stone-500">
                ARCHIVE 01 · PERSONAL AGENT DOSSIER
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial text-xl font-bold tracking-tight text-stone-900">
                  {agent.agent_name}
                </h2>
                <span className="rounded border border-[#d6ccb9] bg-[#f3ede3] px-2 py-0.5 font-mono text-[10px] font-medium text-stone-700">
                  代表 {agent.user_name}
                </span>
              </div>
              <p className="mt-1 text-xs text-stone-500">
                输入你现在关心的一个真实问题，你的 Agent 就会帮你整理资料、去「极北之地」碰灵感，并替你筛选高价值合作者。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowPublicPreview((v) => !v)}
              className="rounded-lg border border-[#d6ccb9] bg-white px-3 py-1.5 font-medium text-stone-700 hover:bg-[#f3ede3]"
            >
              {showPublicPreview ? "收起公开名片" : "👁️ 对外公开名片"}
            </button>
            <button
              type="button"
              onClick={() => setShowAdvancedSettings((v) => !v)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              {showAdvancedSettings ? "收起高级设置 ▲" : "⚙️ 需求卡细节与授权边界 ▾"}
            </button>
          </div>
        </div>

        {/* Single Clean Problem Input */}
        <div className="flex flex-wrap gap-2">
          <input
            value={quickProblem}
            onChange={(e) => setQuickProblem(e.target.value)}
            placeholder="例如：我想验证室内毫米波遮挡模型在移动机器人路径规划中的作用..."
            className="flex-1 min-w-[260px] rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={saving}
            onClick={handleGenerateDemandCard}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "更新中..." : "生成 / 更新需求卡"}
          </button>
        </div>

        {/* Friendly 1-Click Action Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            disabled={soloWorking}
            onClick={handleSoloResearchPack}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            {soloWorking ? "整理中..." : "无匹配也能用：生成研究卡 + 2D 图谱"}
          </button>
          <button
            type="button"
            disabled={hotLoading || !zhihuCliAvailable}
            onClick={handleLoadHotTopics}
            className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
          >
            {hotLoading ? "读取中..." : "🔥 知乎今日热榜"}
          </button>
          <button
            type="button"
            disabled={syncingPersonal || !zhihuCliAvailable}
            onClick={handleSyncZhihuPersonalMemory}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-medium text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
          >
            {syncingPersonal ? "CLI 同步中..." : "🧠 一键同步我的知乎经验到记忆库"}
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("discover")}
            className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-700"
          >
            🚀 放飞 Agent 自主寻人 →
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("discover")}
            className="rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-1.5 font-medium text-cyan-900 hover:bg-cyan-100"
          >
            ❄️ 去极北之地开圆桌 →
          </button>
          {hotError && <span className="text-[11px] text-rose-700">（{hotError}）</span>}
        </div>

        {/* Open Autonomy Authorization Strip */}
        <div className="rounded-xl border border-indigo-200/80 bg-white/90 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Shield className="h-4 w-4 text-indigo-600" />
              自主寻人权限授权（允许 Agent 凭对我的认知主动寻找其他 Agent）
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <label className="flex items-center gap-1">
                单次最多拜访
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={dailyPatrolLimit}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(6, Number(e.target.value) || 1));
                    setDailyPatrolLimit(v);
                    handleUpdateAutonomy({ daily_patrol_limit: v });
                  }}
                  className="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-center"
                />
                位
              </label>
              <label className="flex items-center gap-1">
                L3 直连阈值
                <input
                  type="number"
                  min={50}
                  max={95}
                  step={5}
                  value={autoConnectThreshold}
                  onChange={(e) => {
                    const v = Math.max(50, Math.min(95, Number(e.target.value) || 75));
                    setAutoConnectThreshold(v);
                    handleUpdateAutonomy({ auto_connect_threshold: v });
                  }}
                  className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center"
                />
                %
              </label>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                { lvl: 0 as AutonomyLevel, title: "L0 · 被动接待", desc: "不主动外出，仅等待来访" },
                { lvl: 1 as AutonomyLevel, title: "L1 · 自主巡航推荐", desc: "出门寻人，带回推荐等你点头" },
                { lvl: 2 as AutonomyLevel, title: "L2 · 自主破冰预交流", desc: "自己挑人聊完，带回机会卡" },
                { lvl: 3 as AutonomyLevel, title: "L3 · 开放直连", desc: "高匹配自动预建协作空间草案" },
              ]
            ).map((opt) => {
              const active = autonomyLevel === opt.lvl;
              return (
                <button
                  key={opt.lvl}
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setAutonomyLevel(opt.lvl);
                    handleUpdateAutonomy({ autonomy_level: opt.lvl });
                  }}
                  className={`rounded-lg border px-3 py-2 text-left transition ${
                    active
                      ? "border-indigo-500 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-500/30"
                      : "border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-white"
                  }`}
                >
                  <div className="font-semibold">{opt.title}</div>
                  <div className="mt-0.5 text-[11px] opacity-80">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {hotItems.length > 0 && (
          <div className="flex flex-wrap gap-2 rounded-xl border border-blue-100 bg-white p-2.5 text-[11px]">
            {hotItems.map((h, i) => (
              <button
                key={i}
                type="button"
                onClick={() =>
                  setQuickProblem(`围绕知乎热议话题「${h.title}」，希望梳理多方观点依据并寻找跨领域研究合作者。`)
                }
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-slate-700 hover:border-blue-400 hover:bg-blue-50"
              >
                🔥 {h.title.slice(0, 32)}
              </button>
            ))}
          </div>
        )}

        {showPublicPreview && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-emerald-950">
                外部来访者 / 对方 Agent 看到的「{agent.agent_name}」公开名片（零私有泄露视图）
              </span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                私有记忆与私有文档已全部屏蔽
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
              <div className="rounded-lg bg-white p-2.5 border border-emerald-100">
                <div className="font-semibold text-slate-700">公开核心诉求</div>
                <div className="mt-0.5 text-slate-600">{dcNeed || quickProblem}</div>
              </div>
              <div className="rounded-lg bg-white p-2.5 border border-emerald-100">
                <div className="font-semibold text-slate-700">
                  公开可调用 Skill ({skills.filter((s) => s.visibility === "discoverable").length})
                </div>
                <div className="mt-0.5 text-slate-600">
                  {skills
                    .filter((s) => s.visibility === "discoverable")
                    .map((s) => `${s.name}（执行 ${s.execution_count} 次）`)
                    .join("；") || "暂无公开可执行 Skill"}
                </div>
              </div>
              <div className="rounded-lg bg-white p-2.5 border border-emerald-100">
                <div className="font-semibold text-slate-700">对外接待边界</div>
                <div className="mt-0.5 text-slate-600">{dcBoundary}</div>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Advanced Settings (Demand Card Details + Authorization + New Agent) */}
        {showAdvancedSettings && (
          <div className="border-t border-blue-100 pt-4 space-y-4">
            {demandCard && (
              <div className="grid gap-3 md:grid-cols-2 text-xs">
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700">结构化需求（希望互补什么）</span>
                  <textarea
                    rows={2}
                    value={dcNeed}
                    onChange={(e) => setDcNeed(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700">我能提供的公开价值</span>
                  <textarea
                    rows={2}
                    value={dcOffer}
                    onChange={(e) => setDcOffer(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700">
                    ① 人的能力自述（仅个人声明，不等同于 Agent 可调用工具）
                  </span>
                  <textarea
                    rows={2}
                    value={dcHumanCap}
                    onChange={(e) => setDcHumanCap(e.target.value)}
                    className="w-full rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700">
                    当前合作与接待边界（修改后立即改变来访接待与匹配）
                  </span>
                  <textarea
                    rows={2}
                    value={dcBoundary}
                    onChange={(e) => setDcBoundary(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </label>
                <div className="md:col-span-2 flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveDemandCard}
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
                  >
                    保存需求卡细节
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-3 text-xs">
              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Agent 偏好与 A2A 限轮预算</span>
                  <button
                    type="button"
                    onClick={() => setShowNewAgent((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新建个人 Agent
                  </button>
                </div>
                {showNewAgent && (
                  <form
                    onSubmit={handleCreateAgent}
                    className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 space-y-2"
                  >
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        value={newUserName}
                        onChange={(e) => setNewUserName(e.target.value)}
                        placeholder="用户姓名"
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        required
                      />
                      <input
                        value={newAgentName}
                        onChange={(e) => setNewAgentName(e.target.value)}
                        placeholder="Agent 名称"
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        required
                      />
                      <input
                        value={newHeadline}
                        onChange={(e) => setNewHeadline(e.target.value)}
                        placeholder="研究领域标签"
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <textarea
                      value={newProblem}
                      onChange={(e) => setNewProblem(e.target.value)}
                      rows={2}
                      placeholder="当前要解决的核心问题..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      required
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowNewAgent(false)} className="px-2 py-1 text-slate-500">
                        取消
                      </button>
                      <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-white">
                        创建并切换
                      </button>
                    </div>
                  </form>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  <textarea
                    rows={2}
                    value={preferences}
                    onChange={(e) => setPreferences(e.target.value)}
                    placeholder="交流偏好"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                  />
                  <textarea
                    rows={2}
                    value={shareBoundary}
                    onChange={(e) => setShareBoundary(e.target.value)}
                    placeholder="对外授权边界"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 text-slate-600">
                      A2A 轮次
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={maxRounds}
                        onChange={(e) => setMaxRounds(Number(e.target.value))}
                        className="w-12 rounded border border-slate-300 px-1.5 py-0.5"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-slate-600">
                      预算($)
                      <input
                        type="number"
                        min={0.01}
                        max={1}
                        step={0.01}
                        value={maxBudget}
                        onChange={(e) => setMaxBudget(Number(e.target.value))}
                        className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={saving}
                    className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-700"
                  >
                    保存偏好
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Shield className="h-4 w-4 text-blue-600" />
                  授权开关
                </div>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>启用长期记忆</span>
                  <input
                    type="checkbox"
                    checked={Boolean(agent.long_term_memory_enabled)}
                    onChange={(e) => handleToggle("long_term_memory_enabled", e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>允许参与互补发现</span>
                  <input
                    type="checkbox"
                    checked={Boolean(agent.discovery_enabled)}
                    onChange={(e) => handleToggle("discovery_enabled", e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>允许限轮 A2A 预交流</span>
                  <input
                    type="checkbox"
                    checked={Boolean(agent.auto_prechat_enabled)}
                    onChange={(e) => handleToggle("auto_prechat_enabled", e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Skills & Knowledge Base */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Skills */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Wrench className="h-4 w-4 text-blue-600" />
              可调用 Skill（独立于简介自述）
            </div>
            <button
              type="button"
              onClick={() => setShowNewSkill((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              新增 Skill
            </button>
          </div>

          {showNewSkill && (
            <form onSubmit={handleCreateSkill} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
              <input
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Skill 名称"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
                required
              />
              <input
                value={sDesc}
                onChange={(e) => setSDesc(e.target.value)}
                placeholder="能力说明"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={sInput}
                  onChange={(e) => setSInput(e.target.value)}
                  placeholder="输入契约"
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                />
                <input
                  value={sOutput}
                  onChange={(e) => setSOutput(e.target.value)}
                  placeholder="输出契约"
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                />
              </div>
              <input
                value={sCond}
                onChange={(e) => setSCond(e.target.value)}
                placeholder="执行条件"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewSkill(false)} className="px-2 py-1 text-slate-500">
                  取消
                </button>
                <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-white">
                  保存
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {skills.map((s) => {
              const badge = VERIFY_BADGE[s.verification_level];
              return (
                <div key={s.id} className="rounded-lg border border-slate-200 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{s.name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-slate-600">{s.description}</p>
                  <div className="grid gap-1 rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-600">
                    <div>IN: {s.input_schema}</div>
                    <div>OUT: {s.output_schema}</div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>执行条件：{s.execution_condition}</span>
                    <div className="flex items-center gap-2">
                      <span>执行次数：{s.execution_count}</span>
                      <button
                        type="button"
                        disabled={runningSkillId === s.id}
                        onClick={() => handleRunSkillSandbox(s.id)}
                        className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                      >
                        {runningSkillId === s.id ? "执行中..." : "▶ 试运行 Skill"}
                      </button>
                    </div>
                  </div>
                  {skillTraces[s.id] && (
                    <div className="mt-1.5 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 font-mono text-[10px] text-emerald-950 space-y-1">
                      <div className="font-sans font-semibold text-emerald-800">
                        ✓ 沙箱调用成功（真实契约执行，非简介自述 · {skillTraces[s.id].executedAt.slice(11, 19)}）
                      </div>
                      <div className="break-all">INPUT: {JSON.stringify(skillTraces[s.id].input)}</div>
                      <div className="break-all">OUTPUT: {JSON.stringify(skillTraces[s.id].output)}</div>
                    </div>
                  )}
                </div>
              );
            })}
            {skills.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                尚未装载可调用 Skill。简介中声明的能力不会自动成为已验证 Skill。
              </div>
            )}
          </div>
        </div>

        {/* Knowledge Base + Zhihu CLI Import */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BookOpen className="h-4 w-4 text-blue-600" />
              原始知识库（回答“依据在哪里”）
            </div>
            <span className="text-[11px] text-slate-500">{knowledge.length} 份资料</span>
          </div>

          {/* Quick Import Recently Read Article (URL or .md/.txt file) */}
          <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sky-950">📖 导入刚读过的文章（粘贴链接抓取 / 上传 .md/.txt）</span>
              <label className="cursor-pointer rounded border border-sky-300 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-800 hover:bg-sky-50">
                上传 .md/.txt
                <input type="file" accept=".md,.txt,.markdown" onChange={handleUploadTextFile} className="hidden" />
              </label>
            </div>
            <div className="flex gap-2">
              <input
                value={articleUrl}
                onChange={(e) => setArticleUrl(e.target.value)}
                placeholder="粘贴刚读过的文章链接（https://...）自动抓取正文..."
                className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={importingUrl || !articleUrl.trim()}
                onClick={handleImportArticleUrl}
                className="rounded bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {importingUrl ? "抓取中..." : "抓取导入"}
              </button>
            </div>
            {urlError && <div className="text-[11px] text-rose-700">{urlError}</div>}
          </div>

          {/* Manual Import */}
          <form onSubmit={handleImportKnowledge} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
            <div className="font-medium text-slate-800">导入笔记/论文摘录（自动提取待确认记忆，不直接生效）</div>
            <input
              value={kTitle}
              onChange={(e) => setKTitle(e.target.value)}
              placeholder="资料标题"
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              required
            />
            <textarea
              rows={2}
              value={kContent}
              onChange={(e) => setKContent(e.target.value)}
              placeholder="粘贴研究笔记、论文摘要或方法边界..."
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              required
            />
            <div className="flex items-center justify-between">
              <select
                value={kVis}
                onChange={(e) => setKVis(e.target.value as "private" | "discoverable")}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value="private">默认仅自己可见（私有）</option>
                <option value="discoverable">允许作为公开资料依据</option>
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                导入并提取候选记忆
              </button>
            </div>
          </form>

          {/* Real Zhihu CLI Bridge */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-blue-900">知乎 CLI 真实知识检索与导入</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  zhihuCliAvailable ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                }`}
              >
                {zhihuCliAvailable ? "本机 zhihu-cli 就绪" : "未检测到 zhihu-cli"}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                value={zhihuQuery}
                onChange={(e) => setZhihuQuery(e.target.value)}
                placeholder="输入研究关键词调用知乎 CLI 检索..."
                className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={zhihuLoading || !zhihuCliAvailable}
                onClick={() => handleZhihuAction("search_zhihu")}
                className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                搜知乎
              </button>
              <button
                type="button"
                disabled={zhihuLoading || !zhihuCliAvailable}
                onClick={() => handleZhihuAction("me_favorites")}
                className="rounded border border-blue-300 bg-white px-2.5 py-1.5 font-medium text-blue-800 hover:bg-blue-50 disabled:opacity-50"
              >
                我的近期收藏
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2">
              <span className="text-[11px] text-indigo-950">
                将你的<strong>知乎创作 + 收藏/看过文章 + 问题画像</strong>通过本机 CLI 同步至知识库并提取待确认记忆：
              </span>
              <button
                type="button"
                disabled={syncingPersonal || !zhihuCliAvailable}
                onClick={handleSyncZhihuPersonalMemory}
                className="rounded-md bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {syncingPersonal ? "CLI 同步中..." : "🧠 一键同步我的知乎经验到记忆库"}
              </button>
            </div>
            {syncReport && (
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] space-y-1">
                <div className="font-semibold text-slate-900">
                  同步结果：导入 {syncReport.importedKnowledgeCount} 份资料，提取 {syncReport.extractedMemoryCount} 条待确认候选记忆
                </div>
                {syncReport.channels.map((c, idx) => (
                  <div key={idx} className={c.ok ? "text-emerald-700" : "text-rose-700"}>
                    • {c.channel}：{c.ok ? `成功获取 ${c.count} 条` : `失败（${c.error}）`}
                  </div>
                ))}
                <div className="text-[10px] text-slate-500">{syncReport.notice}</div>
              </div>
            )}
            {zhihuLoading && <div className="text-blue-700">正在通过本机 zhihu-cli 调用知乎开放平台...</div>}
            {zhihuError && (
              <div className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-800">
                真实调用失败（不静默回退）：{zhihuError}
              </div>
            )}
            {zhihuHits.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {zhihuHits.map((hit, idx) => (
                  <div key={idx} className="rounded border border-slate-200 bg-white p-2.5 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-slate-900">{hit.title}</span>
                      <button
                        type="button"
                        onClick={() => handleSaveZhihuHitToKnowledge(hit)}
                        className="shrink-0 rounded bg-slate-900 px-2 py-0.5 text-[11px] text-white hover:bg-slate-700"
                      >
                        导入知识库
                      </button>
                    </div>
                    <p className="line-clamp-2 text-[11px] text-slate-600">{hit.excerpt}</p>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>作者：{hit.author}</span>
                      {hit.url && (
                        <a
                          href={hit.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-blue-600 hover:underline"
                        >
                          原文 <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Existing Knowledge Items */}
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {knowledge.map((k) => (
              <div key={k.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{k.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      k.visibility === "private"
                        ? "bg-rose-50 text-rose-700"
                        : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {k.visibility === "private" ? "仅私有" : "公开可引用"}
                  </span>
                </div>
                <p className="line-clamp-2 text-slate-600">{k.content}</p>
                <div className="text-[10px] text-slate-400">
                  ID: {k.id} · 来源: {k.source_type}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
