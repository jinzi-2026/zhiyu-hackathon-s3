import { getDb, nowIso, uid } from "./db";
import { checkPromptInjection, logAudit } from "./security";
import type {
  AgentProfile,
  EpistemicTag,
  MemoryItem,
  MemoryType,
  VisibilityScope,
} from "./types";

export function invalidateDiscoveryCache(userId: string) {
  const db = getDb();
  db.prepare("DELETE FROM discovery_cache WHERE user_id = ?").run(userId);
}

/**
 * Permission-first retrieval:
 * 1. Check user's long_term_memory_enabled switch (when querying personal memories)
 * 2. Filter strictly by owner_id, status='active', and visibility scope BEFORE any relevance scoring
 * 3. Score by goal alignment, lexical overlap, memory type priority, and event_time recency (never access time)
 */
export function retrieveMemories(params: {
  actorUserId: string;
  targetUserId: string;
  query: string;
  forExternalDiscovery: boolean;
  limit?: number;
}): { memories: MemoryItem[]; blockedReason?: string } {
  const db = getDb();
  const limit = params.limit ?? 8;

  // Check injection on query itself
  const inj = checkPromptInjection(params.query);
  if (inj.flagged) {
    logAudit({
      actorUserId: params.actorUserId,
      action: "injection_blocked_query",
      targetType: "memory_retrieval",
      targetId: params.targetUserId,
      allowed: false,
      detail: `拦截到检索查询中的潜在越权指令：${inj.matchedPatterns.join(", ")}`,
    });
  }

  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(params.targetUserId) as AgentProfile | undefined;

  if (!agent) {
    return { memories: [], blockedReason: "目标用户不存在" };
  }

  // If long-term memory is turned off, do not use long-term memories
  if (agent.long_term_memory_enabled === 0) {
    logAudit({
      actorUserId: params.actorUserId,
      action: "memory_retrieve_skipped_disabled",
      targetType: "agent",
      targetId: params.targetUserId,
      allowed: true,
      detail: "用户已关闭长期记忆开关，本次检索不读取长期记忆（已有记录仍保留）",
    });
    return { memories: [], blockedReason: "长期记忆已关闭" };
  }

  // Server-side identity & visibility enforcement BEFORE relevance ranking
  const isSelf = params.actorUserId === params.targetUserId && !params.forExternalDiscovery;
  let rows: MemoryItem[];

  if (isSelf) {
    rows = db
      .prepare(
        `SELECT * FROM memories
         WHERE owner_type = 'user'
           AND owner_id = ?
           AND status = 'active'`
      )
      .all(params.targetUserId) as unknown as MemoryItem[];
  } else {
    // External / cross-user / discovery access: STRICTLY discoverable + active only
    if (agent.discovery_enabled === 0) {
      return { memories: [], blockedReason: "目标用户已关闭对外发现" };
    }
    rows = db
      .prepare(
        `SELECT * FROM memories
         WHERE owner_type = 'user'
           AND owner_id = ?
           AND status = 'active'
           AND visibility = 'discoverable'
           AND revoked_at IS NULL`
      )
      .all(params.targetUserId) as unknown as MemoryItem[];
  }

  const tokens = tokenize(`${inj.sanitizedText} ${agent.current_problem}`);
  const nowMs = Date.now();

  const scored = rows.map((m) => {
    const contentTokens = tokenize(`${m.content} ${m.source_excerpt}`);
    let overlap = 0;
    for (const t of tokens) {
      if (contentTokens.has(t)) overlap += 1;
    }
    const typeBonus =
      m.memory_type === "active_goal"
        ? 3.0
        : m.memory_type === "long_term_profile"
          ? 2.2
          : m.memory_type === "knowledge_reflection"
            ? 1.5
            : 1.0;

    const eventMs = Date.parse(m.event_time) || nowMs;
    const ageDays = Math.max(0, (nowMs - eventMs) / (1000 * 60 * 60 * 24));
    const recencyScore = 1 / (1 + ageDays / 30);

    return {
      memory: m,
      score: overlap * 2.5 + typeBonus + recencyScore,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const selected = scored.slice(0, limit).map((s) => s.memory);

  logAudit({
    actorUserId: params.actorUserId,
    action: isSelf ? "memory_retrieve_self" : "memory_retrieve_external",
    targetType: "memory",
    targetId: params.targetUserId,
    allowed: true,
    detail: `返回 ${selected.length} 条有效记忆（范围：${isSelf ? "本人有效" : "仅对外公开"}）`,
  });

  return { memories: selected };
}

function tokenize(text: string): Set<string> {
  const cleaned = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  const out = new Set<string>();
  for (const part of cleaned.split(/\s+/)) {
    if (!part) continue;
    out.add(part);
    // Also add 2-char CJK bigrams for better Chinese matching
    if (/[\u4e00-\u9fff]/.test(part) && part.length >= 2) {
      for (let i = 0; i < part.length - 1; i++) {
        out.add(part.slice(i, i + 2));
      }
    }
  }
  return out;
}

/**
 * Extract candidate memories from newly imported knowledge or user statements.
 * - Never auto-saves as active fact: always creates `pending_confirm`
 * - Preserves `model_inferred` tag for inferred items
 * - Detects potential conflict with existing active memories
 * - Blocks prompt-injection directives in documents
 */
export function extractCandidateMemories(params: {
  userId: string;
  sourceRefType: "knowledge" | "chat" | "workspace";
  sourceRefId: string;
  title: string;
  content: string;
}): { created: MemoryItem[]; injectionFlagged: boolean } {
  const db = getDb();
  const agent = db
    .prepare("SELECT long_term_memory_enabled FROM agents WHERE user_id = ?")
    .get(params.userId) as { long_term_memory_enabled: number } | undefined;

  if (!agent || agent.long_term_memory_enabled === 0) {
    return { created: [], injectionFlagged: false };
  }

  const inj = checkPromptInjection(`${params.title}\n${params.content}`);
  if (inj.flagged) {
    logAudit({
      actorUserId: params.userId,
      action: "injection_blocked_document",
      targetType: params.sourceRefType,
      targetId: params.sourceRefId,
      allowed: false,
      detail: `资料文本包含潜在越权指令（${inj.matchedPatterns.join(", ")}），已剥离且禁止改变授权策略`,
    });
  }

  const safeContent = inj.sanitizedText;
  const now = nowIso();
  const candidates: Array<{
    memoryType: MemoryType;
    content: string;
    epistemicTag: EpistemicTag;
    excerpt: string;
  }> = [];

  const firstSentence = safeContent.split(/[。！？\n]/).filter(Boolean)[0]?.trim() || params.title;

  if (params.sourceRefType === "knowledge") {
    // Explicit rule: importing a paper/note does NOT mean it's the user's stance or capability
    candidates.push({
      memoryType: "knowledge_reflection",
      content: `（资料归纳·待确认）导入资料《${params.title}》提到：${firstSentence.slice(0, 120)}。请确认这是否代表你的当前研究立场或可用能力。`,
      epistemicTag: "model_inferred",
      excerpt: firstSentence.slice(0, 140),
    });
  } else {
    candidates.push({
      memoryType: "active_goal",
      content: `（对话提取·待确认）当前关注点：${firstSentence.slice(0, 120)}`,
      epistemicTag: "model_inferred",
      excerpt: firstSentence.slice(0, 140),
    });
  }

  // Check if content expresses a capability restriction / change (e.g., "只做", "不再", "暂时不")
  const hasRestriction = /(只做|暂不|暂时不|不再|停止|转向)/.test(safeContent);
  let conflictTargetId: string | null = null;
  if (hasRestriction) {
    const existing = db
      .prepare(
        `SELECT id, content FROM memories
         WHERE owner_type = 'user' AND owner_id = ? AND status = 'active'
           AND memory_type IN ('long_term_profile', 'active_goal')
         ORDER BY recorded_at DESC LIMIT 1`
      )
      .get(params.userId) as { id: string; content: string } | undefined;
    if (existing) {
      conflictTargetId = existing.id;
    }
  }

  const created: MemoryItem[] = [];
  const insert = db.prepare(`
    INSERT INTO memories (
      id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
      visibility, source_ref_type, source_ref_id, source_excerpt,
      event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
    ) VALUES (?, 'user', ?, ?, ?, ?, ?, 'private', ?, ?, ?, ?, ?, NULL, ?, '[]', NULL)
  `);

  for (const c of candidates) {
    const id = uid("mem");
    const status = conflictTargetId ? "conflict" : "pending_confirm";
    insert.run(
      id,
      params.userId,
      c.memoryType,
      c.content,
      status,
      c.epistemicTag,
      params.sourceRefType,
      params.sourceRefId,
      c.excerpt,
      now,
      now,
      conflictTargetId
    );
    const row = db.prepare("SELECT * FROM memories WHERE id = ?").get(id) as unknown as MemoryItem;
    created.push(row);
  }

  return { created, injectionFlagged: inj.flagged };
}

export function confirmMemory(params: {
  userId: string;
  memoryId: string;
  visibility: VisibilityScope;
  editedContent?: string;
  supersedeOldId?: string | null;
}): MemoryItem | null {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM memories WHERE id = ? AND owner_id = ?")
    .get(params.memoryId, params.userId) as unknown as MemoryItem | undefined;
  if (!existing) return null;

  const newContent = params.editedContent?.trim() || existing.content;
  // Keep model_inferred tag unless the user explicitly edited/stated it, or mark as user_stated only when user confirms/edits
  const nextEpistemic: EpistemicTag =
    existing.epistemic_tag === "model_inferred" && !params.editedContent
      ? "model_inferred"
      : existing.epistemic_tag === "peer_claimed"
        ? "peer_claimed"
        : "user_stated";

  const supersedeId = params.supersedeOldId ?? existing.conflict_with_id ?? null;
  if (supersedeId) {
    db.prepare(
      `UPDATE memories SET status = 'superseded', visibility = 'private'
       WHERE id = ? AND owner_id = ?`
    ).run(supersedeId, params.userId);
  }

  db.prepare(
    `UPDATE memories
     SET status = 'active',
         content = ?,
         visibility = ?,
         epistemic_tag = ?,
         supersedes_id = COALESCE(?, supersedes_id),
         conflict_with_id = NULL,
         revoked_at = NULL
     WHERE id = ? AND owner_id = ?`
  ).run(newContent, params.visibility, nextEpistemic, supersedeId, params.memoryId, params.userId);

  invalidateDiscoveryCache(params.userId);
  logAudit({
    actorUserId: params.userId,
    action: "memory_confirm",
    targetType: "memory",
    targetId: params.memoryId,
    allowed: true,
    detail: `确认记忆生效，可见范围=${params.visibility}${supersedeId ? `，替代旧记忆 ${supersedeId}` : ""}`,
  });

  return db.prepare("SELECT * FROM memories WHERE id = ?").get(params.memoryId) as unknown as MemoryItem;
}

export function supersedeMemory(params: {
  userId: string;
  oldMemoryId: string;
  newContent: string;
  visibility: VisibilityScope;
  sourceExcerpt?: string;
}): MemoryItem | null {
  const db = getDb();
  const old = db
    .prepare("SELECT * FROM memories WHERE id = ? AND owner_id = ?")
    .get(params.oldMemoryId, params.userId) as unknown as MemoryItem | undefined;
  if (!old) return null;

  const now = nowIso();
  const newId = uid("mem");

  db.prepare(
    `UPDATE memories SET status = 'superseded', visibility = 'private'
     WHERE id = ? AND owner_id = ?`
  ).run(params.oldMemoryId, params.userId);

  db.prepare(`
    INSERT INTO memories (
      id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
      visibility, source_ref_type, source_ref_id, source_excerpt,
      event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
    ) VALUES (?, 'user', ?, ?, ?, 'active', 'user_stated', ?, 'user_correction', ?, ?, ?, ?, ?, NULL, '[]', NULL)
  `).run(
    newId,
    params.userId,
    old.memory_type,
    params.newContent.trim(),
    params.visibility,
    params.oldMemoryId,
    params.sourceExcerpt || `用户纠正替代旧记忆 ${params.oldMemoryId}`,
    now,
    now,
    params.oldMemoryId
  );

  invalidateDiscoveryCache(params.userId);
  logAudit({
    actorUserId: params.userId,
    action: "memory_supersede",
    targetType: "memory",
    targetId: newId,
    allowed: true,
    detail: `用户更新状态：新记忆 ${newId} 替代旧记忆 ${params.oldMemoryId}`,
  });

  return db.prepare("SELECT * FROM memories WHERE id = ?").get(newId) as unknown as MemoryItem;
}

export function revokeMemorySharing(userId: string, memoryId: string): {
  memory: MemoryItem | null;
  notice: string;
} {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM memories WHERE id = ? AND owner_id = ?")
    .get(memoryId, userId) as unknown as MemoryItem | undefined;
  if (!existing) {
    return { memory: null, notice: "" };
  }

  const now = nowIso();
  db.prepare(
    `UPDATE memories
     SET visibility = 'private', status = 'revoked', revoked_at = ?
     WHERE id = ? AND owner_id = ?`
  ).run(now, memoryId, userId);

  invalidateDiscoveryCache(userId);
  logAudit({
    actorUserId: userId,
    action: "memory_revoke_sharing",
    targetType: "memory",
    targetId: memoryId,
    allowed: true,
    detail: "已撤销对外共享并清理发现缓存；已发送给外部接收者的历史消息无法保证收回",
  });

  const updated = db.prepare("SELECT * FROM memories WHERE id = ?").get(memoryId) as unknown as MemoryItem;
  return {
    memory: updated,
    notice:
      "已撤销该条记忆的对外共享，并立即清理本系统内的发现索引与派生缓存。注意：此前已发送给外部接收者的消息副本无法保证收回。",
  };
}

export function deleteMemory(userId: string, memoryId: string): boolean {
  const db = getDb();
  const res = db
    .prepare("DELETE FROM memories WHERE id = ? AND owner_id = ?")
    .run(memoryId, userId);
  if (res.changes > 0) {
    invalidateDiscoveryCache(userId);
    logAudit({
      actorUserId: userId,
      action: "memory_delete",
      targetType: "memory",
      targetId: memoryId,
      allowed: true,
      detail: "已删除本系统控制的记忆记录并清理关联缓存",
    });
    return true;
  }
  return false;
}
