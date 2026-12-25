import { expect, it } from "vitest";
import { cases, letters } from "../checks/page-cases.json";
import { orderedSyllables, pageStats, pageText, renderPage } from "./page";
import { tokenize } from "./akshara";
import { readablePercent } from "./order";
import { syllables } from "./pages";

const [first, last] = letters.nine;
const almost = (first + " ").repeat(400) + last;
it.each([
  { readable: 400, text: almost, learned: [first], percent: 99 },
  { readable: 1, text: almost, learned: [last], percent: 1 },
  { readable: 0, text: almost, learned: [], percent: 0 },
  { readable: 401, text: almost, learned: [first, last], percent: 100 },
  { readable: 0, text: "", learned: [], percent: 0 },
])("shows $percent% for $readable readable syllables (case %#)", ({ text, learned, percent }) => {
  const known = new Set(learned);
  const units = syllables(tokenize(text));
  expect(units).toHaveLength(text ? 401 : 0);
  expect(pageStats(text, known).percent).toBe(percent);
  expect(readablePercent(units, known)).toBe(percent);
});

it.each(cases)("matches the supplied results for $name", ({ blocks, expected }) => {
  const text = pageText(blocks);
  const none = new Set<string>();
  expect(renderPage(text, none)).not.toMatch(/[\u0c80-\u0cff]/u);
  const start = pageStats(text, none);
  expect(start.syllables).toBe(expected.syllables);
  if (!expected.percent) return;
  expect(start.percent).toBe(expected.percent.none);
  expect(start.lettersToMost).toBe(expected.lettersToMost.none);
  for (const key of ["nine", "twenty"] as const) {
    const learned = new Set(letters[key]);
    expect(pageStats(text, learned)).toEqual({
      syllables: expected.syllables,
      percent: expected.percent[key],
      lettersToMost: expected.lettersToMost[key],
      lettersToAll: expected.lettersToAll[key],
    });
    expect([...learned]).toEqual(letters[key]);
  }
});

it("counts the printed syllables found in order without reusing a match", () => {
  const printedCases = cases.filter((c) => c.printed);
  expect(printedCases).toHaveLength(2);
  for (const { blocks, printed, foundInOrder } of printedCases) {
    expect(orderedSyllables(printed!, pageText(blocks))).toEqual(foundInOrder);
  }
});

function block(text: string, reading_order = 1, layout_tag = "paragraph") {
  return { text, reading_order, layout_tag };
}

it("orders text blocks, preserves lines and omits every image description", () => {
  const blocks = [block("last", 4), block("photo", 1, "image"), block("first\nline", 2), block("drawing", 3, "image")];
  expect(pageText(blocks)).toBe("first\nline\n\nlast");
  expect(blocks[0].text).toBe("last");
});

it("extracts table text with separate cells and rows, decoding entities", () => {
  const table = '<table><tr><th title=">">A &amp; B</th><th>C</th></tr>' +
    '<tr><td><b>1</b></td><td><script>ignore()</script>2</td></tr></table>';
  expect(pageText([block(table, 1, "table")])).toBe("A & B C\n1 2");
});

it("keeps ordinary blocks as literal text even when they look like HTML", () => {
  const literal = '<img src=x onerror="alert(1)"> &amp; <b>Title</b>';
  expect(renderPage(pageText([block(literal)]), new Set())).toBe(literal);
});

it("stops at the last whole word within 6,000 characters", () => {
  const prefix = "x ".repeat(2999);
  expect(pageText([block(prefix + "ab cd")])).toBe(prefix + "ab");
  expect(pageText([block(prefix + "abc")])).toBe(prefix.trimEnd());
  expect(pageText([block("x".repeat(6001))])).toBe("");
});

it("renders complete syllables only and drops stray vowel signs from OCR", () => {
  const [base, sign] = "ರಾ";
  const text = sign + " ರಾ\n೧";
  expect(renderPage(text, new Set([base]))).toBe(" raa\n1");
  expect(renderPage(text, new Set([base, sign]))).toBe(" ರಾ\n1");
});
