import { NextResponse } from "next/server";
import { recordMistakeWordsMysql } from "@/app/data/user-learning-stats-mysql";

export const runtime = "nodejs";

function isValidUsername(username: unknown): username is string {
  return (
    typeof username === "string" &&
    username.length >= 1 &&
    username.length <= 20 &&
    /^[a-zA-Z0-9_-]+$/.test(username)
  );
}

function isValidWords(words: unknown): words is string[] {
  return (
    Array.isArray(words) &&
    words.length <= 200 &&
    words.every((w) => typeof w === "string" && w.length > 0 && w.length <= 64)
  );
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as unknown;
  const username = (body as { username?: unknown } | null)?.username;
  const words = (body as { words?: unknown } | null)?.words;

  if (!isValidUsername(username) || !isValidWords(words)) {
    return NextResponse.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 });
  }

  const result = await recordMistakeWordsMysql(username, words);
  if (result === "not_found") {
    return NextResponse.json({ ok: false, code: "NOT_FOUND" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, result });
}
