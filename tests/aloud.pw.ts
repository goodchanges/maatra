import { continuePastPractice } from "./practice";
import { expect, test, type Page } from "@playwright/test";
import lines from "../content/books/aloud.json" with { type: "json" };
import proof from "../content/proof.kn.json" with { type: "json" };
import manifest from "../public/sounds/manifest.json" with { type: "json" };
import { tokenize } from "../lib/akshara";

test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

const poem = "haavina-haadu";
const story = "koti-chennaya-1";
type Book = keyof typeof lines;
const path = (book: Book) => "/read/" + book + "/aloud";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const line = (page: Page, n: number) => page.locator('[data-line="' + n + '"]');
const controls = (page: Page) => page.locator("[data-controls]");
const shapes = (text: string) => tokenize(text).flatMap(t => t.type === "syllable" ? t.syllable.shapes : []);
const ready = "Read it aloud";
const next = "Next line";
const entry = "Read a page with no English letters";

declare global {
  interface Window {
    aloud: {
      calls: number;
      tracks: MediaStreamTrack[];
      plays: HTMLMediaElement[];
      uploads: { book: string; line: string; size: number; type: string }[];
      signal?: AbortSignal | null;
      deny?: () => void;
      allow?: () => void;
    };
  }
}

test.beforeEach(async ({ page }) => {
  await page.context().grantPermissions(["microphone"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.route(/^(https:\/\/api\.sarvam\.ai\/|.*\/api\/aloud$)/, route => {
    expect.soft(route.request().url(), "Unexpected check without a stand-in").toBe("");
    return route.abort();
  });
  page.on("pageerror", error => { expect.soft(error).toBeUndefined(); });
  await page.addInitScript(() => {
    // Observe the actual player, Chromium's fake microphone and the form before upload.
    window.aloud = { calls: 0, tracks: [], plays: [], uploads: [] };
    const media = navigator.mediaDevices;
    const getMedia = media.getUserMedia.bind(media);
    media.getUserMedia = async options => {
      window.aloud.calls++;
      const stream = await getMedia(options);
      window.aloud.tracks.push(...stream.getTracks());
      return stream;
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.playbackRate = 0.25;
      window.aloud.plays.push(this);
      return play.call(this);
    };
    const fetch = window.fetch;
    window.fetch = (url, options) => {
      if (url === "/api/aloud" && options?.body instanceof FormData) {
        const data = options.body;
        const file = data.get("audio") as File;
        window.aloud.signal = options.signal;
        window.aloud.uploads.push({
          book: String(data.get("book")), line: String(data.get("line")), size: file.size, type: file.type,
        });
      }
      return fetch(url, options);
    };
  });
});

async function seed(page: Page, learned: string[], books: Record<string, object> = {}) {
  await page.addInitScript(data => {
    if (!localStorage.getItem("maatra:v1")) localStorage.setItem("maatra:v1", data);
  }, JSON.stringify({ learned: [...new Set(learned)], books }));
}

async function current(page: Page, n: number) {
  await expect(page.locator('[data-line][aria-current="step"]')).toHaveAttribute("data-line", String(n));
  await page.clock.fastForward(500);
}

async function layout(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(() => {
    const items = [...document.querySelectorAll("[data-line], [data-controls], [data-controls] button")];
    const fits = items.every(el => {
      const { top, left, bottom, right } = el.getBoundingClientRect();
      return left >= 0 && right <= innerWidth && (innerWidth === 320 || (top >= 0 && bottom <= innerHeight));
    });
    return fits && document.documentElement.scrollWidth <= innerWidth && (innerWidth === 320 || !scrollY);
  });
  expect(result).toBe(true);
}

async function review(page: Page, state: string) {
  await layout(page);
  if (process.env.REVIEW) {
    const width = page.viewportSize()!.width;
    await page.screenshot({ path: `docs/review/${width}-aloud-${state}.png` });
  }
}

async function checkLines(page: Page, book: Book, numbers = [1, 2, 3, 4]) {
  await expect(page.getByRole("heading", { name: "This page has no English letters." })).toBeVisible();
  await expect(page.locator("main")).toContainText("Every line is from the book you just read. Read it aloud.");
  await expect(page.locator("[data-line]")).toHaveCount(numbers.length);
  for (const n of numbers) {
    await expect(line(page, n).locator("[data-word]")).toHaveText(lines[book][n - 1].split(" "));
  }
  const learned: string[] = await page.evaluate(() => JSON.parse(localStorage.getItem("maatra:v1")!).learned);
  const printed = (await page.locator("[data-line]").allInnerTexts()).join(" ");
  expect(printed).not.toMatch(/[a-z]/i);
  expect(shapes(await page.locator("main").innerText()).filter(s => !learned.includes(s))).toEqual([]);
  await layout(page);
}

async function start(page: Page, action = ready) {
  await button(page, action).tap();
  await expect(button(page, "Done")).toBeVisible();
  expect(await page.evaluate(() => window.aloud.tracks.at(-1)?.readyState)).toBe("live");
}

// Hold the stand-in response until the checking UI and microphone cleanup can be inspected.
async function submit(page: Page, book: Book, n: number, heard: boolean[] | "silence" | "failure", auto = false) {
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/aloud", async route => {
    await gate.promise;
    if (Array.isArray(heard)) await route.fulfill({ json: { heard } });
    else await route.fulfill({ status: heard === "silence" ? 422 : 503, json: { error: heard } });
  }, { times: 1 });
  // MediaRecorder needs real samples even when the page clock is virtual.
  await page.waitForTimeout(200);
  if (auto) await page.clock.fastForward(12_000);
  else {
    await page.clock.fastForward(500);
    await button(page, "Done").tap();
  }
  await expect(controls(page)).toContainText("Listening…");
  await expect(controls(page).getByRole("button")).toHaveCount(0);
  expect(await page.evaluate(() => window.aloud.tracks.every(t => t.readyState === "ended"))).toBe(true);
  const upload = await page.evaluate(() => window.aloud.uploads.at(-1));
  expect(upload).toMatchObject({ book, line: String(n), type: expect.stringMatching(/^audio\/(webm|mp4)/) });
  expect(upload!.size).toBeGreaterThan(0);
  gate.resolve();
}

