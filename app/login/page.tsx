"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { WordCard } from "../data/words";

function normalizeUsername(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "guest";

  // Keep it URL-friendly for demo purposes.
  return trimmed
    .slice(0, 20)
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9_-]/g, "");
}

const LS_USER = "demo.user";
const LS_DECK = "demo.deck";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function fetchTodayDeck(): Promise<WordCard[]> {
    const res = await fetch("/api/words/today?count=10", { method: "GET" });
    if (!res.ok) throw new Error("failed to fetch deck");
    const payload = (await res.json().catch(() => null)) as
      | { deck?: unknown }
      | null;
    const deck = (payload as { deck?: unknown } | null)?.deck;
    if (!Array.isArray(deck) || deck.length === 0) {
      throw new Error("empty deck");
    }
    return deck as WordCard[];
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10 sm:px-10">
        <header className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              玲珑背单词
            </h1>
            <p className="max-w-xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              这是一款神奇的应用，帮助你沉浸式背单词。
            </p>
          </div>
        </header>

        <main className="flex flex-1 flex-col justify-center py-10">
          <section className="mx-auto w-full">
            <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black sm:p-8">
              <div className="flex rounded-full border border-black/[.08] bg-zinc-50 p-1 dark:border-white/[.145] dark:bg-zinc-950">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className={`h-10 flex-1 rounded-full text-sm font-medium transition-colors ${
                    mode === "login"
                      ? "bg-foreground text-background"
                      : "text-zinc-700 hover:bg-black/[.04] dark:text-zinc-300 dark:hover:bg-white/[.06]"
                  }`}
                  aria-pressed={mode === "login"}
                >
                  登录
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError(null);
                  }}
                  className={`h-10 flex-1 rounded-full text-sm font-medium transition-colors ${
                    mode === "register"
                      ? "bg-foreground text-background"
                      : "text-zinc-700 hover:bg-black/[.04] dark:text-zinc-300 dark:hover:bg-white/[.06]"
                  }`}
                  aria-pressed={mode === "register"}
                >
                  注册
                </button>
              </div>

              <form
                className="mt-6 space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  const username = normalizeUsername(account);

                  try {
                    setSubmitting(true);
                    const endpoint =
                      mode === "login" ? "/api/auth/login" : "/api/auth/register";

                    const res = await fetch(endpoint, {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ username, password }),
                    });

                    if (!res.ok) {
                      const payload = (await res.json().catch(() => null)) as
                        | { code?: string }
                        | null;
                      const code = payload?.code;

                      if (mode === "login" && code === "NOT_FOUND") {
                        setError("用户不存在，请先注册。");
                        return;
                      }

                      if (mode === "login" && code === "BAD_CREDENTIALS") {
                        setError("用户名或密码错误。");
                        return;
                      }

                      if (mode === "register" && code === "EXISTS") {
                        setError("用户已存在，请直接登录。");
                        return;
                      }

                      setError("操作失败，请稍后重试。");
                      return;
                    }

                    localStorage.setItem(LS_USER, username);

                    const deck = await fetchTodayDeck();
                    localStorage.setItem(
                      LS_DECK,
                      JSON.stringify(deck satisfies WordCard[]),
                    );

                    router.push(`/${encodeURIComponent(username)}/learn`);
                  } catch {
                    setError("网络异常，请稍后重试。");
                  } finally {
                    setSubmitting(false);
                  }
                }}
              >
                <label className="block">
                  <div className="mb-2 text-sm font-medium text-zinc-900 dark:text-zinc-50">
                    用户名
                  </div>
                  <input
                    className="h-11 w-full rounded-xl border border-black/[.08] bg-white px-4 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-foreground dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
                    placeholder="比如: tal / 小明 / student"
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    autoComplete="username"
                  />
                </label>

                <label className="block">
                  <div className="mb-2 text-sm font-medium text-zinc-900 dark:text-zinc-50">
                    密码
                  </div>
                  <input
                    type="password"
                    className="h-11 w-full rounded-xl border border-black/[.08] bg-white px-4 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-foreground dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
                    placeholder="请输入密码"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting
                    ? "处理中..."
                    : mode === "login"
                      ? "登录并进入"
                      : "注册并进入"}
                </button>

                {error ? (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
                    {error}
                  </div>
                ) : null}
              </form>

              <div className="mt-6 text-center text-xs text-zinc-500 dark:text-zinc-500">
                说明：今日单词从数据库随机抽取（vocabulary）。
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
