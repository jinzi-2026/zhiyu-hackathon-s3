import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import {
  confirmMemory,
  deleteMemory,
  invalidateDiscoveryCache,
  retrieveMemories,
  revokeMemorySharing,
  supersedeMemory,
} from "@/lib/memory-engine";
import { getCurrentUserId, logAudit } from "@/lib/security";
import type { MemoryItem, MemoryType, VisibilityScope } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const { searchParams } = new URL(request.url);
  const previewQuery = searchParams.get("previewQuery");

  const memories = db
    .prepare(
      `SELECT * FROM memories
       WHERE owner_type = 'user' AND owner_id = ?
       ORDER BY
         CASE status
           WHEN 'conflict' THEN 0
           WHEN 'pending_confirm' THEN 1
           WHEN 'active' THEN 2
           WHEN 'revoked' THEN 3
           ELSE 4
         END,
         recorded_at DESC`
    )
    .all(userId) as unknown as MemoryItem[];

  const agent = db
    .prepare("SELECT long_term_memory_enabled, discovery_enabled, current_problem FROM agents WHERE user_id = ?")
    .get(userId) as { long_term_memory_enabled: number; discovery_enabled: number; current_problem: string } | undefined;

  let retrievalPreview = null;
  if (previewQuery !== null) {
    retrievalPreview = retrieveMemories({
      actorUserId: userId,
      targetUserId: userId,
      query: previewQuery || agent?.current_problem || "",
      forExternalDiscovery: false,
      limit: 6,
    });
  }

  return NextResponse.json({
    memories,
    longTermMemoryEnabled: Boolean(agent?.long_term_memory_enabled),
    discoveryEnabled: Boolean(agent?.discovery_enabled),
    retrievalPreview,
  });
}

export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    action: "confirm" | "supersede" | "revoke" | "delete" | "update_visibility" | "create";
    memoryId?: string;
    visibility?: VisibilityScope;
    content?: string;
    memoryType?: MemoryType;
    supersedeOldId?: string | null;
  };

  if (body.action === "confirm" && body.memoryId) {
    const updated = confirmMemory({
      userId,
      memoryId: body.memoryId,
      visibility: body.visibility || "private",
      editedContent: body.content,
      supersedeOldId: body.supersedeOldId,
    });
    if (!updated) return NextResponse.json({ error: "记忆不存在或无权限" }, { status: 404 });
    return NextResponse.json({ memory: updated });
  }

  if (body.action === "supersede" && body.memoryId && body.content) {
    const created = supersedeMemory({
      userId,
      oldMemoryId: body.memoryId,
      newContent: body.content,
      visibility: body.visibility || "discoverable",
    });
    if (!created) return NextResponse.json({ error: "旧记忆不存在或无权限" }, { status: 404 });
    return NextResponse.json({ memory: created });
  }

  if (body.action === "revoke" && body.memoryId) {
    const result = revokeMemorySharing(userId, body.memoryId);
    if (!result.memory) return NextResponse.json({ error: "记忆不存在或无权限" }, { status: 404 });
    return NextResponse.json(result);
  }

  if (body.action === "delete" && body.memoryId) {
    const ok = deleteMemory(userId, body.memoryId);
    return NextResponse.json({ deleted: ok });
  }

  if (body.action === "update_visibility" && body.memoryId && body.visibility) {
    const existing = db
      .prepare("SELECT * FROM memories WHERE id = ? AND owner_id = ?")
      .get(body.memoryId, userId) as unknown as MemoryItem | undefined;
    if (!existing) return NextResponse.json({ error: "记忆不存在或无权限" }, { status: 404 });
    db.prepare("UPDATE memories SET visibility = ? WHERE id = ? AND owner_id = ?").run(
      body.visibility,
      body.memoryId,
      userId
    );
    invalidateDiscoveryCache(userId);
    logAudit({
      actorUserId: userId,
      action: "memory_visibility_change",
      targetType: "memory",
      targetId: body.memoryId,
      allowed: true,
      detail: `修改记忆可见范围：${existing.visibility} -> ${body.visibility}`,
    });
    const updated = db.prepare("SELECT * FROM memories WHERE id = ?").get(body.memoryId);
    return NextResponse.json({ memory: updated });
  }

  if (body.action === "create" && body.content) {
    const id = uid("mem");
    const now = nowIso();
    db.prepare(`
      INSERT INTO memories (
        id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
        visibility, source_ref_type, source_ref_id, source_excerpt,
        event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
      ) VALUES (?, 'user', ?, ?, ?, 'active', 'user_stated', ?, 'user_manual', NULL, '用户主动录入', ?, ?, NULL, NULL, '[]', NULL)
    `).run(
      id,
      userId,
      body.memoryType || "long_term_profile",
      body.content.trim(),
      body.visibility || "private",
      now,
      now
    );
    invalidateDiscoveryCache(userId);
    logAudit({
      actorUserId: userId,
      action: "memory_create_manual",
      targetType: "memory",
      targetId: id,
      allowed: true,
      detail: `用户主动添加记忆（可见=${body.visibility || "private"}）`,
    });
    const created = db.prepare("SELECT * FROM memories WHERE id = ?").get(id);
    return NextResponse.json({ memory: created });
  }

  return NextResponse.json({ error: "无效操作" }, { status: 400 });
}
