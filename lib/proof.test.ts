import { describe, expect, it } from "vitest";
import proof from "../content/proof.kn.json";
import { isReadable, render, tokenize, type Token } from "./akshara";
import { scenes } from "./proof";

const syllables = (tokens: Token[]) =>
  tokens.flatMap((token) => token.type === "syllable" ? [token.syllable] : []);

describe("the valley story", () => {
  it("pairs every English syllable with one Kannada syllable and keeps the supplied spelling", () => {
    const names = new Map(Object.entries(proof.words));
    const seen = new Set<string>();
    for (const [index, { text }] of proof.scenes.entries()) {
      for (const [, word] of text.matchAll(/\{([^}]+)\}/g)) {
        const parts = word.split("|");
        const name = parts.join("");
        seen.add(name);
        const native = names.get(name);
        expect(native, name).toBeDefined();
        expect(syllables(tokenize(native!)), name).toHaveLength(parts.length);
      }
      expect(render(scenes[index].tokens, new Set())).toBe(text.replace(/[{}|]/g, ""));
    }
    expect(seen).toEqual(new Set(names.keys()));
  });

  it("introduces one new shape that unlocks at least three occurrences per scene", () => {
    expect(scenes).toHaveLength(9);
    const learned = new Set<string>();
    for (const { shape, tokens } of scenes) {
      expect(learned.has(shape)).toBe(false);
      const before = new Set(learned);
      learned.add(shape);
      const changed = syllables(tokens).filter((s) => !isReadable(s, before) && isReadable(s, learned));
      expect(changed.length, shape).toBeGreaterThanOrEqual(3);
    }
  });

  it("uses only introduced shapes before and after each change", () => {
    const learned = new Set<string>();
    for (const { shape, tokens } of scenes) {
      for (const visible of [learned, new Set([...learned, shape])]) {
        const shown = syllables(tokenize(render(tokens, visible)));
        for (const s of shown) {
          expect(s.shapes.every((part) => visible.has(part)), s.native).toBe(true);
        }
      }
      learned.add(shape);
    }
  });

  it("unlocks every syllable on all four station boards", () => {
    const learned = new Set(scenes.map(({ shape }) => shape));
    expect(proof.places).toHaveLength(4);
    for (const { native } of proof.places) {
      const tokens = tokenize(native);
      expect(tokens.every((token) => token.type === "syllable")).toBe(true);
      expect(render(tokens, learned)).toBe(native);
    }
  });
});
