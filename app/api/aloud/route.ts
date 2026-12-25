import lines from "../../../content/books/aloud.json";
import { matchWords } from "../../../lib/aloud";
import { reply, unavailable, voiceRoute } from "../voice";

export const POST = voiceRoute({
  maxAudioBytes: 800_000,
  fieldCount: 3,
  perHour: 60,
  perDay: 600,

  parse(form, audio) {
    const book = form.get("book");
    const line = form.get("line");
    if (!audio || typeof book !== "string" || !Object.hasOwn(lines, book) ||
        typeof line !== "string" || !/^[1-4]$/.test(line)) return unavailable(400);
    return { audio, printed: lines[book as keyof typeof lines][Number(line) - 1] };
  },

  async check({ audio, printed }, client, abortSignal) {
    const { transcript } = await client.speechToText.transcribe({
      file: audio, model: "saaras:v4", mode: "verbatim", language_code: "kn-IN",
    }, { abortSignal });
    abortSignal.throwIfAborted();
    if (typeof transcript !== "string") return unavailable(502);
    if (!/\p{L}/u.test(transcript)) return reply({ error: "silence" }, 422);
    return reply({ heard: matchWords(printed, transcript) });
  },
});
