"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import MorphText from "../components/MorphText";
import { places, scenes } from "../lib/proof";
import styles from "./page.module.css";

function Story({ index, move, focusOnMount }: {
  index: number;
  move: (index: number) => void;
  focusOnMount: boolean;
}) {
  const section = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(false);
  const { tokens, shape } = scenes[index];
  const learned = new Set(scenes.slice(0, index + Number(revealed)).map((s) => s.shape));

  useLayoutEffect(() => {
    if (focusOnMount) section.current?.focus();
  }, [focusOnMount]);

  useEffect(() => {
    if (revealed) return;
    const change = window.setTimeout(() => setRevealed(true), 1000);
    return () => window.clearTimeout(change);
  }, [revealed]);

  const advance = useCallback(() => {
    if (!revealed) {
      setRevealed(true);
      return;
    }
    // Follow the actual morph. Reduced motion has no running animations.
    const animations = section.current?.getAnimations({ subtree: true });
    if (animations?.some((a) => a.pending || a.playState === "running")) return;
    move(index + 1);
  }, [index, move, revealed]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === "ArrowLeft" && index > 0) {
        event.preventDefault();
        move(index - 1);
        return;
      }
      const onButton = event.target instanceof HTMLElement && event.target.closest("button");
      if (event.key === "ArrowRight" || (!onButton && ["Enter", " "].includes(event.key))) {
        event.preventDefault();
        advance();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, index, move]);

  return (
    <section ref={section} tabIndex={-1} data-scene={index + 1} aria-label={`Scene ${index + 1} of ${scenes.length}`}>
      {index === 0 && (
        <p className={styles.intro}>Read this out loud in your head. Keep going when the letters change.</p>
      )}
      <MorphText tokens={tokens} learned={learned} introducing={shape} />
      <div className={styles.actions}>
        <button className={styles.primary} onClick={advance}>Keep reading</button>
        {index > 0 && <button className={styles.quiet} onClick={() => move(index - 1)}>Back</button>}
      </div>
      <ul className={styles.gained} aria-label="Letters gained" lang="kn">
        {[...learned].map((letter) => (
          <li key={letter} className={letter === shape ? styles.newLetter : undefined}>
            {/^\p{M}/u.test(letter) ? "◌" + letter : letter}
          </li>
        ))}
      </ul>
    </section>
  );
}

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
        <button className={styles.primary} onClick={restart}>Start again</button>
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

export default function Page() {
  // A return to scene 1 should receive focus, unlike the initial page load.
  const [position, setScene] = useState<number | null>(null);
  const scene = position ?? 0;
  return (
    <main className={styles.reader}>
      {scene < scenes.length
        ? <Story key={scene} index={scene} move={setScene} focusOnMount={position !== null} />
        : <Stations restart={() => setScene(0)} />}
    </main>
  );
}
