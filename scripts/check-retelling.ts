import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { SarvamAI } from "sarvamai";
import cases from "../checks/retelling-cases.json" with { type: "json" };
import story from "../content/books/koti-chennaya-1.events.json" with { type: "json" };
import { prismRequest, readAnswers, retellingClient } from "../lib/retelling.ts";

const folder = "checks/results/retelling";
mkdirSync(folder, { recursive: true });
const key = process.env.SARVAM_API_KEY?.trim();
const client = key && process.env.RETELL !== "off" ? retellingClient(key) : null;
let requests = 0;
let tokens = 0;

// Only this script caches answers to the public AI fixtures. A cached run
// needs no credentials and makes no requests, even after a case is reordered.
async function decide(request: ReturnType<typeof prismRequest>): Promise<SarvamAI.SystemOneResponse> {
  const id = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const file = folder + "/" + id + ".json";
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  if (!client) throw new Error("Live checks disabled or missing key");
  const { model, answers, usage } = await client.decisions.create(request);
  const result = { model, answers, usage };
  writeFileSync(file, JSON.stringify(result, null, 2) + "\n");
  requests++;
  tokens += usage.input_tokens;
  return result;
}

const errors: string[] = [];
let missed = 0;
let credited = 0;
let total = 0;
let inputTokens = 0;

for (const [index, example] of cases.entries()) {
  const part = story.parts.find((part) => part.part === example.part);
  if (!part || example.mentions.some((id) => !part.events.some((event) => event.id === id))) {
    throw new Error("Unknown part or event in case " + (index + 1));
  }
  try {
    const { answers, usage } = await decide(prismRequest(part, example.text));
    const found = readAnswers(part, answers);
    inputTokens += usage.input_tokens;
    for (const { id, text } of part.events) {
      total++;
      const expected = example.mentions.includes(id);
      if (found.includes(id) === expected) continue;
      if (expected) missed++;
      else credited++;
      const answer = answers[id];
      if (answer.type !== "noul") throw new Error("Expected noul");
      errors.push(`| ${index + 1} | ${part.part} | ${id} | ${text} | ${expected ? "Missed" : "Credited wrongly"} | ${answer.noul} |`);
    }
  } catch {
    console.error(`Could not check case ${index + 1}. Verify credentials, RETELL and service availability. Prior answers remain cached.`);
    process.exit(1);
  }
}

const correct = total - errors.length;
const score = `${correct} of ${total} decisions right, ${missed} events missed, ${credited} credited wrongly.`;
const report = `# Retelling the opening of Koti Chennaya

**${score}**

These retellings were written by an AI for testing. They are not from real readers.

We sent each of the [${cases.length} cases](retelling-cases.json) to Sarvam Prism (\`sarvam-prism\`) with the same questions as the reader. Each event in its part counted as one decision. A probability of 0.5 or higher counted as mentioned. This checks text matching only. It does not measure speech recognition or how much readers remember.

## Wrong decisions

Case numbers start at 1 and follow the order in the JSON file.

| Case | Part | ID | Event | Error | Probability |
| ---: | ---: | --- | --- | --- | ---: |
${errors.join("\n")}

Run \`npm run check:retelling\` to reproduce the report. The script reuses answers in \`checks/results/retelling/\` for identical requests. Prism reported ${inputTokens} input tokens across all cases.
`;
writeFileSync("checks/RETELLING.md", report);
console.log(score);
console.log(`${requests} live calls, ${cases.length - requests} cached. Live input tokens: ${tokens}.`);
if (correct < 200 || credited > 0) process.exitCode = 1;
