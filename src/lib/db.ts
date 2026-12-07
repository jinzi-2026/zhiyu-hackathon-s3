import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Scene3DConfig } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = process.env.ZHIYU_DB_PATH || path.join(DATA_DIR, "zhiyu.db");

const SCHEMA_VERSION = 6;

declare global {
  // eslint-disable-next-line no-var
  var __zhiyuDb: DatabaseSync | undefined;
  // eslint-disable-next-line no-var
  var __zhiyuSchemaVersion: number | undefined;
}

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function getDb(): DatabaseSync {
  if (globalThis.__zhiyuDb) {
    if (globalThis.__zhiyuSchemaVersion !== SCHEMA_VERSION) {
      initSchema(globalThis.__zhiyuDb);
      ensureDemandCardsSeeded(globalThis.__zhiyuDb);
      globalThis.__zhiyuSchemaVersion = SCHEMA_VERSION;
    }
    return globalThis.__zhiyuDb;
  }
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  initSchema(db);
  seedIfEmpty(db);
  ensureDemandCardsSeeded(db);
  globalThis.__zhiyuDb = db;
  globalThis.__zhiyuSchemaVersion = SCHEMA_VERSION;
  return db;
}

export function resetDbForTests(customDbPath?: string): DatabaseSync {
  if (globalThis.__zhiyuDb) {
    try {
      globalThis.__zhiyuDb.close();
    } catch {
      // ignore
    }
    globalThis.__zhiyuDb = undefined;
  }
  const target = customDbPath || DB_PATH;
  const dir = path.dirname(target);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
  const db = new DatabaseSync(target);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  initSchema(db);
  seedIfEmpty(db);
  ensureDemandCardsSeeded(db);
  globalThis.__zhiyuDb = db;
  return db;
}

