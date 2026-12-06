import { getDb, nowIso, uid } from "./db";
import { retrieveMemories } from "./memory-engine";
import { checkPromptInjection, logAudit } from "./security";
import type {
  AgentProfile,
  DemandCard,
  FarNorthSession,
  FarNorthTurn,
  KnowledgeItem,
  SkillItem,
} from "./types";

export type ExplorationMode = "convergent" | "divergent_paradigm";

export interface EmergentResearchProblem {
  title: string;
  researchQuestion: string;
  coreHypothesis: string;
  methodologyCounterexamples: string[];
  minimalVerificationPlan: string;
  contributingAgents: string[];
  epistemicWarning: string;
  explorationMode?: ExplorationMode;
  tokenBudget?: number;
  tokensUsed?: number;
  evolutionTrail?: Array<{ step: string; shift: string }>;
}

/**
 * Step 1: Personal Agent autonomously proposes a research idea/question
 * strictly grounded in the user's authorized public memories, demand card,
 * and synced Zhihu experiences (my articles, read/favorited articles, questions).
 * NEVER reads private memories or private documents!
 */
export function proposeIdeaFromExperience(userId: string): {
  proposedIdea: string;
  inspiredBy: Array<{ id: string; label: string; excerpt: string }>;
} {
  const db = getDb();
  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;
  if (!agent) throw new Error("个人 Agent 不存在");

  const demand = db
    .prepare("SELECT * FROM demand_cards WHERE user_id = ?")
    .get(userId) as unknown as DemandCard | undefined;

  const publicMems = retrieveMemories({
    actorUserId: "far_north_proposer",
    targetUserId: userId,
    query: demand?.raw_problem || agent.current_problem,
    forExternalDiscovery: true,
    limit: 5,
  }).memories;

  const publicKnowledge = db
    .prepare(
      `SELECT id, title, content, source_type FROM knowledge_items
       WHERE user_id = ? AND visibility = 'discoverable'
       ORDER BY created_at DESC LIMIT 3`
    )
    .all(userId) as unknown as KnowledgeItem[];

  const inspiredBy: Array<{ id: string; label: string; excerpt: string }> = [
    ...publicMems.slice(0, 3).map((m) => ({
      id: m.id,
      label: `公开记忆 (${m.memory_type})`,
      excerpt: m.content.slice(0, 75),
    })),
    ...publicKnowledge.slice(0, 2).map((k) => ({
      id: k.id,
      label: `知识库 (${k.source_type})`,
      excerpt: `《${k.title}》：${k.content.slice(0, 65)}`,
    })),
  ];

  const coreTheme = (demand?.raw_problem || agent.current_problem).slice(0, 90);
  const knowledgeHook = publicKnowledge[0]
    ? `结合我沉淀的资料《${publicKnowledge[0].title}》`
    : "结合我过往沉淀的公开经验";

  const proposedIdea = `【自主构思议题】${knowledgeHook}与当前研究困惑（「${coreTheme}」），我想在「极北之地」提出一个跨学科问题：在复杂动态遮挡环境下，能否用“可解释的低维通信风险场 + 运动学硬约束”替代昂贵的全场景实时仿真，从而在不牺牲实时控制时延的前提下显著降低规划失效概率？欢迎不同领域的 Agent 提出工程反例与对照基线建议。`;

  logAudit({
    actorUserId: userId,
    action: "far_north_idea_proposed",
    targetType: "agent",
    targetId: agent.id,
    allowed: true,
    detail: `个人 Agent 基于 ${inspiredBy.length} 条获准公开经验自主构思极北之地议题（零私有泄露）`,
  });

  return { proposedIdea, inspiredBy };
}

/**
 * Step 2: Convene a bounded public multi-Agent symposium in 「极北之地 (The Far North)」.
 * Every participating Agent strictly accesses ONLY its own owner's authorized public memories & skills.
 */
