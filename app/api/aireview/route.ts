import { NextResponse } from "next/server";
import OpenAI from "openai";

import { markReviewWordsShownMysql, pickReviewWordsMysql } from "@/app/data/user-learning-stats-mysql";

export const runtime = "nodejs";

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

function asString(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v : "";
}

async function fileToDataUrl(file: File): Promise<string> {
  const buf = Buffer.from(await file.arrayBuffer());
  const base64 = buf.toString("base64");
  const type = file.type || "application/octet-stream";
  return `data:${type};base64,${base64}`;
}

export async function POST(req: Request) {
  try {
    const form = await req.formData().catch(() => null);
    if (!form) {
      return NextResponse.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 });
    }

    const username = asString(form.get("username"));
    const decodedUsername = username ? decodeURIComponent(username) : "";
    const text = asString(form.get("text")).trim();
    const images = form
      .getAll("images")
      .filter((v): v is File => v instanceof File)
      .slice(0, 3);

    if (!text && images.length === 0) {
      return NextResponse.json({ ok: false, code: "EMPTY" }, { status: 400 });
    }

    const apiKey = requireEnv("OPENAI_API_KEY");
    const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

    // Avoid hanging requests in dev; treat slow network/API as a timeout with a clearer error.
    const timeoutMs = Number(process.env.OPENAI_TIMEOUT_MS ?? "25000");
    const client = new OpenAI({ apiKey, timeout: timeoutMs, maxRetries: 0 });

    const imageUrls = await Promise.all(images.map(fileToDataUrl));

    const words = decodedUsername ? await pickReviewWordsMysql(decodedUsername) : [];

    const instructions =
      "请根据用户上传的图片、用户的提示词，以及这些单词，给用户生成一个英文故事或英文新闻稿。" +
      "\n\n要求：" +
      "\n- 请务必在正文中原样使用这些单词（拼写必须一致；大小写可不同；不要做词形变化）。" +
      "\n- 当你使用这些单词时，请用 [[word]] 包裹，例如：[[imply]]。" +
      "\n- 尽量把每个单词都用到至少 1 次，并尽量自然地融入语境。" +
      "\n- 难度应该以高考英语水平为准，可适当（但尽可能不）出现超纲词汇。" +
      "\n- 内容要连贯、有画面感，可适当分段。" +
      (words.length
        ? `\n\n需要尽量用到的单词：\n${words.map((w) => `- ${w}`).join("\n")}`
        : "\n\n需要尽量用到的单词：\n- （暂无）");

    const inputText =
      (text ? `用户主题：${text}\n\n` : "") +
      (decodedUsername ? `用户名：${decodedUsername}` : "");

    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs + 1000);

    const result = await client.responses.create(
      {
        model,
        instructions,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: inputText },
              ...imageUrls.map((url) => ({
                type: "input_image" as const,
                image_url: url,
                detail: "auto" as const,
              })),
            ],
          },
        ],
      },
      { signal: controller.signal },
    );

    clearTimeout(t);

    if (decodedUsername && words.length > 0) {
      await markReviewWordsShownMysql(decodedUsername, words);
    }

    return NextResponse.json({ ok: true, text: result.output_text, words });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";

    console.error("/api/aireview failed:", err);

    const isTimeout =
      message.toLowerCase().includes("timed out") ||
      message.toLowerCase().includes("timeout") ||
      message.toLowerCase().includes("aborted") ||
      message.toLowerCase().includes("abort");

    if (message.includes("OPENAI_API_KEY")) {
      return NextResponse.json(
        {
          ok: false,
          code: "NO_API_KEY",
          message: "未配置 OPENAI_API_KEY，请在 .env.local 里设置后重启 pnpm dev。",
        },
        { status: 500 },
      );
    }

    if (isTimeout) {
      return NextResponse.json(
        {
          ok: false,
          code: "TIMEOUT",
          message: "AI 请求超时（可能是网络较慢或 OpenAI 响应较慢），请重试。",
        },
        { status: 504 },
      );
    }

    return NextResponse.json({ ok: false, code: "ERROR", message }, { status: 500 });
  }
}