test("proof to poem to all eight words aloud, including a second try, then Koti Chennaya", async ({ page }) => {
  await page.goto("/");
  for (let i = 1; i <= proof.scenes.length; i++) {
    await expect(page.locator("[data-scene]")).toHaveAttribute("data-scene", String(i));
    await page.clock.fastForward(1100);
    await expect(page.getByRole("listitem")).toHaveCount(i);
    await button(page, "Keep reading").tap();
  }
  await continuePastPractice(page);
  for (const place of proof.places) {
    await expect(page.locator("[data-board] [lang=kn]")).toHaveText(place.native);
    for (const action of ["Check", "I read it"]) {
      await page.clock.fastForward(510);
      await button(page, action).tap();
    }
  }
  await link(page, "Read a Kannada book").tap();
  await page.locator('a[href="/read/haavina-haadu"]').tap();
  for (let i = 1; i <= 4; i++) {
    await expect(page.locator("[data-page]")).toHaveAttribute("data-page", String(i));
    await page.clock.fastForward(1100);
    await expect(page.getByText("New on this page")).toBeVisible();
    await button(page, "Keep reading").tap();
  }
  await expect(link(page, entry)).toHaveAttribute("href", path(poem));
  const before = await page.evaluate(() => localStorage.getItem("maatra:v1"));
  await link(page, entry).tap();
  await checkLines(page, poem);
  await expect(page.locator("main")).toContainText("Your voice goes to Sarvam's Saaras to become text. Maatra doesn't save it.");
  await review(page, "ready");
  for (let n = 1; n <= 4; n++) {
    await current(page, n);
    const words = line(page, n).locator("[data-word]");
    await start(page);
    if (n === 3) {
      await page.clock.fastForward(3000);
      await expect(controls(page)).toContainText("0:03 of 0:12");
      await review(page, "recording");
      await submit(page, poem, n, [true, false, true]);
      await expect(controls(page)).toContainText("Tap a dark word to hear it, then try again.");
      await expect.poll(() => line(page, n).evaluate(el => [...el.querySelectorAll("[data-word]")]
        .map(word => word.hasAttribute("data-heard")))).toEqual([true, false, true]);
      expect(await page.locator("main").ariaSnapshot()).toContain("2 of 3 words heard");
      await review(page, "some");
      await words.nth(1).tap();
      const files: Record<string, string> = manifest;
      const sound = "/sounds/" + files[lines[poem][2].split(" ")[1]];
      await expect.poll(() => page.evaluate(() => new URL(window.aloud.plays[0].src).pathname)).toBe(sound);
      expect(await page.evaluate(() => window.aloud.plays[0].paused)).toBe(false);
      await start(page, "Try again");
      expect(await page.evaluate(() => window.aloud.plays[0].paused)).toBe(true);
      await expect(line(page, n).locator("[data-heard]")).toHaveCount(2);
      await words.nth(1).evaluate((el: HTMLButtonElement) => el.click());
      expect(await page.evaluate(() => window.aloud.plays.length)).toBe(1);
      await submit(page, poem, n, [false, true, false]);
    } else {
      await submit(page, poem, n, lines[poem][n - 1].split(" ").map(() => true));
    }
    await expect(controls(page)).toContainText("You read it.");
    await expect(page.locator("main")).toContainText("Checked by Sarvam's Saaras.");
    await expect(line(page, n).locator("[data-heard]")).toHaveCount(await words.count());
    if (n === 4) {
      await expect(page.locator("[data-heard]")).toHaveCount(8);
      await review(page, "all");
    }
    await button(page, n === 4 ? "Finish" : next).tap();
  }
  await expect(page.getByRole("heading")).toHaveText("You read 8 words with no English letters.");
  await review(page, "end");
  expect(await page.evaluate(() => localStorage.getItem("maatra:v1"))).toBe(before);
  await link(page, "Read Koti Chennaya").tap();
  await expect(page).toHaveURL("/read/" + story);
});

