"use client";

import Link from "next/link";
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useProgress } from "../../../../components/useProgress";
import { tokenize } from "../../../../lib/akshara";
import { aloudPage, type AloudLine } from "../../../../lib/aloud-page";
import type { BookId } from "../../../../lib/progress";
import common from "../../../page.module.css";
import reader from "../reader.module.css";
import { usePageAudio } from "../usePageAudio";
import { useReadingVoice, type Status } from "./useReadingVoice";
import styles from "./aloud.module.css";

const messages: Partial<Record<Status, string>> = {
  checking: "Listening…",
  all: "You read it.",
  some: "Tap a dark word to hear it, then try again.",
  miss: "We didn't catch that. Try again a little louder.",
  failed: "We couldn't check it this time.",
  denied: "We couldn't use the microphone. Tap a word to hear it, and read on.",
};

function End({ poem, count }: { poem: boolean; count: number }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, []);
  return (
    <section className={styles.end}>
      <h1 ref={heading} tabIndex={-1}>{count === 0
        ? "That was a whole page with no English letters."
        : `You read ${count} ${count === 1 ? "word" : "words"} with no English letters.`}</h1>
      <div className={common.actions}>
        {poem && <Link className={common.primary} href="/read/koti-chennaya-1">Read Koti Chennaya</Link>}
        <Link className={poem ? common.quiet : common.primary} href="/books">Books</Link>
      </div>
    </section>
  );
}

function Lines({ book, lines, onFinish }: {
  book: BookId;
  lines: AloudLine[];
  onFinish: (count: number) => void;
}) {
  const [index, setIndex] = useState(0);
  const [lit, setLit] = useState(() => lines.map((line) => line.text.split(" ").map(() => false)));
  const tokens = useMemo(() => tokenize(lines.map((line) => line.text).join(" ")), [lines]);
  const audio = usePageAudio(tokens);
  const voice = useReadingVoice(book, lines[index].number, lit[index], (marked) =>
    setLit((old) => old.map((row, i) => i === index ? marked : row)));
  const { status, checked } = voice;
  const acceptAfter = useRef(0);
  const current = useRef<HTMLParagraphElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const followControl = useRef(false);
  useLayoutEffect(() => {
    acceptAfter.current = performance.now() + 500;
    if (index > 0) current.current?.focus();
  }, [index]);

  // The focused button can disappear while permission or the response is pending.
  // Follow it only if focus fell back to the body and the reader hasn't moved on.
  useLayoutEffect(() => {
    if (status === "ready" || status === "waiting" || status === "checking") return;
    if (followControl.current && document.activeElement === document.body) {
      buttons.current?.querySelector("button")?.focus();
    }
  }, [status]);

  function next() {
    voice.reset();
    audio.stop();
    if (index === lines.length - 1) onFinish(lit.flat().filter(Boolean).length);
    else setIndex(index + 1);
  }

  const recording = status === "recording";
  const waiting = status === "waiting";
  const advance = status === "all" || status === "failed" || status === "denied";
  const retry = status === "miss" || status === "some" || status === "failed";
  const count = lit[index].filter(Boolean).length;
  const total = lit[index].length;
  return (
    <section className={styles.page} onFocus={(event) => {
      followControl.current = buttons.current?.contains(event.target) ?? false;
    }}>
      <header className={reader.top}>
        <div>
          <Link href="/books">Books</Link>
          <span>{book === "haavina-haadu" ? "The snake song" : "Koti Chennaya"}</span>
        </div>
      </header>
      <h1>This page has no English letters.</h1>
      <p className={styles.intro}>Every line is from the book you just read. Read it aloud.</p>
      <div className={styles.lines} lang="kn">
        {lines.map(({ number, text }, i) => (
          <p key={number} data-line={number} aria-current={i === index ? "step" : undefined}
            ref={i === index ? current : null} tabIndex={-1}>
            {text.split(" ").map((word, j) => {
              const id = number + "-" + j;
              return (
                <Fragment key={id}>
                  {j > 0 && " "}
                  <button data-word="" data-heard={lit[i][j] || undefined}
                    data-playing={audio.playing === id || undefined}
                    disabled={waiting || recording} onClick={() => audio.play(word, id)}>
                    {word}
                  </button>
                </Fragment>
              );
            })}
          </p>
        ))}
      </div>
      <div data-controls="" className={styles.controls} onClickCapture={(event) => {
        if (performance.now() < acceptAfter.current) event.stopPropagation();
      }}>
        <div className={styles.status} role="status">
          {recording ? <span className={styles.timer} role="timer">
            0:{String(voice.seconds).padStart(2, "0")} of 0:12
          </span> : messages[status]}
          <span className={styles.sr}>{count} of {total} {total === 1 ? "word" : "words"} heard</span>
        </div>
        <div ref={buttons} className={styles.buttons}>
          {recording && <button className={common.primary} onClick={voice.stop}>Done</button>}
          {(status === "ready" || waiting || retry) && (
            <button className={status === "failed" ? common.quiet : common.primary}
              disabled={waiting} onClick={() => {
                audio.stop();
                void voice.start();
              }}>
              {waiting ? "Waiting for microphone…" : retry ? "Try again" : "Read it aloud"}
            </button>
          )}
          {!recording && status !== "checking" && (
            <button className={advance ? common.primary : common.quiet} onClick={next}>
              {index === lines.length - 1 ? "Finish" : "Next line"}
            </button>
          )}
        </div>
      </div>
      <p className={styles.note}>{checked
        ? "Checked by Sarvam's Saaras."
        : "Your voice goes to Sarvam's Saaras to become text. Maatra doesn't save it."}</p>
    </section>
  );
}

export default function Aloud({ book }: { book: BookId }) {
  const saved = useProgress();
  const [count, setCount] = useState<number | null>(null);
  if (!saved) return null;
  if (count !== null) return <End poem={book === "haavina-haadu"} count={count} />;
  const { lines, canOpen } = aloudPage(book, new Set(saved.learned));
  if (!canOpen) {
    const first = saved.learned.length === 0;
    return (
      <section className={styles.end}>
        <h1>This page opens when you know enough letters.</h1>
        <div className={common.actions}>
          <Link className={common.primary} href={first ? "/" : `/read/${book}`}>
            {first ? "Start with nine letters" : book === "haavina-haadu" ? "Read The snake song" : "Read Koti Chennaya"}
          </Link>
        </div>
      </section>
    );
  }
  return <Lines book={book} lines={lines} onFinish={setCount} />;
}
