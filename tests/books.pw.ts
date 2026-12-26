import { continuePastPractice } from "./practice";
import { readFileSync } from "node:fs";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import proof from "../content/proof.kn.json" with { type: "json" };
import { render, tokenize } from "../lib/akshara";
import { coverage } from "../lib/order";

const poem = "haavina-haadu";
const story = "koti-chennaya-1";
const key = "maatra:v1";
const firstLetters = proof.scenes.map((scene) => scene.shape);
const invitation = "New here? Learn your first nine letters in two minutes.";

const test = base.extend({
  page: async ({ page }, runTest) => {
    const requests: string[] = [];
    const errors: string[] = [];
    await page.route("https://api.sarvam.ai/**", (route) => {
      requests.push(route.request().url());
      return route.abort();
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.install();
    await runTest(page);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  },
});

function bookText(book: string) {
  return readFileSync("content/books/" + book + ".txt", "utf8").trim();
}

function percent(book: string, learned: string[]) {
  const syllables = tokenize(bookText(book)).flatMap((token) =>
    token.type === "syllable" ? [token.syllable] : []
  );
  return Math.round(100 * coverage(syllables, new Set(learned)));
}

async function saved(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}"), key);
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const bookLink = (page: Page, book: string) => page.locator('a[href="/read/' + book + '"]');
const section = (page: Page) => page.locator("[data-page]");
const keep = (page: Page) => button(page, "Keep reading");
const newLetters = (page: Page) => page.getByText("New on this page", { exact: true });

async function activate(page: Page, control: Locator, keyboard: boolean) {
  await expect(control).toBeVisible();
  if (!keyboard) return control.tap();
  for (let i = 0; i < 20; i++) {
    if (await control.evaluate((el) => document.activeElement === el)) break;
    await page.keyboard.press("Tab");
  }
  await expect(control).toBeFocused();
  await page.keyboard.press("Enter");
}

async function snapshot(page: Page, name: string) {
  if (!process.env.REVIEW) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "docs/review/" + page.viewportSize()!.width + "-" + name + ".png" });
}

async function checkLayout(page: Page) {
  const layout = await keep(page).evaluate((button) => {
    const root = document.documentElement;
    const { top, bottom } = button.getBoundingClientRect();
    return {
      horizontalOverflow: root.scrollWidth - root.clientWidth,
      visibleWithoutScrolling: window.scrollY === 0 && top >= 0 && bottom <= window.innerHeight,
    };
  });
  expect(layout).toEqual({ horizontalOverflow: 0, visibleWithoutScrolling: true });
}

async function onPage(page: Page, n: number, total: number) {
  await expect(section(page)).toHaveAttribute("data-page", String(n));
  await expect(page.getByText("Page " + n + " of " + total, { exact: true })).toBeVisible();
  if (n > 1) await expect(section(page)).toBeFocused();
}

async function skipPart(page: Page, n: number) {
  if (![9, 17, 24, 29].includes(n)) return;
  await expect(page.getByRole("heading", { name: "What happened so far?" })).toBeVisible();
  await page.clock.fastForward(500);
  await button(page, "Skip").tap();
}

async function proofToShelf(page: Page, keyboard: boolean) {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(link(page, "Books")).toHaveCount(0);
  for (let i = 0; i < proof.scenes.length; i++) {
    await page.clock.fastForward(1100);
    await expect(page.getByRole("listitem")).toHaveCount(i + 1);
    if (keyboard) await page.keyboard.press("ArrowRight");
    else await keep(page).tap();
  }
  await continuePastPractice(page, keyboard);
  for (const place of proof.places) {
    await expect(page.locator("[data-board] [lang=kn]")).toHaveText(place.native);
    for (const action of ["Check", "I read it"]) {
      await page.clock.fastForward(510);
      await activate(page, button(page, action), keyboard);
    }
  }
  expect((await saved(page)).learned).toEqual(firstLetters);
  await activate(page, link(page, "Read a Kannada book"), keyboard);
  await expect(page).toHaveURL("/books");
  await expect(page.getByText(invitation)).toHaveCount(0);
  const entries = page.locator("li");
  for (const [i, book] of [poem, story].entries()) {
    const title = i === 0 ? "ಹಾವಿನ ಹಾಡು" : "ಕೋಟಿ ಚೆನ್ನಯ";
    await expect(entries.nth(i).locator("h2")).toHaveText(render(tokenize(title), new Set(firstLetters)));
    await expect(entries.nth(i)).toContainText("You can already read " + percent(book, firstLetters) + "% of it");
    await expect(bookLink(page, book)).toHaveText("Read");
  }
}

