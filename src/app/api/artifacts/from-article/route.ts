import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { getCurrentUserId, logAudit } from "@/lib/security";
import type { KnowledgeItem } from "@/lib/types";

/**
 * Turn ANY favorited/imported article into:
 * 1) A 3D Interactive Knowledge Card (`mode: "card_3d"`)
 * 2) A Playable Interactive Knowledge Mini-Game (`mode: "mini_game"`)
 */
export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    knowledgeId?: string;
    mode: "card_3d" | "mini_game";
  };

  let article: KnowledgeItem | undefined;
  if (body.knowledgeId) {
    article = db
      .prepare("SELECT * FROM knowledge_items WHERE id = ? AND user_id = ?")
      .get(body.knowledgeId, userId) as unknown as KnowledgeItem | undefined;
  } else {
    article = db
      .prepare("SELECT * FROM knowledge_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(userId) as unknown as KnowledgeItem | undefined;
  }

  const title = article?.title || "跨学科知识探索与 Agent 记忆边界指南";
  const content =
    article?.content ||
    "将收藏的文章转化为可交互的 3D 概念模型或互动闯关小游戏，能显著降低长文阅读负荷，同时必须区分“文章作者观点”与“个人已验证立场”。";

  const sentences = content
    .split(/[。！？\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);

  const keyPoints = [
    sentences[0] || `核心主旨：${title}`,
    sentences[1] || "需明确文章结论适用的前置条件与边界，避免过度外推。",
    sentences[2] || "收藏/导入的文章仅作资料依据，经本人确认后才转化为个人长期记忆。",
  ];

  const artId = uid("art");
  const now = nowIso();

  if (body.mode === "mini_game") {
    const payload = {
      is_mini_game: true,
      source_article_title: title,
      key_points: keyPoints,
      questions: [
        {
          prompt: `关于你收藏的文章《${title.slice(0, 32)}》，以下哪项最符合「知遇」的记忆边界原则？`,
          options: [
            "导入文章后，文章里的所有观点自动变成我本人的已验证立场",
            "导入文章先存入原始知识库并生成待确认记忆，经我确认才生效",
            "文章里的内容会自动群发给所有其他用户的 Agent",
          ],
          correctIndex: 1,
          explanation:
            "导入一篇论文或收藏文章，不代表论文观点就是用户的立场或能力；必须保留来源引用并由用户确认边界。",
        },
        {
          prompt: `根据文章摘录：「${keyPoints[0].slice(0, 58)}...」，在科研协作中下一步最严谨的做法是？`,
          options: [
            "直接把它写成“实验已验证”的最终结论",
            "将其标注为有来源依据的已知信息或待验证假设，并设计对照基线",
            "隐藏原始出处，只保留一句模型总结",
          ],
          correctIndex: 1,
          explanation:
            "保留真实来源并在运行实验前保持待验证标注，是高质量研究协作的核心前提。",
        },
        {
          prompt: `如果你想把这篇文章的知识分享给潜在合作者，哪种方式最能降低对方注意力消耗？`,
          options: [
            "直接把 5000 字原文粘到聊天框刷屏",
            "生成带 3D 概念图解的精炼知识卡或对外安全分享版交互 HTML 简报",
            "把包含我私有秘密的全部记忆库一起发过去",
          ],
          correctIndex: 1,
          explanation:
            "用结构化 3D 图解与 1 页交互式 HTML 简报连接人与 AI，既省去线性阅读负担，又严格守护私有记忆边界。",
        },
      ],
      epistemic_note: "本互动小游戏由你收藏/导入的文章自动编译而成，用于检验知识理解与边界意识。",
    };

    db.prepare(`
      INSERT INTO artifacts (
        id, workspace_id, owner_user_id, artifact_type, title, summary,
        is_schematic, payload_json, source_refs_json, created_at, updated_at
      ) VALUES (?, NULL, ?, 'knowledge_card', ?, ?, 1, ?, ?, ?, ?)
    `).run(
      artId,
      userId,
      `🎮 知识闯关小游戏：${title.slice(0, 26)}`,
      `从你收藏/导入的文章《${title}》一键生成的互动闯关小游戏 + 3D 概念图解。`,
      JSON.stringify(payload),
      JSON.stringify(article ? [article.id] : []),
      now,
      now
    );
  } else {
    const payload = {
      key_points: keyPoints,
      open_questions: [
        `《${title.slice(0, 24)}》中的核心前提在你的真实场景中是否成立？`,
        "是否需要把这篇文章带入「极北之地」让多 Agent 帮你延伸出新课题？",
      ],
      epistemic_note: `取材自你收藏/导入的文章《${title}》（内嵌可旋转 3D 概念图解，示意用途）。`,
    };

    db.prepare(`
      INSERT INTO artifacts (
        id, workspace_id, owner_user_id, artifact_type, title, summary,
        is_schematic, payload_json, source_refs_json, created_at, updated_at
      ) VALUES (?, NULL, ?, 'knowledge_card', ?, ?, 1, ?, ?, ?, ?)
    `).run(
      artId,
      userId,
      `🧊 3D 知识展卡：${title.slice(0, 26)}`,
      `把你收藏/导入的文章《${title}》直接转化为可拖拽旋转的 3D 概念图解与结构化要点卡。`,
      JSON.stringify(payload),
      JSON.stringify(article ? [article.id] : []),
      now,
      now
    );
  }

  logAudit({
    actorUserId: userId,
    action: body.mode === "mini_game" ? "article_to_minigame" : "article_to_3d_card",
    targetType: "artifact",
    targetId: artId,
    allowed: true,
    detail: `将收藏/导入文章《${title}》转化为 ${body.mode} 成果 (${artId})`,
  });

  const artifact = db.prepare("SELECT * FROM artifacts WHERE id = ?").get(artId);
  return NextResponse.json({ artifact });
}
