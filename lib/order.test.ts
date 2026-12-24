import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tokenize, type Syllable } from "./akshara";
import { coverage, learningOrder, nextShape } from "./order";

const ka: Syllable = { native: "ಕ", shapes: ["ಕ"], roman: "ka" };
const ra: Syllable = { native: "ರ", shapes: ["ರ"], roman: "ra" };
const raa: Syllable = { native: "ರಾ", shapes: ["ರ", "ಾ"], roman: "raa" };
const am: Syllable = { native: "ಅಂ", shapes: ["ಅ", "ಂ"], roman: "am" };
const om: Syllable = { native: "ಒಂ", shapes: ["ಒ", "ಂ"], roman: "om" };

describe("learning order", () => {
  it("counts readable occurrences and requires every shape", () => {
    const text = [ka, ra, raa, raa];
    expect(coverage(text, new Set())).toBe(0);
    expect(coverage(text, new Set(["ರ"]))).toBe(1 / 4);
    expect(coverage(text, new Set(["ರ", "ಾ"]))).toBe(3 / 4);
    expect(coverage(text, new Set(["ರ", "ಾ", "ಕ"]))).toBe(1);
  });

  it("prefers more immediate gains even over a more frequent shape", () => {
    const text = [ra, raa, raa, raa, ka, ka];
    expect(nextShape(text, new Set())).toBe("ಕ");
    const learned = new Set(["ರ"]);
    expect(nextShape(text, learned)).toBe("ಾ");
    expect(learned).toEqual(new Set(["ರ"]));
  });

  it("breaks equal gains by frequency in unreadable syllables", () => {
    expect(nextShape([ka, ra, raa], new Set())).toBe("ರ");
    expect(nextShape([am, om], new Set())).toBe("ಂ");
  });

  it("breaks a remaining tie by code point regardless of input order", () => {
    expect(learningOrder([ra, ka])).toEqual(["ಕ", "ರ"]);
    expect(learningOrder([ka, ra])).toEqual(["ಕ", "ರ"]);
  });

  it("stops at the requested limit or when nothing is left", () => {
    const text = [ka, ra, raa, raa];
    expect(learningOrder(text, 0)).toEqual([]);
    expect(learningOrder(text, 2)).toEqual(["ರ", "ಾ"]);
    expect(learningOrder(text, 20)).toEqual(["ರ", "ಾ", "ಕ"]);
    expect(nextShape(text, new Set(["ಕ", "ರ", "ಾ"]))).toBeNull();
    expect(nextShape([], new Set())).toBeNull();
    expect(learningOrder([])).toEqual([]);
    expect(coverage([], new Set())).toBe(1);
  });
});

it("orders the full book in under two seconds and reaches full coverage without backtracking", () => {
  const text = readFileSync(new URL("../content/source/koti-chennaya.txt", import.meta.url), "utf8");
  const book = tokenize(text).flatMap((t) => t.type === "syllable" ? [t.syllable] : []);
  const start = performance.now();
  const order = learningOrder(book);
  expect(performance.now() - start).toBeLessThan(2000);

  const learned = new Set<string>();
  let previous = coverage(book, learned);
  expect(previous).toBe(0);
  for (const shape of order) {
    expect(learned.has(shape)).toBe(false);
    learned.add(shape);
    const current = coverage(book, learned);
    expect(current).toBeGreaterThanOrEqual(previous);
    previous = current;
  }
  expect(previous).toBe(1);
  expect(nextShape(book, learned)).toBeNull();
});
