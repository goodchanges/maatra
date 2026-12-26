import { continuePastPractice } from "./practice";
import { expect, test, type Page } from "@playwright/test";
import proof from "../content/proof.kn.json" with { type: "json" };

async function checkLayout(page: Page) {
  const layout = await page.evaluate(() => {
    const root = document.documentElement;
    const buttons = Array.from(document.querySelectorAll("button"));
    return {
      overflow: root.scrollWidth - root.clientWidth,
      undersized: buttons.filter((button) => {
        const { width, height } = button.getBoundingClientRect();
        return width < 44 || height < 44;
      }).map((button) => button.textContent),
    };
  });
  expect(layout).toEqual({ overflow: 0, undersized: [] });
}

async function activate(page: Page, name: string, keyboard: boolean) {
  const button = page.getByRole("button", { name, exact: true });
  await expect(button).toBeVisible();
  // These are deliberate presses, after the new board controls have settled.
  if (["Check", "I read it", "Not quite"].includes(name)) await page.clock.fastForward(510);
  if (!keyboard) return button.tap();
  for (let i = 0; i < 4; i++) {
    if (await button.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
}

for (const input of ["touch", "keyboard"]) {
  test("reads the full proof offline with " + input, async ({ page, context }) => {
    const keyboard = input === "keyboard";
    const requests: string[] = [];
    const errors: string[] = [];
    context.on("request", (request) => requests.push(request.url()));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.install();
    await page.goto("/");
    const atLoad = requests.length;
    await context.setOffline(true);
    await expect(page).toHaveTitle("Maatra: read the language you already speak");

    const story = page.locator("[data-scene]");
    const words = story.locator("[data-word]");
    const letters = story.getByRole("listitem");
    const save = async (name: string) => {
      if (!keyboard && process.env.SAVE_REVIEW) {
        const width = page.viewportSize()!.width;
        await page.screenshot({ path: "docs/review/" + width + "-" + name + ".png" });
      }
    };

    for (let i = 0; i < proof.scenes.length; i++) {
      const scene = i + 1;
      await expect(story).toHaveAttribute("data-scene", String(scene));
      await checkLayout(page);
      const positions = () => words.evaluateAll((items) =>
        items.map((item) => Math.round(item.getBoundingClientRect().top))
      );
      const initial = await positions();
      if (scene === 1) {
        expect(await words.allTextContents()).toEqual(["Raja.", "Raja", "Raja"]);
      }
      await page.clock.fastForward(1100);
      await expect(letters).toHaveCount(scene);
      await expect(story.locator("[data-fresh]").first()).toBeVisible();
      expect(await positions()).toEqual(initial);
      await story.evaluate(async (element) => {
        await Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished));
      });
      expect(await positions()).toEqual(initial);
      await checkLayout(page);
      if (scene === 1) {
        expect(await words.allTextContents()).toEqual(["Raಜ.", "Raಜ", "Raಜ"]);
      }
      if ([1, 2, 7].includes(scene)) await save("scene-" + scene);
      if (scene === 9) {
        expect((await words.allTextContents()).join("")).not.toMatch(/[a-z]/i);
        await expect(letters).toHaveText(["ಜ", "ಯ", "ರ", "ನ", "ಗ", "ಮ", "◌ಾ", "ವ", "◌ಿ"]);
      }
      if (keyboard) await page.keyboard.press(["Enter", "Space", "ArrowRight"][i % 3]);
      else await activate(page, "Keep reading", false);
    }

    await continuePastPractice(page, keyboard);
    await expect(page.getByRole("heading")).toHaveText(
      "These are real places in and around Bengaluru. What does this one say?"
    );
    const boards = page.locator("[data-board]");
    for (const [i, place] of proof.places.entries()) {
      await expect(boards).toHaveCount(1);
      await expect(boards.locator("[lang=kn]")).toHaveText(place.native);
      await expect(boards.locator("[aria-live]")).toBeEmpty();
      await checkLayout(page);
      if (i === 0) await save("board");
      await activate(page, "Check", keyboard);
      await expect(boards.locator("[aria-live]")).toHaveText(place.english);
      await checkLayout(page);
      await activate(page, i === 1 ? "Not quite" : "I read it", keyboard);
    }
    await expect(page.getByRole("heading")).toHaveText(
      "You just read 3 of 4 place names in a script you couldn't read when you opened this page."
    );
    await expect(boards).toHaveCount(4);
    await expect(boards.locator("[aria-live]")).toHaveText(proof.places.map((place) => place.english));
    await checkLayout(page);
    await save("final");
    await activate(page, "Start again", keyboard);
    await expect(story).toHaveAttribute("data-scene", "1");
    await expect(letters).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(requests.filter((url) => new URL(url).hostname === "api.sarvam.ai")).toEqual([]);
    expect(requests.slice(atLoad)).toEqual([]);
  });
}

test("offers temporary help, respects control focus and supports going back", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  const story = page.locator("[data-scene]");
  const buttons = story.locator("button[lang=kn]");
  const hint = story.getByRole("status");
  await page.clock.fastForward(1100);
  await expect(buttons).toHaveCount(3);
  expect(await story.evaluate((s) => s.getAnimations({ subtree: true }).length)).toBe(0);
  await page.keyboard.press("Tab");
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(hint).toHaveText("ja");
  if (process.env.SAVE_REVIEW) await page.screenshot({ path: "test-results/hint-" + page.viewportSize()!.width + ".png" });
  await expect(story).toHaveAttribute("data-scene", "1");
  await page.clock.fastForward(2000);
  await expect(hint).toHaveCount(0, { timeout: 3000 });
  await page.keyboard.press("Space");
  await expect(hint).toHaveText("ja");
  await page.keyboard.press("ArrowRight");
  await expect(story).toHaveAttribute("data-scene", "2");
  await page.clock.fastForward(1100);
  await expect(buttons).toHaveCount(7);
  await buttons.nth(0).tap();
  await expect(hint).toHaveText("Ja");
  await buttons.nth(1).tap();
  await expect(hint).toHaveText("ya");
  await page.keyboard.press("ArrowLeft");
  await expect(story).toHaveAttribute("data-scene", "1");
  await page.clock.fastForward(1100);
  await expect(buttons).toHaveCount(3);
  await activate(page, "Keep reading", false);
  await activate(page, "Back", false);
  await expect(story).toHaveAttribute("data-scene", "1");
});

test("counts each answer and starts a new attempt at zero", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  for (const count of [4, 0, 1, 2]) {
    for (let i = 0; i < proof.scenes.length; i++) {
      await page.clock.fastForward(1100);
      await expect(page.getByRole("listitem")).toHaveCount(i + 1);
      await activate(page, "Keep reading", false);
    }
    await continuePastPractice(page);
    for (let i = 0; i < proof.places.length; i++) {
      await activate(page, "Check", false);
      await activate(page, i < count ? "I read it" : "Not quite", false);
    }
    const expected = count === 4 ? "all 4" : count + " of 4";
    await expect(page.getByRole("heading")).toContainText(expected + " place names");
    await checkLayout(page);
    await activate(page, "Start again", false);
  }
});