test("a denied microphone, silence, failed check and unmatched speech all allow moving on", async ({ page }) => {
  await seed(page, lines[story].flatMap(shapes));
  await page.goto(path(story));
  await checkLines(page, story);
  await current(page, 1);
  // Hold one permission request, then refuse it. The next attempts use Chromium's fake device.
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const getMedia = media.getUserMedia;
    media.getUserMedia = () => new Promise((_resolve, reject) => {
      window.aloud.deny = () => {
        media.getUserMedia = getMedia;
        reject(new DOMException("Permission denied", "NotAllowedError"));
      };
    });
  });
  await button(page, ready).tap();
  await expect(button(page, "Waiting for microphone…")).toBeDisabled();
  await expect(button(page, next)).toBeVisible();
  await layout(page);
  await page.evaluate(() => window.aloud.deny!());
  await expect(controls(page)).toContainText("We couldn't use the microphone. Tap a word to hear it, and read on.");
  await layout(page);
  await button(page, next).tap();
  for (const [n, result] of [[2, "silence"], [3, "failure"], [4, "unmatched"]] as const) {
    await current(page, n);
    await start(page);
    await submit(page, story, n, result === "unmatched" ? [false, false, false] : result, n === 2);
    await expect(controls(page)).toContainText(result === "failure" ?
      "We couldn't check it this time." : "We didn't catch that. Try again a little louder.");
    await expect(button(page, "Try again")).toBeVisible();
    await expect(page.locator("[data-heard]")).toHaveCount(0);
    await layout(page);
    await button(page, n === 4 ? "Finish" : next).tap();
  }
  await expect(page.getByRole("heading")).toHaveText("That was a whole page with no English letters.");
  await expect(link(page, "Books")).toHaveAttribute("href", "/books");
});

