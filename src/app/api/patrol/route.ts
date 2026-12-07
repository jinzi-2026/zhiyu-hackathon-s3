import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { buildCognitionBrief, runAutonomousPatrol } from "@/lib/patrol-engine";
import { getCurrentMode, getCurrentUserId } from "@/lib/security";
import type { AgentProfile, ExploreStyle, PatrolRun } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;

  if (!agent) {
    return NextResponse.json({ error: "Agent 不存在" }, { status: 404 });
  }

  const cognitionBrief = buildCognitionBrief(userId);
  const runs = db
    .prepare(
      `SELECT * FROM patrol_runs
       WHERE owner_user_id = ?
       ORDER BY created_at DESC LIMIT 10`
    )
    .all(userId) as unknown as PatrolRun[];

  return NextResponse.json({
    autonomyPolicy: {
      autonomyLevel: agent.autonomy_level ?? 2,
      dailyPatrolLimit: agent.daily_patrol_limit ?? 3,
      autoConnectThreshold: agent.auto_connect_threshold ?? 75,
      openExploreStyle: agent.open_explore_style ?? "balanced",
      discoveryEnabled: Boolean(agent.discovery_enabled),
      autoPrechatEnabled: Boolean(agent.auto_prechat_enabled),
    },
    cognitionBrief,
    runs,
  });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId(request);
  const mode = await getCurrentMode(request);
  let body: {
    exploreStyle?: ExploreStyle;
    maxContacts?: number;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // allow empty POST body
  }

  try {
    const result = await runAutonomousPatrol({
      userId,
      mode,
      exploreStyleOverride: body.exploreStyle,
      maxContactsOverride: body.maxContacts,
    });
    return NextResponse.json(result);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
