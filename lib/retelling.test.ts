import { expect, it } from "vitest";
import story from "../content/books/koti-chennaya-1.events.json";
import { prismRequest, readAnswers } from "./retelling";

const first = story.parts[0];
const sample = "He went hunting.";

it("asks one noul per event with exactly the tested context and wording", () => {
  const request = prismRequest(first, sample);
  expect(request.model).toBe("sarvam-prism");
  expect(request.state).toBe("The story: " + first.summary + "\n\nWhat the reader remembered: " + sample);
  expect(Object.keys(request.questions)).toEqual(["hunt", "thorn", "faint", "carried"]);
  expect(request.questions.hunt).toEqual({
    type: "noul",
    instructions: "Look only at what the reader remembered. Does it include this event, in any words or language, even if names or details are missing? Event: The Ballala went hunting.",
  });
});

const noul = (p: number) => ({ type: "noul" as const, noul: p });
const answers = { faint: noul(0.49999), thorn: noul(0.5), carried: noul(1), hunt: noul(0) };

it("matches by id and includes the cut-off itself", () => {
  expect(readAnswers(first, answers)).toEqual(["thorn", "carried"]);
});

it("fails the whole check for missing or invalid evidence", () => {
  expect(() => readAnswers(first, {})).toThrow();
  for (const p of [-0.1, 1.01, Number.NaN]) {
    expect(() => readAnswers(first, { ...answers, hunt: noul(p) })).toThrow();
  }
});
