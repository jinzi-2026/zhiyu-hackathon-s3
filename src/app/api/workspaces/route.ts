import { NextResponse } from "next/server";
import { DEFAULT_SCENE_3D, getDb, nowIso, uid } from "@/lib/db";
import { invalidateDiscoveryCache, retrieveMemories } from "@/lib/memory-engine";
import { checkPromptInjection, getCurrentUserId, logAudit } from "@/lib/security";
import type {
  AgentProfile,
  EpistemicTag,
  ResearchStage,
  Workspace,
  WorkspaceMessage,
  WorkspaceResearchCard,
} from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const { searchParams } = new URL(request.url);
  const workspaceId = searchParams.get("workspaceId");

  const allWs = db
    .prepare("SELECT * FROM workspaces ORDER BY updated_at DESC")
    .all() as unknown as Workspace[];

  const workspaces = allWs.filter((w) => {
    try {
      const participants = JSON.parse(w.participant_user_ids_json) as string[];
      return participants.includes(userId) || w.creator_user_id === userId;
    } catch {
      return w.creator_user_id === userId;
    }
  });

  const activeId = workspaceId || workspaces[0]?.id || null;
  let messages: WorkspaceMessage[] = [];
  let cards: WorkspaceResearchCard[] = [];

  if (activeId) {
    const allowed = workspaces.some((w) => w.id === activeId);
    if (!allowed) {
      return NextResponse.json({ error: "无权访问该协作空间" }, { status: 403 });
    }
    messages = db
      .prepare("SELECT * FROM workspace_messages WHERE workspace_id = ? ORDER BY created_at ASC")
      .all(activeId) as unknown as WorkspaceMessage[];
    cards = db
      .prepare("SELECT * FROM workspace_research_cards WHERE workspace_id = ? ORDER BY created_at ASC")
      .all(activeId) as unknown as WorkspaceResearchCard[];
  }

  return NextResponse.json({ workspaces, activeWorkspaceId: activeId, messages, cards });
}

