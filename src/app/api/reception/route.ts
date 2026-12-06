import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { handleInboundInquiry } from "@/lib/reception-engine";
import { getCurrentUserId, logAudit } from "@/lib/security";
import type { AgentProfile, InboundInquiry } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const inquiries = db
    .prepare("SELECT * FROM inbound_inquiries WHERE host_user_id = ? ORDER BY created_at DESC LIMIT 15")
    .all(userId) as unknown as InboundInquiry[];

  return NextResponse.json({ inquiries });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    visitorName: string;
    visitorRole?: string;
    question: string;
    hostUserId?: string;
  };

  if (!body.visitorName?.trim() || !body.question?.trim()) {
    return NextResponse.json({ error: "请填写来访者姓名与提问内容" }, { status: 400 });
  }

  try {
    const result = handleInboundInquiry({
      hostUserId: body.hostUserId || userId,
      visitorName: body.visitorName,
      visitorRole: body.visitorRole || "外部来访研究者",
      question: body.question,
    });
    return NextResponse.json(result);
  } catch (e: unknown) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "来访接待失败" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    inquiryId: string;
    decision: "accepted" | "declined";
  };

  const inq = db
    .prepare("SELECT * FROM inbound_inquiries WHERE id = ? AND host_user_id = ?")
    .get(body.inquiryId, userId) as unknown as InboundInquiry | undefined;
  if (!inq) {
    return NextResponse.json({ error: "来访记录不存在或无权限" }, { status: 404 });
  }

  if (body.decision === "declined") {
    db.prepare("UPDATE inbound_inquiries SET status = 'declined' WHERE id = ?").run(inq.id);
    logAudit({
      actorUserId: userId,
      action: "inbound_inquiry_declined",
      targetType: "inbound_inquiry",
      targetId: inq.id,
      allowed: true,
      detail: `主人选择不接管来访者 ${inq.visitor_name} 的沟通请求`,
    });
    return NextResponse.json({ status: "declined" });
  }

  // Accepted -> create collaborative workspace with clear speaker distinction
  const host = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(userId) as unknown as AgentProfile;
  const now = nowIso();
  const wsId = uid("ws");

  db.prepare(`
    INSERT INTO workspaces (
      id, title, problem_definition, creator_user_id, participant_user_ids_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(
    wsId,
    `${host.user_name} × ${inq.visitor_name}（来访转交协作）`,
    `由来访接待转交的具体问题：${inq.question}`,
    userId,
    JSON.stringify([userId]),
    now,
    now
  );

  const insertMsg = db.prepare(`
    INSERT INTO workspace_messages (
      id, workspace_id, sender_type, sender_user_id, sender_label, content, citations_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertMsg.run(
    uid("wmsg"),
    wsId,
    "system",
    "system",
    "来访转交说明",
    `本空间由 ${host.agent_name} 在公开边界内初筛后转交真人接管。以下保留来访原问题与 Agent 代接待记录，后续由真人本人亲自确认推进。`,
    "[]",
    now
  );
  insertMsg.run(
    uid("wmsg"),
    wsId,
    "human",
    "visitor",
    `${inq.visitor_name}（来访真人）`,
    inq.question,
    "[]",
    now
  );
  insertMsg.run(
    uid("wmsg"),
    wsId,
    "user_agent",
    userId,
    `${host.agent_name}（个人 Agent 代接待 · 非本人）`,
    inq.agent_reply,
    inq.used_memory_ids_json,
    now
  );

  db.prepare("UPDATE inbound_inquiries SET status = 'accepted', workspace_id = ? WHERE id = ?").run(
    wsId,
    inq.id
  );

  logAudit({
    actorUserId: userId,
    action: "inbound_inquiry_accepted",
    targetType: "workspace",
    targetId: wsId,
    allowed: true,
    detail: `真人接管来访者 ${inq.visitor_name} 的高价值沟通，创建协作空间 ${wsId}`,
  });

  return NextResponse.json({ status: "accepted", workspaceId: wsId });
}
