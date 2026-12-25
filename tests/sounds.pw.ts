import { readFileSync } from "node:fs";
import { expect, test as base, type Page } from "@playwright/test";
import proof from "../content/proof.kn.json" with { type: "json" };
import { tokenize } from "../lib/akshara";
import { splitWords } from "../lib/words";

const verse = readFileSync("content/books/haavina-haadu.txt", "utf8").split(/\r?\n\r?\n/)[0];
const words = splitWords(tokenize(verse));

function soundPaths() {
  const manifest: Record<string, string> = JSON.parse(readFileSync("public/sounds/manifest.json", "utf8"));
  return words.map(({ native }) => {
    expect(manifest[native]).toBeTruthy();
    return "/sounds/" + manifest[native];
  });
}

declare global {
  interface Window {
    soundPlays: { file: string; start: number; player: HTMLMediaElement }[];
  }
}

const test = base.extend({
  page: async ({ page }, runTest) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.route("https://api.sarvam.ai/**", (route) => {
      problems.push(route.request().url());
      return route.abort();
    });
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript((learned) => {
      localStorage.setItem("maatra:v1", JSON.stringify({ learned, books: {} }));
      window.soundPlays = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        // Observe the real player and give the shortest words time to be interrupted.
        this.playbackRate = 0.25;
        window.soundPlays.push({ file: new URL(this.src).pathname, start: this.currentTime, player: this });
        return play.call(this);
      };
    }, proof.scenes.map((s) => s.shape));
    await runTest(page);
    expect(problems).toEqual([]);
  },
});

// Give real playback a fresh browser, separate from offline proof sessions.
test.use({ launchOptions: {} });

async function openVerse(page: Page) {
  await page.goto("/read/haavina-haadu");
  await expect(page.getByText("Tap any word to hear it.")).toBeVisible();
  await page.clock.fastForward(1100);
  await expect(page.getByText("New on this page")).toBeVisible();
  return page.locator("p [data-word]");
}

const played = (page: Page) => page.evaluate(() => window.soundPlays.map((p) => p.file));
const active = (page: Page) => page.evaluate(() => {
  const players = new Set(window.soundPlays.map((p) => p.player));
  return [...players].filter((p) => !p.paused).map((p) => new URL(p.src).pathname);
});

test("only the visible verse preloads, and taps switch and restart the right recordings", async ({ page }) => {
  const files = soundPaths();
  const requested = new Set<string>();
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith(".mp3")) requested.add(path);
  });
  const items = await openVerse(page);
  await expect.poll(() => [...requested].sort()).toEqual([...new Set(files)].sort());
  expect(await played(page)).toEqual([]);
  await expect(items).toHaveCount(words.length);
  await expect(page.locator("button button")).toHaveCount(0);

  const latin = items.nth(1);
  const mixed = items.nth(0);
  const kannada = items.nth(3);
  await expect(latin).toHaveText(/^[a-z]+$/i);
  await expect(mixed).toHaveText(/[a-z]/i);
  await expect(mixed).toHaveText(/[\u0c80-\u0cff]/);
  await expect(kannada).toHaveText(words[3].native);

  await latin.tap();
  expect(await played(page)).toEqual([files[1]]);
  await expect(latin).toHaveAttribute("data-playing");
  await expect.poll(() => active(page)).toEqual([files[1]]);
  await mixed.tap();
  await expect(mixed).toHaveAttribute("data-playing");
  await expect(latin).not.toHaveAttribute("data-playing");
  expect(await active(page)).toEqual([files[0]]);

  await expect.poll(() => page.evaluate(() => window.soundPlays.at(-1)!.player.currentTime))
    .toBeGreaterThan(0.02);
  await mixed.tap();
  expect(await page.evaluate(() => window.soundPlays.at(-1)!.start)).toBeLessThan(0.02);

  await kannada.locator("button[lang=kn]").first().tap();
  await expect(kannada.getByRole("status")).toHaveText("baa");
  expect(await played(page)).toEqual([files[1], files[0], files[0], files[3]]);
  expect(await active(page)).toEqual([files[3]]);
  await page.clock.fastForward(2000);
  await expect(kannada.getByRole("status")).toHaveCount(0);
  await page.getByRole("listitem").filter({ hasText: "as in baagila" }).getByRole("button").tap();
  expect(await played(page)).toEqual([files[1], files[0], files[0], files[3], files[3]]);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "2");
  expect(await active(page)).toEqual([]);
  await expect(page.getByText("Tap any word to hear it.")).toHaveCount(0);
});