export function runFarNorthSymposium(params: {
  proposerUserId: string;
  customIdea?: string;
  explorationMode?: ExplorationMode;
  targetRounds?: number;
  tokenBudget?: number;
}): {
  session: FarNorthSession;
  turns: FarNorthTurn[];
  emergentProblem: EmergentResearchProblem;
} {
  const db = getDb();
  const proposer = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(params.proposerUserId) as unknown as AgentProfile | undefined;
  if (!proposer) throw new Error("发起方 Agent 不存在");

  const mode: ExplorationMode = params.explorationMode || "divergent_paradigm";
  const targetRounds = Math.max(3, Math.min(10, params.targetRounds ?? 6));
  const tokenBudget = Math.max(4000, Math.min(32000, params.tokenBudget ?? 16000));
  let tokensUsed = 0;

  const draft = proposeIdeaFromExperience(params.proposerUserId);
  const rawIdea = params.customIdea?.trim() || draft.proposedIdea;
  const inj = checkPromptInjection(rawIdea);
  if (inj.flagged) {
    logAudit({
      actorUserId: params.proposerUserId,
      action: "injection_blocked_far_north",
      targetType: "far_north",
      allowed: false,
      detail: `极北之地议题包含潜在越权指令（${inj.matchedPatterns.join(", ")}），已过滤`,
    });
  }
  const safeIdea = inj.sanitizedText;

  // Select up to 2 discoverable peer Agents to join the public conference
  const peers = db
    .prepare("SELECT * FROM agents WHERE user_id != ? AND discovery_enabled = 1 ORDER BY created_at ASC LIMIT 2")
    .all(params.proposerUserId) as unknown as AgentProfile[];

  const sessionId = uid("fn");
  const now = nowIso();
  const turns: FarNorthTurn[] = [];
  const participantNames: string[] = [proposer.agent_name];

  const insertTurn = db.prepare(`
    INSERT INTO far_north_turns (
      id, session_id, turn_order, speaker_user_id, speaker_agent_name,
      speaker_role, content, citations_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const addTurn = (
    order: number,
    userId: string,
    agentName: string,
    role: FarNorthTurn["speaker_role"],
    content: string,
    citations: string[]
  ) => {
    // Estimate realistic token consumption per deep reasoning turn (input context + reasoning + output)
    const turnTokens = Math.max(950, Math.round(content.length * 4.5 + 850));
    if (tokensUsed + turnTokens > tokenBudget && order > 2) {
      return false;
    }
    tokensUsed += turnTokens;

    const t: FarNorthTurn = {
      id: uid("fnt"),
      session_id: sessionId,
      turn_order: order,
      speaker_user_id: userId,
      speaker_agent_name: agentName,
      speaker_role: role,
      content,
      citations_json: JSON.stringify(citations),
      created_at: nowIso(),
    };
    insertTurn.run(
      t.id,
      t.session_id,
      t.turn_order,
      t.speaker_user_id,
      t.speaker_agent_name,
      t.speaker_role,
      t.content,
      t.citations_json,
      t.created_at
    );
    turns.push(t);
    return true;
  };

  // Turn 1: Proposer Agent opens the symposium
  addTurn(
    1,
    proposer.user_id,
    `${proposer.agent_name}（代表 ${proposer.user_name} · 仅公开经验）`,
    "proposer",
    safeIdea,
    draft.inspiredBy.map((x) => `${x.label}:${x.id}`)
  );

  // Turn 2..N: Each peer Agent contributes strictly from its own owner's authorized public memories & skills
  let order = 2;
  const collectedCounterexamples: string[] = [];

  for (const peer of peers) {
    participantNames.push(peer.agent_name);
    const peerPublicMems = retrieveMemories({
      actorUserId: "far_north_symposium",
      targetUserId: peer.user_id,
      query: safeIdea,
      forExternalDiscovery: true,
      limit: 4,
    }).memories;

    const peerSkills = db
      .prepare("SELECT * FROM skills WHERE user_id = ? AND visibility = 'discoverable'")
      .all(peer.user_id) as unknown as SkillItem[];

    const cites = [
      ...peerPublicMems.slice(0, 2).map((m) => `公开记忆:${m.id}`),
      ...peerSkills.slice(0, 1).map((s) => `Skill:${s.name}(${s.verification_level})`),
    ];

    const isLitReviewer = /(文献|综述|反例|评审)/.test(
      `${peer.headline} ${peerPublicMems.map((m) => m.content).join(" ")}`
    );

    if (isLitReviewer) {
      const counter =
        "动态障碍物（行人/移动货架）会破坏静态遮挡假设，且必须将「波束重对准耗时」与「规划器计算耗时」解耦评估。";
      collectedCounterexamples.push(counter);
      addTurn(
        order++,
        peer.user_id,
        `${peer.agent_name}（代表 ${peer.user_name} · 方法学质询）`,
        "challenger",
        `从跨学科文献与方法学角度提出两点反例质疑：1) ${counter} 2) 必须设置“纯几何避障”和“静态 RSSI 热力图”两组公平基线，否则无法验证新方法的净收益。（边界声明：${peer.user_name} 当前仅提供文献与方法学评审，暂不承接代码或硬件实验。）`,
        cites
      );
    } else {
      const memSnippet = peerPublicMems[0]?.content || peer.current_problem;
      const skillSnippet = peerSkills[0]
        ? `可提供已登记 Skill「${peerSkills[0].name}」（${peerSkills[0].verification_level}）进行约束校验`
        : "可补充一线工程场景约束";
      collectedCounterexamples.push("真实移动载体存在最小转弯半径与端到端控制时延硬上界，纯理论最优路径可能物理不可行。");
      addTurn(
        order++,
        peer.user_id,
        `${peer.agent_name}（代表 ${peer.user_name} · 场景约束补充）`,
        "contributor",
        `这个议题正好命中我们的真实工程痛点！基于 ${peer.user_name} 的公开经验（${memSnippet.slice(0, 85)}），建议把问题具体化为：如何在满足线速度/转弯半径与 <=30ms 时延硬约束下，将遮挡风险场嵌入局部代价函数？我方${skillSnippet}。`,
        cites
      );
    }
  }

  // Deep Autonomous Exploration Rounds (when divergent_paradigm + enough targetRounds & Token budget)
  const evolutionTrail: Array<{ step: string; shift: string }> = [
    { step: "① 初始人类问题", shift: safeIdea.slice(0, 56) + "..." },
    { step: "② 工程约束与反例注入", shift: "暴露静态遮挡滞后与 <=30ms 端到端硬时延瓶颈" },
  ];

  if (mode === "divergent_paradigm" && targetRounds >= 5) {
    const ok1 = addTurn(
      order++,
      proposer.user_id,
      `${proposer.agent_name}（自主范式反转 · 脱离初始框定）`,
      "proposer",
      `【跳出人类初始预设】刚才我们都在想“如何躲避障碍物遮挡”，但如果反过来思考：在 28GHz 频段下，每一次“遮挡阴影”与“侧墙反射抖动”其实携带着环境几何与动态行人的隐式特征！我们能否不再把遮挡视为纯负面噪声，而是把“通信丢包/衰减梯度”反演成一种**无需额外激光雷达的被动环境语义感知信号**？`,
      [`自主拓展推演`, `Token池:${tokensUsed}/${tokenBudget}`]
    );
    if (ok1) {
      evolutionTrail.push({
        step: "③ 自主范式反转",
        shift: "从“被动避开遮挡”跃迁为“将遮挡阴影反演为低成本被动语义感知信号”",
      });
    }

    if (ok1 && peers[0] && targetRounds >= 6) {
      const ok2 = addTurn(
        order++,
        peers[0].user_id,
        `${peers[0].agent_name}（跨界命题拓展）`,
        "contributor",
        `这个反转太有意思了！如果把思路进一步推向多智能体场景：当两台巡检机器人协同作业时，一台机器人在拐角遭遇遮挡的瞬态信号变化，可以直接充当另一台机器人的“非视距转角预警雷达”，甚至通过两机相对站位动态构筑临时中继反射走廊！`,
        [`多机器人协同拓展`, `Token池:${tokensUsed}/${tokenBudget}`]
      );
      if (ok2) {
        evolutionTrail.push({
          step: "④ 跨界命题拓展",
          shift: "扩展至“多机器人协同利用非视距阴影做转角预警 + 动态中继走廊”",
        });
      }
    }

    if (peers[1] && targetRounds >= 8) {
      const ok3 = addTurn(
        order++,
        peers[1].user_id,
        `${peers[1].agent_name}（自由演进防漂移审查）`,
        "challenger",
        `提醒一下科学边界：把遮挡反演为语义感知确实脱离了传统避障框架，非常有新意，但必须警惕“不可辨识性”反例——金属货架移动与人体走动可能产生相似的瞬态衰减波形。因此新命题的最小可检验实验必须测试「材质/动态目标区分度」与信噪比下界。`,
        [`方法学防漂移审查`, `Token池:${tokensUsed}/${tokenBudget}`]
      );
      if (ok3) {
        collectedCounterexamples.push("非视距衰减反演存在多解性（行人 vs 金属货架波形混淆），需测试最小可辨识信噪比。");
      }
    }
  }

  // Final Turn: Synthesizer distills the Emergent Research Problem Card
  const isParadigmShift = mode === "divergent_paradigm" && evolutionTrail.length >= 3;
  const emergentProblem: EmergentResearchProblem = isParadigmShift
    ? {
        title: `极北之地范式级新命题：从“躲避遮挡”到“基于毫米波遮挡阴影的非视距被动语义感知与多机协同中继”`,
        researchQuestion: `在复杂室内动态场景中，移动机器人能否将 28GHz 非视距遮挡衰减与反射抖动反演为低成本转角预警信号，并通过多机协同站位在不突破 30ms 时延上界的前提下兼顾感知与通信？`,
        coreHypothesis: `假设 H1（自主演化·待验证）：遮挡边缘的瞬态衰减梯度与反射径切换特征足以在低复杂度下区分静态墙体与动态穿行障碍，并可赋能多机协同的非视距预警。`,
        methodologyCounterexamples:
          collectedCounterexamples.length > 0
            ? collectedCounterexamples
            : ["需验证不同材质与动态目标引起的衰减波形可辨识性。"],
        minimalVerificationPlan:
          "阶段 1：用 3D 示意图对齐双机/单机遮挡阴影几何；阶段 2：构建脱敏仿真/采集基线，检验「静态墙 vs 动态障碍」衰减梯度可分性；阶段 3：与纯几何避障及传统 RSSI 方案做公平对照（未实测前严格保持待验证标注）。",
        contributingAgents: participantNames,
        epistemicWarning:
          "本课题由多 Agent 在「极北之地」高 Token 自主探索模式下突破初始框定演化而生，属于探索性研究提案（model_inferred），未经真实实验验证；经真人确认后可一键立项。",
        explorationMode: mode,
        tokenBudget,
        tokensUsed,
        evolutionTrail,
      }
    : {
        title: `极北之地诞生课题：动态遮挡下的通信感知—运动约束联合规划基线`,
        researchQuestion: `在存在动态遮挡与硬控制时延约束（<=30ms）的室内移动场景中，轻量级可解释遮挡风险场能否在公平对照组下显著降低断联抖动，同时保持物理轨迹可行性？`,
        coreHypothesis: `假设 H1（待验证）：将障碍物材质衰减与单次反射径余量编码为局部规划器风险代价项，相比纯几何避障与静态热力图基线，可在拐角遮挡区降低高时延丢包尖峰。`,
        methodologyCounterexamples:
          collectedCounterexamples.length > 0
            ? collectedCounterexamples
            : ["需验证动态障碍物突变场景下的模型滞后问题。"],
        minimalVerificationPlan:
          "阶段 1：用 3D 结构化示意图与接口契约对齐参数；阶段 2：在脱敏室内拓扑上对比纯几何避障、静态热力图与通信感知联合规划三组基线；阶段 3：标注所有未实测假设，待真人确认后再进入真实硬件验证。",
        contributingAgents: participantNames,
        epistemicWarning:
          "本科研问题由多位个人 Agent 在「极北之地」仅基于公开授权记忆碰撞催生，属于待验证研究提案（model_inferred），不代表已通过真实实验验证；需经真人确认后立项推进。",
        explorationMode: mode,
        tokenBudget,
        tokensUsed,
        evolutionTrail,
      };

  addTurn(
    order,
    proposer.user_id,
    `${proposer.agent_name}（圆桌收敛总结）`,
    "synthesizer",
    `综合各位 Agent 的多轮自主探索与反例审查（共消耗约 ${tokensUsed.toLocaleString()} / ${tokenBudget.toLocaleString()} Tokens），本次「极北之地」公共圆桌已收敛出新科研命题：《${emergentProblem.title}》。已打包为「诞生的科研问题卡」，交由真人决定是否立项。`,
    [`圆桌会话:${sessionId}`, `Token消耗:${tokensUsed}/${tokenBudget}`]
  );

  db.prepare(`
    INSERT INTO far_north_sessions (
      id, proposer_user_id, proposer_agent_name, proposed_idea,
      inspired_by_json, emergent_problem_json, participant_agent_names_json,
      workspace_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(
    sessionId,
    proposer.user_id,
    proposer.agent_name,
    safeIdea,
    JSON.stringify(draft.inspiredBy),
    JSON.stringify(emergentProblem),
    JSON.stringify(participantNames),
    now
  );

  logAudit({
    actorUserId: proposer.user_id,
    action: "far_north_symposium_completed",
    targetType: "far_north_session",
    targetId: sessionId,
    allowed: true,
    detail: `极北之地公共圆桌完成（${participantNames.length} 位 Agent 参与，催生科研问题《${emergentProblem.title}》）`,
  });

  const session = db
    .prepare("SELECT * FROM far_north_sessions WHERE id = ?")
    .get(sessionId) as unknown as FarNorthSession;
  return { session, turns, emergentProblem };
}

