"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  Brain,
  Command,
  Compass,
  FlaskConical,
  Layers,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import AgentTab from "@/components/AgentTab";
import MemoryTab from "@/components/MemoryTab";
import DiscoverTab from "@/components/DiscoverTab";
import WorkspaceTab from "@/components/WorkspaceTab";
import ArtifactsTab from "@/components/ArtifactsTab";
import CommandPalette, { type PaletteCommand } from "@/components/CommandPalette";
import KanshanPet from "@/components/KanshanPet";
import type { AgentProfile, AppMode, AuditLog } from "@/lib/types";

type TabKey = "agent" | "memory" | "discover" | "workspace" | "artifacts";

interface SessionData {
  userId: string;
  mode: AppMode;
  currentAgent: AgentProfile | null;
  users: Array<{
    user_id: string;
    user_name: string;
    agent_name: string;
    headline: string;
    avatar_color: string;
  }>;
  zhihuCli: { available: boolean; path: string };
  zhihuOAuth?: {
    configured: boolean;
    hasAppId: boolean;
    hasAppKey: boolean;
    hasRedirectUri: boolean;
    hasAccessSecret: boolean;
    redirectUri: string;
    activeSession: {
      sessionId: string;
      userId: string;
      zhihuUid: string;
      zhihuHashId: string;
      fullname: string;
      headline: string;
      avatarPath: string;
      isMock: boolean;
      expiresAt: string;
    } | null;
  };
  hasLlmApiKey: boolean;
  loopProgress?: {
    hasDemandCard: boolean;
    activeMemories: number;
    pendingMemories: number;
    privateMemories: number;
    socialInteractions: number;
    workspaces: number;
    artifacts: number;
  };
  auditLogs: AuditLog[];
}

const TABS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "agent", label: "我的 Agent", icon: Bot },
  { key: "memory", label: "记忆", icon: Brain },
  { key: "discover", label: "发现", icon: Compass },
  { key: "workspace", label: "对话与研究", icon: FlaskConical },
  { key: "artifacts", label: "成果", icon: Layers },
];

