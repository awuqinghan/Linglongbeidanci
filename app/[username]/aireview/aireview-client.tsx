"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";

import kehuan from "../../img/kehuan.jpeg";
import lishi from "../../img/lishi.jpeg";
import shenhua from "../../img/shenhua.jpeg";
import tonghua from "../../img/tonghua.png";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderMarkedText(
  text: string,
  words: string[],
  onPickWord: (word: string) => void,
) {
  const normalized = Array.from(
    new Set(
      words
        .map((w) => w.trim())
        .filter((w) => w.length > 0),
    ),
  );

  if (!text || normalized.length === 0) return text;

  const wordSet = new Set(normalized.map((w) => w.toLowerCase()));
  const pattern = new RegExp(
    `\\b(${normalized.map(escapeRegExp).join("|")})\\b`,
    "gi",
  );

  const parts = text.split(pattern);
  return parts.map((part, idx) => {
    const lower = part.toLowerCase();
    if (!wordSet.has(lower)) return <span key={idx}>{part}</span>;
    return (
      <button
        key={idx}
        type="button"
        onClick={() => onPickWord(lower)}
        className="inline-flex items-baseline rounded-md border border-black/[.08] bg-zinc-50 px-1 py-0.5 text-left font-medium text-zinc-900 underline decoration-dotted underline-offset-2 hover:bg-black/[.04] dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-50 dark:hover:bg-white/[.06]"
      >
        {part}
      </button>
    );
  });
}

function renderWithMarkers(
  text: string,
  words: string[],
  onPickWord: (word: string) => void,
) {
  const normalized = Array.from(
    new Set(
      words
        .map((w) => w.trim().toLowerCase())
        .filter((w) => w.length > 0),
    ),
  );
  if (!text || normalized.length === 0) return text;

  const wordSet = new Set(normalized);
  const marker = /\[\[([^\]]+)\]\]/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = marker.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const raw = (match[1] ?? "").trim();
    const key = `${start}-${end}`;

    if (start > lastIndex) {
      nodes.push(
        <span key={`t-${key}`}>{text.slice(lastIndex, start)}</span>,
      );
    }

    const lower = raw.toLowerCase();
    if (wordSet.has(lower)) {
      nodes.push(
        <button
          key={`w-${key}`}
          type="button"
          onClick={() => onPickWord(lower)}
          className="inline-flex items-baseline rounded-md border border-black/[.08] bg-zinc-50 px-1 py-0.5 text-left font-medium text-zinc-900 underline decoration-dotted underline-offset-2 hover:bg-black/[.04] dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-50 dark:hover:bg-white/[.06]"
        >
          {raw}
        </button>,
      );
    } else {
      nodes.push(<span key={`u-${key}`}>{raw}</span>);
    }

    lastIndex = end;
  }

  if (lastIndex < text.length) {
    nodes.push(<span key={`tail`}>{text.slice(lastIndex)}</span>);
  }

  // If the model didn't emit markers, fall back to regex-based highlighting.
  const hasMarkers = nodes.length > 1;
  return hasMarkers ? nodes : renderMarkedText(text, words, onPickWord);
}

