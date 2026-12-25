import { expect, test, type Page, type Request as BrowserRequest } from "@playwright/test";
import story from "../content/books/koti-chennaya-1.events.json" with { type: "json" };

// Use a dedicated browser for capture, independent of book audio and offline tests.
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

const path = "/read/koti-chennaya-1";
const spoken = "He went hunting, stepped on a thorn and his men carried him to a house.";
const typed = "I remember a hunting trip.";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const box = (page: Page) => page.getByRole("textbox", { name: "Your story" });
const tracks = (page: Page) => page.evaluate(() => window.micTracks.map((track) => track.readyState));

declare global {
  interface Window { micTracks: MediaStreamTrack[]; micCalls: number; checkSignal?: AbortSignal | null }
}

async function review(page: Page, state: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  if (process.env.REVIEW) {
    const width = page.viewportSize()!.width;
    await page.screenshot({ path: `docs/review/${width}-retell-${state}.png`, fullPage: true });
  }
}

async function openPart(page: Page, allowMic = true, freeze = false) {
  await page.context().grantPermissions(allowMic ? ["microphone"] : []);
  if (!allowMic) {
    // Chromium's auto-accept flag takes precedence over grantPermissions([]).
    // Deny capture in the document itself so getUserMedia really rejects.
    await page.route(path, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "permissions-policy": "microphone=()" } });
    });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.addInitScript(() => {
    // An old bookmark, only on the first load. Reloads must use the reader's own writes.
    if (!sessionStorage.seeded) {
      sessionStorage.seeded = "yes";
      const books = { "koti-chennaya-1": { current: 8, seen: 9, finished: 8 } };
      localStorage.setItem("maatra:v1", JSON.stringify({ learned: [], books }));
    }
    window.micCalls = 0;
    window.micTracks = [];
    const getMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      window.micCalls++;
      const stream = await getMedia(constraints);
      window.micTracks.push(...stream.getTracks());
      return stream;
    };
  });

  // Chromium supplies the audio. This stand-in keeps the server out of browser tests
  // and lets us hold a response until the checking message is on screen.
  const requests: BrowserRequest[] = [];
  const response = Promise.withResolvers<{ status?: number; json: object }>();
  await page.route("**/api/retell", async (route) => {
    requests.push(route.request());
    await route.fulfill(await response.promise);
  });
  await page.route("https://api.sarvam.ai/**", (route) => {
    expect.soft(new URL(route.request().url()).hostname).not.toBe("api.sarvam.ai");
    return route.abort();
  });
  page.on("pageerror", (error) => { expect.soft(error).toBeUndefined(); });
  await page.goto(path);
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "9");
  if (freeze) await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  await button(page, "Keep reading").tap();
  await expect(page.getByRole("heading", { name: "What happened so far?" })).toBeVisible();
  expect(await tracks(page)).toEqual([]);
  if (!freeze) await page.clock.fastForward(500);
  return { requests, reply: response.resolve };
}

test("retelling buttons ignore a second tap at 400 ms and presses through 499 ms", async ({ page }) => {
  await openPart(page, true, true);
  await page.clock.fastForward(400);
  await button(page, "Start talking").tap();
  expect(await page.evaluate(() => window.micCalls)).toBe(0);
  await page.clock.fastForward(99);
  await button(page, "Type instead").press("Enter");
  await button(page, "Skip").press("Enter");
  await expect(button(page, "Start talking")).toBeVisible();
  await page.clock.fastForward(1);
  await button(page, "Type instead").press("Enter");
  await expect(box(page)).toBeVisible();
});

