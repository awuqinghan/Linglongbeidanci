import "server-only";

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

type UserRecordV2 = {
  username: string;
  passwordHash: string;
  salt: string;
  mistakes?: MistakeEntry[];
  review?: ReviewState;
};

export type MistakeEntry = {
  date: string;
  words: string[];
};

type UsersDbV2 = {
  users: UserRecordV2[];
};

type ReviewActiveEntry = {
  startDate: string;
  shownCount: number; // usage days counted (max 21)
  lastShownDate: string | null; // YYYY-MM-DD (Asia/Shanghai)
  source: "mistake";
};

type ReviewQueueEntry = {
  word: string;
  addedDate: string;
};

type ReviewMasteredEntry = {
  lastReviewedDate: string | null;
  intervalDays: number;
};

export type ReviewState = {
  version: 1;
  targetMin: number;
  targetMax: number;
  fillerDesired: number;
  active: Record<string, ReviewActiveEntry>;
  queue: ReviewQueueEntry[];
  mastered: Record<string, ReviewMasteredEntry>;
};

const USERS_FILE = path.join(process.cwd(), "app", "data", "users.json");

function beijingDate(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Shanghai",
  });
}

function normalizeWord(word: string): string {
  return word.trim().toLowerCase();
}

function ensureReview(record: UserRecordV2): ReviewState {
  const existing = record.review;
  if (existing && existing.version === 1) {
    const anyExisting = existing as unknown as {
      targetMin?: unknown;
      targetMax?: unknown;
      fillerDesired?: unknown;
      active?: unknown;
      queue?: unknown;
      mastered?: unknown;
      // Back-compat from earlier iterations
      dailyCap?: unknown;
    };

    const active =
      anyExisting.active && typeof anyExisting.active === "object" ? anyExisting.active : {};
    const queue = Array.isArray(anyExisting.queue) ? anyExisting.queue : [];
    const mastered =
      anyExisting.mastered && typeof anyExisting.mastered === "object" ? anyExisting.mastered : {};

    const targetMin =
      typeof anyExisting.targetMin === "number" && Number.isFinite(anyExisting.targetMin)
        ? anyExisting.targetMin
        : 5;
    const targetMax =
      typeof anyExisting.targetMax === "number" && Number.isFinite(anyExisting.targetMax)
        ? anyExisting.targetMax
        : 10;
    const fillerDesired =
      typeof anyExisting.fillerDesired === "number" && Number.isFinite(anyExisting.fillerDesired)
        ? anyExisting.fillerDesired
        : 2;

    return {
      version: 1,
      targetMin,
      targetMax,
      fillerDesired,
      active: active as ReviewState["active"],
      queue: queue as ReviewState["queue"],
      mastered: mastered as ReviewState["mastered"],
    };
  }

  return {
    version: 1,
    targetMin: 5,
    targetMax: 10,
    fillerDesired: 2,
    active: {},
    queue: [],
    mastered: {},
  };
}

function daysBetween(a: string, b: string): number {
  // a/b are YYYY-MM-DD, treat as +08:00 midnight to avoid locale surprises.
  const da = new Date(`${a}T00:00:00+08:00`).getTime();
  const db = new Date(`${b}T00:00:00+08:00`).getTime();
  return Math.floor((db - da) / (24 * 60 * 60 * 1000));
}

