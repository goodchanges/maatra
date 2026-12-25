import { render, tokenize, toLatinDigits } from "./akshara.ts";
import { coverage, nextShape } from "./order.ts";
import { syllables } from "./pages.ts";

export function renderPage(text: string, learned: ReadonlySet<string>) {
  const tokens = tokenize(text);
  for (const token of tokens) {
    // Photos can leave stray Kannada marks outside a recognized syllable.
    if (token.type === "other") token.text = toLatinDigits(token.text).replace(/[\u0c80-\u0cff]/gu, "");
  }
  return render(tokens, learned);
}

export function pageStats(text: string, learned: ReadonlySet<string>) {
  const units = syllables(tokenize(text));
  const missing = new Set(units.flatMap((unit) => unit.shapes).filter((s) => !learned.has(s)));
  const known = new Set(learned);
  const current = coverage(units, known);
  while (coverage(units, known) < 0.8) {
    const shape = nextShape(units, known);
    if (!shape) break;
    known.add(shape);
  }
  return {
    syllables: units.length,
    percent: units.length ? Math.round(100 * current) : 0,
    lettersToMost: known.size - learned.size,
    lettersToAll: missing.size,
  };
}
