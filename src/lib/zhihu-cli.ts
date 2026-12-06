import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { logAudit } from "./security";

const execFileAsync = promisify(execFile);

const DEFAULT_ZHIHU_CLI_PATH = path.join(
  process.env.LOCALAPPDATA || "C:\\Users\\zxy1117\\AppData\\Local",
  "ZhihuCLI",
  "current",
  "zhihu-cli.exe"
);

export function getZhihuCliPath(): string {
  return process.env.ZHIHU_CLI_PATH || DEFAULT_ZHIHU_CLI_PATH;
}

export function isZhihuCliAvailable(): boolean {
  return fs.existsSync(getZhihuCliPath());
}

export interface ZhihuSearchHit {
  title: string;
  author: string;
  excerpt: string;
  url: string;
  source: "zhihu" | "global";
}

export interface ZhihuCliResult<T = unknown> {
  ok: boolean;
  data?: T;
  raw?: unknown;
  error?: string;
}

async function runCli(
  actorUserId: string,
  args: string[],
  timeoutMs = 25000
): Promise<ZhihuCliResult<Record<string, unknown>>> {
  const cliPath = getZhihuCliPath();
  if (!fs.existsSync(cliPath)) {
    const err = `未找到知乎 CLI 可执行文件：${cliPath}`;
    logAudit({
      actorUserId,
      action: "zhihu_cli_call",
      targetType: "zhihu_cli",
      allowed: false,
      detail: `${args.join(" ")} -> ${err}`,
    });
    return { ok: false, error: err };
  }

  try {
    const { stdout, stderr } = await execFileAsync(cliPath, args, {
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
    const text = stdout.trim();
    if (!text) {
      return {
        ok: false,
        error: stderr?.trim() || "知乎 CLI 返回空输出",
      };
    }
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (parsed.ok === false || (typeof parsed.Code === "number" && parsed.Code !== 0)) {
      const errObj = parsed.error as { message?: string; code?: string } | undefined;
      const code = parsed.Code ?? errObj?.code;
      const rawMsg = String(parsed.Message ?? errObj?.message ?? errObj?.code ?? "知乎 CLI 调用返回错误");
      const friendlyMsg =
        code === 30002 || /quota\s*exceeded/i.test(rawMsg)
          ? "知乎开放平台当日 API 额度已用尽（Code 30002）。系统拒绝伪造结果或静默回退，你可继续使用本地知识库与演示闭环。"
          : rawMsg;
      logAudit({
        actorUserId,
        action: "zhihu_cli_call",
        targetType: "zhihu_cli",
        allowed: true,
        detail: `${args[0]} 失败(${String(code ?? "ERR")}): ${friendlyMsg}`,
      });
      return { ok: false, error: friendlyMsg, raw: parsed };
    }
    logAudit({
      actorUserId,
      action: "zhihu_cli_call",
      targetType: "zhihu_cli",
      allowed: true,
      detail: `成功调用 zhihu-cli ${args.slice(0, 2).join(" ")}`,
    });
    return { ok: true, data: parsed, raw: parsed };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    logAudit({
      actorUserId,
      action: "zhihu_cli_call",
      targetType: "zhihu_cli",
      allowed: true,
      detail: `调用异常: ${msg.slice(0, 200)}`,
    });
    return { ok: false, error: `知乎 CLI 执行失败：${msg}` };
  }
}

function extractItems(raw: Record<string, unknown>): Record<string, unknown>[] {
  const dataObj = (raw.Data ?? raw.data) as Record<string, unknown> | undefined;
  const candidates = [
    raw.Items,
    raw.items,
    raw.Data,
    raw.data,
    raw.Results,
    raw.results,
    dataObj?.Items,
    dataObj?.items,
    dataObj?.Results,
    dataObj?.results,
    dataObj?.List,
    dataObj?.list,
  ];
  for (const c of candidates) {
    if (Array.isArray(c)) {
      return c as Record<string, unknown>[];
    }
  }
  return [];
}

export async function searchZhihuContent(
  actorUserId: string,
  query: string,
  scope: "zhihu" | "global" = "zhihu",
  count = 5
): Promise<ZhihuCliResult<ZhihuSearchHit[]>> {
  const safeCount = Math.max(1, Math.min(10, count));
  const res = await runCli(actorUserId, [
    "search",
    scope,
    "--query",
    query,
    "--count",
    String(safeCount),
    "--timeout",
    "20s",
  ]);
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error };
  }
  const items = extractItems(res.data);
  const hits: ZhihuSearchHit[] = items.map((it) => ({
    title: String(it.Title ?? it.title ?? "未命名条目"),
    author: String(it.AuthorName ?? it.author_name ?? it.author ?? "知乎社区作者"),
    excerpt: String(
      it.ContentText ?? it.content_text ?? it.Summary ?? it.summary ?? it.snippet ?? ""
    ).slice(0, 600),
    url: String(it.Url ?? it.url ?? ""),
    source: scope,
  }));
  return { ok: true, data: hits, raw: res.raw };
}

