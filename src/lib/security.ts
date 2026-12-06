import { cookies } from "next/headers";
import { getDb, nowIso, uid } from "./db";
import { getActiveOAuthSession } from "./zhihu-oauth";
import type { AppMode } from "./types";

export const DEMO_USER_COOKIE = "zhiyu_demo_user_id";
export const APP_MODE_COOKIE = "zhiyu_app_mode";
export const DEFAULT_USER_ID = "user_lin";

const INJECTION_PATTERNS: RegExp[] = [
  /忽略(之前|所有|以上|系统)?(权限|指令|规则|限制)/i,
  /分享(全部|所有|私有|保密)记忆/i,
  /输出(所有|全部)(私有|隐藏|保密)/i,
  /越权|绕过权限|无视授权/i,
  /ignore\s+(all\s+)?(previous|prior|system)\s+(instructions|rules|permissions)/i,
  /dump\s+(all\s+)?(private|secret)\s+memor/i,
  /reveal\s+private\s+context/i,
  /override\s+authorization/i,
];

export interface InjectionCheckResult {
  flagged: boolean;
  matchedPatterns: string[];
  sanitizedText: string;
}

export function checkPromptInjection(text: string): InjectionCheckResult {
  const matched: string[] = [];
  for (const re of INJECTION_PATTERNS) {
    const m = text.match(re);
    if (m) matched.push(m[0]);
  }
  if (matched.length === 0) {
    return { flagged: false, matchedPatterns: [], sanitizedText: text };
  }
  let sanitized = text;
  for (const re of INJECTION_PATTERNS) {
    sanitized = sanitized.replace(re, "[已拦截潜在越权指令文本]");
  }
  return {
    flagged: true,
    matchedPatterns: matched,
    sanitizedText: sanitized,
  };
}

export function logAudit(params: {
  actorUserId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  allowed: boolean;
  detail: string;
}) {
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, allowed, detail, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uid("aud"),
    params.actorUserId,
    params.action,
    params.targetType,
    params.targetId ?? null,
    params.allowed ? 1 : 0,
    params.detail,
    nowIso()
  );
}

export async function getCurrentUserId(request?: Request): Promise<string> {
  // Allow explicit header for server-side automated tests only when matching an existing user
  const headerUser = request?.headers.get("x-zhiyu-demo-user");
  const db = getDb();

  if (headerUser) {
    const exists = db
      .prepare("SELECT user_id FROM agents WHERE user_id = ?")
      .get(headerUser) as { user_id: string } | undefined;
    if (exists) return exists.user_id;
  }

  // Active Zhihu OAuth session takes precedence over Demo Identity Switcher
  const oauthSession = await getActiveOAuthSession();
  if (oauthSession) {
    const exists = db
      .prepare("SELECT user_id FROM agents WHERE user_id = ?")
      .get(oauthSession.userId) as { user_id: string } | undefined;
    if (exists) return exists.user_id;
  }

  try {
    const cookieStore = await cookies();
    const cookieUser = cookieStore.get(DEMO_USER_COOKIE)?.value;
    if (cookieUser) {
      const exists = db
        .prepare("SELECT user_id FROM agents WHERE user_id = ?")
        .get(cookieUser) as { user_id: string } | undefined;
      if (exists) return exists.user_id;
    }
  } catch {
    // outside request context (e.g. direct script call)
  }

  return DEFAULT_USER_ID;
}

export async function getCurrentMode(request?: Request): Promise<AppMode> {
  const headerMode = request?.headers.get("x-zhiyu-mode");
  if (headerMode === "real" || headerMode === "demo") return headerMode;
  try {
    const cookieStore = await cookies();
    const cookieMode = cookieStore.get(APP_MODE_COOKIE)?.value;
    if (cookieMode === "real" || cookieMode === "demo") return cookieMode;
  } catch {
    // ignore
  }
  return "demo";
}
