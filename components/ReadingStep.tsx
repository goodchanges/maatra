"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Token } from "../lib/akshara";
import styles from "../app/page.module.css";
import MorphText, { type Playback } from "./MorphText";
import { progress } from "./useProgress";

type Props = {
  playback?: Playback;
  scene?: number;
  page?: number;
  label: string;
  focus: boolean;
  tokens: Token[];
  learned: string[];
  introducing: string[];
  onLearn?: (shapes: string[]) => void;
  next: () => void;
  back?: () => void;
  header?: ReactNode;
  extraAction?: ReactNode;
  footer: (known: ReadonlySet<string>) => ReactNode;
};

function runningChanges(section: HTMLElement | null) {
  return section?.getAnimations({ subtree: true })
    .filter((a) => a.pending || a.playState === "running") ?? [];
}

// Mount a fresh step for each scene or book page. The proof can replay its
// own sequence while the same changes also enter the reader's shared set.
export default function ReadingStep({
  scene, page, label, focus, tokens, learned, introducing, onLearn = progress.learn,
  next, back, header, extraAction, footer, playback,
}: Props) {
  const section = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(introducing.length === 0);
  const known = new Set(revealed ? [...learned, ...introducing] : learned);

  useLayoutEffect(() => {
    if (focus) section.current?.focus();
  }, [focus]);

  useEffect(() => {
    if (revealed) return;
    const change = window.setTimeout(() => setRevealed(true), 1000);
    return () => window.clearTimeout(change);
  }, [revealed]);

  useLayoutEffect(() => {
    if (!revealed || !introducing.length) return;
    const changes = runningChanges(section.current);
    if (!changes.length) {
      onLearn(introducing);
      return;
    }

    // Back may unmount this step before the incoming letters are visible.
    let active = true;
    Promise.allSettled(changes.map((change) => change.finished)).then(() => {
      if (active) onLearn(introducing);
    });
    return () => { active = false; };
  }, [revealed, introducing, onLearn]);

  const advance = useCallback(() => {
    if (!revealed) {
      setRevealed(true);
      return;
    }
    // Follow the actual morph. Reduced motion has no running animations.
    if (runningChanges(section.current).length) return;
    next();
  }, [next, revealed]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === "ArrowLeft" && back) {
        event.preventDefault();
        back();
        return;
      }
      const control = event.target instanceof HTMLElement && event.target.closest("button, a");
      if (event.key === "ArrowRight" || (!control && ["Enter", " "].includes(event.key))) {
        event.preventDefault();
        advance();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, back]);

  return (
    <section ref={section} tabIndex={-1} data-scene={scene} data-page={page} aria-label={label}>
      {header}
      <MorphText playback={playback} tokens={tokens} learned={known} introducing={introducing} />
      <div className={styles.actions}>
        <button className={styles.primary} onClick={advance}>Keep reading</button>
        {back && <button className={styles.quiet} onClick={back}>Back</button>}
        {extraAction}
      </div>
      {footer(known)}
    </section>
  );
}
