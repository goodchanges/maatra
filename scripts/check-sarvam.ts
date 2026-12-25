import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { SarvamAIClient, SarvamAIError } from "sarvamai";
import { completeWord, isRecording, line, scoreLines, wasTold, type Clip } from "../lib/sarvam-checks.ts";

const key = process.env.SARVAM_API_KEY?.trim();
if (!key) {
  console.error("Add SARVAM_API_KEY=<your key> to .env.local in the project root, then run npm run check:sarvam.");
  process.exit(1);
}

const client = new SarvamAIClient({
  apiSubscriptionKey: key,
  baseUrl: "https://api.sarvam.ai",
  maxRetries: 0,
});
const results = "checks/results";
for (const dir of ["responses", "ai-clips", "audio"]) {
  mkdirSync(results + "/" + dir, { recursive: true });
}

const hash = (input: string | Buffer) => createHash("sha256").update(input).digest("hex");
const redact = (s: string) => s.replaceAll(key, "[redacted]");
let requests = 0;
let reused = 0;

// Cache full response bodies, without headers or raw uploads. A changed file,
// option mapping, voice, pace or model gets its own entry.
async function call<T>(name: string, request: object, send: () => Promise<T>): Promise<T | undefined> {
  const id = hash(JSON.stringify(request)).slice(0, 24);
  const path = results + "/responses/" + name + "-" + id;
  if (existsSync(path + ".json")) {
    reused++;
    return JSON.parse(readFileSync(path + ".json", "utf8")).response;
  }

  let response: T;
  try {
    requests++;
    response = await send();
  } catch (error) {
    const status = error instanceof SarvamAIError ? error.statusCode : undefined;
    const body = error instanceof SarvamAIError ? error.body : undefined;
    const message = redact(error instanceof Error ? error.message : String(error));
    const failure = { request, status, message, body };
    writeFileSync(path + ".error.json", redact(JSON.stringify(failure, null, 2)));
    console.error(name + " | " + (status ? "HTTP " + status : "No HTTP status") + " | " + message);
    process.exitCode = 1;
    return undefined;
  }
  const json = redact(JSON.stringify({ request, response }, null, 2));
  writeFileSync(path + ".json", json);
  return JSON.parse(json).response;
}

const items = [
  ["ನನ್ನ ಹೆಸ__ ರವಿ.", "ರು", "ಲು", "ಟು", "ನೆ"],
  ["ನಾನು ಶಾ__ಗೆ ಹೋಗುತ್ತೇನೆ.", "ಲೆ", "ಮೆ", "ರು", "ಕಿ"],
  ["ಅಮ್ಮ ಅಡು__ ಮಾಡುತ್ತಾಳೆ.", "ಗೆ", "ಲೆ", "ಪು", "ನಿ"],
  ["ಸೂ__ ಪೂರ್ವದಲ್ಲಿ ಹುಟ್ಟುತ್ತಾನೆ.", "ರ್ಯ", "ಲ್ಲಿ", "ಮ್ಮ", "ಟಿ"],
  ["ಹಸು ಹಾ__ ಕೊಡುತ್ತದೆ.", "ಲು", "ಡು", "ವು", "ರು"],
  ["ಬೆಕ್ಕು ಇಲಿಯನ್ನು ಹಿ__ಯಿತು.", "ಡಿ", "ಮೆ", "ಗು", "ಲೋ"],
  ["ರಾ__ ಮನೆಗೆ ಬಂದ.", "ಜ", "ಮ", "ಟು", "ಲೋ"],
];

function validProbability(p: number) {
  return Number.isFinite(p) && p >= 0 && p <= 1;
}

const showProbability = (p: number) => Number(p.toPrecision(5)).toString();

