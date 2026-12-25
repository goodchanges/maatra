"use client";

import Link from "next/link";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Playback } from "../../../components/MorphText";
import ReadingStep from "../../../components/ReadingStep";
import { progress, useProgress } from "../../../components/useProgress";
import story from "../../../content/books/koti-chennaya-1.events.json";
import { shapeSound, tokenize, type Token } from "../../../lib/akshara";
import { aloudPage } from "../../../lib/aloud-page";
import { newLetters } from "../../../lib/letters";
import { coverage } from "../../../lib/order";
import { makePages, syllables } from "../../../lib/pages";
import { bookmark, type Progress } from "../../../lib/progress";
import { examples, splitWords } from "../../../lib/words";
import type { Book } from "../../catalog";
import common from "../../page.module.css";
import styles from "./reader.module.css";
import Retell from "./Retell";
import { usePageAudio } from "./usePageAudio";

function NewLetters({ shapes, known, tokens, playback }: {
  playback: Playback;
  shapes: string[]; known: ReadonlySet<string>; tokens: Token[];
}) {
  if (!shapes.length) return null;
  const visible = shapes.every((shape) => known.has(shape));
  const words = examples(splitWords(tokens), shapes, new Set([...known, ...shapes]));
  return (
    <div className={styles.guide} style={{ visibility: visible ? "visible" : "hidden" }}>
      <p>New on this page</p>
      <ul>
        {shapes.map((shape, i) => (
          <li key={shape}>
            <span lang="kn">{/^\p{M}/u.test(shape) ? "◌" + shape : shape}</span>
            <span>
              {shapeSound(shape)}, as in{" "}
              <button className={styles.example} type="button"
                data-playing={playback.playing === "example-" + i || undefined}
                onClick={() => playback.play(words[i].native, "example-" + i)}>
                {words[i].roman}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function End({ id, learned, nextStory }: { id: Book["id"]; learned: string[]; nextStory?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, []);
  const known = new Set(learned);
  const { canOpen } = aloudPage(id, known);
  const percent = nextStory && Math.round(100 * coverage(syllables(tokenize(nextStory)), known));
  return (
    <section className={styles.end}>
      <h1 ref={heading} tabIndex={-1}>
        {nextStory ? "You finished The snake song." : "You finished the opening of Koti Chennaya."}
      </h1>
      <p>You know {learned.length} letters.{nextStory && ` You can now read ${percent}% of Koti Chennaya.`}</p>
      <div className={common.actions}>
        {canOpen && <Link className={common.primary} href={`/read/${id}/aloud`}>
          Read a page with no English letters
        </Link>}
        {nextStory && <Link className={canOpen ? common.quiet : common.primary} href="/read/koti-chennaya-1">
          Read Koti Chennaya
        </Link>}
        <Link className={nextStory || canOpen ? common.quiet : common.primary} href="/books">Books</Link>
      </div>
    </section>
  );
}

type PageProps = {
  book: Book;
  pages: Token[][];
  index: number;
  saved: Progress;
  move: (index: number, pendingPart?: number) => void;
  focus: boolean;
};

function BookPage({ book, pages, index, saved, move, focus }: PageProps) {
  // Freeze the first visit's selection before recording it. Learning these
  // shapes must not trigger a second round of suggestions on this page.
  const [shapes] = useState(() => {
    const visited = bookmark(saved, book.id, pages.length)?.seen ?? 0;
    return index < visited ? [] : newLetters(pages, index, new Set(saved.learned), book.kind);
  });

  useLayoutEffect(() => {
    if (shapes.length) progress.remember(book.id, index, pages.length);
    else progress.open(book.id, index, pages.length);
  }, [book.id, index, pages.length, shapes]);

  const onLearn = useCallback((letters: string[]) => {
    progress.open(book.id, index, pages.length, letters);
  }, [book.id, index, pages.length]);

  const playback = usePageAudio(pages[index]);
  const label = `Page ${index + 1} of ${pages.length}`;
  return (
    <ReadingStep
      page={index + 1}
      label={label}
      focus={focus}
      tokens={pages[index]}
      learned={saved.learned}
      introducing={shapes}
      playback={playback}
      onLearn={onLearn}
      next={() => {
        const pendingPart = progress.finish(book.id, index, pages.length);
        move(index + 1, pendingPart);
      }}
      back={index > 0 ? () => move(index - 1) : undefined}
      header={
        <header className={styles.top}>
          <div>
            <Link href="/books">Books</Link>
            <span>{label}</span>
          </div>
          {index === 0 && <p>Tap any word to hear it.</p>}
        </header>
      }
      footer={(known) => (
        <NewLetters shapes={shapes} known={known} tokens={pages[index]} playback={playback} />
      )}
    />
  );
}

type ReaderProps = { book: Book; nextStory?: string };

export default function Reader(props: ReaderProps) {
  const saved = useProgress();
  return saved && <ReadingSession {...props} saved={saved} />;
}

function ReadingSession({ book, nextStory, saved }: ReaderProps & { saved: Progress }) {
  const pages = useMemo(() => makePages(book.text, book.kind), [book]);
  // Start from the bookmark once. Completing a check must save progress
  // immediately while leaving the result on screen until the reader moves.
  const [{ index, pendingPart, focus }, show] = useState(() => {
    const mark = bookmark(saved, book.id, pages.length);
    return { index: mark?.current ?? 0, pendingPart: mark?.pendingPart, focus: false };
  });
  function move(index: number, pendingPart?: number) {
    show({ index, pendingPart, focus: true });
  }

  const part = story.parts.find((item) => item.part === pendingPart);
  if (part) {
    const complete = () => progress.completeRetelling(book.id, pages.length);
    function leave(target: number) {
      complete();
      move(target);
    }
    return <Retell part={part} onComplete={complete}
      onContinue={() => leave(part.pages[1])} onPage={(page) => leave(page - 1)} />;
  }
  if (index === pages.length) return <End id={book.id} learned={saved.learned} nextStory={nextStory} />;
  return (
    <BookPage key={index} book={book} pages={pages} index={index} saved={saved}
      move={move} focus={focus} />
  );
}
