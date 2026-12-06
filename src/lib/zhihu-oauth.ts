import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb, nowIso, uid } from "./db";
import { logAudit } from "./security";

export const OAUTH_SESSION_COOKIE = "zhiyu_oauth_sid";
export const OAUTH_STATE_COOKIE = "zhiyu_oauth_state";

export interface ZhihuOAuthConfigStatus {
  configured: boolean;
  hasAppId: boolean;
  hasAppKey: boolean;
  hasRedirectUri: boolean;
  hasAccessSecret: boolean;
  redirectUri: string;
}

export interface ZhihuOAuthUserProfile {
  uid: string; // Lossless int64 string!
  hash_id: string;
  fullname: string;
  headline: string;
  description: string;
  avatar_path: string;
  url: string;
}

export interface OAuthSessionPublicInfo {
  sessionId: string;
  userId: string;
  zhihuUid: string;
  zhihuHashId: string;
  fullname: string;
  headline: string;
  avatarPath: string;
  isMock: boolean;
  expiresAt: string;
}

export function getZhihuOAuthConfigStatus(): ZhihuOAuthConfigStatus {
  const appId = process.env.ZHIHU_OAUTH_APP_ID?.trim() || "";
  const appKey = process.env.ZHIHU_OAUTH_APP_KEY?.trim() || "";
  const redirectUri =
    process.env.ZHIHU_OAUTH_REDIRECT_URI?.trim() || "http://localhost:3000/api/auth/zhihu/callback";
  const accessSecret = process.env.ZHIHU_ACCESS_SECRET?.trim() || "";

  return {
    configured: Boolean(appId && appKey && redirectUri),
    hasAppId: Boolean(appId),
    hasAppKey: Boolean(appKey),
    hasRedirectUri: Boolean(process.env.ZHIHU_OAUTH_REDIRECT_URI?.trim()),
    hasAccessSecret: Boolean(accessSecret),
    redirectUri,
  };
}

/**
 * Build the official Zhihu Hackathon OAuth authorization URL.
 * Verified path: GET https://openapi.zhihu.com/authorize?redirect_uri=...&app_id=...&response_type=code
 */
export function buildZhihuAuthorizeUrl(state: string): { url: string; state: string } {
  const appId = process.env.ZHIHU_OAUTH_APP_ID?.trim();
  const redirectUri =
    process.env.ZHIHU_OAUTH_REDIRECT_URI?.trim() || "http://localhost:3000/api/auth/zhihu/callback";
  if (!appId) {
    throw new Error("未配置服务端环境变量 ZHIHU_OAUTH_APP_ID");
  }
  const params = new URLSearchParams({
    redirect_uri: redirectUri,
    app_id: appId,
    response_type: "code",
    state,
  });
  return {
    url: `https://openapi.zhihu.com/authorize?${params.toString()}`,
    state,
  };
}

/**
 * Lossless JSON parser for `uid` (int64 may exceed JS Number.MAX_SAFE_INTEGER).
 * Converts `"uid": 969570047710216200` -> `"uid": "969570047710216200"` BEFORE JSON.parse.
 */
export function parseZhihuUserJsonLosslessly(rawText: string): ZhihuOAuthUserProfile | null {
  const safeText = rawText.replace(/"uid"\s*:\s*(\d+)/g, '"uid":"$1"');
  const parsed = JSON.parse(safeText) as Record<string, unknown>;

  // Check error responses (e.g. HTTP 200 with {"code":404,"data":"User don't exist"})
  // Note: verified Zhihu deviation: code === 20000 can indicate success!
  if (typeof parsed.code === "number" && parsed.code !== 0 && parsed.code !== 20000) {
    return null;
  }

  const target = (parsed.data && typeof parsed.data === "object"
    ? parsed.data
    : parsed) as Record<string, unknown>;

  const uidStr = target.uid != null ? String(target.uid).trim() : "";
  const hashId = typeof target.hash_id === "string" ? target.hash_id.trim() : "";
  if (!uidStr && !hashId) {
    return null;
  }

  return {
    uid: uidStr || hashId,
    hash_id: hashId || uidStr,
    fullname: typeof target.fullname === "string" && target.fullname.trim() ? target.fullname.trim() : "知乎授权用户",
    headline: typeof target.headline === "string" ? target.headline.trim() : "",
    description: typeof target.description === "string" ? target.description.trim() : "",
    avatar_path: typeof target.avatar_path === "string" ? target.avatar_path.trim() : "",
    url: typeof target.url === "string" ? target.url.trim() : "",
  };
}

