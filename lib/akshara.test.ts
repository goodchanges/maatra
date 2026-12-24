import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isReadable, render, tokenize, type Token } from "./akshara";

function syllables(tokens: Token[]) {
  return tokens.flatMap((t) => t.type === "syllable" ? [t.syllable] : []);
}

function original(tokens: Token[]) {
  return tokens.map((t) => t.type === "other" ? t.text : t.syllable.native).join("");
}

describe("Kannada syllables", () => {
  it.each([
    ["ರಾಜ", ["ರಾ", "ಜ"], ["raa", "ja"]],
    ["ಒಂದು", ["ಒಂ", "ದು"], ["on", "du"]],
    ["ಊರಲ್ಲಿ", ["ಊ", "ರ", "ಲ್ಲಿ"], ["oo", "ra", "lli"]],
    ["ಒಬ್ಬ", ["ಒ", "ಬ್ಬ"], ["o", "bba"]],
    ["ಇದ್ದ", ["ಇ", "ದ್ದ"], ["i", "dda"]],
    ["ಕನ್ನಡ", ["ಕ", "ನ್ನ", "ಡ"], ["ka", "nna", "da"]],
    ["ಅಕ್ಷರ", ["ಅ", "ಕ್ಷ", "ರ"], ["a", "ksha", "ra"]],
    ["ಅಂಬರ", ["ಅಂ", "ಬ", "ರ"], ["am", "ba", "ra"]],
    ["ಸಂತೋಷ", ["ಸಂ", "ತೋ", "ಷ"], ["san", "to", "sha"]],
    ["ಅಚ್ಚು", ["ಅ", "ಚ್ಚು"], ["a", "cchu"]],
    ["ಅವನ್", ["ಅ", "ವ", "ನ್"], ["a", "va", "n"]],
  ] as const)("splits and spells %s", (word, native, roman) => {
    const units = syllables(tokenize(word));
    expect(units.map((s) => s.native)).toEqual(native);
    expect(units.map((s) => s.roman)).toEqual(roman);
  });

  it("separates clusters, signs, marks and final viramas into learnable shapes", () => {
    const units = syllables(tokenize("ಲ್ಲಿ ನ್ ಒಂ ಕ್ಷ"));
    expect(units.map((s) => s.shapes)).toEqual([
      ["ಲ್ಲ", "ಿ"], ["ನ", "್"], ["ಒ", "ಂ"], ["ಕ್ಷ"],
    ]);
  });

  it("treats a three-consonant cluster and its final virama separately", () => {
    const native = "ರ್ಕ್ಸ್";
    const cluster = native.slice(0, -1);
    expect(syllables(tokenize(native))).toEqual([
      { native, shapes: [cluster, "್"], roman: "rks" },
    ]);
    expect(render(tokenize(native), new Set([cluster]))).toBe("rks");
  });

  it("matches the full consonant and vowel spelling tables", () => {
    const rows = [
      ["ಕ ಖ ಗ ಘ ಙ ಚ ಛ ಜ ಝ ಞ", "ka kha ga gha nga cha chha ja jha nya"],
      ["ಟ ಠ ಡ ಢ ಣ ತ ಥ ದ ಧ ನ", "ta tha da dha na ta tha da dha na"],
      ["ಪ ಫ ಬ ಭ ಮ ಯ ರ ಱ ಲ ಳ", "pa pha ba bha ma ya ra ra la la"],
      ["ೞ ವ ಶ ಷ ಸ ಹ", "la va sha sha sa ha"],
      ["ಅ ಆ ಇ ಈ ಉ ಊ ಋ ಎ ಏ ಐ ಒ ಓ ಔ", "a aa i ee u oo ru e e ai o o au"],
    ];
    for (const [text, roman] of rows) {
      expect(render(tokenize(text), new Set())).toBe(roman);
    }
    const signs = [..."ಾಿೀುೂೃೆೇೈೊೋೌ"];
    const spellings = signs.map((sign) => render(tokenize("ಕ" + sign), new Set()));
    expect(spellings).toEqual("kaa ki kee ku koo kru ke ke kai ko ko kau".split(" "));
  });

  it("normalizes split vowel signs before parsing", () => {
    const word = "ಸಂತೋಷ";
    const decomposed = word.normalize("NFD");
    expect(decomposed).not.toBe(word);
    expect(tokenize(decomposed)).toEqual(tokenize(word));
    expect(original(tokenize(decomposed))).toBe(word);
  });

  it.each(["\u200c", "\u200d"])("keeps %j in native text only", (joiner) => {
    const native = "ಲ್ಲಿ".split("").join(joiner);
    expect(syllables(tokenize(native))).toEqual([
      { native, shapes: ["ಲ್ಲ", "ಿ"], roman: "lli" },
    ]);
    expect(render(tokenize(native), new Set(["ಲ್ಲ", "ಿ"]))).toBe(native);
  });

  it("keeps a nukta on its consonant", () => {
    const base = "ಕ" + "\u0cbc";
    expect(syllables(tokenize(base))).toEqual([{ native: base, shapes: [base], roman: "ka" }]);
  });

  it("uses c only before a joined ch or chh", () => {
    expect(syllables(tokenize("ಚ್ಚ")).map((s) => s.roman)).toEqual(["ccha"]);
    expect(render(tokenize("ಚ" + "್" + "ಛ"), new Set())).toBe("cchha");
    expect(render(tokenize("ಚ" + "್" + "ಕ"), new Set())).toBe("chka");
  });

  it("handles anusvara according to the following letter or word boundary", () => {
    for (const next of ["ಪ", "ಫ", "ಬ", "ಭ", "ಮ", ".", " ", ""]) {
      expect(syllables(tokenize("ಅಂ" + next))[0].roman).toBe("am");
    }
    expect(syllables(tokenize("ಅಂ" + "ಕ"))[0].roman).toBe("an");
  });

  it("spells visarga and counts it as a mark", () => {
    const mark = "\u0c83";
    const native = "ಅ" + mark;
    expect(syllables(tokenize(native))).toEqual([
      { native, shapes: ["ಅ", mark], roman: "ah" },
    ]);
  });

  it("leaves whitespace, punctuation, digits, Latin and unknown input intact", () => {
    const text = " !?\nabc 012 \u0ce6\u0cef 🙂\u200c\u200d\t";
    const tokens = tokenize(text);
    expect(tokens.every((token) => token.type === "other")).toBe(true);
    expect(original(tokens)).toBe(text);
    expect(render(tokens, new Set())).toBe(text);
    expect(tokenize("")).toEqual([]);
  });
});