test.describe("without AbortSignal.any", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(AbortSignal, "any");
      const original = window.fetch;
      window.fetch = (resource, options) => {
        if (resource === "/api/retell") window.checkSignal = options?.signal;
        return original(resource, options);
      };
    });
  });

  test("a check succeeds on older phones", async ({ page }) => {
    const { reply } = await openPart(page);
    expect(await page.evaluate(() => typeof AbortSignal.any)).toBe("undefined");
    await button(page, "Type instead").tap();
    await box(page).fill(typed);
    reply({ json: { text: typed, mentioned: ["hunt"] } });
    await button(page, "Check").tap();
    await expect(page.locator("main")).toContainText("You remembered 1 of 4.");
  });

  for (const leave of [false, true]) {
    test(leave ? "leaving cancels the check quietly" : "the check times out at 15 seconds", async ({ page }) => {
      const { requests, reply } = await openPart(page);
      await button(page, "Type instead").tap();
      await box(page).fill(typed);
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
      await button(page, "Check").tap();
      await expect.poll(() => requests.length).toBe(1);
      const main = page.locator("main");
      await page.clock.fastForward(14999);
      await expect(main).toContainText("Reading your story…");
      if (leave) {
        await link(page, "Books").tap();
        await expect(page).toHaveURL("/books");
        await expect.poll(() => page.evaluate(() => window.checkSignal?.aborted)).toBe(true);
      }
      await page.clock.fastForward(1);
      const failure = "We couldn't check it this time. Here's what happened:";
      if (leave) {
        await expect(main).not.toContainText(failure);
        await expect(link(page, "Continue on page 10")).toBeVisible();
      } else {
        await expect(main).toContainText(failure);
        expect(await page.evaluate(() => window.checkSignal?.aborted)).toBe(true);
        await expect(button(page, "Keep reading")).toBeVisible();
      }
      reply({ json: { text: typed, mentioned: ["hunt"] } });
    });
  }
});

test("talk, check once, correct a missed event and try again", async ({ page }) => {
  const { requests, reply } = await openPart(page);
  const main = page.locator("main");
  await expect(main).toContainText("Tell it back in your own words. Kannada, English, Hindi or a mix is fine.");
  await expect(main).toContainText("Your voice goes to Sarvam's Saaras to become text. Maatra doesn't save it.");
  await review(page, "start");
  await button(page, "Start talking").tap();
  const done = button(page, "Done");
  await expect(done).toBeVisible();
  expect(await tracks(page)).toEqual(["live"]);
  await page.clock.runFor(11_000);
  await expect(main).toContainText("0:12 of 0:25");
  await review(page, "recording");
  await done.evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(main).toContainText("Listening to your story…");
  await expect.poll(() => tracks(page)).toEqual(["ended"]);
  reply({ json: { text: spoken, mentioned: ["hunt", "thorn", "carried"] } });
  await expect(main).toContainText("You remembered 3 of 4.");
  await expect(main).toContainText("We heard:");
  await expect(main).toContainText(spoken);
  await expect(main).toContainText("Checked by Sarvam's Prism.");
  await expect(main).toContainText("Also in this part");
  await expect(link(page, "page 8")).toBeVisible();
  for (const event of story.parts[0].events) await expect(main).toContainText(event.text);
  await review(page, "result");
  await button(page, "I said that").tap();
  await expect(main).toContainText("You remembered 4 of 4.");
  await expect(main).toContainText("He passed out.");
  await expect(link(page, "page 8")).toHaveCount(0);
  await expect(button(page, "I said that")).toHaveCount(0);
  await button(page, "Try again").tap();
  await expect(button(page, "Start talking")).toBeVisible();
  await expect(main).not.toContainText(spoken);
  expect(requests).toHaveLength(1);
  expect(requests[0].method()).toBe("POST");
  expect(requests[0].headers()["content-type"]).toContain("multipart/form-data");
  expect(await page.evaluate(() => localStorage.getItem("maatra:v1"))).not.toContain(spoken);
});