/**
 * Exchange authorization_code for OAuth access_token on the server side.
 * Verified path: POST https://openapi.zhihu.com/access_token (application/x-www-form-urlencoded)
 */
export async function exchangeZhihuAuthorizationCode(code: string): Promise<{
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}> {
  const appId = process.env.ZHIHU_OAUTH_APP_ID?.trim();
  const appKey = process.env.ZHIHU_OAUTH_APP_KEY?.trim();
  const redirectUri =
    process.env.ZHIHU_OAUTH_REDIRECT_URI?.trim() || "http://localhost:3000/api/auth/zhihu/callback";

  if (!appId || !appKey) {
    throw new Error("缺少服务端 ZHIHU_OAUTH_APP_ID 或 ZHIHU_OAUTH_APP_KEY");
  }

  const form = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
    code,
  });

  const res = await fetch("https://openapi.zhihu.com/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`换取知乎 OAuth Token 失败 (HTTP ${res.status})`);
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const dataObj = (parsed.data && typeof parsed.data === "object"
    ? parsed.data
    : parsed) as Record<string, unknown>;

  const accessToken =
    typeof dataObj.access_token === "string" ? dataObj.access_token.trim() : "";
  if (!accessToken) {
    throw new Error("知乎 OAuth Token 接口未返回有效 access_token");
  }

  const tokenType = typeof dataObj.token_type === "string" ? dataObj.token_type : "Bearer";
  const expiresIn = Number(dataObj.expires_in) > 0 ? Number(dataObj.expires_in) : 3600;
  return { accessToken, tokenType, expiresIn };
}

/**
 * Fetch authorized user's basic profile via GET https://openapi.zhihu.com/user
 * Only uses Authorization: Bearer <access_token> (no Access Secret needed).
 */
export async function fetchZhihuOAuthUserProfile(accessToken: string): Promise<ZhihuOAuthUserProfile> {
  const res = await fetch("https://openapi.zhihu.com/user", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`获取知乎授权用户信息失败 (HTTP ${res.status})`);
  }

  const profile = parseZhihuUserJsonLosslessly(rawText);
  if (!profile) {
    throw new Error("知乎用户信息接口未返回有效用户标识（鉴权失败或用户不存在）");
  }
  return profile;
}

/**
 * Provision (or reuse) a Personal Agent + Demand Card for the Zhihu OAuth user,
 * and store the opaque server-side OAuth session (token NEVER leaves server).
 */
