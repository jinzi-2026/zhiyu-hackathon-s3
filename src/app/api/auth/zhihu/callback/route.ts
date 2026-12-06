import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  createOAuthSessionForUser,
  exchangeZhihuAuthorizationCode,
  fetchZhihuOAuthUserProfile,
  OAUTH_SESSION_COOKIE,
  OAUTH_STATE_COOKIE,
  parseZhihuUserJsonLosslessly,
} from "@/lib/zhihu-oauth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const isSecure = url.protocol === "https:";
  const isMock = url.searchParams.get("mock") === "1";

  // Verified Zhihu protocol: primary param is `authorization_code`, fallback to `code`
  const authCode =
    url.searchParams.get("authorization_code")?.trim() ||
    url.searchParams.get("code")?.trim() ||
    "";
  const returnedState = url.searchParams.get("state")?.trim() || "";

  const redirectError = (message: string) => {
    const back = new URL("/", url.origin);
    back.searchParams.set("oauth_error", message);
    return NextResponse.redirect(back.toString());
  };

  if (!authCode) {
    return redirectError("知乎授权回调缺少 authorization_code（用户可能取消授权）");
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value || "";

  // Verify request correlation:
  // Note: Per official Zhihu oauth.md, real Zhihu callback may omit `state`,
  // so we require our login-initiated HttpOnly cookie to exist, and if `state` IS returned it MUST match!
  if (!expectedState) {
    return redirectError("OAuth 登录会话已过期或非法回调（缺少 state 校验 Cookie）");
  }
  if (returnedState && returnedState !== expectedState) {
    return redirectError("OAuth state 校验不匹配，已拦截潜在 CSRF 回调");
  }

  try {
    let sessionInfo;

    if (isMock) {
      // Simulate lossless int64 uid parsing from official hackathon-user-profile-api.md example
      const mockRawJson = JSON.stringify({
        code: 20000,
        data: {
          uid: "969570047710216200",
          hash_id: "zhihu_mock_demo01",
          fullname: "知乎极客体验官",
          headline: "AI Agent 与知识协作探索者（知乎 OAuth Mock 联调账号）",
          description: "通过本地 Mock OAuth 联调创建的个人研究 Agent，用于验证授权回调、HttpOnly 会话与退出流程。",
          avatar_path: "",
          url: "https://openapi.zhihu.com/users/969570047710216200",
        },
      }).replace('"969570047710216200"', "969570047710216200");

      const profile = parseZhihuUserJsonLosslessly(mockRawJson);
      if (!profile) throw new Error("Mock 用户信息解析失败");

      sessionInfo = createOAuthSessionForUser({
        profile,
        accessToken: `mock_tok_${crypto.randomBytes(12).toString("hex")}`,
        tokenType: "Bearer",
        expiresIn: 3600,
        isMock: true,
      });
    } else {
      const tokenRes = await exchangeZhihuAuthorizationCode(authCode);
      const profile = await fetchZhihuOAuthUserProfile(tokenRes.accessToken);
      sessionInfo = createOAuthSessionForUser({
        profile,
        accessToken: tokenRes.accessToken,
        tokenType: tokenRes.tokenType,
        expiresIn: tokenRes.expiresIn,
        isMock: false,
      });
    }

    const back = new URL("/", url.origin);
    back.searchParams.set("oauth", isMock ? "mock_ok" : "ok");
    const res = NextResponse.redirect(back.toString());

    // Clear one-time state cookie and set HttpOnly opaque session cookie (token NEVER sent to browser)
    res.cookies.delete(OAUTH_STATE_COOKIE);
    res.cookies.set(OAUTH_SESSION_COOKIE, sessionInfo.sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure,
      maxAge: 3600,
      path: "/",
    });
    return res;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "知乎 OAuth 登录失败";
    return redirectError(msg);
  }
}
