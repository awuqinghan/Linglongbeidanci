"use client";

import { useMemo, useState } from "react";
import { WORDS, type WordCard } from "./data/words";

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

export default function WordDeck({
  initialDeck,
}: {
  initialDeck?: WordCard[];
}) {
  const deck = useMemo(
    () => initialDeck ?? WORDS.slice(0, 10),
    [initialDeck],
  );
  const [phase, setPhase] = useState<"learn" | "quiz" | "done">("learn");

  const [learnIndex, setLearnIndex] = useState(0);

  const [quizIndex, setQuizIndex] = useState(0);
  const [quizOptions, setQuizOptions] = useState<string[][]>(() => []);
  const [pickedMeaning, setPickedMeaning] = useState<string | null>(null);

  const total = deck.length;

  const currentLearn: WordCard | undefined = deck[learnIndex];
  const currentQuiz: WordCard | undefined = deck[quizIndex];

  const hasPrevLearn = learnIndex > 0;
  const hasNextLearn = learnIndex < total - 1;

  const correctMeaning = currentQuiz?.meaning ?? "";
  const currentOptions = quizOptions[quizIndex] ?? [];
  const hasPicked = pickedMeaning !== null;
  const isCorrect = hasPicked && pickedMeaning === correctMeaning;

  function startQuiz() {
    const meanings = deck.map((w) => w.meaning);
    const optionsForEach = deck.map((w) => {
      const distractors = pickRandomUnique(
        meanings.filter((m) => m !== w.meaning),
        3,
      );
      return shuffle([w.meaning, ...distractors]);
    });

    setQuizOptions(optionsForEach);
    setQuizIndex(0);
    setPickedMeaning(null);
    setPhase("quiz");
  }

  function goNextQuiz() {
    if (quizIndex >= total - 1) {
      setPhase("done");
      return;
    }

    setQuizIndex((i) => i + 1);
    setPickedMeaning(null);
  }

  function restart() {
    window.location.reload();
  }

  return (
    <section className="mx-auto w-full">
      <div className="rounded-2xl border border-black/[.08] bg-white p-6 shadow-sm dark:border-white/[.145] dark:bg-black sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {total > 0 ? (
              <span>
                {phase === "learn" ? (
                  <>
                    {learnIndex + 1} / {total}
                  </>
                ) : phase === "quiz" ? (
                  <>
                    {quizIndex + 1} / {total}
                  </>
                ) : (
                  <>完成</>
                )}
              </span>
            ) : (
              <span>0 / 0</span>
            )}
          </div>
          <div className="text-xs text-zinc-600 dark:text-zinc-400">
            {phase === "learn" ? "学习" : phase === "quiz" ? "测验" : "结束"}
          </div>
        </div>

        <div className="mt-6 sm:mt-8">
          {phase === "learn" ? (
            currentLearn ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                        {currentLearn.word}
                      </h2>
                      {currentLearn.phonetic ? (
                        <span className="text-sm text-zinc-600 dark:text-zinc-400">
                          {currentLearn.phonetic}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
                      <span className="mr-2 inline-flex items-center rounded-full border border-black/[.08] px-2 py-0.5 text-xs font-medium text-zinc-700 dark:border-white/[.145] dark:text-zinc-300">
                        {currentLearn.pos}
                      </span>
                      <span className="font-medium">{currentLearn.meaning}</span>
                    </div>
                  </div>

                  <div className="hidden rounded-xl border border-black/[.08] bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-400 sm:block">
                    背完 10 张进入测验
                  </div>
                </div>

                {currentLearn.example ? (
                  <div className="rounded-xl border border-black/[.08] bg-zinc-50 p-4 text-sm leading-7 text-zinc-700 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-300">
                    <div className="mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      例句
                    </div>
                    <div className="space-y-2">
                      <div>{currentLearn.example}</div>
                      {currentLearn.exampleZh ? (
                        <div className="text-sm text-zinc-600 dark:text-zinc-400">
                          {currentLearn.exampleZh}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-zinc-600 dark:text-zinc-400">
                暂无单词卡片
              </div>
            )
          ) : phase === "quiz" ? (
            currentQuiz ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                        {currentQuiz.word}
                      </h2>
                      {currentQuiz.phonetic ? (
                        <span className="text-sm text-zinc-600 dark:text-zinc-400">
                          {currentQuiz.phonetic}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
                      <span className="mr-2 inline-flex items-center rounded-full border border-black/[.08] px-2 py-0.5 text-xs font-medium text-zinc-700 dark:border-white/[.145] dark:text-zinc-300">
                        {currentQuiz.pos}
                      </span>
                      <span className="font-medium">请选择正确的中文意思</span>
                    </div>
                  </div>

                  <div className="hidden rounded-xl border border-black/[.08] bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-400 sm:block">
                    选对/选错后再进入下一张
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
                          点击进入下一张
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
            ) : (
              <div className="py-10 text-center text-sm text-zinc-600 dark:text-zinc-400">
                暂无测验题目
              </div>
            )
          ) : (
            <div className="py-10 text-center">
              <div className="text-lg font-semibold tracking-tight">测验完成</div>
              <div className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                你已经完成了这 10 张单词的释义选择。
              </div>
            </div>
          )}
        </div>

        <div className="mt-8 flex items-center justify-between gap-3">
          {phase === "learn" ? (
            <>
              <button
                type="button"
                onClick={() => setLearnIndex((i) => Math.max(0, i - 1))}
                disabled={!hasPrevLearn}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-black/[.08] bg-white px-4 text-sm font-medium text-zinc-900 transition-colors hover:bg-black/[.04] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[.145] dark:bg-black dark:text-zinc-50 dark:hover:bg-white/[.06]"
                aria-label="上一张"
              >
                <span aria-hidden>←</span>
                上一张
              </button>

              {hasNextLearn ? (
                <button
                  type="button"
                  onClick={() =>
                    setLearnIndex((i) => Math.min(total - 1, i + 1))
                  }
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90"
                  aria-label="下一张"
                >
                  下一张
                  <span aria-hidden>→</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startQuiz}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90"
                  aria-label="开始测验"
                >
                  开始测验
                  <span aria-hidden>→</span>
                </button>
              )}
            </>
          ) : phase === "quiz" ? (
            <>
              <button
                type="button"
                disabled
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-black/[.08] bg-white px-4 text-sm font-medium text-zinc-900 opacity-50 dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
                aria-label="测验中"
              >
                测验中
              </button>

              <button
                type="button"
                onClick={goNextQuiz}
                disabled={!hasPicked}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="下一张"
              >
                下一张
                <span aria-hidden>→</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={restart}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:opacity-90"
                aria-label="重新开始"
              >
                重新开始
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
