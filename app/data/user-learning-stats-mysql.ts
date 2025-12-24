import "server-only";

import type { RowDataPacket, ResultSetHeader } from "mysql2";

import { getMysqlPool } from "@/app/lib/mysql";

export type ReviewPickOptions = {
  targetMin?: number;
  targetMax?: number;
};

function normalizeWord(w: string): string {
  return w.trim().toLowerCase();
}

function pickRandomInt(min: number, max: number): number {
  const a = Math.floor(min);
  const b = Math.floor(max);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

export async function getUserIdByUsername(username: string): Promise<number | null> {
  const pool = getMysqlPool();
  const [rows] = await pool.execute<
    Array<RowDataPacket & { user_id: number }>
  >("SELECT user_id FROM users WHERE username = ? ORDER BY user_id DESC LIMIT 1", [username]);

  const row = rows[0];
  return row ? Number(row.user_id) : null;
}

async function getWordIdsBySpellings(words: string[]): Promise<Map<string, number>> {
  const normalized = Array.from(
    new Set(words.map(normalizeWord).filter((w) => w.length > 0).slice(0, 200)),
  );
  const map = new Map<string, number>();
  if (normalized.length === 0) return map;

  const pool = getMysqlPool();

  // Use a dynamic IN list. Kept <=200 by cap above.
  const placeholders = normalized.map(() => "?").join(",");
  const sql = `SELECT word_id, spelling FROM vocabulary WHERE spelling IN (${placeholders})`;
  const [rows] = await pool.execute<
    Array<RowDataPacket & { word_id: number; spelling: string }>
  >(sql, normalized);

  for (const r of rows) {
    const spelling = normalizeWord(String(r.spelling ?? ""));
    if (!spelling) continue;
    map.set(spelling, Number(r.word_id));
  }

  return map;
}

export async function recordMistakeWordsMysql(
  username: string,
  wrongWords: string[],
): Promise<"recorded" | "not_found" | "noop"> {
  const userId = await getUserIdByUsername(username);
  if (!userId) return "not_found";

  const normalized = Array.from(
    new Set(wrongWords.map(normalizeWord).filter((w) => w.length > 0).slice(0, 200)),
  );
  if (normalized.length === 0) return "noop";

  const wordIdMap = await getWordIdsBySpellings(normalized);
  const pool = getMysqlPool();

  let touched = 0;

  // Upsert per word. (Counts are small: quiz deck is ~10.)
  for (const w of normalized) {
    const wordId = wordIdMap.get(w);
    if (!wordId) continue;

    await pool.execute<ResultSetHeader>(
      "INSERT INTO user_learning_stats (user_id, word_id, error_count, review_count, proficiency, last_review_at, next_review_at) " +
        "VALUES (?, ?, 1, 0, 0.0000, NOW(), NOW()) " +
        "ON DUPLICATE KEY UPDATE error_count = error_count + 1, next_review_at = NOW()",
      [userId, wordId],
    );
    touched += 1;
  }

  return touched > 0 ? "recorded" : "noop";
}

async function ensureUserStatsRows(
  userId: number,
  wordIds: Array<{ wordId: number }>,
): Promise<void> {
  if (wordIds.length === 0) return;
  const pool = getMysqlPool();

  // Insert missing rows in bulk (ignore duplicates).
  const valuesSql = wordIds.map(() => "(?, ?, 0, 0, 0.0000, NOW(), NOW())").join(",");
  const params: Array<number> = [];
  for (const w of wordIds) {
    params.push(userId, w.wordId);
  }

  await pool.execute<ResultSetHeader>(
    "INSERT IGNORE INTO user_learning_stats (user_id, word_id, error_count, review_count, proficiency, last_review_at, next_review_at) VALUES " +
      valuesSql,
    params,
  );
}

export async function pickReviewWordsMysql(
  username: string,
  opts?: ReviewPickOptions,
): Promise<string[]> {
  const userId = await getUserIdByUsername(username);
  if (!userId) return [];

  const targetMin = Math.max(1, Math.floor(opts?.targetMin ?? 5));
  const targetMax = Math.max(targetMin, Math.floor(opts?.targetMax ?? 10));
  const targetTotal = pickRandomInt(targetMin, targetMax);

  const pool = getMysqlPool();

  // 1) Due first: next_review_at <= now
  const [dueRows] = await pool.execute<
    Array<RowDataPacket & { spelling: string; word_id: number }>
  >(
    "SELECT v.spelling, u.word_id FROM user_learning_stats u " +
      "JOIN vocabulary v ON v.word_id = u.word_id " +
      "WHERE u.user_id = ? AND u.next_review_at <= NOW() " +
      "ORDER BY u.next_review_at ASC " +
      "LIMIT ?",
    [userId, targetTotal],
  );

  const picked: string[] = [];
  const used = new Set<string>();
  for (const r of dueRows) {
    const w = normalizeWord(String(r.spelling ?? ""));
    if (!w || used.has(w)) continue;
    used.add(w);
    picked.push(w);
  }

  if (picked.length < targetTotal) {
    const remaining = targetTotal - picked.length;

    // 2) Filler from existing history, biased by error_count.
    const [fillerRows] = await pool.execute<
      Array<RowDataPacket & { spelling: string }>
    >(
      "SELECT v.spelling FROM user_learning_stats u " +
        "JOIN vocabulary v ON v.word_id = u.word_id " +
        "WHERE u.user_id = ? AND u.word_id NOT IN (" +
        "  SELECT word_id FROM user_learning_stats WHERE user_id = ? AND next_review_at <= NOW()" +
        ") " +
        "ORDER BY u.error_count DESC, u.next_review_at ASC " +
        "LIMIT ?",
      [userId, userId, remaining * 3],
    );

    for (const r of fillerRows) {
      if (picked.length >= targetTotal) break;
      const w = normalizeWord(String(r.spelling ?? ""));
      if (!w || used.has(w)) continue;
      used.add(w);
      picked.push(w);
    }

    // 3) Still not enough: pull fresh words from vocabulary.
    if (picked.length < targetTotal) {
      const remaining2 = targetTotal - picked.length;
      const [newRows] = await pool.execute<
        Array<RowDataPacket & { word_id: number; spelling: string }>
      >(
        "SELECT word_id, spelling FROM vocabulary ORDER BY RAND() LIMIT ?",
        [remaining2],
      );

      const toEnsure: Array<{ wordId: number }> = [];
      for (const r of newRows) {
        if (picked.length >= targetTotal) break;
        const w = normalizeWord(String(r.spelling ?? ""));
        if (!w || used.has(w)) continue;
        used.add(w);
        picked.push(w);
        toEnsure.push({ wordId: Number(r.word_id) });
      }

      // Create user_learning_stats rows so next step can update counters.
      await ensureUserStatsRows(userId, toEnsure);
    }
  }

  return picked;
}

export async function markReviewWordsShownMysql(
  username: string,
  wordsUsed: string[],
): Promise<"updated" | "not_found" | "noop"> {
  const userId = await getUserIdByUsername(username);
  if (!userId) return "not_found";

  const normalized = Array.from(
    new Set(wordsUsed.map(normalizeWord).filter((w) => w.length > 0).slice(0, 200)),
  );
  if (normalized.length === 0) return "noop";

  const wordIdMap = await getWordIdsBySpellings(normalized);
  const pool = getMysqlPool();

  let touched = 0;

  for (const w of normalized) {
    const wordId = wordIdMap.get(w);
    if (!wordId) continue;

    // Ensure row exists then update. (Keeps logic simple.)
    await pool.execute<ResultSetHeader>(
      "INSERT IGNORE INTO user_learning_stats (user_id, word_id, error_count, review_count, proficiency, last_review_at, next_review_at) " +
        "VALUES (?, ?, 0, 0, 0.0000, NOW(), NOW())",
      [userId, wordId],
    );

    await pool.execute<ResultSetHeader>(
      "UPDATE user_learning_stats " +
        "SET review_count = review_count + 1, " +
        "last_review_at = NOW(), " +
        "next_review_at = CASE " +
        "  WHEN review_count + 1 < 21 THEN DATE_ADD(NOW(), INTERVAL 1 DAY) " +
        "  ELSE DATE_ADD(NOW(), INTERVAL LEAST(60, 7 * POW(2, (review_count + 1) - 21)) DAY) " +
        "END " +
        "WHERE user_id = ? AND word_id = ?",
      [userId, wordId],
    );

    touched += 1;
  }

  return touched > 0 ? "updated" : "noop";
}
