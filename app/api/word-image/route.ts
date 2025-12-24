import { NextResponse } from "next/server";

import type { RowDataPacket } from "mysql2";

import { getMysqlPool } from "@/app/lib/mysql";
import { generateJimengIllustration } from "@/app/lib/jimeng";

export const runtime = "nodejs";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

function getString(obj: Record<string, unknown>, key: string): string {
  const v = obj[key];
  return typeof v === "string" ? v : "";
}

function stripMarkers(text: string): string {
  return text.replace(/\[\[([^\]]+)\]\]/g, (_m, g1) => String(g1 ?? ""));
}

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => null);
    const body = asRecord(raw);
    if (!body) {
      return NextResponse.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 });
    }

    const word = getString(body, "word").trim().toLowerCase();
    const story = getString(body, "story");

    if (!word) {
      return NextResponse.json({ ok: false, code: "MISSING_WORD" }, { status: 400 });
    }

    const pool = getMysqlPool();
    const [rows] = await pool.execute<
      Array<RowDataPacket & { spelling: string; meaning: string }>
    >("SELECT spelling, meaning FROM vocabulary WHERE spelling = ? LIMIT 1", [word]);

    const row = rows[0];
    if (!row) {
      return NextResponse.json({ ok: false, code: "NOT_FOUND" }, { status: 404 });
    }

    const rawMeaning = String(row.meaning ?? "").trim();
    let meaning = rawMeaning;
    if (rawMeaning.startsWith("{") && rawMeaning.endsWith("}")) {
      try {
        const obj = JSON.parse(rawMeaning) as { meaning?: unknown };
        if (typeof obj.meaning === "string" && obj.meaning.trim()) {
          meaning = obj.meaning.trim();
        }
      } catch {
        // keep fallback
      }
    }

    const storySnippet = stripMarkers(story).slice(0, 900);

    // 目标：在“故事语境”里做一张带情景的词义图。
    // 注意：文生图对“准确渲染文字”不一定稳定，但按你的需求尽量引导。
    const prompt =
      "请生成一张用于英语学习的情境插画海报。" +
      "画面要有与故事相关的情景（人物/环境/动作都可以），画面需要对该单词有解释力（通过看如能猜出来单词的意思），并在画面中清晰展示两行文字，：" +
      `\n1) 英文单词：${String(row.spelling ?? "").trim()}` +
      `\n2) 中文释义：${meaning}` +
      "\n风格：构图干净、光线柔和、色彩高级。" +
      "\n要求：除上述两行外，不要出现多余文字；不要出现水印或 Logo。" +
      (storySnippet ? `\n故事语境：${storySnippet}` : "");
    console.log("Generating image with prompt:", prompt);
    const img = await generateJimengIllustration(prompt, {
      width: 1024,
      height: 1024,
      deadlineMs: Number(process.env.JIMENG_DEADLINE_MS ?? "60000"),
    });

    const imageUrl = img.kind === "url" ? img.url : img.dataUrl;

    return NextResponse.json({ ok: true, word: String(row.spelling ?? "").trim(), meaning, imageUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("/api/word-image failed:", err);

    const isTimeout =
      message.toLowerCase().includes("timeout") ||
      message.toLowerCase().includes("timed out") ||
      message.toLowerCase().includes("aborted") ||
      message.toLowerCase().includes("abort") ||
      message.toLowerCase().includes("Jimeng timeout".toLowerCase());

    if (message.toLowerCase().includes("missing jimeng credentials")) {
      return NextResponse.json(
        {
          ok: false,
          code: "NO_JIMENG_KEY",
          message: "未配置 JIMENG_ACCESS_KEY_ID / JIMENG_SECRET_ACCESS_KEY，请在 .env.local 设置后重启 pnpm dev。",
        },
        { status: 500 },
      );
    }

    if (isTimeout) {
      return NextResponse.json(
        { ok: false, code: "TIMEOUT", message: "图片生成超时，请重试。" },
        { status: 504 },
      );
    }

    return NextResponse.json({ ok: false, code: "ERROR", message }, { status: 500 });
  }
}
