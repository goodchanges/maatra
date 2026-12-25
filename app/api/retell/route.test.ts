import { afterEach, beforeEach, expect, it, vi } from "vitest";
import story from "../../../content/books/koti-chennaya-1.events.json";

const fakeSarvam = vi.hoisted(() => ({ transcribe: vi.fn(), decide: vi.fn() }));
vi.mock("sarvamai", () => ({
  SarvamAIClient: class FakeSarvamClient {
    speechToText = { transcribe: fakeSarvam.transcribe };
    decisions = { create: fakeSarvam.decide };
  },
}));

const origin = "https://reader.test";
const webm = new File([new Uint8Array([26, 69, 223, 163]), "webm"], "story.webm", { type: "audio/webm" });
const mp4 = new File(["0000ftypisom"], "story.mp4", { type: "audio/mp4" });
const heard = "He went hunting.";
const typed = { part: "1", text: heard };
const spoken = { part: "1", audio: webm };
let post: typeof import("./route").POST;

function request(fields: Record<string, string | File>, headers: Record<string, string> = {}) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return new Request(origin + "/api/retell", { method: "POST", headers: { origin, ...headers }, body });
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("SARVAM_API_KEY", "fake-sarvam-key-for-tests");
  vi.stubEnv("RETELL", "");
  post = (await import("./route")).POST;
  fakeSarvam.transcribe.mockResolvedValue({ transcript: heard });
  fakeSarvam.decide.mockResolvedValue({
    answers: Object.fromEntries(story.parts.flatMap((part) => part.events.map(({ id }) =>
      [id, { type: "noul", noul: id === "hunt" ? 0.5 : 0.4 }]))),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

for (const file of [webm, mp4]) {
  it("runs " + file.type + " through fake Saaras then fake Prism", async () => {
    const response = await post(request({ part: "1", audio: file }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ text: heard, mentioned: ["hunt"] });
    expect(fakeSarvam.transcribe).toHaveBeenCalledExactlyOnceWith({
      file: expect.anything(), model: "saaras:v4", mode: "translit", language_code: "unknown",
    }, { abortSignal: expect.any(AbortSignal) });
    const [input, options] = fakeSarvam.decide.mock.calls[0];
    expect(input.state).toBe("The story: " + story.parts[0].summary + "\n\nWhat the reader remembered: " + heard);
    expect(options.abortSignal).toBe(fakeSarvam.transcribe.mock.calls[0][1].abortSignal);
  });
}

it("sends typed text directly to the right part, including all five events", async () => {
  const text = "a".repeat(600);
  const response = await post(request({ part: "2", text }));
  expect(await response.json()).toEqual({ text, mentioned: [] });
  expect(fakeSarvam.transcribe).not.toHaveBeenCalled();
  expect(Object.keys(fakeSarvam.decide.mock.calls[0][0].questions)).toEqual(
    story.parts[1].events.map((event) => event.id));
});

it.each(["", "  ", "A.", "A. ..."])("treats '%s' as silence without a Prism call", async (transcript) => {
  fakeSarvam.transcribe.mockResolvedValueOnce({ transcript });
  const response = await post(request(spoken));
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: "silence" });
  expect(fakeSarvam.decide).not.toHaveBeenCalled();
});

const rejected: [string, Record<string, string | File>, number][] = [
  ["missing part", { text: heard }, 400],
  ["unknown part", { ...typed, part: "5" }, 400],
  ["noninteger part", { ...typed, part: "1.0" }, 400],
  ["both inputs", { ...spoken, text: heard }, 400],
  ["no input", { part: "1" }, 400],
  ["blank", { ...typed, text: "  " }, 400],
  ["empty file", { ...spoken, audio: new File([], "empty", { type: "audio/webm" }) }, 400],
  ["audio string", { ...spoken, audio: "story" }, 400],
  ["text file", { ...typed, text: webm }, 400],
  ["long text", { ...typed, text: " ".repeat(600) + "a" }, 413],
  ["large file", { ...spoken, audio: new File([new ArrayBuffer(1500001)], "large", { type: "audio/mp4" }) }, 413],
  ["other media", { ...spoken, audio: new File([webm], "wrong", { type: "video/webm" }) }, 415],
  ["other audio", { ...spoken, audio: new File([webm], "wrong", { type: "audio/wav" }) }, 415],
  ["wrong container", { ...spoken, audio: new File([mp4], "wrong", { type: "audio/webm" }) }, 415],
];

