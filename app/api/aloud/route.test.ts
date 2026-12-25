import { afterEach, beforeEach, expect, it, vi } from "vitest";
import lines from "../../../content/books/aloud.json";
import story from "../../../content/books/koti-chennaya-1.events.json";

const fakeSarvam = vi.hoisted(() => ({ transcribe: vi.fn(), decide: vi.fn() }));
vi.mock("sarvamai", () => ({
  SarvamAIClient: class FakeSarvamClient {
    speechToText = { transcribe: fakeSarvam.transcribe };
    decisions = { create: fakeSarvam.decide };
  },
}));

const fakeMatcher = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/aloud", () => ({ matchWords: fakeMatcher }));

const origin = "https://reader.test";
const webm = new File([new Uint8Array([26, 69, 223, 163]), "webm"], "voice.webm", { type: "audio/webm" });
const mp4 = new File(["0000ftypisom"], "voice.mp4", { type: "audio/mp4" });
const valid = { book: "koti-chennaya-1", line: "2", audio: webm };
const transcript = "Private speech";
let post: typeof import("./route").POST;

function request(fields: Record<string, string | File>, headers: Record<string, string> = {}) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return new Request(origin + "/api/aloud", { method: "POST", headers: { origin, ...headers }, body });
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("SARVAM_API_KEY", "fake-key-for-tests");
  vi.stubEnv("RETELL", "");
  post = (await import("./route")).POST;
  fakeSarvam.transcribe.mockResolvedValue({ transcript });
  fakeMatcher.mockReturnValue([true, true, false, true]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

for (const [book, printed] of Object.entries(lines)) {
  it("uses the original line numbers of " + book + " and returns only matches", async () => {
    for (const [i, line] of printed.entries()) {
      const heard = line.split(" ").map((_, index) => index !== 2);
      fakeMatcher.mockReturnValueOnce(heard);
      const response = await post(request({ book, line: String(i + 1), audio: i % 2 ? mp4 : webm }));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ heard });
      expect(fakeMatcher).toHaveBeenNthCalledWith(i + 1, line, transcript);
      expect(fakeSarvam.transcribe).toHaveBeenNthCalledWith(i + 1, {
        file: expect.anything(), model: "saaras:v4", mode: "verbatim", language_code: "kn-IN",
      }, { abortSignal: expect.any(AbortSignal) });
    }
    expect(fakeSarvam.transcribe).toHaveBeenCalledTimes(4);
    expect(fakeSarvam.decide).not.toHaveBeenCalled();
  });
}

it.each(["", "  ", "123..."])("reports silence for %j without matching", async (transcript) => {
  fakeSarvam.transcribe.mockResolvedValue({ transcript });
  const response = await post(request(valid));
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: "silence" });
  expect(fakeMatcher).not.toHaveBeenCalled();
});

it("accepts 800 KB and a single letter", async () => {
  fakeSarvam.transcribe.mockResolvedValue({ transcript: "A." });
  const audio = new File([webm, new ArrayBuffer(800_000 - webm.size)], "a.webm", { type: webm.type });
  expect((await post(request({ ...valid, audio }))).status).toBe(200);
  expect(fakeMatcher).toHaveBeenCalledWith(lines["koti-chennaya-1"][1], "A.");
});

const invalid: [string, Record<string, string | File>, number][] = [
  ["unknown book", { ...valid, book: "missing" }, 400],
  ["inherited property", { ...valid, book: "__proto__" }, 400],
  ["book file", { ...valid, book: webm }, 400],
  ["missing line", { book: valid.book, audio: webm }, 400],
  ["line zero", { ...valid, line: "0" }, 400],
  ["line five", { ...valid, line: "5" }, 400],
  ["noninteger", { ...valid, line: "1.0" }, 400],
  ["extra field", { ...valid, text: "extra" }, 400],
  ["missing recording", { book: valid.book, line: "2", text: "extra" }, 400],
  ["string", { ...valid, audio: "speech" }, 400],
  ["empty file", { ...valid, audio: new File([], "empty") }, 400],
  ["oversized file", { ...valid, audio: new File([new ArrayBuffer(800_001)], "large") }, 413],
  ["video", { ...valid, audio: new File([webm], "wrong", { type: "video/webm" }) }, 415],
  ["wrong container", { ...valid, audio: new File([mp4], "wrong", { type: "audio/webm" }) }, 415],
];