async function choices(whole: boolean) {
  console.log(whole ? "Whole words" : "Bare syllables (known to be weak, not used in the app)");
  let hits = 0;
  let complete = true;
  let unsure = false;
  let ambiguous = "";

  for (const [i, [sentence, ...parts]] of items.entries()) {
    const { state, options } = whole
      ? completeWord(sentence, parts)
      : { state: sentence, options: parts };
    // A reproducible shuffle keeps the option IDs neutral and allows cached reruns.
    const shuffled = [...options].sort((a, b) => hash(state + a).localeCompare(hash(state + b)));
    const criteria = Object.fromEntries(shuffled.map((option, j) => ["o" + (j + 1), option]));
    const request = {
      model: "sarvam-prism",
      state,
      questions: {
        blank: {
          type: "choice" as const,
          instructions: whole
            ? "Which word correctly fills the blank (____) in this Kannada sentence?"
            : "Which option correctly fills the blank (__) in this Kannada sentence?",
          criteria,
        },
      },
    };
    const response = await call("prism-" + (i + 1), request, () => client.decisions.create(request));
    const answer = response?.answers?.blank;
    if (answer?.type !== "choice" || !criteria[answer.choice] ||
        !Object.keys(criteria).every((id) => validProbability(answer.probabilities?.[id]))) {
      console.log(state + " | missing choice or probabilities");
      complete = false;
      process.exitCode = 1;
      continue;
    }

    const ranked = Object.entries(criteria)
      .map(([id, word]) => ({ word, p: answer.probabilities[id] }))
      .sort((a, b) => b.p - a.p);
    const probabilities = ranked.map(({ word, p }) => word + "=" + showProbability(p)).join(" ");
    if (i === items.length - 1) {
      const plausible = ranked.filter(({ word }) => options.slice(0, 2).includes(word));
      unsure = plausible.every(({ p }) => p <= 0.8);
      ambiguous = plausible.map(({ word, p }) => word + " " + (p * 100).toFixed(2) + "%").join(", ");
      console.log(state + " | " + probabilities + " | unsure " + (unsure ? "pass" : "fail"));
    } else {
      const correct = criteria[answer.choice] === options[0];
      if (correct) hits++;
      console.log(state + " | " + probabilities + " | " + (correct ? "right" : "wrong"));
    }
  }

  const verdict = !complete ? "incomplete" : hits >= 5 && unsure ? "pass" : "fail";
  return { hits, ambiguous, complete, verdict };
}

async function checkA() {
  console.log("Check A | sarvam-prism");
  const whole = await choices(true);
  const bare = await choices(false);
  console.log("Check A: " + whole.verdict + " (" + whole.hits + "/6 whole words right)");
  return { whole, bare };
}

const voice = "chaitra_kn_narration";
const sampleRate = 24000;

async function speak(text: string, pace: number) {
  const request = {
    model: "bulbul:v4-flash",
    language_code: "kn-IN",
    speaker: voice,
    text,
    pace,
    speech_sample_rate: sampleRate,
    output_audio_codec: "wav",
  } as const;
  const response = await call("bulbul", request, () => client.textToSpeech.convert(request));
  if (!response) return;
  if (!response.audios?.[0]) throw new Error("Bulbul returned no audio for " + text);
  return Buffer.from(response.audios[0], "base64");
}

// Read RIFF chunks (including optional metadata and padding), never concatenate headers.
function pcm(wav: Buffer) {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Expected a WAV response");
  }
  let format: Buffer | undefined;
  let data: Buffer | undefined;
  for (let i = 12; i + 8 <= wav.length;) {
    const name = wav.toString("ascii", i, i + 4);
    const size = wav.readUInt32LE(i + 4);
    const chunk = wav.subarray(i + 8, i + 8 + size);
    if (chunk.length !== size) throw new Error("Truncated WAV chunk " + name);
    if (name === "fmt ") format = chunk;
    if (name === "data") data = chunk;
    i += 8 + size + (size % 2);
  }
  if (!format || format.length < 16 || format.readUInt16LE(0) !== 1 ||
      format.readUInt16LE(2) !== 1 || format.readUInt32LE(4) !== sampleRate ||
      format.readUInt16LE(14) !== 16 || !data?.length || data.length % 2) {
    throw new Error("Expected nonempty 24 kHz mono 16-bit PCM");
  }
  return data;
}

