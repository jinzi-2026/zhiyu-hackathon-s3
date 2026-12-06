"use client";

import React, { useEffect, useState } from "react";
import { Download, Eye, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import type { BriefAudience, SuperBriefResult } from "@/lib/super-brief";

interface Props {
  userId: string;
  onOpenWorkspace?: (workspaceId: string) => void;
}

export default function SuperBriefStudio({ userId, onOpenWorkspace }: Props) {
  const [audience, setAudience] = useState<BriefAudience>("internal");
  const [brief, setBrief] = useState<SuperBriefResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const loadBrief = async (targetAudience: BriefAudience) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/super-brief?audience=${targetAudience}`);
      if (res.ok) {
        const data = (await res.json()) as SuperBriefResult;
        setBrief(data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBrief(audience);
  }, [userId, audience]);

  // Allowlisted postMessage bridge: lets interactive HTML cockpit trigger real server-side actions!
  useEffect(() => {
    const onMessage = async (ev: MessageEvent) => {
      const msg = ev.data as {
        type?: string;
        action?: string;
        id?: string;
        visibility?: "private" | "discoverable";
      };
      if (!msg || msg.type !== "zhiyu_action" || !msg.action || !msg.id) return;

      if (msg.action === "confirm_memory") {
        const res = await fetch("/api/memories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "confirm",
            memoryId: msg.id,
            visibility: msg.visibility || "private",
          }),
        });
        if (res.ok) {
          setActionToast(`已直接在 HTML 驾驶舱中确认记忆 ${msg.id} 生效，驾驶舱已实时刷新！`);
          await loadBrief(audience);
        }
      } else if (msg.action === "accept_inquiry") {
        const res = await fetch("/api/reception", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inquiryId: msg.id, decision: "accepted" }),
        });
        const data = await res.json();
        if (res.ok) {
          setActionToast(`已接管来访并创建协作空间 ${data.workspaceId || ""}！`);
          await loadBrief(audience);
          if (data.workspaceId && onOpenWorkspace) onOpenWorkspace(data.workspaceId);
        }
      } else if (msg.action === "accept_opportunity") {
        const res = await fetch("/api/discover", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ opportunityId: msg.id, decision: "accepted" }),
        });
        const data = await res.json();
        if (res.ok) {
          setActionToast(`已接受 A2A 机会并创建协作空间 ${data.workspaceId || ""}！`);
          await loadBrief(audience);
          if (data.workspaceId && onOpenWorkspace) onOpenWorkspace(data.workspaceId);
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [audience, onOpenWorkspace]);

  const handleDownloadHtml = () => {
    if (!brief) return;
    const blob = new Blob([brief.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      audience === "shareable_public"
        ? `zhiyu-public-brief-${userId}.html`
        : `zhiyu-internal-cockpit-${userId}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-blue-50 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Super Agent 交互式 HTML 决策简报（用交互式 HTML 连接人与 AI，降低注意力消耗）
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              不再把几十条记忆、来访与研究证据堆成线性聊天记录；系统将实时数据安全编译为独立交互式 HTML 画布（沙箱隔离、严格防 XSS、不执行未校验模型脚本），可一键导出 `.html` 发给合作者或评委离线直接打开。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setAudience("internal")}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  audience === "internal" ? "bg-indigo-600 text-white" : "text-slate-600"
                }`}
              >
                本人内部驾驶舱
              </button>
              <button
                type="button"
                onClick={() => setAudience("shareable_public")}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  audience === "shareable_public" ? "bg-emerald-600 text-white" : "text-slate-600"
                }`}
              >
                对外安全分享版 HTML
              </button>
            </div>

            <button
              type="button"
              onClick={() => loadBrief(audience)}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              实时编译
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              disabled={!brief}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              导出独立 .html 文件
            </button>
          </div>
        </div>

        {brief && (
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
              <ShieldCheck className="h-3.5 w-3.5" />
              {audience === "shareable_public"
                ? `已自动剔除 ${brief.stats.excludedPrivateCount} 条私有/非公开记忆，可放心外发`
                : `已压缩 ${brief.stats.compressedItems} 条上下文，预估节省 ~${brief.stats.estimatedMinutesSaved} 分钟阅读时间`}
            </span>
            <span className="inline-flex items-center gap-1">
              <Eye className="h-3.5 w-3.5 text-indigo-600" />
              下方为真实沙箱 iframe 预览（可直接点击 Tab 与试算滑块交互）
            </span>
          </div>
        )}
      </div>

      {actionToast && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          ✓ {actionToast}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs">
        {brief ? (
          <iframe
            title="知遇 Super Agent 交互式 HTML 简报"
            sandbox="allow-scripts"
            srcDoc={brief.html}
            className="h-[640px] w-full border-0"
          />
        ) : (
          <div className="flex h-64 items-center justify-center text-xs text-slate-500">
            正在编译 Super Agent 交互式 HTML 简报...
          </div>
        )}
      </div>
    </div>
  );
}
