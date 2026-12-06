"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { AlertTriangle, Camera, RotateCcw, Save } from "lucide-react";
import type { Scene3DConfig } from "@/lib/types";

interface Props {
  artifactId: string;
  initialConfig: Scene3DConfig;
  onSave: (config: Scene3DConfig) => Promise<void>;
}

const MATERIAL_LOSS_DB: Record<Scene3DConfig["params"]["obstacleMaterial"], number> = {
  glass: 8,
  concrete: 26,
  metal: 45,
};

function checkLosBlocked(p: Scene3DConfig["params"]): boolean {
  const bsX = -4.5;
  const bsZ = -1.5;
  if (p.robotX <= p.obstacleX) return false;
  const t = (p.obstacleX - bsX) / (p.robotX - bsX);
  if (t <= 0 || t >= 1) return false;
  const zAtObs = bsZ + t * (p.robotZ - bsZ);
  const yAtObs = p.baseStationHeight + t * (0.6 - p.baseStationHeight);
  return Math.abs(zAtObs) <= p.obstacleWidth / 2 + 0.25 && yAtObs <= 3.1;
}

export default function Knowledge3DViewer({ artifactId, initialConfig, onSave }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderEngine, setRenderEngine] = useState<"webgl" | "canvas2d">("webgl");
  const [yaw, setYaw] = useState(-0.62);
  const [pitch, setPitch] = useState(0.45);
  const [zoom, setZoom] = useState(1);

  const [config, setConfig] = useState<Scene3DConfig>(initialConfig);
  const [selectedKey, setSelectedKey] = useState<
    Scene3DConfig["annotations"][number]["objectKey"]
  >("base_station");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    setConfig(initialConfig);
  }, [artifactId, initialConfig]);

  const losBlocked = useMemo(() => checkLosBlocked(config.params), [config.params]);

  const schematicMetrics = useMemo(() => {
    const p = config.params;
    const dist = Math.hypot(p.robotX - -4.5, p.baseStationHeight - 0.6, p.robotZ - -1.5);
    const fspl = 32.4 + 20 * Math.log10(Math.max(dist, 0.5)) + 20 * Math.log10(p.frequencyGhz);
    const obstacleLoss = losBlocked ? MATERIAL_LOSS_DB[p.obstacleMaterial] : 0;
    const totalLosLoss = Number((fspl + obstacleLoss).toFixed(1));
    const reflectedLoss = Number((fspl + 9.5).toFixed(1));
    const recommendedPath =
      losBlocked && reflectedLoss < totalLosLoss ? "侧墙反射径 (NLoS)" : "视距直射径 (LoS)";
    return { dist: dist.toFixed(1), totalLosLoss, reflectedLoss, recommendedPath };
  }, [config.params, losBlocked]);

  const selectedAnnotation =
    config.annotations.find((a) => a.objectKey === selectedKey) || config.annotations[0];

  // Try Three.js WebGL first; gracefully fall back to interactive 3D-projected Canvas2D if WebGL is disabled
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 680;
    const height = 380;

    // Pre-check WebGL availability silently to avoid noisy Three.js console errors when GPU WebGL is disabled
    const probeCanvas = document.createElement("canvas");
    const hasWebgl = Boolean(
      probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl")
    );
    if (!hasWebgl) {
      setRenderEngine("canvas2d");
      return;
    }

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      setRenderEngine("canvas2d");
      return;
    }

    setRenderEngine("webgl");
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0f172a");

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(7.5, 6.8, 9.2);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);
    canvasRef.current = renderer.domElement;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 1.4, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    dirLight.position.set(6, 12, 8);
    scene.add(dirLight);

    const grid = new THREE.GridHelper(14, 14, 0x334155, 0x1e293b);
    scene.add(grid);

    const sideWall = new THREE.Mesh(
      new THREE.BoxGeometry(13, 4.2, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, transparent: true, opacity: 0.45 })
    );
    sideWall.position.set(0, 2.1, -4.2);
    scene.add(sideWall);

    const p = config.params;
    const clickables: THREE.Object3D[] = [];

    // 1. Base Station
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.14, p.baseStationHeight, 16),
      new THREE.MeshStandardMaterial({ color: 0x64748b })
    );
    pole.position.set(-4.5, p.baseStationHeight / 2, -1.5);
    pole.userData = { objectKey: "base_station" };

    const antenna = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.65, 0.28),
      new THREE.MeshStandardMaterial({
        color: selectedKey === "base_station" ? 0x60a5fa : 0x2563eb,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.35,
      })
    );
    antenna.position.set(-4.5, p.baseStationHeight, -1.5);
    antenna.userData = { objectKey: "base_station" };
    scene.add(pole, antenna);
    clickables.push(pole, antenna);

    // 2. Robot
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.42, 0.72),
      new THREE.MeshStandardMaterial({ color: selectedKey === "robot" ? 0x34d399 : 0x059669 })
    );
    chassis.position.set(p.robotX, 0.35, p.robotZ);
    chassis.userData = { objectKey: "robot" };
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.45, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })
    );
    mast.position.set(p.robotX, 0.72, p.robotZ);
    mast.userData = { objectKey: "robot" };
    scene.add(chassis, mast);
    clickables.push(chassis, mast);

    // 3. Obstacle
    const obsColors = { concrete: 0x94a3b8, glass: 0x38bdf8, metal: 0xf59e0b };
    const obstacle = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 3.0, p.obstacleWidth),
      new THREE.MeshStandardMaterial({
        color: obsColors[p.obstacleMaterial],
        transparent: p.obstacleMaterial === "glass",
        opacity: p.obstacleMaterial === "glass" ? 0.45 : 0.92,
      })
    );
    obstacle.position.set(p.obstacleX, 1.5, 0);
    obstacle.userData = { objectKey: "obstacle" };
    scene.add(obstacle);
    clickables.push(obstacle);

    // 4. LoS Path
    const bsPos = new THREE.Vector3(-4.5, p.baseStationHeight, -1.5);
    const robotPos = new THREE.Vector3(p.robotX, 0.85, p.robotZ);
    const losTube = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.LineCurve3(bsPos, robotPos), 12, 0.045, 8, false),
      new THREE.MeshBasicMaterial({ color: losBlocked ? 0xf43f5e : 0x22c55e })
    );
    losTube.userData = { objectKey: "los_path" };
    scene.add(losTube);
    clickables.push(losTube);

    // 5. Reflected Path
    const reflectPoint = new THREE.Vector3(
      (-4.5 + p.robotX) / 2,
      Math.max(1.6, p.baseStationHeight * 0.65),
      -4.1
    );
    const seg1 = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.LineCurve3(bsPos, reflectPoint), 10, 0.035, 8, false),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    const seg2 = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.LineCurve3(reflectPoint, robotPos), 10, 0.035, 8, false),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    seg1.userData = { objectKey: "reflected_path" };
    seg2.userData = { objectKey: "reflected_path" };
    scene.add(seg1, seg2);
    clickables.push(seg1, seg2);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: MouseEvent) => {
      if (!renderer) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const key = hits[0].object.userData?.objectKey;
        if (key) setSelectedKey(key);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer?.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      renderer?.domElement.removeEventListener("pointerdown", onPointerDown);
      controls.dispose();
      renderer?.dispose();
    };
  }, [config.params, losBlocked, selectedKey]);

  // Interactive 3D-projected Canvas2D fallback when WebGL context is unavailable
  useEffect(() => {
    if (renderEngine !== "canvas2d") return;
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 680;
    const height = 380;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = "100%";
    canvas.style.height = "380px";
    container.innerHTML = "";
    container.appendChild(canvas);
    canvasRef.current = canvas;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const project = (x: number, y: number, z: number) => {
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const scale = (360 * zoom) / (15 + z2);
      return {
        sx: width / 2 + x1 * scale,
        sy: height * 0.62 - y2 * scale,
      };
    };

    const drawLine = (
      a: [number, number, number],
      b: [number, number, number],
      color: string,
      lw = 2,
      dashed = false
    ) => {
      const pa = project(...a);
      const pb = project(...b);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      if (dashed) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.stroke();
      ctx.restore();
    };

    // Background
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, width, height);

    // Floor grid
    for (let i = -6; i <= 6; i += 2) {
      drawLine([i, 0, -5], [i, 0, 5], "#1e293b", 1);
      drawLine([-6, 0, i], [6, 0, i], "#1e293b", 1);
    }

    // Reflector side wall
    const w1 = project(-6, 0, -4.2);
    const w2 = project(6, 0, -4.2);
    const w3 = project(6, 4.2, -4.2);
    const w4 = project(-6, 4.2, -4.2);
    ctx.fillStyle = "rgba(51, 65, 85, 0.35)";
    ctx.beginPath();
    ctx.moveTo(w1.sx, w1.sy);
    ctx.lineTo(w2.sx, w2.sy);
    ctx.lineTo(w3.sx, w3.sy);
    ctx.lineTo(w4.sx, w4.sy);
    ctx.closePath();
    ctx.fill();

    const p = config.params;
    const bsBase: [number, number, number] = [-4.5, 0, -1.5];
    const bsTop: [number, number, number] = [-4.5, p.baseStationHeight, -1.5];
    const robotTop: [number, number, number] = [p.robotX, 0.85, p.robotZ];
    const reflectPt: [number, number, number] = [
      (-4.5 + p.robotX) / 2,
      Math.max(1.6, p.baseStationHeight * 0.65),
      -4.1,
    ];

    // Obstacle box wireframe + fill
    const obsFill =
      p.obstacleMaterial === "concrete"
        ? "rgba(148,163,184,0.75)"
        : p.obstacleMaterial === "glass"
          ? "rgba(56,189,248,0.4)"
          : "rgba(245,158,11,0.8)";
    const halfW = p.obstacleWidth / 2;
    const ob1 = project(p.obstacleX, 0, -halfW);
    const ob2 = project(p.obstacleX, 0, halfW);
    const ob3 = project(p.obstacleX, 3.0, halfW);
    const ob4 = project(p.obstacleX, 3.0, -halfW);
    ctx.fillStyle = obsFill;
    ctx.strokeStyle = selectedKey === "obstacle" ? "#f8fafc" : "#cbd5e1";
    ctx.lineWidth = selectedKey === "obstacle" ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(ob1.sx, ob1.sy);
    ctx.lineTo(ob2.sx, ob2.sy);
    ctx.lineTo(ob3.sx, ob3.sy);
    ctx.lineTo(ob4.sx, ob4.sy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // LoS & Reflected paths
    drawLine(bsTop, robotTop, losBlocked ? "#f43f5e" : "#22c55e", 3, losBlocked);
    drawLine(bsTop, reflectPt, "#fbbf24", 2.2, false);
    drawLine(reflectPt, robotTop, "#fbbf24", 2.2, false);

    // Base station pole + node
    drawLine(bsBase, bsTop, "#94a3b8", 4);
    const pBs = project(...bsTop);
    ctx.fillStyle = selectedKey === "base_station" ? "#60a5fa" : "#2563eb";
    ctx.beginPath();
    ctx.arc(pBs.sx, pBs.sy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "11px sans-serif";
    ctx.fillText("基站 BS", pBs.sx - 20, pBs.sy - 14);

    // Robot node
    const pRob = project(...robotTop);
    ctx.fillStyle = selectedKey === "robot" ? "#34d399" : "#059669";
    ctx.fillRect(pRob.sx - 12, pRob.sy - 8, 24, 16);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText("机器人 UGV", pRob.sx - 26, pRob.sy - 14);

    // Drag to rotate + click hit test
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: MouseEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if (Math.hypot(mx - pBs.sx, my - pBs.sy) < 20) setSelectedKey("base_station");
      else if (Math.hypot(mx - pRob.sx, my - pRob.sy) < 22) setSelectedKey("robot");
      else if (Math.hypot(mx - (ob1.sx + ob3.sx) / 2, my - (ob1.sy + ob3.sy) / 2) < 35)
        setSelectedKey("obstacle");
    };
    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      setYaw((y) => y + dx * 0.008);
      setPitch((pt) => Math.max(0.1, Math.min(1.2, pt + dy * 0.006)));
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => Math.max(0.6, Math.min(1.8, z - e.deltaY * 0.001)));
    };

    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [renderEngine, config.params, losBlocked, selectedKey, yaw, pitch, zoom]);

  const updateParam = <K extends keyof Scene3DConfig["params"]>(
    key: K,
    val: Scene3DConfig["params"][K]
  ) => {
    setConfig((prev) => ({
      ...prev,
      params: { ...prev.params, [key]: val },
    }));
    setSaveMessage(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSave(config);
      setSaveMessage("已持久化保存至 SQLite，刷新或重开后保持当前参数。");
    } catch (e: unknown) {
      setSaveMessage(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `zhiyu-3d-schematic-${artifactId}.png`;
    a.click();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <span className="font-semibold">示意图声明（非实测仿真）：</span>
          {config.disclaimer}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-2">
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
            <div ref={containerRef} className="h-[380px] w-full cursor-grab active:cursor-grabbing" />
            <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded bg-slate-900/80 px-2 py-1 text-slate-200">
                拖拽旋转 · 滚轮缩放 · 点击物体查看依据
              </span>
              <span
                className={`rounded px-2 py-1 font-medium ${
                  losBlocked ? "bg-rose-600/90 text-white" : "bg-emerald-600/90 text-white"
                }`}
              >
                {losBlocked ? "视距路径受阻 (NLoS)" : "视距路径畅通 (LoS)"}
              </span>
              {renderEngine === "canvas2d" && (
                <span className="rounded bg-blue-600/90 px-2 py-1 text-white">
                  已启用交互式 3D 投影兼容模式（当前浏览器无 WebGL）
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-800">图例：</span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> 毫米波基站 (BS)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" /> 移动机器人 (UGV)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-400" /> 障碍物（墙/玻璃/机柜）
            </span>
            <span className="inline-flex items-center gap-1">
              <span className={`h-1.5 w-4 rounded ${losBlocked ? "bg-rose-500" : "bg-emerald-500"}`} />
              视距直射径 (LoS)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-4 rounded bg-amber-400" /> 侧墙反射径 (NLoS)
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
            <div>
              <div className="text-slate-500">几何直线距离</div>
              <div className="mt-0.5 font-semibold text-slate-900">{schematicMetrics.dist} m</div>
            </div>
            <div>
              <div className="text-slate-500">直射 / 反射示意损耗</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {schematicMetrics.totalLosLoss} dB / {schematicMetrics.reflectedLoss} dB
              </div>
            </div>
            <div>
              <div className="text-slate-500">概念建议链路</div>
              <div className="mt-0.5 font-semibold text-blue-700">
                {schematicMetrics.recommendedPath}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">结构化参数调节</h4>
            <button
              type="button"
              onClick={() => setConfig(initialConfig)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <label className="block">
              <div className="mb-1 flex justify-between text-slate-600">
                <span>基站高度</span>
                <span className="font-mono">{config.params.baseStationHeight.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={1.5}
                max={7.5}
                step={0.1}
                value={config.params.baseStationHeight}
                onChange={(e) => updateParam("baseStationHeight", Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-slate-600">
                <span>机器人 X 坐标</span>
                <span className="font-mono">{config.params.robotX.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={-3}
                max={5.5}
                step={0.2}
                value={config.params.robotX}
                onChange={(e) => updateParam("robotX", Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-slate-600">
                <span>机器人 Z 坐标</span>
                <span className="font-mono">{config.params.robotZ.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={-3.5}
                max={4}
                step={0.2}
                value={config.params.robotZ}
                onChange={(e) => updateParam("robotZ", Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-slate-600">
                <span>障碍物宽度</span>
                <span className="font-mono">{config.params.obstacleWidth.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={3.8}
                step={0.2}
                value={config.params.obstacleWidth}
                onChange={(e) => updateParam("obstacleWidth", Number(e.target.value))}
                className="w-full accent-amber-600"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-slate-600">障碍物材质</span>
                <select
                  value={config.params.obstacleMaterial}
                  onChange={(e) =>
                    updateParam(
                      "obstacleMaterial",
                      e.target.value as Scene3DConfig["params"]["obstacleMaterial"]
                    )
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="concrete">混凝土墙</option>
                  <option value="glass">玻璃隔断</option>
                  <option value="metal">金属机柜</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-slate-600">示意频段 (GHz)</span>
                <select
                  value={config.params.frequencyGhz}
                  onChange={(e) => updateParam("frequencyGhz", Number(e.target.value))}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value={2.4}>2.4 GHz</option>
                  <option value={5.8}>5.8 GHz</option>
                  <option value={28}>28 GHz (毫米波)</option>
                  <option value={60}>60 GHz</option>
                </select>
              </label>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "保存中..." : "保存场景"}
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Camera className="h-3.5 w-3.5" />
              导出配图
            </button>
          </div>
          {saveMessage && <p className="text-[11px] text-emerald-700">{saveMessage}</p>}
        </div>
      </div>

      {/* Selected Object Explanation & Evidence */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {config.annotations.map((ann) => (
            <button
              key={ann.objectKey}
              type="button"
              onClick={() => setSelectedKey(ann.objectKey)}
              className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                selectedKey === ann.objectKey
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {ann.title}
            </button>
          ))}
        </div>
        {selectedAnnotation && (
          <div className="mt-2 space-y-1 text-xs">
            <div className="font-semibold text-slate-900">{selectedAnnotation.title}</div>
            <p className="text-slate-600 leading-relaxed">{selectedAnnotation.explanation}</p>
            <div className="text-[11px] text-blue-700">依据来源：{selectedAnnotation.evidenceRef}</div>
          </div>
        )}
      </div>
    </div>
  );
}
