import { retellingClient } from "../../lib/retelling";

const hour = 60 * 60 * 1000;

export function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export const unavailable = (status: number) => reply({ error: "unavailable" }, status);

async function audioFormat(audio: File) {
  const type = audio.type.split(";")[0].trim();
  const header = new Uint8Array(await audio.slice(0, 64).arrayBuffer());
  const signature = new TextDecoder().decode(header);
  if (type === "audio/webm" && header[0] === 0x1a && header[1] === 0x45 &&
      header[2] === 0xdf && header[3] === 0xa3 && signature.includes("webm")) return "webm";
  if (type === "audio/mp4" && signature.slice(4, 8) === "ftyp") return "mp4";
}

type VoiceCheck<Input> = {
  maxAudioBytes: number;
  fieldCount: number;
  perHour: number;
  perDay: number;
  parse: (form: FormData, audio?: File) => Input | Response;
  check: (input: Input, client: ReturnType<typeof retellingClient>, signal: AbortSignal) => Promise<Response>;
};

export function voiceRoute<Input extends { audio?: File }>(route: VoiceCheck<Input>) {
  // Approximate on Vercel. Each route in each running copy has its own
  // window. Only visitor and time are kept, never audio, text or answers.
  const checks: { visitor: string; at: number }[] = [];
  function reserve(visitor: string) {
    const now = Date.now();
    while (checks.length && checks[0].at <= now - 24 * hour) checks.shift();
    if (checks.length >= route.perDay ||
        checks.filter((c) => c.visitor === visitor && c.at > now - hour).length >= route.perHour) return false;
    checks.push({ visitor, at: now });
    return true;
  }

  async function run(request: Request, signal: AbortSignal) {
    // Next normalizes loopback addresses to localhost in request.url. Use the
    // original Host (including its port) to match the browser's exact origin.
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    if (request.headers.get("origin") !== url.protocol + "//" + host) return unavailable(403);
    const key = process.env.SARVAM_API_KEY?.trim();
    if (!key || process.env.RETELL === "off") return unavailable(503);
    // Allow room for multipart headers, then enforce the exact file limit below.
    if (Number(request.headers.get("content-length")) > route.maxAudioBytes + 8192) return unavailable(413);
    const form = await request.formData().catch(() => null);
    if (!form || [...form.keys()].length !== route.fieldCount) return unavailable(400);
    const audio = form.get("audio");
    if (typeof audio === "string") return unavailable(400);
    const input = route.parse(form, audio ?? undefined);
    if (input instanceof Response) return input;
    if (audio) {
      if (!audio.size) return unavailable(400);
      if (audio.size > route.maxAudioBytes) return unavailable(413);
      const format = await audioFormat(audio);
      if (!format) return unavailable(415);
      input.audio = new File([audio], "story." + format, { type: "audio/" + format });
    }
    signal.throwIfAborted();
    const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
    if (!reserve(visitor)) return unavailable(429);
    return route.check(input, retellingClient(key), signal);
  }

  return async function POST(request: Request) {
    // Upload and all SDK calls share the deadline. Return even if an upstream
    // promise stalls during cancellation. Never forward or log provider errors.
    const controller = new AbortController();
    const signal = AbortSignal.any([request.signal, controller.signal]);
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      signal.throwIfAborted();
      const stopped = new Promise<Response>((resolve) => {
        signal.addEventListener("abort", () => resolve(unavailable(504)), { once: true });
      });
      return await Promise.race([run(request, signal), stopped]);
    } catch {
      return unavailable(signal.aborted ? 504 : 502);
    } finally {
      clearTimeout(timer);
    }
  };
}
