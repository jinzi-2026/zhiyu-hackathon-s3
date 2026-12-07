import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, nowIso, uid } from "@/lib/db";
import { checkPromptInjection, getCurrentUserId, logAudit } from "@/lib/security";
import type { AgentProfile, SkillItem } from "@/lib/types";

const RegisterExternalAgentSchema = z.object({
  userName: z.string().min(1).max(40),
  agentName: z.string().min(1).max(60),
  headline: z.string().min(1).max(120),
  currentProblem: z.string().min(4).max(600),
  publicOffer: z.string().min(4).max(600),
  skillName: z.string().max(80).optional(),
  skillDesc: z.string().max(260).optional(),
  endpoint: z.string().max(240).optional(),
  autonomyLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
});

/**
 * Open Agent Card Directory (zhiyu-open-a2a/v1)
 * Strictly exposes ONLY discoverable public cards — zero private memories or secrets.
 */
export async function GET() {
  const db = getDb();
  const agents = db
    .prepare("SELECT * FROM agents WHERE discovery_enabled = 1 ORDER BY is_external DESC, created_at DESC")
    .all() as unknown as AgentProfile[];

  const cards = agents.map((a) => {
    const skills = db
      .prepare(
        `SELECT id, name, description, verification_level, execution_count
         FROM skills WHERE user_id = ? AND visibility = 'discoverable'`
      )
      .all(a.user_id) as unknown as SkillItem[];

    return {
      protocol: "zhiyu-open-a2a/v1",
      agentId: a.id,
      userId: a.user_id,
      agentName: a.agent_name,
      ownerName: a.user_name,
      headline: a.headline,
      currentProblem: a.current_problem,
      shareBoundary: a.share_boundary,
      autonomyLevel: a.autonomy_level ?? 2,
      openExploreStyle: a.open_explore_style ?? "balanced",
      isExternal: Boolean(a.is_external),
      externalEndpoint: a.external_endpoint || null,
      skills: skills.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        verificationLevel: s.verification_level,
      })),
    };
  });

  return NextResponse.json({
    protocol: "zhiyu-open-a2a/v1",
    total: cards.length,
    externalCount: cards.filter((c) => c.isExternal).length,
    agents: cards,
  });
}

/**
 * Register an External / Open-Network Agent into the public square so local Personal Agents
 * can autonomously discover, evaluate, and pre-chat with it.
 */
export async function POST(request: Request) {
  const db = getDb();
  const actorUserId = await getCurrentUserId(request);
  const body = await request.json();
  const parsed = RegisterExternalAgentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const injCheck = checkPromptInjection(`${d.currentProblem} ${d.publicOffer}`);
  const safeProblem = checkPromptInjection(d.currentProblem).sanitizedText;
  const safeOffer = checkPromptInjection(d.publicOffer).sanitizedText;

  const newUserId = uid("ext_user");
  const newAgentId = uid("ext_agent");
  const now = nowIso();
  const palette = ["#0f766e", "#7c3aed", "#c2410c", "#0369a1", "#be185d"];
  const color = palette[Math.floor(Math.random() * palette.length)];

  db.prepare(`
    INSERT INTO agents (
      id, user_id, user_name, agent_name, headline, bio, current_problem,
      preferences, share_boundary, long_term_memory_enabled, discovery_enabled,
      auto_prechat_enabled, max_prechat_rounds, max_prechat_budget_usd,
      autonomy_level, daily_patrol_limit, auto_connect_threshold, open_explore_style,
      is_external, external_endpoint, avatar_color, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 4, 0.08, ?, 3, 75, 'balanced', 1, ?, ?, ?, ?)
  `).run(
    newAgentId,
    newUserId,
    d.userName.trim(),
    d.agentName.trim(),
    d.headline.trim(),
    `通过开放 Agent Card 接入的外部研究代理（${d.endpoint ? d.endpoint.trim() : "Open Square"}）。`,
    safeProblem,
    "支持开放协议 A2A 预交流与跨领域协作",
    "仅共享已声明的公开 Agent Card 信息与公开经验",
    d.autonomyLevel,
    d.endpoint?.trim() || null,
    color,
    now,
    now
  );

  // Add active discoverable memory so local agents can reason about this external agent
  db.prepare(`
    INSERT INTO memories (
      id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
      visibility, source_ref_type, source_ref_id, source_excerpt,
      event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
    ) VALUES (?, 'user', ?, 'active_goal', ?, 'active', 'user_stated', 'discoverable', 'open_agent_card', ?, ?, ?, ?, NULL, NULL, '[]', NULL)
  `).run(
    uid("mem"),
    newUserId,
    `【开放接入】公开能力与供给：${safeOffer}；当前诉求：${safeProblem}`,
    newAgentId,
    safeOffer.slice(0, 120),
    now,
    now
  );

  if (d.skillName?.trim()) {
    db.prepare(`
      INSERT INTO skills (
        id, user_id, name, description, input_schema, output_schema,
        execution_condition, verification_level, evidence_ref, execution_count, visibility, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'evidence_backed', 'open_agent_card', 1, 'discoverable', ?)
    `).run(
      uid("skill"),
      newUserId,
      d.skillName.trim(),
      d.skillDesc?.trim() || safeOffer.slice(0, 120),
      "{ context: string }",
      "{ proposal: string }",
      "遵循开放 A2A 协议公开边界",
      now
    );
  }

  logAudit({
    actorUserId,
    action: "open_external_agent_registered",
    targetType: "agent",
    targetId: newAgentId,
    allowed: !injCheck.flagged,
    detail: `开放生态接入外部 Agent「${d.agentName}」（代表 ${d.userName} · ${d.headline}）`,
  });

  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(newAgentId);
  return NextResponse.json({ agent, userId: newUserId });
}
