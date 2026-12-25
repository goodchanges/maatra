import excerpts from "../content/books/aloud.json";
import { isReadable, tokenize } from "./akshara";
import { syllables } from "./pages";
import type { BookId } from "./progress";

export type AloudLine = { number: number; text: string };

export function aloudPage(book: BookId, learned: ReadonlySet<string>) {
  const lines = excerpts[book]
    .map((text, index) => ({ number: index + 1, text }))
    .filter(({ text }) => syllables(tokenize(text)).every((s) => isReadable(s, learned)));
  return { lines, canOpen: lines.length >= 3 };
}
