"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isReadable, toLatinDigits, type Syllable, type Token } from "../lib/akshara";
import styles from "./MorphText.module.css";

type Props = {
  tokens: Token[];
  learned: ReadonlySet<string>;
  introducing: string[];
};

// Keep punctuation with its word, including quotes before the first syllable.
function words(tokens: Token[]) {
  const result: (string | Syllable)[][] = [[]];
  for (const token of tokens) {
    if (token.type === "syllable") {
      result.at(-1)!.push(token.syllable);
    } else {
      for (const part of toLatinDigits(token.text).split(/(\s+)/)) {
        if (part && /\s/.test(part)) result.push([part], []);
        else if (part) result.at(-1)!.push(part);
      }
    }
  }
  return result;
}

function Letter({ syllable, fresh, hinted, onHint }: {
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
      <button type="button" lang="kn" onClick={onHint} className={styles.letter}>
        <span>{syllable.native}</span>
      </button>
      {hinted && <span role="status" className={styles.hint}>{syllable.roman}</span>}
    </span>
  );
}

export default function MorphText({ tokens, learned, introducing }: Props) {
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
    <p className={styles.text}>
      {words(tokens).map((word, index) => {
        if (word.every((part) => typeof part === "string")) return word.join("");
        const spelling = (known: ReadonlySet<string>) => word.map((part) => {
          if (typeof part === "string") return part;
          return isReadable(part, known) ? part.native : part.roman;
        }).join("");

        return (
          <span key={index} className={styles.word} data-word=""
            data-before={spelling(before)} data-after={spelling(after)}>
            <span className={styles.ink}>
              {word.map((part, i) => {
                if (typeof part === "string") return part;
                if (!isReadable(part, learned)) return part.roman;
                const id = index + "-" + i;
                return (
                  <Letter key={id} syllable={part} fresh={!isReadable(part, before)}
                    hinted={hint === id} onHint={() => showHint(id)} />
                );
              })}
            </span>
          </span>
        );
      })}
    </p>
  );
}