function pickRandomUnique<T>(items: readonly T[], count: number): T[] {
  if (items.length <= 1) return items.slice(0, count);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

async function ensureUsersFile(): Promise<void> {
  try {
    await fs.access(USERS_FILE);
  } catch {
    const initial: UsersDbV2 = { users: [] };
    await fs.mkdir(path.dirname(USERS_FILE), { recursive: true });
    await fs.writeFile(USERS_FILE, JSON.stringify(initial, null, 2) + "\n", "utf8");
  }
}

function normalizeDb(raw: unknown): UsersDbV2 {
  const obj = raw as { users?: unknown } | null;

  // Back-compat: { users: string[] }
  if (Array.isArray(obj?.users) && obj?.users.every((u) => typeof u === "string")) {
    return { users: [] };
  }

  // V2: { users: UserRecordV2[] }
  if (Array.isArray(obj?.users)) {
    const users = (obj.users as unknown[])
      .map((u) => u as Partial<UserRecordV2>)
      .filter(
        (u): u is UserRecordV2 =>
          typeof u.username === "string" &&
          typeof u.passwordHash === "string" &&
          typeof u.salt === "string",
      );
    return { users };
  }

  return { users: [] };
}

function hashPassword(password: string, salt: string): string {
  // Deterministic hash for demo storage (scrypt is a good baseline).
  const buf = crypto.scryptSync(password, salt, 32);
  return buf.toString("hex");
}

export async function readUsers(): Promise<Map<string, UserRecordV2>> {
  await ensureUsersFile();
  const raw = await fs.readFile(USERS_FILE, "utf8");

  let parsed: UsersDbV2;
  try {
    parsed = normalizeDb(JSON.parse(raw) as unknown);
  } catch {
    parsed = { users: [] };
  }

  const map = new Map<string, UserRecordV2>();
  for (const user of parsed.users) {
    map.set(user.username, user);
  }
  return map;
}

export async function verifyUser(
  username: string,
  password: string,
): Promise<"ok" | "not_found" | "bad_password"> {
  const users = await readUsers();
  const record = users.get(username);
  if (!record) return "not_found";
  const expected = record.passwordHash;
  const actual = hashPassword(password, record.salt);
  return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"))
    ? "ok"
    : "bad_password";
}

export async function addUser(
  username: string,
  password: string,
): Promise<"added" | "exists"> {
  const users = await readUsers();
  if (users.has(username)) return "exists";

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(password, salt);
  users.set(username, {
    username,
    passwordHash,
    salt,
    mistakes: [],
    review: ensureReview({ username, passwordHash, salt, mistakes: [] }),
  });

  const next: UsersDbV2 = {
    users: Array.from(users.values()).sort((a, b) => a.username.localeCompare(b.username)),
  };

  await fs.writeFile(USERS_FILE, JSON.stringify(next, null, 2) + "\n", "utf8");
  return "added";
}

export async function recordQuizMistakes(
  username: string,
  wrongWords: string[],
): Promise<"recorded" | "not_found" | "noop"> {
  const today = beijingDate();

  const uniqueWords = Array.from(
    new Set(
      wrongWords
        .map((w) => w.trim())
        .filter((w) => w.length > 0)
        .slice(0, 200),
    ),
  );

  if (uniqueWords.length === 0) return "noop";

  const users = await readUsers();
  const record = users.get(username);
  if (!record) return "not_found";

  const prev = Array.isArray(record.mistakes) ? record.mistakes : [];
  const idx = prev.findIndex((m) => m.date === today);

  if (idx >= 0) {
    const merged = Array.from(new Set([...(prev[idx]?.words ?? []), ...uniqueWords]));
    const nextMistakes = [...prev];
    nextMistakes[idx] = { date: today, words: merged };

    const review = ensureReview(record);
    const nextRecord: UserRecordV2 = { ...record, mistakes: nextMistakes, review };
    users.set(username, nextRecord);
  } else {
    const entry: MistakeEntry = { date: today, words: uniqueWords };

    const review = ensureReview(record);
    const nextRecord: UserRecordV2 = { ...record, mistakes: [...prev, entry], review };
    users.set(username, nextRecord);
  }

  // Enqueue new mistake words into review.queue (usage-day streak scheduling).
  const updated = users.get(username);
  if (updated?.review) {
    const review = updated.review;
    const existing = new Set<string>([
      ...Object.keys(review.active),
      ...Object.keys(review.mastered),
      ...review.queue.map((q) => q.word),
    ]);

    const toAdd = uniqueWords.map(normalizeWord).filter((w) => w.length > 0);
    const nextQueue = [...review.queue];
    for (const w of toAdd) {
      if (existing.has(w)) continue;
      existing.add(w);
      nextQueue.push({ word: w, addedDate: today });
    }

    // cap queue to avoid unbounded growth (demo)
    const cappedQueue = nextQueue.slice(-1000);
    users.set(username, { ...updated, review: { ...review, queue: cappedQueue } });
  }

  const next: UsersDbV2 = {
    users: Array.from(users.values()).sort((a, b) => a.username.localeCompare(b.username)),
  };

  await fs.writeFile(USERS_FILE, JSON.stringify(next, null, 2) + "\n", "utf8");
  return "recorded";
}

export async function getAireviewWordsForToday(
  username: string,
  opts?: {
    today?: string;
    targetMin?: number;
    targetMax?: number;
    fillerDesired?: number;
  },
): Promise<{ today: string; words: string[] }> {
  const today = opts?.today ?? beijingDate();

  const users = await readUsers();
  const record = users.get(username);
  if (!record) return { today, words: [] };

  const review = ensureReview(record);

  // Migration/bootstrapping: if review is empty but we have historical mistakes,
  // seed the queue from the latest mistake list so AI can start immediately.
  const isReviewEmpty =
    Object.keys(review.active).length === 0 &&
    review.queue.length === 0 &&
    Object.keys(review.mastered).length === 0;

  if (isReviewEmpty) {
    const mistakes = Array.isArray(record.mistakes) ? record.mistakes : [];
    const todays = mistakes.find((m) => m.date === today);
    const latest =
      todays ??
      mistakes.reduce<MistakeEntry | null>((acc, cur) => {
        if (!acc) return cur;
        return cur.date > acc.date ? cur : acc;
      }, null);

    const seedWords = Array.from(
      new Set(
        (latest?.words ?? [])
          .map(normalizeWord)
          .filter((w) => w.length > 0)
          .slice(0, 200),
      ),
    );

    if (seedWords.length > 0) {
      review.queue = seedWords.map((w) => ({ word: w, addedDate: today }));
    }
  }
  const targetMin = Math.max(1, Math.floor(opts?.targetMin ?? review.targetMin ?? 5));
  const targetMax = Math.max(targetMin, Math.floor(opts?.targetMax ?? review.targetMax ?? 10));
  const fillerDesired = Math.max(
    0,
    Math.floor(opts?.fillerDesired ?? review.fillerDesired ?? 2),
  );

  const activeEntries = Object.entries(review.active)
    .filter(([, v]) => v.shownCount < 21 && v.lastShownDate !== today)
    .map(([w]) => w);

  // Scheme 1: dynamic target total words per request; always include all due active words.
  // targetTotal is at least dueCount, otherwise it's a random number in [targetMin, targetMax].
  const due = activeEntries;
  const dueCount = due.length;
  const randomTarget = crypto.randomInt(targetMin, targetMax + 1);
  const targetTotal = Math.max(dueCount, randomTarget);

  const optionalSlots = Math.max(0, targetTotal - dueCount);
  // Reserve some optional slots for mastered words to keep reinforcement.
  const reservedFiller = Math.min(fillerDesired, optionalSlots);
  const newToStartCount = Math.max(0, optionalSlots - reservedFiller);

  const started: string[] = [];
  const nextQueue = [...review.queue];
  while (started.length < newToStartCount && nextQueue.length > 0) {
    const q = nextQueue.shift();
    if (!q) break;
    const w = normalizeWord(q.word);
    if (!w) continue;
    if (review.active[w] || review.mastered[w]) continue;
    review.active[w] = {
      startDate: today,
      shownCount: 0,
      lastShownDate: null,
      source: "mistake",
    };
    started.push(w);
  }

  const used = new Set([...due, ...started]);

  const masteredDue = Object.entries(review.mastered)
    .filter(([, v]) => {
      if (!v.lastReviewedDate) return true;
      return daysBetween(v.lastReviewedDate, today) >= v.intervalDays;
    })
    .map(([w]) => w)
    .filter((w) => !used.has(w));

  const remainingSlots = Math.max(0, targetTotal - (due.length + started.length));
  const filler = pickRandomUnique(masteredDue, remainingSlots);

  const nextReview: ReviewState = {
    ...review,
    queue: nextQueue,
  };
  users.set(username, { ...record, review: nextReview });

  const next: UsersDbV2 = {
    users: Array.from(users.values()).sort((a, b) => a.username.localeCompare(b.username)),
  };
  await fs.writeFile(USERS_FILE, JSON.stringify(next, null, 2) + "\n", "utf8");

  return { today, words: [...due, ...started, ...filler] };
}

export async function markAireviewWordsShown(
  username: string,
  wordsUsed: string[],
  opts?: {
    today?: string;
  },
): Promise<"updated" | "not_found" | "noop"> {
  const today = opts?.today ?? beijingDate();
  const normalized = Array.from(
    new Set(wordsUsed.map(normalizeWord).filter((w) => w.length > 0).slice(0, 200)),
  );
  if (normalized.length === 0) return "noop";

  const users = await readUsers();
  const record = users.get(username);
  if (!record) return "not_found";

  const review = ensureReview(record);

  for (const w of normalized) {
    const active = review.active[w];
    if (active && active.shownCount < 21 && active.lastShownDate !== today) {
      const nextShown = active.shownCount + 1;
      const nextActive: ReviewActiveEntry = { ...active, shownCount: nextShown, lastShownDate: today };

      if (nextShown >= 21) {
        delete review.active[w];
        review.mastered[w] = {
          lastReviewedDate: today,
          intervalDays: 7,
        };
      } else {
        review.active[w] = nextActive;
      }
      continue;
    }

    const mastered = review.mastered[w];
    if (mastered) {
      const nextInterval = Math.min(60, Math.max(7, Math.floor(mastered.intervalDays * 2)));
      review.mastered[w] = { lastReviewedDate: today, intervalDays: nextInterval };
    }
  }

  users.set(username, { ...record, review });

  const next: UsersDbV2 = {
    users: Array.from(users.values()).sort((a, b) => a.username.localeCompare(b.username)),
  };
  await fs.writeFile(USERS_FILE, JSON.stringify(next, null, 2) + "\n", "utf8");
  return "updated";
}

export async function getUserMistakeWords(
  username: string,
  opts?: {
    date?: string;
    fallbackToLatest?: boolean;
    maxWords?: number;
    sample?: {
      min: number;
      max: number;
    };
  },
): Promise<string[]> {
  const maxWords = opts?.maxWords ?? 50;
  const fallbackToLatest = opts?.fallbackToLatest ?? true;

  const targetDate =
    opts?.date ??
    new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Shanghai",
    });

  const users = await readUsers();
  const record = users.get(username);
  if (!record) return [];

  const mistakes = Array.isArray(record.mistakes) ? record.mistakes : [];
  const todays = mistakes.find((m) => m.date === targetDate);

  const pick =
    todays ??
    (fallbackToLatest
      ? mistakes.reduce<MistakeEntry | null>((latest, cur) => {
          if (!latest) return cur;
          return cur.date > latest.date ? cur : latest;
        }, null)
      : null);

  const rawWords = Array.isArray(pick?.words) ? pick!.words : [];
  const words = Array.from(
    new Set(
      rawWords
        .map((w) => w.trim())
        .filter((w) => w.length > 0)
        .slice(0, maxWords),
    ),
  );

  const sample = opts?.sample;
  if (!sample || words.length === 0) return words;

  const min = Math.max(1, Math.floor(sample.min));
  const max = Math.max(min, Math.floor(sample.max));
  const targetCount =
    words.length <= min
      ? words.length
      : Math.min(words.length, crypto.randomInt(min, max + 1));

  // Fisher–Yates shuffle using crypto randomness.
  const shuffled = [...words];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled.slice(0, targetCount);
}
