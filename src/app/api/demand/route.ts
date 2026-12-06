import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { extractCandidateMemories, invalidateDiscoveryCache } from "@/lib/memory-engine";
import { getCurrentUserId, logAudit } from "@/lib/security";
import type { AgentProfile, DemandCard, KnowledgeItem } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const card = db
    .prepare("SELECT * FROM demand_cards WHERE user_id = ?")
    .get(userId) as unknown as DemandCard | undefined;

  return NextResponse.json({ demandCard: card || null });
}

export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    action: "generate_from_problem" | "save_card" | "solo_research_pack";
    rawProblem?: string;
    structuredNeed?: string;
    whatIOffer?: string;
    humanCapabilitiesNote?: string;
    boundaries?: string;
  };

  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;
  if (!agent) {
    return NextResponse.json({ error: "Agent 不存在" }, { status: 404 });
  }

  const now = nowIso();

  // 1. Start from ONE real problem -> generate an editable Demand Card (no full profile required!)
  if (body.action === "generate_from_problem" && body.rawProblem?.trim()) {
    const raw = body.rawProblem.trim();
    const structuredNeed = `围绕「${raw.slice(0, 80)}」寻找可检验的互补约束、数据接口或方法学反例。`;
    const whatIOffer = `本人围绕该问题的初步分析笔记与公开资料（待补充具体可调用 Skill）。`;
    const humanCaps = `${agent.headline}（个人能力自述，不等同于自动可执行工具）。`;
    const boundaries =
      agent.share_boundary || "仅对外公开当前问题与已确认记忆；私有资料默认不共享。";

    const existing = db
      .prepare("SELECT id FROM demand_cards WHERE user_id = ?")
      .get(userId) as { id: string } | undefined;

    const cardId = existing?.id || uid("dc");
    db.prepare(`
      INSERT INTO demand_cards (
        id, user_id, raw_problem, structured_need, what_i_offer,
        human_capabilities_note, boundaries, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
      ON CONFLICT(user_id) DO UPDATE SET
        raw_problem = excluded.raw_problem,
        structured_need = excluded.structured_need,
        what_i_offer = excluded.what_i_offer,
        human_capabilities_note = excluded.human_capabilities_note,
        boundaries = excluded.boundaries,
        updated_at = excluded.updated_at
    `).run(cardId, userId, raw, structuredNeed, whatIOffer, humanCaps, boundaries, now);

    db.prepare("UPDATE agents SET current_problem = ?, updated_at = ? WHERE user_id = ?").run(
      raw,
      now,
      userId
    );
    invalidateDiscoveryCache(userId);

    const extracted = extractCandidateMemories({
      userId,
      sourceRefType: "chat",
      sourceRefId: cardId,
      title: "真实问题需求卡",
      content: raw,
    });

    logAudit({
      actorUserId: userId,
      action: "demand_card_generated",
      targetType: "demand_card",
      targetId: cardId,
      allowed: true,
      detail: `从一个真实问题生成可编辑需求卡，并提取 ${extracted.created.length} 条待确认目标记忆`,
    });

    const demandCard = db.prepare("SELECT * FROM demand_cards WHERE user_id = ?").get(userId);
    return NextResponse.json({ demandCard, extractedMemories: extracted.created });
  }

  // 2. Save user-edited Demand Card -> immediately affects discovery & inbound reception
  if (body.action === "save_card") {
    const existing = db
      .prepare("SELECT * FROM demand_cards WHERE user_id = ?")
      .get(userId) as unknown as DemandCard | undefined;
    const cardId = existing?.id || uid("dc");
    const raw = body.rawProblem?.trim() || existing?.raw_problem || agent.current_problem;

    db.prepare(`
      INSERT INTO demand_cards (
        id, user_id, raw_problem, structured_need, what_i_offer,
        human_capabilities_note, boundaries, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
      ON CONFLICT(user_id) DO UPDATE SET
        raw_problem = excluded.raw_problem,
        structured_need = excluded.structured_need,
        what_i_offer = excluded.what_i_offer,
        human_capabilities_note = excluded.human_capabilities_note,
        boundaries = excluded.boundaries,
        updated_at = excluded.updated_at
    `).run(
      cardId,
      userId,
      raw,
      body.structuredNeed?.trim() || existing?.structured_need || "",
      body.whatIOffer?.trim() || existing?.what_i_offer || "",
      body.humanCapabilitiesNote?.trim() || existing?.human_capabilities_note || "",
      body.boundaries?.trim() || existing?.boundaries || "",
      now
    );

    db.prepare("UPDATE agents SET current_problem = ?, share_boundary = ?, updated_at = ? WHERE user_id = ?").run(
      raw,
      body.boundaries?.trim() || agent.share_boundary,
      now,
      userId
    );
    invalidateDiscoveryCache(userId);

    logAudit({
      actorUserId: userId,
      action: "demand_card_updated",
      targetType: "demand_card",
      targetId: cardId,
      allowed: true,
      detail: "用户编辑需求卡并刷新发现与来访接待边界",
    });

    const demandCard = db.prepare("SELECT * FROM demand_cards WHERE user_id = ?").get(userId);
    return NextResponse.json({ demandCard });
  }

  // 3. Cold-start Solo Value: generate structured Research Card + 2D Problem Graph even with ZERO matches
  if (body.action === "solo_research_pack") {
    const card = db
      .prepare("SELECT * FROM demand_cards WHERE user_id = ?")
      .get(userId) as unknown as DemandCard | undefined;
    const problemText = body.rawProblem?.trim() || card?.raw_problem || agent.current_problem;

    const myKnowledge = db
      .prepare("SELECT id, title, content, source_type FROM knowledge_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 4")
      .all(userId) as unknown as KnowledgeItem[];

    const cardArtId = uid("art");
    const diagramArtId = uid("art");

    const researchCardPayload = {
      key_points: [
        `核心问题：${problemText}`,
        `当前边界：${card?.boundaries || agent.share_boundary}`,
        ...(myKnowledge.length
          ? myKnowledge.map((k) => `已有资料依据 [${k.id}]《${k.title}》：${k.content.slice(0, 75)}`)
          : ["当前个人知识库为空，建议先通过上方「知乎 CLI 真实检索」补充一手社区证据。"]),
      ],
      open_questions: [
        "该问题中哪些前提已有实测/文献依据，哪些仍属于待检验假设？",
        "若暂未匹配到合作者，最小可独立验证的对照基线是什么？",
      ],
      epistemic_note:
        "本卡片为冷启动阶段独立研究整理产物（不依赖匹配对象），未运行实验前均标注为待验证。",
    };

    db.prepare(`
      INSERT INTO artifacts (
        id, workspace_id, owner_user_id, artifact_type, title, summary,
        is_schematic, payload_json, source_refs_json, created_at, updated_at
      ) VALUES (?, NULL, ?, 'knowledge_card', ?, ?, 1, ?, ?, ?, ?)
    `).run(
      cardArtId,
      userId,
      `冷启动研究卡：${problemText.slice(0, 28)}`,
      "无匹配对象时由个人 Agent 独立整理的问题拆解、已有知识依据与待验证清单。",
      JSON.stringify(researchCardPayload),
      JSON.stringify(myKnowledge.map((k) => k.id)),
      now,
      now
    );

    const diagramPayload = {
      nodes: [
        { id: "p1", label: `核心问题\n${problemText.slice(0, 22)}...`, group: "problem" },
        {
          id: "e1",
          label: `已有知识依据\n(${myKnowledge.length} 份资料)`,
          group: "evidence",
        },
        { id: "h1", label: "待验证假设\n与边界条件", group: "hypothesis" },
        { id: "v1", label: "下一步行动\n补证据 / 找互补", group: "action" },
      ],
      edges: [
        { from: "p1", to: "e1", label: "检索本人知识库" },
        { from: "e1", to: "h1", label: "区分事实与推断" },
        { from: "h1", to: "v1", label: "沉淀最小验证计划" },
      ],
      note: "低注意力可视化问题图谱：帮助你在冷启动阶段快速看清问题结构、已有依据与缺口。",
    };

    db.prepare(`
      INSERT INTO artifacts (
        id, workspace_id, owner_user_id, artifact_type, title, summary,
        is_schematic, payload_json, source_refs_json, created_at, updated_at
      ) VALUES (?, NULL, ?, 'diagram_2d', ?, ?, 1, ?, ?, ?, ?)
    `).run(
      diagramArtId,
      userId,
      `问题结构图谱：${problemText.slice(0, 26)}`,
      "以二维结构化图谱可视化呈现问题、已有依据、待验证假设与下一步行动，降低阅读与思考负荷。",
      JSON.stringify(diagramPayload),
      JSON.stringify(myKnowledge.map((k) => k.id)),
      now,
      now
    );

    logAudit({
      actorUserId: userId,
      action: "solo_research_pack_generated",
      targetType: "artifact",
      targetId: cardArtId,
      allowed: true,
      detail: `冷启动独立研究：生成知识卡 ${cardArtId} 与 2D 问题结构图谱 ${diagramArtId}`,
    });

    return NextResponse.json({
      knowledgeCardId: cardArtId,
      diagramId: diagramArtId,
      usedKnowledgeCount: myKnowledge.length,
    });
  }

  return NextResponse.json({ error: "不支持的操作" }, { status: 400 });
}
