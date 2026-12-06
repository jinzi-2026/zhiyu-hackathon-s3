import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  buildZhihuAuthorizeUrl,
  getZhihuOAuthConfigStatus,
  OAUTH_STATE_COOKIE,
} from "@/lib/zhihu-oauth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const isMock = url.searchParams.get("mock") === "1";
  const cfg = getZhihuOAuthConfigStatus();
  const state = crypto.randomBytes(16).toString("hex");
  const isSecure = url.protocol === "https:";

  if (isMock) {
    // Local Mock OAuth flow strictly for pre-credential developer walkthrough
    const callbackUrl = new URL("/api/auth/zhihu/callback", url.origin);
    callbackUrl.searchParams.set("authorization_code", `mock_auth_${crypto.randomBytes(6).toString("hex")}`);
    callbackUrl.searchParams.set("state", state);
    callbackUrl.searchParams.set("mock", "1");

    const res = NextResponse.redirect(callbackUrl.toString());
    res.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure,
      maxAge: 600,
      path: "/",
    });
    return res;
  }

  if (!cfg.configured) {
    const back = new URL("/", url.origin);
    back.searchParams.set(
      "oauth_error",
      "尚未配置 ZHIHU_OAUTH_APP_ID / ZHIHU_OAUTH_APP_KEY，请先在 .env.local 配置或使用本地 Mock OAuth 体验。"
    );
    return NextResponse.redirect(back.toString());
  }

  const { url: authUrl } = buildZhihuAuthorizeUrl(state);
  const res = NextResponse.redirect(authUrl);
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    maxAge: 600,
    path: "/",
  });
  return res;
}