function joinWav(pieces: Buffer[], pause: number) {
  const silence = Buffer.alloc(Math.round(sampleRate * pause) * 2);
  const audio = Buffer.concat(pieces.flatMap((wav, i) => i ? [silence, pcm(wav)] : [pcm(wav)]));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + audio.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(audio.length, 40);
  return Buffer.concat([header, audio]);
}

const clips = {
  line,
  "line-wrong": line.map((word) => word === "ರಾಜ" ? "ರಾಮ" : word),
};
const names = Object.keys(clips) as Clip[];
const modes = ["verbatim", "transcribe"] as const;
type Mode = (typeof modes)[number];

async function aiClip(name: Clip) {
  const parts: Buffer[] = [];
  for (const word of clips[name]) {
    const audio = await speak(word, 1);
    if (!audio) return;
    parts.push(audio);
  }
  const path = results + "/ai-clips/ai-" + name + ".wav";
  writeFileSync(path, joinWav(parts, 0.6));
  return path;
}

function realClip(name: Clip) {
  const files = readdirSync("checks/audio", { withFileTypes: true }).filter((file) =>
    file.isFile() && isRecording(file.name, name)
  );
  if (files.length > 1) throw new Error("More than one recording matches " + name + ".*");
  return files.length ? "checks/audio/" + files[0].name : undefined;
}

async function transcribe(path: string, mode: Mode, name: string) {
  const data = readFileSync(path);
  const suffix = extname(path).toLowerCase();
  const params = {
    model: "saaras:v4", language_code: "kn-IN", mode,
    ...(suffix === ".pcm" ? { input_audio_codec: "pcm_s16le" as const } : {}),
  } as const;
  const request = { ...params, path, sha256: hash(data) };
  const response = await call("saaras-" + name + "-" + mode, request, () =>
    client.speechToText.transcribe({ ...params, file: { data, filename: "clip" + suffix } })
  );
  return response?.transcript;
}

async function checkSet(source: "real" | "ai") {
  console.log(source === "real" ? "Real clips" : "AI voice, not a real reader");
  console.log("Clip | verbatim | transcribe");
  const transcripts: Record<Mode, Partial<Record<Clip, string>>> = { verbatim: {}, transcribe: {} };
  let missing = false;
  let failed = false;
  for (const name of names) {
    try {
      const path = source === "real" ? realClip(name) : await aiClip(name);
      if (!path) {
        if (source === "real") {
          console.log("checks/audio/" + name + ".* | missing, skipped");
          missing = true;
        } else {
          console.log("ai-" + name + ".wav | generation failed");
          failed = true;
        }
        continue;
      }
      const cells = [path.split("/").at(-1)];
      for (const mode of modes) {
        const text = await transcribe(path, mode, source + "-" + name);
        if (text === undefined) failed = true;
        transcripts[mode][name] = text;
        cells.push(text === undefined ? "no result" : JSON.stringify(text));
      }
      console.log(cells.join(" | "));
    } catch (error) {
      console.error(name + " | " + redact(String(error)));
      failed = true;
    }
  }

  if (failed) process.exitCode = 1;
  const scores: Partial<Record<Mode, ReturnType<typeof scoreLines>>> = {};
  for (const mode of modes) {
    const { line, "line-wrong": changed } = transcripts[mode];
    if (line === undefined || changed === undefined) continue;
    const result = scoreLines(line, changed);
    scores[mode] = result;
    console.log(mode + " | line=" + result.score + "/5 | line-wrong=" +
      (result.keptName ? "correct" : "incorrect") + " | " + (result.pass ? "pass" : "fail"));
  }
  return { missing, failed, scores, passing: modes.filter((mode) => scores[mode]?.pass) };
}

