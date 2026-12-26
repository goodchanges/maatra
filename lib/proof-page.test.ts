import { expect, it } from "vitest";
import { cases, letters } from "../checks/page-cases.json";
import { tokenize } from "./akshara";
import { pageText } from "./page";
import { syllables } from "./pages";
import { proofPagePercent, scenes } from "./proof";

const sample = pageText(cases[0].blocks);

it("predicts 22% of the 1924 sample from the proof scenes", () => {
  expect(proofPagePercent(sample)).toBe(22);
});

it("predicts zero when none of the shapes are in the proof", () => {
  const first = syllables(tokenize(sample))[0];
  expect(scenes.some(scene => first.shapes.includes(scene.shape))).toBe(false);
  expect(proofPagePercent(first.native)).toBe(0);
});

it("uses the reader's actual shapes when the proof finishes", () => {
  expect(proofPagePercent(sample, new Set(letters.twenty))).toBe(49);
});
