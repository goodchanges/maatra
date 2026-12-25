"use client";

import Link from "next/link";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Playback } from "../../../components/MorphText";
import ReadingStep from "../../../components/ReadingStep";
import { progress, useProgress } from "../../../components/useProgress";
import { shapeSound, tokenize, type Token } from "../../../lib/akshara";
import { newLetters } from "../../../lib/letters";
import { coverage } from "../../../lib/order";
import { makePages, syllables } from "../../../lib/pages";
import { bookmark, type Progress } from "../../../lib/progress";
import { examples, splitWords } from "../../../lib/words";
import type { Book } from "../../catalog";
import common from "../../page.module.css";
import styles from "./reader.module.css";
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

function End({ learned, nextStory }: { learned: string[]; nextStory?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, []);
  const percent = nextStory && Math.round(100 * coverage(syllables(tokenize(nextStory)), new Set(learned)));
  return (
    <section className={styles.end}>
      <h1 ref={heading} tabIndex={-1}>
        {nextStory ? "You finished The snake song." : "You finished the opening of Koti Chennaya."}
      </h1>
      <p>You know {learned.length} letters.{nextStory && ` You can now read ${percent}% of Koti Chennaya.`}</p>
      <div className={common.actions}>
        {nextStory && <Link className={common.primary} href="/read/koti-chennaya-1">Read Koti Chennaya</Link>}
        <Link className={nextStory ? common.quiet : common.primary} href="/books">Books</Link>
      </div>
    </section>
  );
}

type PageProps = {
  book: Book;
  pages: Token[][];
  index: number;
  saved: Progress;
  move: (index: number) => void;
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
        progress.finish(book.id, index, pages.length);
        move(index + 1);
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

export default function Reader({ book, nextStory }: { book: Book; nextStory?: string }) {
  const saved = useProgress();
  const pages = useMemo(() => makePages(book.text, book.kind), [book]);
  const [position, move] = useState<number | null>(null);
  if (!saved) return null;
  const index = position ?? bookmark(saved, book.id, pages.length)?.current ?? 0;
  if (index === pages.length) return <End learned={saved.learned} nextStory={nextStory} />;
  return (
    <BookPage key={index} book={book} pages={pages} index={index} saved={saved}
      move={move} focus={position !== null} />
  );
}
