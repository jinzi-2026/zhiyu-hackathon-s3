import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, nowIso, uid } from "@/lib/db";
import { invalidateDiscoveryCache } from "@/lib/memory-engine";
import { getCurrentUserId, logAudit } from "@/lib/security";
import type { AgentProfile, SkillItem } from "@/lib/types";

const UpdateAgentSchema = z.object({
  agent_name: z.string().min(1).max(60).optional(),
  headline: z.string().min(1).max(120).optional(),
  bio: z.string().max(600).optional(),
  current_problem: z.string().max(600).optional(),
  preferences: z.string().max(600).optional(),
  share_boundary: z.string().max(600).optional(),
  long_term_memory_enabled: z.boolean().optional(),
  discovery_enabled: z.boolean().optional(),
  auto_prechat_enabled: z.boolean().optional(),
  max_prechat_rounds: z.number().int().min(1).max(5).optional(),
  max_prechat_budget_usd: z.number().min(0.01).max(1).optional(),
  autonomy_level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
  daily_patrol_limit: z.number().int().min(1).max(6).optional(),
  auto_connect_threshold: z.number().int().min(50).max(95).optional(),
  open_explore_style: z.enum(["focused", "balanced", "cross_domain"]).optional(),
});

const CreateAgentSchema = z.object({
  user_name: z.string().min(1).max(40),
  agent_name: z.string().min(1).max(60),
  headline: z.string().min(1).max(120),
  bio: z.string().min(1).max(600),
  current_problem: z.string().min(1).max(600),
  preferences: z.string().max(600).default("注重依据与边界"),
  share_boundary: z.string().max(600).default("仅对外共享已确认的公开记忆"),
});

const CreateSkillSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().min(1).max(300),
  input_schema: z.string().min(1).max(300),
  output_schema: z.string().min(1).max(300),
  execution_condition: z.string().min(1).max(300),
  verification_level: z
    .enum(["self_declared", "evidence_backed", "execution_verified"])
    .default("self_declared"),
  evidence_ref: z.string().max(120).optional(),
  visibility: z.enum(["private", "discoverable"]).default("discoverable"),
});

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;
  const skills = db
    .prepare("SELECT * FROM skills WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as unknown as SkillItem[];

  return NextResponse.json({ agent, skills });
}

export async function PATCH(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = await request.json();
  const parsed = UpdateAgentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const current = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;
  if (!current) {
    return NextResponse.json({ error: "Agent 不存在" }, { status: 404 });
  }

  const d = parsed.data;
  db.prepare(`
    UPDATE agents
    SET agent_name = ?,
        headline = ?,
        bio = ?,
        current_problem = ?,
        preferences = ?,
        share_boundary = ?,
        long_term_memory_enabled = ?,
        discovery_enabled = ?,
        auto_prechat_enabled = ?,
        max_prechat_rounds = ?,
        max_prechat_budget_usd = ?,
        autonomy_level = ?,
        daily_patrol_limit = ?,
        auto_connect_threshold = ?,
        open_explore_style = ?,
        updated_at = ?
    WHERE user_id = ?
  `).run(
    d.agent_name ?? current.agent_name,
    d.headline ?? current.headline,
    d.bio ?? current.bio,
    d.current_problem ?? current.current_problem,
    d.preferences ?? current.preferences,
    d.share_boundary ?? current.share_boundary,
    d.long_term_memory_enabled !== undefined
      ? d.long_term_memory_enabled
        ? 1
        : 0
      : current.long_term_memory_enabled,
    d.discovery_enabled !== undefined
      ? d.discovery_enabled
        ? 1
        : 0
      : current.discovery_enabled,
    d.auto_prechat_enabled !== undefined
      ? d.auto_prechat_enabled
        ? 1
        : 0
      : current.auto_prechat_enabled,
    d.max_prechat_rounds ?? current.max_prechat_rounds,
    d.max_prechat_budget_usd ?? current.max_prechat_budget_usd,
    d.autonomy_level ?? current.autonomy_level ?? 2,
    d.daily_patrol_limit ?? current.daily_patrol_limit ?? 3,
    d.auto_connect_threshold ?? current.auto_connect_threshold ?? 75,
    d.open_explore_style ?? current.open_explore_style ?? "balanced",
    nowIso(),
    userId
  );

  invalidateDiscoveryCache(userId);
  logAudit({
    actorUserId: userId,
    action: "agent_update",
    targetType: "agent",
    targetId: current.id,
    allowed: true,
    detail: `更新个人 Agent 配置（自主权限=L${d.autonomy_level ?? current.autonomy_level ?? 2}，探索风格=${d.open_explore_style ?? current.open_explore_style ?? "balanced"}）`,
  });

  const updated = db.prepare("SELECT * FROM agents WHERE user_id = ?").get(userId);
  return NextResponse.json({ agent: updated });
}

export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as { action?: string; [k: string]: unknown };

  if (body.action === "create_skill") {
    const parsed = CreateSkillSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const id = uid("skill");
    const d = parsed.data;
    db.prepare(`
      INSERT INTO skills (
        id, user_id, name, description, input_schema, output_schema,
        execution_condition, verification_level, evidence_ref, execution_count, visibility, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      id,
      userId,
      d.name,
      d.description,
      d.input_schema,
      d.output_schema,
      d.execution_condition,
      d.verification_level,
      d.evidence_ref ?? null,
      d.visibility,
      nowIso()
    );
    logAudit({
      actorUserId: userId,
      action: "skill_create",
      targetType: "skill",
      targetId: id,
      allowed: true,
      detail: `新增 Skill：${d.name}（验证级别：${d.verification_level}）`,
    });
    const skill = db.prepare("SELECT * FROM skills WHERE id = ?").get(id);
    return NextResponse.json({ skill });
  }

  // Create a brand new Personal Agent (for 3-minute demo flow)
  const parsed = CreateAgentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const d = parsed.data;
  const newUserId = uid("user");
  const newAgentId = uid("agent");
  const now = nowIso();
  const colors = ["#2563eb", "#059669", "#7c3aed", "#d97706", "#db2777"];
  const color = colors[Math.floor(Math.random() * colors.length)];

  db.prepare(`
    INSERT INTO agents (
      id, user_id, user_name, agent_name, headline, bio, current_problem,
      preferences, share_boundary, long_term_memory_enabled, discovery_enabled,
      auto_prechat_enabled, max_prechat_rounds, max_prechat_budget_usd,
      avatar_color, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 4, 0.08, ?, ?, ?)
  `).run(
    newAgentId,
    newUserId,
    d.user_name,
    d.agent_name,
    d.headline,
    d.bio,
    d.current_problem,
    d.preferences,
    d.share_boundary,
    color,
    now,
    now
  );

  // Create a pending goal memory (requires user confirmation)
  db.prepare(`
    INSERT INTO memories (
      id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
      visibility, source_ref_type, source_ref_id, source_excerpt,
      event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
    ) VALUES (?, 'user', ?, 'active_goal', ?, 'pending_confirm', 'user_stated', 'private', 'agent_profile', ?, ?, ?, ?, NULL, NULL, '[]', NULL)
  `).run(
    uid("mem"),
    newUserId,
    `当前目标：${d.current_problem}`,
    newAgentId,
    d.current_problem.slice(0, 120),
    now,
    now
  );

  logAudit({
    actorUserId: newUserId,
    action: "agent_create",
    targetType: "agent",
    targetId: newAgentId,
    allowed: true,
    detail: `创建新个人 Agent：${d.agent_name}（所属用户 ${d.user_name}）`,
  });

  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(newAgentId);
  return NextResponse.json({ agent, userId: newUserId });
}
