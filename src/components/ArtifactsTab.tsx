"use client";

import React, { useEffect, useState } from "react";
import { Box, FileCode2, FileText, Gamepad2, GitBranch, Layers, Sparkles } from "lucide-react";
import Knowledge3DViewer from "./Knowledge3DViewer";
import Mini3DCardIllustration from "./Mini3DCardIllustration";
import ArticleMiniGame, { type MiniGameQuestion } from "./ArticleMiniGame";
import SuperBriefStudio from "./SuperBriefStudio";
import type { ArtifactItem, KnowledgeItem, Scene3DConfig } from "@/lib/types";

interface Props {
  userId: string;
  refreshSignal: number;
  initialSubView?: "artifacts" | "super_html";
  onOpenWorkspace?: (workspaceId: string) => void;
}

export default function ArtifactsTab({
  userId,
  refreshSignal,
  initialSubView = "artifacts",
  onOpenWorkspace,
}: Props) {
  const [subView, setSubView] = useState<"artifacts" | "super_html">(initialSubView);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [knowledgeList, setKnowledgeList] = useState<KnowledgeItem[]>([]);
  const [selectedKnowledgeId, setSelectedKnowledgeId] = useState<string>("");
  const [generatingFromArticle, setGeneratingFromArticle] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

  const loadArtifacts = async () => {
    const [res, kRes] = await Promise.all([fetch("/api/artifacts"), fetch("/api/knowledge")]);
    const data = await res.json();
    const kData = await kRes.json();
    const list = (data.artifacts || []) as ArtifactItem[];
    const kList = (kData.items || []) as KnowledgeItem[];
    setArtifacts(list);
    setKnowledgeList(kList);
    if (kList.length > 0 && !selectedKnowledgeId) {
      setSelectedKnowledgeId(kList[0].id);
    }
    if (list.length > 0 && (!selectedId || !list.some((a) => a.id === selectedId))) {
      const first3d = list.find((a) => a.artifact_type === "scene_3d");
      setSelectedId((first3d || list[0]).id);
    }
  };

  const handleGenerateFromArticle = async (mode: "card_3d" | "mini_game") => {
    setGeneratingFromArticle(true);
    try {
      const res = await fetch("/api/artifacts/from-article", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          knowledgeId: selectedKnowledgeId || undefined,
          mode,
        }),
      });
      const data = await res.json();
      if (res.ok && data.artifact) {
        await loadArtifacts();
        setSelectedId(data.artifact.id);
      }
    } finally {
      setGeneratingFromArticle(false);
    }
  };

  useEffect(() => {
    loadArtifacts();
  }, [userId, refreshSignal]);

  const active = artifacts.find((a) => a.id === selectedId) || null;

  const handleSave3D = async (cfg: Scene3DConfig) => {
    if (!active) return;
    const res = await fetch("/api/artifacts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: active.id, payload: cfg }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || "保存失败");
    }
    await loadArtifacts();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e2dacd] bg-[#faf7f2] p-5">
        <div>
          <div className="editorial-kicker mb-1 text-[10px] text-stone-500">
            ARCHIVE 05 · EXHIBITION &amp; INTERACTIVE BRIEF
          </div>
          <div className="flex items-center gap-2 font-editorial text-lg font-bold text-stone-900">
            <Layers className="h-5 w-5 text-[#1d4ed8]" />
            知识可视化展片与 Super Agent 交互式 HTML 简报
          </div>
          <p className="mt-1 text-xs text-stone-500">
            用结构化知识卡、2D 图谱、归藏风 3D 知识展片与独立交互式 HTML 简报连接人与 AI；所有示意图与生成内容严格校验并标注边界。
          </p>
        </div>

        <div className="flex rounded-lg border border-[#ddd4c6] bg-[#f3ede3] p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubView("artifacts")}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              subView === "artifacts" ? "bg-[#1c1917] text-[#faf7f2] shadow-2xs" : "text-stone-600 hover:text-stone-900"
            }`}
          >
            知识卡 / 2D / 3D 展片
          </button>
          <button
            type="button"
            onClick={() => setSubView("super_html")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
              subView === "super_html" ? "bg-[#1d4ed8] text-white shadow-2xs" : "text-stone-700 hover:text-stone-900"
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Super Agent 交互式 HTML 驾驶舱
          </button>
        </div>
      </div>

      {subView === "super_html" ? (
        <SuperBriefStudio userId={userId} onOpenWorkspace={onOpenWorkspace} />
      ) : (
        <div className="space-y-5">
          {/* Article-to-3D & Interactive Knowledge Mini-Game Studio */}
          <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-sky-50/80 via-white to-indigo-50/80 p-4 shadow-2xs space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                把我收藏 / 导入的文章一键变成 3D 知识展卡 或 互动闯关小游戏
              </div>
              <span className="text-[11px] text-slate-500">
                不依赖合作者，随时把自己的收藏文章变成好玩易懂的 3D 或小游戏
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedKnowledgeId}
                onChange={(e) => setSelectedKnowledgeId(e.target.value)}
                className="flex-1 min-w-[220px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                {knowledgeList.length > 0 ? (
                  knowledgeList.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.title} ({k.source_type})
                    </option>
                  ))
                ) : (
                  <option value="">示例文章：跨学科知识探索与 Agent 记忆边界指南</option>
                )}
              </select>
              <button
                type="button"
                disabled={generatingFromArticle}
                onClick={() => handleGenerateFromArticle("card_3d")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Box className="h-3.5 w-3.5" />
                {generatingFromArticle ? "生成中..." : "🧊 生成文章 3D 展卡"}
              </button>
              <button
                type="button"
                disabled={generatingFromArticle}
                onClick={() => handleGenerateFromArticle("mini_game")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                {generatingFromArticle ? "生成中..." : "🎮 生成知识闯关小游戏"}
              </button>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-4">
        {/* Artifact List */}
        <div className="space-y-2">
          {artifacts.map((a) => {
            const Icon =
              a.artifact_type === "scene_3d"
                ? Box
                : a.artifact_type === "diagram_2d"
                  ? GitBranch
                  : FileText;
            const isActive = a.id === selectedId;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedId(a.id)}
                className={`w-full rounded-xl border p-3.5 text-left transition ${
                  isActive
                    ? "border-blue-500 bg-blue-50/50"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Icon className="h-4 w-4 shrink-0 text-blue-600" />
                  <span className="line-clamp-1">{a.title}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{a.summary}</p>
                <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                  <span>{a.artifact_type}</span>
                  <span>更新于 {a.updated_at.slice(0, 10)}</span>
                </div>
              </button>
            );
          })}
          {artifacts.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              暂无可见成果。可在「对话与研究」页一键生成知识卡、2D 图解或 3D 示意图。
            </div>
          )}
        </div>

        {/* Active Artifact Renderer */}
        <div className="lg:col-span-3">
          {active && active.artifact_type === "scene_3d" && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">{active.title}</h3>
                <p className="text-xs text-slate-500">{active.summary}</p>
              </div>
              <Knowledge3DViewer
                artifactId={active.id}
                initialConfig={JSON.parse(active.payload_json) as Scene3DConfig}
                onSave={handleSave3D}
              />
            </div>
          )}

          {active && active.artifact_type === "knowledge_card" && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
              <div>
                <h3 className="text-base font-semibold text-slate-900">{active.title}</h3>
                <p className="text-slate-500">{active.summary}</p>
              </div>
              {(() => {
                const payload = JSON.parse(active.payload_json) as {
                  is_mini_game?: boolean;
                  source_article_title?: string;
                  questions?: MiniGameQuestion[];
                  key_points?: string[];
                  open_questions?: string[];
                  epistemic_note?: string;
                };
                return (
                  <div className="space-y-4">
                    {payload.is_mini_game && payload.questions && payload.questions.length > 0 && (
                      <ArticleMiniGame
                        title={active.title}
                        sourceArticleTitle={payload.source_article_title || active.title}
                        questions={payload.questions}
                      />
                    )}
                    <Mini3DCardIllustration
                      title={active.title}
                      keyPoints={payload.key_points || []}
                    />
                    <div className="rounded-lg bg-slate-50 p-4 space-y-1.5">
                      <div className="font-semibold text-slate-800">核心知识要点（带来源）</div>
                      {(payload.key_points || []).map((pt, i) => (
                        <div key={i} className="text-slate-700">• {pt}</div>
                      ))}
                    </div>
                    {(payload.open_questions || []).length > 0 && (
                      <div className="rounded-lg bg-blue-50/60 p-4 space-y-1.5">
                        <div className="font-semibold text-blue-900">待验证问题</div>
                        {payload.open_questions!.map((q, i) => (
                          <div key={i} className="text-blue-800">? {q}</div>
                        ))}
                      </div>
                    )}
                    {payload.epistemic_note && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                        边界声明：{payload.epistemic_note}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {active && active.artifact_type === "diagram_2d" && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{active.title}</h3>
                  <p className="text-slate-500">{active.summary}</p>
                </div>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700">
                  低注意力结构化 2D 图谱
                </span>
              </div>
              {(() => {
                const payload = JSON.parse(active.payload_json) as {
                  nodes?: Array<{ id: string; label: string; group?: string }>;
                  edges?: Array<{ from: string; to: string; label: string }>;
                  note?: string;
                };
                const nodes = payload.nodes || [];
                const edges = payload.edges || [];
                const groupStyle = (g?: string) => {
                  if (g === "problem" || g === "comm") return "border-blue-300 bg-blue-50/70 text-blue-950";
                  if (g === "evidence" || g === "bridge") return "border-emerald-300 bg-emerald-50/70 text-emerald-950";
                  if (g === "hypothesis" || g === "robot") return "border-amber-300 bg-amber-50/70 text-amber-950";
                  return "border-purple-300 bg-purple-50/70 text-purple-950";
                };
                return (
                  <div className="space-y-3">
                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/80 p-6">
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        {nodes.map((n, idx) => (
                          <React.Fragment key={n.id}>
                            <div
                              className={`min-w-[155px] rounded-xl border-2 px-4 py-3 text-center shadow-xs ${groupStyle(
                                n.group
                              )}`}
                            >
                              <div className="mb-1 text-[10px] font-mono uppercase opacity-65">
                                {n.group || `step-${idx + 1}`}
                              </div>
                              <div className="whitespace-pre-line font-semibold leading-snug">
                                {n.label}
                              </div>
                            </div>
                            {idx < nodes.length - 1 && (
                              <div className="flex flex-col items-center px-1 text-[10px] text-slate-600">
                                <span className="rounded bg-white px-1.5 py-0.5 border border-slate-200">
                                  {edges[idx]?.label || "流向"}
                                </span>
                                <span className="text-lg font-bold text-blue-500">→</span>
                              </div>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                    {payload.note && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600">
                        图解说明：{payload.note}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
        </div>
        </div>
      )}
    </div>
  );
}
