import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { SarvamAIClient, SarvamAIError } from "sarvamai";
import { tokenize } from "../lib/akshara.ts";
import { splitWords } from "../lib/words.ts";

export const model = "bulbul:v4-flash";
export const voice = "chaitra_kn_narration";
export const speech = {
  model, speaker: voice, language_code: "kn-IN", pace: 1,
  speech_sample_rate: 24000, output_audio_codec: "mp3",
} as const;

// Only Bulbul gets these long final vowels. Display, lookup and listening
// checks all use the printed word.
export const spokenSpellings = new Map([
  ["ಹೇಗೊ", "ಹೇಗೋ"],
  ["ಬಿದ್ದವೊ", "ಬಿದ್ದವೋ"],
]);

export function inventory() {
  const words = new Map<string, string>();
  for (const id of ["haavina-haadu", "koti-chennaya-1"]) {
    const tokens = tokenize(readFileSync("content/books/" + id + ".txt", "utf8"));
    for (const { native, roman } of splitWords(tokens)) {
      if (native) words.set(native, roman);
    }
  }
  return [...words].map(([native, roman]) => {
    const spoken = spokenSpellings.get(native) ?? native;
    const input = JSON.stringify({ ...speech, text: spoken });
    const id = createHash("sha256").update(input).digest("hex").slice(0, 20);
    return { native, roman, spoken, file: "w-" + id + ".mp3" };
  });
}

const key = process.env.SARVAM_API_KEY?.trim();

export function sarvam() {
  if (!key) throw new Error("Add SARVAM_API_KEY to .env.local and rerun the command.");
  return new SarvamAIClient({ apiSubscriptionKey: key, baseUrl: "https://api.sarvam.ai", maxRetries: 0 });
}

// Each worker has at most one request outstanding. Space starts so the
// account's rate limit can refill, and pause the queue together on a 429.
export async function runBatch<T extends { native: string }>(items: T[], send: (item: T) => Promise<void>) {
  let cursor = 0;
  let nextStart = 0;
  let done = 0;
  let failed = 0;
  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor++];
      for (let attempt = 0; ; attempt++) {
        while (Date.now() < nextStart) await wait(nextStart - Date.now());
        nextStart = Date.now() + 300;
        try {
          await send(item);
          done++;
          if (done % 25 === 0 || done === items.length) console.log(done + "/" + items.length + " saved");
          break;
        } catch (error) {
          const status = error instanceof SarvamAIError ? error.statusCode : undefined;
          if (error instanceof SarvamAIError && status === 429 && attempt < 8) {
            const retry = Number(error.rawResponse?.headers.get("retry-after"));
            const seconds = retry > 0 ? retry : Math.min(60, 2 ** attempt);
            nextStart = Math.max(nextStart, Date.now() + seconds * 1000);
            console.warn("HTTP 429. Retrying in " + seconds + "s.");
            continue;
          }
          const message = error instanceof Error ? error.message : String(error);
          console.error(item.native, status ?? "Request failed", key ? message.replaceAll(key, "[redacted]") : message);
          failed++;
          if (status === 401 || status === 402 || status === 403 || failed >= 5) cursor = items.length;
          break;
        }
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (failed) throw new Error(done + "/" + items.length + " saved. Resolve errors and rerun to resume.");
}
