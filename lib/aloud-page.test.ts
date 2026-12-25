import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import lines from "../content/books/aloud.json";
import manifest from "../public/sounds/manifest.json";
import { tokenize } from "./akshara";
import { aloudPage } from "./aloud-page";
import { newLetters } from "./letters";
import { makePages, syllables } from "./pages";
import { bookIds, type BookId } from "./progress";
import { scenes } from "./proof";

const poem = "haavina-haadu";
const story = "koti-chennaya-1";
const source = (id: BookId) => readFileSync("content/books/" + id + ".txt", "utf8");

for (const id of bookIds) {
  it(id + " has four unique excerpts in print order with a recording for every word", () => {
    const book = source(id);
    let end = 0;
    expect(lines[id]).toHaveLength(4);
    for (const line of lines[id]) {
      const start = book.indexOf(line);
      expect(start).toBeGreaterThanOrEqual(end);
      expect(book.lastIndexOf(line)).toBe(start);
      end = start + line.length;
      for (const word of line.split(" ")) {
        const file = manifest[word as keyof typeof manifest];
        expect(file).toBeTruthy();
        expect(readFileSync("public/sounds/" + file).length).toBeGreaterThan(0);
      }
    }
  });
}

const paths: [string, boolean, BookId[], number, number][] = [
  ["proof", true, [], 0, 0],
  ["proof and poem", true, [poem], 4, 0],
  ["poem", false, [poem], 0, 0],
  ["proof, poem and story", true, [poem, story], 4, 4],
  ["poem and story", false, [poem, story], 3, 4],
  ["proof and story", true, [story], 3, 4],
  ["story", false, [story], 2, 4],
];

it.each(paths)("only offers complete lines after %s", (_, proof, books, verses, sentences) => {
  const learned = new Set(proof ? scenes.map((scene) => scene.shape) : []);
  for (const book of books) {
    const kind = book === poem ? "poem" : "story";
    const pages = makePages(source(book), kind);
    for (const i of pages.keys()) {
      for (const shape of newLetters(pages, i, learned, kind)) learned.add(shape);
    }
  }
  for (const id of bookIds) {
    const expected = id === poem ? verses : sentences;
    const page = aloudPage(id, learned);
    expect(page.lines).toHaveLength(expected);
    expect(page.canOpen).toBe(expected >= 3);
    // Keep the original number for the API even when a preceding line is hidden.
    expect(page.lines.map((line) => line.number)).toEqual(lines[id].flatMap((text, i) =>
      syllables(tokenize(text)).every((s) => s.shapes.every((shape) => learned.has(shape))) ? [i + 1] : []
    ));
    for (const line of page.lines) expect(line.text).toBe(lines[id][line.number - 1]);
  }
});
