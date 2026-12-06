import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  promoteSymposiumToWorkspace,
  proposeIdeaFromExperience,
  runFarNorthSymposium,
} from "@/lib/far-north-engine";
import { getCurrentUserId } from "@/lib/security";
import type { FarNorthSession, FarNorthTurn } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);

  const sessions = db
    .prepare("SELECT * FROM far_north_sessions ORDER BY created_at DESC LIMIT 10")
    .all() as unknown as FarNorthSession[];

  const turnsBySession: Record<string, FarNorthTurn[]> = {};
  for (const s of sessions) {
    turnsBySession[s.id] = db
      .prepare("SELECT * FROM far_north_turns WHERE session_id = ? ORDER BY turn_order ASC")
      .all(s.id) as unknown as FarNorthTurn[];
  }

  return NextResponse.json({ userId, sessions, turnsBySession });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    action: "propose_idea" | "run_symposium" | "promote_to_workspace";
    customIdea?: string;
    sessionId?: string;
    explorationMode?: "convergent" | "divergent_paradigm";
    targetRounds?: number;
    tokenBudget?: number;
  };

  try {
    if (body.action === "propose_idea") {
      const draft = proposeIdeaFromExperience(userId);
      return NextResponse.json(draft);
    }

    if (body.action === "run_symposium") {
      const result = runFarNorthSymposium({
        proposerUserId: userId,
        customIdea: body.customIdea,
        explorationMode: body.explorationMode,
        targetRounds: body.targetRounds,
        tokenBudget: body.tokenBudget,
      });
      return NextResponse.json(result);
    }

    if (body.action === "promote_to_workspace" && body.sessionId) {
      const workspaceId = promoteSymposiumToWorkspace(userId, body.sessionId);
      return NextResponse.json({ workspaceId });
    }

    return NextResponse.json({ error: "不支持的极北之地操作" }, { status: 400 });
  } catch (e: unknown) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "极北之地操作失败" },
      { status: 400 }
    );
  }
}
