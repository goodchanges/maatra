import type { Token } from "./akshara.ts";
import type { Kind } from "./pages.ts";

export function newLetters(pages: Token[][], index: number, learned: ReadonlySet<string>, kind: Kind): string[] {
  const limit = kind === "poem" ? 3 : learned.size < 20 ? 2 : 1;
  const minimum = kind === "poem" ? 2 : 3;
  const known = new Set(learned);
  const selected: string[] = [];
  const window = pages.slice(index, index + 5);

  while (selected.length < limit) {
    const scores = new Map<string, { here: number; soon: number }>();
    for (const [offset, tokens] of window.entries()) {
      for (const token of tokens) {
        if (token.type !== "syllable") continue;
        // Only a syllable with one distinct missing shape can be unlocked.
        const missing = new Set(token.syllable.shapes.filter((shape) => !known.has(shape)));
        if (missing.size !== 1) continue;
        const [shape] = missing;
        const score = scores.get(shape) ?? { here: 0, soon: 0 };
        if (offset === 0) score.here++;
        score.soon++;
        scores.set(shape, score);
      }
    }

    const best = [...scores]
      .filter(([, score]) => score.here >= minimum)
      .sort(([a, x], [b, y]) => y.soon - x.soon || y.here - x.here || (a < b ? -1 : 1))[0];
    if (!best) break;
    selected.push(best[0]);
    known.add(best[0]);
  }
  return selected;
}
