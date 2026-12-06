import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { extractCandidateMemories } from "@/lib/memory-engine";
import { getCurrentUserId, logAudit } from "@/lib/security";
import {
  getMyZhihuRecentData,
  getZhihuDirectAnswer,
  getZhihuHotList,
  getZhihuQuestionAnswers,
  getZhihuRecommendedQuestions,
  runDualSourceCompare,
  searchZhihuContent,
} from "@/lib/zhihu-cli";

export async function POST(request: Request) {
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    action:
      | "search_zhihu"
      | "search_global"
      | "answer"
      | "me_contents"
      | "me_favorites"
      | "hot"
      | "dual_compare"
      | "question_answers"
      | "sync_personal_memory";
    query?: string;
    questionUrl?: string;
    count?: number;
  };

  if (body.action === "question_answers") {
    if (!body.questionUrl?.trim()) {
      return NextResponse.json({ error: "请提供知乎问题链接（如 https://www.zhihu.com/question/...）" }, { status: 400 });
    }
    const result = await getZhihuQuestionAnswers(userId, body.questionUrl.trim(), body.count ?? 5);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, raw: result.raw }, { status: 502 });
    }
    return NextResponse.json({ hits: result.data });
  }

  if (body.action === "sync_personal_memory") {
    // Explicit user-triggered sync: My Articles (me contents) + Read/Favorited (me favorites) + Questions (question recommend)
    const [contentsRes, favsRes, questionsRes] = await Promise.all([
      getMyZhihuRecentData(userId, "contents"),
      getMyZhihuRecentData(userId, "favorites"),
      getZhihuRecommendedQuestions(userId, 3),
    ]);

    const db = getDb();
    const now = nowIso();
    let importedKnowledgeCount = 0;
    let extractedMemoryCount = 0;

    const channels = [
      { label: "我写的文章/回答 (me contents)", res: contentsRes, prefix: "[我的创作]" },
      { label: "我看过/收藏的文章 (me favorites)", res: favsRes, prefix: "[我的收藏]" },
      { label: "我的相关问题 (question recommend)", res: questionsRes, prefix: "[我的问题]" },
    ];

    const channelSummary = channels.map((ch) => {
      if (!ch.res.ok) {
        return { channel: ch.label, ok: false, count: 0, error: ch.res.error || "调用失败" };
      }
      const hits = ch.res.data || [];
      for (const hit of hits.slice(0, 3)) {
        const knowId = uid("know");
        const title = `${ch.prefix} ${hit.title}`;
        const content = `${hit.excerpt || hit.title}（作者/来源：${hit.author}；链接：${hit.url || "无"}）`;
        db.prepare(`
          INSERT INTO knowledge_items (
            id, user_id, title, content, source_type, source_url, author_note, visibility, created_at
          ) VALUES (?, ?, ?, ?, 'zhihu_me', ?, ?, 'private', ?)
        `).run(
          knowId,
          userId,
          title,
          content,
          hit.url || null,
          `经本人主动点击通过 zhihu-cli 同步（${ch.label}），默认私有并生成待确认候选记忆。`,
          now
        );
        importedKnowledgeCount += 1;

        const ext = extractCandidateMemories({
          userId,
          sourceRefType: "knowledge",
          sourceRefId: knowId,
          title,
          content,
        });
        extractedMemoryCount += ext.created.length;
      }
      return { channel: ch.label, ok: true, count: hits.length, error: null };
    });

    logAudit({
      actorUserId: userId,
      action: "zhihu_personal_memory_sync",
      targetType: "memory",
      allowed: true,
      detail: `用户主动触发知乎 CLI 个人记忆同步：导入 ${importedKnowledgeCount} 份资料，提取 ${extractedMemoryCount} 条待确认候选记忆`,
    });

    const anyOk = channelSummary.some((c) => c.ok);
    return NextResponse.json(
      {
        ok: anyOk,
        importedKnowledgeCount,
        extractedMemoryCount,
        channels: channelSummary,
        notice:
          "已严格遵循授权边界：仅在你主动触发时调用本机 zhihu-cli，所有同步内容默认存为私有知识并生成「待确认」候选记忆，经你确认后才进入个人长期记忆与极北之地构思。",
      },
      { status: anyOk ? 200 : 502 }
    );
  }

  if (body.action === "hot") {
    const result = await getZhihuHotList(userId, body.count ?? 6);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, raw: result.raw }, { status: 502 });
    }
    return NextResponse.json({ items: result.data });
  }

  if (body.action === "dual_compare") {
    if (!body.query?.trim()) {
      return NextResponse.json({ error: "请输入需要双源对照的研究议题" }, { status: 400 });
    }
    const result = await runDualSourceCompare(userId, body.query.trim());
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 502 });
    }
    return NextResponse.json(result.data);
  }

  if (body.action === "search_zhihu" || body.action === "search_global") {
    if (!body.query?.trim()) {
      return NextResponse.json({ error: "请输入检索关键词" }, { status: 400 });
    }
    const scope = body.action === "search_zhihu" ? "zhihu" : "global";
    const result = await searchZhihuContent(userId, body.query.trim(), scope, body.count ?? 5);
    if (!result.ok) {
      // Never silently fall back to canned demo data!
      return NextResponse.json({ error: result.error, raw: result.raw }, { status: 502 });
    }
    return NextResponse.json({ hits: result.data });
  }

  if (body.action === "answer") {
    if (!body.query?.trim()) {
      return NextResponse.json({ error: "请输入提问内容" }, { status: 400 });
    }
    const result = await getZhihuDirectAnswer(userId, body.query.trim());
    if (!result.ok) {
      return NextResponse.json({ error: result.error, raw: result.raw }, { status: 502 });
    }
    return NextResponse.json(result.data);
  }

  if (body.action === "me_contents" || body.action === "me_favorites") {
    const kind = body.action === "me_contents" ? "contents" : "favorites";
    const result = await getMyZhihuRecentData(userId, kind);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, raw: result.raw }, { status: 502 });
    }
    return NextResponse.json({ hits: result.data });
  }

  return NextResponse.json({ error: "未知的知乎 CLI 操作" }, { status: 400 });
}