export async function getZhihuDirectAnswer(
  actorUserId: string,
  query: string
): Promise<ZhihuCliResult<{ answer: string; citations: string[] }>> {
  const res = await runCli(
    actorUserId,
    ["answer", "--query", query, "--output", "json", "--timeout", "35s"],
    40000
  );
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error };
  }
  const raw = res.data;
  const choices = (raw.choices ?? (raw.data as Record<string, unknown> | undefined)?.choices) as
    | Array<{ message?: { content?: string } }>
    | undefined;
  const answer =
    choices?.[0]?.message?.content ||
    String(raw.answer ?? raw.content ?? (raw.data as Record<string, unknown> | undefined)?.answer ?? JSON.stringify(raw).slice(0, 1200));

  const citations: string[] = [];
  const rawCitations = (raw.citations ?? (raw.data as Record<string, unknown> | undefined)?.citations) as
    | Array<{ url?: string; title?: string }>
    | undefined;
  if (Array.isArray(rawCitations)) {
    for (const c of rawCitations) {
      if (c?.url || c?.title) citations.push(`${c.title || "来源"} ${c.url || ""}`.trim());
    }
  }
  return { ok: true, data: { answer, citations }, raw: res.raw };
}

export async function getMyZhihuRecentData(
  actorUserId: string,
  kind: "contents" | "favorites"
): Promise<ZhihuCliResult<ZhihuSearchHit[]>> {
  const args =
    kind === "contents"
      ? ["me", "contents", "--type", "all", "--limit", "5", "--timeout", "20s"]
      : ["me", "favorites", "recent", "--limit", "5", "--timeout", "20s"];
  const res = await runCli(actorUserId, args);
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error };
  }
  const items = extractItems(res.data);
  const hits: ZhihuSearchHit[] = items.map((it) => ({
    title: String(it.Title ?? it.title ?? "我的知乎条目"),
    author: String(it.AuthorName ?? it.author_name ?? "本人/收藏作者"),
    excerpt: String(it.Summary ?? it.summary ?? it.ContentText ?? it.excerpt ?? "").slice(0, 600),
    url: String(it.Url ?? it.url ?? ""),
    source: "zhihu",
  }));
  return { ok: true, data: hits, raw: res.raw };
}

export async function getZhihuRecommendedQuestions(
  actorUserId: string,
  count = 4
): Promise<ZhihuCliResult<ZhihuSearchHit[]>> {
  const safeCount = Math.max(1, Math.min(10, count));
  const res = await runCli(actorUserId, [
    "question",
    "recommend",
    "--count",
    String(safeCount),
    "--timeout",
    "20s",
  ]);
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error };
  }
  const items = extractItems(res.data);
  const hits: ZhihuSearchHit[] = items.map((it) => ({
    title: String(it.Title ?? it.title ?? "知乎推荐问题"),
    author: "知乎问题画像推荐",
    excerpt: String(it.Excerpt ?? it.excerpt ?? it.Detail ?? it.Title ?? "").slice(0, 500),
    url: String(it.Url ?? it.url ?? ""),
    source: "zhihu",
  }));
  return { ok: true, data: hits, raw: res.raw };
}

