import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/security";
import { generateSuperAgentHtmlBrief, type BriefAudience } from "@/lib/super-brief";

export async function GET(request: Request) {
  const userId = await getCurrentUserId(request);
  const { searchParams } = new URL(request.url);
  const audience: BriefAudience =
    searchParams.get("audience") === "shareable_public" ? "shareable_public" : "internal";

  try {
    const result = generateSuperAgentHtmlBrief({ userId, audience });
    return NextResponse.json(result);
  } catch (e: unknown) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "生成 Super Agent HTML 简报失败" },
      { status: 400 }
    );
  }
}
