import crypto from "node:crypto";
import os from "node:os";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getDb, nowIso, uid } from "@/lib/db";
import { DEMO_USER_COOKIE, logAudit } from "@/lib/security";

const VIRTUAL_ADAPTER_RE = /(meta|clash|tun|tap|vethernet|wsl|docker|vmware|virtualbox|vbox|tailscale|zerotier|loopback|hyper-v)/i;

function getLanAndLocalOrigins(request: Request): { lanOrigin: string; localOrigin: string } {
  const url = new URL(request.url);
  const hostHeader = request.headers.get("host") || url.host;
  const proto = request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "") || "http";
  const [rawHost, rawPort] = hostHeader.split(":");
  const portSuffix = rawPort ? `:${rawPort}` : url.port ? `:${url.port}` : "";

  const isLocalLike =
    rawHost === "localhost" || rawHost === "127.0.0.1" || rawHost === "0.0.0.0";

  const localOrigin = isLocalLike
    ? `${proto}://localhost${portSuffix}`
    : `${proto}://${hostHeader}`;

  if (!isLocalLike) {
    return { lanOrigin: localOrigin, localOrigin };
  }

  const nets = os.networkInterfaces();
  const candidates: Array<{ score: number; address: string }> = [];

  for (const name of Object.keys(nets)) {
    const isVirtual = VIRTUAL_ADAPTER_RE.test(name);
    for (const net of nets[name] || []) {
      if (net.family !== "IPv4" || net.internal) continue;
      if (
        net.address.startsWith("198.18.") ||
        net.address.startsWith("198.19.") ||
        net.address.startsWith("169.254.")
      ) {
        continue;
      }
      let score = 0;
      if (!isVirtual) score += 100;
      if (/wlan|wi-fi|wifi|ethernet|以太网/i.test(name)) score += 50;
      if (net.address.startsWith("192.168.")) score += 30;
      else if (net.address.startsWith("10.")) score += 25;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(net.address)) score += 15;
      candidates.push({ score, address: net.address });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > 0) {
    return {
      lanOrigin: `${proto}://${candidates[0].address}${portSuffix}`,
      localOrigin,
    };
  }
  return { lanOrigin: localOrigin, localOrigin };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const ticketId = url.searchParams.get("ticket")?.trim();
  if (!ticketId) {
    return NextResponse.json({ error: "缺少 ticket" }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM qr_login_tickets WHERE ticket_id = ?")
    .get(ticketId) as
    | {
        ticket_id: string;
        status: string;
        user_id: string | null;
        user_name: string | null;
        topic: string | null;
        expires_at: string;
      }
    | undefined;

  if (!row) {
    return NextResponse.json({ status: "not_found" }, { status: 404 });
  }

  if (Date.parse(row.expires_at) <= Date.now() && row.status !== "confirmed") {
    return NextResponse.json({ status: "expired" });
  }

  if (row.status === "confirmed" && row.user_id) {
    const res = NextResponse.json({
      status: "confirmed",
      userId: row.user_id,
      userName: row.user_name,
      topic: row.topic,
    });
    res.cookies.set(DEMO_USER_COOKIE, row.user_id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    return res;
  }

  return NextResponse.json({ status: row.status });
}

export async function POST(request: Request) {
  const db = getDb();
  const url = new URL(request.url);
  const body = (await request.json()) as {
    action: "create" | "confirm";
    ticketId?: string;
    userName?: string;
    topic?: string;
  };

  if (body.action === "create") {
    const ticketId = `qr_${crypto.randomBytes(10).toString("hex")}`;
    const now = nowIso();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO qr_login_tickets (ticket_id, status, expires_at, created_at)
      VALUES (?, 'pending', ?, ?)
    `).run(ticketId, expiresAt, now);

    const { lanOrigin, localOrigin } = getLanAndLocalOrigins(request);
    const mobileUrl = `${lanOrigin}/mobile-login?ticket=${encodeURIComponent(ticketId)}`;
    const localUrl = `${localOrigin}/mobile-login?ticket=${encodeURIComponent(ticketId)}`;
    const qrSvg = await QRCode.toString(mobileUrl, {
      type: "svg",
      margin: 1,
      width: 196,
      color: { dark: "#0f172a", light: "#ffffff" },
    });

    return NextResponse.json({
      ticketId,
      mobileUrl,
      localUrl,
      qrSvg,
      expiresAt,
    });
  }

  if (body.action === "confirm" && body.ticketId) {
    const row = db
      .prepare("SELECT * FROM qr_login_tickets WHERE ticket_id = ?")
      .get(body.ticketId) as { ticket_id: string; status: string; expires_at: string } | undefined;
    if (!row) {
      return NextResponse.json({ error: "二维码已失效，请刷新二维码" }, { status: 404 });
    }
    if (Date.parse(row.expires_at) <= Date.now()) {
      return NextResponse.json({ error: "二维码已过期，请重新扫码" }, { status: 400 });
    }

    const userName = (body.userName || "").trim() || "知遇探索者";
    const topic =
      (body.topic || "").trim() ||
      "想找跨学科伙伴一起打磨一个有真实依据的研究课题，并沉淀为可视化成果。";

    const userId = uid("user");
    const agentId = uid("agent");
    const now = nowIso();
    const colors = ["#0284c7", "#2563eb", "#059669", "#7c3aed"];
    const color = colors[Math.floor(Math.random() * colors.length)];

    db.prepare(`
      INSERT INTO agents (
        id, user_id, user_name, agent_name, headline, bio, current_problem,
        preferences, share_boundary, long_term_memory_enabled, discovery_enabled,
        auto_prechat_enabled, max_prechat_rounds, max_prechat_budget_usd,
        avatar_color, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 4, 0.08, ?, ?, ?)
    `).run(
      agentId,
      userId,
      userName,
      `${userName}的个人 Agent`,
      `扫码入驻研究者 · ${topic.slice(0, 26)}`,
      `${userName} 通过扫码一键创建的个人 Agent`,
      topic,
      "偏好有真实依据的跨学科讨论，重视低注意力高效沟通。",
      "仅对外公开已确认的需求卡与公开记忆，私有资料严格保密。",
      color,
      now,
      now
    );

    db.prepare(`
      INSERT INTO demand_cards (
        id, user_id, raw_problem, structured_need, what_i_offer,
        human_capabilities_note, boundaries, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `).run(
      uid("dc"),
      userId,
      topic,
      `围绕「${topic.slice(0, 60)}」寻找有互补经验的合作者。`,
      "我的公开研究笔记与问题拆解思路。",
      `${userName} 的个人研究方向（自述，不等同于自动可执行工具）。`,
      "仅对外共享已确认的公开记忆与需求卡。",
      now
    );

    db.prepare(`
      INSERT INTO memories (
        id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
        visibility, source_ref_type, source_ref_id, source_excerpt,
        event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
      ) VALUES (?, 'user', ?, 'active_goal', ?, 'active', 'user_stated', 'discoverable', 'qr_onboarding', ?, ?, ?, ?, NULL, NULL, '[]', NULL)
    `).run(
      uid("mem"),
      userId,
      `当前研究目标：${topic}`,
      body.ticketId,
      "扫码入驻时由本人填写的核心问题",
      now,
      now
    );

    db.prepare(`
      UPDATE qr_login_tickets
      SET status = 'confirmed', user_id = ?, user_name = ?, topic = ?
      WHERE ticket_id = ?
    `).run(userId, userName, topic, body.ticketId);

    logAudit({
      actorUserId: userId,
      action: "qr_scan_login_confirmed",
      targetType: "agent",
      targetId: agentId,
      allowed: true,
      detail: `通过扫码一键登录并创建个人 Agent「${userName}的个人 Agent」`,
    });

    const res = NextResponse.json({
      ok: true,
      userId,
      userName,
      message: "扫码确认成功！电脑端将自动登录并进入你的个人 Agent 工作台。",
    });
    res.cookies.set(DEMO_USER_COOKIE, userId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    return res;
  }

  return NextResponse.json({ error: "无效操作" }, { status: 400 });
}
