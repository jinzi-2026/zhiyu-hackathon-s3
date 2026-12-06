import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { discoverCandidates, runA2APrechat } from "@/lib/a2a-engine";
import { getCurrentMode, getCurrentUserId, logAudit } from "@/lib/security";
import type { A2AMessage, A2ASession, AgentProfile, OpportunityCard } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const candidates = discoverCandidates(userId);

  const sessions = db
    .prepare(
      `SELECT * FROM a2a_sessions
       WHERE initiator_user_id = ? OR target_user_id = ?
       ORDER BY created_at DESC LIMIT 12`
    )
    .all(userId, userId) as unknown as A2ASession[];

  const sessionIds = sessions.map((s) => s.id);
  const messagesBySession: Record<string, A2AMessage[]> = {};
  for (const sid of sessionIds) {
    messagesBySession[sid] = db
      .prepare("SELECT * FROM a2a_messages WHERE session_id = ? ORDER BY round_num ASC, created_at ASC")
      .all(sid) as unknown as A2AMessage[];
  }

  const opportunities = db
    .prepare(
      `SELECT * FROM opportunity_cards
       WHERE recipient_user_id = ?
       ORDER BY created_at DESC LIMIT 15`
    )
    .all(userId) as unknown as OpportunityCard[];

  return NextResponse.json({
    candidates,
    sessions,
    messagesBySession,
    opportunities,
  });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId(request);
  const mode = await getCurrentMode(request);
  const body = (await request.json()) as {
    targetUserId: string;
    maxRounds?: number;
    maxBudgetUsd?: number;
    simulatePeerRejection?: boolean;
  };

  if (!body.targetUserId) {
    return NextResponse.json({ error: "缺少 targetUserId" }, { status: 400 });
  }

  try {
    const result = await runA2APrechat({
      initiatorUserId: userId,
      targetUserId: body.targetUserId,
      mode,
      maxRoundsOverride: body.maxRounds,
      maxBudgetOverride: body.maxBudgetUsd,
      simulatePeerRejection: body.simulatePeerRejection,
    });
    return NextResponse.json(result);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    opportunityId: string;
    decision: "accepted" | "ignored" | "rejected";
    openingMessage?: string;
  };

  const opp = db
    .prepare("SELECT * FROM opportunity_cards WHERE id = ? AND recipient_user_id = ?")
    .get(body.opportunityId, userId) as unknown as OpportunityCard | undefined;
  if (!opp) {
    return NextResponse.json({ error: "机会卡片不存在或无权限" }, { status: 404 });
  }

  const now = nowIso();

  if (body.decision === "rejected") {
    db.prepare(
      "UPDATE opportunity_cards SET status = 'rejected', updated_at = ? WHERE id = ?"
    ).run(now, opp.id);

    // Non-harassment cooldown; never records personality/capability judgment
    db.prepare(`
      INSERT OR REPLACE INTO rejection_cooldowns (id, initiator_user_id, target_user_id, reason, created_at)
      VALUES (?, ?, ?, '用户本次选择不继续，启用防重复打扰冷却', ?)
    `).run(uid("cool"), userId, opp.peer_user_id, now);

    logAudit({
      actorUserId: userId,
      action: "opportunity_reject",
      targetType: "opportunity",
      targetId: opp.id,
      allowed: true,
      detail: `用户拒绝机会卡片（对方 ${opp.peer_user_id}），已写入防骚扰冷却且不生成负面人物评价`,
    });

    return NextResponse.json({ status: "rejected" });
  }

  if (body.decision === "ignored") {
    db.prepare(
      "UPDATE opportunity_cards SET status = 'ignored', updated_at = ? WHERE id = ?"
    ).run(now, opp.id);
    return NextResponse.json({ status: "ignored" });
  }

  // Accepted -> create a dedicated collaborative Research Workspace!
  const selfAgent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile;
  const peerAgent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(opp.peer_user_id) as unknown as AgentProfile;

  const workspaceId = uid("ws");
  const wsTitle = `${selfAgent.user_name} × ${peerAgent.user_name}：跨领域联合研究空间`;
  const problemDef = `基于双方 Agent 预交流对齐的核心问题：结合「${selfAgent.headline.split("/")[0].trim()}」与「${peerAgent.headline.split("/")[0].trim()}」，建立可检验的联合基线与实验验证计划。`;

  db.prepare(`
    INSERT INTO workspaces (
      id, title, problem_definition, creator_user_id, participant_user_ids_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(
    workspaceId,
    wsTitle,
    problemDef,
    userId,
    JSON.stringify([userId, opp.peer_user_id]),
    now,
    now
  );

  // Seed initial structured opening messages (clear speaker identity)
  const insertMsg = db.prepare(`
    INSERT INTO workspace_messages (
      id, workspace_id, sender_type, sender_user_id, sender_label, content, citations_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertMsg.run(
    uid("wmsg"),
    workspaceId,
    "system",
    "system",
    "协作空间规则",
    "本空间拥有独立共享记录，讨论内容不会自动写入任何参与者的个人长期记忆；结束时需经本人勾选确认后才写回。",
    "[]",
    now
  );

  insertMsg.run(
    uid("wmsg"),
    workspaceId,
    "human",
    userId,
    `${selfAgent.user_name}（真人）`,
    body.openingMessage?.trim() || opp.suggested_opening,
    opp.used_sources_json,
    now
  );

  // Seed initial research workbench stages
  const insertCard = db.prepare(`
    INSERT INTO workspace_research_cards (
      id, workspace_id, stage, title, content, epistemic_tag, source_ref, author_label, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertCard.run(
    uid("rc"),
    workspaceId,
    "problem",
    "共同问题定义",
    problemDef,
    "user_stated",
    `机会卡片 ${opp.id}`,
    `${selfAgent.user_name}（真人发起）`,
    now
  );

  insertCard.run(
    uid("rc"),
    workspaceId,
    "evidence",
    "已知公开证据边界",
    `1) ${selfAgent.user_name} 提供公开建模笔记与约束；2) ${peerAgent.user_name} 提供公开场景约束。注意：均尚未执行联合硬件实测。`,
    "evidence_backed",
    `A2A 会话 ${opp.session_id}`,
    "双方 Agent 预交流整理",
    now
  );

  db.prepare(
    "UPDATE opportunity_cards SET status = 'accepted', workspace_id = ?, updated_at = ? WHERE id = ?"
  ).run(workspaceId, now, opp.id);

  logAudit({
    actorUserId: userId,
    action: "opportunity_accept_create_workspace",
    targetType: "workspace",
    targetId: workspaceId,
    allowed: true,
    detail: `接受机会卡片并创建协作空间 ${workspaceId}（参与者：${userId}, ${opp.peer_user_id}）`,
  });

  return NextResponse.json({ status: "accepted", workspaceId });
}
