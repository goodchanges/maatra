"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isReadable, toLatinDigits, type Syllable, type Token } from "../lib/akshara";
import { splitWords } from "../lib/words";
import styles from "./MorphText.module.css";

export type Playback = {
  play: (native: string, id: string) => void;
  playing: string | null;
};

type Props = {
  lang?: "kn" | "ml";
  playback?: Playback;
  tokens: Token[];
  learned: ReadonlySet<string>;
  introducing: string[];
};

function Letter({ lang, syllable, fresh, hinted, onHint }: {
  lang: string;
  syllable: Syllable;
  fresh: boolean;
  hinted: boolean;
  onHint: () => void;
}) {
  const unit = useRef<HTMLSpanElement>(null);
  const outgoing = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!fresh || !unit.current || !outgoing.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = outgoing.current.getBoundingClientRect().width;
    const to = unit.current.getBoundingClientRect().width;
    const animation = unit.current.animate(
      [{ width: from + "px" }, { width: to + "px" }],
      { duration: 700, easing: "cubic-bezier(.4,0,.2,1)" },
    );
    return () => animation.cancel();
  }, [fresh]);

  return (
    <span ref={unit} className={styles.unit} data-native={syllable.native} data-fresh={fresh || undefined}>
      {fresh && <span aria-hidden ref={outgoing} className={styles.outgoing} data-roman={syllable.roman} />}
      <button type="button" lang={lang} onClick={onHint} className={styles.letter}>
        <span>{syllable.native}</span>
      </button>
      {hinted && <span role="status" className={styles.hint}>{syllable.roman}</span>}
    </span>
  );
}

// Let the browser wrap the wider spellings once. Keep only the resulting
// breaks, so each line can contract as the letters change and spaces stay even.
function useLineBreaks(tokens: Token[]) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const text = paragraph.current!;
    const words = [...text.querySelectorAll<HTMLElement>("[data-before]")];
    let previousWidth = 0;
    let previousSize = "";
    function measure() {
      previousWidth = text.getBoundingClientRect().width;
      previousSize = getComputedStyle(text).fontSize;
      text.dataset.measuring = "";
      const tops = words.map((word) => word.getBoundingClientRect().top);
      for (let i = 1; i < words.length; i++) {
        const br = words[i].previousElementSibling!;
        br.toggleAttribute("data-break", tops[i] - tops[i - 1] > 1);
      }
      delete text.dataset.measuring;
    }
    measure();
    const resize = new ResizeObserver(() => {
      if (text.getBoundingClientRect().width !== previousWidth ||
          getComputedStyle(text).fontSize !== previousSize) measure();
    });
    resize.observe(text);
    resize.observe(text.querySelector("[data-em]")!);
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      resize.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [tokens]);
  return paragraph;
}

export default function MorphText({ lang = "kn", tokens, learned, introducing, playback }: Props) {
  const paragraph = useLineBreaks(tokens);
  const [hint, setHint] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function showHint(id: string) {
    window.clearTimeout(timer.current);
    setHint(id);
    timer.current = window.setTimeout(() => setHint(null), 2000);
  }

  const before = new Set(learned);
  const after = new Set(learned);
  for (const shape of introducing) {
    before.delete(shape);
    after.add(shape);
  }

  return (
    <p ref={paragraph} className={styles.text}>
      <span data-em="" aria-hidden className={styles.em} />
      {splitWords(tokens).map(({ gap, parts, native, roman }, index) => {
        const spelling = (known: ReadonlySet<string>) => parts.map((part) => {
          if (typeof part === "string") return toLatinDigits(part);
          return isReadable(part, known) ? part.native : part.roman;
        }).join("");
        const hasLetters = parts.some((part) => typeof part !== "string");
        const wordId = "word-" + index;
        const play = () => playback?.play(native, wordId);
        return (
          <Fragment key={index}>
            {gap}
            {index > 0 && <br data-hard={gap.includes("\n") || undefined} />}
            <span className={styles.word} data-word={hasLetters ? "" : undefined}
              data-playing={playback?.playing === wordId || undefined}
              data-before={spelling(before)} data-after={spelling(after)}>
              {playback && native && (
                <button type="button" className={styles.hear} aria-label={`Hear ${roman}`} onClick={play} />
              )}
              <span className={styles.ink}>
                {parts.map((part, i) => {
                  if (typeof part === "string") return toLatinDigits(part);
                  if (!isReadable(part, learned)) return part.roman;
                  const id = index + "-" + i;
                  return (
                    <Letter key={id} lang={lang} syllable={part} fresh={!isReadable(part, before)}
                      hinted={hint === id} onHint={() => { showHint(id); play(); }} />
                  );
                })}
              </span>
            </span>
          </Fragment>
        );
      })}
    </p>
  );
}
