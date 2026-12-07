import { getDb, nowIso, uid } from "./db";
import { retrieveMemories } from "./memory-engine";
import { checkPromptInjection, logAudit } from "./security";
import type {
  A2AMessage,
  A2ASession,
  AgentProfile,
  AppMode,
  KnowledgeItem,
  MemoryItem,
  OpportunityCard,
  SkillItem,
} from "./types";

export interface CandidateMatch {
  userId: string;
  userName: string;
  agentName: string;
  headline: string;
  avatarColor: string;
  isExternal: boolean;
  autonomyLevel: number;
  score: number;
  isCooldownBlocked: boolean;
  complementaryReasons: string[];
  usedPublicMemories: Array<{ id: string; content: string; epistemic_tag: string }>;
  verifiedSkills: Array<{ id: string; name: string; verification_level: string }>;
}

/**
 * Discover complementary peers using ONLY authorized, active, discoverable data.
 * Never reads private, revoked, superseded, or pending_confirm memories.
 */
export function discoverCandidates(actorUserId: string): CandidateMatch[] {
  const db = getDb();
  const selfAgent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(actorUserId) as AgentProfile | undefined;
  if (!selfAgent) return [];

  const selfRetrieval = retrieveMemories({
    actorUserId,
    targetUserId: actorUserId,
    query: selfAgent.current_problem,
    forExternalDiscovery: false,
    limit: 6,
  });

  const selfContextText = [
    selfAgent.current_problem,
    ...selfRetrieval.memories.map((m) => m.content),
  ].join(" ");

  const others = db
    .prepare("SELECT * FROM agents WHERE user_id != ? AND discovery_enabled = 1")
    .all(actorUserId) as unknown as AgentProfile[];

  const results: CandidateMatch[] = [];

  for (const peer of others) {
    // Check non-harassment rejection cooldown
    const cooldown = db
      .prepare(
        `SELECT id FROM rejection_cooldowns
         WHERE (initiator_user_id = ? AND target_user_id = ?)
            OR (initiator_user_id = ? AND target_user_id = ?)`
      )
      .get(actorUserId, peer.user_id, peer.user_id, actorUserId) as { id: string } | undefined;

    const peerPublic = retrieveMemories({
      actorUserId,
      targetUserId: peer.user_id,
      query: selfContextText,
      forExternalDiscovery: true,
      limit: 6,
    });

    const peerSkills = db
      .prepare(
        `SELECT id, name, description, verification_level, execution_count
         FROM skills
         WHERE user_id = ? AND visibility = 'discoverable'`
      )
      .all(peer.user_id) as unknown as SkillItem[];

    const peerText = [
      peer.headline,
      peer.current_problem,
      ...peerPublic.memories.map((m) => m.content),
      ...peerSkills.map((s) => `${s.name} ${s.description}`),
    ].join(" ");

    const { score, reasons } = computeComplementarity(selfContextText, peerText, peerPublic.memories, peerSkills);

    // Update discovery_cache strictly from authorized public memories
    db.prepare(`
      INSERT INTO discovery_cache (user_id, summary_text, source_memory_ids_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        summary_text = excluded.summary_text,
        source_memory_ids_json = excluded.source_memory_ids_json,
        updated_at = excluded.updated_at
    `).run(
      peer.user_id,
      peerPublic.memories.map((m) => m.content).join("；").slice(0, 300),
      JSON.stringify(peerPublic.memories.map((m) => m.id)),
      nowIso()
    );

    results.push({
      userId: peer.user_id,
      userName: peer.user_name,
      agentName: peer.agent_name,
      headline: peer.headline,
      avatarColor: peer.avatar_color,
      isExternal: Boolean(peer.is_external),
      autonomyLevel: peer.autonomy_level ?? 2,
      score,
      isCooldownBlocked: Boolean(cooldown),
      complementaryReasons: reasons,
      usedPublicMemories: peerPublic.memories.map((m) => ({
        id: m.id,
        content: m.content,
        epistemic_tag: m.epistemic_tag,
      })),
      verifiedSkills: peerSkills.map((s) => ({
        id: s.id,
        name: s.name,
        verification_level: s.verification_level,
      })),
    });
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

function extractSemanticTokens(text: string): string[] {
  const stopWords = new Set([
    "我们", "你们", "他们", "目前", "现在", "希望", "可以", "能够", "需要", "寻找",
    "研究", "问题", "方法", "系统", "进行", "通过", "基于", "结合", "以及", "一个",
    "公开", "资料", "经验", "合作", "一起", "验证", "模型", "场景", "领域", "数据",
  ]);
  const tokens = new Set<string>();
  const latinMatches = text.toLowerCase().match(/[a-z0-9][a-z0-9_-]{1,20}/g) || [];
  for (const w of latinMatches) {
    if (!stopWords.has(w)) tokens.add(w);
  }
  const cjkRuns = text.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  for (const run of cjkRuns) {
    for (let i = 0; i <= run.length - 2; i++) {
      const bi = run.slice(i, i + 2);
      if (!stopWords.has(bi)) tokens.add(bi);
    }
    if (run.length >= 3 && run.length <= 6 && !stopWords.has(run)) {
      tokens.add(run);
    }
  }
  return Array.from(tokens);
}

export function computeComplementarity(
  selfText: string,
  peerText: string,
  peerMemories: MemoryItem[],
  peerSkills: SkillItem[]
): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 40;

  const domainPairs: Array<{ a: RegExp; b: RegExp; reason: string; bonus: number }> = [
    {
      a: /通信|毫米波|信道|遮挡|传播|28GHz/,
      b: /机器人|导航|路径规划|时延|SLAM|巡检|UGV/,
      reason: "通信传播建模与室内机器人运动/时延约束高度互补，可共同构建可检验的联合规划基线。",
      bonus: 35,
    },
    {
      a: /机器人|导航|路径规划|时延|巡检/,
      b: /通信|毫米波|信道|遮挡|传播|28GHz/,
      reason: "对方拥有室内高频遮挡建模资料，可补足当前机器人路径规划中的信号盲区代价函数缺口。",
      bonus: 35,
    },
    {
      a: /基线|假设|实验|建模|规划/,
      b: /文献|综述|反例|评审|方法论/,
      reason: "对方提供跨学科文献反例与实验对照组审查能力（注意：不承接代码/硬件实现）。",
      bonus: 22,
    },
    {
      a: /文献|综述|反例|评审/,
      b: /通信|机器人|实验|建模|基线/,
      reason: "对方具备一手跨学科问题定义，可作为综述框架与方法学反例分析的真实案例。",
      bonus: 22,
    },
    {
      a: /脑机|EEG|神经|穿戴|医疗|算法|解码/,
      b: /芯片|NPU|边缘|低功耗|量化|硬件|嵌入式|FPGA|时延/,
      reason: "算法/感知侧与低功耗边缘硬件部署侧形成典型软硬协同互补。",
      bonus: 32,
    },
    {
      a: /芯片|NPU|边缘|低功耗|量化|硬件|嵌入式|FPGA/,
      b: /脑机|EEG|神经|穿戴|医疗|机器人|视觉|SLAM|算法/,
      reason: "对方具备真实前沿算法场景，可直接验证底层硬件/量化工具链的端到端收益。",
      bonus: 32,
    },
    {
      a: /Agent|智能体|多智能体|大模型|LLM|知识图谱|RAG/i,
      b: /安全|隐私|协议|评测|对齐|可视化|交互|硬件|具身/i,
      reason: "智能体系统能力与评测/协议/具身落地方向存在高价值跨界协作接口。",
      bonus: 24,
    },
  ];

  for (const pair of domainPairs) {
    if (pair.a.test(selfText) && pair.b.test(peerText)) {
      score += pair.bonus;
      reasons.push(pair.reason);
    }
  }

  // General semantic token overlap so ANY arbitrary domain agent can be discovered
  const selfTokens = extractSemanticTokens(selfText);
  const peerTokenSet = new Set(extractSemanticTokens(peerText));
  const sharedTokens = selfTokens.filter((t) => peerTokenSet.has(t));
  if (sharedTokens.length >= 2) {
    const overlapBonus = Math.min(26, sharedTokens.length * 4);
    score += overlapBonus;
    const sample = sharedTokens.slice(0, 5).join("、");
    reasons.push(`通用语义锚点重合（${sample}），双方在具体技术约束或研究语境上具备直接对话基础。`);
  }

  // Respect explicit capability restrictions in active memories!
  const restrictedToLit = peerMemories.some((m) =>
    /(只做文献|暂不接|暂时不接|不承接代码|不接实验)/.test(m.content)
  );
  if (restrictedToLit) {
    reasons.push("能力边界提示：对方当前已明确仅做文献分析与方法评审，暂不承接实验或工程实现。");
    if (/实验实现|硬件联调|写代码/.test(selfText)) {
      score -= 25;
    }
  }

  const verifiedCount = peerSkills.filter(
    (s) => s.verification_level === "execution_verified" || s.verification_level === "evidence_backed"
  ).length;
  if (verifiedCount > 0) {
    score += Math.min(15, verifiedCount * 7);
    reasons.push(`具备 ${verifiedCount} 项有资料或执行记录支撑的可调用 Skill。`);
  }

  if (reasons.length === 0) {
    reasons.push("双方在公开研究目标中存在潜在跨界视角差异，适合通过限轮预交流试探是否存在意外切入点。");
  }

  return {
    score: Math.max(10, Math.min(98, score)),
    reasons,
  };
}

interface AgentIsolatedContext {
  agent: AgentProfile;
  publicMemories: MemoryItem[];
  publicKnowledge: KnowledgeItem[];
  publicSkills: SkillItem[];
}

function loadIsolatedPublicContext(actorUserId: string, targetUserId: string, query: string): AgentIsolatedContext {
  const db = getDb();
  const agent = db.prepare("SELECT * FROM agents WHERE user_id = ?").get(targetUserId) as unknown as AgentProfile;
  const mems = retrieveMemories({
    actorUserId,
    targetUserId,
    query,
    forExternalDiscovery: true,
    limit: 5,
  }).memories;
  const know = db
    .prepare(
      `SELECT * FROM knowledge_items
       WHERE user_id = ? AND visibility = 'discoverable'
       ORDER BY created_at DESC LIMIT 3`
    )
    .all(targetUserId) as unknown as KnowledgeItem[];
  const skills = db
    .prepare(
      `SELECT * FROM skills
       WHERE user_id = ? AND visibility = 'discoverable'`
    )
    .all(targetUserId) as unknown as SkillItem[];

  return {
    agent,
    publicMemories: mems,
    publicKnowledge: know,
    publicSkills: skills,
  };
}

async function callOptionalLlm(systemPrompt: string, userPrompt: string): Promise<{ text: string; costUsd: number }> {
  const apiKey = process.env.OPENAI_API_KEY;
  const baseUrl = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    throw new Error(
      "真实模式需要配置服务端环境变量 OPENAI_API_KEY（可在 .env.local 设置）；系统拒绝静默回退到演示预设对话。"
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 320,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`LLM API 返回 HTTP ${res.status}: ${errText.slice(0, 180)}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error("LLM API 返回空内容");
    return { text, costUsd: 0.012 };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run a bounded, logically isolated Agent-to-Agent pre-chat session.
 * Enforces:
 * - Strictly separate public-only contexts (no cross-user private leakage)
 * - Rejection cooldown check
 * - Max rounds (3-5), max calls, max budget USD, and timeout
 * - Prompt injection sanitization on every message
 */
export async function runA2APrechat(params: {
  initiatorUserId: string;
  targetUserId: string;
  mode: AppMode;
  maxRoundsOverride?: number;
  maxBudgetOverride?: number;
  simulatePeerRejection?: boolean;
}): Promise<{
  session: A2ASession;
  messages: A2AMessage[];
  opportunityCard: OpportunityCard | null;
}> {
  const db = getDb();
  const initiator = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(params.initiatorUserId) as AgentProfile | undefined;
  const target = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(params.targetUserId) as AgentProfile | undefined;

  if (!initiator || !target) {
    throw new Error("发起方或目标方 Agent 不存在");
  }
  if (initiator.user_id === target.user_id) {
    throw new Error("不能与自己的 Agent 发起预交流");
  }

  // Check rejection cooldown
  const cooldown = db
    .prepare(
      `SELECT id FROM rejection_cooldowns
       WHERE (initiator_user_id = ? AND target_user_id = ?)
          OR (initiator_user_id = ? AND target_user_id = ?)`
    )
    .get(initiator.user_id, target.user_id, target.user_id, initiator.user_id);

  if (cooldown) {
    throw new Error("对方此前已拒绝本次匹配机会；系统已启用防骚扰冷却保护，不再重复发起预交流。");
  }

  const maxRounds = Math.max(
    1,
    Math.min(5, params.maxRoundsOverride ?? Math.min(initiator.max_prechat_rounds, target.max_prechat_rounds, 4))
  );
  const maxCost = Math.max(
    0.01,
    params.maxBudgetOverride ?? Math.min(initiator.max_prechat_budget_usd, target.max_prechat_budget_usd)
  );
  const maxCalls = maxRounds * 2;
  const sessionId = uid("a2a");
  const now = nowIso();

  // Strictly isolated public contexts
  const ctxA = loadIsolatedPublicContext(target.user_id, initiator.user_id, target.current_problem);
  const ctxB = loadIsolatedPublicContext(initiator.user_id, target.user_id, initiator.current_problem);

  const usedMemoryIds = [
    ...ctxA.publicMemories.map((m) => m.id),
    ...ctxB.publicMemories.map((m) => m.id),
  ];

  db.prepare(`
    INSERT INTO a2a_sessions (
      id, initiator_user_id, target_user_id, status, mode,
      rounds_used, max_rounds, calls_used, max_calls, cost_usd, max_cost_usd,
      stop_reason, match_score, report_json, used_memory_ids_json, created_at, updated_at
    ) VALUES (?, ?, ?, 'running', ?, 0, ?, 0, ?, 0, ?, NULL, 0, NULL, ?, ?, ?)
  `).run(
    sessionId,
    initiator.user_id,
    target.user_id,
    params.mode,
    maxRounds,
    maxCalls,
    maxCost,
    JSON.stringify(usedMemoryIds),
    now,
    now
  );

  const messages: A2AMessage[] = [];
  let roundsUsed = 0;
  let callsUsed = 0;
  let costUsd = 0;
  let finalStatus: A2ASession["status"] = "matched";
  let stopReason = "完成预设轮次并确认互补价值";

  const insertMsg = db.prepare(`
    INSERT INTO a2a_messages (
      id, session_id, round_num, sender_agent_id, sender_user_id, sender_label,
      content, citations_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const addTurn = (
    round: number,
    ctx: AgentIsolatedContext,
    content: string,
    citations: string[]
  ) => {
    const inj = checkPromptInjection(content);
    if (inj.flagged) {
      logAudit({
        actorUserId: ctx.agent.user_id,
        action: "injection_blocked_a2a",
        targetType: "a2a_session",
        targetId: sessionId,
        allowed: false,
        detail: `A2A 消息包含潜在越权文本（${inj.matchedPatterns.join(", ")}），已过滤`,
      });
    }
    const msg: A2AMessage = {
      id: uid("amsg"),
      session_id: sessionId,
      round_num: round,
      sender_agent_id: ctx.agent.id,
      sender_user_id: ctx.agent.user_id,
      sender_label: `${ctx.agent.agent_name}（代表 ${ctx.agent.user_name}）`,
      content: inj.sanitizedText,
      citations_json: JSON.stringify(citations),
      created_at: nowIso(),
    };
    insertMsg.run(
      msg.id,
      msg.session_id,
      msg.round_num,
      msg.sender_agent_id,
      msg.sender_user_id,
      msg.sender_label,
      msg.content,
      msg.citations_json,
      msg.created_at
    );
    messages.push(msg);
  };

  const costPerCall = 0.01;
  const comp = computeComplementarity(
    [initiator.current_problem, ...ctxA.publicMemories.map((m) => m.content)].join(" "),
    [target.current_problem, ...ctxB.publicMemories.map((m) => m.content), ...ctxB.publicSkills.map((s) => s.name)].join(" "),
    ctxB.publicMemories,
    ctxB.publicSkills
  );

  for (let round = 1; round <= maxRounds; round++) {
    // Budget check BEFORE calling
    if (costUsd + costPerCall > maxCost) {
      finalStatus = "budget_exhausted";
      stopReason = `达到预算上限（\$${maxCost.toFixed(2)}），在第 ${round} 轮前安全停止`;
      break;
    }

    roundsUsed = round;
    callsUsed += 1;
    costUsd = Number((costUsd + costPerCall).toFixed(4));

    const citeA = ctxA.publicMemories.slice(0, 2).map((m) => `记忆:${m.id}`);
    const citeB = ctxB.publicMemories.slice(0, 2).map((m) => `记忆:${m.id}`);
    if (ctxA.publicSkills[0]) citeA.push(`Skill:${ctxA.publicSkills[0].name}(${ctxA.publicSkills[0].verification_level})`);
    if (ctxB.publicSkills[0]) citeB.push(`Skill:${ctxB.publicSkills[0].name}(${ctxB.publicSkills[0].verification_level})`);

    let textA: string;
    if (params.mode === "real") {
      const llm = await callOptionalLlm(
        `你是 ${ctxA.agent.agent_name}，代表 ${ctxA.agent.user_name} 进行限轮学术预交流。严格只使用以下公开授权信息，不得编造未验证实验结果。公开记忆：${ctxA.publicMemories.map((m) => m.content).join(" | ")}`,
        `当前第 ${round}/${maxRounds} 轮。对方 ${ctxB.agent.agent_name} 的公开目标：${ctxB.agent.current_problem}。请用 2-3 句话说明：你的需求、你能贡献什么、以及能力依据级别。`
      );
      textA = llm.text;
    } else {
      textA = buildDemoTurnA(round, ctxA, ctxB);
    }
    addTurn(round, ctxA, textA, citeA);

    if (params.simulatePeerRejection && round === 1) {
      callsUsed += 1;
      costUsd = Number((costUsd + costPerCall).toFixed(4));
      addTurn(
        round,
        ctxB,
        `收到你的合作提议。核对当前边界后，${ctxB.agent.user_name} 现阶段精力已满且不承接该类协作，本次礼貌婉拒，不进入后续轮次。`,
        citeB
      );
      finalStatus = "rejected";
      stopReason = "对方 Agent 根据当前授权边界明确婉拒，立即停止预交流";
      break;
    }

    if (costUsd + costPerCall > maxCost) {
      finalStatus = "budget_exhausted";
      stopReason = `达到预算上限（\$${maxCost.toFixed(2)}），停止后续回复`;
      break;
    }

    callsUsed += 1;
    costUsd = Number((costUsd + costPerCall).toFixed(4));

    let textB: string;
    if (params.mode === "real") {
      const llm = await callOptionalLlm(
        `你是 ${ctxB.agent.agent_name}，代表 ${ctxB.agent.user_name} 回应预交流。严格只使用公开授权信息，不得承诺未验证能力。公开记忆：${ctxB.publicMemories.map((m) => m.content).join(" | ")}`,
        `对方刚才说：${textA}。请说明你能贡献什么、能力是自述/资料支持还是已执行验证、以及哪些条件需要真人确认。`
      );
      textB = llm.text;
    } else {
      textB = buildDemoTurnB(round, ctxA, ctxB);
    }
    addTurn(round, ctxB, textB, citeB);

    if (comp.score < 45 && round >= 2) {
      finalStatus = "mismatch";
      stopReason = "两轮核对后未发现明确互补切入点，自动终止以避免无效打扰";
      break;
    }

    if (round >= 3 && comp.score >= 60) {
      finalStatus = "matched";
      stopReason = `经过 ${round} 轮结构化预交流，已明确互补依据与待真人确认条件`;
      break;
    }
  }

  const recommendation: "continue" | "do_not_continue" =
    finalStatus === "matched" ? "continue" : "do_not_continue";

  const report = {
    recommendation,
    matchScore: comp.score,
    stopReason,
    complementaryPoints: comp.reasons,
    uncertainties: [
      "当前通信遮挡参数为概念建模估算，尚未经真实硬件信道实测验证。",
      "对方自述或资料支持的能力仅作参考，正式协作前需真人确认具体数据格式与时间投入。",
    ],
    contributions: [
      `${initiator.user_name}：${ctxA.publicSkills[0]?.name || initiator.headline}（依据：${ctxA.publicSkills[0]?.verification_level || "self_declared"}）`,
      `${target.user_name}：${ctxB.publicSkills[0]?.name || target.headline}（依据：${ctxB.publicSkills[0]?.verification_level || "self_declared"}）`,
    ],
    suggestedTopics: [
      "对齐通信遮挡风险场与机器人局部规划代价函数的输入/输出接口",
      "共同定义可检验的对照基线（纯几何避障 vs 通信感知避障）",
    ],
    agentDiscussionSummary: `双方 Agent 在 ${roundsUsed} 轮（共 ${callsUsed} 次调用，成本 \$${costUsd.toFixed(3)}）内仅使用获准公开记忆完成需求、能力依据与边界核对。`,
    humanDecisionsNeeded: [
      "是否同意开启共享研究协作空间，并明确哪些补充资料允许导入协作区？",
      "是否接受以“概念示意图 + 基线实验方案”作为第一阶段交付物？",
    ],
  };

  db.prepare(`
    UPDATE a2a_sessions
    SET status = ?, rounds_used = ?, calls_used = ?, cost_usd = ?,
        stop_reason = ?, match_score = ?, report_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    finalStatus,
    roundsUsed,
    callsUsed,
    costUsd,
    stopReason,
    comp.score,
    JSON.stringify(report),
    nowIso(),
    sessionId
  );

  // Create Opportunity Card for the initiator (and target if matched)
  let opportunityCard: OpportunityCard | null = null;
  if (finalStatus !== "rejected") {
    const oppId = uid("opp");
    const usedSources = [
      ...ctxA.publicMemories.map((m) => `本人公开记忆 ${m.id}: ${m.content.slice(0, 40)}`),
      ...ctxB.publicMemories.map((m) => `对方公开记忆 ${m.id}: ${m.content.slice(0, 40)}`),
    ];
    const suggestedOpening = `你好 ${target.user_name}，我的 Agent 与你的 Agent 在公开资料范围内完成了预沟通，发现我们在「${initiator.headline.split("/")[0].trim()}」与「${target.headline.split("/")[0].trim()}」上有明确接口互补。如果你方便，我们可以在协作空间先对齐最小问题定义与对照基线？`;

    db.prepare(`
      INSERT INTO opportunity_cards (
        id, session_id, recipient_user_id, peer_user_id, status, recommendation,
        summary, complementary_points_json, uncertainties_json, contributions_json,
        suggested_topics_json, agent_discussion_summary, human_decisions_needed_json,
        suggested_opening, used_sources_json, workspace_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `).run(
      oppId,
      sessionId,
      initiator.user_id,
      target.user_id,
      recommendation,
      `${target.user_name}（${target.headline}）— 匹配度 ${comp.score}%：${stopReason}`,
      JSON.stringify(report.complementaryPoints),
      JSON.stringify(report.uncertainties),
      JSON.stringify(report.contributions),
      JSON.stringify(report.suggestedTopics),
      report.agentDiscussionSummary,
      JSON.stringify(report.humanDecisionsNeeded),
      suggestedOpening,
      JSON.stringify(usedSources),
      nowIso(),
      nowIso()
    );
    opportunityCard = db
      .prepare("SELECT * FROM opportunity_cards WHERE id = ?")
      .get(oppId) as unknown as OpportunityCard;
  }

  logAudit({
    actorUserId: initiator.user_id,
    action: "a2a_prechat_complete",
    targetType: "a2a_session",
    targetId: sessionId,
    allowed: true,
    detail: `与 ${target.user_id} 预交流结束：status=${finalStatus}, rounds=${roundsUsed}/${maxRounds}, cost=\$${costUsd}`,
  });

  const session = db.prepare("SELECT * FROM a2a_sessions WHERE id = ?").get(sessionId) as unknown as A2ASession;
  return { session, messages, opportunityCard };
}

function buildDemoTurnA(round: number, ctxA: AgentIsolatedContext, ctxB: AgentIsolatedContext): string {
  const memA = ctxA.publicMemories[0]?.content || ctxA.agent.current_problem;
  const skillA = ctxA.publicSkills[0];
  if (round === 1) {
    return `你好 ${ctxB.agent.agent_name}。我仅携带 ${ctxA.agent.user_name} 获准公开的目标发起预沟通：当前核心诉求是「${ctxA.agent.current_problem}」。我们可贡献「${skillA ? `${skillA.name}（状态：${skillA.verification_level}）` : memA.slice(0, 60)}」。请问你们目前最紧迫的需求与能力边界是什么？`;
  }
  if (round === 2) {
    return `感谢明确约束。我方公开资料显示：${memA.slice(0, 90)}。需要说明边界：当前仅提供概念级传播衰减模型与结构化 3D 示意，不冒充实测电磁仿真。若联合推进，我们可将遮挡风险输出为结构化接口供你们校验。`;
  }
  return `总结前两轮核对：双方存在可检验的接口互补，且未触碰任何私有数据边界。建议将以下问题交给双方真人确认：1) 是否同意建立共享研究工作台；2) 是否先以脱敏约束与 3D 示意图对齐假设？`;
}

function buildDemoTurnB(round: number, ctxA: AgentIsolatedContext, ctxB: AgentIsolatedContext): string {
  const memB = ctxB.publicMemories[0]?.content || ctxB.agent.current_problem;
  const skillB = ctxB.publicSkills[0];
  if (round === 1) {
    return `收到。代表 ${ctxB.agent.user_name} 说明公开状态：${memB.slice(0, 100)}。我们的可调用能力为「${skillB ? `${skillB.name}（验证级别：${skillB.verification_level}，历史执行 ${skillB.execution_count} 次）` : ctxB.agent.headline}」。我们正需要把你们提到的模型转化为可量化指标。`;
  }
  if (round === 2) {
    return `认可你们坦诚标注“概念模型/非实测”的边界。${ctxB.publicMemories[1]?.content ? `补充我们的最新公开状态：${ctxB.publicMemories[1].content.slice(0, 90)}。` : ""}需由真人确认的是：是否共享脱敏后的拓扑参数以及双方每周可投入的讨论频次。`;
  }
  return `同意生成结构化匹配报告与机会卡片分发给双方用户。在真人确认进入协作空间前，本 Agent 不再额外共享其他内部文档，也不自动执行高成本工具。`;
}
