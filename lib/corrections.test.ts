import { expect, it } from "vitest";
import { applyCorrections } from "./corrections";

it("applies the list in order, preserving surrounding text and literal punctuation", () => {
  expect(applyCorrections("One.\n\nTwo  words.", [
    { from: "One.", to: "One!" },
    { from: "Two", to: "$&" },
  ])).toBe("One!\n\n$&  words.");
});

it("names a missing source phrase", () => {
  expect(() => applyCorrections("other words", [{ from: "absent.", to: "new" }])).toThrow("absent.");
});

it("names repeated phrases, including overlapping matches", () => {
  for (const text of ["aba aba", "ababa"]) {
    expect(() => applyCorrections(text, [{ from: "aba", to: "new" }])).toThrow("aba");
  }
});
