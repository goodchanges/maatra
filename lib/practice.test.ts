import { expect, it } from "vitest";
import kn from "../content/proof.kn.json";
import ml from "../content/proof.ml.json";
import { isReadable, render } from "./akshara";
import * as malayalam from "./malayalam-proof";
import { syllables } from "./pages";
import * as kannada from "./proof";

for (const [language, data, proof] of [
  ["Kannada", kn, kannada],
  ["Malayalam", ml, malayalam],
] as const) {
  it(language + " practice uses only familiar names and the original nine shapes", () => {
    expect(proof.scenes).toHaveLength(9);
    expect(data.practice).toBeDefined();
    const shapes = new Set(proof.scenes.map(scene => scene.shape));
    const words = new Map(Object.entries(data.words));
    const units = syllables(proof.practice);
    const parts = [...data.practice.matchAll(/\{([^}]+)\}/g)].flatMap(match => match[1].split("|"));
    expect(units.map(unit => unit.roman)).toEqual(parts);
    expect(units.every(unit => isReadable(unit, shapes))).toBe(true);
    expect(render(proof.practice, shapes)).toBe(data.practice.replace(/\{([^}]+)\}/g, (_, spelling: string) =>
      words.get(spelling.replaceAll("|", ""))!
    ));
  });

  it(language + " keeps all sign names out of the story and practice", () => {
    const known = new Set<string>();
    for (const { shape, tokens } of [...proof.scenes, { shape: null, tokens: proof.practice }]) {
      if (shape) known.add(shape);
      for (const { native, english } of data.places) {
        expect(render(tokens, known)).not.toContain(native);
        expect(render(tokens, new Set()).toLowerCase()).not.toContain(english.toLowerCase());
      }
    }
  });
}

it("shows the Kannada i sign 13 times and va 7 times before the signs", () => {
  const known = new Set<string>();
  const seen = kannada.scenes.flatMap(({ shape, tokens }) => {
    known.add(shape);
    return syllables(tokens).filter(unit => isReadable(unit, known));
  });
  const shapes = [...seen, ...syllables(kannada.practice)].flatMap(unit => unit.shapes);
  expect(shapes.filter(shape => shape === "ಿ")).toHaveLength(13);
  expect(shapes.filter(shape => shape === "ವ")).toHaveLength(7);
});
