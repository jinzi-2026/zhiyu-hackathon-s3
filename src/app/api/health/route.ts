import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getZhihuCliPath, isZhihuCliAvailable } from "@/lib/zhihu-cli";

export const dynamic = "force-dynamic";

/**
 * 部署健康检查端点。
 * Render / Fly.io / Railway 用它判断实例是否真正可用（不只是进程活着）。
 * 返回 200 = 数据库可读写；503 = 数据库不可用。
 */
export async function GET() {
  let dbOk = false;
  let agentCount = 0;
  let dbError: string | null = null;

  try {
    const db = getDb();
    const row = db.prepare("SELECT COUNT(*) as c FROM agents").get() as { c: number };
    agentCount = row.c;
    dbOk = true;
  } catch (e) {
    dbError = e instanceof Error ? e.message : String(e);
  }

  const body = {
    ok: dbOk,
    service: "zhiyu-hackathon-s3",
    node: process.version,
    uptimeSeconds: Math.round(process.uptime()),
    db: {
      ok: dbOk,
      agentCount,
      error: dbError,
    },
    zhihuCli: {
      available: isZhihuCliAvailable(),
      path: getZhihuCliPath(),
      note: "zhihu-cli 为 Windows 可执行文件；在 Linux 主机上不可用时，相关功能显式报错而非静默伪造结果。",
    },
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(body, { status: dbOk ? 200 : 503 });
}
