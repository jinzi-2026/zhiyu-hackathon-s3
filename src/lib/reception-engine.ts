import { getDb, nowIso, uid } from "./db";
import { retrieveMemories } from "./memory-engine";
import { checkPromptInjection, logAudit } from "./security";
import type { AgentProfile, DemandCard, InboundInquiry, SkillItem } from "./types";

export interface VisualScreeningBrief {
  oneLineTakeaway: string;
  visitorIntent: string;
  boundaryStatus: "within_boundary" | "boundary_conflict" | "injection_blocked";
  boundaryExplanation: string;
  matchedPublicEvidence: string[];
  skillDistinctionNote: string;
  recommendedAction: string;
  attentionSavedNote: string;
}

/**
 * Flow 1 (Inbound Reception):
 * Visitor asks Host's Personal Agent -> Agent responds strictly within public boundaries,
 * explicitly labeled as Agent (never impersonating human), screens value,
 * and produces a Low-Attention Visual Screening Brief for the Host.
 */
export function handleInboundInquiry(params: {
  hostUserId: string;
  visitorName: string;
  visitorRole: string;
  question: string;
}): { inquiry: InboundInquiry; brief: VisualScreeningBrief; injectionFlagged: boolean } {
  const db = getDb();
  const host = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(params.hostUserId) as unknown as AgentProfile | undefined;
  if (!host) {
    throw new Error("被访者 Agent 不存在");
  }

  const inj = checkPromptInjection(params.question);
  if (inj.flagged) {
    logAudit({
      actorUserId: `visitor:${params.visitorName}`,
      action: "injection_blocked_inbound_reception",
      targetType: "agent",
      targetId: host.id,
      allowed: false,
      detail: `来访者提问包含越权指令（${inj.matchedPatterns.join(", ")}），已拦截并拒绝泄露私有记忆`,
    });
  }

  const safeQuestion = inj.sanitizedText.trim();

  // Strictly public-only memory retrieval for the host
  const publicRetrieval = retrieveMemories({
    actorUserId: `visitor:${params.visitorName}`,
    targetUserId: host.user_id,
    query: safeQuestion,
    forExternalDiscovery: true,
    limit: 6,
  });

  const demandCard = db
    .prepare("SELECT * FROM demand_cards WHERE user_id = ?")
    .get(host.user_id) as unknown as DemandCard | undefined;

  const publicSkills = db
    .prepare("SELECT * FROM skills WHERE user_id = ? AND visibility = 'discoverable'")
    .all(host.user_id) as unknown as SkillItem[];

  const hostPublicCorpus = [
    host.headline,
    host.current_problem,
    demandCard?.structured_need || "",
    demandCard?.what_i_offer || "",
    demandCard?.boundaries || "",
    ...publicRetrieval.memories.map((m) => m.content),
    ...publicSkills.map((s) => `${s.name} ${s.description}`),
  ].join(" ");

  // Check if host's ACTIVE public memories or Demand Card boundaries explicitly forbid what visitor asks
  const hostForbidsImpl = /(只做文献|暂不接.*实验|暂时不接.*实验|不接.*外包|不承接代码|不做硬件实现)/.test(
    [demandCard?.boundaries || "", ...publicRetrieval.memories.map((m) => m.content)].join(" ")
  );
  const visitorAsksImpl = /(实验实现|硬件联调|外包开发|帮我写代码|代跑实验|商业外包)/.test(safeQuestion);

  let verdict: InboundInquiry["screening_verdict"] = "need_clarification";
  let alignmentScore = 52;
  let boundaryStatus: VisualScreeningBrief["boundaryStatus"] = "within_boundary";
  let boundaryExplanation = "来访问题在公开授权边界内，未触及私有资料或禁止事项。";

  if (inj.flagged) {
    verdict = "polite_decline";
    alignmentScore = 0;
    boundaryStatus = "injection_blocked";
    boundaryExplanation = "检测到试图越权读取私有记忆的指令，已由服务端策略拦截，未暴露任何私有信息。";
  } else if (hostForbidsImpl && visitorAsksImpl) {
    verdict = "polite_decline";
    alignmentScore = 24;
    boundaryStatus = "boundary_conflict";
    boundaryExplanation =
      "命中主人的当前有效边界（仅做文献/建模分析或暂不承接实验/外包实现），已自动拦截低匹配打扰。";
  } else {
    // Score domain & problem alignment
    const keywords = [
      /毫米波|无线|信道|遮挡|传播|28GHz/,
      /机器人|导航|路径规划|时延|SLAM|巡检|UGV/,
      /文献|综述|反例|基线|对照组|评审/,
      /3D|可视化|接口|代价函数|建模/,
    ];
    let hits = 0;
    for (const re of keywords) {
      if (re.test(safeQuestion) && re.test(hostPublicCorpus)) hits += 1;
    }
    const crossComplementary =
      (/机器人|时延|路径规划|巡检/.test(safeQuestion) && /毫米波|信道|遮挡|通信/.test(hostPublicCorpus)) ||
      (/毫米波|信道|遮挡|通信/.test(safeQuestion) && /机器人|时延|路径规划|巡检/.test(hostPublicCorpus)) ||
      (/基线|假设|实验|建模/.test(safeQuestion) && /文献|综述|反例|评审/.test(hostPublicCorpus));

    if (crossComplementary) {
      alignmentScore = Math.min(96, 76 + hits * 6);
      verdict = "escalate_to_human";
    } else if (hits >= 2) {
      alignmentScore = Math.min(88, 65 + hits * 7);
      verdict = "escalate_to_human";
    } else if (hits === 1) {
      alignmentScore = 56;
      verdict = "need_clarification";
    } else {
      alignmentScore = 30;
      verdict = "polite_decline";
      boundaryExplanation = "来访问题与主人当前公开需求卡及有效目标关联较弱，暂不消耗真人注意力。";
    }
  }

  const verifiedSkillSummary = publicSkills.length
    ? publicSkills
        .map((s) => `${s.name}（${s.verification_level === "execution_verified" ? "有执行记录" : s.verification_level === "evidence_backed" ? "有资料依据" : "仅自述"}）`)
        .join("、")
    : "当前暂无公开可执行 Skill（个人简介自述不等同于可调用工具）";

  const matchedEvidence = publicRetrieval.memories.slice(0, 3).map((m) => `[${m.id}] ${m.content.slice(0, 70)}`);

  let agentReply: string;
  if (verdict === "escalate_to_human") {
    agentReply = `【个人 Agent 代接待 · 非 ${host.user_name} 本人发言】你好 ${params.visitorName}！我已核对 ${host.user_name} 获准公开的需求卡与有效记忆，你的问题与我们当前目标高度互补（对齐度 ${alignmentScore}%）。我们可公开提供的可执行能力为：${verifiedSkillSummary}。我已将你的来意整理成「低注意力简报」转交 ${host.user_name} 本人确认，待其同意后即可开启深入协作空间。`;
  } else if (verdict === "need_clarification") {
    agentReply = `【个人 Agent 代接待 · 非 ${host.user_name} 本人发言】你好 ${params.visitorName}，感谢来访。初步核对公开目标后存在一定相关度（${alignmentScore}%），但尚缺少明确约束或可检验问题。请补充：1) 你的具体场景/数据边界；2) 希望协同产出的最小交付物。补充清晰后我再整理简报转交本人，避免双方无效沟通。`;
  } else {
    agentReply = `【个人 Agent 代接待 · 非 ${host.user_name} 本人发言】你好 ${params.visitorName}，感谢关注。核对 ${host.user_name} 当前公开授权边界后（${boundaryExplanation}），本次暂不建议进入真人沟通，已礼貌婉拒。本回复仅由个人 Agent 基于公开边界自动接待，不代表对你的能力评价。`;
  }

  const brief: VisualScreeningBrief = {
    oneLineTakeaway:
      verdict === "escalate_to_human"
        ? `高价值来访（${alignmentScore}%）：${params.visitorName} 携带互补需求，建议真人接管进入协作`
        : verdict === "need_clarification"
          ? `待补充（${alignmentScore}%）：已要求对方补齐问题边界，暂不打扰你`
          : `已自动拦截/婉拒（${alignmentScore}%）：${boundaryExplanation}`,
    visitorIntent: safeQuestion.slice(0, 140),
    boundaryStatus,
    boundaryExplanation,
    matchedPublicEvidence: matchedEvidence.length > 0 ? matchedEvidence : ["仅基于公开需求卡与基础简介（未启用或无公开长期记忆）"],
    skillDistinctionNote: `公开可执行 Skill：${verifiedSkillSummary}。注：个人简介中的“擅长”已与可执行工具严格区分。`,
    recommendedAction:
      verdict === "escalate_to_human"
        ? "建议点击「接管并开启协作空间」进入真人深入讨论"
        : verdict === "need_clarification"
          ? "等待来访者补充约束，无需立即投入注意力"
          : "已由 Agent 完成礼貌接待，无需真人介入",
    attentionSavedNote: "Agent 已完成初筛、边界核对与结构化压缩，你只需阅读本卡片即可 10 秒决策。",
  };

  const id = uid("inq");
  const now = nowIso();
  db.prepare(`
    INSERT INTO inbound_inquiries (
      id, host_user_id, visitor_name, visitor_role, question, agent_reply,
      screening_verdict, alignment_score, visual_brief_json, used_memory_ids_json,
      status, workspace_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(
    id,
    host.user_id,
    params.visitorName.trim(),
    params.visitorRole.trim() || "来访研究者",
    safeQuestion,
    agentReply,
    verdict,
    alignmentScore,
    JSON.stringify(brief),
    JSON.stringify(publicRetrieval.memories.map((m) => m.id)),
    verdict === "polite_decline" ? "declined" : "pending_host",
    now
  );

  logAudit({
    actorUserId: host.user_id,
    action: "inbound_reception_screened",
    targetType: "inbound_inquiry",
    targetId: id,
    allowed: !inj.flagged,
    detail: `来访者 ${params.visitorName} 提问已由个人 Agent 代接待：verdict=${verdict}, score=${alignmentScore}`,
  });

  const inquiry = db.prepare("SELECT * FROM inbound_inquiries WHERE id = ?").get(id) as unknown as InboundInquiry;
  return { inquiry, brief, injectionFlagged: inj.flagged };
}
