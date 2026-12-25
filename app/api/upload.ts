import { retellingClient } from "../../lib/retelling";

const hour = 60 * 60 * 1000;

export function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export const unavailable = (status: number) => reply({ error: "unavailable" }, status);

export type UploadCheck<Input> = {
  maxBytes: number;
  fieldCount: number;
  perHour: number;
  perDay: number;
  timeoutSeconds: number;
  parse: (form: FormData) => Promise<Input | Response>;
  check: (input: Input, client: ReturnType<typeof retellingClient>, signal: AbortSignal) => Promise<Response>;
};

export function uploadRoute<Input>(route: UploadCheck<Input>) {
  // Approximate on Vercel. Each route in each running copy has its own
  // window. Only visitor and time are kept, never files, text or answers.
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
    // Allow room for multipart headers. Each parser checks the exact file size.
    if (Number(request.headers.get("content-length")) > route.maxBytes + 8192) return unavailable(413);
    const form = await request.formData().catch(() => null);
    if (!form || [...form.keys()].length !== route.fieldCount) return unavailable(400);
    const input = await route.parse(form);
    if (input instanceof Response) return input;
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
    const timer = setTimeout(() => controller.abort(), route.timeoutSeconds * 1000);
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
