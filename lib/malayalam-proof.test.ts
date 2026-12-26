import { expect, it } from "vitest";
import proof from "../content/proof.ml.json";
import { isReadable, render } from "./akshara";
import { scenes, splitMalayalam } from "./malayalam-proof";
import { syllables } from "./pages";

const shapes = new Set(proof.scenes.map(scene => scene.shape));

it("splits every Malayalam name and board into just the supplied shapes without changing the text", () => {
  expect(shapes.size).toBe(9);
  expect([...shapes].filter(shape => /^\p{M}/u.test(shape))).toHaveLength(2);
  for (const name of [...Object.values(proof.words), ...proof.places.map(place => place.native)]) {
    const units = splitMalayalam(name);
    expect(units.map(unit => unit.native).join("")).toBe(name);
    for (const unit of units) {
      expect(unit.native).toMatch(/^\p{L}\p{M}?$/u);
      expect(unit.shapes).toEqual([...unit.native]);
      expect(unit.shapes.every(shape => shapes.has(shape))).toBe(true);
    }
  }
});

it("changes at least one whole syllable in each scene and waits for every shape", () => {
  const known = new Set<string>();
  expect(scenes).toHaveLength(9);
  for (const [index, { tokens, shape }] of scenes.entries()) {
    expect(shape).toBe(proof.scenes[index].shape);
    const before = new Set(known);
    known.add(shape);
    const units = syllables(tokens);
    expect(units.some(unit => !isReadable(unit, before) && isReadable(unit, known)), String(index + 1)).toBe(true);
    for (const learned of [before, known]) {
      const expected = tokens.map(token => {
        if (token.type === "other") return token.text;
        const { native, roman } = token.syllable;
        return [...native].every(letter => learned.has(letter)) ? native : roman;
      });
      expect(render(tokens, learned)).toBe(expected.join(""));
    }
  }
});

it("keeps the English spelling at first and leaves no English letters in any name after scene nine", () => {
  const words = new Map(Object.entries(proof.words));
  for (const [index, { tokens }] of scenes.entries()) {
    const { text } = proof.scenes[index];
    expect(render(tokens, new Set())).toBe(text.replace(/[{}|]/g, ""));
    expect(render(tokens, shapes)).toBe(text.replace(/\{([^}]+)\}/g, (_, spelling: string) =>
      words.get(spelling.replaceAll("|", ""))!
    ));
    expect(syllables(tokens).every(unit => isReadable(unit, shapes))).toBe(true);
  }
});