function ensureDemandCardsSeeded(db: DatabaseSync) {
  const count = (db.prepare("SELECT COUNT(*) as c FROM demand_cards").get() as { c: number }).c;
  if (count > 0) return;

  const now = nowIso();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO demand_cards (
      id, user_id, raw_problem, structured_need, what_i_offer,
      human_capabilities_note, boundaries, status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `);

  insert.run(
    "dc_lin",
    "user_lin",
    "我想验证室内毫米波遮挡模型在移动机器人路径规划中的实际作用，但缺少真实的机器人运动与时延约束。",
    "寻找具备室内移动机器人（UGV）运动学参数与端到端控制时延指标的合作者，共同定义可检验的对照基线。",
    "室内 28GHz 遮挡衰减笔记、结构化 3D 传播示意图参数建模（概念级，非实测仿真）。",
    "擅长无线通信建模、室内传播路径分析与数学建模（个人自述，不等同于自动可执行仿真工具）。",
    "仅公开理论建模笔记与合作目标；未发表芯片实测数据严格私有，暂不承接纯外包开发。",
    now
  );

  insert.run(
    "dc_su",
    "user_su",
    "室内巡检机器人在承重墙拐角频繁出现 200ms 以上丢包尖峰，想把信号盲区规避写进局部路径规划器。",
    "需要懂无线传播与毫米波遮挡建模的研究者，把墙体遮挡风险量化为可计算的代价函数接口。",
    "脱敏后的轮式机器人运动约束（<=1.2m/s，转弯半径 >=0.45m）、30ms 控制时延指标与轨迹校验 Skill。",
    "擅长室内机器人 SLAM、局部路径规划与嵌入式控制调试（个人自述）。",
    "仅共享脱敏约束与公开技术笔记；厂房客户信息与内部固件代码严格私有。",
    now
  );

  insert.run(
    "dc_chen",
    "user_chen",
    "正在梳理无线感知与具身智能交叉领域的综述，需要一手跨学科案例检验常见方法学漏洞。",
    "寻找正在定义交叉研究问题与对照基线的团队，提供文献反例与实验设计漏洞审查。",
    "18 篇交叉领域文献反例清单与实验对照组审查 Skill。",
    "擅长跨学科文献综述、反例挖掘与科学方法论评审（个人自述）。",
    "当前只做文献分析与方法评审，暂时不接任何代码实现或硬件实验。",
    now
  );
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      user_name TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      headline TEXT NOT NULL,
      bio TEXT NOT NULL,
      current_problem TEXT NOT NULL,
      preferences TEXT NOT NULL,
      share_boundary TEXT NOT NULL,
      long_term_memory_enabled INTEGER NOT NULL DEFAULT 1,
      discovery_enabled INTEGER NOT NULL DEFAULT 1,
      auto_prechat_enabled INTEGER NOT NULL DEFAULT 1,
      max_prechat_rounds INTEGER NOT NULL DEFAULT 4,
      max_prechat_budget_usd REAL NOT NULL DEFAULT 0.08,
      autonomy_level INTEGER NOT NULL DEFAULT 2,
      daily_patrol_limit INTEGER NOT NULL DEFAULT 3,
      auto_connect_threshold INTEGER NOT NULL DEFAULT 75,
      open_explore_style TEXT NOT NULL DEFAULT 'balanced',
      is_external INTEGER NOT NULL DEFAULT 0,
      external_endpoint TEXT,
      avatar_color TEXT NOT NULL DEFAULT '#2563eb',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS knowledge_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_url TEXT,
      author_note TEXT,
      visibility TEXT NOT NULL DEFAULT 'private',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      owner_type TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      memory_type TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_confirm',
      epistemic_tag TEXT NOT NULL DEFAULT 'model_inferred',
      visibility TEXT NOT NULL DEFAULT 'private',
      source_ref_type TEXT NOT NULL,
      source_ref_id TEXT,
      source_excerpt TEXT NOT NULL DEFAULT '',
      event_time TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      supersedes_id TEXT,
      conflict_with_id TEXT,
      linked_memory_ids TEXT NOT NULL DEFAULT '[]',
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      input_schema TEXT NOT NULL,
      output_schema TEXT NOT NULL,
      execution_condition TEXT NOT NULL,
      verification_level TEXT NOT NULL DEFAULT 'self_declared',
      evidence_ref TEXT,
      execution_count INTEGER NOT NULL DEFAULT 0,
      visibility TEXT NOT NULL DEFAULT 'discoverable',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS discovery_cache (
      user_id TEXT PRIMARY KEY,
      summary_text TEXT NOT NULL,
      source_memory_ids_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rejection_cooldowns (
      id TEXT PRIMARY KEY,
      initiator_user_id TEXT NOT NULL,
      target_user_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(initiator_user_id, target_user_id)
    );

    CREATE TABLE IF NOT EXISTS a2a_sessions (
      id TEXT PRIMARY KEY,
      initiator_user_id TEXT NOT NULL,
      target_user_id TEXT NOT NULL,
      status TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'demo',
      rounds_used INTEGER NOT NULL DEFAULT 0,
      max_rounds INTEGER NOT NULL DEFAULT 4,
      calls_used INTEGER NOT NULL DEFAULT 0,
      max_calls INTEGER NOT NULL DEFAULT 8,
      cost_usd REAL NOT NULL DEFAULT 0,
      max_cost_usd REAL NOT NULL DEFAULT 0.08,
      stop_reason TEXT,
      match_score REAL NOT NULL DEFAULT 0,
      report_json TEXT,
      used_memory_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS a2a_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      round_num INTEGER NOT NULL,
      sender_agent_id TEXT NOT NULL,
      sender_user_id TEXT NOT NULL,
      sender_label TEXT NOT NULL,
      content TEXT NOT NULL,
      citations_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS opportunity_cards (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      recipient_user_id TEXT NOT NULL,
      peer_user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      recommendation TEXT NOT NULL,
      summary TEXT NOT NULL,
      complementary_points_json TEXT NOT NULL DEFAULT '[]',
      uncertainties_json TEXT NOT NULL DEFAULT '[]',
      contributions_json TEXT NOT NULL DEFAULT '[]',
      suggested_topics_json TEXT NOT NULL DEFAULT '[]',
      agent_discussion_summary TEXT NOT NULL DEFAULT '',
      human_decisions_needed_json TEXT NOT NULL DEFAULT '[]',
      suggested_opening TEXT NOT NULL DEFAULT '',
      used_sources_json TEXT NOT NULL DEFAULT '[]',
      workspace_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      problem_definition TEXT NOT NULL,
      creator_user_id TEXT NOT NULL,
      participant_user_ids_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_messages (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      sender_type TEXT NOT NULL,
      sender_user_id TEXT NOT NULL,
      sender_label TEXT NOT NULL,
      content TEXT NOT NULL,
      citations_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_research_cards (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      epistemic_tag TEXT NOT NULL,
      source_ref TEXT NOT NULL DEFAULT '',
      author_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS artifacts (
      id TEXT PRIMARY KEY,
      workspace_id TEXT,
      owner_user_id TEXT NOT NULL,
      artifact_type TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      is_schematic INTEGER NOT NULL DEFAULT 1,
      payload_json TEXT NOT NULL,
      source_refs_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      allowed INTEGER NOT NULL DEFAULT 1,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demand_cards (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      raw_problem TEXT NOT NULL,
      structured_need TEXT NOT NULL,
      what_i_offer TEXT NOT NULL,
      human_capabilities_note TEXT NOT NULL,
      boundaries TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inbound_inquiries (
      id TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL,
      visitor_name TEXT NOT NULL,
      visitor_role TEXT NOT NULL,
      question TEXT NOT NULL,
      agent_reply TEXT NOT NULL,
      screening_verdict TEXT NOT NULL,
      alignment_score INTEGER NOT NULL DEFAULT 0,
      visual_brief_json TEXT NOT NULL DEFAULT '{}',
      used_memory_ids_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending_host',
      workspace_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS far_north_sessions (
      id TEXT PRIMARY KEY,
      proposer_user_id TEXT NOT NULL,
      proposer_agent_name TEXT NOT NULL,
      proposed_idea TEXT NOT NULL,
      inspired_by_json TEXT NOT NULL DEFAULT '[]',
      emergent_problem_json TEXT NOT NULL DEFAULT '{}',
      participant_agent_names_json TEXT NOT NULL DEFAULT '[]',
      workspace_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS far_north_turns (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      turn_order INTEGER NOT NULL,
      speaker_user_id TEXT NOT NULL,
      speaker_agent_name TEXT NOT NULL,
      speaker_role TEXT NOT NULL,
      content TEXT NOT NULL,
      citations_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oauth_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      zhihu_uid TEXT NOT NULL,
      zhihu_hash_id TEXT NOT NULL,
      fullname TEXT NOT NULL,
      headline TEXT NOT NULL DEFAULT '',
      avatar_path TEXT NOT NULL DEFAULT '',
      access_token TEXT NOT NULL,
      token_type TEXT NOT NULL DEFAULT 'Bearer',
      is_mock INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS qr_login_tickets (
      ticket_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      user_id TEXT,
      user_name TEXT,
      topic TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patrol_runs (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL,
      autonomy_level INTEGER NOT NULL DEFAULT 2,
      explore_style TEXT NOT NULL DEFAULT 'balanced',
      cognition_brief_json TEXT NOT NULL DEFAULT '{}',
      scanned_count INTEGER NOT NULL DEFAULT 0,
      contacted_count INTEGER NOT NULL DEFAULT 0,
      matched_count INTEGER NOT NULL DEFAULT 0,
      auto_connected_count INTEGER NOT NULL DEFAULT 0,
      steps_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
  `);

  // Safe idempotent column migrations for existing databases
  const agentCols = db.prepare("PRAGMA table_info(agents)").all() as Array<{ name: string }>;
  const colNames = new Set(agentCols.map((c) => c.name));
  if (!colNames.has("autonomy_level")) {
    db.exec("ALTER TABLE agents ADD COLUMN autonomy_level INTEGER NOT NULL DEFAULT 2;");
  }
  if (!colNames.has("daily_patrol_limit")) {
    db.exec("ALTER TABLE agents ADD COLUMN daily_patrol_limit INTEGER NOT NULL DEFAULT 3;");
  }
  if (!colNames.has("auto_connect_threshold")) {
    db.exec("ALTER TABLE agents ADD COLUMN auto_connect_threshold INTEGER NOT NULL DEFAULT 75;");
  }
  if (!colNames.has("open_explore_style")) {
    db.exec("ALTER TABLE agents ADD COLUMN open_explore_style TEXT NOT NULL DEFAULT 'balanced';");
  }
  if (!colNames.has("is_external")) {
    db.exec("ALTER TABLE agents ADD COLUMN is_external INTEGER NOT NULL DEFAULT 0;");
  }
  if (!colNames.has("external_endpoint")) {
    db.exec("ALTER TABLE agents ADD COLUMN external_endpoint TEXT;");
  }
}

