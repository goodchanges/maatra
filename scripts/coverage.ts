import { readFileSync } from "node:fs";
import { tokenize } from "../lib/akshara.ts";
import { coverage, learningOrder } from "../lib/order.ts";

const source = new URL("../content/source/koti-chennaya.txt", import.meta.url);
const syllables = tokenize(readFileSync(source, "utf8")).flatMap((token) =>
  token.type === "syllable" ? [token.syllable] : []
);

const start = performance.now();
const order = learningOrder(syllables);
const elapsed = performance.now() - start;
console.log(`${syllables.length} syllables, ${order.length} shapes ordered in ${elapsed.toFixed(1)} ms`);
for (const count of [6, 12, 20, 30]) {
  const learned = new Set(order.slice(0, count));
  const percent = 100 * coverage(syllables, learned);
  console.log(`${count} shapes: ${percent.toFixed(2)}%`);
}