test("type once, follow a missed event to its page and read past the part again", async ({ page }) => {
  const { requests, reply } = await openPart(page);
  await button(page, "Type instead").tap();
  await expect(box(page)).toHaveAttribute("maxlength", "600");
  await box(page).fill(typed);
  await review(page, "typing");
  await button(page, "Check").evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  const main = page.locator("main");
  await expect(main).toContainText("Reading your story…");
  reply({ json: { text: typed, mentioned: ["hunt"] } });
  await expect(main).toContainText("You remembered 1 of 4.");
  await expect(main).not.toContainText("We heard:");
  expect(requests).toHaveLength(1);
  const data = await new Request(requests[0].url(), {
    method: "POST", headers: requests[0].headers(), body: requests[0].postData(),
  }).formData();
  expect(Object.fromEntries(data)).toEqual({ part: "1", text: typed });
  expect(await tracks(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("maatra:v1"))).not.toContain(typed);
  await link(page, "page 8").tap();
  for (const number of [8, 9, 10]) {
    await expect(page.locator("[data-page]")).toHaveAttribute("data-page", String(number));
    if (number < 10) await button(page, "Keep reading").tap();
  }
});

test("refused microphone allows typing and a failed check still gives the recap", async ({ page }) => {
  const { reply } = await openPart(page, false);
  await button(page, "Start talking").tap();
  const main = page.locator("main");
  await expect(main).toContainText("We couldn't use the microphone. You can type it instead.");
  expect(await tracks(page)).toEqual([]);
  await box(page).fill(typed);
  reply({ status: 503, json: { error: "unavailable" } });
  await button(page, "Check").tap();
  await expect(main).toContainText("We couldn't check it this time. Here's what happened:");
  await expect(main).not.toContainText("You remembered");
  await expect(main).not.toContainText("Checked by Sarvam's Prism.");
  for (const event of story.parts[0].events) await expect(main).toContainText(event.text);
  await review(page, "failed");
  await button(page, "Keep reading").tap();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "10");
});

test("recording stops at 25 seconds and silence allows another attempt", async ({ page }) => {
  const { requests, reply } = await openPart(page);
  reply({ status: 422, json: { error: "silence" } });
  await button(page, "Start talking").tap();
  await expect(button(page, "Done")).toBeVisible();
  await page.clock.runFor(23_000);
  await expect(button(page, "Done")).toBeVisible();
  expect(requests).toHaveLength(0);
  await expect(page.locator("main")).toContainText("We didn't hear anything. Try again, or type it.");
  expect(requests).toHaveLength(1);
  expect(await tracks(page)).toEqual(["ended"]);
  await button(page, "Type instead").tap();
  await expect(box(page)).toBeVisible();
});

test("leaving stops the mic, page 10 resumes the retelling until skipped, and Forget clears it", async ({ page }) => {
  const { requests } = await openPart(page);
  await button(page, "Start talking").tap();
  await expect(button(page, "Done")).toBeVisible();
  await link(page, "Books").tap();
  await expect.poll(() => tracks(page)).toEqual(["ended"]);
  await page.reload();
  await link(page, "Continue on page 10").tap();
  await expect(button(page, "Start talking")).toBeVisible();
  await page.clock.fastForward(500);
  await button(page, "Skip").tap();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "10");
  await page.reload();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "10");
  await button(page, "Back").tap();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "9");
  await button(page, "Keep reading").tap();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "10");
  await link(page, "Books").tap();
  await button(page, "Forget my letters").tap();
  await button(page, "Forget them").tap();
  expect(await page.evaluate(() => localStorage.getItem("maatra:v1"))).toBeNull();
  expect(requests).toHaveLength(0);
});

test("no events means an unscored recap, then Keep reading resumes on page 10", async ({ page }) => {
  const { reply } = await openPart(page);
  await button(page, "Type instead").tap();
  await box(page).fill("Only the trees.");
  reply({ json: { text: "Only the trees.", mentioned: [] } });
  await button(page, "Check").tap();
  await expect(page.getByRole("heading", { name: "Here's what happened." })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("You remembered");
  for (const event of story.parts[0].events) await expect(page.locator("main")).toContainText(event.text);
  await button(page, "Keep reading").tap();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "10");
  await page.reload();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "10");
});
