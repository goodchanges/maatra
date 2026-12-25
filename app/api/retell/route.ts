import story from "../../../content/books/koti-chennaya-1.events.json";
import { prismRequest, readAnswers, retellingClient } from "../../../lib/retelling";

const maxAudioBytes = 1_500_000;
const hour = 60 * 60 * 1000;
const checks: { visitor: string; at: number }[] = [];

// Approximate on Vercel: each running copy has its own in-memory window.
// At most 150 entries. No recordings, transcripts or answers go into it.
function reserve(visitor: string) {
  const now = Date.now();
  while (checks.length && checks[0].at <= now - 24 * hour) checks.shift();
  if (checks.length >= 150 ||
      checks.filter((c) => c.visitor === visitor && c.at > now - hour).length >= 10) return false;
  checks.push({ visitor, at: now });
  return true;
}

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const unavailable = (status: number) => reply({ error: "unavailable" }, status);

async function audioFormat(audio: File) {
  const type = audio.type.split(";")[0].trim();
  const header = new Uint8Array(await audio.slice(0, 64).arrayBuffer());
  const signature = new TextDecoder().decode(header);
  if (type === "audio/webm" && header[0] === 0x1a && header[1] === 0x45 &&
      header[2] === 0xdf && header[3] === 0xa3 && signature.includes("webm")) return "webm";
  if (type === "audio/mp4" && signature.slice(4, 8) === "ftyp") return "mp4";
}

async function check(request: Request, abortSignal: AbortSignal) {
  // Next normalizes loopback addresses to localhost in request.url. Use the
  // original Host (including its port) to match the browser's exact origin.
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  if (request.headers.get("origin") !== url.protocol + "//" + host) return unavailable(403);
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key || process.env.RETELL === "off") return unavailable(503);
  // Allow room for multipart headers, then enforce the exact file limit below.
  if (Number(request.headers.get("content-length")) > maxAudioBytes + 8192) return unavailable(413);
  const form = await request.formData().catch(() => null);
  if (!form || [...form.keys()].length !== 2) return unavailable(400);
  const part = story.parts.find((p) => String(p.part) === form.get("part"));
  const audio = form.get("audio");
  const typed = form.get("text");
  if (!part || (audio === null) === (typed === null)) return unavailable(400);

  let recording: File | undefined;
  let text = "";
  if (audio !== null) {
    if (typeof audio === "string" || !audio.size) return unavailable(400);
    if (audio.size > maxAudioBytes) return unavailable(413);
    const format = await audioFormat(audio);
    if (!format) return unavailable(415);
    recording = new File([audio], "story." + format, { type: "audio/" + format });
  } else {
    if (typeof typed !== "string" || !typed.trim()) return unavailable(400);
    if (typed.length > 600) return unavailable(413);
    text = typed;
  }

  abortSignal.throwIfAborted();
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!reserve(visitor)) return unavailable(429);
  const client = retellingClient(key);
  if (recording) {
    const result = await client.speechToText.transcribe({
      file: recording, model: "saaras:v4", mode: "translit", language_code: "unknown",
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
}

export async function POST(request: Request) {
  // Both SDK calls share the deadline. End the response even if an upstream
  // promise stalls during cancellation. Never forward or log provider errors.
  const controller = new AbortController();
  const signal = AbortSignal.any([request.signal, controller.signal]);
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const stopped = new Promise<Response>((resolve) => {
      signal.addEventListener("abort", () => resolve(unavailable(504)), { once: true });
    });
    return await Promise.race([check(request, signal), stopped]);
  } catch {
    return unavailable(signal.aborted ? 504 : 502);
  } finally {
    clearTimeout(timer);
  }
}
