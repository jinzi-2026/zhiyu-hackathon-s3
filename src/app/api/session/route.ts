import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  APP_MODE_COOKIE,
  DEMO_USER_COOKIE,
  getCurrentMode,
  getCurrentUserId,
  logAudit,
} from "@/lib/security";
import { getZhihuCliPath, isZhihuCliAvailable } from "@/lib/zhihu-cli";
import { getActiveOAuthSession, getZhihuOAuthConfigStatus } from "@/lib/zhihu-oauth";
import type { AgentProfile, AuditLog } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const mode = await getCurrentMode(request);

  const users = db
    .prepare("SELECT user_id, user_name, agent_name, headline, avatar_color FROM agents ORDER BY created_at ASC")
    .all() as Array<Pick<AgentProfile, "user_id" | "user_name" | "agent_name" | "headline" | "avatar_color">>;

  const currentAgent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;

  const auditLogs = db
    .prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 30")
    .all() as unknown as AuditLog[];

  const loopProgress = {
    hasDemandCard:
      (db.prepare("SELECT COUNT(*) as c FROM demand_cards WHERE user_id = ?").get(userId) as { c: number }).c > 0,
    activeMemories: (
      db
        .prepare("SELECT COUNT(*) as c FROM memories WHERE owner_type = 'user' AND owner_id = ? AND status = 'active'")
        .get(userId) as { c: number }
    ).c,
    pendingMemories: (
      db
        .prepare("SELECT COUNT(*) as c FROM memories WHERE owner_type = 'user' AND owner_id = ? AND status IN ('pending_confirm','conflict')")
        .get(userId) as { c: number }
    ).c,
    privateMemories: (
      db
        .prepare("SELECT COUNT(*) as c FROM memories WHERE owner_type = 'user' AND owner_id = ? AND visibility != 'discoverable'")
        .get(userId) as { c: number }
    ).c,
    socialInteractions:
      (db.prepare("SELECT COUNT(*) as c FROM a2a_sessions WHERE initiator_user_id = ? OR target_user_id = ?").get(userId, userId) as { c: number }).c +
      (db.prepare("SELECT COUNT(*) as c FROM inbound_inquiries WHERE host_user_id = ?").get(userId) as { c: number }).c,
    workspaces: (
      db.prepare("SELECT COUNT(*) as c FROM workspaces WHERE creator_user_id = ?").get(userId) as { c: number }
    ).c,
    artifacts: (
      db.prepare("SELECT COUNT(*) as c FROM artifacts WHERE owner_user_id = ?").get(userId) as { c: number }
    ).c,
  };

  const oauthConfig = getZhihuOAuthConfigStatus();
  const activeOAuth = await getActiveOAuthSession();

  return NextResponse.json({
    userId,
    mode,
    currentAgent,
    users,
    zhihuCli: {
      available: isZhihuCliAvailable(),
      path: getZhihuCliPath(),
    },
    zhihuOAuth: {
      ...oauthConfig,
      activeSession: activeOAuth,
    },
    hasLlmApiKey: Boolean(process.env.OPENAI_API_KEY),
    loopProgress,
    auditLogs,
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as { userId?: string; mode?: "demo" | "real" };
  const db = getDb();
  const res = NextResponse.json({ ok: true });

  if (body.userId) {
    const exists = db
      .prepare("SELECT user_id FROM agents WHERE user_id = ?")
      .get(body.userId) as { user_id: string } | undefined;
    if (!exists) {
      return NextResponse.json({ error: "目标演示用户不存在" }, { status: 404 });
    }
    res.cookies.set(DEMO_USER_COOKIE, body.userId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    logAudit({
      actorUserId: body.userId,
      action: "demo_identity_switch",
      targetType: "session",
      targetId: body.userId,
      allowed: true,
      detail: `演示身份切换至 ${body.userId}（仅用于本地演示，非生产级多用户认证）`,
    });
  }

  if (body.mode === "demo" || body.mode === "real") {
    res.cookies.set(APP_MODE_COOKIE, body.mode, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  }

  return res;
}
