import { writeFileSync } from "node:fs";
import cases from "../checks/aloud-cases.json" with { type: "json" };
import lines from "../content/books/aloud.json" with { type: "json" };
import { matchWords } from "../lib/aloud.ts";

// The cases are grouped by book and line, not by recording date.
const later = new Set(["repeats", "corrects", "skips a word", "stops halfway", "reads another line"]);

function score(group: typeof cases) {
  let total = 0;
  let wronglyLit = 0;
  let missed = 0;
  for (const example of group) {
    const line = lines[example.book as keyof typeof lines]?.[example.line - 1];
    if (!line) throw new Error("Unknown book or line");
    const actual = matchWords(line, example.heard);
    if (actual.length !== example.words.length) throw new Error("Unexpected word count");
    for (const [index, expected] of example.words.entries()) {
      total++;
      if (expected && !actual[index]) missed++;
      if (!expected && actual[index]) wronglyLit++;
    }
  }
  return { recordings: group.length, total, correct: total - wronglyLit - missed, wronglyLit, missed };
}

const first = score(cases.filter((example) => !later.has(example.how)));
const next = score(cases.filter((example) => later.has(example.how)));
const all = score(cases);

function row(label: string, result: ReturnType<typeof score>) {
  return `| ${label} | ${result.recordings} | ${result.total} | ${result.correct} | ${result.wronglyLit} | ${result.missed} |`;
}

const summary = `${all.correct} of ${all.total} word decisions were correct across ${all.recordings} recordings. ${all.wronglyLit} words lit up wrongly and ${all.missed} were missed.`;
const report = `# Reading a page aloud

**${summary}**

Bulbul supplied the AI voices for these recordings. No real readers took part, so these results do not show how well the page works for beginners.

We wrote the matching rule after seeing ${first.recordings} recordings. We made the other ${next.recordings} afterwards to try repeats, self-corrections, skipped words, stopping halfway and reading another line.

| Recordings | Count | Word decisions | Correct | Lit wrongly | Missed |
| --- | ---: | ---: | ---: | ---: | ---: |
${row("Seen while writing the rule", first)}
${row("Made afterwards", next)}
${row("All", all)}

Run \`npm run check:aloud\` to regenerate this report. It compares the reader’s word highlighting with the expected words in the [saved Saaras cases](aloud-cases.json). It uses the recorded transcripts and makes no new speech requests.
`;

writeFileSync("checks/ALOUD.md", report);
console.log(summary);
if (all.correct !== all.total) process.exitCode = 1;
