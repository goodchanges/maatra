"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Token } from "../lib/akshara";
import ReadingStep from "./ReadingStep";
import styles from "../app/page.module.css";

type Place = { native: string; english: string };
type Boards = {
  lang: "kn" | "ml";
  places: Place[];
  savedPageLink?: ReactNode;
};
type Props = Boards & {
  scenes: { shape: string; tokens: Token[] }[];
  practice: Token[];
  returning?: boolean;
  onLearn?: (shapes: string[]) => void;
};

function Board({ lang, place, revealed }: { lang: string; place: Place; revealed: boolean }) {
  return (
    <div className={styles.station} data-board="">
      <div className={styles.sign}>
        <div lang={lang}>{place.native}</div>
        <div className={styles.strip} aria-live="polite">
          {revealed && <span>{place.english}</span>}
        </div>
      </div>
    </div>
  );
}

function result(count: number) {
  if (count === 0) return "You read 0 of 4 place names this time. Take another look at them together.";
  const score = count === 4 ? "all 4" : count + " of 4";
  return "You just read " + score + " place names in a script you couldn't read when you opened this page.";
}

function Stations({ lang, places, savedPageLink, restart }: Boards & { restart: () => void }) {
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const [checked, setChecked] = useState(false);

  const heading = useRef<HTMLHeadingElement>(null);
  const readButton = useRef<HTMLButtonElement>(null);
  const acceptAfter = useRef(0);

  useLayoutEffect(() => {
    // A second tap at the same coordinates can hit a newly mounted button.
    acceptAfter.current = performance.now() + 500;
    if (checked) readButton.current?.focus();
    else heading.current?.focus();
  }, [index, checked]);

  function check() {
    if (performance.now() >= acceptAfter.current) setChecked(true);
  }

  function answer(read: boolean) {
    if (performance.now() < acceptAfter.current) return;
    if (read) setCount(count + 1);
    setChecked(false);
    setIndex(index + 1);
  }

  if (index === places.length) {
    return (
      <section className={styles.finish}>
        <h1 ref={heading} tabIndex={-1}>{result(count)}</h1>
        <div className={styles.boards}>
          {places.map((place) => <Board lang={lang} place={place} revealed key={place.native} />)}
        </div>
        {lang === "ml" && <p className={styles.intro}>Maatra&apos;s books are in Kannada. They work the same way.</p>}
        <div className={styles.actions}>
          <Link className={styles.primary} prefetch={false} href="/books">Read a Kannada book</Link>
          {savedPageLink}
          <button className={styles.quiet} onClick={restart}>Start again</button>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.challenge}>
      <h1 ref={heading} tabIndex={-1}>
        {lang === "ml" ? "These are real places. What does this one say?"
          : "These are real places in and around Bengaluru. What does this one say?"}
      </h1>
      <Board lang={lang} key={index} place={places[index]} revealed={checked} />
      <div className={styles.actions}>
        {checked ? (
          <>
            <button ref={readButton} className={styles.primary} onClick={() => answer(true)}>I read it</button>
            <button className={styles.quiet} onClick={() => answer(false)}>Not quite</button>
          </>
        ) : (
          <button className={styles.primary} onClick={check}>Check</button>
        )}
      </div>
    </section>
  );
}

export default function Proof({ scenes, practice, returning = false, onLearn, ...boards }: Props) {
  const { lang } = boards;
  // Back from practice revisits the last scene with its final letter already visible.
  const [position, setScene] = useState<number | "review" | null>(null);
  const index = position === "review" ? scenes.length - 1 : position ?? 0;
  const practicing = index === scenes.length;
  const acceptAfter = useRef(0);
  // Keep scene 1 still when its first letter is added to storage.
  const [showBooks] = useState(returning);

  useLayoutEffect(() => {
    if (practicing) acceptAfter.current = performance.now() + 500;
  }, [practicing]);

  function move(direction: 1 | -1) {
    if (practicing && performance.now() < acceptAfter.current) return;
    setScene(practicing && direction === -1 ? "review" : index + direction);
  }

  if (index > scenes.length) return <Stations {...boards} restart={() => setScene(0)} />;
  const shape = practicing || position === "review" ? undefined : scenes[index].shape;
  const learned = scenes.slice(0, shape ? index : scenes.length).map(scene => scene.shape);
  return (
    <ReadingStep
      key={index}
      lang={lang}
      onLearn={onLearn}
      scene={practicing ? undefined : index + 1}
      label={practicing ? "Practice before the signs" : `Scene ${index + 1} of ${scenes.length}`}
      focus={position !== null}
      tokens={practicing ? practice : scenes[index].tokens}
      learned={learned}
      introducing={shape ? [shape] : []}
      next={() => move(1)}
      back={index > 0 ? () => move(-1) : undefined}
      header={(practicing || index === 0) && (
        <p className={styles.intro}>
          {practicing ? "No new letters this time. Read it once before the signs."
            : "Read this out loud in your head. Keep going when the letters change."}
        </p>
      )}
      extraAction={index === 0 && (
        <>
          {lang === "kn" && (showBooks || position !== null) && (
            <Link className={styles.quiet} href="/books" prefetch={false}>Books</Link>
          )}
          <Link className={styles.quiet} href={lang === "kn" ? "/malayalam" : "/"} prefetch={false}>
            {lang === "kn" ? "Already read Kannada? Try it in Malayalam." : "Already read Malayalam? Try it in Kannada."}
          </Link>
        </>
      )}
      footer={(known) => (
        <ul className={styles.gained} aria-label="Letters gained" lang={lang}>
          {[...known].map((letter) => (
            <li key={letter} className={letter === shape ? styles.newLetter : undefined}>
              {/^\p{M}/u.test(letter) ? "◌" + letter : letter}
            </li>
          ))}
        </ul>
      )}
    />
  );
}
