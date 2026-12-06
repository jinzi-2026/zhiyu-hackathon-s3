"use client";

import React, { useRef, useState } from "react";
import { Compass, Layers, Sparkles } from "lucide-react";

interface Props {
  title: string;
  keyPoints: string[];
}

type PlateTheme = "editorial" | "swiss";

/**
 * Guizang (@op7418) Editorial & Swiss-Grid CSS 3D Exhibition Plate.
 * Design ethos: "克制优于喊话，结构优于装饰，版式优于自由"
 * - Editorial (Dune Ivory): Warm paper gallery card, serif masthead, hairline dividers, cobalt/amber accents.
 * - Swiss (Midnight Ink): International modernist modular grid, Klein blue / signal cyan accents, monospace indices.
 * True mouse-driven CSS 3D perspective tilt + layered Z-depth floating plaques + dynamic specular sheen.
 */
export default function Mini3DCardIllustration({ title, keyPoints }: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [theme, setTheme] = useState<PlateTheme>("editorial");
  const [viewMode, setViewMode] = useState<"tilted" | "flat">("tilted");
  const [tilt, setTilt] = useState({ rx: 7, ry: -8, gx: 32, gy: 24 });
  const [activeIdx, setActiveIdx] = useState<number>(0);

  const points = (keyPoints.length > 0 ? keyPoints : [title]).slice(0, 4);
  const activePoint = points[activeIdx] || points[0] || title;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (viewMode === "flat") return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 18;
    const rx = (0.5 - py) * 14;
    setTilt({
      rx,
      ry,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
    });
  };

  const handleMouseLeave = () => {
    setTilt(
      viewMode === "tilted"
        ? { rx: 7, ry: -8, gx: 32, gy: 24 }
        : { rx: 0, ry: 0, gx: 50, gy: 50 }
    );
  };

  const isEditorial = theme === "editorial";

  return (
    <div
      className={`rounded-2xl border p-4 transition-colors ${
        isEditorial
          ? "border-[#e5dfd5] bg-[#f4efe6]"
          : "border-slate-800 bg-[#070b14]"
      }`}
    >
      {/* Exhibition Toolbar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div
          className={`flex items-center gap-2 font-mono tracking-wider uppercase ${
            isEditorial ? "text-stone-600" : "text-slate-400"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>FIG. 01 · 3D 知识展片</span>
          <span className="opacity-50">|</span>
          <span>移动鼠标感受立体景深</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTheme("editorial")}
            className={`rounded-md px-2.5 py-1 font-medium transition-all ${
              isEditorial
                ? "bg-stone-900 text-amber-50 shadow-2xs"
                : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
            }`}
          >
            Editorial 杂志风
          </button>
          <button
            type="button"
            onClick={() => setTheme("swiss")}
            className={`rounded-md px-2.5 py-1 font-medium transition-all ${
              !isEditorial
                ? "bg-blue-600 text-white shadow-2xs"
                : "bg-white/80 text-stone-700 border border-stone-200 hover:bg-white"
            }`}
          >
            Swiss 瑞士网格
          </button>
          <button
            type="button"
            onClick={() => {
              const next = viewMode === "tilted" ? "flat" : "tilted";
              setViewMode(next);
              setTilt(
                next === "tilted"
                  ? { rx: 7, ry: -8, gx: 32, gy: 24 }
                  : { rx: 0, ry: 0, gx: 50, gy: 50 }
              );
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium border transition-all ${
              isEditorial
                ? "border-stone-300 bg-white/80 text-stone-700 hover:bg-white"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Compass className="h-3 w-3" />
            {viewMode === "tilted" ? "3D 展台" : "平面精读"}
          </button>
        </div>
      </div>

      {/* 3D Perspective Stage */}
      <div
        ref={stageRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative py-2"
        style={{ perspective: "1100px" }}
      >
        <div
          className={`relative overflow-hidden rounded-xl border transition-transform duration-200 ease-out ${
            isEditorial
              ? "border-[#ddd4c6] bg-[#faf7f2] text-stone-900 shadow-[0_22px_45px_-20px_rgba(68,54,39,0.28)]"
              : "border-slate-700/80 bg-[#0b1120] text-slate-50 shadow-[0_24px_50px_-18px_rgba(0,0,0,0.65)]"
          }`}
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            transformStyle: "preserve-3d",
          }}
        >
          {/* Subtle Architectural Grid Backdrop */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: isEditorial
                ? "linear-gradient(to right, rgba(120,113,108,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(120,113,108,0.08) 1px, transparent 1px)"
                : "linear-gradient(to right, rgba(56,189,248,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.08) 1px, transparent 1px)",
              backgroundSize: "28px 28px",
            }}
          />

          {/* Calibrated Specular Light Sheen */}
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              background: isEditorial
                ? `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0) 58%)`
                : `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(56,189,248,0.16) 0%, rgba(11,17,32,0) 56%)`,
            }}
          />

          {/* Main Plate Content */}
          <div className="relative p-5" style={{ transformStyle: "preserve-3d" }}>
            {/* Masthead Strip */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 border-b pb-3 ${
                isEditorial ? "border-stone-200/90" : "border-slate-800"
              }`}
              style={{ transform: "translateZ(18px)" }}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    isEditorial ? "bg-[#1d4ed8]" : "bg-sky-400"
                  }`}
                />
                <span
                  className={`font-mono text-[10px] tracking-[0.18em] uppercase ${
                    isEditorial ? "text-stone-500" : "text-sky-300/80"
                  }`}
                >
                  ZHIYU EDITORIAL ARCHIVE · NO.0{activeIdx + 1}
                </span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] ${
                  isEditorial
                    ? "bg-amber-100/80 text-amber-900 border border-amber-200/80"
                    : "bg-blue-950/90 text-sky-300 border border-blue-800/80"
                }`}
              >
                {points.length} CORE THESES
              </span>
            </div>

            {/* Editorial Display Title + Floating Focal Plaque */}
            <div
              className="mt-4 grid gap-4 md:grid-cols-12 items-start"
              style={{ transformStyle: "preserve-3d" }}
            >
              <div className="md:col-span-7 space-y-2.5" style={{ transform: "translateZ(26px)" }}>
                <h4
                  className={`text-lg font-bold leading-snug tracking-tight ${
                    isEditorial ? "font-serif text-stone-900" : "font-sans text-white"
                  }`}
                >
                  {title}
                </h4>

                {/* Elevated Active Thesis Callout */}
                <div
                  className={`rounded-lg border-l-2 px-3.5 py-2.5 text-xs leading-relaxed ${
                    isEditorial
                      ? "border-[#1d4ed8] bg-white/85 text-stone-700 shadow-2xs"
                      : "border-sky-400 bg-slate-900/90 text-slate-200"
                  }`}
                  style={{ transform: "translateZ(14px)" }}
                >
                  <div
                    className={`mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider ${
                      isEditorial ? "text-[#1d4ed8]" : "text-sky-400"
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    Selected Insight · 0{activeIdx + 1}
                  </div>
                  <p>{activePoint}</p>
                </div>
              </div>

              {/* Right Column: Layered 3D Knowledge Plaques */}
              <div
                className="md:col-span-5 grid grid-cols-1 gap-2"
                style={{ transformStyle: "preserve-3d" }}
              >
                {points.map((pt, idx) => {
                  const selected = idx === activeIdx;
                  const shortText = pt.length > 28 ? `${pt.slice(0, 28)}…` : pt;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      style={{
                        transform: selected ? "translateZ(34px)" : "translateZ(16px)",
                      }}
                      className={`group flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-all ${
                        selected
                          ? isEditorial
                            ? "border-[#1d4ed8] bg-white text-stone-900 shadow-md"
                            : "border-sky-400 bg-[#002fa7]/80 text-white shadow-md"
                          : isEditorial
                          ? "border-stone-200/90 bg-[#f6f1e9]/85 text-stone-600 hover:border-stone-300 hover:bg-white"
                          : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <span
                        className={`mt-0.5 font-mono text-[10px] font-bold ${
                          selected
                            ? isEditorial
                              ? "text-[#1d4ed8]"
                              : "text-sky-200"
                            : isEditorial
                            ? "text-stone-400"
                            : "text-slate-500"
                        }`}
                      >
                        0{idx + 1}
                      </span>
                      <span className="text-[11px] leading-snug font-medium">
                        {shortText}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Colophon Hairline */}
            <div
              className={`mt-4 flex items-center justify-between border-t pt-2.5 font-mono text-[10px] ${
                isEditorial
                  ? "border-stone-200/80 text-stone-400"
                  : "border-slate-800 text-slate-500"
              }`}
              style={{ transform: "translateZ(12px)" }}
            >
              <span>GUIZANG-INSPIRED EDITORIAL PLATE</span>
              <span>CLICK ANY NODE TO INSPECT · 3D DEPTH LAYERED</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
