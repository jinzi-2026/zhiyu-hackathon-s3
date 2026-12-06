"use client";

import React, { useMemo, useState } from "react";
import type { MemoryItem } from "@/lib/types";

interface Props {
  memories: MemoryItem[];
}

interface GraphNode {
  id: string;
  label: string;
  sublabel: string;
  x: number;
  y: number;
  kind: "source" | "historical" | "active" | "pending" | "conflict";
  memory?: MemoryItem;
}

interface GraphEdge {
  from: string;
  to: string;
  label: string;
  kind: "derived" | "supersedes" | "conflict";
}

/**
 * Interactive 2D Layered Memory Evolution & Evidence Graph (A-MEM / Letta / Mem0 inspired).
 * Column 1: Original Sources -> Column 2: Superseded / Conflict -> Column 3: Active / Pending Memories.
 */
export default function MemoryGraphView({ memories }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(memories[0]?.id ?? null);

  const { nodes, edges, height } = useMemo(() => {
    const nodeList: GraphNode[] = [];
    const edgeList: GraphEdge[] = [];

    // 1. Unique sources in Column 1 (x = 120)
    const sourceMap = new Map<string, { label: string; sublabel: string }>();
    for (const m of memories) {
      const sKey = `src:${m.source_ref_type}:${m.source_ref_id || "manual"}`;
      if (!sourceMap.has(sKey)) {
        sourceMap.set(sKey, {
          label: m.source_ref_id ? `${m.source_ref_type} #${m.source_ref_id.slice(0, 14)}` : m.source_ref_type,
          sublabel: m.source_excerpt.slice(0, 22) || "原始来源",
        });
      }
    }

    const sources = Array.from(sourceMap.entries());
    sources.forEach(([id, info], idx) => {
      nodeList.push({
        id,
        label: info.label,
        sublabel: info.sublabel,
        x: 115,
        y: 55 + idx * 78,
        kind: "source",
      });
    });

    // 2. Historical / Superseded / Revoked / Conflict in Column 2 (x = 400)
    const middleMems = memories.filter(
      (m) => m.status === "superseded" || m.status === "revoked" || m.status === "conflict"
    );
    middleMems.forEach((m, idx) => {
      nodeList.push({
        id: m.id,
        label: m.content.slice(0, 22) + (m.content.length > 22 ? "..." : ""),
        sublabel: `${m.status} · ${m.event_time.slice(0, 10)}`,
        x: 400,
        y: 55 + idx * 82,
        kind: m.status === "conflict" ? "conflict" : "historical",
        memory: m,
      });
    });

    // 3. Active / Pending in Column 3 (x = 690)
    const rightMems = memories.filter(
      (m) => m.status === "active" || m.status === "pending_confirm"
    );
    rightMems.forEach((m, idx) => {
      nodeList.push({
        id: m.id,
        label: m.content.slice(0, 22) + (m.content.length > 22 ? "..." : ""),
        sublabel: `${m.visibility === "discoverable" ? "对外可发现" : "仅私有"} · ${m.epistemic_tag}`,
        x: 690,
        y: 55 + idx * 78,
        kind: m.status === "pending_confirm" ? "pending" : "active",
        memory: m,
      });
    });

    const nodeIds = new Set(nodeList.map((n) => n.id));
    for (const m of memories) {
      const sKey = `src:${m.source_ref_type}:${m.source_ref_id || "manual"}`;
      if (nodeIds.has(sKey) && nodeIds.has(m.id)) {
        edgeList.push({ from: sKey, to: m.id, label: "来源", kind: "derived" });
      }
      if (m.supersedes_id && nodeIds.has(m.supersedes_id) && nodeIds.has(m.id)) {
        edgeList.push({ from: m.supersedes_id, to: m.id, label: "演化替代", kind: "supersedes" });
      }
      if (m.conflict_with_id && nodeIds.has(m.conflict_with_id) && nodeIds.has(m.id)) {
        edgeList.push({ from: m.conflict_with_id, to: m.id, label: "冲突", kind: "conflict" });
      }
    }

    const maxRows = Math.max(sources.length, middleMems.length, rightMems.length, 3);
    return {
      nodes: nodeList,
      edges: edgeList,
      height: Math.max(280, maxRows * 82 + 40),
    };
  }, [memories]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const selectedNode = nodes.find((n) => n.id === selectedId) || nodes.find((n) => n.memory) || null;

  const nodeColors: Record<GraphNode["kind"], { fill: string; stroke: string; dash?: string }> = {
    source: { fill: "#eff6ff", stroke: "#3b82f6" },
    historical: { fill: "#f1f5f9", stroke: "#94a3b8", dash: "4 3" },
    conflict: { fill: "#fff1f2", stroke: "#e11d48" },
    pending: { fill: "#fffbeb", stroke: "#d97706", dash: "4 3" },
    active: { fill: "#ecfdf5", stroke: "#059669" },
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
        <div className="font-semibold text-slate-900">
          记忆演化与来源追溯图谱（点击任意节点查看完整血统与状态）
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-blue-500 bg-blue-50" /> 原始来源
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-slate-400 bg-slate-100" /> 已替代/撤销
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-amber-500 bg-amber-50" /> 待确认
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-emerald-600 bg-emerald-50" /> 当前有效
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <svg width="820" height={height} className="mx-auto block">
          {/* Column Headers */}
          <text x="115" y="20" textAnchor="middle" className="fill-slate-500 text-[11px] font-semibold">
            ① 原始来源层 (Sources)
          </text>
          <text x="400" y="20" textAnchor="middle" className="fill-slate-500 text-[11px] font-semibold">
            ② 历史替代 / 冲突层
          </text>
          <text x="690" y="20" textAnchor="middle" className="fill-slate-500 text-[11px] font-semibold">
            ③ 当前有效 / 待确认层
          </text>

          {/* Edges */}
          {edges.map((e, i) => {
            const a = nodeById.get(e.from);
            const b = nodeById.get(e.to);
            if (!a || !b) return null;
            const x1 = a.x + 95;
            const y1 = a.y;
            const x2 = b.x - 95;
            const y2 = b.y;
            const mx = (x1 + x2) / 2;
            const stroke =
              e.kind === "supersedes" ? "#2563eb" : e.kind === "conflict" ? "#e11d48" : "#cbd5e1";
            return (
              <g key={i}>
                <path
                  d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={e.kind === "derived" ? 1.4 : 2.2}
                  strokeDasharray={e.kind === "conflict" ? "5 3" : undefined}
                />
              </g>
            );
          })}

          {/* Nodes */}
          {nodes.map((n) => {
            const style = nodeColors[n.kind];
            const isSelected = selectedNode?.id === n.id;
            return (
              <g
                key={n.id}
                transform={`translate(${n.x - 95}, ${n.y - 26})`}
                onClick={() => setSelectedId(n.id)}
                className="cursor-pointer"
              >
                <rect
                  width="190"
                  height="52"
                  rx="10"
                  fill={style.fill}
                  stroke={isSelected ? "#0f172a" : style.stroke}
                  strokeWidth={isSelected ? 2.4 : 1.5}
                  strokeDasharray={style.dash}
                />
                <text x="10" y="21" className="fill-slate-900 text-[11px] font-semibold">
                  {n.label}
                </text>
                <text x="10" y="39" className="fill-slate-500 text-[10px]">
                  {n.sublabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Node Inspector */}
      {selectedNode && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-900">
              节点检查器：{selectedNode.memory ? selectedNode.memory.id : selectedNode.label}
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
              {selectedNode.kind}
            </span>
          </div>
          {selectedNode.memory ? (
            <>
              <p className="text-slate-800 leading-relaxed">{selectedNode.memory.content}</p>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                <span>状态：{selectedNode.memory.status}</span>
                <span>认知标签：{selectedNode.memory.epistemic_tag}</span>
                <span>可见性：{selectedNode.memory.visibility}</span>
                <span>
                  来源：{selectedNode.memory.source_ref_type} {selectedNode.memory.source_ref_id || ""}
                </span>
                {selectedNode.memory.supersedes_id && (
                  <span className="text-blue-700 font-medium">
                    替代旧记忆：{selectedNode.memory.supersedes_id}
                  </span>
                )}
              </div>
            </>
          ) : (
            <p className="text-slate-600">原始来源摘录：{selectedNode.sublabel}</p>
          )}
        </div>
      )}
    </div>
  );
}
