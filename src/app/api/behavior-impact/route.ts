import { NextResponse } from "next/server";
import { discoverCandidates } from "@/lib/a2a-engine";
import { getDb } from "@/lib/db";
import { retrieveMemories } from "@/lib/memory-engine";
import { getCurrentUserId } from "@/lib/security";
import type { AgentProfile, MemoryItem } from "@/lib/types";

/**
 * Returns a live Memory -> Behavior Impact snapshot for the current user:
 * - Active memories currently driving behavior
 * - Superseded memories no longer used
 * - Live top candidate match & score driven by current active memories
 * - Simulated inbound reception policy summary (whether implementation/outsourcing requests are accepted or auto-declined)
 */
export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile | undefined;

  if (!agent) {
    return NextResponse.json({ error: "Agent 不存在" }, { status: 404 });
  }

  const activePublic = retrieveMemories({
    actorUserId: "behavior_inspector",
    targetUserId: userId,
    query: agent.current_problem,
    forExternalDiscovery: true,
    limit: 6,
  });

  const superseded = db
    .prepare(
      "SELECT id, content, recorded_at FROM memories WHERE owner_type = 'user' AND owner_id = ? AND status = 'superseded' ORDER BY recorded_at DESC LIMIT 4"
    )
    .all(userId) as Array<Pick<MemoryItem, "id" | "content" | "recorded_at">>;

  const candidates = discoverCandidates(userId);
  const topCandidate = candidates[0] || null;

  const activeText = activePublic.memories.map((m) => m.content).join(" ");
  const restrictsImpl = /(只做文献|暂不接.*实验|暂时不接.*实验|不接.*外包|不承接代码|不做硬件实现)/.test(
    `${agent.share_boundary} ${activeText}`
  );

  return NextResponse.json({
    longTermMemoryEnabled: Boolean(agent.long_term_memory_enabled),
    activePublicCount: activePublic.memories.length,
    activePublicHighlights: activePublic.memories.slice(0, 3).map((m) => ({
      id: m.id,
      content: m.content,
      supersedes_id: m.supersedes_id,
    })),
    supersededCount: superseded.length,
    supersededList: superseded,
    topRecommendation: topCandidate
      ? {
          userName: topCandidate.userName,
          agentName: topCandidate.agentName,
          score: topCandidate.score,
          primaryReason: topCandidate.complementaryReasons[0] || "",
        }
      : null,
    inboundPolicyVerdict: restrictsImpl
      ? "检测到当前有效记忆/边界包含「仅文献/不接实验或外包」→ 来访接待台将自动婉拒此类请求"
      : "当前开放跨学科建模与联合实验基线讨论 → 高互补来访将整理简报转交真人",
    restrictsImpl,
  });
}
