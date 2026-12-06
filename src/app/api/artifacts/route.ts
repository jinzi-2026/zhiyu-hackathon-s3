import { NextResponse } from "next/server";
import { getDb, nowIso, uid } from "@/lib/db";
import { getCurrentUserId, logAudit } from "@/lib/security";
import { Scene3DConfigSchema, type ArtifactItem } from "@/lib/types";

export async function GET(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);

  // Return artifacts owned by user or belonging to a workspace the user participates in
  const all = db
    .prepare("SELECT * FROM artifacts ORDER BY updated_at DESC")
    .all() as unknown as ArtifactItem[];

  const userWorkspaces = db
    .prepare("SELECT id, participant_user_ids_json, creator_user_id FROM workspaces")
    .all() as Array<{ id: string; participant_user_ids_json: string; creator_user_id: string }>;

  const allowedWsIds = new Set(
    userWorkspaces
      .filter((w) => {
        try {
          return (
            w.creator_user_id === userId ||
            (JSON.parse(w.participant_user_ids_json) as string[]).includes(userId)
          );
        } catch {
          return w.creator_user_id === userId;
        }
      })
      .map((w) => w.id)
  );

  const visible = all.filter(
    (a) => a.owner_user_id === userId || (a.workspace_id && allowedWsIds.has(a.workspace_id))
  );

  return NextResponse.json({ artifacts: visible });
}

export async function PATCH(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    id: string;
    title?: string;
    payload?: unknown;
  };

  const existing = db
    .prepare("SELECT * FROM artifacts WHERE id = ?")
    .get(body.id) as unknown as ArtifactItem | undefined;
  if (!existing) {
    return NextResponse.json({ error: "成果不存在" }, { status: 404 });
  }

  // Strictly validate 3D scene config via Zod (never accept arbitrary executable scripts)
  if (existing.artifact_type === "scene_3d" && body.payload !== undefined) {
    const parsed = Scene3DConfigSchema.safeParse(body.payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "3D 场景配置校验失败（仅允许结构化参数）", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    db.prepare(
      "UPDATE artifacts SET title = ?, payload_json = ?, is_schematic = 1, updated_at = ? WHERE id = ?"
    ).run(body.title || existing.title, JSON.stringify(parsed.data), nowIso(), existing.id);

    logAudit({
      actorUserId: userId,
      action: "artifact_3d_save",
      targetType: "artifact",
      targetId: existing.id,
      allowed: true,
      detail: `保存 3D 示意场景参数（基站高度=${parsed.data.params.baseStationHeight}m，频段=${parsed.data.params.frequencyGhz}GHz，材质=${parsed.data.params.obstacleMaterial}）`,
    });
  } else if (body.title) {
    db.prepare("UPDATE artifacts SET title = ?, updated_at = ? WHERE id = ?").run(
      body.title,
      nowIso(),
      existing.id
    );
  }

  const updated = db.prepare("SELECT * FROM artifacts WHERE id = ?").get(existing.id);
  return NextResponse.json({ artifact: updated });
}

export async function POST(request: Request) {
  const db = getDb();
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as {
    title: string;
    summary: string;
    artifactType: "knowledge_card" | "diagram_2d" | "scene_3d";
    payload: unknown;
    workspaceId?: string | null;
  };

  if (body.artifactType === "scene_3d") {
    const parsed = Scene3DConfigSchema.safeParse(body.payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "3D 场景配置结构校验未通过", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
  }

  const id = uid("art");
  const now = nowIso();
  db.prepare(`
    INSERT INTO artifacts (
      id, workspace_id, owner_user_id, artifact_type, title, summary,
      is_schematic, payload_json, source_refs_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, '[]', ?, ?)
  `).run(
    id,
    body.workspaceId ?? null,
    userId,
    body.artifactType,
    body.title,
    body.summary,
    JSON.stringify(body.payload),
    now,
    now
  );

  const created = db.prepare("SELECT * FROM artifacts WHERE id = ?").get(id);
  return NextResponse.json({ artifact: created });
}
