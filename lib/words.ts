import { isReadable, toLatinDigits, type Syllable, type Token } from "./akshara.ts";

type Part = string | Syllable;
export type Word = {
  gap: string;
  parts: Part[];
  native: string;
  roman: string;
};

function trimPunctuation(text: string) {
  return text.replace(/^\p{P}+|\p{P}+$/gu, "");
}

// Whitespace separates words. Keep quotes and punctuation with the displayed
// word, but leave them off the standalone forms used in the letter guide.
export function splitWords(tokens: Token[]): Word[] {
  const words: Word[] = [];
  let parts: Part[] = [];
  let gap = "";
  function flush() {
    if (!parts.length) return;
    const native = parts.map((p) => typeof p === "string" ? p : p.native).join("");
    const roman = parts.map((p) => typeof p === "string" ? toLatinDigits(p) : p.roman).join("");
    words.push({ gap, parts, native: trimPunctuation(native), roman: trimPunctuation(roman) });
    parts = [];
    gap = "";
  }
  for (const token of tokens) {
    if (token.type === "syllable") parts.push(token.syllable);
    else {
      for (const part of token.text.split(/(\s+)/u)) {
        if (/\s/u.test(part)) {
          flush();
          gap += part;
        } else if (part) parts.push(part);
      }
    }
  }
  flush();
  return words;
}

export function examples(words: Word[], shapes: string[], known: ReadonlySet<string>) {
  const used = new Set<string>();
  return shapes.map((shape) => {
    const matches = words.filter((word) => word.parts.some((part) =>
      typeof part !== "string" && part.shapes.includes(shape) && isReadable(part, known)
    ));
    const example = matches.find((word) => !used.has(word.native)) ?? matches[0];
    if (example) used.add(example.native);
    return example;
  });
}
