import story from "../../../content/books/koti-chennaya-1.events.json";
import { prismRequest, readAnswers } from "../../../lib/retelling";
import { reply, unavailable, voiceRoute } from "../voice";

export const POST = voiceRoute({
  maxAudioBytes: 1_500_000,
  fieldCount: 2,
  perHour: 10,
  perDay: 150,

  parse(form, audio) {
    const part = story.parts.find((p) => String(p.part) === form.get("part"));
    if (!part) return unavailable(400);
    if (audio) return { part, audio, text: "" };
    const text = form.get("text");
    if (typeof text !== "string" || !text.trim()) return unavailable(400);
    if (text.length > 600) return unavailable(413);
    return { part, audio, text };
  },

  async check({ part, audio, text }, client, abortSignal) {
    if (audio) {
      const result = await client.speechToText.transcribe({
        file: audio, model: "saaras:v4", mode: "translit", language_code: "unknown",
      }, { abortSignal });
      text = result.transcript;
      // Saaras can return a single "A." for silence. Ignore punctuation-only tokens too.
      if (text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length < 2) {
        return reply({ error: "silence" }, 422);
      }
    }
    abortSignal.throwIfAborted();
    const result = await client.decisions.create(prismRequest(part, text), { abortSignal });
    return reply({ text, mentioned: readAnswers(part, result.answers) });
  },
});
