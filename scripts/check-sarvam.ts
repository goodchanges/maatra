import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { SarvamAIClient, SarvamAIError } from "sarvamai";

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

async function checkA() {
  console.log("Check A | sarvam-prism");
  let hits = 0;
  let complete = true;
  let unsure = false;

  for (const [i, [state, ...options]] of items.entries()) {
    // A reproducible shuffle keeps the option IDs neutral and allows cached reruns.
    const shuffled = [...options].sort((a, b) => hash(state + a).localeCompare(hash(state + b)));
    const criteria = Object.fromEntries(shuffled.map((option, j) => ["o" + (j + 1), option]));
    const request = {
      model: "sarvam-prism",
      state,
      questions: {
        blank: {
          type: "choice" as const,
          instructions: "Which option correctly fills the blank (__) in this Kannada sentence?",
          criteria,
        },
      },
    };
    const response = await call("prism-" + (i + 1), request, () => client.decisions.create(request));
    const answer = response?.answers?.blank;
    if (answer?.type !== "choice" || !criteria[answer.choice] ||
        !Object.keys(criteria).every((id) => Number.isFinite(answer.probabilities?.[id]))) {
      console.log(state + " | missing choice or probabilities");
      complete = false;
      process.exitCode = 1;
      continue;
    }

    const ranked = Object.entries(criteria)
      .map(([id, word]) => ({ word, p: answer.probabilities[id] }))
      .sort((a, b) => b.p - a.p);
    const probabilities = ranked.map(({ word, p }) => word + "=" + p).join(" ");
    if (i === items.length - 1) {
      unsure = ranked.every(({ word, p }) => !["ಜ", "ಮ"].includes(word) || p <= 0.8);
      console.log(state + " | " + probabilities + " | unsure " + (unsure ? "pass" : "fail"));
    } else {
      const correct = criteria[answer.choice] === options[0];
      if (correct) hits++;
      console.log(state + " | " + probabilities + " | " + (correct ? "right" : "wrong"));
    }
  }

  const verdict = !complete ? "incomplete" : hits >= 5 && unsure ? "pass" : "fail";
  console.log("Check A: " + verdict + " (" + hits + "/6 right)");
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

const line = ["ಒಂದು", "ಊರಲ್ಲಿ", "ಒಬ್ಬ", "ರಾಜ", "ಇದ್ದ"];
const clips = {
  right: { pieces: ["ರಾ", "ಜ"], pause: 0.7 },
  wrong: { pieces: ["ರಾ", "ಮ"], pause: 0.7 },
  line: { pieces: line, pause: 0.6 },
};
type Clip = keyof typeof clips;
const names = Object.keys(clips) as Clip[];
const modes = ["verbatim", "transcribe"] as const;
type Mode = (typeof modes)[number];

async function aiClip(name: Clip) {
  const { pieces, pause } = clips[name];
  const parts: Buffer[] = [];
  for (const word of pieces) {
    const audio = await speak(word, 1);
    if (!audio) return;
    parts.push(audio);
  }
  const path = results + "/ai-clips/ai-" + name + ".wav";
  writeFileSync(path, joinWav(parts, pause));
  return path;
}

function realClip(name: Clip) {
  const files = readdirSync("checks/audio", { withFileTypes: true }).filter((file) =>
    file.isFile() && file.name.toLowerCase().startsWith(name + ".") &&
    /\.(wav|mp3|aac|aiff?|ogg|opus|flac|mp4|m4a|amr|wma|webm|pcm)$/i.test(file.name)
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

function words(text: string) {
  return text.normalize("NFC").replace(/[\u200c\u200d]/gu, "")
    .split(/[\p{P}\s]+/u).filter(Boolean);
}

// Longest common subsequence: a missed word doesn't shift the rest of the line.
function correctWords(transcript: string) {
  let previous = Array<number>(line.length + 1).fill(0);
  for (const word of words(transcript)) {
    const next = [0];
    for (const [i, expected] of line.entries()) {
      next.push(word === expected ? previous[i] + 1 : Math.max(previous[i + 1], next[i]));
    }
    previous = next;
  }
  return previous[line.length];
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
  const passing: Mode[] = [];
  for (const mode of modes) {
    const { wrong, line } = transcripts[mode];
    if (wrong === undefined || line === undefined) continue;
    const heard = words(wrong).join(" ");
    const score = correctWords(line);
    const ok = heard === "ರಾಮ" && score >= 4;
    if (ok) passing.push(mode);
    console.log(mode + " | wrong clip=" + (heard === "ರಾಮ" ? "correct" : "incorrect") +
      " | line=" + score + "/5 | " + (ok ? "pass" : "fail"));
  }
  return { missing, failed, passing };
}

async function checkB() {
  mkdirSync("checks/audio", { recursive: true });
  console.log("Check B | saaras:v4 | kn-IN");
  const real = await checkSet("real");
  const ai = await checkSet("ai");
  if (ai.failed) console.log("Check B: incomplete, AI calls failed");
  else if (!ai.passing.length) console.log("Check B: fail (AI clips)");
  else if (real.missing) console.log("Check B: not decided, needs a real voice");
  else if (real.failed) console.log("Check B: incomplete, real clip checks failed");
  else {
    const both = ai.passing.filter((mode) => real.passing.includes(mode));
    console.log("Check B: " + (both.length ? "pass (" + both.join(", ") + ")" : "fail (no common passing mode)"));
  }
}

async function checkC() {
  console.log("Check C | bulbul:v4-flash | " + voice);
  const samples = { raaja: "ರಾಜ", ooralli: "ಊರಲ್ಲಿ", obba: "ಒಬ್ಬ", line: line.join(" ") + "." };
  for (const [name, text] of Object.entries(samples)) {
    for (const pace of [1, 0.8]) {
      const audio = await speak(text, pace);
      if (!audio) continue;
      pcm(audio);
      const path = results + "/audio/" + name + "-" + pace + ".wav";
      writeFileSync(path, audio);
      console.log(path);
    }
  }
}

try {
  await checkA();
  await checkB();
  await checkC();
  console.log("SDK calls: " + requests + " | cached responses: " + reused);
} catch (error) {
  console.error(redact(String(error)));
  process.exitCode = 1;
}