async function checkB() {
  mkdirSync("checks/audio", { recursive: true });
  console.log("Check B | saaras:v4 | kn-IN");
  const real = await checkSet("real");
  const ai = await checkSet("ai");
  const both = ai.passing.filter((mode) => real.passing.includes(mode));
  let verdict: string;
  if (ai.failed) verdict = "incomplete, AI calls failed";
  else if (!ai.passing.length) verdict = "fail (AI clips)";
  else if (real.missing) verdict = "not decided, needs a real voice";
  else if (real.failed) verdict = "incomplete, real clip checks failed";
  else verdict = both.length ? "pass (" + both.join(", ") + ")" : "fail (no common passing mode)";
  console.log("Check B: " + verdict);
  return { real, ai, verdict };
}

async function checkC() {
  console.log("Check C | bulbul:v4-flash | " + voice);
  const samples = { raaja: "ರಾಜ", ooralli: "ಊರಲ್ಲಿ", obba: "ಒಬ್ಬ", line: line.join(" ") + "." };
  const saved: string[] = [];
  for (const [name, text] of Object.entries(samples)) {
    for (const pace of [1, 0.8]) {
      const path = results + "/audio/" + name + "-" + pace + ".wav";
      try {
        const audio = await speak(text, pace);
        if (!audio) continue;
        pcm(audio);
        writeFileSync(path, audio);
        saved.push(path);
        console.log(path);
      } catch (error) {
        console.error(path + " | " + redact(String(error)));
        process.exitCode = 1;
      }
    }
  }
  return saved;
}

const events = {
  goats: "The reader says Rama lost the goats.",
  maya: "The reader says Maya brought the goats back.",
  home: "The reader says Raja was already standing in his own town.",
  map: "The reader says a goat ate the map.",
  tea: "The reader says Rama sold tea.",
};
const retellings: { state: string; expected: (keyof typeof events)[] }[] = [
  {
    state: "So Raja couldn't find his way home. Rama had lost all his goats, and then Maya came with every one of them. At the end the old goat eats the map.",
    expected: ["goats", "maya", "map"],
  },
  {
    state: "Raja apna ghar dhoondh raha tha. Raaste mein Rama mila jo chai bechta tha. Phir pata chala ki Raja apne hi town mein khada tha.",
    expected: ["home", "tea"],
  },
  {
    state: "Raja lost his goats and Rama found them. Then Maya drew a map and they all drank tea at Raja's house.",
    expected: [],
  },
];

async function checkD() {
  console.log("Check D | sarvam-prism");
  const questions = Object.fromEntries(Object.entries(events).map(([id, instructions]) =>
    [id, { type: "noul" as const, instructions }]
  ));
  const rows: string[] = [];
  let hits = 0;
  let total = 0;
  for (const [i, { state, expected }] of retellings.entries()) {
    const request = { model: "sarvam-prism", state, questions };
    const response = await call("retelling-" + (i + 1), request, () => client.decisions.create(request));
    const detected: string[] = [];
    const probabilities: string[] = [];
    let correct = 0;
    let complete = true;
    for (const id of Object.keys(events) as (keyof typeof events)[]) {
      const answer = response?.answers?.[id];
      if (answer?.type !== "noul" || !validProbability(answer.noul)) {
        complete = false;
        probabilities.push(id + "=missing");
        process.exitCode = 1;
        continue;
      }
      total++;
      const told = wasTold(answer.noul);
      if (told) detected.push(id);
      if (told === expected.includes(id)) correct++;
      probabilities.push(id + "=" + showProbability(answer.noul));
    }
    hits += correct;
    const score = complete ? correct + "/5" : "incomplete";
    console.log((i + 1) + " | " + probabilities.join(" ") + " | " + score);
    rows.push(`| ${i + 1} | ${expected.join(", ") || "none"} | ${complete ? detected.join(", ") || "none" : "incomplete"} | ${score} |`);
  }
  const verdict = total < 15 ? "incomplete" : hits >= 14 ? "pass" : "fail";
  console.log("Check D: " + verdict + " (" + hits + "/15 right)");
  return { verdict, hits, rows };
}