export default function HomePage() {
  const [session, setSession] = useState<SessionData | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("agent");
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [artifactRefresh, setArtifactRefresh] = useState(0);
  const [showAudit, setShowAudit] = useState(false);
  const [showJudgeGuide, setShowJudgeGuide] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [artifactsSubView, setArtifactsSubView] = useState<"artifacts" | "super_html">("artifacts");
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [connectTab, setConnectTab] = useState<"qr" | "key">("qr");
  const [qrData, setQrData] = useState<{
    ticketId: string;
    mobileUrl: string;
    localUrl: string;
    qrSvg: string;
  } | null>(null);
  const [qrStatus, setQrStatus] = useState<string>("waiting");
  const [zhihuSecretInput, setZhihuSecretInput] = useState("");
  const [secretSaving, setSecretSaving] = useState(false);
  const [secretFeedback, setSecretFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [oauthBanner, setOauthBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [siteTheme, setSiteTheme] = useState<"editorial" | "swiss">("editorial");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", siteTheme);
  }, [siteTheme]);

  const createQrTicket = async () => {
    setQrStatus("loading");
    const res = await fetch("/api/auth/qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create" }),
    });
    if (res.ok) {
      const data = await res.json();
      setQrData(data);
      setQrStatus("pending");
    }
  };

  useEffect(() => {
    if (showConnectModal && connectTab === "qr" && !qrData) {
      createQrTicket();
    }
  }, [showConnectModal, connectTab, qrData]);

  // Poll QR ticket every 1.5s while modal is open on QR tab
  useEffect(() => {
    if (!showConnectModal || connectTab !== "qr" || !qrData?.ticketId) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/auth/qr?ticket=${encodeURIComponent(qrData.ticketId)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.status === "confirmed") {
        setQrStatus("confirmed");
        clearInterval(timer);
        setShowConnectModal(false);
        setQrData(null);
        setOauthBanner({
          kind: "ok",
          text: `扫码登录成功！欢迎你，${data.userName}，已自动创建并进入你的个人 Agent 工作台。`,
        });
        await loadSession();
      } else if (data.status === "expired") {
        setQrStatus("expired");
        clearInterval(timer);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [showConnectModal, connectTab, qrData]);

  const handleSaveZhihuSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zhihuSecretInput.trim()) return;
    setSecretSaving(true);
    setSecretFeedback(null);
    try {
      const res = await fetch("/api/auth/zhihu/secret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: zhihuSecretInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSecretFeedback({ ok: false, text: data.error || "保存失败" });
      } else {
        setZhihuSecretInput("");
        setSecretFeedback({ ok: true, text: data.message });
        await loadSession();
      }
    } finally {
      setSecretSaving(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ok = params.get("oauth");
    const err = params.get("oauth_error");
    if (ok === "ok") {
      setOauthBanner({
        kind: "ok",
        text: "知乎 OAuth 授权登录成功！已建立服务端 HttpOnly 会话（OAuth Token 仅保存在服务端）并为你装载专属个人 Agent。",
      });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (ok === "mock_ok") {
      setOauthBanner({
        kind: "ok",
        text: "本地 Mock OAuth 回调联调成功！已完整走通 authorization_code 回调 → 无损 int64 uid 解析 → HttpOnly 会话 → 自动创建知乎体验 Agent（注：正式上线前仍须用公网 HTTPS 回调完成真实知乎联调）。",
      });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (err) {
      setOauthBanner({ kind: "err", text: `知乎 OAuth 授权未完成：${err}` });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleOAuthLogout = async () => {
    const res = await fetch("/api/auth/zhihu/logout", { method: "POST" });
    if (res.ok) {
      setOauthBanner({
        kind: "ok",
        text: "已退出知乎 OAuth 登录并清理服务端 Token 映射（退出后不会自动重新登录）。",
      });
      setActiveWorkspaceId(null);
      await loadSession();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      const res = await fetch("/api/demo-reset", { method: "POST" });
      if (res.ok) {
        setActiveWorkspaceId(null);
        setActiveTab("agent");
        setArtifactRefresh((n) => n + 1);
        await loadSession();
      }
    } finally {
      setResetting(false);
    }
  };

  const loadSession = async () => {
    const res = await fetch("/api/session");
    const data = (await res.json()) as SessionData;
    setSession(data);
  };

  useEffect(() => {
    loadSession();
  }, []);

  const handleSwitchUser = async (userId: string) => {
    await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    setActiveWorkspaceId(null);
    await loadSession();
  };

  const handleSwitchMode = async (mode: AppMode) => {
    await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    await loadSession();
  };

  const handleOpenWorkspace = (wsId: string) => {
    setActiveWorkspaceId(wsId);
    setActiveTab("workspace");
  };

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center font-editorial text-sm text-stone-600">
        正在装订「知遇 · ZhiYu」个人 Agent 档案...
      </div>
    );
  }

  const isSwiss = siteTheme === "swiss";

  return (
    <div className="min-h-screen">
      {/* Editorial Magazine Masthead */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-md transition-colors ${
          isSwiss
            ? "border-slate-800 bg-[#0b1120]/95 text-slate-100"
            : "border-[#ddd4c6] bg-[#faf7f2]/95 text-stone-900"
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-lg font-editorial text-base font-bold tracking-tight ${
                isSwiss
                  ? "bg-[#002fa7] text-white ring-1 ring-sky-400/50"
                  : "bg-[#1c1917] text-[#faf7f2]"
              }`}
            >
              知
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-editorial text-lg font-bold tracking-tight">
                  知遇 ZhiYu
                </span>
                <span
                  className={`editorial-kicker rounded px-1.5 py-0.5 text-[9px] font-medium border ${
                    isSwiss
                      ? "border-blue-800 bg-blue-950/80 text-sky-300"
                      : "border-[#d6ccb9] bg-[#f3ede3] text-stone-600"
                  }`}
                >
                  ISSUE 03 · ZHIHU S3
                </span>
              </div>
              <div
                className={`text-[11px] ${
                  isSwiss ? "text-slate-400" : "text-stone-500"
                }`}
              >
                个人 Agent 知识社交与科研协作档案
              </div>
            </div>
          </div>

          {/* Restrained Editorial Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                isSwiss
                  ? "border-slate-700 bg-slate-900/90 text-slate-200"
                  : "border-[#ddd4c6] bg-white text-stone-800"
              }`}
            >
              <span
                className={`editorial-kicker text-[9px] ${
                  isSwiss ? "text-slate-400" : "text-stone-400"
                }`}
              >
                AGENT
              </span>
              <select
                aria-label="切换个人 Agent"
                value={session.userId}
                onChange={(e) => handleSwitchUser(e.target.value)}
                className="bg-transparent text-xs font-semibold focus:outline-none"
              >
                {session.users.map((u) => (
                  <option
                    key={u.user_id}
                    value={u.user_id}
                    className="bg-white text-stone-900"
                  >
                    {u.user_name} ({u.agent_name})
                  </option>
                ))}
              </select>
            </div>

            {session.zhihuOAuth?.activeSession ? (
              <div
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                  isSwiss
                    ? "border-sky-800 bg-sky-950/70 text-sky-200"
                    : "border-[#d6ccb9] bg-[#f3ede3] text-stone-800"
                }`}
              >
                <span className="font-semibold">
                  知乎：{session.zhihuOAuth.activeSession.fullname}
                </span>
                <button
                  type="button"
                  onClick={handleOAuthLogout}
                  className="rounded border border-rose-300/80 bg-white px-1.5 py-0.5 text-[10px] font-medium text-rose-700 hover:bg-rose-50"
                >
                  退出
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConnectTab("qr");
                  setShowConnectModal(true);
                }}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                  isSwiss
                    ? "bg-[#002fa7] text-white hover:bg-blue-600"
                    : "bg-[#1c1917] text-[#faf7f2] hover:bg-stone-800"
                }`}
              >
                📱 扫码登录 / 连接知乎
              </button>
            )}

            {/* Editorial / Swiss Global Theme Switcher */}
            <div
              className={`inline-flex rounded-lg border p-0.5 text-[10px] font-medium ${
                isSwiss
                  ? "border-slate-700 bg-slate-900"
                  : "border-[#ddd4c6] bg-[#f3ede3]"
              }`}
            >
              <button
                type="button"
                onClick={() => setSiteTheme("editorial")}
                className={`rounded-md px-2 py-1 transition ${
                  !isSwiss
                    ? "bg-white text-stone-900 shadow-2xs"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                纸感画报
              </button>
              <button
                type="button"
                onClick={() => setSiteTheme("swiss")}
                className={`rounded-md px-2 py-1 transition ${
                  isSwiss
                    ? "bg-[#002fa7] text-white shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                瑞士暗夜
              </button>
            </div>

            <span
              className={`hidden lg:inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                session.zhihuCli.available
                  ? isSwiss
                    ? "border-emerald-800 bg-emerald-950/60 text-emerald-300"
                    : "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                  : "border-stone-200 bg-stone-100 text-stone-500"
              }`}
            >
              <Terminal className="h-3 w-3" />
              {session.zhihuCli.available ? "知乎已连接" : "未连接"}
            </span>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-medium transition ${
                isSwiss
                  ? "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  : "border-[#ddd4c6] bg-white text-stone-700 hover:bg-[#f3ede3]"
              }`}
            >
              <Command className="h-3 w-3 opacity-60" />
              ⌘K
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAudit((v) => !v);
                loadSession();
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                isSwiss
                  ? "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  : "border-[#ddd4c6] bg-white text-stone-700 hover:bg-[#f3ede3]"
              }`}
            >
              <Activity className="h-3.5 w-3.5 text-[#1d4ed8]" />
              记录 ({session.auditLogs.length})
            </button>
          </div>
        </div>

        {/* Numbered Editorial Navigation Tabs */}
        <div
          className={`border-t ${
            isSwiss ? "border-slate-800/80" : "border-[#ebe4d8]"
          }`}
        >
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4">
            {TABS.map((t, index) => {
              const Icon = t.icon;
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? isSwiss
                        ? "border-sky-400 text-white"
                        : "border-[#1c1917] text-[#1c1917]"
                      : isSwiss
                      ? "border-transparent text-slate-400 hover:text-slate-200"
                      : "border-transparent text-stone-500 hover:text-stone-900"
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-55">
                    0{index + 1}
                  </span>
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Restrained Editorial Index Strip (S3 5-Step Progress) */}
      {showJudgeGuide && (
        <div
          className={`border-b ${
            isSwiss
              ? "border-slate-800 bg-[#0a101f]/90 text-slate-300"
              : "border-[#e2dacd] bg-[#f4efe6]/90 text-stone-700"
          }`}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="editorial-kicker mr-1.5 text-[10px] font-semibold opacity-70">
                INDEX · 01→05
              </span>
              {[
                {
                  tab: "agent" as TabKey,
                  label: `01 需求与知乎${session.loopProgress?.hasDemandCard ? " ✓" : ""}`,
                },
                {
                  tab: "memory" as TabKey,
                  label: `02 记忆 (${session.loopProgress?.activeMemories ?? 0}/${session.loopProgress?.pendingMemories ?? 0})`,
                },
                {
                  tab: "discover" as TabKey,
                  label: `03 小镇与 A2A (${session.loopProgress?.socialInteractions ?? 0})`,
                },
                {
                  tab: "workspace" as TabKey,
                  label: `04 研究协作 (${session.loopProgress?.workspaces ?? 0})`,
                },
                {
                  tab: "artifacts" as TabKey,
                  label: `05 3D/HTML展片 (${session.loopProgress?.artifacts ?? 0})`,
                },
              ].map((step) => (
                <button
                  key={step.tab}
                  type="button"
                  onClick={() => setActiveTab(step.tab)}
                  className={`rounded-md px-2.5 py-0.5 font-mono text-[10px] font-medium transition border ${
                    activeTab === step.tab
                      ? isSwiss
                        ? "border-sky-400 bg-[#002fa7] text-white"
                        : "border-[#1c1917] bg-[#1c1917] text-[#faf7f2]"
                      : isSwiss
                      ? "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500"
                      : "border-[#ddd4c6] bg-white/85 text-stone-700 hover:border-stone-400"
                  }`}
                >
                  {step.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowJudgeGuide(false)}
              className="font-mono text-[10px] opacity-65 hover:opacity-100 hover:underline"
            >
              收起索引
            </button>
          </div>
        </div>
      )}

      {/* Optional Audit Log Panel */}
      {showAudit && (
        <div className="mx-auto max-w-7xl px-4 pt-4">
          <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-xs text-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                可追踪操作与权限审计日志（最近 30 条）
              </span>
              <button
                type="button"
                onClick={() => setShowAudit(false)}
                className="text-slate-400 hover:text-white"
              >
                收起
              </button>
            </div>
            <div className="max-h-44 overflow-y-auto space-y-1 font-mono text-[11px]">
              {session.auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap gap-2 border-b border-slate-800 pb-1">
                  <span className="text-slate-500">{log.created_at.slice(11, 19)}</span>
                  <span className={log.allowed ? "text-emerald-400" : "text-rose-400"}>
                    [{log.allowed ? "ALLOW" : "BLOCK"}]
                  </span>
                  <span className="text-blue-300">{log.actor_user_id}</span>
                  <span className="text-amber-300">{log.action}</span>
                  <span className="text-slate-300">{log.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="editorial-main mx-auto max-w-7xl px-4 py-6">
        {oauthBanner && (
          <div
            className={`mb-4 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
              oauthBanner.kind === "ok"
                ? "border-sky-200 bg-sky-50 text-sky-950"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            <span>{oauthBanner.text}</span>
            <button
              type="button"
              onClick={() => setOauthBanner(null)}
              className="ml-3 text-[11px] underline opacity-75 hover:opacity-100"
            >
              关闭
            </button>
          </div>
        )}
        {activeTab === "agent" && (
          <AgentTab
            userId={session.userId}
            zhihuCliAvailable={session.zhihuCli.available}
            onRefreshSession={loadSession}
            onSwitchUser={handleSwitchUser}
            onNavigateTab={setActiveTab}
          />
        )}
        {activeTab === "memory" && (
          <MemoryTab userId={session.userId} onRefreshSession={loadSession} />
        )}
        {activeTab === "discover" && (
          <DiscoverTab
            userId={session.userId}
            mode={session.mode}
            onOpenWorkspace={handleOpenWorkspace}
          />
        )}
        {activeTab === "workspace" && (
          <WorkspaceTab
            userId={session.userId}
            initialWorkspaceId={activeWorkspaceId}
            zhihuCliAvailable={session.zhihuCli.available}
            onArtifactCreated={() => setArtifactRefresh((n) => n + 1)}
            onNavigateTab={setActiveTab}
          />
        )}
        {activeTab === "artifacts" && (
          <ArtifactsTab
            userId={session.userId}
            refreshSignal={artifactRefresh}
            initialSubView={artifactsSubView}
            onOpenWorkspace={handleOpenWorkspace}
          />
        )}
      </main>

      {/* Unified QR Scan Login & Direct Zhihu CLI Key Modal */}
      {showConnectModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowConnectModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  扫码登录创建我的 Agent · 一键连接知乎
                </h3>
                <p className="mt-0.5 text-slate-500">
                  无需手动改配置文件，扫码即可创建你的个人 Agent，或直接粘贴知乎 CLI Access Secret 接入知乎记忆库。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setConnectTab("qr")}
                className={`flex-1 rounded-lg py-1.5 font-semibold ${
                  connectTab === "qr" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600"
                }`}
              >
                📱 扫码登录 / 创建 Agent
              </button>
              <button
                type="button"
                onClick={() => setConnectTab("key")}
                className={`flex-1 rounded-lg py-1.5 font-semibold ${
                  connectTab === "key" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600"
                }`}
              >
                🔑 直接粘贴知乎 Key / OAuth
              </button>
            </div>

            {connectTab === "qr" && (
              <div className="flex flex-col items-center space-y-3 py-2 text-center">
                {qrData ? (
                  <>
                    <div
                      className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
                      dangerouslySetInnerHTML={{ __html: qrData.qrSvg }}
                    />
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-900">
                        手机扫码（同 Wi-Fi 局域网或公网域名）10 秒创建你的个人 Agent
                      </div>
                      <div className="rounded bg-slate-100 px-2 py-1 font-mono text-[10px] text-slate-600 break-all">
                        扫码地址：{qrData.mobileUrl}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {qrStatus === "expired"
                          ? "二维码已过期，请点击刷新"
                          : "正在等待手机端确认（如手机仍超时，请确认与电脑连同一 Wi-Fi 且 Windows 防火墙放行 3000 端口）"}
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <a
                        href={qrData.localUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700"
                      >
                        在当前设备打开扫码确认页 →
                      </a>
                      <button
                        type="button"
                        onClick={createQrTicket}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-slate-700 hover:bg-slate-50"
                      >
                        刷新二维码
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-slate-500">正在生成专属登录二维码...</div>
                )}
              </div>
            )}

            {connectTab === "key" && (
              <div className="space-y-4">
                <form onSubmit={handleSaveZhihuSecret} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">直接粘贴知乎开放平台 Access Secret</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                      {session.zhihuCli.available ? "本机 CLI 已就绪" : "未检测到 CLI"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    密钥通过服务端标准输入直接写入本机 Keychain（`zhihu-cli auth set --secret-stdin`），不落盘源码、不打印日志。
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={zhihuSecretInput}
                      onChange={(e) => setZhihuSecretInput(e.target.value)}
                      placeholder="粘贴你的知乎 Access Secret..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={secretSaving || !zhihuSecretInput.trim()}
                      className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {secretSaving ? "写入中..." : "立即连接"}
                    </button>
                  </div>
                  {secretFeedback && (
                    <div
                      className={`rounded-lg px-3 py-2 text-[11px] ${
                        secretFeedback.ok
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-rose-50 text-rose-800 border border-rose-200"
                      }`}
                    >
                      {secretFeedback.text}
                    </div>
                  )}
                </form>

                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-2">
                  <div className="font-semibold text-sky-950">知乎官方 OAuth 账号授权（赛事部署）</div>
                  <div className="text-[11px] text-slate-600">
                    回调地址：<code className="font-mono">{session.zhihuOAuth?.redirectUri}</code>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {session.zhihuOAuth?.configured ? (
                      <a
                        href="/api/auth/zhihu/login"
                        className="rounded-lg bg-sky-600 px-3.5 py-1.5 font-semibold text-white hover:bg-sky-700"
                      >
                        前往知乎官方授权页登录 →
                      </a>
                    ) : (
                      <a
                        href="/api/auth/zhihu/login?mock=1"
                        className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 font-medium text-sky-800 hover:bg-sky-50"
                      >
                        本地 OAuth 回调测试
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Zhihu Arctic Fox Companion Pet */}
      <KanshanPet
        activeTab={activeTab}
        pendingMemories={session.loopProgress?.pendingMemories ?? 0}
        onNavigateTab={setActiveTab}
        onOpenSuperHtml={() => {
          setArtifactsSubView("super_html");
          setActiveTab("artifacts");
        }}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={[
          {
            id: "go-agent",
            group: "导航",
            label: "前往「我的 Agent」（真实问题需求卡 / 知乎热榜 / 吃灰收藏）",
            run: () => setActiveTab("agent"),
          },
          {
            id: "go-memory",
            group: "导航",
            label: "前往「记忆」（演化图谱 / 行为变化实时对照 / 撤销共享）",
            run: () => setActiveTab("memory"),
          },
          {
            id: "go-discover",
            group: "导航",
            label: "前往「发现」（来访接待简报 / 限轮 A2A 预交流）",
            run: () => setActiveTab("discover"),
          },
          {
            id: "go-workspace",
            group: "导航",
            label: "前往「对话与研究」（双源观点对照树 / 论断-证据核验矩阵）",
            run: () => setActiveTab("workspace"),
          },
          {
            id: "go-super-html",
            group: "Super Agent",
            label: "直达「Super Agent 交互式 HTML 决策驾驶舱」",
            hint: "低注意力 1 页决策",
            run: () => {
              setArtifactsSubView("super_html");
              setActiveTab("artifacts");
            },
          },
          {
            id: "go-3d",
            group: "可视化",
            label: "直达「交互式 3D 传播示意图」",
            run: () => {
              setArtifactsSubView("artifacts");
              setActiveTab("artifacts");
            },
          },
          ...session.users.map(
            (u): PaletteCommand => ({
              id: `switch-${u.user_id}`,
              group: "演示身份",
              label: `切换演示身份为：${u.user_name} (${u.agent_name})`,
              run: () => handleSwitchUser(u.user_id),
            })
          ),
          {
            id: "toggle-audit",
            group: "审计",
            label: showAudit ? "收起审计日志" : "展开可追踪权限与操作审计日志",
            run: () => {
              setShowAudit((v) => !v);
              loadSession();
            },
          },
          ...(session.mode === "demo"
            ? [
                {
                  id: "reset-demo",
                  group: "演示",
                  label: "重置演示数据至初始 3 位研究者干净态",
                  run: () => handleResetDemo(),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
