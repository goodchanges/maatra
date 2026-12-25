import { render, tokenize, type Syllable, type Token } from "./akshara.ts";

export type Kind = "poem" | "story";

export function syllables(tokens: Token[]): Syllable[] {
  return tokens.flatMap((token) => token.type === "syllable" ? [token.syllable] : []);
}

const limit = 220;
const none = new Set<string>();

function storyPages(paragraph: string): Token[][] {
  const pages: Token[][] = [];
  let current: Token[] = [];
  let length = 0;

  // Prefer entire sentences, then clauses. Only break at ordinary word
  // boundaries if a single clause cannot fit on an empty page.
  function add(text: string, level: "sentence" | "clause" | "word") {
    const tokens = tokenize(text);
    const size = render(tokens, none).length;
    if (size > limit && level !== "word") {
      if (level === "sentence") {
        for (const clause of text.split(/(?<=[,;])\s+/u)) add(clause, "clause");
      } else {
        for (const word of text.split(/\s+/u)) add(word, "word");
      }
      return;
    }
    if (current.length && length + 1 + size > limit) {
      pages.push(current);
      current = [];
      length = 0;
    }
    if (current.length) {
      current.push({ type: "other", text: " " });
      length++;
    }
    current.push(...tokens);
    length += size;
  }

  for (const sentence of paragraph.split(/(?<=[.!?]["'”’]?)\s+/u)) add(sentence, "sentence");
  if (current.length) pages.push(current);
  return pages;
}

export function makePages(text: string, kind: Kind): Token[][] {
  const blocks = text.trim().split(/\r?\n\s*\r?\n/u).filter(Boolean);
  return kind === "poem" ? blocks.map(tokenize) : blocks.flatMap(storyPages);
}
