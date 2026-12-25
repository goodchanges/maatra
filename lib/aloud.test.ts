import { expect, it } from "vitest";
import cases from "../checks/aloud-cases.json";
import lines from "../content/books/aloud.json";
import { matchWords } from "./aloud";

it("agrees with every word decision in the recorded Bulbul cases", () => {
  expect(cases).toHaveLength(87);
  expect(cases.flatMap((example) => example.words)).toHaveLength(290);
  for (const [index, example] of cases.entries()) {
    const line = lines[example.book as keyof typeof lines][example.line - 1];
    expect(matchWords(line, example.heard), `case ${index + 1}, ${example.how}`).toEqual(example.words);
  }
});

it("leaves all words dark when there are no Kannada syllables", () => {
  for (const answer of ["", "hello I can't read this"]) {
    expect(matchWords("ಎರಗುವೆ ನಿನಗೆ", answer)).toEqual([false, false]);
  }
});

it("matches repeated speech without charging extra words to their neighbours", () => {
  expect(matchWords("ಎರಗುವೆ ನಿನಗೆ", "ಎರಗುವೆ ಎರಗುವೆ ನಿನಗೆ ನಿನಗೆ")).toEqual([true, true]);
});

it.each([
  ["ರಾಗಾ", "ರಾಗ"], ["ಲ್ಲಿ", "ಲಿ"], ["ಥ", "ತ"],
  ["ಳ", "ಲ"], ["ಣ", "ನ"], ["ಶ", "ಸ"], ["ಷ", "ಸ"],
])("accepts %s and %s as the same sound", (printed, heard) => {
  expect(matchWords(printed, heard)).toEqual([true]);
  expect(matchWords(heard, printed)).toEqual([true]);
});

it("counts extra syllables inside a word and cannot reuse a spoken word twice", () => {
  const word = "ನಿನಗೆ";
  const split = word.slice(0, 2) + " " + word.slice(2);
  expect(matchWords(word, split)).toEqual([true]);
  expect(matchWords(word, split.replace(" ", " ಥ "))).toEqual([false]);
  expect(matchWords(word + " " + word, word).filter(Boolean)).toHaveLength(1);
});
