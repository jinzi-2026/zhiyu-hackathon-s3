import { spawn } from "node:child_process";
import fs from "node:fs";
import { NextResponse } from "next/server";
import { getCurrentUserId, logAudit } from "@/lib/security";
import { getZhihuCliPath } from "@/lib/zhihu-cli";

/**
 * Allows the user to paste their Zhihu Access Secret directly in the web UI.
 * Passes the secret strictly via stdin to `zhihu-cli auth set --secret-stdin`
 * (NEVER logs, prints, or returns the secret).
 */
export async function POST(request: Request) {
  const userId = await getCurrentUserId(request);
  const body = (await request.json()) as { secret?: string };
  const secret = body.secret?.trim() || "";

  if (!secret || secret.length < 8) {
    return NextResponse.json({ error: "请输入有效的知乎 Access Secret" }, { status: 400 });
  }

  const cliPath = getZhihuCliPath();
  if (!fs.existsSync(cliPath)) {
    return NextResponse.json(
      { error: `本机未找到 zhihu-cli 可执行文件（${cliPath}）` },
      { status: 400 }
    );
  }

  try {
    const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>(
      (resolve, reject) => {
        const child = spawn(cliPath, ["auth", "set", "--secret-stdin"], {
          windowsHide: true,
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => {
          stdout += String(d);
        });
        child.stderr.on("data", (d) => {
          stderr += String(d);
        });
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, stdout, stderr }));
        child.stdin.write(`${secret}\n`);
        child.stdin.end();
      }
    );

    if (result.code !== 0) {
      logAudit({
        actorUserId: userId,
        action: "zhihu_cli_secret_set",
        targetType: "zhihu_cli",
        allowed: false,
        detail: "通过页面配置知乎 Access Secret 失败（已隐藏密钥内容）",
      });
      return NextResponse.json(
        { error: result.stderr.trim() || result.stdout.trim() || "写入知乎 Key 失败，请核对密钥格式" },
        { status: 400 }
      );
    }

    logAudit({
      actorUserId: userId,
      action: "zhihu_cli_secret_set",
      targetType: "zhihu_cli",
      allowed: true,
      detail: "已通过安全标准输入写入本机知乎 CLI Keychain（密钥未落盘至源码或日志）",
    });

    return NextResponse.json({
      ok: true,
      message: "知乎 CLI Access Secret 已安全写入本机 Keychain，现在可以直接同步你的知乎文章、收藏与问题！",
    });
  } catch (e: unknown) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "调用 zhihu-cli 失败" },
      { status: 500 }
    );
  }
}
