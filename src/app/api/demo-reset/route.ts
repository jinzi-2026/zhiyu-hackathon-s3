import { NextResponse } from "next/server";
import { resetDbForTests } from "@/lib/db";
import { getCurrentMode, logAudit } from "@/lib/security";

export async function POST(request: Request) {
  const mode = await getCurrentMode(request);
  if (mode !== "demo") {
    return NextResponse.json(
      { error: "仅在「演示模式」下允许一键重置演示数据，避免误删真实模式数据。" },
      { status: 403 }
    );
  }

  resetDbForTests();
  logAudit({
    actorUserId: "system",
    action: "demo_environment_reset",
    targetType: "database",
    targetId: "zhiyu.db",
    allowed: true,
    detail: "已重置为初始 3 位研究者（林知行 / 苏远舟 / 陈墨）演示种子状态",
  });

  return NextResponse.json({
    ok: true,
    message: "演示数据库已重置为初始干净状态（3 位研究者、原始知识库、待确认记忆与 3D 示意场景已就绪）。",
  });
}
