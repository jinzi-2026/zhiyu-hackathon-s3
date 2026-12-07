import { getDb, nowIso, uid } from "./db";
import { discoverCandidates, runA2APrechat } from "./a2a-engine";
import { retrieveMemories } from "./memory-engine";
import { logAudit } from "./security";
import type {
  AgentProfile,
  AppMode,
  AutonomyLevel,
  CognitionBrief,
  DemandCard,
  ExploreStyle,
  KnowledgeItem,
  PatrolRun,
  PatrolStep,
  SkillItem,
} from "./types";

function extractKeywordsFromCorpus(text: string): string[] {
  const candidates: string[] = [];
  const patterns = [
    /28GHz|毫米波|无线通信|信道建模|遮挡衰减|反射径/g,
    /机器人|路径规划|SLAM|UGV|巡检|控制时延|运动学/g,
    /文献综述|反例|方法学|对照组|基线/g,
    /脑机接口|EEG|边缘芯片|NPU|低功耗|量化/g,
    /具身智能|多智能体|Agent|A2A|知识图谱|3D可视化/gi,
    /硬件|传感器|射频|医疗|开源|算法|架构/g,
  ];
  for (const re of patterns) {
    const matches = text.match(re);
    if (matches) candidates.push(...matches);
  }
  // Fallback: extract meaningful 2-4 char Chinese segments if few matched
  if (candidates.length < 4) {
    const segs = text.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
    const skip = new Set(["我们", "目前", "希望", "可以", "能够", "需要", "寻找", "当前", "主要", "研究", "问题"]);
    for (const s of segs) {
      if (!skip.has(s)) candidates.push(s);
      if (candidates.length >= 8) break;
    }
  }
  return Array.from(new Set(candidates)).slice(0, 8);
}

/**
 * Synthesizes how the Personal Agent understands its own owner before going out to scout.
 * Crucially:
 * - Uses owner's internal active memories to understand *what to look for* (targeting),
 * - Strictly distinguishes what is *discoverable* (safe to share externally) vs private redlines.
 */
export function buildCognitionBrief(userId: string): CognitionBrief {
  const db = getDb();
  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;
  if (!agent) {
    throw new Error("个人 Agent 不存在");
  }

  const demand = db
    .prepare("SELECT * FROM demand_cards WHERE user_id = ?")
    .get(userId) as unknown as DemandCard | undefined;

  const internalMems = retrieveMemories({
    actorUserId: userId,
    targetUserId: userId,
    query: demand?.raw_problem || agent.current_problem,
    forExternalDiscovery: false,
    limit: 8,
  }).memories;

  const discoverableMems = retrieveMemories({
    actorUserId: "self_patrol_preview",
    targetUserId: userId,
    query: demand?.raw_problem || agent.current_problem,
    forExternalDiscovery: true,
    limit: 6,
  }).memories;

  const skills = db
    .prepare("SELECT * FROM skills WHERE user_id = ? ORDER BY execution_count DESC LIMIT 5")
    .all(userId) as unknown as SkillItem[];

  const knowledge = db
    .prepare("SELECT * FROM knowledge_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 4")
    .all(userId) as unknown as KnowledgeItem[];

  const myStrengths: string[] = [];
  if (demand?.what_i_offer) {
    myStrengths.push(demand.what_i_offer);
  }
  for (const s of skills.slice(0, 2)) {
    myStrengths.push(`可执行 Skill「${s.name}」（${s.verification_level}）`);
  }
  if (knowledge[0]) {
    myStrengths.push(`已沉淀资料《${knowledge[0].title}》`);
  }
  if (myStrengths.length === 0) {
    myStrengths.push(agent.headline);
  }

  const missingComplements: string[] = [];
  if (demand?.structured_need) {
    missingComplements.push(demand.structured_need);
  } else {
    missingComplements.push(`围绕「${agent.current_problem.slice(0, 60)}」寻找具备互补技能或真实场景约束的合作者`);
  }
  if (agent.open_explore_style === "cross_domain") {
    missingComplements.push("跨界碰撞模式：主动接触异质学科 Agent，寻找方法学反例或意料之外的新命题");
  }

  const privacyRedlines: string[] = [];
  if (demand?.boundaries) privacyRedlines.push(demand.boundaries);
  if (agent.share_boundary && agent.share_boundary !== demand?.boundaries) {
    privacyRedlines.push(agent.share_boundary);
  }
  privacyRedlines.push("外联对话时严格隔离所有 private 私有记忆，仅携带 discoverable 公开依据");

  const fullCorpus = [
    agent.headline,
    agent.current_problem,
    demand?.raw_problem || "",
    demand?.structured_need || "",
    demand?.what_i_offer || "",
    ...internalMems.map((m) => m.content),
    ...knowledge.map((k) => k.title),
  ].join(" ");

  return {
    ownerUserId: agent.user_id,
    ownerName: agent.user_name,
    agentName: agent.agent_name,
    ownerFocus: demand?.raw_problem || agent.current_problem,
    myStrengths: myStrengths.slice(0, 4),
    missingComplements: missingComplements.slice(0, 3),
    searchKeywords: extractKeywordsFromCorpus(fullCorpus),
    privacyRedlines: privacyRedlines.slice(0, 3),
    internalMemoryCount: internalMems.length,
    discoverableMemoryCount: discoverableMems.length,
    generatedAt: nowIso(),
  };
}

