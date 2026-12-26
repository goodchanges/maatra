"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import ReadingStep from "../components/ReadingStep";
import { useProgress } from "../components/useProgress";
import { useSavedPage } from "../components/useSavedPage";
import { places, proofPagePercent, scenes } from "../lib/proof";
import styles from "./page.module.css";

function Board({ place, revealed }: { place: (typeof places)[number]; revealed: boolean }) {
  return (
    <div className={styles.station} data-board="">
      <div className={styles.sign}>
        <div lang="kn">{place.native}</div>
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

function SavedPageLink() {
  const text = useSavedPage();
  const progress = useProgress();
  if (!text || !progress) return null;

  const percent = proofPagePercent(text, new Set(progress.learned));
  return (
    <Link className={styles.quiet} prefetch={false} href="/page">
      See your page: you can now read {percent}% of it
    </Link>
  );
}

function Stations({ restart }: { restart: () => void }) {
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
          {places.map((place) => <Board place={place} revealed key={place.native} />)}
        </div>
        <div className={styles.actions}>
          <Link className={styles.primary} prefetch={false} href="/books">Read a Kannada book</Link>
          <SavedPageLink />
          <button className={styles.quiet} onClick={restart}>Start again</button>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.challenge}>
      <h1 ref={heading} tabIndex={-1}>These are real places in and around Bengaluru. What does this one say?</h1>
      <Board key={index} place={places[index]} revealed={checked} />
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

function Proof({ returning }: { returning: boolean }) {
  const [position, setScene] = useState<number | null>(null);
  const index = position ?? 0;
  // Keep scene 1 still when its first letter is added to storage.
  const [showBooks] = useState(returning);

  if (index === scenes.length) return <Stations restart={() => setScene(0)} />;
  const { tokens, shape } = scenes[index];
  return (
    <ReadingStep
      key={index}
      scene={index + 1}
      label={`Scene ${index + 1} of ${scenes.length}`}
      focus={position !== null}
      tokens={tokens}
      learned={scenes.slice(0, index).map((s) => s.shape)}
      introducing={[shape]}
      next={() => setScene(index + 1)}
      back={index > 0 ? () => setScene(index - 1) : undefined}
      header={index === 0 && (
        <p className={styles.intro}>Read this out loud in your head. Keep going when the letters change.</p>
      )}
      extraAction={index === 0 && (showBooks || position !== null) && (
        <Link className={styles.quiet} href="/books" prefetch={false}>Books</Link>
      )}
      footer={(known) => (
        <ul className={styles.gained} aria-label="Letters gained" lang="kn">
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

export default function Page() {
  const saved = useProgress();
  return (
    <main className={styles.reader}>
      {saved && <Proof returning={saved.learned.length > 0} />}
    </main>
  );
}