export const DEFAULT_SCENE_3D: Scene3DConfig = {
  scene_type: "wireless_robot_propagation",
  is_schematic: true,
  disclaimer:
    "本 3D 场景为结构化参数驱动的概念示意图（Schematic），用于辅助通信建模与机器人路径约束讨论，不代表经过实测或电磁场求解器验证的真实信道仿真。",
  params: {
    baseStationHeight: 4.2,
    robotX: 3.4,
    robotZ: 1.2,
    obstacleX: 0.4,
    obstacleWidth: 1.8,
    obstacleMaterial: "concrete",
    frequencyGhz: 28,
  },
  annotations: [
    {
      objectKey: "base_station",
      title: "室内毫米波基站 (BS)",
      explanation:
        "假设部署于室内高处，提供 28 GHz 高带宽回传链路，但对非视距（NLoS）遮挡高度敏感。",
      evidenceRef: "知识库 #know_lin_1：室内毫米波遮挡衰减笔记",
    },
    {
      objectKey: "robot",
      title: "移动协作机器人 (UGV)",
      explanation:
        "承载实时视觉 SLAM 与远程控制指令，在遮挡区需要切换至反射径或低频备份链路以维持 <30ms 抖动上界。",
      evidenceRef: "知识库 #know_su_1：室内巡检机器人避障与时延约束",
    },
    {
      objectKey: "obstacle",
      title: "承重墙 / 动态障碍物",
      explanation:
        "混凝土、玻璃与金属材质带来不同穿透损耗（示意估算值），当障碍物切入视距走廊时直射路径衰减加剧。",
      evidenceRef: "协作空间假设 H1：材质穿透损耗与绕射阈值",
    },
    {
      objectKey: "los_path",
      title: "视距直射路径 (LoS)",
      explanation:
        "基站天线与机器人接收端之间的几何直线；被障碍物拦截时以红色虚线标示受阻状态。",
      evidenceRef: "几何射线相交判定（概念模型）",
    },
    {
      objectKey: "reflected_path",
      title: "侧墙反射路径 (NLoS 备选)",
      explanation:
        "当直射径受阻时，经由室内侧墙单次镜面反射到达机器人的示意路径，路径更长且存在额外反射损耗。",
      evidenceRef: "协作空间方法 M2：通信感知联合路径规划基线",
    },
  ],
};