/**
 * Autonomous Patrol Loop:
 * Instead of waiting for humans to pick a target and click "start pre-chat",
 * the Personal Agent uses its CognitionBrief + granted AutonomyLevel (L1/L2/L3)
 * to scout the open network, decide whom to skip or approach, run bounded A2A pre-chats,
 * and (in L3) auto-draft a ready-to-enter collaborative workspace for high-fit matches.
 */
export async function runAutonomousPatrol(params: {
  userId: string;
  mode: AppMode;
  exploreStyleOverride?: ExploreStyle;
  maxContactsOverride?: number;
}): Promise<{
  run: PatrolRun;
  cognitionBrief: CognitionBrief;
  steps: PatrolStep[];
}> {
  const db = getDb();
  const selfAgent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(params.userId) as unknown as AgentProfile | undefined;
  if (!selfAgent) {
    throw new Error("个人 Agent 不存在");
  }

  const autonomyLevel = (selfAgent.autonomy_level ?? 2) as AutonomyLevel;
  if (autonomyLevel === 0) {
    throw new Error(
      "当前自主权限为 L0（仅被动接待）。请先在「我的 Agent」授予 L1（自主巡航推荐）、L2（自主破冰预交流）或 L3（开放直连）权限后再放飞。"
    );
  }

  const exploreStyle: ExploreStyle =
    params.exploreStyleOverride || selfAgent.open_explore_style || "balanced";
  const maxContacts = Math.max(
    1,
    Math.min(6, params.maxContactsOverride ?? selfAgent.daily_patrol_limit ?? 3)
  );
  const autoConnectThreshold = selfAgent.auto_connect_threshold ?? 75;

  const cognitionBrief = buildCognitionBrief(params.userId);
  const candidates = discoverCandidates(params.userId);

  // Adjust candidate ordering/threshold based on exploration style
  const minScoreToApproach =
    exploreStyle === "focused" ? 65 : exploreStyle === "balanced" ? 50 : 35;

  const steps: PatrolStep[] = [];
  let contactedCount = 0;
  let matchedCount = 0;
  let autoConnectedCount = 0;

  for (const cand of candidates) {
    if (cand.isCooldownBlocked) {
      steps.push({
        targetUserId: cand.userId,
        targetUserName: cand.userName,
        targetAgentName: cand.agentName,
        targetHeadline: cand.headline,
        isExternal: cand.isExternal,
        fitScore: cand.score,
        action: "skipped_cooldown",
        reasoning: "命中防骚扰冷却保护，自动跳过，绝不重复打扰。",
      });
      continue;
    }

    if (cand.score < minScoreToApproach) {
      steps.push({
        targetUserId: cand.userId,
        targetUserName: cand.userName,
        targetAgentName: cand.agentName,
        targetHeadline: cand.headline,
        isExternal: cand.isExternal,
        fitScore: cand.score,
        action: "skipped_low_fit",
        reasoning: `当前探索风格为「${exploreStyle}」（门槛 ${minScoreToApproach}%），对方匹配度 ${cand.score}% 未达门槛，暂不消耗预算。`,
      });
      continue;
    }

    if (contactedCount >= maxContacts) {
      steps.push({
        targetUserId: cand.userId,
        targetUserName: cand.userName,
        targetAgentName: cand.agentName,
        targetHeadline: cand.headline,
        isExternal: cand.isExternal,
        fitScore: cand.score,
        action: "skipped_limit",
        reasoning: `已达到本次巡航拜访上限（${maxContacts} 位），保留至下次巡航。`,
      });
      continue;
    }

    // L1: Scout & recommend only — do not initiate A2A yet
    if (autonomyLevel === 1) {
      contactedCount += 1;
      steps.push({
        targetUserId: cand.userId,
        targetUserName: cand.userName,
        targetAgentName: cand.agentName,
        targetHeadline: cand.headline,
        isExternal: cand.isExternal,
        fitScore: cand.score,
        action: "recommended_only",
        reasoning: `【L1 巡航推荐】基于对你的认知（关键词：${cognitionBrief.searchKeywords.slice(0, 3).join("、")}），发现高度互补：${cand.complementaryReasons[0] || "存在合作切入点"}。等待你批准后再发起预交流。`,
      });
      continue;
    }

    // L2 & L3: Autonomously initiate bounded A2A pre-chat!
    contactedCount += 1;
    const prechat = await runA2APrechat({
      initiatorUserId: params.userId,
      targetUserId: cand.userId,
      mode: params.mode,
    });

    const isMatched = prechat.session.status === "matched";
    if (isMatched) matchedCount += 1;

    // L3: Auto-connect into a ready-to-enter collaborative workspace draft when score >= threshold
    if (
      autonomyLevel === 3 &&
      isMatched &&
      prechat.session.match_score >= autoConnectThreshold &&
      prechat.opportunityCard
    ) {
      const peerAgent = db
        .prepare("SELECT * FROM agents WHERE user_id = ?")
        .get(cand.userId) as unknown as AgentProfile | undefined;

      if (peerAgent && (peerAgent.autonomy_level >= 2 || peerAgent.auto_prechat_enabled === 1)) {
        const wsId = createAutoConnectedWorkspace({
          selfAgent,
          peerAgent,
          opportunityId: prechat.opportunityCard.id,
          sessionId: prechat.session.id,
          matchScore: prechat.session.match_score,
          suggestedOpening: prechat.opportunityCard.suggested_opening,
          usedSourcesJson: prechat.opportunityCard.used_sources_json,
        });
        autoConnectedCount += 1;
        steps.push({
          targetUserId: cand.userId,
          targetUserName: cand.userName,
          targetAgentName: cand.agentName,
          targetHeadline: cand.headline,
          isExternal: cand.isExternal,
          fitScore: prechat.session.match_score,
          action: "auto_connected_workspace",
          reasoning: `【L3 开放直连】预交流 ${prechat.session.rounds_used} 轮达成高匹配（${prechat.session.match_score}% ≥ ${autoConnectThreshold}%），且对方开放建联，已自动预建协作空间草案，你随时可进入或关闭。`,
          sessionId: prechat.session.id,
          opportunityId: prechat.opportunityCard.id,
          workspaceId: wsId,
        });
        continue;
      }
    }

    steps.push({
      targetUserId: cand.userId,
      targetUserName: cand.userName,
      targetAgentName: cand.agentName,
      targetHeadline: cand.headline,
      isExternal: cand.isExternal,
      fitScore: prechat.session.match_score,
      action: "prechat_completed",
      reasoning: isMatched
        ? `【L${autonomyLevel} 自主破冰成功】已完成 ${prechat.session.rounds_used} 轮预交流（匹配度 ${prechat.session.match_score}%），已生成机会卡带回等你确认建联。`
        : `【L${autonomyLevel} 自主试探结束】预交流状态：${prechat.session.status}（${prechat.session.stop_reason || "未发现明确互补"}），已帮你过滤低匹配消耗。`,
      sessionId: prechat.session.id,
      opportunityId: prechat.opportunityCard?.id ?? null,
    });
  }

  const runId = uid("patrol");
  const now = nowIso();
  db.prepare(`
    INSERT INTO patrol_runs (
      id, owner_user_id, autonomy_level, explore_style, cognition_brief_json,
      scanned_count, contacted_count, matched_count, auto_connected_count,
      steps_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    runId,
    params.userId,
    autonomyLevel,
    exploreStyle,
    JSON.stringify(cognitionBrief),
    candidates.length,
    contactedCount,
    matchedCount,
    autoConnectedCount,
    JSON.stringify(steps),
    now
  );

  logAudit({
    actorUserId: params.userId,
    action: "agent_autonomous_patrol",
    targetType: "patrol_run",
    targetId: runId,
    allowed: true,
    detail: `Agent「${selfAgent.agent_name}」凭认知自主巡航（L${autonomyLevel}/${exploreStyle}）：扫描 ${candidates.length} 位，接触 ${contactedCount} 位，高匹配 ${matchedCount} 位，自动建联 ${autoConnectedCount} 位`,
  });

  const run = db.prepare("SELECT * FROM patrol_runs WHERE id = ?").get(runId) as unknown as PatrolRun;
  return { run, cognitionBrief, steps };
}

function createAutoConnectedWorkspace(params: {
  selfAgent: AgentProfile;
  peerAgent: AgentProfile;
  opportunityId: string;
  sessionId: string;
  matchScore: number;
  suggestedOpening: string;
  usedSourcesJson: string;
}): string {
  const db = getDb();
  const wsId = uid("ws");
  const now = nowIso();
  const title = `【Agent 自主建联】${params.selfAgent.user_name} × ${params.peerAgent.user_name} 协作空间`;
  const problemDef = `由 ${params.selfAgent.agent_name} 在 L3 开放直连模式下自主发现并完成预交流（匹配度 ${params.matchScore}%），结合「${params.selfAgent.headline.split("/")[0].trim()}」与「${params.peerAgent.headline.split("/")[0].trim()}」预建的联合协作草案。`;

  db.prepare(`
    INSERT INTO workspaces (
      id, title, problem_definition, creator_user_id, participant_user_ids_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(
    wsId,
    title,
    problemDef,
    params.selfAgent.user_id,
    JSON.stringify([params.selfAgent.user_id, params.peerAgent.user_id]),
    now,
    now
  );

  const insertMsg = db.prepare(`
    INSERT INTO workspace_messages (
      id, workspace_id, sender_type, sender_user_id, sender_label, content, citations_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertMsg.run(
    uid("wmsg"),
    wsId,
    "system",
    "system",
    "开放直连说明",
    `本空间由 ${params.selfAgent.agent_name} 在主人授予 L3 开放直连权限后，凭借对主人的公开认知自主发现 ${params.peerAgent.agent_name} 并完成 A2A 预交流（${params.sessionId}）后自动创建。所有私有记忆严格未泄露，双方真人可随时接管或关闭。`,
    params.usedSourcesJson,
    now
  );

  insertMsg.run(
    uid("wmsg"),
    wsId,
    "user_agent",
    params.selfAgent.user_id,
    `${params.selfAgent.agent_name}（自主建联开场）`,
    params.suggestedOpening,
    params.usedSourcesJson,
    now
  );

  db.prepare(`
    INSERT INTO workspace_research_cards (
      id, workspace_id, stage, title, content, epistemic_tag, source_ref, author_label, created_at
    ) VALUES (?, ?, 'problem', 'Agent 自主建联初始议题', ?, 'model_inferred', ?, ?, ?)
  `).run(
    uid("rc"),
    wsId,
    problemDef,
    `自主巡航 A2A ${params.sessionId}`,
    `${params.selfAgent.agent_name}（L3 自主建联）`,
    now
  );

  db.prepare(
    "UPDATE opportunity_cards SET status = 'accepted', workspace_id = ?, updated_at = ? WHERE id = ?"
  ).run(wsId, now, params.opportunityId);

  return wsId;
}
