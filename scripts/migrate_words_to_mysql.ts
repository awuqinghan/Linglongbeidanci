import dotenv from "dotenv";
import mysql from "mysql2/promise";

import { WORDS, type WordCard } from "../app/data/words";

// One-time (and re-runnable) migration: app/data/words.ts -> MySQL vocabulary table
// Uses UPSERT on `uk_spelling`.

dotenv.config({ path: ".env.local" });

function getEnv(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  if (v === undefined || v === null) return fallback;
  const trimmed = String(v).trim();
  return trimmed.length ? trimmed : fallback;
}

function parseBool(v: string | undefined): boolean {
  if (!v) return false;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

function maskHost(host: string): string {
  const parts = host.split(".");
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.***.***`;
  return host;
}

function normalizeSpelling(spelling: string): string {
  return spelling.trim();
}

function buildMeaningField(w: WordCard): string {
  // `meaning` column supports JSON or text; store JSON for forward-compat.
  return JSON.stringify({ pos: w.pos, meaning: w.meaning }, null, 0);
}

function buildTagsField(w: WordCard): string {
  // Your schema uses comma-separated tags.
  // Minimal: store pos as a tag (e.g. "v.")
  return (w.pos ?? "").trim();
}

async function main() {
  const host = getEnv("DB_HOST") ?? "127.0.0.1";
  const port = Number(getEnv("DB_PORT") ?? "3306");
  const user = getEnv("DB_USER") ?? "root";
  const password = getEnv("DB_PASSWORD");
  const database = getEnv("DB_NAME") ?? "";
  const ssl = parseBool(getEnv("DB_SSL"));

  if (!database) throw new Error("Missing DB_NAME");
  if (!password) {
    throw new Error(
      "Missing DB_PASSWORD. Ensure .env.local contains DB_PASSWORD (and DB_HOST/DB_PORT/DB_USER/DB_NAME).",
    );
  }

  const dryRun = parseBool(getEnv("DRY_RUN"));

  console.log("Connecting to MySQL...", {
    host: maskHost(host),
    port,
    user,
    database,
    ssl,
    dryRun,
  });

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    charset: "utf8mb4",
    ssl: ssl ? { rejectUnauthorized: false } : undefined,
  });

  try {
    const unique = new Map<string, WordCard>();
    for (const w of WORDS) {
      const spelling = normalizeSpelling(w.word);
      if (!spelling) continue;
      if (!unique.has(spelling)) unique.set(spelling, w);
    }

    console.log(`Loaded ${WORDS.length} words, unique=${unique.size}`);

    const upsertSql =
      "INSERT INTO vocabulary (spelling, meaning, sentence, sentence_trans, phonetic, tags, difficulty) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?) " +
      "ON DUPLICATE KEY UPDATE " +
      "meaning = VALUES(meaning), " +
      "sentence = VALUES(sentence), " +
      "sentence_trans = VALUES(sentence_trans), " +
      "phonetic = VALUES(phonetic), " +
      "tags = VALUES(tags), " +
      "difficulty = VALUES(difficulty)";

    let inserted = 0;
    let updated = 0;
    let unchanged = 0;
    let bad = 0;

    for (const [spelling, w] of unique) {
      const meaning = buildMeaningField(w);
      const sentence = (w.example ?? "").trim();
      const sentenceTrans = (w.exampleZh ?? "").trim();
      const phonetic = (w.phonetic ?? "").trim();
      const tags = buildTagsField(w);
      const difficulty = 0;

      if (!spelling || !meaning) {
        bad += 1;
        continue;
      }

      if (dryRun) continue;

      const [res] = await connection.execute<mysql.ResultSetHeader>(upsertSql, [
        spelling,
        meaning,
        sentence,
        sentenceTrans,
        phonetic,
        tags,
        difficulty,
      ]);

      // MySQL upsert affectedRows: 1 = insert, 2 = update, 0 = no-op (rare)
      if (res.affectedRows === 1) inserted += 1;
      else if (res.affectedRows === 2) updated += 1;
      else unchanged += 1;
    }

    console.log({ inserted, updated, unchanged, bad, dryRun });
    console.log("Done.");
  } finally {
    await connection.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
