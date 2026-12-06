"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Sparkles } from "lucide-react";

function MobileLoginInner() {
  const searchParams = useSearchParams();
  const ticketId = searchParams.get("ticket") || "";
  const [userName, setUserName] = useState("");
  const [topic, setTopic] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketId) {
      setError("二维码参数缺失，请重新扫码。");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          ticketId,
          userName: userName.trim() || "知遇探索者",
          topic:
            topic.trim() ||
            "想找跨学科伙伴一起打磨一个有真实依据的研究课题，并沉淀为可视化成果。",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "确认失败");
      } else {
        setDone(true);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "网络异常");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-blue-50 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-lg space-y-5">
        <div className="text-center space-y-1.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white text-xl font-bold shadow-xs">
            知
          </div>
          <h1 className="text-lg font-bold text-slate-900">扫码登录「知遇 ZhiYu」</h1>
          <p className="text-xs text-slate-500">
            只需 10 秒填写称呼与你关心的一个问题，即刻创建你的个人 Agent 并同步登录电脑端
          </p>
        </div>

        {done ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <div className="text-sm font-bold text-emerald-950">登录并创建个人 Agent 成功！</div>
            <p className="text-xs text-emerald-800">
              电脑端页面已自动同步登录并进入你的工作台，你现在可以关闭此页，或点击下方直接进入。
            </p>
            <a
              href="/"
              className="mt-2 inline-block rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              在当前设备进入知遇 →
            </a>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">你的昵称</span>
              <input
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="例如：张明远（留空则默认「知遇探索者」）"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">你现在最想研究或探讨的一个问题</span>
              <textarea
                rows={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="例如：如何把多模态 Agent 记忆变成低注意力消耗的可视化决策界面？"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
              />
            </label>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {submitting ? "正在创建你的个人 Agent..." : "确认登录并创建我的 Agent"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function MobileLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-xs text-slate-500">
          正在加载扫码确认页...
        </div>
      }
    >
      <MobileLoginInner />
    </Suspense>
  );
}
