import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { render, tokenize, toLatinDigits, type Token } from "./akshara";
import { newLetters } from "./letters";
import { coverage } from "./order";
import { makePages, syllables, type Kind } from "./pages";
import { scenes } from "./proof";
import storyEvents from "../content/books/koti-chennaya-1.events.json";

const read = (id: string) => readFileSync("content/books/" + id + ".txt", "utf8").trim().normalize("NFC");
const poem = read("haavina-haadu");
const story = read("koti-chennaya-1");
const proof = scenes.map((s) => s.shape);
const native = (page: Token[]) => page.map((t) => t.type === "syllable" ? t.syllable.native : t.text).join("");

describe("book pages", () => {
  it("keeps the retelling events within their parts of the 29-page opening", () => {
    // Check every event's page number again if the story's pagination ever changes.
    expect(makePages(story, "story")).toHaveLength(29);
    expect(storyEvents.parts.map((part) => part.pages)).toEqual([[1, 9], [10, 17], [18, 24], [25, 29]]);
    for (const { pages: [start, end], events } of storyEvents.parts) {
      for (const event of events) {
        expect(event.page).toBeGreaterThanOrEqual(start);
        expect(event.page).toBeLessThanOrEqual(end);
      }
    }
  });

  it("keeps all four verses with their original line breaks", () => {
    const pages = makePages(poem, "poem");
    expect(pages).toHaveLength(4);
    expect(pages.map(native)).toEqual(poem.split(/\r?\n\r?\n/));
    for (const page of pages) expect(native(page).split("\n")).toHaveLength(4);
  });

  it("keeps paragraphs separate and all 479 words in order within the roman limit", () => {
    const pages = makePages(story, "story");
    expect(pages).toHaveLength(29);
    const words = pages.map(native).join(" ").split(/\s+/);
    // The source has a standalone hyphen. Keep it in the round trip below.
    expect(words.filter((word) => /\p{L}/u.test(word))).toHaveLength(479);
    expect(story.endsWith("ಎಂಬವನು ಒಬ್ಬನಾಗಿದ್ದನು.")).toBe(true);
    expect(words).toEqual(story.split(/\s+/));
    const paragraphs = story.split(/\r?\n\r?\n/);
    expect(paragraphs).toHaveLength(10);
    for (const page of pages) {
      expect(render(page, new Set()).length).toBeLessThanOrEqual(220);
      expect(paragraphs.some((p) => p.includes(native(page)))).toBe(true);
    }
  });

  it("fits exactly 220, keeps quotes, and breaks a long sentence at clause boundaries", () => {
    const sentence = "a".repeat(217) + "!”";
    const first = "b".repeat(105) + ",";
    const second = "c".repeat(112) + ";";
    const text = sentence + " " + first + " " + second + " last?\n\nNext.";
    expect(makePages(text, "story").map(native)).toEqual([sentence, first + " " + second, "last?", "Next."]);
    const exact = "x".repeat(216) + ". A.";
    expect(makePages(exact, "story").map(native)).toEqual([exact]);
    expect(makePages("word ".repeat(80), "story").every((page) => native(page).length <= 220)).toBe(true);
  });
});

describe("new letters", () => {
  const repeat = (shape: string, n: number) => Array.from({ length: n }, () => tokenize(shape)).flat();
  it("looks four pages ahead, drops low local counts and breaks ties by local gain then code point", () => {
    const page = [...repeat("ರ", 4), ...repeat("ಕ", 3), ...repeat("ಮ", 2)];
    const pages = [page, repeat("ಮ", 20), [], [], repeat("ಕ", 2), repeat("ರ", 20)];
    const learned = new Set<string>();
    expect(newLetters(pages, 0, learned, "story")).toEqual(["ಕ", "ರ"]);
    expect(learned.size).toBe(0);
    expect(newLetters([page, repeat("ಕ", 1)], 0, learned, "story")).toEqual(["ರ", "ಕ"]);
    expect(newLetters([[...repeat("ರ", 3), ...repeat("ಕ", 3)]], 0, learned, "story")).toEqual(["ಕ", "ರ"]);
  });

  it("recalculates after unlocking a shape and fixes the limit before the first choice", () => {
    const page = [...repeat("ರ", 3), ...repeat("ರಾ", 4)];
    const known = Array.from({ length: 20 }, (_, i) => String(i));
    expect(newLetters([page], 0, new Set(known.slice(1)), "story")).toEqual(["ರ", "ಾ"]);
    expect(newLetters([page], 0, new Set(known), "story")).toEqual(["ರ"]);
    expect(newLetters([repeat("ರಾ", 5)], 0, new Set(), "poem")).toEqual([]);
  });
});

function walk(text: string, kind: Kind, start: string[]) {
  const pages = makePages(text, kind);
  const learned = new Set(start);
  const percents: number[] = [];
  const additions: string[][] = [];
  for (const [index, page] of pages.entries()) {
    const shapes = newLetters(pages, index, learned, kind);
    additions.push(shapes);
    for (const shape of shapes) {
      expect(learned.has(shape)).toBe(false);
      learned.add(shape);
    }
    // Check the actual text against an independent decision per syllable.
    const expected = page.map((token) => {
      if (token.type === "other") return toLatinDigits(token.text);
      const s = token.syllable;
      return s.shapes.every((shape) => learned.has(shape)) ? s.native : s.roman;
    }).join("");
    expect(render(page, learned)).toBe(expected);
    for (const s of syllables(tokenize(render(page, learned)))) {
      expect(s.shapes.every((shape) => learned.has(shape))).toBe(true);
    }
    percents.push(Math.round(coverage(syllables(page), learned) * 100));
  }
  return { percents, additions, learned: [...learned] };
}

it("applies the core rule on every page for all three starting sets", () => {
  const verses = walk(poem, "poem", proof);
  expect(verses.additions).toEqual([["ಬ", "ೆ", "ಲ"], ["ೀ", "ಳ", "ಹ"], ["ತ", "ನ್ನ"], ["ಎ", "ು", "ಸ"]]);
  expect(verses.percents).toEqual([68, 67, 79, 65]);
  expect(verses.learned).toHaveLength(20);
  walk(poem, "poem", []);
  walk(poem, "poem", verses.learned);
  walk(story, "story", proof);
  const after = walk(story, "story", verses.learned);
  const direct = walk(story, "story", []);
  expect([after.percents[0], after.percents[28], after.learned.length]).toEqual([65, 89, 32]);
  expect([direct.percents[0], direct.percents[28], direct.learned.length]).toEqual([8, 80, 26]);
});
