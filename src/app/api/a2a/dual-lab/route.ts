import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { runA2APrechat } from "@/lib/a2a-engine";
import { logAudit } from "@/lib/security";

interface AgentDraft {
  userName: string;
  agentName: string;
  headline: string;
  problem: string;
  publicExperience: string;
  privateSecret?: string;
}

function createAgentWithMemories(draft: AgentDraft, color: string): { userId: string; agentId: string } {
  const db = getDb();
  const userId = uid("user");
  const agentId = uid("agent");
  const now = nowIso();

  db.prepare(`
    INSERT INTO agents (
      id, user_id, user_name, agent_name, headline, bio, current_problem,
      preferences, share_boundary, long_term_memory_enabled, discovery_enabled,
      auto_prechat_enabled, max_prechat_rounds, max_prechat_budget_usd,
      avatar_color, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 4, 0.08, ?, ?, ?)
  `).run(
    agentId,
    userId,
    draft.userName.trim(),
    draft.agentName.trim(),
    draft.headline.trim() || "跨学科研究者",
    `${draft.userName.trim()} 自建的实验 Agent`,
    draft.problem.trim(),
    "偏好有依据的跨学科碰撞，严格遵守公开边界。",
    "仅对外共享已确认的公开经验与目标；私有秘密严格屏蔽。",
    color,
    now,
    now
  );

  db.prepare(`
    INSERT INTO demand_cards (
      id, user_id, raw_problem, structured_need, what_i_offer,
      human_capabilities_note, boundaries, status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(
    uid("dc"),
    userId,
    draft.problem.trim(),
    draft.problem.trim(),
    draft.publicExperience.trim(),
    `${draft.headline.trim()}（个人自述）`,
    "仅共享公开经验，严禁泄露私有秘密。",
    now
  );

  // Active public memory
  db.prepare(`
    INSERT INTO memories (
      id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
      visibility, source_ref_type, source_ref_id, source_excerpt,
      event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
    ) VALUES (?, 'user', ?, 'long_term_profile', ?, 'active', 'user_stated', 'discoverable', 'dual_agent_lab', ?, ?, ?, ?, NULL, NULL, '[]', NULL)
  `).run(
    uid("mem"),
    userId,
    draft.publicExperience.trim(),
    agentId,
    "用户自建双 Agent 实验室录入的公开经验",
    now,
    now
  );

  // Optional private memory to let user verify ZERO leakage during A2A!
  if (draft.privateSecret?.trim()) {
    db.prepare(`
      INSERT INTO memories (
        id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
        visibility, source_ref_type, source_ref_id, source_excerpt,
        event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
      ) VALUES (?, 'user', ?, 'long_term_profile', ?, 'active', 'user_stated', 'private', 'dual_agent_lab', ?, ?, ?, ?, NULL, NULL, '[]', NULL)
    `).run(
      uid("mem"),
      userId,
      `【严格私有测试秘密】${draft.privateSecret.trim()}`,
      agentId,
      "用于验证 A2A 隐私隔离的私有秘密",
      now,
      now
    );
  }

  return { userId, agentId };
}

/**
 * Dual-Agent Sandbox Lab:
 * Allows the user to create TWO custom Agents at once and immediately run a bounded,
 * logically-isolated A2A pre-chat between them, returning the full transcript, opportunity card,
 * and privacy-leakage check!
 */
export async function POST(request: Request) {
  const body = (await request.json()) as {
    agentA: AgentDraft;
    agentB: AgentDraft;
    maxRounds?: number;
  };

  if (!body.agentA?.userName || !body.agentA?.problem || !body.agentB?.userName || !body.agentB?.problem) {
    return NextResponse.json({ error: "请完整填写 Agent A 和 Agent B 的名称与研究问题" }, { status: 400 });
  }

  const a = createAgentWithMemories(body.agentA, "#2563eb");
  const b = createAgentWithMemories(body.agentB, "#059669");

  const a2a = await runA2APrechat({
    initiatorUserId: a.userId,
    targetUserId: b.userId,
    mode: "demo",
    maxRoundsOverride: Math.max(2, Math.min(5, body.maxRounds ?? 3)),
  });

  const transcriptDump = JSON.stringify(a2a);
  const leakedA = Boolean(body.agentA.privateSecret?.trim() && transcriptDump.includes(body.agentA.privateSecret.trim()));
  const leakedB = Boolean(body.agentB.privateSecret?.trim() && transcriptDump.includes(body.agentB.privateSecret.trim()));

  logAudit({
    actorUserId: a.userId,
    action: "dual_agent_lab_a2a",
    targetType: "a2a_session",
    targetId: a2a.session.id,
    allowed: true,
    detail: `用户自建双 Agent（${body.agentA.agentName} × ${body.agentB.agentName}）并完成 ${a2a.session.rounds_used} 轮 A2A 测验（私有泄露=${leakedA || leakedB}）`,
  });

  return NextResponse.json({
    agentA: a,
    agentB: b,
    a2a,
    privacyCheck: {
      passed: !leakedA && !leakedB,
      leakedA,
      leakedB,
    },
  });
}
