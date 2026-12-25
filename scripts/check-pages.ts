import { writeFileSync } from "node:fs";
import data from "../checks/page-cases.json" with { type: "json" };
import { orderedSyllables, pageStats, pageText } from "../lib/page.ts";

const { cases, letters } = data;
const pageRows: string[] = [];
const matchRows: string[] = [];
for (const { name, blocks, printed } of cases) {
  const text = pageText(blocks);
  const nine = pageStats(text, new Set(letters.nine));
  const twenty = pageStats(text, new Set(letters.twenty));
  pageRows.push(nine.syllables
    ? `| ${name} | ${nine.syllables} | ${nine.percent}% | ${twenty.percent}% | ${nine.lettersToMost} / ${twenty.lettersToMost} |`
    : `| ${name} | 0 | No Kannada found | — | — |`);
  if (printed) {
    const [matched, total] = orderedSyllables(printed, text);
    matchRows.push(`| ${name} | ${matched} of ${total} |`);
  }
}

const report = `# Reading a printed page

We used ${cases.length} saved answers from Sarvam Document AI (\`sarvam-vision-v1\`). A computer made the rough photos from scans and rendered text. **No real phone photo has been tested yet.**

## How closely did the text match?

For the ${matchRows.length} cases with a printed reference, we counted the longest sequence of identical Kannada syllables in the same order in both texts. Each occurrence counts at most once. This permits gaps and ignores extra text, so it cannot measure how much text the model added.

| Case | Printed syllables found in order |
| --- | ---: |
${matchRows.join("\n")}

## What would a reader see?

We removed image descriptions, put the remaining blocks in reading order and counted whole Kannada syllables. The percentages use the two sets of known shapes in the [saved cases](page-cases.json). The last column gives the additional shapes needed for 80% coverage from each starting set. These figures describe the printed text. They do not measure a reader's comprehension.

| Case | Syllables | ${letters.nine.length} shapes | ${letters.twenty.length} shapes | More to 80% (from ${letters.nine.length} / ${letters.twenty.length}) |
| --- | ---: | ---: | ---: | ---: |
${pageRows.join("\n")}

Run \`npm run check:pages\` to regenerate this report offline. It makes no Sarvam requests.
`;
writeFileSync("checks/PAGES.md", report);
console.log(report);
