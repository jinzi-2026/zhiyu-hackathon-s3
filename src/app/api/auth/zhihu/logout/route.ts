import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { deleteOAuthSession, OAUTH_SESSION_COOKIE } from "@/lib/zhihu-oauth";

export async function POST() {
  const cookieStore = await cookies();
  const sid = cookieStore.get(OAUTH_SESSION_COOKIE)?.value;
  if (sid) {
    deleteOAuthSession(sid);
  }

  const res = NextResponse.json({
    ok: true,
    message: "已退出知乎 OAuth 登录并清理服务端 Token 映射，不会自动重新登录。",
  });
  res.cookies.delete(OAUTH_SESSION_COOKIE);
  return res;
}