describe("reading", () => {
  const tokens = tokenize("ಒಂದು ಊರಲ್ಲಿ ಒಬ್ಬ ರಾಜ ಇದ್ದ");

  it("starts in English letters and switches only readable syllables", () => {
    expect(render(tokens, new Set())).toBe("ondu ooralli obba raaja idda");
    expect(render(tokens, new Set(["ರ", "ಾ", "ಜ"]))).toBe("ondu ooರlli obba ರಾಜ idda");
  });

  it("requires the whole cluster and the vowel sign", () => {
    const [unit] = syllables(tokenize("ಲ್ಲಿ"));
    for (const known of [["ಲ್ಲ"], ["ಲ", "್", "ಿ"], ["ಿ"]]) {
      expect(isReadable(unit, new Set(known))).toBe(false);
      expect(render(tokenize(unit.native), new Set(known))).toBe("lli");
    }
    expect(isReadable(unit, new Set(unit.shapes))).toBe(true);
  });
});

describe("Koti Chennaya", () => {
  const text = readFileSync(new URL("../content/source/koti-chennaya.txt", import.meta.url), "utf8");
  const tokens = tokenize(text);
  const units = syllables(tokens);

  it("round-trips the whole book, including when fully learned", () => {
    expect(text.startsWith("ಕೋಟಿ ಚೆನ್ನಯ")).toBe(true);
    expect(original(tokens)).toBe(text.normalize("NFC"));
    expect(render(tokens, new Set(units.flatMap((s) => s.shapes)))).toBe(text);
  });

  it("has an English spelling for every base, sign and mark in the book", () => {
    const characters = new Set(text.match(/[\u0c82\u0c83\u0c85-\u0cb9\u0cbe-\u0ccc\u0cde]/gu));
    for (const char of characters) {
      const attached = /[\u0c82\u0c83\u0cbe-\u0ccc]/u.test(char);
      const probe = attached ? "ಕ" + char : char;
      const [unit] = syllables(tokenize(probe));
      expect(unit?.native, probe).toBe(probe);
      expect(unit.roman, probe).toMatch(/^[a-z]+$/);
      if (attached) expect(unit.roman, probe).not.toBe("ka");
    }
    expect(units.filter((s) => !/^[a-z]+$/.test(s.roman))).toEqual([]);
  });

  it("preserves only the two extra vowel signs outside valid syllables", () => {
    const other = tokens.flatMap((t) => t.type === "other" ? [t.text] : []).join("");
    expect(other.match(/[\u0c80-\u0ce5]/gu)).toEqual(["\u0cbe", "\u0cc7"]);
    for (const pair of ["\u0cbf\u0cbe", "\u0cc6\u0cc7"]) {
      expect(text).toContain(pair);
    }
  });
});