test("keyboard playback works on every kind of word and the arrow turns the page", async ({ page }) => {
  const files = soundPaths();
  const items = await openVerse(page);
  const tabbable = await items.evaluateAll((elements) => elements.every((word) =>
    [...word.querySelectorAll("button")].some((b) => b.tabIndex >= 0 && !b.disabled && !b.matches("[lang=kn]"))
  ));
  expect(tabbable).toBe(true);
  for (const i of [0, 1, 3]) {
    const button = items.nth(i).locator("button:not([lang=kn])");
    await button.focus();
    await page.keyboard.press(i === 1 ? "Space" : "Enter");
    await expect(button).toBeFocused();
  }
  expect(await played(page)).toEqual([files[0], files[1], files[3]]);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "2");
  expect(await active(page)).toEqual([]);
});

test("a missing MP3 leaves spelling help and page controls usable", async ({ page }) => {
  const files = soundPaths();
  const missing = page.waitForResponse((r) => new URL(r.url()).pathname === files[3] && r.status() === 404);
  await page.route("**" + files[3], (route) => route.fulfill({ status: 404 }));
  const items = await openVerse(page);
  await missing;
  await items.nth(3).locator("button[lang=kn]").first().tap();
  await expect(page.getByRole("status")).toHaveText("baa");
  await expect(page.locator("[data-playing]")).toHaveCount(0);
  await items.nth(1).tap();
  await expect.poll(() => active(page)).toEqual([files[1]]);
  await page.getByRole("button", { name: "Keep reading" }).tap();
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", "2");
});

test("the shelf credits the voice and the story offers sound without autoplay", async ({ page }) => {
  await page.goto("/books");
  await expect(page.getByText("Words are spoken by Bulbul, an AI voice from Sarvam.")).toBeVisible();
  await page.locator('a[href="/read/koti-chennaya-1"]').tap();
  await expect(page.getByText("Tap any word to hear it.")).toBeVisible();
  await page.clock.fastForward(1100);
  expect(await played(page)).toEqual([]);
});

test("taps across the full width of a word stay in that word at 360 and 320", async ({ page }) => {
  const files = soundPaths();
  const items = await openVerse(page);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await page.evaluate(() => new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const boxes = await items.evaluateAll((words) => words.map((word) => {
      const { left, right, top, bottom } = word.getBoundingClientRect();
      const misses = [];
      for (let y = Math.ceil(top); y < bottom; y++) {
        for (let x = Math.ceil(left); x < right; x++) {
          if (document.elementFromPoint(x, y)?.closest("button")?.closest("[data-word]") !== word) {
            const hit = document.elementFromPoint(x, y);
            misses.push({ x, y, left, right, top, bottom, hit: hit?.className,
              rect: hit?.getBoundingClientRect().toJSON() });
            break;
          }
        }
      }
      return { left, right, y: (top + bottom) / 2, misses };
    }));
    expect(boxes).toHaveLength(words.length);
    for (const [i, box] of boxes.entries()) {
      expect(box.misses, width + "px, word " + i).toEqual([]);
      for (const x of [Math.ceil(box.left), Math.ceil(box.right) - 1]) {
        const before = (await played(page)).length;
        await page.touchscreen.tap(x, box.y);
        expect((await played(page)).slice(before)).toEqual([files[i]]);
      }
    }
  }
});
