import { afterEach, beforeEach, expect, it, vi } from "vitest";
import lines from "../../../content/books/aloud.json";

const fakeDocAi = vi.hoisted(() => ({ parse: vi.fn(), getStatus: vi.fn(), getResults: vi.fn() }));
vi.mock("sarvamai", () => ({
  SarvamAIClient: class FakeSarvamClient {
    docAi = fakeDocAi;
  },
}));

const origin = "https://reader.test";
const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0xff, 0xd9])],
  "private-name.jpg", { type: "image/jpeg" });
const id = "private-job-id";
const [first, second] = lines["haavina-haadu"];
const block = { text: first, layout_tag: "paragraph", reading_order: 1 };
function result(blocks: unknown[]) {
  return { type: "digitise", job_id: id, status: "completed", documents: [{ pages: [{ blocks }] }] };
}

function request(files: (File | string)[] = [photo], headers: Record<string, string> = {}, signal?: AbortSignal) {
  const body = new FormData();
  for (const file of files) body.append("photo", file);
  return new Request(origin + "/api/page", { method: "POST", headers: { origin, ...headers }, body, signal });
}

let post: typeof import("./route").POST;
beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("SARVAM_API_KEY", "fake-key-for-tests");
  vi.stubEnv("RETELL", "");
  vi.useFakeTimers();
  post = (await import("./route")).POST;
  fakeDocAi.parse.mockResolvedValue({ job_id: id, status: "completed" });
  fakeDocAi.getResults.mockResolvedValue(result([block]));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("submits one JPEG anonymously, polls every second, and returns only page text", async () => {
  expect((await import("./route")).maxDuration).toBe(30);
  const started = Promise.withResolvers<void>();
  fakeDocAi.parse.mockImplementationOnce(async () => {
    started.resolve();
    return { job_id: id, status: "pending" };
  });
  fakeDocAi.getStatus.mockResolvedValueOnce({ job_id: id, status: "running" })
    .mockResolvedValueOnce({ job_id: id, status: "completed" });
  fakeDocAi.getResults.mockResolvedValueOnce(result([
    { ...block, text: second, reading_order: 2 }, block, { ...block, layout_tag: "image", reading_order: 3 },
  ]));
  const pending = post(request());
  await started.promise;
  await vi.advanceTimersByTimeAsync(999);
  expect(fakeDocAi.getStatus).not.toHaveBeenCalled();
  expect(fakeDocAi.parse).toHaveBeenCalledOnce();
  const [input, options] = fakeDocAi.parse.mock.calls[0];
  expect(input).toEqual({
    file: [expect.objectContaining({ type: "image/jpeg", name: "page.jpg", size: photo.size })],
    model: "sarvam-vision-v1", language: "kn-IN", output_format: "json", auto_orient: true,
  });
  expect(options.abortSignal).toBeInstanceOf(AbortSignal);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(fakeDocAi.getStatus).toHaveBeenCalledExactlyOnceWith(id, {}, options);
  expect(fakeDocAi.getResults).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  const response = await pending;
  expect(fakeDocAi.getStatus).toHaveBeenCalledTimes(2);
  expect(fakeDocAi.getResults).toHaveBeenCalledExactlyOnceWith(id, {}, options);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ text: first + "\n\n" + second });
});

it("accepts exactly 2 MB", async () => {
  const full = new File([photo, new ArrayBuffer(2_000_000 - photo.size)], photo.name, { type: photo.type });
  expect((await post(request([full]))).status).toBe(200);
});

it("rejects missing, duplicate, empty, oversized, mislabeled and spoofed photos before parsing", async () => {
  const invalid: [(File | string)[], number][] = [
    [[], 400], [[photo, photo], 400], [["url"], 400], [[new File([], "empty.jpg")], 400],
    [[new File([new ArrayBuffer(2_000_001)], "large.jpg", { type: photo.type })], 413],
    [[new File([photo], "wrong.png", { type: "image/png" })], 415],
    [[new File(["not JPEG"], photo.name, { type: photo.type })], 415],
    [[new File([new Uint8Array([0xff, 0xd8, 0])], photo.name, { type: photo.type })], 415],
  ];
  for (const [files, status] of invalid) expect((await post(request(files))).status).toBe(status);
  expect((await post(request([photo], { "content-length": "3000000" }))).status).toBe(413);
  expect(fakeDocAi.parse).not.toHaveBeenCalled();
});

