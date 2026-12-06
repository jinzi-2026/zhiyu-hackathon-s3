import { getDb, nowIso } from "./db";
import { retrieveMemories } from "./memory-engine";
import { logAudit } from "./security";
import type {
  AgentProfile,
  DemandCard,
  InboundInquiry,
  KnowledgeItem,
  MemoryItem,
  OpportunityCard,
  SkillItem,
  Workspace,
  WorkspaceResearchCard,
} from "./types";

export type BriefAudience = "internal" | "shareable_public";

export interface SuperBriefResult {
  audience: BriefAudience;
  generatedAt: string;
  stats: {
    compressedItems: number;
    pendingDecisions: number;
    estimatedMinutesSaved: number;
    includedPublicMemories: number;
    excludedPrivateCount: number;
  };
  html: string;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a self-contained, interactive, zero-dependency HTML Decision Briefing
 * ("HTML connects Human & AI to minimize human attention cost").
 *
 * Security & privacy guarantees:
 * - Strictly escapes all dynamic strings (no arbitrary LLM script execution / XSS)
 * - In `shareable_public` mode, NEVER includes private/revoked/superseded/pending memories or private knowledge
 */
export function generateSuperAgentHtmlBrief(params: {
  userId: string;
  audience: BriefAudience;
}): SuperBriefResult {
  const db = getDb();
  const agent = db
    .prepare("SELECT * FROM agents WHERE user_id = ?")
    .get(params.userId) as unknown as AgentProfile | undefined;

  if (!agent) {
    throw new Error("用户 Agent 不存在");
  }

  const isPublic = params.audience === "shareable_public";
  const demandCard = db
    .prepare("SELECT * FROM demand_cards WHERE user_id = ?")
    .get(params.userId) as unknown as DemandCard | undefined;

  const memRetrieval = retrieveMemories({
    actorUserId: isPublic ? "external_html_reader" : params.userId,
    targetUserId: params.userId,
    query: demandCard?.raw_problem || agent.current_problem,
    forExternalDiscovery: isPublic,
    limit: 8,
  });

  const totalPrivateCount = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM memories WHERE owner_type = 'user' AND owner_id = ? AND (visibility != 'discoverable' OR status != 'active')"
      )
      .get(params.userId) as { c: number }
  ).c;

  const pendingMemories = isPublic
    ? []
    : (db
        .prepare(
          "SELECT * FROM memories WHERE owner_type = 'user' AND owner_id = ? AND status IN ('pending_confirm', 'conflict') ORDER BY recorded_at DESC LIMIT 5"
        )
        .all(params.userId) as unknown as MemoryItem[]);

  const skills = db
    .prepare(
      isPublic
        ? "SELECT * FROM skills WHERE user_id = ? AND visibility = 'discoverable'"
        : "SELECT * FROM skills WHERE user_id = ?"
    )
    .all(params.userId) as unknown as SkillItem[];

  const knowledge = db
    .prepare(
      isPublic
        ? "SELECT * FROM knowledge_items WHERE user_id = ? AND visibility = 'discoverable' ORDER BY created_at DESC LIMIT 5"
        : "SELECT * FROM knowledge_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 5"
    )
    .all(params.userId) as unknown as KnowledgeItem[];

  const opportunities = isPublic
    ? []
    : (db
        .prepare(
          "SELECT * FROM opportunity_cards WHERE recipient_user_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 4"
        )
        .all(params.userId) as unknown as OpportunityCard[]);

  const inquiries = isPublic
    ? []
    : (db
        .prepare(
          "SELECT * FROM inbound_inquiries WHERE host_user_id = ? AND status = 'pending_host' ORDER BY created_at DESC LIMIT 4"
        )
        .all(params.userId) as unknown as InboundInquiry[]);

  const latestWs = db
    .prepare("SELECT * FROM workspaces WHERE creator_user_id = ? ORDER BY updated_at DESC LIMIT 1")
    .get(params.userId) as unknown as Workspace | undefined;

  const wsCards =
    latestWs && !isPublic
      ? (db
          .prepare("SELECT * FROM workspace_research_cards WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 6")
          .all(latestWs.id) as unknown as WorkspaceResearchCard[])
      : [];

  const supersededMemories = isPublic
    ? []
    : (db
        .prepare(
          "SELECT * FROM memories WHERE owner_type = 'user' AND owner_id = ? AND status = 'superseded' ORDER BY recorded_at DESC LIMIT 3"
        )
        .all(params.userId) as unknown as MemoryItem[]);

  const pendingDecisions = pendingMemories.length + opportunities.length + inquiries.length;
  const compressedItems =
    memRetrieval.memories.length +
    knowledge.length +
    skills.length +
    opportunities.length +
    inquiries.length +
    wsCards.length;
  const estimatedMinutesSaved = Math.max(4, Math.round(compressedItems * 1.8));
  const generatedAt = nowIso();

  const audienceTitle = isPublic
    ? `${agent.user_name} · 对外公开合作与研究简报（已自动剔除私有记忆）`
    : `${agent.user_name} · Super Agent 低注意力决策驾驶舱（仅本人可见）`;

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(audienceTitle)}</title>
<style>
  :root { --bg:#f8fafc; --card:#ffffff; --text:#0f172a; --muted:#64748b; --blue:#1d4ed8; --border:#e2e8f0; }
  * { box-sizing: border-box; }
  body { margin:0; padding:20px; background:var(--bg); color:var(--text); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; line-height:1.55; }
  .wrap { max-width:960px; margin:0 auto; }
  .hero { background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 100%); color:#fff; border-radius:16px; padding:22px 24px; margin-bottom:16px; }
  .badge { display:inline-block; font-size:11px; padding:3px 9px; border-radius:999px; font-weight:600; }
  .badge-pub { background:#dcfce7; color:#166534; }
  .badge-priv { background:#fef3c7; color:#92400e; }
  .badge-blue { background:#dbeafe; color:#1e40af; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin-bottom:16px; }
  .kpi { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:14px; }
  .kpi-num { font-size:24px; font-weight:700; color:var(--blue); }
  .kpi-label { font-size:12px; color:var(--muted); }
  .tabs { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px; }
  .tab-btn { border:1px solid var(--border); background:#fff; color:#334155; padding:7px 14px; border-radius:999px; font-size:12px; font-weight:600; cursor:pointer; }
  .tab-btn.active { background:var(--blue); color:#fff; border-color:var(--blue); }
  .section { display:none; }
  .section.active { display:block; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; margin-bottom:12px; }
  .card h3 { margin:0 0 8px; font-size:14px; }
  .meta { font-size:11px; color:var(--muted); margin-top:4px; }
  .item { border:1px solid var(--border); border-radius:10px; padding:11px 13px; margin-top:8px; background:#f8fafc; font-size:12.5px; }
  .slider-box { background:#eff6ff; border:1px solid #bfdbfe; border-radius:12px; padding:14px; margin-top:10px; font-size:12px; }
  input[type="range"] { width:100%; accent-color:#1d4ed8; }
  .action-btn { display:inline-block; margin-top:6px; margin-right:6px; border:none; border-radius:8px; padding:6px 12px; font-size:11px; font-weight:600; cursor:pointer; }
  .btn-primary { background:#1d4ed8; color:#fff; }
  .btn-success { background:#059669; color:#fff; }
  .btn-muted { background:#e2e8f0; color:#334155; }
  details.tree { border:1px solid var(--border); border-radius:10px; padding:10px 12px; margin-top:8px; background:#f8fafc; }
  details.tree summary { cursor:pointer; font-weight:600; font-size:13px; color:#0f172a; }
  .tree-leaf { margin:6px 0 0 14px; padding-left:10px; border-left:2px solid #93c5fd; font-size:12px; color:#334155; }
  .footer { text-align:center; font-size:11px; color:var(--muted); margin-top:20px; padding-top:12px; border-top:1px solid var(--border); }
  @media print {
    body { background:#fff; padding:0; }
    .tabs, .action-btn, .print-hide { display:none !important; }
    .section { display:block !important; page-break-inside:avoid; }
  }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
      <span class="badge ${isPublic ? "badge-pub" : "badge-priv"}">
        ${isPublic ? "对外安全分享版 · 私有记忆已全部剔除" : "本人内部驾驶舱 · 低注意力决策模式"}
      </span>
      <span style="font-size:11px;opacity:0.8;">
        由「知遇 Super Agent」生成 · ${escapeHtml(generatedAt.slice(0, 19).replace("T", " "))}
        <button class="print-hide" onclick="window.print()" style="margin-left:8px;background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;">🖨️ 打印/PDF</button>
      </span>
    </div>
    <h1 style="margin:10px 0 6px;font-size:20px;">${escapeHtml(audienceTitle)}</h1>
    <p style="margin:0;font-size:13px;opacity:0.9;">
      当前核心问题：${escapeHtml(demandCard?.raw_problem || agent.current_problem)}
    </p>
  </div>

  <div class="grid">
    <div class="kpi">
      <div class="kpi-num">${compressedItems} 条 → 1 页</div>
      <div class="kpi-label">已压缩为低注意力交互画布</div>
    </div>
    <div class="kpi">
      <div class="kpi-num">~${estimatedMinutesSaved} 分钟</div>
      <div class="kpi-label">预估节省线性阅读时间</div>
    </div>
    <div class="kpi">
      <div class="kpi-num">${isPublic ? skills.length : pendingDecisions}</div>
      <div class="kpi-label">${isPublic ? "公开可调用 Skill（已区分自述）" : "待本人确认/决策项"}</div>
    </div>
    <div class="kpi">
      <div class="kpi-num">${isPublic ? totalPrivateCount : memRetrieval.memories.length}</div>
      <div class="kpi-label">${isPublic ? "已拦截剔除的私有/非公开记忆" : "当前激活有效记忆"}</div>
    </div>
  </div>

  <div class="tabs">
    <button class="tab-btn active" data-tab="overview">① 核心问题与能力边界</button>
    <button class="tab-btn" data-tab="evidence">② 知识依据与记忆 (${memRetrieval.memories.length + knowledge.length})</button>
    ${!isPublic ? `<button class="tab-btn" data-tab="decisions">③ 10 秒直接决策 (${pendingDecisions})</button>` : ""}
    <button class="tab-btn" data-tab="mindmap">④ 交互式知识脉络树</button>
    <button class="tab-btn" data-tab="calc">⑤ 概念参数试算</button>
  </div>

  <div id="tab-overview" class="section active">
    <div class="card" style="border-left:4px solid #0066ff;background:linear-gradient(135deg,#ffffff 0%,#f0f7ff 100%);">
      <h3>知乎深度研究「三角对账」首屏决策卡（全网事实 × 知乎实测 × 个人约束）</h3>
      <div class="item" style="background:#fff;">
        <strong>一句话核心判断：</strong>先用公开资料与可执行 Skill 校验边界，再通过「极北之地」拓展命题或进入真人协作，避免在未对齐条件前盲目投入实验成本。
      </div>
      <div class="grid" style="margin-top:10px;margin-bottom:0;">
        <div class="item" style="margin-top:0;background:#fff;">
          <div style="font-size:11px;color:#0066ff;font-weight:700;">分水岭 1 · 纸面 vs 实测</div>
          <div style="margin-top:3px;">理论衰减模型与真实动态遮挡（行人/货架）存在温差，必须设置纯几何与静态热力图对照组。</div>
        </div>
        <div class="item" style="margin-top:0;background:#fff;">
          <div style="font-size:11px;color:#059669;font-weight:700;">分水岭 2 · 能力三层隔离</div>
          <div style="margin-top:3px;">个人简介自述 ≠ 可执行 Skill；当前公开可用 Skill 共 ${skills.length} 项。</div>
        </div>
        <div class="item" style="margin-top:0;background:#fff;">
          <div style="font-size:11px;color:#b45309;font-weight:700;">分水岭 3 · 隐私与注意力</div>
          <div style="margin-top:3px;">本简报将 ${compressedItems} 条上下文压缩为 1 页，${isPublic ? `已剔除 ${totalPrivateCount} 条私有记忆` : `预估节省 ~${estimatedMinutesSaved} 分钟`}。</div>
        </div>
      </div>
    </div>
    <div class="card">
      <h3>核心需求卡（问题优先，非冗长档案）</h3>
      <div class="item"><strong>希望互补什么：</strong>${escapeHtml(demandCard?.structured_need || agent.current_problem)}</div>
      <div class="item"><strong>可公开提供：</strong>${escapeHtml(demandCard?.what_i_offer || agent.headline)}</div>
      <div class="item"><strong>① 人的能力自述（不等同于可执行工具）：</strong>${escapeHtml(demandCard?.human_capabilities_note || agent.bio)}</div>
      <div class="item"><strong>合作与接待边界：</strong>${escapeHtml(demandCard?.boundaries || agent.share_boundary)}</div>
    </div>
    <div class="card">
      <h3>③ 可执行 Skill 契约清单（与简介自述严格分离）</h3>
      ${
        skills.length > 0
          ? skills
              .map(
                (s) => `<div class="item">
              <div style="display:flex;justify-content:space-between;gap:8px;">
                <strong>${escapeHtml(s.name)}</strong>
                <span class="badge badge-blue">${escapeHtml(s.verification_level)}</span>
              </div>
              <div style="margin-top:4px;">${escapeHtml(s.description)}</div>
              <div class="meta">条件：${escapeHtml(s.execution_condition)} ｜ 执行次数：${s.execution_count}</div>
            </div>`
              )
              .join("")
          : `<div class="item">暂无公开可执行 Skill。</div>`
      }
    </div>
  </div>

  <div id="tab-evidence" class="section">
    <div class="card">
      <h3>获准使用的有效记忆（带来源与认知标签）</h3>
      ${
        memRetrieval.memories.length > 0
          ? memRetrieval.memories
              .map(
                (m) => `<div class="item">
              <span class="badge badge-blue">${escapeHtml(m.memory_type)}</span>
              <span class="badge badge-priv">${escapeHtml(m.epistemic_tag)}</span>
              <div style="margin-top:5px;">${escapeHtml(m.content)}</div>
              <div class="meta">来源：${escapeHtml(m.source_ref_type)} ${escapeHtml(m.source_ref_id || "")} · ${escapeHtml(m.source_excerpt)}</div>
            </div>`
              )
              .join("")
          : `<div class="item">当前无可用记忆（可能已关闭长期记忆或未授权公开）。</div>`
      }
    </div>
    <div class="card">
      <h3>原始知识库依据</h3>
      ${
        knowledge.length > 0
          ? knowledge
              .map(
                (k) => `<div class="item">
              <strong>${escapeHtml(k.title)}</strong>
              <div style="margin-top:4px;">${escapeHtml(k.content.slice(0, 220))}</div>
              <div class="meta">ID: ${escapeHtml(k.id)} · 来源类型：${escapeHtml(k.source_type)}</div>
            </div>`
              )
              .join("")
          : `<div class="item">暂无公开知识资料。</div>`
      }
    </div>
  </div>

  ${
    !isPublic
      ? `<div id="tab-decisions" class="section">
    <div class="card">
      <h3>待确认候选记忆 (${pendingMemories.length}) — 可在画布内直接点击确认</h3>
      ${
        pendingMemories.length > 0
          ? pendingMemories
              .map(
                (m) => `<div class="item">
              <div><strong>[${escapeHtml(m.status)}]</strong> ${escapeHtml(m.content)}</div>
              <div>
                <button class="action-btn btn-primary" data-action="confirm_memory" data-id="${escapeHtml(m.id)}" data-vis="discoverable">✓ 确认并对外公开</button>
                <button class="action-btn btn-muted" data-action="confirm_memory" data-id="${escapeHtml(m.id)}" data-vis="private">仅确认私有</button>
              </div>
            </div>`
              )
              .join("")
          : `<div class="item">暂无待确认记忆。</div>`
      }
    </div>
    <div class="card">
      <h3>待本人决策的来访与 A2A 机会 (${inquiries.length + opportunities.length}) — 直接操作无需跳页</h3>
      ${
        inquiries
          .map(
            (q) => `<div class="item">
            <div><strong>[来访转交 · 对齐度 ${q.alignment_score}%] ${escapeHtml(q.visitor_name)}：</strong>${escapeHtml(q.question)}</div>
            <div>
              <button class="action-btn btn-success" data-action="accept_inquiry" data-id="${escapeHtml(q.id)}">✓ 真人接管并开启协作</button>
            </div>
          </div>`
          )
          .join("") +
        opportunities
          .map(
            (o) => `<div class="item">
            <div><strong>[A2A 机会卡 · ${escapeHtml(o.recommendation)}]</strong> ${escapeHtml(o.summary)}</div>
            <div>
              <button class="action-btn btn-success" data-action="accept_opportunity" data-id="${escapeHtml(o.id)}">✓ 接受并进入协作空间</button>
            </div>
          </div>`
          )
          .join("") || `<div class="item">当前所有来访与机会卡片均已处理，注意力零堆积！</div>`
      }
    </div>
    ${
      supersededMemories.length > 0
        ? `<div class="card">
      <h3>记忆演化追踪（已替代的旧状态，不再影响匹配）</h3>
      ${supersededMemories
        .map(
          (m) => `<div class="item" style="opacity:0.75;"><span class="badge badge-muted">已替代</span> ${escapeHtml(m.content)}</div>`
        )
        .join("")}
    </div>`
        : ""
    }
  </div>`
      : ""
  }

  <div id="tab-mindmap" class="section">
    <div class="card">
      <h3>交互式知识脉络树（点击展开/折叠，借鉴 NotebookLM 零幻觉源锚定）</h3>
      <details class="tree" open>
        <summary>🎯 核心问题：${escapeHtml((demandCard?.raw_problem || agent.current_problem).slice(0, 70))}</summary>
        <div class="tree-leaf"><strong>需求边界：</strong>${escapeHtml(demandCard?.boundaries || agent.share_boundary)}</div>
        <div class="tree-leaf"><strong>人的能力自述（≠ 工具）：</strong>${escapeHtml(demandCard?.human_capabilities_note || agent.headline)}</div>
      </details>
      <details class="tree" open>
        <summary>📚 原始知识依据分支 (${knowledge.length} 份)</summary>
        ${
          knowledge.length > 0
            ? knowledge
                .map(
                  (k) => `<div class="tree-leaf"><strong>[${escapeHtml(k.id)}] ${escapeHtml(k.title)}</strong> — ${escapeHtml(k.content.slice(0, 95))}</div>`
                )
                .join("")
            : `<div class="tree-leaf">暂无公开知识资料</div>`
        }
      </details>
      <details class="tree" open>
        <summary>🧠 有效记忆分支 (${memRetrieval.memories.length} 条)</summary>
        ${
          memRetrieval.memories.length > 0
            ? memRetrieval.memories
                .map(
                  (m) => `<div class="tree-leaf"><strong>[${escapeHtml(m.epistemic_tag)}]</strong> ${escapeHtml(m.content)}</div>`
                )
                .join("")
            : `<div class="tree-leaf">当前无激活公开记忆</div>`
        }
      </details>
      <details class="tree">
        <summary>🛠️ 可执行 Skill 分支 (${skills.length} 项)</summary>
        ${
          skills.length > 0
            ? skills
                .map(
                  (s) => `<div class="tree-leaf"><strong>${escapeHtml(s.name)}</strong> (${escapeHtml(s.verification_level)}) — ${escapeHtml(s.description)}</div>`
                )
                .join("")
            : `<div class="tree-leaf">暂无公开可执行 Skill</div>`
        }
      </details>
    </div>
  </div>

  <div id="tab-calc" class="section">
    <div class="card">
      <h3>交互式概念试算（用可操作组件替代长篇公式解释 · 非实测仿真）</h3>
      <p class="meta">拖动下方参数，实时观察 28GHz 室内遮挡概念衰减与建议链路变化：</p>
      <div class="slider-box">
        <label>障碍物穿透损耗估算：<strong id="loss-val">26 dB（混凝土墙）</strong>
          <input id="loss-slider" type="range" min="8" max="45" value="26" />
        </label>
        <div style="margin-top:8px;">
          概念判定：<strong id="path-verdict" style="color:#b91c1c;">直射径衰减过高，建议切换侧墙反射径 (NLoS)</strong>
        </div>
      </div>
    </div>
  </div>

  <div class="footer">
    知遇 ZhiYu · 通过交互式 HTML 简报连接人与 AI，降低注意力消耗 · 所有数据均遵循服务端权限边界且不执行任意未校验脚本。
  </div>
</div>
<script>
  document.querySelectorAll('.tab-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-btn').forEach(function(b){ b.classList.remove('active'); });
      document.querySelectorAll('.section').forEach(function(s){ s.classList.remove('active'); });
      btn.classList.add('active');
      var el = document.getElementById('tab-' + target);
      if (el) el.classList.add('active');
    });
  });
  var slider = document.getElementById('loss-slider');
  if (slider) {
    slider.addEventListener('input', function() {
      var v = Number(slider.value);
      var mat = v <= 12 ? '玻璃隔断' : v <= 30 ? '混凝土墙' : '金属机柜';
      document.getElementById('loss-val').textContent = v + ' dB（' + mat + '）';
      var verdict = document.getElementById('path-verdict');
      if (v > 18) {
        verdict.textContent = '直射径衰减过高（+' + v + 'dB），建议切换侧墙反射径或规划绕行';
        verdict.style.color = '#b91c1c';
      } else {
        verdict.textContent = '直射径余量可接受（+' + v + 'dB），可维持视距直连 (LoS)';
        verdict.style.color = '#047857';
      }
    });
  }
  document.querySelectorAll('.action-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');
      var vis = btn.getAttribute('data-vis');
      btn.disabled = true;
      btn.textContent = '已提交执行...';
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'zhiyu_action', action: action, id: id, visibility: vis }, '*');
      }
    });
  });
</script>
</body>
</html>`;

  logAudit({
    actorUserId: params.userId,
    action: "super_agent_html_brief_generated",
    targetType: "html_brief",
    targetId: params.audience,
    allowed: true,
    detail: `生成 Super Agent 交互式 HTML 简报（模式=${params.audience}，压缩 ${compressedItems} 条信息，剔除私有 ${isPublic ? totalPrivateCount : 0} 条）`,
  });

  return {
    audience: params.audience,
    generatedAt,
    stats: {
      compressedItems,
      pendingDecisions,
      estimatedMinutesSaved,
      includedPublicMemories: memRetrieval.memories.length,
      excludedPrivateCount: isPublic ? totalPrivateCount : 0,
    },
    html,
  };
}