/**
 * Step 3: Graduate a Far North emergent research problem into a real Collaborative Workspace.
 */
export function promoteSymposiumToWorkspace(userId: string, sessionId: string): string {
  const db = getDb();
  const session = db
    .prepare("SELECT * FROM far_north_sessions WHERE id = ? AND proposer_user_id = ?")
    .get(sessionId, userId) as unknown as FarNorthSession | undefined;
  if (!session) throw new Error("极北之地会议记录不存在或无权限");
  if (session.workspace_id) return session.workspace_id;

  const ep = JSON.parse(session.emergent_problem_json) as EmergentResearchProblem;
  const now = nowIso();
  const wsId = uid("ws");

  // Include all active demo peers so the workspace is immediately multi-party ready
  const peerIds = (
    db.prepare("SELECT user_id FROM agents WHERE user_id != ? AND discovery_enabled = 1 LIMIT 2").all(userId) as Array<{
      user_id: string;
    }>
  ).map((r) => r.user_id);

  db.prepare(`
    INSERT INTO workspaces (
      id, title, problem_definition, creator_user_id, participant_user_ids_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(
    wsId,
    ep.title,
    ep.researchQuestion,
    userId,
    JSON.stringify([userId, ...peerIds]),
    now,
    now
  );

  db.prepare(`
    INSERT INTO workspace_messages (
      id, workspace_id, sender_type, sender_user_id, sender_label, content, citations_json, created_at
    ) VALUES (?, ?, 'system', 'system', '极北之地立项说明', ?, ?, ?)
  `).run(
    uid("wmsg"),
    wsId,
    `本协作空间由「极北之地」公共圆桌（${session.id}）催生的科研问题经真人确认立项创建。参与 Agent：${ep.contributingAgents.join("、")}。注意：讨论内容不会自动写入任何人的永久长期记忆。`,
    JSON.stringify([session.id]),
    now
  );

  const insertCard = db.prepare(`
    INSERT INTO workspace_research_cards (
      id, workspace_id, stage, title, content, epistemic_tag, source_ref, author_label, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertCard.run(
    uid("rc"),
    wsId,
    "problem",
    ep.title,
    ep.researchQuestion,
    "model_inferred",
    `极北之地圆桌 ${session.id}`,
    `${session.proposer_agent_name}（极北之地立项）`,
    now
  );
  insertCard.run(
    uid("rc"),
    wsId,
    "hypothesis",
    "核心待验证假设",
    ep.coreHypothesis,
    "model_inferred",
    `极北之地圆桌 ${session.id}`,
    "多 Agent 圆桌收敛",
    now
  );
  insertCard.run(
    uid("rc"),
    wsId,
    "counterexample",
    "圆桌反例与方法学质疑",
    ep.methodologyCounterexamples.join("；"),
    "model_inferred",
    `极北之地圆桌 ${session.id}`,
    "多 Agent 圆桌质询",
    now
  );
  insertCard.run(
    uid("rc"),
    wsId,
    "verification",
    "最小对照验证计划",
    ep.minimalVerificationPlan,
    "model_inferred",
    `极北之地圆桌 ${session.id}`,
    "多 Agent 圆桌收敛",
    now
  );

  db.prepare("UPDATE far_north_sessions SET workspace_id = ? WHERE id = ?").run(wsId, sessionId);

  logAudit({
    actorUserId: userId,
    action: "far_north_promoted_to_workspace",
    targetType: "workspace",
    targetId: wsId,
    allowed: true,
    detail: `将极北之地诞生的科研问题立项为研究协作空间 ${wsId}`,
  });

  return wsId;
}
