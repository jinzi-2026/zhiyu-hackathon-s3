import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { extractCandidateMemories } from "@/lib/memory-engine";
import { getCurrentUserId, logAudit } from "@/lib/security";

function stripHtmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] || "导入的网页文章")
    .replace(/\s+/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim()
    .slice(0, 120);

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

  return { title, text: cleaned.slice(0, 4500) };
}

export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    url?: string;
    title?: string;
    content?: string;
  };

  let finalTitle = body.title?.trim() || "";
  let finalContent = body.content?.trim() || "";
  const sourceUrl = body.url?.trim() || null;

  if (sourceUrl && !finalContent) {
    if (!/^https?:\/\//i.test(sourceUrl)) {
      return NextResponse.json({ error: "请输入有效的 http:// 或 https:// 文章链接" }, { status: 400 });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(sourceUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ZhiYuResearchBot/1.0)",
          Accept: "text/html, text/plain;q=0.9",
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: `抓取文章失败（HTTP ${res.status}），该站点可能限制直接抓取；请复制正文粘贴导入。` },
          { status: 502 }
        );
      }
      const html = await res.text();
      const parsed = stripHtmlToText(html);
      finalTitle = finalTitle || parsed.title;
      finalContent = parsed.text;
      if (finalContent.length < 20) {
        return NextResponse.json(
          { error: "页面正文需要登录或由前端动态渲染，未能提取足够文本；请直接复制文章内容粘贴导入。" },
          { status: 422 }
        );
      }
    } catch (e: unknown) {
      return NextResponse.json(
        {
          error: `抓取超时或网络受限（${e instanceof Error ? e.message : "fetch error"}）；你可以直接粘贴刚读过的文章段落或上传 .md/.txt 文件。`,
        },
        { status: 502 }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  if (!finalContent) {
    return NextResponse.json({ error: "请提供文章链接或正文内容" }, { status: 400 });
  }
  if (!finalTitle) {
    finalTitle = finalContent.slice(0, 28) + "...";
  }

  const id = uid("know");
  const now = nowIso();
  db.prepare(`
    INSERT INTO knowledge_items (
      id, user_id, title, content, source_type, source_url, author_note, visibility, created_at
    ) VALUES (?, ?, ?, ?, 'uploaded_doc', ?, '刚读过的文章一键导入（默认私有，不自动等同本人立场）', 'private', ?)
  `).run(id, userId, finalTitle, finalContent, sourceUrl, now);

  const extracted = extractCandidateMemories({
    userId,
    sourceRefType: "knowledge",
    sourceRefId: id,
    title: finalTitle,
    content: finalContent,
  });

  logAudit({
    actorUserId: userId,
    action: "article_imported",
    targetType: "knowledge",
    targetId: id,
    allowed: true,
    detail: `导入刚读过的文章《${finalTitle}》（提取 ${extracted.created.length} 条待确认候选记忆）`,
  });

  const item = db.prepare("SELECT * FROM knowledge_items WHERE id = ?").get(id);
  return NextResponse.json({
    item,
    extractedMemories: extracted.created,
    injectionFlagged: extracted.injectionFlagged,
  });
}
