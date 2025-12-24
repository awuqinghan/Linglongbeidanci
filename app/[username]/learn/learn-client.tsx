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

export default function LearnClient({ username }: { username: string }) {
  const router = useRouter();
  const [deck, setDeck] = useState<WordCard[] | null>(null);
  const [index, setIndex] = useState(0);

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
      router.replace(`/${encodeURIComponent(user)}/learn`);
      return;
    }

    if (!parsed || parsed.length === 0) {
      router.replace("/login");
      return;
    }

    const t = setTimeout(() => {
      setDeck(parsed);
    }, 0);

    return () => clearTimeout(t);
  }, [router, username]);

  const current = useMemo(() => {
    if (!deck) return null;
    return deck[index] ?? null;
  }, [deck, index]);

  const total = deck?.length ?? 0;
  const hasPrev = index > 0;
  const hasNext = deck ? index < deck.length - 1 : false;

  if (!deck || !current) {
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

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10 sm:px-10">
        <header className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {decodeURIComponent(username)} · 记单词
            </h1>
            <p className="max-w-xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              我们精心为您选择了10个单词，作为今天的学习内容。
            </p>
          </div>
          <nav className="flex items-center gap-2 text-xs">
            <span className="rounded-full bg-foreground px-3 py-2 font-medium text-background">
              记单词
            </span>
            <button
              type="button"
              onClick={() => router.push(`/${encodeURIComponent(username)}/quiz`)}
              className="rounded-full border border-black/[.08] px-3 py-2 text-zinc-700 hover:bg-black/[.04] dark:border-white/[.145] dark:text-zinc-300 dark:hover:bg-white/[.06]"
            >
              测试
            </button>
          </nav>
        </header>

        <main className="flex flex-1 flex-col justify-center py-10">
          <section className="mx-auto w-full">
            <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black sm:p-8">
              <div className="flex items-center justify-between gap-4">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {index + 1} / {total}
                </div>
                <div className="text-xs text-zinc-600 dark:text-zinc-400">学习</div>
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
                      <span className="font-medium">{current.meaning}</span>
                    </div>
                  </div>

                  <div className="hidden rounded-xl border border-black/[.08] bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-400 sm:block">
                    背完 10 张进入测验
                  </div>
                </div>

                {current.example ? (
                  <div className="rounded-xl border border-black/[.08] bg-zinc-50 p-4 text-sm leading-7 text-zinc-700 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-300">
                    <div className="mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      例句
                    </div>
                    <div className="space-y-2">
                      <div>{current.example}</div>
                      {current.exampleZh ? (
                        <div className="text-sm text-zinc-600 dark:text-zinc-400">
                          {current.exampleZh}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="mt-8 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  disabled={!hasPrev}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-black/[.08] bg-white px-4 text-sm font-medium text-zinc-900 transition-colors hover:bg-black/[.04] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
                  aria-label="上一张"
                >
                  <span aria-hidden>←</span>
                  上一张
                </button>

                {hasNext ? (
                  <button
                    type="button"
                    onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90"
                    aria-label="下一张"
                  >
                    下一张
                    <span aria-hidden>→</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => router.push(`/${encodeURIComponent(username)}/quiz`)}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90"
                    aria-label="开始测验"
                  >
                    开始测验
                    <span aria-hidden>→</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