export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    action:
      | "send_message"
      | "invoke_agent_assist"
      | "add_card"
      | "generate_artifact"
      | "confirm_takeaways";
    workspaceId: string;
    content?: string;
    senderType?: "human" | "user_agent" | "peer_agent";
    stage?: ResearchStage;
    title?: string;
    epistemicTag?: EpistemicTag;
    sourceRef?: string;
    artifactType?: "knowledge_card" | "diagram_2d" | "scene_3d";
    takeaways?: Array<{
      content: string;
      writeToMemory: boolean;
      writeToKnowledge: boolean;
      visibility: "private" | "discoverable";
      memoryType: "knowledge_reflection" | "episodic_event" | "active_goal";
      epistemicTag: EpistemicTag;
    }>;
  };

  const ws = db
    .prepare("SELECT * FROM workspaces WHERE id = ?")
    .get(body.workspaceId) as unknown as Workspace | undefined;
  if (!ws) {
    return NextResponse.json({ error: "协作空间不存在" }, { status: 404 });
  }
  const participants = JSON.parse(ws.participant_user_ids_json) as string[];
  if (!participants.includes(userId)) {
    return NextResponse.json({ error: "无权操作该协作空间" }, { status: 403 });
  }

  const selfAgent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile;
  const peerUserId = participants.find((p) => p !== userId) || userId;
  const peerAgent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(peerUserId) as unknown as AgentProfile;
  const now = nowIso();

  if (body.action === "send_message" && body.content?.trim()) {
    const inj = checkPromptInjection(body.content);
    if (inj.flagged) {
      logAudit({
        actorUserId: userId,
        action: "injection_blocked_workspace",
        targetType: "workspace",
        targetId: ws.id,
        allowed: false,
        detail: `协作消息包含潜在越权文本（${inj.matchedPatterns.join(", ")}），已过滤`,
      });
    }
    const id = uid("wmsg");
    db.prepare(`
      INSERT INTO workspace_messages (
        id, workspace_id, sender_type, sender_user_id, sender_label, content, citations_json, created_at
      ) VALUES (?, ?, 'human', ?, ?, ?, '[]', ?)
    `).run(id, ws.id, userId, `${selfAgent.user_name}（真人）`, inj.sanitizedText, now);
    db.prepare("UPDATE workspaces SET updated_at = ? WHERE id = ?").run(now, ws.id);
    const msg = db.prepare("SELECT * FROM workspace_messages WHERE id = ?").get(id);
    return NextResponse.json({ message: msg, injectionFlagged: inj.flagged });
  }

  if (body.action === "invoke_agent_assist") {
    const role = body.senderType === "peer_agent" ? "peer_agent" : "user_agent";
    const actingAgent = role === "peer_agent" ? peerAgent : selfAgent;
    const retrieved = retrieveMemories({
      actorUserId: userId,
      targetUserId: actingAgent.user_id,
      query: body.content || ws.problem_definition,
      forExternalDiscovery: role === "peer_agent",
      limit: 3,
    });

    const citations = retrieved.memories.map((m) => `记忆:${m.id}`);
    const memSummary = retrieved.memories.length
      ? retrieved.memories.map((m) => `「${m.content.slice(0, 65)}」`).join("；")
      : "当前未启用长期记忆或无公开授权记忆";

    const reply =
      role === "peer_agent"
        ? `[${actingAgent.agent_name} · 对方代理（仅使用获准公开上下文）] 基于公开资料（${memSummary}），建议在验证计划中明确对照组：1) 纯几何避障基线；2) 引入遮挡风险代价函数后的路径对比。注意：目前尚未运行实际实验，所有结论须标注为“待验证假设”。`
        : `[${actingAgent.agent_name} · 我的代理] 结合你已确认的背景（${memSummary}），我已梳理出接口输入输出：障碍物材质与频段 → 概念衰减估计 → 机器人局部规划器风险权重。建议补充反例检查（如动态行人遮挡）并生成可交互 3D 示意图对齐讨论。`;

    const id = uid("wmsg");
    db.prepare(`
      INSERT INTO workspace_messages (
        id, workspace_id, sender_type, sender_user_id, sender_label, content, citations_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      ws.id,
      role,
      actingAgent.user_id,
      `${actingAgent.agent_name}（${role === "peer_agent" ? "对方 Agent" : "我的 Agent"}）`,
      reply,
      JSON.stringify(citations),
      now
    );

    const msg = db.prepare("SELECT * FROM workspace_messages WHERE id = ?").get(id);
    return NextResponse.json({ message: msg });
  }

  if (body.action === "add_card" && body.stage && body.title && body.content) {
    const id = uid("rc");
    db.prepare(`
      INSERT INTO workspace_research_cards (
        id, workspace_id, stage, title, content, epistemic_tag, source_ref, author_label, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      ws.id,
      body.stage,
      body.title.trim(),
      body.content.trim(),
      body.epistemicTag || "user_stated",
      body.sourceRef?.trim() || `协作空间 ${ws.id}`,
      `${selfAgent.user_name}（真人）`,
      now
    );
    const card = db.prepare("SELECT * FROM workspace_research_cards WHERE id = ?").get(id);
    return NextResponse.json({ card });
  }

  if (body.action === "generate_artifact") {
    const artType = body.artifactType || "scene_3d";
    const artId = uid("art");
    const cards = db
      .prepare("SELECT * FROM workspace_research_cards WHERE workspace_id = ?")
      .all(ws.id) as unknown as WorkspaceResearchCard[];

    if (artType === "scene_3d") {
      db.prepare(`
        INSERT INTO artifacts (
          id, workspace_id, owner_user_id, artifact_type, title, summary,
          is_schematic, payload_json, source_refs_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'scene_3d', ?, ?, 1, ?, ?, ?, ?)
      `).run(
        artId,
        ws.id,
        userId,
        `${ws.title} — 3D 传播与障碍物示意图`,
        "由研究协作空间生成的结构化 3D 示意场景，可用于调整基站高度、障碍物材质与机器人坐标并导出配图（非实测仿真）。",
        JSON.stringify(DEFAULT_SCENE_3D),
        JSON.stringify([ws.id, ...cards.slice(0, 3).map((c) => c.id)]),
        now,
        now
      );
    } else if (artType === "diagram_2d") {
      const payload = {
        nodes: [
          { id: "n1", label: "毫米波遮挡模型\n(概念估算)", group: "comm" },
          { id: "n2", label: "遮挡风险场\n(接口数据结构)", group: "bridge" },
          { id: "n3", label: "机器人局部规划器\n(<=30ms 约束)", group: "robot" },
          { id: "n4", label: "对照基线验证\n(待实测)", group: "verify" },
        ],
        edges: [
          { from: "n1", to: "n2", label: "输出衰减余量" },
          { from: "n2", to: "n3", label: "注入代价函数" },
          { from: "n3", to: "n4", label: "对比纯几何避障" },
        ],
        note: "二维流程示意，用于对齐跨学科输入输出与验证顺序。",
      };
      db.prepare(`
        INSERT INTO artifacts (
          id, workspace_id, owner_user_id, artifact_type, title, summary,
          is_schematic, payload_json, source_refs_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'diagram_2d', ?, ?, 1, ?, ?, ?, ?)
      `).run(
        artId,
        ws.id,
        userId,
        `${ws.title} — 跨学科接口关系图`,
        "以二维结构化流程图呈现通信建模、风险场接口、机器人规划与对照验证之间的关系。",
        JSON.stringify(payload),
        JSON.stringify([ws.id]),
        now,
        now
      );
    } else {
      const payload = {
        key_points: cards.length
          ? cards.map((c) => `[${c.stage}] ${c.title}：${c.content.slice(0, 90)}`)
          : ["已对齐跨学科问题定义与能力边界，待开展对照实验验证。"],
        open_questions: ["尚未运行真实硬件实验，后续需补充真实遮挡时延日志。"],
        epistemic_note: "由协作空间整理生成，所有未实测项均保持“待验证/推断”标注。",
      };
      db.prepare(`
        INSERT INTO artifacts (
          id, workspace_id, owner_user_id, artifact_type, title, summary,
          is_schematic, payload_json, source_refs_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'knowledge_card', ?, ?, 1, ?, ?, ?, ?)
      `).run(
        artId,
        ws.id,
        userId,
        `${ws.title} — 阶段研究知识卡`,
        "汇总本次研究工作台的问题定义、已知证据、假设与验证计划。",
        JSON.stringify(payload),
        JSON.stringify([ws.id]),
        now,
        now
      );
    }

    const artifact = db.prepare("SELECT * FROM artifacts WHERE id = ?").get(artId);
    return NextResponse.json({ artifact });
  }

  if (body.action === "confirm_takeaways" && Array.isArray(body.takeaways)) {
    const writtenMemories: string[] = [];
    const writtenKnowledge: string[] = [];

    for (const item of body.takeaways) {
      if (!item.content?.trim()) continue;
      if (item.writeToMemory) {
        const memId = uid("mem");
        db.prepare(`
          INSERT INTO memories (
            id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
            visibility, source_ref_type, source_ref_id, source_excerpt,
            event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
          ) VALUES (?, 'user', ?, ?, ?, 'active', ?, ?, 'workspace', ?, ?, ?, ?, NULL, NULL, '[]', NULL)
        `).run(
          memId,
          userId,
          item.memoryType || "knowledge_reflection",
          item.content.trim(),
          item.epistemicTag || "model_inferred",
          item.visibility || "discoverable",
          ws.id,
          `来自协作空间《${ws.title}》的经用户确认带走成果`,
          now,
          now
        );
        writtenMemories.push(memId);
      }
      if (item.writeToKnowledge) {
        const knowId = uid("know");
        db.prepare(`
          INSERT INTO knowledge_items (
            id, user_id, title, content, source_type, source_url, author_note, visibility, created_at
          ) VALUES (?, ?, ?, ?, 'workspace_export', NULL, ?, ?, ?)
        `).run(
          knowId,
          userId,
          `协作沉淀：${ws.title}`,
          item.content.trim(),
          `从协作空间 ${ws.id} 经用户确认写回`,
          item.visibility || "private",
          now
        );
        writtenKnowledge.push(knowId);
      }
    }

    invalidateDiscoveryCache(userId);
    logAudit({
      actorUserId: userId,
      action: "workspace_takeaways_writeback",
      targetType: "workspace",
      targetId: ws.id,
      allowed: true,
      detail: `用户确认写回：${writtenMemories.length} 条记忆、${writtenKnowledge.length} 条知识库记录`,
    });

    return NextResponse.json({ writtenMemories, writtenKnowledge });
  }

  return NextResponse.json({ error: "不支持的操作" }, { status: 400 });
}
