import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { tokenize } from "./akshara";
import { newLetters } from "./letters";
import { makePages } from "./pages";
import { scenes } from "./proof";
import { examples, splitWords } from "./words";

it("keeps spacing and punctuation for display and strips outer punctuation for examples", () => {
  const words = splitWords(tokenize("“ರಾಜ!”  (ಒಬ್ಬ),\nಅಕ್ಷರ. ೧೯೦೪"));
  expect(words.map(({ native }) => native)).toEqual(["ರಾಜ", "ಒಬ್ಬ", "ಅಕ್ಷರ", "೧೯೦೪"]);
  expect(words.map(({ roman }) => roman)).toEqual(["raaja", "obba", "akshara", "1904"]);
  expect(words.map(({ gap }) => gap)).toEqual(["", "  ", "\n", " "]);
  expect(words[0].parts.at(-1)).toBe("!”");
  expect(splitWords(tokenize("one-two..."))[0].native).toBe("one-two");
});

it("chooses the first readable, unused example for each new shape", () => {
  const pages = makePages(readFileSync("content/books/haavina-haadu.txt", "utf8"), "poem");
  const known = new Set(scenes.map((scene) => scene.shape));
  const expected = [["baagila", "naagarahaave", "biladali"], ["nee", "haladiya", "hedeyanu"]];
  for (const [index, words] of expected.entries()) {
    const shapes = newLetters(pages, index, known, "poem");
    for (const shape of shapes) known.add(shape);
    expect(examples(splitWords(pages[index]), shapes, known).map((w) => w?.roman)).toEqual(words);
  }
});

it("skips an unreadable syllable and reuses a word only if necessary", () => {
  const words = splitWords(tokenize("ರಾಜ ರ"));
  expect(examples(words, ["ರ"], new Set(["ರ"]))[0]?.roman).toBe("ra");
  const one = splitWords(tokenize("ರಾಜ."));
  expect(examples(one, ["ರ", "ಾ"], new Set(["ರ", "ಾ"])).map((w) => w?.roman)).toEqual(["raaja", "raaja"]);
});