for (const input of ["touch", "keyboard"]) {
  test("proof, poem and story by " + input, async ({ page }) => {
    const keyboard = input === "keyboard";
    await page.emulateMedia({ reducedMotion: "reduce" });
    await proofToShelf(page, keyboard);
    await activate(page, bookLink(page, poem), keyboard);

    for (const book of [poem, story]) {
      const length = book === poem ? 4 : 29;
      for (let n = 1; n <= length; n++) {
        await onPage(page, n, length);
        await checkLayout(page);
        await page.clock.fastForward(1100);
        await checkLayout(page);
        if (book === poem) {
          await expect(newLetters(page)).toBeVisible();
          await expect(section(page).locator("[data-fresh]").first()).toBeVisible();
          if (!keyboard) await snapshot(page, "poem-" + n);
        } else if (!keyboard && [1, 10, 29].includes(n)) {
          await snapshot(page, "story-" + n);
        }
        if (keyboard && book === story && n === 3) {
          await activate(page, link(page, "Books"), keyboard);
          await expect(bookLink(page, story)).toHaveText("Continue on page 3");
          return;
        }
        if (keyboard) await page.keyboard.press(["ArrowRight", "Space", "Enter"][(n - 1) % 3]);
        else await keep(page).tap();
        if (book === story) await skipPart(page, n);
      }
      const end = page.getByRole("heading", { level: 1 });
      await expect(end).toBeFocused();
      await expect(link(page, "Books")).toBeVisible();
      const { learned } = await saved(page);
      if (book === poem) {
        await expect(end).toHaveText("You finished The snake song.");
        expect(learned).toHaveLength(20);
        await expect(page.locator("main")).toContainText(
          "You know 20 letters. You can now read " + percent(story, learned) + "% of Koti Chennaya."
        );
        if (!keyboard) await snapshot(page, "poem-end");
        await activate(page, link(page, "Read Koti Chennaya"), keyboard);
      } else {
        await expect(end).toHaveText("You finished the opening of Koti Chennaya.");
        expect(learned).toHaveLength(32);
        await expect(page.locator("main")).toContainText("You know 32 letters.");
        await snapshot(page, "story-end");
      }
    }
  });
}

test("the first press reveals a page and forward input waits for the change", async ({ page }) => {
  await page.goto("/read/" + poem);
  await onPage(page, 1, 4);
  await expect(section(page).locator("[data-native]")).toHaveCount(0);
  await keep(page).tap();
  await expect(section(page).locator("[data-fresh]").first()).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await keep(page).tap();
  await onPage(page, 1, 4);
  await section(page).evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  const letter = section(page).locator("button[lang=kn]").first();
  await letter.tap();
  await expect(section(page).getByRole("status")).toHaveText(/^[a-z]+$/i);
  await expect(letter).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await onPage(page, 2, 4);
  await page.keyboard.press("Space");
  await onPage(page, 2, 4);
  await page.keyboard.press("ArrowLeft");
  await onPage(page, 1, 4);
  await expect(section(page)).toBeFocused();
});

test("a new reader can open the story directly and finish it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/books");
  await expect(link(page, invitation)).toHaveAttribute("href", "/");
  await expect(page.locator("main")).not.toContainText("You can already read");
  await expect(page.locator("main")).not.toContainText(/[\u0c80-\u0cff]/);
  await expect(page.locator("li")).toHaveCount(2);
  await expect(page.locator("li").nth(0)).toContainText(
    "The snake song. A children's poem in four verses, by Panje Mangesh Rao."
  );
  await expect(page.locator("li").nth(1)).toContainText(
    "Koti Chennaya. The opening of a 1924 telling of a legend from Tulu Nadu, by Panje Mangesh Rao."
  );
  await snapshot(page, "books-new");
  await bookLink(page, story).tap();
  for (let n = 1; n <= 29; n++) {
    await onPage(page, n, 29);
    await checkLayout(page);
    await page.clock.fastForward(1100);
    await checkLayout(page);
    await keep(page).tap();
    await skipPart(page, n);
  }
  await expect(page.locator("main")).toContainText("You know 26 letters.");
  expect((await saved(page)).learned).toHaveLength(26);
});