it.each(rejected)("rejects %s before either model", async (_, fields, status) => {
  expect((await post(request(fields))).status).toBe(status);
  expect(fakeSarvam.transcribe).not.toHaveBeenCalled();
  expect(fakeSarvam.decide).not.toHaveBeenCalled();
});

it("matches the browser host when Next normalizes loopback URLs to localhost", async () => {
  const body = new FormData();
  body.set("part", typed.part);
  body.set("text", typed.text);
  const local = (origin: string) => new Request("http://localhost:3184/api/retell", {
    method: "POST", headers: { host: "127.0.0.1:3184", origin }, body,
  });
  expect((await post(local("http://localhost:3184"))).status).toBe(403);
  expect((await post(local("http://127.0.0.1:3184"))).status).toBe(200);
});

it("rejects malformed forms, repeated fields and cross-site requests", async () => {
  const body = new FormData();
  body.append("part", "1");
  body.append("text", heard);
  body.append("text", heard);
  expect((await post(new Request(origin, { method: "POST", headers: { origin }, body }))).status).toBe(400);
  expect((await post(request(typed, { "content-type": "multipart/form-data" }))).status).toBe(400);
  for (const value of ["", "https://reader.test.example", "http://reader.test", "null"]) {
    expect((await post(request(typed, { origin: value }))).status).toBe(403);
  }
  expect(fakeSarvam.decide).not.toHaveBeenCalled();
});

it.each([["RETELL", "off"], ["SARVAM_API_KEY", " "]])("disables calls via %s", async (name, value) => {
  vi.stubEnv(name, value);
  expect((await post(request(spoken))).status).toBe(503);
  expect(fakeSarvam.transcribe).not.toHaveBeenCalled();
  expect(fakeSarvam.decide).not.toHaveBeenCalled();
});

it("does not leak a provider error or turn incomplete answers into zero credit", async () => {
  fakeSarvam.transcribe.mockRejectedValueOnce(new Error(heard));
  fakeSarvam.decide.mockResolvedValueOnce({ answers: {} });
  for (const input of [spoken, typed]) {
    const response = await post(request(input));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "unavailable" });
  }
});

it("ends both calls at one 12 second deadline even when the provider stalls", async () => {
  vi.useFakeTimers();
  const started = Promise.withResolvers<void>();
  fakeSarvam.transcribe.mockImplementation(() => new Promise((resolve) => {
    started.resolve();
    setTimeout(() => resolve({ transcript: heard }), 8000);
  }));
  fakeSarvam.decide.mockImplementation(() => new Promise(() => {}));
  const pending = post(request(spoken));
  // Let the multipart stream finish parsing before advancing the model clock.
  await started.promise;
  expect(fakeSarvam.transcribe).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(11999);
  expect(fakeSarvam.decide).toHaveBeenCalledOnce();
  const { abortSignal } = fakeSarvam.decide.mock.calls[0][1];
  expect(abortSignal.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect((await pending).status).toBe(504);
  expect(abortSignal.aborted).toBe(true);
});

const visit = (visitor: number) => post(request(typed, { "x-forwarded-for": "192.0.2." + visitor }));

it("limits each visitor to ten per hour", async () => {
  vi.useFakeTimers();
  for (let i = 0; i < 10; i++) expect((await visit(1)).status).toBe(200);
  expect((await visit(1)).status).toBe(429);
  expect((await visit(2)).status).toBe(200);
  vi.advanceTimersByTime(3600000);
  expect((await visit(1)).status).toBe(200);
  expect(fakeSarvam.decide).toHaveBeenCalledTimes(12);
});

it("limits the whole server to 150 a day across visitors", async () => {
  vi.useFakeTimers();
  for (let i = 1; i <= 150; i++) expect((await visit(i)).status).toBe(200);
  expect((await visit(151)).status).toBe(429);
  expect(fakeSarvam.decide).toHaveBeenCalledTimes(150);
  vi.advanceTimersByTime(86400000);
  expect((await visit(151)).status).toBe(200);
});
