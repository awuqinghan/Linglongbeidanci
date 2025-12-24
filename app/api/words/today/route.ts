import "server-only";

import type { RowDataPacket } from "mysql2";
import { NextResponse } from "next/server";

import type { WordCard } from "@/app/data/words";
import { getMysqlPool } from "@/app/lib/mysql";

export const runtime = "nodejs";

function parseCount(url: string): number {
  try {
    const u = new URL(url);
    const raw = u.searchParams.get("count");
    const n = raw ? Number(raw) : 10;
    if (!Number.isFinite(n)) return 10;
    return Math.max(1, Math.min(50, Math.floor(n)));
  } catch {
    return 10;
  }
}

function parseMeaningField(raw: string): { pos: string; meaning: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { pos: "", meaning: "" };

  // Stored by our migration as JSON: { pos, meaning }
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const obj = JSON.parse(trimmed) as { pos?: unknown; meaning?: unknown };
      const pos = typeof obj.pos === "string" ? obj.pos : "";
      const meaning = typeof obj.meaning === "string" ? obj.meaning : "";
      if (pos || meaning) return { pos, meaning };
    } catch {
      // fall through
    }
  }

  // Fallback: treat as plain text
  return { pos: "", meaning: trimmed };
}

export async function GET(req: Request) {
  const count = parseCount(req.url);
  const pool = getMysqlPool();

  const [rows] = await pool.execute<
    Array<
      RowDataPacket & {
        spelling: string;
        meaning: string;
        sentence: string;
        sentence_trans: string;
        phonetic: string;
        tags: string;
      }
    >
  >(
    "SELECT spelling, meaning, sentence, sentence_trans, phonetic, tags FROM vocabulary ORDER BY RAND() LIMIT ?",
    [count],
  );

  const deck: WordCard[] = rows.map((r) => {
    const parsed = parseMeaningField(r.meaning);

    // If meaning JSON doesn't provide pos, use tags as a minimal fallback.
    const pos = parsed.pos || (r.tags ?? "").trim();

    return {
      word: String(r.spelling ?? "").trim(),
      pos,
      meaning: parsed.meaning,
      example: (r.sentence ?? "").trim() || undefined,
      exampleZh: (r.sentence_trans ?? "").trim() || undefined,
      phonetic: (r.phonetic ?? "").trim() || undefined,
    };
  });

  return NextResponse.json({ ok: true, deck });
}