export default function AireviewClient({ username }: { username: string }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [images, setImages] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [replyWords, setReplyWords] = useState<string[]>([]);
  const [wordImageCache, setWordImageCache] = useState<Record<string, string>>({});
  const [activeWord, setActiveWord] = useState<string | null>(null);
  const [activeWordImageUrl, setActiveWordImageUrl] = useState<string | null>(null);
  const [activeWordLoading, setActiveWordLoading] = useState(false);
  const [activeWordError, setActiveWordError] = useState<string | null>(null);
  const [authed, setAuthed] = useState(false);

  const openWordImage = async (raw: string) => {
    const word = raw.trim().toLowerCase();
    if (!word) return;

    setActiveWord(word);
    setActiveWordError(null);

    const cached = wordImageCache[word];
    if (cached) {
      setActiveWordImageUrl(cached);
      setActiveWordLoading(false);
      return;
    }

    setActiveWordImageUrl(null);
    setActiveWordLoading(true);

    try {
      const res = await fetch("/api/word-image", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ word, story: reply ?? "" }),
      });

      const payload = (await res.json().catch(() => null)) as
        | { ok?: boolean; imageUrl?: string; message?: string }
        | null;

      if (!res.ok || !payload?.ok || typeof payload.imageUrl !== "string") {
        setActiveWordError(payload?.message || "图片生成失败，请稍后重试。 ");
        return;
      }

      setWordImageCache((prev) => ({ ...prev, [word]: payload.imageUrl! }));
      setActiveWordImageUrl(payload.imageUrl);
    } catch {
      setActiveWordError("网络异常，请稍后重试。");
    } finally {
      setActiveWordLoading(false);
    }
  };

  useEffect(() => {
    const user = localStorage.getItem("demo.user");
    if (!user) {
      router.replace("/login");
      return;
    }

    const routeUser = (() => {
      try {
        return decodeURIComponent(username);
      } catch {
        return username;
      }
    })();

    if (user !== routeUser) {
      router.replace(`/${encodeURIComponent(user)}/aireview`);
      return;
    }

    setAuthed(true);
  }, [router, username]);

  useEffect(() => {
    if (!uploadError) return;
    const t = setTimeout(() => setUploadError(null), 3000);
    return () => clearTimeout(t);
  }, [uploadError]);

  if (!authed) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10 sm:px-10">
          <div className="text-sm text-zinc-600 dark:text-zinc-400">正在加载...</div>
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
              {decodeURIComponent(username)} · AI 复习
            </h1>
            <p className="max-w-xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              请输入你今日的故事主题，我可以帮你生成一篇好的故事，在故事中复习你遗忘的单词。
            </p>
          </div>
        </header>

        <main className="flex flex-1 flex-col justify-center py-10">
          <section className="mx-auto w-full">
            <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black sm:p-8">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[
                  { src: kehuan, alt: "科幻" },
                  { src: lishi, alt: "历史" },
                  { src: shenhua, alt: "神话" },
                  { src: tonghua, alt: "童话" },
                ].map((img) => (
                  <div
                    key={img.alt}
                    className="relative aspect-[16/10] overflow-hidden rounded-xl border border-black/[.08] bg-zinc-50 dark:border-white/[.145] dark:bg-zinc-950"
                  >
                    <Image
                      src={img.src}
                      alt={img.alt}
                      fill
                      className="object-cover"
                      sizes="(min-width: 640px) 50vw, 100vw"
                      priority={false}
                    />

                    <div className="absolute bottom-3 right-3 rounded-full bg-foreground px-3 py-1 text-xs font-medium text-background">
                      {img.alt}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </main>

        {uploadError ? (
          <div className="pointer-events-none fixed left-1/2 top-6 z-50 w-[calc(100%-3rem)] max-w-3xl -translate-x-1/2 px-6 sm:px-10">
            <div className="pointer-events-auto flex items-start justify-between gap-3 rounded-2xl border border-red-500/30 bg-white px-4 py-3 text-sm text-red-700 shadow-sm dark:bg-black dark:text-red-300">
              <div className="min-w-0">{uploadError}</div>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border border-black/[.08] bg-white text-sm text-zinc-700 transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-300 dark:hover:bg-white/[.06]"
                aria-label="关闭提示"
              >
                ×
              </button>
            </div>
          </div>
        ) : null}

        <footer className="sticky bottom-0 pb-6">
          <div className="rounded-2xl border border-black/[.08] bg-white p-4 shadow-sm dark:border-white/[.145] dark:bg-black">
            {images.length > 0 ? (
              <div className="mb-3">
                <div className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">
                  已选择图片：
                </div>
                <div className="flex flex-wrap gap-2">
                  {images.map((img) => (
                    <div
                      key={`${img.name}-${img.size}-${img.lastModified}`}
                      className="relative max-w-full rounded-xl border border-black/[.08] bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      <div className="truncate pr-6 font-medium">{img.name}</div>
                      <button
                        type="button"
                        onClick={() => {
                          setImages((prev) =>
                            prev.filter(
                              (f) =>
                                !(
                                  f.name === img.name &&
                                  f.size === img.size &&
                                  f.lastModified === img.lastModified
                                ),
                            ),
                          );
                          setUploadError(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full border border-black/[.08] bg-white text-xs text-zinc-700 transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-300 dark:hover:bg-white/[.06]"
                        aria-label={`删除图片 ${img.name}`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <form
              className="flex items-center gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (sending) return;

                const trimmed = text.trim();
                if (!trimmed && images.length === 0) return;

                try {
                  setSending(true);
                  setReply(null);
                  setReplyWords([]);
                  setWordImageCache({});
                  setActiveWord(null);
                  setActiveWordImageUrl(null);
                  setActiveWordError(null);
                  setActiveWordLoading(false);
                  const form = new FormData();
                  form.set("username", username);
                  form.set("text", trimmed);
                  for (const img of images) form.append("images", img);

                  const res = await fetch("/api/aireview", {
                    method: "POST",
                    body: form,
                  });

                  const payload = (await res.json().catch(() => null)) as
                    | {
                        ok?: boolean;
                        text?: string;
                        words?: string[];
                        message?: string;
                      }
                    | null;

                  if (!res.ok || !payload?.ok) {
                    setUploadError(payload?.message || "AI 请求失败，请稍后重试。");
                    return;
                  }

                  setReply(payload.text || "");
                  setReplyWords(Array.isArray(payload.words) ? payload.words : []);

                  setText("");
                  setImages([]);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                } finally {
                  setSending(false);
                }
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const selected = Array.from(e.target.files ?? []);
                  if (selected.length === 0) return;

                  setUploadError(null);
                  setImages((prev) => {
                    const merged = [...prev, ...selected].filter((f, idx, arr) => {
                      const first = arr.findIndex(
                        (x) =>
                          x.name === f.name &&
                          x.size === f.size &&
                          x.lastModified === f.lastModified,
                      );
                      return first === idx;
                    });

                    if (merged.length > 3) {
                      setUploadError("最多只能上传 3 张图片。");
                      return merged.slice(0, 3);
                    }

                    return merged;
                  });

                  // Reset so selecting the same file again triggers change.
                  e.target.value = "";
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-11 items-center justify-center rounded-full border border-black/[.08] bg-white px-4 text-sm font-medium text-zinc-900 transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
              >
                上传图片
              </button>

              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="输入你今日的故事主题..."
                className="h-11 flex-1 rounded-full border border-black/[.08] bg-white px-4 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-foreground dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
              />

              <button
                type="submit"
                disabled={sending}
                className="inline-flex h-11 items-center justify-center rounded-full border border-black/[.08] bg-white px-5 text-sm font-medium text-zinc-900 transition-colors hover:bg-black/[.04] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
              >
                发送
              </button>
            </form>
          </div>
        </footer>

        {reply ? (
          <div className="pb-10">
            <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                AI 回复
              </div>

              {replyWords.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <div className="mr-1 text-xs text-zinc-600 dark:text-zinc-400">
                    本次复习单词：
                  </div>
                  {replyWords.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => void openWordImage(w)}
                      className="inline-flex items-center rounded-full border border-black/[.08] bg-white px-3 py-1 text-xs font-medium text-zinc-900 hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
                    >
                      {w}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-zinc-900 dark:text-zinc-100">
                {renderWithMarkers(reply, replyWords, (w) => void openWordImage(w))}
              </div>
            </div>
          </div>
        ) : null}

        {activeWord ? (
          <div
            className="fixed inset-0 z-50"
            onMouseDown={() => {
              setActiveWord(null);
              setActiveWordImageUrl(null);
              setActiveWordError(null);
              setActiveWordLoading(false);
            }}
            role="presentation"
          >
            <div
              className="absolute left-1/2 top-1/2 w-[calc(100%-3rem)] max-w-lg -translate-x-1/2 -translate-y-1/2"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      情境图
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <div className="text-2xl font-semibold tracking-tight">
                        {activeWord}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveWord(null)}
                    className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-full border border-black/[.08] bg-white text-sm text-zinc-700 transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:bg-black dark:text-zinc-300 dark:hover:bg-white/[.06]"
                    aria-label="关闭情境图"
                  >
                    ×
                  </button>
                </div>

                <div className="mt-4">
                  {activeWordLoading ? (
                    <div className="rounded-xl border border-black/[.08] bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-300">
                      正在生成与短文相关的情境图...
                    </div>
                  ) : activeWordError ? (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
                      {activeWordError}
                    </div>
                  ) : activeWordImageUrl ? (
                    <div className="overflow-hidden rounded-xl border border-black/[.08] bg-zinc-50 dark:border-white/[.145] dark:bg-zinc-950">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeWordImageUrl}
                        alt={`${activeWord} 情境图`}
                        className="h-auto w-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  ) : (
                    <div className="rounded-xl border border-black/[.08] bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-300">
                      暂无图片。
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
