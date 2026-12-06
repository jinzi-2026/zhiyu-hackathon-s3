import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, nowIso, uid } from "@/lib/db";
import { extractCandidateMemories } from "@/lib/memory-engine";
import { getCurrentUserId, logAudit } from "@/lib/security";
import type { KnowledgeItem } from "@/lib/types";

const CreateKnowledgeSchema = z.object({
  title: z.string().min(1).max(160),
  content: z.string().min(1).max(8000),
  source_type: z
    .enum(["manual_note", "uploaded_doc", "zhihu_search", "zhihu_me", "workspace_export"])
    .default("manual_note"),
  source_url: z.string().max(400).nullable().optional(),
  author_note: z.string().max(300).nullable().optional(),
  visibility: z.enum(["private", "discoverable"]).default("private"),
});

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const items = db
    .prepare("SELECT * FROM knowledge_items WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as unknown as KnowledgeItem[];

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = await request.json();
  const parsed = CreateKnowledgeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const id = uid("know");
  const now = nowIso();

  db.prepare(`
    INSERT INTO knowledge_items (
      id, user_id, title, content, source_type, source_url, author_note, visibility, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    d.title,
    d.content,
    d.source_type,
    d.source_url ?? null,
    d.author_note ?? null,
    d.visibility,
    now
  );

  logAudit({
    actorUserId: userId,
    action: "knowledge_import",
    targetType: "knowledge",
    targetId: id,
    allowed: true,
    detail: `导入知识资料《${d.title}》（来源：${d.source_type}，可见：${d.visibility}）`,
  });

  // Extract candidate memories (always pending_confirm or conflict, never auto-active)
  const extracted = extractCandidateMemories({
    userId,
    sourceRefType: "knowledge",
    sourceRefId: id,
    title: d.title,
    content: d.content,
  });

  const item = db.prepare("SELECT * FROM knowledge_items WHERE id = ?").get(id);
  return NextResponse.json({
    item,
    extractedMemories: extracted.created,
    injectionFlagged: extracted.injectionFlagged,
  });
}

export async function DELETE(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }
  const res = db
    .prepare("DELETE FROM knowledge_items WHERE id = ? AND user_id = ?")
    .run(id, userId);
  return NextResponse.json({ deleted: res.changes > 0 });
}
