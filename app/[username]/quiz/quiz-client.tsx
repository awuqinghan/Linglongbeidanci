"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { WordCard } from "../../data/words";

const LS_USER = "demo.user";
const LS_DECK = "demo.deck";

function safeParseDeck(raw: string | null): WordCard[] | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return null;
    return value as WordCard[];
  } catch {
    return null;
  }
}

function pickRandomUnique<T>(items: readonly T[], count: number): T[] {
  const copy = [...items];

  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy.slice(0, Math.min(count, copy.length));
}

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function QuizClient({ username }: { username: string }) {
  const router = useRouter();

  const [deck, setDeck] = useState<WordCard[] | null>(null);
  const [options, setOptions] = useState<string[][]>([]);

  const [index, setIndex] = useState(0);
  const [pickedMeaning, setPickedMeaning] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [wrongWords, setWrongWords] = useState<string[]>([]);
  const [reportedMistakes, setReportedMistakes] = useState(false);

  useEffect(() => {
    const user = localStorage.getItem(LS_USER);
    const parsed = safeParseDeck(localStorage.getItem(LS_DECK));

    const routeUser = (() => {
      try {
        return decodeURIComponent(username);
      } catch {
        return username;
      }
    })();

    if (!user) {
      router.replace("/login");
      return;
    }

    if (user !== routeUser) {
      router.replace(`/${encodeURIComponent(user)}/quiz`);
      return;
    }

    if (!parsed || parsed.length === 0) {
      router.replace("/login");
      return;
    }

    const meanings = parsed.map((w) => w.meaning);
    const opts = parsed.map((w) => {
      const distractors = pickRandomUnique(
        meanings.filter((m) => m !== w.meaning),
        3,
      );
      return shuffle([w.meaning, ...distractors]);
    });

    const t = setTimeout(() => {
      setDeck(parsed);
      setOptions(opts);
    }, 0);

    return () => clearTimeout(t);
  }, [router, username]);

  const total = deck?.length ?? 0;
  const current = useMemo(() => {
    if (!deck) return null;
    return deck[index] ?? null;
  }, [deck, index]);

  const currentOptions = options[index] ?? [];
  const correctMeaning = current?.meaning ?? "";

  const hasPicked = pickedMeaning !== null;
  const isCorrect = hasPicked && pickedMeaning === correctMeaning;

  const done = deck ? index >= deck.length : false;

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!deck) return;
    if (!done) return;
    if (reportedMistakes) return;
    if (wrongWords.length === 0) {
      setReportedMistakes(true);
      return;
    }

    (async () => {
      try {
        await fetch("/api/users/mistakes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username, words: wrongWords }),
        });
      } finally {
        setReportedMistakes(true);
      }
    })();
  }, [deck, done, reportedMistakes, username, wrongWords]);

  if (!deck) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10 sm:px-10">
          <div className="text-sm text-zinc-600 dark:text-zinc-400">
            正在加载...
          </div>
        </div>
      </div>
    );
  }

  if (done || !current) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10 sm:px-10">
          <header className="flex items-start justify-between gap-6">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {decodeURIComponent(username)} · 测试
              </h1>
              <p className="max-w-xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                测验完成。
              </p>
            </div>
          </header>

          <main className="flex flex-1 flex-col justify-center py-10">
            <section className="mx-auto w-full">
              <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black sm:p-8">
                <div className="text-center">
                  <div className="text-lg font-semibold tracking-tight">测验完成</div>
                  <div className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                    得分：{score} / {total}
                  </div>
                </div>

                <div className="mt-6 rounded-xl border border-black/[.08] bg-zinc-50 p-4 text-sm leading-6 text-zinc-700 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-300">
                  恭喜你完成今日学习！下面请进入AI世界，让AI编织出奇幻的世界带你复习遗忘的单词。
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => router.push(`/${encodeURIComponent(username)}/learn`)}
                    className="inline-flex h-11 items-center justify-center rounded-full border border-black/[.08] bg-white px-5 text-sm font-medium text-zinc-900 transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
                  >
                    返回记单词
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem(LS_USER);
                      localStorage.removeItem(LS_DECK);
                      router.replace("/login");
                    }}
                    className="inline-flex h-11 items-center justify-center rounded-full border border-black/[.08] bg-white px-5 text-sm font-medium text-zinc-900 transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
                  >
                    重新开始
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      router.push(`/${encodeURIComponent(username)}/aireview`)
                    }
                    className="inline-flex h-11 items-center justify-center rounded-full border border-black/[.08] bg-white px-5 text-sm font-medium text-zinc-900 transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
                  >
                    进入 AI 复习
                  </button>
                </div>
              </div>
            </section>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10 sm:px-10">
        <header className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {decodeURIComponent(username)} · 测试
            </h1>
            <p className="max-w-xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              选择正确的中文意思。
            </p>
          </div>
          <nav className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => router.push(`/${encodeURIComponent(username)}/learn`)}
              className="rounded-full border border-black/[.08] px-3 py-2 text-zinc-700 hover:bg-black/[.04] dark:border-white/[.145] dark:text-zinc-300 dark:hover:bg-white/[.06]"
            >
              记单词
            </button>
            <span className="rounded-full bg-foreground px-3 py-2 font-medium text-background">
              测试
            </span>
          </nav>
        </header>

        <main className="flex flex-1 flex-col justify-center py-10">
          <section className="mx-auto w-full">
            <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black sm:p-8">
              <div className="flex items-center justify-between gap-4">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {index + 1} / {total}
                </div>
                <div className="text-xs text-zinc-600 dark:text-zinc-400">
                  得分 {score}
                </div>
              </div>

              <div className="mt-6 space-y-5 sm:mt-8">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                        {current.word}
                      </h2>
                      {current.phonetic ? (
                        <span className="text-sm text-zinc-600 dark:text-zinc-400">
                          {current.phonetic}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
                      <span className="mr-2 inline-flex items-center rounded-full border border-black/[.08] px-2 py-0.5 text-xs font-medium text-zinc-700 dark:border-white/[.145] dark:text-zinc-300">
                        {current.pos}
                      </span>
                      <span className="font-medium">请选择正确的中文意思</span>
                    </div>
                  </div>

                  <div className="hidden rounded-xl border border-black/[.08] bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-400 sm:block">
                    选完再进入下一题
                  </div>
                </div>

                <div className="grid gap-3">
                  {currentOptions.map((opt) => {
                    const selected = pickedMeaning === opt;
                    const correct = opt === correctMeaning;

                    const base =
                      "w-full rounded-xl border px-4 py-3 text-left text-sm transition-colors";
                    const neutral =
                      "border-black/[.08] bg-white hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:hover:bg-white/[.06]";
                    const selectedWrong =
                      "border-red-500/40 bg-red-500/5 dark:bg-red-500/10";
                    const revealedCorrect =
                      "border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-500/10";

                    const locked = hasPicked ? "cursor-default" : "";

                    const stateClass = !hasPicked
                      ? neutral
                      : correct
                        ? revealedCorrect
                        : selected
                          ? selectedWrong
                          : neutral;

                    return (
                      <button
                        key={opt}
                        type="button"
                        className={`${base} ${stateClass} ${locked}`}
                        onClick={() => {
                          if (hasPicked) return;
                          setPickedMeaning(opt);
                          if (opt === correctMeaning) {
                            setScore((s) => s + 1);
                          } else if (current) {
                            const w = current.word;
                            setWrongWords((prev) =>
                              prev.includes(w) ? prev : [...prev, w],
                            );
                          }
                        }}
                        aria-disabled={hasPicked}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {hasPicked ? (
                  <div className="rounded-xl border border-black/[.08] bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-300">
                    {isCorrect ? (
                      <div>
                        <div className="font-medium">选择正确</div>
                        <div className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                          点击进入下一题
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="font-medium">选择错误</div>
                        <div className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                          正确答案：{correctMeaning}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="mt-8 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-black/[.08] bg-white px-4 text-sm font-medium text-zinc-900 opacity-50 dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
                >
                  测验中
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!hasPicked) return;
                    setIndex((i) => i + 1);
                    setPickedMeaning(null);
                  }}
                  disabled={!hasPicked}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  下一题
                  <span aria-hidden>→</span>
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