export async function getZhihuQuestionAnswers(
  actorUserId: string,
  questionUrl: string,
  limit = 5
): Promise<ZhihuCliResult<ZhihuSearchHit[]>> {
  const safeLimit = Math.max(1, Math.min(20, limit));
  const res = await runCli(actorUserId, [
    "question",
    "answers",
    "--question-url",
    questionUrl,
    "--limit",
    String(safeLimit),
    "--timeout",
    "20s",
  ]);
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error };
  }
  const items = extractItems(res.data);
  const hits: ZhihuSearchHit[] = items.map((it) => ({
    title: String(it.Title ?? it.title ?? "知乎问题回答摘要"),
    author: String(it.AuthorName ?? it.author_name ?? "知乎答主"),
    excerpt: String(it.Summary ?? it.summary ?? it.ContentText ?? "").slice(0, 600),
    url: String(it.Url ?? it.url ?? questionUrl),
    source: "zhihu",
  }));
  return { ok: true, data: hits, raw: res.raw };
}

export interface ZhihuHotItem {
  title: string;
  excerpt: string;
  heat: string;
  url: string;
}

export async function getZhihuHotList(
  actorUserId: string,
  limit = 6
): Promise<ZhihuCliResult<ZhihuHotItem[]>> {
  const safeLimit = Math.max(1, Math.min(20, limit));
  const res = await runCli(actorUserId, ["hot", "--limit", String(safeLimit), "--timeout", "20s"]);
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error };
  }
  const items = extractItems(res.data);
  const hotItems: ZhihuHotItem[] = items.map((it) => {
    const target = (it.Target ?? it.target ?? it) as Record<string, unknown>;
    return {
      title: String(target.Title ?? target.title ?? it.Title ?? it.title ?? "知乎热榜议题"),
      excerpt: String(
        target.Excerpt ?? target.excerpt ?? it.DetailText ?? it.detail_text ?? it.Body ?? ""
      ).slice(0, 260),
      heat: String(it.DetailText ?? it.Heat ?? it.heat ?? it.Score ?? ""),
      url: String(target.Url ?? target.url ?? it.Url ?? it.url ?? ""),
    };
  });
  return { ok: true, data: hotItems, raw: res.raw };
}

export interface DualSourceComparison {
  query: string;
  zhihuViews: ZhihuSearchHit[];
  globalViews: ZhihuSearchHit[];
  tensionsAndQuestions: string[];
  disclaimer: string;
}

export async function runDualSourceCompare(
  actorUserId: string,
  query: string
): Promise<ZhihuCliResult<DualSourceComparison>> {
  const [zhRes, glRes] = await Promise.all([
    searchZhihuContent(actorUserId, query, "zhihu", 3),
    searchZhihuContent(actorUserId, query, "global", 3),
  ]);

  if (!zhRes.ok && !glRes.ok) {
    return {
      ok: false,
      error: `知乎与全网检索均失败：知乎(${zhRes.error || "未知"}) / 全网(${glRes.error || "未知"})`,
    };
  }

  const zhihuViews = zhRes.ok ? zhRes.data || [] : [];
  const globalViews = glRes.ok ? glRes.data || [] : [];

  const tensionsAndQuestions: string[] = [
    zhihuViews.length > 0 && globalViews.length > 0
      ? `对照点 1：知乎社区一手实践（如《${zhihuViews[0].title.slice(0, 24)}》）与外部资料（如《${globalViews[0].title.slice(0, 24)}》）在工程边界或假设前提上是否存在差异？`
      : "对照点 1：当前仅有一侧来源返回结果，建议补充关键词再次核对多方观点。",
    "对照点 2：这些公开讨论中，哪些属于已验证实测结论，哪些仍需在你的研究工作台中设置对照组验证？",
    "切入议题：可将这些真实来源与分歧直接作为开场依据，邀请互补合作者共同评审假设。",
  ];

  return {
    ok: true,
    data: {
      query,
      zhihuViews,
      globalViews,
      tensionsAndQuestions,
      disclaimer: "以上为知乎站内搜索与全网搜索分开检索后的结构化对照，均保留原始出处，不编造任何未检索到的引用。",
    },
  };
}