function writeReport(
  a: Awaited<ReturnType<typeof checkA>>,
  b: Awaited<ReturnType<typeof checkB>>,
  c: string[],
  d: Awaited<ReturnType<typeof checkD>>,
) {
  const choiceRow = (name: string, run: typeof a.whole) => {
    const score = run.complete ? run.hits + "/6" : "incomplete";
    return `| ${name} | ${score} | ${run.ambiguous || "incomplete"} | ${run.verdict} |`;
  };
  function voiceRows(name: string, run: typeof b.ai) {
    return modes.map((mode) => {
      const result = run.scores[mode];
      if (!result) return `| ${name} | ${mode} | — | — | ${run.failed ? "incomplete" : "missing clips"} |`;
      return `| ${name} | ${mode} | ${result.score}/5 | ${result.keptName ? "yes" : "no"} | ${result.pass ? "pass" : "fail"} |`;
    }).join("\n");
  }

  const report = `# Maatra’s Kannada checks

Generated on ${new Date().toISOString().slice(0, 10)} UTC by \`npm run check:sarvam\`. The script reuses saved responses for identical requests. The script sends recordings to Sarvam for transcription. Git excludes audio files and raw responses.

## A. Can Prism fill in a missing word?

\`sarvam-prism\` must rank the expected answer first in at least five of six sentences. In a seventh sentence, both ರಾಜ and ರಾಮ fit. Neither may receive more than 80% probability. Only the whole-word test determines the verdict.

| Options | Correct first choices | Ambiguous sentence (80% limit) | Verdict |
| --- | --- | --- | --- |
${choiceRow("Whole words", a.whole)}
${choiceRow("Bare syllables (comparison only)", a.bare)}

## B. Does Saaras preserve a changed name?

**Verdict — ${b.verdict}.** We tested \`saaras:v4\` in Kannada (\`kn-IN\`). The same mode must recognize at least four of five words in order and preserve ರಾಮ without inserting ರಾಜ in the changed line. Scoring ignores spaces and punctuation.

| Source | Mode | Words in order | Kept the changed name | Result |
| --- | --- | --- | --- | --- |
${voiceRows("Real reader", b.real)}
${voiceRows("AI voice", b.ai)}

Bulbul generated each word separately. The script added 0.6 seconds of silence between words. ${b.real.missing ? "We need both real recordings. AI speech alone cannot show how Saaras handles a beginner’s pauses or mistakes." : "An AI voice with regular pauses cannot represent the range of real reading mistakes."}

## C. How clear is the generated speech?

\`bulbul:v4-flash\` used the Kannada voice \`${voice}\`. A listener must judge clarity.

| Samples | Speeds | WAV files | Verdict |
| --- | --- | --- | --- |
| Three words and one sentence | 1.0× and 0.8× | ${c.length}/8 | ${c.length === 8 ? "Awaiting listening review" : "Incomplete"} |

## D. Can Prism identify events in a retelling?

**Verdict — ${d.verdict} (${d.hits}/15 correct).** We asked \`sarvam-prism\` five yes/no questions per retelling. A probability of 0.5 or higher counts as mentioned. Passing requires 14 correct decisions out of 15.

| Retelling | Expected events | Detected events | Correct decisions |
| --- | --- | --- | --- |
${d.rows.join("\n")}

The event labels cover Rama losing the goats, Maya bringing them back, Raja already being in his town, a goat eating the map, and Rama selling tea.

## Limits

These are small, fixed samples. The three retellings were supplied as text. They do not test speech recognition or demonstrate how much a reader remembers.
`;
  writeFileSync("checks/RESULTS.md", redact(report));
}

try {
  const a = await checkA();
  const b = await checkB();
  const c = await checkC();
  const d = await checkD();
  writeReport(a, b, c, d);
  console.log("SDK calls: " + requests + " | cached responses: " + reused);
} catch (error) {
  console.error(redact(String(error)));
  process.exitCode = 1;
}