test("early links point to the proof or the right book", async ({ page }) => {
  for (const learned of [[], proof.scenes.map(s => s.shape)]) {
    if (learned.length) await seed(page, learned);
    for (const book of [poem, story] as const) {
      await page.goto(path(book));
      await expect(page.locator("main")).toContainText("This page opens when you know enough letters.");
      const href = learned.length ? "/read/" + book : "/";
      await expect(page.locator('a[href="' + href + '"]')).toBeVisible();
      await expect(page.locator("[data-line]")).toHaveCount(0);
      await expect(button(page, ready)).toHaveCount(0);
      if (!learned.length && book === poem) await review(page, "early");
    }
  }
});

test("shelf requires completion, three eligible lines retain their book numbers, reload starts over", async ({ page }) => {
  const learned = lines[story].slice(1).flatMap(shapes);
  await seed(page, learned);
  await page.goto("/books");
  await expect(page.locator('a[href="/read/koti-chennaya-1"]')).toBeVisible();
  await expect(link(page, "Read aloud")).toHaveCount(0);
  await page.goto(path(story));
  await checkLines(page, story, [2, 3, 4]);
  await current(page, 2);
  await start(page);
  await submit(page, story, 2, [true, false, false, false]);
  await expect(page.locator("[data-heard]")).toHaveCount(1);
  await button(page, next).tap();
  await current(page, 3);
  await button(page, next).tap();
  await current(page, 4);
  await button(page, "Finish").tap();
  await expect(page.getByRole("heading")).toHaveText("You read 1 word with no English letters.");
  await page.reload();
  await current(page, 2);
  await expect(page.locator("[data-heard]")).toHaveCount(0);
  await page.evaluate(id => {
    const data = JSON.parse(localStorage.getItem("maatra:v1")!);
    data.books[id] = { current: 0, seen: 29, finished: 29 };
    localStorage.setItem("maatra:v1", JSON.stringify(data));
  }, story);
  await page.goto("/books");
  await expect(link(page, "Read aloud")).toHaveAttribute("href", path(story));
  await link(page, "Read aloud").tap();
  await current(page, 2);
});

for (const delay of [100, 400]) {
  test("Done ignores a second press at " + delay + " ms on the first try and on retry", async ({ page }, info) => {
    await seed(page, lines[poem].flatMap(shapes));
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
    await page.goto(path(poem));
    await current(page, 1);
    const done = button(page, "Done");
    for (const [attempt, action] of [ready, "Try again"].entries()) {
      const box = (await button(page, action).boundingBox())!;
      const x = box.x + 20;
      const y = box.y + box.height / 2;
      const press = () => info.project.name === "phone" ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      await press();
      await expect(done).toBeVisible();
      await page.clock.fastForward(delay);
      expect(await done.evaluate((el, [x, y]) => document.elementFromPoint(x, y) === el, [x, y])).toBe(true);
      await press();
      expect(await page.evaluate(() => window.aloud.tracks.at(-1)?.readyState)).toBe("live");

      await page.clock.fastForward(499 - delay);
      await done.press("Enter");
      await done.press("Space");
      expect(await page.evaluate(() => ({
        calls: window.aloud.calls, sent: window.aloud.uploads.length, track: window.aloud.tracks.at(-1)?.readyState,
      }))).toEqual({ calls: attempt + 1, sent: attempt, track: "live" });
      await page.route("**/api/aloud", route => route.fulfill({ json: { heard: [attempt === 1] } }), { times: 1 });
      await page.waitForTimeout(200); // Gather real samples while the page clock stays at 499 ms.
      await page.clock.fastForward(1);
      await press();
      await expect(controls(page)).toContainText(attempt ? "You read it." : "We didn't catch that.");
      expect(await page.evaluate(() => window.aloud.uploads.length)).toBe(attempt + 1);
    }
  });
}