test("reload and Back preserve learning, Keep them preserves the shelf, Forget them resets it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await proofToShelf(page, false);
  await page.goto("/");
  await link(page, "Books").tap();
  await bookLink(page, poem).tap();
  await onPage(page, 1, 4);
  await page.clock.fastForward(1100);
  await expect(newLetters(page)).toBeVisible();
  await keep(page).tap();
  await onPage(page, 2, 4);
  await page.clock.fastForward(1100);
  await expect(newLetters(page)).toBeVisible();
  const state = await saved(page);
  expect(state.learned).toHaveLength(15);
  const verses = bookText(poem).split(/\r?\n\s*\r?\n/);

  async function revisited(n: number) {
    await expect(section(page)).toHaveAttribute("data-page", String(n));
    const expected = render(tokenize(verses[n - 1]), new Set<string>(state.learned));
    for (const elapsed of [0, 2000]) {
      if (elapsed) await page.clock.fastForward(elapsed);
      const text = await section(page).locator("p:has([data-word])").allTextContents();
      expect(text.join("\n").trim()).toBe(expected);
      await expect(newLetters(page)).toHaveCount(0);
      await expect(section(page).locator("[data-fresh]")).toHaveCount(0);
      expect(await section(page).evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    }
  }

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await revisited(2);
  expect(await saved(page)).toEqual(state);
  await button(page, "Back").tap();
  await revisited(1);
  await keep(page).tap();
  await revisited(2);
  await link(page, "Books").tap();
  await expect(bookLink(page, poem)).toHaveText("Continue on page 2");
  await snapshot(page, "books-returning");

  const before = await saved(page);
  await button(page, "Forget my letters").tap();
  await expect(page.getByText("Forget all 15 letters and start over?")).toBeVisible();
  await button(page, "Keep them").tap();
  expect(await saved(page)).toEqual(before);
  await expect(bookLink(page, poem)).toHaveText("Continue on page 2");
  await button(page, "Forget my letters").tap();
  await button(page, "Forget them").tap();
  await expect(link(page, invitation)).toBeVisible();
  await expect(bookLink(page, poem)).toHaveText("Read");
  await expect(bookLink(page, story)).toHaveText("Read");
  const reset = await saved(page);
  expect(reset.learned ?? []).toEqual([]);
  expect(reset.books ?? {}).toEqual({});
});

for (const problem of ["malformed JSON", "invalid progress", "blocked storage"]) {
  test(problem + " keeps every screen usable", async ({ page }) => {
    await page.addInitScript(({ key, problem }) => {
      if (problem === "blocked storage") {
        Object.defineProperty(window, "localStorage", {
          get() { throw new DOMException("Storage blocked", "SecurityError"); },
        });
      } else {
        localStorage.setItem(key, problem === "malformed JSON" ? "{" :
          JSON.stringify({ learned: 42, books: { "haavina-haadu": { current: -4 } } }));
      }
    }, { key, problem });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(keep(page)).toBeVisible();
    await page.goto("/books");
    await expect(link(page, invitation)).toBeVisible();
    for (const [book, length] of [[poem, 4], [story, 29]] as const) {
      await page.goto("/read/" + book);
      await onPage(page, 1, length);
      await page.clock.fastForward(1100);
      await expect(newLetters(page)).toBeVisible();
      await keep(page).tap();
      await onPage(page, 2, length);
    }
  });
}

test("only a completed change saves its letters, and Back can interrupt it", async ({ page }) => {
  await page.goto("/read/" + poem);
  await onPage(page, 1, 4);
  await keep(page).tap();
  await section(page).evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished));
  });
  const first = (await saved(page)).learned;
  expect(first.length).toBeGreaterThan(0);
  await keep(page).tap();
  await onPage(page, 2, 4);
  await page.keyboard.press("ArrowRight");
  expect(await section(page).evaluate((el) =>
    el.getAnimations({ subtree: true }).some((a) => a.playState === "running")
  )).toBe(true);
  await page.keyboard.press("ArrowLeft");
  await onPage(page, 1, 4);
  expect((await saved(page)).learned).toEqual(first);
});

test("a visit before any letters change can still be forgotten", async ({ page }) => {
  await page.goto("/read/" + poem);
  await onPage(page, 1, 4);
  await link(page, "Books").tap();
  await expect(link(page, invitation)).toBeVisible();
  await expect(bookLink(page, poem)).toHaveText("Continue on page 1");
  await button(page, "Forget my letters").tap({ timeout: 2500 });
  await button(page, "Forget them").tap();
  await expect(bookLink(page, poem)).toHaveText("Read");
  expect(await saved(page)).toEqual({});
});