it("requires same origin, an enabled route and a key", async () => {
  expect((await post(request([photo], { origin: origin + ".example" }))).status).toBe(403);
  vi.stubEnv("RETELL", "off");
  expect((await post(request())).status).toBe(503);
  vi.stubEnv("RETELL", "");
  vi.stubEnv("SARVAM_API_KEY", "");
  expect((await post(request())).status).toBe(503);
  expect(fakeDocAi.parse).not.toHaveBeenCalled();
});

it("distinguishes no Kannada from a failed job, including image descriptions", async () => {
  for (const blocks of [[], [{ ...block, text: "English" }], [{ ...block, layout_tag: "image" }]]) {
    fakeDocAi.getResults.mockResolvedValueOnce(result(blocks));
    const response = await post(request());
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "no-kannada" });
  }
});

it("hides failed jobs, malformed replies and provider errors", async () => {
  fakeDocAi.parse.mockRejectedValueOnce(new Error(id))
    .mockResolvedValueOnce({ job_id: id, status: "rejected" })
    .mockResolvedValueOnce({ job_id: id, status: "failed" });
  fakeDocAi.getResults.mockResolvedValueOnce({ ...result([block]), type: "extract" })
    .mockResolvedValueOnce(result([{ text: first }]))
    .mockRejectedValueOnce(new Error(id));
  for (let i = 0; i < 6; i++) {
    const response = await post(request());
    expect(response.status).toBe(502);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "unavailable" });
  }
  expect(fakeDocAi.getResults).toHaveBeenCalledTimes(3);
});

it("cuts off a stalled provider after 25 seconds and stops polling when the reader leaves", async () => {
  for (const leaving of [false, true]) {
    const started = Promise.withResolvers<void>();
    fakeDocAi.parse.mockImplementationOnce(async () => {
      started.resolve();
      return { job_id: id, status: "pending" };
    });
    fakeDocAi.getStatus.mockImplementation(() => new Promise(() => {}));
    const controller = new AbortController();
    const pending = post(request([photo], {}, controller.signal));
    await started.promise;
    await vi.advanceTimersByTimeAsync(leaving ? 1_000 : 24_999);
    const { abortSignal } = fakeDocAi.getStatus.mock.calls.at(-1)![2];
    expect(abortSignal.aborted).toBe(false);
    if (leaving) controller.abort();
    else await vi.advanceTimersByTimeAsync(1);
    expect((await pending).status).toBe(504);
    expect(abortSignal.aborted).toBe(true);
    expect(fakeDocAi.getResults).not.toHaveBeenCalled();
  }
});

const visit = (id: number) => post(request([photo], { "x-forwarded-for": "192.0.2." + id }));

it("limits visitors to six pages an hour", async () => {
  for (let i = 0; i < 6; i++) expect((await visit(1)).status).toBe(200);
  expect((await visit(1)).status).toBe(429);
  expect((await visit(2)).status).toBe(200);
  vi.advanceTimersByTime(3_600_000);
  expect((await visit(1)).status).toBe(200);
  expect(fakeDocAi.parse).toHaveBeenCalledTimes(8);
});

it("limits all visitors combined to 60 pages a day", async () => {
  for (let i = 0; i < 60; i++) expect((await visit(i)).status).toBe(200);
  expect((await visit(60)).status).toBe(429);
  expect(fakeDocAi.parse).toHaveBeenCalledTimes(60);
  vi.advanceTimersByTime(86_400_000);
  expect((await visit(60)).status).toBe(200);
});