export function createOAuthSessionForUser(params: {
  profile: ZhihuOAuthUserProfile;
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  isMock: boolean;
}): OAuthSessionPublicInfo {
  const db = getDb();
  const now = nowIso();
  const expiresAt = new Date(Date.now() + params.expiresIn * 1000).toISOString();
  const userId = `zhihu_${params.profile.hash_id.slice(0, 16)}`;
  const sessionId = `osid_${crypto.randomBytes(18).toString("hex")}`;

  // Provision local Personal Agent if first time logging in with this Zhihu account
  const existingAgent = db.prepare("SELECT user_id FROM agents WHERE user_id = ?").get(userId);
  if (!existingAgent) {
    const agentId = uid("agent");
    const headline = params.profile.headline || "知乎 OAuth 授权研究者";
    const problem =
      params.profile.description ||
      `来自知乎授权账号 ${params.profile.fullname}：希望基于我的知乎经验与研究兴趣，在「极北之地」和跨学科协作中发现互补合作者。`;

    db.prepare(`
      INSERT INTO agents (
        id, user_id, user_name, agent_name, headline, bio, current_problem,
        preferences, share_boundary, long_term_memory_enabled, discovery_enabled,
        auto_prechat_enabled, max_prechat_rounds, max_prechat_budget_usd,
        avatar_color, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 4, 0.08, '#0284c7', ?, ?)
    `).run(
      agentId,
      userId,
      params.profile.fullname,
      `${params.profile.fullname}·知乎代理`,
      headline,
      params.profile.description || `${params.profile.fullname} 通过知乎 OAuth 授权创建的个人 Agent`,
      problem,
      "偏好有真实资料依据的跨学科讨论；未验证假设保持待确认标注。",
      "仅对外公开已确认的记忆与需求卡；知乎 OAuth Token 严格留在服务端。",
      now,
      now
    );

    db.prepare(`
      INSERT OR IGNORE INTO demand_cards (
        id, user_id, raw_problem, structured_need, what_i_offer,
        human_capabilities_note, boundaries, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `).run(
      uid("dc"),
      userId,
      problem,
      "寻找具备互补视角与真实场景约束的研究合作者。",
      `知乎授权账号公开方向：${headline}`,
      `${headline}（个人简介自述，不等同于自动可执行 Skill）`,
      "仅共享已确认的公开需求与记忆；严禁泄露私有内容。",
      now
    );
  }

  db.prepare(`
    INSERT INTO oauth_sessions (
      session_id, user_id, zhihu_uid, zhihu_hash_id, fullname, headline,
      avatar_path, access_token, token_type, is_mock, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sessionId,
    userId,
    params.profile.uid,
    params.profile.hash_id,
    params.profile.fullname,
    params.profile.headline,
    params.profile.avatar_path,
    params.accessToken,
    params.tokenType,
    params.isMock ? 1 : 0,
    expiresAt,
    now
  );

  logAudit({
    actorUserId: userId,
    action: params.isMock ? "zhihu_oauth_mock_login" : "zhihu_oauth_login",
    targetType: "oauth_session",
    targetId: userId,
    allowed: true,
    detail: `知乎 OAuth 登录成功（用户=${params.profile.fullname}，uid=${params.profile.uid}，isMock=${params.isMock}；Token 仅存服务端）`,
  });

  return {
    sessionId,
    userId,
    zhihuUid: params.profile.uid,
    zhihuHashId: params.profile.hash_id,
    fullname: params.profile.fullname,
    headline: params.profile.headline,
    avatarPath: params.profile.avatar_path,
    isMock: params.isMock,
    expiresAt,
  };
}

/**
 * Read active (non-expired) server-side OAuth session from HttpOnly cookie.
 * NEVER exposes access_token to the caller/frontend!
 */
export async function getActiveOAuthSession(): Promise<OAuthSessionPublicInfo | null> {
  try {
    const cookieStore = await cookies();
    const sid = cookieStore.get(OAUTH_SESSION_COOKIE)?.value;
    if (!sid) return null;

    const db = getDb();
    const row = db
      .prepare("SELECT * FROM oauth_sessions WHERE session_id = ?")
      .get(sid) as
      | {
          session_id: string;
          user_id: string;
          zhihu_uid: string;
          zhihu_hash_id: string;
          fullname: string;
          headline: string;
          avatar_path: string;
          is_mock: number;
          expires_at: string;
        }
      | undefined;

    if (!row) return null;

    // Enforce expiration strictly — never fall back to Access Secret owner!
    if (Date.parse(row.expires_at) <= Date.now()) {
      db.prepare("DELETE FROM oauth_sessions WHERE session_id = ?").run(sid);
      return null;
    }

    return {
      sessionId: row.session_id,
      userId: row.user_id,
      zhihuUid: row.zhihu_uid,
      zhihuHashId: row.zhihu_hash_id,
      fullname: row.fullname,
      headline: row.headline,
      avatarPath: row.avatar_path,
      isMock: Boolean(row.is_mock),
      expiresAt: row.expires_at,
    };
  } catch {
    return null;
  }
}

export function deleteOAuthSession(sessionId: string) {
  const db = getDb();
  const row = db
    .prepare("SELECT user_id FROM oauth_sessions WHERE session_id = ?")
    .get(sessionId) as { user_id: string } | undefined;
  db.prepare("DELETE FROM oauth_sessions WHERE session_id = ?").run(sessionId);
  if (row) {
    logAudit({
      actorUserId: row.user_id,
      action: "zhihu_oauth_logout",
      targetType: "oauth_session",
      targetId: row.user_id,
      allowed: true,
      detail: "用户主动退出知乎 OAuth 登录，服务端 Token 映射已清理（不自动重新登录）",
    });
  }
}
