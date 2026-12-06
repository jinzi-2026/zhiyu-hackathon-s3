import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const FFMPEG_PATH = "ffmpeg";
const HD_ASSETS = "C:\\Users\\zxy1117\\.gemini\\antigravity\\skills\\huashu-design\\assets";

const HTML_FILE = path.resolve("d:\\知乎黑客松\\submission\\知遇_huashu_video.html");
const SILENT_MP4 = path.resolve("d:\\知乎黑客松\\submission\\.zhiyu_silent.mp4");
const FINAL_MP4 = path.resolve("d:\\知乎黑客松\\submission\\知遇_S3宣传演示视频.mp4");

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const DURATION = 28;
const TOTAL_FRAMES = FPS * DURATION;
const PORT = 9229;

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForTarget(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) return page;
      }
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error("Timed out waiting for Edge CDP target");
}

function createCdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();

    ws.addEventListener("open", () => {
      resolve({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = nextId++;
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          ws.close();
        },
      });
    });

    ws.addEventListener("message", (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });

    ws.addEventListener("error", reject);
  });
}

async function main() {
  const userDataDir = path.join(os.tmpdir(), `edge-huashu-${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  console.log(`▸ Launching headless Edge CDP on port ${PORT}...`);
  const edge = spawn(
    EDGE_PATH,
    [
      "--headless=new",
      "--disable-gpu",
      `--remote-debugging-port=${PORT}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      `--user-data-dir=${userDataDir}`,
      "--allow-file-access-from-files",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  try {
    const target = await waitForTarget(PORT);
    const cdp = await createCdpClient(target.webSocketDebuggerUrl);

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "window.__recording = true; window.__seekRender = true;",
    });

    const fileUrl = pathToFileURL(HTML_FILE).href;
    console.log(`▸ Navigating to ${fileUrl}...`);
    await cdp.send("Page.navigate", { url: fileUrl });
    await sleep(1200);

    // Wait for images & __seek
    await cdp.send("Runtime.evaluate", {
      expression: `new Promise(res => {
        const check = () => {
          const imgs = Array.from(document.images);
          if (window.__ready && typeof window.__seek === 'function' && imgs.every(i => i.complete)) res(true);
          else setTimeout(check, 100);
        };
        check();
      })`,
      awaitPromise: true,
    });

    console.log(`▸ Piping ${TOTAL_FRAMES} deterministic frames (${FPS}fps, ${DURATION}s) into FFmpeg...`);
    const ff = spawn(
      FFMPEG_PATH,
      [
        "-y",
        "-f", "image2pipe",
        "-vcodec", "png",
        "-framerate", String(FPS),
        "-i", "-",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        SILENT_MP4,
      ],
      { stdio: ["pipe", "inherit", "inherit"] }
    );

    const ffDone = new Promise((resolve, reject) => {
      ff.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    });

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = (f / FPS).toFixed(4);
      await cdp.send("Runtime.evaluate", {
        expression: `window.__seek(${t}); true;`,
      });
      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "png",
        clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
      });
      const buf = Buffer.from(data, "base64");
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once("drain", r));
      }
      if (f % 150 === 0 || f === TOTAL_FRAMES - 1) {
        console.log(`  rendered frame ${f + 1}/${TOTAL_FRAMES} (${Math.round(((f + 1) / TOTAL_FRAMES) * 100)}%)`);
      }
    }

    ff.stdin.end();
    await ffDone;
    cdp.close();

    // Mix huashu-design BGM + 5 timed SFX cues!
    console.log("▸ Mixing huashu-design BGM + 5 SFX cues...");
    const bgm = path.join(HD_ASSETS, "bgm-tech.mp3");
    const sfx1 = path.join(HD_ASSETS, "sfx", "impact", "logo-reveal-v2.mp3");
    const sfx2 = path.join(HD_ASSETS, "sfx", "transition", "whoosh-fast.mp3");
    const sfx3 = path.join(HD_ASSETS, "sfx", "magic", "sparkle.mp3");
    const sfx4 = path.join(HD_ASSETS, "sfx", "container", "card-flip.mp3");
    const sfx5 = path.join(HD_ASSETS, "sfx", "impact", "brand-stamp.mp3");

    const filterComplex = [
      `[1:a]aloop=loop=-1:size=2e+09,atrim=0:${DURATION},volume=0.26,afade=t=in:st=0:d=1.2,afade=t=out:st=${DURATION - 2.2}:d=2.2[bgm]`,
      `[2:a]adelay=200|200,volume=0.85[s1]`,
      `[3:a]adelay=4500|4500,volume=0.75[s2]`,
      `[4:a]adelay=10500|10500,volume=0.85[s3]`,
      `[5:a]adelay=16500|16500,volume=0.85[s4]`,
      `[6:a]adelay=22500|22500,volume=0.90[s5]`,
      `[bgm][s1][s2][s3][s4][s5]amix=inputs=6:duration=first:normalize=0[aout]`,
    ].join(";");

    await new Promise((resolve, reject) => {
      const mix = spawn(
        FFMPEG_PATH,
        [
          "-y",
          "-i", SILENT_MP4,
          "-i", bgm,
          "-i", sfx1,
          "-i", sfx2,
          "-i", sfx3,
          "-i", sfx4,
          "-i", sfx5,
          "-filter_complex", filterComplex,
          "-map", "0:v:0",
          "-map", "[aout]",
          "-c:v", "copy",
          "-c:a", "aac",
          "-b:a", "192k",
          "-shortest",
          "-movflags", "+faststart",
          FINAL_MP4,
        ],
        { stdio: "inherit" }
      );
      mix.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`audio mix exited ${code}`))));
    });

    fs.rmSync(SILENT_MP4, { force: true });
    const stat = fs.statSync(FINAL_MP4);
    console.log(`✓ Final video ready: ${FINAL_MP4} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
  } finally {
    edge.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