it.each(invalid)("rejects %s before calling Saaras", async (_, fields, status) => {
  expect((await post(request(fields))).status).toBe(status);
  expect(fakeSarvam.transcribe).not.toHaveBeenCalled();
});

it("rejects a cross-site request, a missing key and disabled checks", async () => {
  expect((await post(request(valid, { origin: origin + ".example" }))).status).toBe(403);
  vi.stubEnv("RETELL", "off");
  expect((await post(request(valid))).status).toBe(503);
  vi.stubEnv("RETELL", "");
  vi.stubEnv("SARVAM_API_KEY", " ");
  expect((await post(request(valid))).status).toBe(503);
  expect(fakeSarvam.transcribe).not.toHaveBeenCalled();
});

it("keeps provider failures and malformed answers private", async () => {
  fakeSarvam.transcribe.mockRejectedValueOnce(new Error(transcript)).mockResolvedValueOnce({});
  for (let i = 0; i < 2; i++) {
    const response = await post(request(valid));
    expect(response.status).toBe(502);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "unavailable" });
  }
  expect(fakeMatcher).not.toHaveBeenCalled();
});

it("counts upload time against the 12 second deadline and cancels stalled speech", async () => {
  vi.useFakeTimers();
  const input = request(valid);
  const body = await input.formData();
  const started = Promise.withResolvers<void>();
  vi.spyOn(input, "formData").mockImplementation(() => new Promise((resolve) => {
    setTimeout(() => resolve(body), 3_000);
  }));
  fakeSarvam.transcribe.mockImplementation(() => {
    started.resolve();
    return new Promise(() => {});
  });
  const pending = post(input);
  await vi.advanceTimersByTimeAsync(3_000);
  await started.promise;
  const { abortSignal } = fakeSarvam.transcribe.mock.calls[0][1];
  await vi.advanceTimersByTimeAsync(8_999);
  expect(abortSignal.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect((await pending).status).toBe(504);
  expect(abortSignal.aborted).toBe(true);
});

it("checks the retelling part before examining an unsupported recording", async () => {
  const retell = (await import("../retell/route")).POST;
  const audio = new File([webm], "clip", { type: "video/webm" });
  expect((await retell(request({ part: "missing", audio }))).status).toBe(400);
  expect(fakeSarvam.transcribe).not.toHaveBeenCalled();
});

const visit = (id: number) => post(request(valid, { "x-forwarded-for": "192.0.2." + id }));

it("allows 60 per visitor per hour with a separate budget for retelling", async () => {
  vi.useFakeTimers();
  const retell = (await import("../retell/route")).POST;
  fakeSarvam.decide.mockResolvedValue({
    answers: Object.fromEntries(story.parts[0].events.map(({ id }) => [id, { type: "noul", noul: 1 }])),
  });
  for (let i = 0; i < 60; i++) expect((await visit(1)).status).toBe(200);
  expect((await visit(1)).status).toBe(429);
  expect((await visit(2)).status).toBe(200);
  const typed = request({ part: "1", text: "Story" }, { "x-forwarded-for": "192.0.2.1" });
  expect((await retell(typed)).status).toBe(200);
  vi.advanceTimersByTime(3_600_000);
  expect((await visit(1)).status).toBe(200);
  expect(fakeSarvam.transcribe).toHaveBeenCalledTimes(62);
});

it("allows 600 per day across all visitors", async () => {
  vi.useFakeTimers();
  for (let i = 0; i < 600; i++) expect((await visit(i % 10)).status).toBe(200);
  expect((await visit(11)).status).toBe(429);
  expect(fakeSarvam.transcribe).toHaveBeenCalledTimes(600);
  vi.advanceTimersByTime(86_400_000);
  expect((await visit(11)).status).toBe(200);
});