test("Enter follows the recording and result controls without taking focus back from a word or link", async ({ page }) => {
  await seed(page, lines[poem].flatMap(shapes));
  await page.goto(path(poem));
  await current(page, 1);
  const done = button(page, "Done");
  await button(page, ready).focus();
  for (const heard of [false, true]) {
    await page.route("**/api/aloud", route => route.fulfill({ json: { heard: [heard] } }), { times: 1 });
    await page.keyboard.press("Enter");
    await expect(done).toBeFocused();
    await page.waitForTimeout(200);
    await page.clock.fastForward(500);
    await page.keyboard.press("Enter");
    await expect(button(page, heard ? next : "Try again")).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await current(page, 2);

  // Hold permission and the check so a reader can move away during each wait.
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const getMedia = media.getUserMedia;
    media.getUserMedia = async options => {
      await new Promise<void>(resolve => { window.aloud.allow = resolve; });
      return getMedia(options);
    };
  });
  await button(page, ready).press("Enter");
  await expect(button(page, "Waiting for microphone…")).toBeDisabled();
  const books = link(page, "Books");
  await books.focus();
  await page.evaluate(() => window.aloud.allow!());
  await expect(done).toBeVisible();
  await expect(books).toBeFocused();
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/aloud", async route => {
    await gate.promise;
    await route.fulfill({ json: { heard: [true, false] } });
  }, { times: 1 });
  await page.waitForTimeout(200);
  await page.clock.fastForward(500);
  await done.press("Enter");
  await expect(controls(page)).toContainText("Listening…");
  const word = line(page, 2).locator("[data-word]").last();
  await word.focus();
  gate.resolve();
  await expect(button(page, "Try again")).toBeVisible();
  await expect(word).toBeFocused();
});

test("a double tap cannot skip a line or open the microphone", async ({ page }) => {
  await seed(page, lines[poem].flatMap(shapes), { [poem]: { current: 0, seen: 4, finished: 4 } });
  await page.goto("/books");
  await expect(link(page, "Read aloud")).toHaveAttribute("href", path(poem));
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  await link(page, "Read aloud").tap();
  await expect(button(page, ready)).toBeVisible();
  await button(page, ready).tap();
  expect(await page.evaluate(() => window.aloud.calls)).toBe(0);
  await current(page, 1);
  await button(page, next).tap();
  await button(page, next).tap();
  await page.clock.fastForward(499);
  await button(page, ready).press("Enter");
  expect(await page.evaluate(() => window.aloud.calls)).toBe(0);
  await expect(line(page, 2)).toHaveAttribute("aria-current", "step");
  await page.clock.fastForward(1);
  await button(page, next).tap();
  await expect(line(page, 3)).toHaveAttribute("aria-current", "step");
});

test("leaving stops a recording and cancels a pending check", async ({ page }) => {
  await seed(page, lines[poem].flatMap(shapes));
  for (const checking of [false, true]) {
    await page.goto(path(poem));
    await current(page, 1);
    await start(page);
    const gate = Promise.withResolvers<void>();
    if (checking) {
      await page.route("**/api/aloud", async route => {
        await gate.promise;
        await route.fulfill({ json: { heard: [true] } });
      }, { times: 1 });
      await page.waitForTimeout(200);
      await page.clock.fastForward(500);
      await button(page, "Done").tap();
      await expect(controls(page)).toContainText("Listening…");
    }
    await link(page, "Books").tap();
    await expect(page).toHaveURL("/books");
    await expect.poll(() => page.evaluate(() => window.aloud.tracks[0].readyState)).toBe("ended");
    if (checking) await expect.poll(() => page.evaluate(() => window.aloud.signal?.aborted)).toBe(true);
    else expect(await page.evaluate(() => window.aloud.uploads)).toEqual([]);
    gate.resolve();
  }
});

test("both books fit 320 px without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page, [...lines[poem], ...lines[story]].flatMap(shapes));
  for (const book of [poem, story] as const) {
    await page.goto(path(book));
    await checkLines(page, book);
  }
});
