"use client";

import React, { useState } from "react";
import { CheckCircle2, Gamepad2, RotateCcw, Trophy, XCircle } from "lucide-react";

export interface MiniGameQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface Props {
  title: string;
  sourceArticleTitle: string;
  questions: MiniGameQuestion[];
}

export default function ArticleMiniGame({ title, sourceArticleTitle, questions }: Props) {
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const current = questions[step];

  const handlePick = (idx: number) => {
    if (picked !== null) return;
    setPicked(idx);
    if (idx === current.correctIndex) {
      setScore((s) => s + 1);
    }
  };

  const handleNext = () => {
    if (step + 1 >= questions.length) {
      setFinished(true);
    } else {
      setStep((s) => s + 1);
      setPicked(null);
    }
  };

  const handleRestart = () => {
    setStep(0);
    setPicked(null);
    setScore(0);
    setFinished(false);
  };

  return (
    <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/70 p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
            <Gamepad2 className="h-3.5 w-3.5" />
            知识互动闯关小游戏
          </span>
          <span className="font-bold text-slate-900">{title}</span>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 font-mono text-[11px] text-indigo-700 border border-indigo-200">
          得分 {score} / {questions.length}
        </span>
      </div>

      <div className="text-[11px] text-slate-500">
        取材自你收藏/导入的文章：《{sourceArticleTitle}》
      </div>

      {finished ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 text-center space-y-3">
          <Trophy className="mx-auto h-10 w-10 text-amber-500" />
          <div className="text-base font-bold text-emerald-950">
            闯关完成！你点亮了 {score} / {questions.length} 颗知识星辰 ✨
          </div>
          <p className="text-xs text-emerald-800">
            通过把收藏的文章转化为互动闯关小游戏，知识从“吃灰收藏”变成了真正可检验的个人理解！
          </p>
          <button
            type="button"
            onClick={handleRestart}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            再玩一次
          </button>
        </div>
      ) : (
        current && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>
                第 {step + 1} / {questions.length} 关
              </span>
              <span>点击选项即时验证</span>
            </div>
            <div className="text-sm font-semibold text-slate-900 leading-relaxed">
              {current.prompt}
            </div>
            <div className="space-y-2">
              {current.options.map((opt, idx) => {
                const isPicked = picked === idx;
                const isCorrect = idx === current.correctIndex;
                let cls = "border-slate-200 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/50 text-slate-800";
                if (picked !== null) {
                  if (isCorrect) cls = "border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold";
                  else if (isPicked) cls = "border-rose-300 bg-rose-50 text-rose-900";
                  else cls = "border-slate-200 bg-slate-50 text-slate-400";
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={picked !== null}
                    onClick={() => handlePick(idx)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${cls}`}
                  >
                    <span>{opt}</span>
                    {picked !== null && isCorrect && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    )}
                    {picked !== null && isPicked && !isCorrect && (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                    )}
                  </button>
                );
              })}
            </div>

            {picked !== null && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 space-y-2">
                <div className="text-blue-950 leading-relaxed">
                  <strong>解析：</strong>
                  {current.explanation}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-700"
                  >
                    {step + 1 >= questions.length ? "查看闯关成绩 →" : "下一关 →"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
