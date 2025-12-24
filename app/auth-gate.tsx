"use client";

import { useState } from "react";
import WordDeck from "./word-deck";
import type { WordCard } from "./data/words";

export default function AuthGate({
  initialDeck,
}: {
  initialDeck: WordCard[];
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [authed, setAuthed] = useState(false);

  if (authed) {
    return <WordDeck initialDeck={initialDeck} />;
  }

  return (
    <section className="mx-auto w-full">
      <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">
              {mode === "login" ? "登录" : "注册"}
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              纯 demo：无论输入什么都可成功进入。
            </p>
          </div>
        </div>

        <div className="mt-6 flex rounded-full border border-black/[.08] bg-zinc-50 p-1 dark:border-white/[.145] dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => setMode("login")}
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
            onClick={() => setMode("register")}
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
          onSubmit={(e) => {
            e.preventDefault();
            setAuthed(true);
          }}
        >
          <label className="block">
            <div className="mb-2 text-sm font-medium text-zinc-900 dark:text-zinc-50">
              {mode === "login" ? "账号" : "账号（邮箱/手机号/用户名均可）"}
            </div>
            <input
              className="h-11 w-full rounded-xl border border-black/[.08] bg-white px-4 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-foreground dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
              placeholder="请输入账号"
              name="account"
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
              name="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </label>

          {mode === "register" ? (
            <label className="block">
              <div className="mb-2 text-sm font-medium text-zinc-900 dark:text-zinc-50">
                确认密码
              </div>
              <input
                type="password"
                className="h-11 w-full rounded-xl border border-black/[.08] bg-white px-4 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-foreground dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
                placeholder="请再次输入密码"
                name="confirmPassword"
                autoComplete="new-password"
              />
            </label>
          ) : null}

          <button
            type="submit"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90"
          >
            {mode === "login" ? "登录并进入" : "注册并进入"}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-zinc-500 dark:text-zinc-500">
          说明：这是演示用登录，不会保存账号。
        </div>
      </div>
    </section>
  );
}
