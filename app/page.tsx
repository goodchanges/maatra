"use client";

import { useEffect, useState } from "react";
import MorphText from "../components/MorphText";
import { places, scenes } from "../lib/proof";
import styles from "./page.module.css";

function Story({ index, move }: { index: number; move: (index: number) => void }) {
  const [revealed, setRevealed] = useState(false);
  const { tokens, shape } = scenes[index];
  const learned = new Set(scenes.slice(0, index + Number(revealed)).map((s) => s.shape));

  useEffect(() => {
    const change = window.setTimeout(() => setRevealed(true), 1000);
    return () => window.clearTimeout(change);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === "ArrowLeft" && index > 0) {
        event.preventDefault();
        move(index - 1);
        return;
      }
      if (event.target instanceof HTMLElement && event.target.closest("button")) return;
      if (["Enter", " ", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        move(index + 1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, move]);

  return (
    <section data-scene={index + 1} aria-label={`Scene ${index + 1} of ${scenes.length}`}>
      {index === 0 && (
        <p className={styles.intro}>Read this out loud in your head. Keep going when the letters change.</p>
      )}
      <MorphText tokens={tokens} learned={learned} introducing={shape} />
      <div className={styles.actions}>
        <button className={styles.primary} onClick={() => move(index + 1)}>Keep reading</button>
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

  function answer(read: boolean) {
    if (read) setCount(count + 1);
    setChecked(false);
    setIndex(index + 1);
  }

  if (index === places.length) {
    return (
      <section className={styles.finish}>
        <h1>{result(count)}</h1>
        <div className={styles.boards}>
          {places.map((place) => <Board place={place} revealed key={place.native} />)}
        </div>
        <button className={styles.primary} onClick={restart}>Start again</button>
      </section>
    );
  }

  return (
    <section className={styles.challenge}>
      <h1>These are real places in and around Bengaluru. What does this one say?</h1>
      <Board key={index} place={places[index]} revealed={checked} />
      <div className={styles.actions}>
        {checked ? (
          <>
            <button className={styles.primary} onClick={() => answer(true)}>I read it</button>
            <button className={styles.quiet} onClick={() => answer(false)}>Not quite</button>
          </>
        ) : (
          <button className={styles.primary} onClick={() => setChecked(true)}>Check</button>
        )}
      </div>
    </section>
  );
}

export default function Page() {
  const [scene, setScene] = useState(0);
  return (
    <main className={styles.reader}>
      {scene < scenes.length
        ? <Story key={scene} index={scene} move={setScene} />
        : <Stations restart={() => setScene(0)} />}
    </main>
  );
}
