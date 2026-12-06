"use client";

import React, { useState } from "react";
import { Compass, Heart, Home, Minimize2, Sparkles, X } from "lucide-react";

type TabKey = "agent" | "memory" | "discover" | "workspace" | "artifacts";

interface Props {
  activeTab: TabKey;
  pendingMemories: number;
  onNavigateTab: (tab: TabKey) => void;
  onOpenSuperHtml: () => void;
}

const TAB_TIPS: Record<TabKey, string> = {
  agent: "嗨！我是来自北极的刘看山～给我一个你关心的真问题，或者粘贴知乎 Key，我陪你一起整理研究思路！",
  memory: "这里是你的记忆层！点「演化图谱视图」，我带你一眼看清每条记忆的来龙去脉～",
  discover: "欢迎来到「极北之地」的老家！快让你的 Agent 自主提问题，跟其他 Agent 开一场圆桌会议吧～",
  workspace: "长对话太费眼睛啦！试试「双源观点对照树」和「论断-证据核验矩阵」，省时又严谨！",
  artifacts: "3D 示意图可以拖拽调参，也可以进入「Super Agent HTML 驾驶舱」，10 秒搞定所有决策～",
};

export default function KanshanPet({
  activeTab,
  pendingMemories,
  onNavigateTab,
  onOpenSuperHtml,
}: Props) {
  const [minimized, setMinimized] = useState(false);
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const [houseOpen, setHouseOpen] = useState(false);
  const [hearts, setHearts] = useState(0);
  const [petting, setPetting] = useState(false);
  const [petReply, setPetReply] = useState<string | null>(null);

  const handlePat = () => {
    setHearts((h) => h + 1);
    setPetting(true);
    setBubbleOpen(true);
    setPetReply(`嗷呜～谢谢摸头！(亲密度 +1，当前 ${hearts + 1}) 有什么研究卡壳的地方随时告诉我！`);
    setTimeout(() => setPetting(false), 750);
  };

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        title="唤出刘看山伴读桌宠"
        className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-sky-200 bg-white shadow-lg hover:scale-105 transition"
      >
        <span className="text-xl" role="img" aria-label="Liu Kanshan">
          🦊
        </span>
      </button>
    );
  }

  return (
    <>
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2 select-none">
        {/* Context-aware Speech Bubble */}
        {bubbleOpen && (
          <div className="w-68 rounded-2xl border border-sky-200 bg-white/95 p-3.5 shadow-xl backdrop-blur-xs text-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-semibold text-sky-900">
                <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                刘看山 · 极北伴读桌宠
              </span>
              <button
                type="button"
                onClick={() => setMinimized(true)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                title="最小化桌宠"
              >
                <Minimize2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="text-[11px] text-slate-600 leading-relaxed">
              {petReply
                ? petReply
                : pendingMemories > 0 && activeTab !== "memory"
                  ? `你还有 ${pendingMemories} 条待确认记忆哦，要不要顺手确认一下让 Agent 更懂你？`
                  : TAB_TIPS[activeTab]}
            </p>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setHouseOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-blue-700"
              >
                <Home className="h-2.5 w-2.5" />
                进入看山小屋
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab("discover")}
                className="rounded-full bg-sky-50 px-2.5 py-1 text-[10px] font-medium text-sky-800 border border-sky-200 hover:bg-sky-100"
              >
                ❄️ 极北之地
              </button>
              <button
                type="button"
                onClick={handlePat}
                className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-2 py-1 text-[10px] font-medium text-rose-700 border border-rose-200 hover:bg-rose-100"
              >
                <Heart className="h-2.5 w-2.5 fill-rose-500 text-rose-500" />
                摸摸头 {hearts > 0 ? hearts : ""}
              </button>
            </div>
          </div>
        )}

        {/* Animated Live Liu Kanshan Mascot (60fps CSS breathing, blinking, ear wiggle, tail wag — zero 404s) */}
        <button
          type="button"
          onClick={() => setBubbleOpen((v) => !v)}
          className={`animate-kanshan-float group relative flex h-16 w-16 items-center justify-center overflow-visible rounded-full border-2 border-sky-300 bg-gradient-to-br from-white via-sky-50 to-blue-100 shadow-lg transition hover:scale-105 ${
            petting ? "scale-110 ring-4 ring-rose-200" : ""
          }`}
          title="点击展开/收起刘看山桌宠"
        >
          {petting && (
            <span className="absolute -top-3 right-0 animate-bounce text-sm text-rose-500">
              ♥
            </span>
          )}
          <svg viewBox="0 0 72 68" className="h-14 w-14 overflow-visible">
            {/* Wagging Fluffy Arctic Fox Tail */}
            <path
              className="animate-kanshan-tail"
              d="M 52 48 C 66 44, 70 28, 61 23 C 56 21, 52 30, 48 42 Z"
              fill="#ffffff"
              stroke="#0284c7"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Ears with gentle wiggle */}
            <g className="animate-kanshan-ear">
              <polygon points="15,26 20,7 31,20" fill="#ffffff" stroke="#0284c7" strokeWidth="2.2" strokeLinejoin="round" />
              <polygon points="18,22 21,12 27,20" fill="#bae6fd" />
            </g>
            <polygon points="53,26 48,7 37,20" fill="#ffffff" stroke="#0284c7" strokeWidth="2.2" strokeLinejoin="round" />
            <polygon points="50,22 47,12 41,20" fill="#bae6fd" />
            {/* Head */}
            <ellipse cx="34" cy="36" rx="20" ry="16" fill="#ffffff" stroke="#0284c7" strokeWidth="2.2" />
            {/* Blue Scarf (Zhihu iconic blue) */}
            <path d="M 20 48 Q 34 55 48 48 L 45 57 Q 34 61 23 57 Z" fill="#0066ff" />
            <path d="M 38 52 L 45 63 L 37 62 Z" fill="#0284c7" />
            {/* Blinking / Happy Eyes */}
            {petting ? (
              <>
                <path d="M 24 34 Q 27 30 30 34" fill="none" stroke="#0f172a" strokeWidth="2.3" strokeLinecap="round" />
                <path d="M 38 34 Q 41 30 44 34" fill="none" stroke="#0f172a" strokeWidth="2.3" strokeLinecap="round" />
              </>
            ) : (
              <g className="animate-kanshan-blink">
                <circle cx="27" cy="34" r="2.7" fill="#0f172a" />
                <circle cx="41" cy="34" r="2.7" fill="#0f172a" />
                <circle cx="27.8" cy="33.1" r="0.95" fill="#ffffff" />
                <circle cx="41.8" cy="33.1" r="0.95" fill="#ffffff" />
              </g>
            )}
            {/* Blush */}
            <ellipse cx="21" cy="38.5" rx="3.2" ry="1.7" fill="#fda4af" opacity="0.75" />
            <ellipse cx="47" cy="38.5" rx="3.2" ry="1.7" fill="#fda4af" opacity="0.75" />
            {/* Nose & Smile */}
            <polygon points="32,38 36,38 34,40.8" fill="#0f172a" />
            <path d="M 30.5 42.8 Q 34 46 37.5 42.8" fill="none" stroke="#0f172a" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* Interactive Liu Kanshan North-Pole Cabin Modal ("进入看山小屋") */}
      {houseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={() => setHouseOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl border border-cyan-500/30 bg-gradient-to-b from-slate-950 via-slate-900 to-cyan-950 p-6 text-white shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-200 border border-cyan-400/30">
                  ❄️ 极北之地 · 伴读空间
                </span>
                <h3 className="mt-1.5 text-base font-bold text-white">刘看山的极北小屋</h3>
                <p className="mt-0.5 text-slate-300">
                  我是知乎极北伴读官刘看山！在这里可以给你的研究充充电，或者一键出发去极北之地开圆桌。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHouseOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-center space-y-2">
              <div className="text-3xl">🦊❄️</div>
              <div className="font-semibold text-cyan-100">
                当前伴读亲密度：{hearts} · 待确认记忆：{pendingMemories} 条
              </div>
              <p className="text-[11px] text-slate-300">
                {petReply || "想做什么？点下方按钮，我立刻带你直达！"}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  handlePat();
                }}
                className="rounded-xl border border-rose-400/30 bg-rose-500/20 py-2.5 font-semibold text-rose-100 hover:bg-rose-500/30"
              >
                ♥ 喂鱼干 / 摸摸头
              </button>
              <button
                type="button"
                onClick={() => {
                  setHouseOpen(false);
                  onNavigateTab("discover");
                }}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-cyan-500 py-2.5 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Compass className="h-3.5 w-3.5" />
                出发去极北之地
              </button>
              <button
                type="button"
                onClick={() => {
                  setHouseOpen(false);
                  onOpenSuperHtml();
                }}
                className="rounded-xl border border-indigo-400/30 bg-indigo-500/20 py-2.5 font-semibold text-indigo-100 hover:bg-indigo-500/30"
              >
                ⚡ 1 页 HTML 驾驶舱
              </button>
              <button
                type="button"
                onClick={() => {
                  setHouseOpen(false);
                  onNavigateTab("memory");
                }}
                className="rounded-xl border border-white/15 bg-white/10 py-2.5 font-semibold text-white hover:bg-white/20"
              >
                🧠 看记忆演化图谱
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-950/60 p-2.5 text-[10px] text-slate-400">
              内置 60fps 原生矢量动态刘看山（呼吸浮空、自然眨眼、摇尾巴与竖耳微动），零外链依赖与零 404 报错。
            </div>
          </div>
        </div>
      )}
    </>
  );
}