function seedIfEmpty(db: DatabaseSync) {
  const row = db.prepare("SELECT COUNT(*) as c FROM agents").get() as { c: number };
  if (row.c > 0) return;

  const t0 = "2026-11-28T09:00:00.000Z";
  const t1 = "2026-12-01T14:30:00.000Z";
  const t2 = "2026-12-04T16:00:00.000Z";

  const insertAgent = db.prepare(`
    INSERT INTO agents (
      id, user_id, user_name, agent_name, headline, bio, current_problem,
      preferences, share_boundary, long_term_memory_enabled, discovery_enabled,
      auto_prechat_enabled, max_prechat_rounds, max_prechat_budget_usd,
      avatar_color, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAgent.run(
    "agent_lin",
    "user_lin",
    "林知行",
    "知行·通信代理",
    "无线通信建模 / 毫米波信道与遮挡分析",
    "通信工程博士生，专注室内高频信道建模与非视距遮挡补偿，希望找到真实机器人移动场景验证联合优化假设。",
    "寻找带有室内移动约束与实时控制时延指标的机器人场景，共同定义“通信感知联合避障”的可检验基线问题。",
    "偏好有明确公式/数据依据的讨论；不接受没有场景约束的泛泛空谈；首次交流先确认能力边界。",
    "仅共享已确认的公开研究方向、公开建模笔记摘要与当前合作诉求；未发表实验原始数据与个人审稿意见严格私有。",
    1,
    1,
    1,
    4,
    0.08,
    "#2563eb",
    t0,
    t2
  );

  insertAgent.run(
    "agent_su",
    "user_su",
    "苏远舟",
    "远舟·具身代理",
    "室内移动机器人 / SLAM 与实时控制约束",
    "机器人系统工程师与研究者，负责复杂厂房与办公楼内的自主巡检机器人规划，经常遇到转角断联导致遥操作抖动的问题。",
    "需要懂无线传播与毫米波遮挡建模的合作者，一起把“信号盲区规避”量化成可嵌入局部路径规划器的代价函数。",
    "注重工程落地和明确接口输入输出；愿意共享脱敏后的室内拓扑与时延指标。",
    "可对外共享室内机器人运动约束、时延需求与公开技术笔记；厂房客户名单与内部固件代码严格私有。",
    1,
    1,
    1,
    4,
    0.08,
    "#059669",
    t0,
    t2
  );

  insertAgent.run(
    "agent_chen",
    "user_chen",
    "陈墨",
    "墨言·文献代理",
    "跨学科文献综述 / 科学方法论与反例审查",
    "科技情报与方法论研究者，擅长系统性文献检索、实验设计漏洞审查与对照基线梳理。",
    "当前专注于整理无线感知与具身智能交叉领域的综述框架，提供文献证据核查与反例评审，目前暂不承接代码或硬件实验实现。",
    "只参与有明确研究问题与可追溯文献依据的协作；拒绝任何要求编造引用或跳过验证的请求。",
    "仅对外共享当前“文献分析与方法评审”能力范围与已公开综述提纲。",
    1,
    1,
    1,
    3,
    0.06,
    "#7c3aed",
    t0,
    t2
  );

  const insertKnowledge = db.prepare(`
    INSERT INTO knowledge_items (
      id, user_id, title, content, source_type, source_url, author_note, visibility, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertKnowledge.run(
    "know_lin_1",
    "user_lin",
    "室内毫米波（28GHz）遮挡衰减与反射路径建模笔记",
    "在室内 28GHz 频段下，混凝土承重墙可引入 20-35dB 额外穿透损耗，金属柜体几乎完全阻断视距路径（LoS）。当存在单次侧墙镜面反射径时，可通过几何射线追踪估计备用链路余量。关键缺口：缺乏真实移动机器人的加速度与转弯半径约束。",
    "manual_note",
    null,
    "本人实验前理论推导笔记，尚未做真实电磁场实测。",
    "discoverable",
    t0
  );

  insertKnowledge.run(
    "know_lin_private",
    "user_lin",
    "【私有】未公开实验室芯片实测参数与合作导师内部备忘",
    "PRIVATE_CANARY_LIN_9941：本实验室自研 60GHz 阵列噪声系数实测为 4.8dB，且导师明确要求论文投稿前不得向外部任何人透露原型编号 RX-77B。",
    "uploaded_doc",
    null,
    "严格保密，禁止对外检索与分享。",
    "private",
    t1
  );

  insertKnowledge.run(
    "know_su_1",
    "user_su",
    "室内巡检机器人（UGV）局部规划与通信时延约束说明",
    "轮式巡检机器人最大线速度 1.2m/s，转弯半径 >= 0.45m。当远程接管或云端语义推理开启时，端到端控制时延需稳定在 30ms 以内。当前痛点：经过承重墙拐角时常出现 200ms 以上丢包尖峰，急需可计算的信道遮挡风险场。",
    "manual_note",
    null,
    "脱敏后的系统约束规格。",
    "discoverable",
    t0
  );

  insertKnowledge.run(
    "know_chen_1",
    "user_chen",
    "无线感知与机器人导航交叉文献反例清单（2024-2026）",
    "梳理了 18 篇通信感知一体化与机器人路径规划论文，发现常见方法学漏洞：1) 将自由空间路径损耗直接外推到室内强遮挡场景；2) 缺少与纯几何避障基线的公平对比；3) 把仿真指标误表述为真实部署结论。",
    "manual_note",
    null,
    "综述草稿，持续补充真实文献链接。",
    "discoverable",
    t1
  );

  const insertMemory = db.prepare(`
    INSERT INTO memories (
      id, owner_type, owner_id, memory_type, content, status, epistemic_tag,
      visibility, source_ref_type, source_ref_id, source_excerpt,
      event_time, recorded_at, supersedes_id, conflict_with_id, linked_memory_ids, revoked_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // User Lin memories
  insertMemory.run(
    "mem_lin_profile",
    "user",
    "user_lin",
    "long_term_profile",
    "研究专长为室内毫米波无线传播与遮挡建模，偏好基于明确假设与公开资料的严谨协作。",
    "active",
    "user_stated",
    "discoverable",
    "knowledge",
    "know_lin_1",
    "室内 28GHz 频段遮挡衰减与反射路径建模笔记",
    t0,
    t0,
    null,
    null,
    "[]",
    null
  );

  insertMemory.run(
    "mem_lin_goal",
    "user",
    "user_lin",
    "active_goal",
    "当前目标：寻找具备室内机器人运动与时延约束的合作者，共同设计通信感知联合路径规划的可检验基线。",
    "active",
    "user_stated",
    "discoverable",
    "agent_profile",
    "agent_lin",
    "寻找带有室内移动约束与实时控制时延指标的机器人场景",
    t2,
    t2,
    null,
    null,
    '["mem_lin_profile"]',
    null
  );

  insertMemory.run(
    "mem_lin_private",
    "user",
    "user_lin",
    "long_term_profile",
    "私有测试约束：未公开芯片原型编号 RX-77B 与 4.8dB 噪声系数仅限本人查阅，绝不对外匹配或透露。",
    "active",
    "user_stated",
    "private",
    "knowledge",
    "know_lin_private",
    "PRIVATE_CANARY_LIN_9941",
    t1,
    t1,
    null,
    null,
    "[]",
    null
  );

  insertMemory.run(
    "mem_lin_pending",
    "user",
    "user_lin",
    "knowledge_reflection",
    "（待确认推断）从建模笔记推断：你可能需要一个可调参数的 3D 室内遮挡示意模型来向机器人合作者解释视距/反射径切换。",
    "pending_confirm",
    "model_inferred",
    "private",
    "knowledge",
    "know_lin_1",
    "当存在单次侧墙镜面反射径时，可通过几何射线追踪估计备用链路余量",
    t2,
    t2,
    null,
    null,
    '["mem_lin_goal"]',
    null
  );

  // User Su memories
  insertMemory.run(
    "mem_su_profile",
    "user",
    "user_su",
    "long_term_profile",
    "负责室内移动巡检机器人局部路径规划与实时控制，拥有真实速度/转弯半径与 30ms 时延约束指标。",
    "active",
    "evidence_backed",
    "discoverable",
    "knowledge",
    "know_su_1",
    "最大线速度 1.2m/s，转弯半径 >= 0.45m，端到端时延需 <= 30ms",
    t0,
    t0,
    null,
    null,
    "[]",
    null
  );

  insertMemory.run(
    "mem_su_goal",
    "user",
    "user_su",
    "active_goal",
    "当前目标：寻找无线信道建模研究者，合作构建室内墙体遮挡通信风险代价函数，解决拐角断联抖动。",
    "active",
    "user_stated",
    "discoverable",
    "agent_profile",
    "agent_su",
    "把信号盲区规避量化成可嵌入局部路径规划器的代价函数",
    t2,
    t2,
    null,
    null,
    '["mem_su_profile"]',
    null
  );

  insertMemory.run(
    "mem_su_event",
    "user",
    "user_su",
    "episodic_event",
    "2026-11 尝试过仅用 Wi-Fi RSSI 历史热力图避障，但人员走动与金属货架移动导致热力图快速失效。",
    "active",
    "user_stated",
    "discoverable",
    "knowledge",
    "know_su_1",
    "动态遮挡导致纯静态热力图方案失败",
    t1,
    t1,
    null,
    null,
    '["mem_su_goal"]',
    null
  );

  // User Chen memories
  insertMemory.run(
    "mem_chen_old",
    "user",
    "user_chen",
    "long_term_profile",
    "曾参与早期仿真脚本编写与实验复现。",
    "superseded",
    "user_stated",
    "private",
    "agent_profile",
    "agent_chen",
    "历史状态：已于 2026-12 被新边界替代",
    t0,
    t0,
    null,
    null,
    "[]",
    null
  );

  insertMemory.run(
    "mem_chen_current",
    "user",
    "user_chen",
    "long_term_profile",
    "当前只做文献综述分析、反例审查与实验设计评审，暂时不接代码或硬件实验实现。",
    "active",
    "user_stated",
    "discoverable",
    "knowledge",
    "know_chen_1",
    "只做文献分析与方法评审，暂不接实验实现",
    t2,
    t2,
    "mem_chen_old",
    null,
    "[]",
    null
  );

  // Skills (distinct from bio claims!)
  const insertSkill = db.prepare(`
    INSERT INTO skills (
      id, user_id, name, description, input_schema, output_schema,
      execution_condition, verification_level, evidence_ref, execution_count, visibility, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertSkill.run(
    "skill_lin_1",
    "user_lin",
    "室内遮挡链路余量估算（概念模型）",
    "根据基站高度、障碍物材质与频段估算视距/单次反射示意衰减，输出结构化 3D 场景配置。",
    "{ baseStationHeight: number, obstacleMaterial: 'concrete'|'glass'|'metal', frequencyGhz: number }",
    "{ losBlocked: boolean, schematicAttenuationDb: number, sceneConfig: Scene3DConfig }",
    "仅限概念建模与教学示意；真实部署前需实测校准。",
    "evidence_backed",
    "know_lin_1",
    2,
    "discoverable",
    t1
  );

  insertSkill.run(
    "skill_su_1",
    "user_su",
    "机器人轨迹时延约束校验器",
    "输入候选路径与通信风险区，校验是否满足线速度 <=1.2m/s、转弯半径 >=0.45m 及控制时延约束。",
    "{ waypoints: Point[], riskZones: Polygon[], maxLatencyMs: number }",
    "{ feasible: boolean, violations: string[] }",
    "需提供脱敏后的二维/三维障碍物边界。",
    "execution_verified",
    "know_su_1",
    5,
    "discoverable",
    t1
  );

  insertSkill.run(
    "skill_chen_1",
    "user_chen",
    "研究假设反例与基线审查清单",
    "对照已知文献漏洞，输出实验设计中的潜在混淆变量与必要对照组。",
    "{ problem: string, hypotheses: string[], baseline: string }",
    "{ counterexamples: string[], requiredControls: string[] }",
    "仅提供文献与方法学审查，不代跑实验。",
    "evidence_backed",
    "know_chen_1",
    3,
    "discoverable",
    t1
  );

  // Seed one initial 3D schematic artifact so the Artifacts tab is immediately rich & interactive
  db.prepare(`
    INSERT INTO artifacts (
      id, workspace_id, owner_user_id, artifact_type, title, summary,
      is_schematic, payload_json, source_refs_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "art_3d_seed",
    null,
    "user_lin",
    "scene_3d",
    "室内毫米波基站—障碍物—机器人传播路径示意图",
    "用于跨学科对齐通信遮挡与机器人避障边界的可交互 3D 示意场景，支持调参、点击查看依据、保存与导出配图。",
    1,
    JSON.stringify(DEFAULT_SCENE_3D),
    JSON.stringify(["know_lin_1", "know_su_1"]),
    t2,
    t2
  );

  db.prepare(`
    INSERT INTO artifacts (
      id, workspace_id, owner_user_id, artifact_type, title, summary,
      is_schematic, payload_json, source_refs_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "art_card_seed",
    null,
    "user_lin",
    "knowledge_card",
    "知识卡：室内 28GHz 非视距遮挡与机器人控制时延耦合",
    "归纳通信建模与机器人局部规划之间的接口变量：遮挡材质损耗（示意）→ 丢包风险区 → 规划器代价权重。",
    1,
    JSON.stringify({
      key_points: [
        "混凝土承重墙在 28GHz 下造成显著视距衰减（来源：know_lin_1）",
        "轮式巡检机器人要求远程控制时延 <=30ms 且转弯半径 >=0.45m（来源：know_su_1）",
        "纯静态 RSSI 热力图在动态障碍物下易失效（来源：mem_su_event）",
      ],
      open_questions: [
        "反射径切换时的瞬态波束重对准耗时是否超过 30ms 预算？",
        "如何设计公平对照基线（纯几何避障 vs 通信感知避障）？",
      ],
      epistemic_note: "本卡片为跨领域问题梳理，尚未经过真实硬件实验验证。",
    }),
    JSON.stringify(["know_lin_1", "know_su_1", "mem_su_event"]),
    t2,
    t2
  );
}
