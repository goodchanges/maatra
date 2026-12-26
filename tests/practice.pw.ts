import { expect, test, type Page } from "@playwright/test";
import kn from "../content/proof.kn.json" with { type: "json" };
import ml from "../content/proof.ml.json" with { type: "json" };

const label = "Practice before the signs";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const practice = (page: Page) => page.getByRole("region", { name: label });
const storage = (page: Page) => page.evaluate(() => ({ ...localStorage }));

async function openNinth(page: Page, route: string, motion: boolean) {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(route);
  for (let i = 1; i <= 9; i++) {
    await expect(page.getByRole("region", { name: `Scene ${i} of 9` })).toBeVisible();
    if (i === 9 && motion) await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.clock.fastForward(1100);
    await expect(page.getByRole("listitem")).toHaveCount(i);
    if (i < 9) await page.keyboard.press("ArrowRight");
  }
  await page.locator("[data-scene]").evaluate(async section => {
    await Promise.all(section.getAnimations({ subtree: true }).map(animation => animation.finished));
  });
}

for (const [lang, route, data] of [["kn", "/", kn], ["ml", "/malayalam", ml]] as const) {
  test(lang + " practice is immediately readable, keeps all nine letters and goes back to scene 9", async ({ page }) => {
    await openNinth(page, route, true);
    const before = await storage(page);
    const last = page.locator("[data-scene='9'] [data-word]");
    const ninth = await last.allTextContents();
    await page.keyboard.press("ArrowRight");
    const section = practice(page);
    await expect(section).toBeFocused();
    await expect(section.getByText("No new letters this time. Read it once before the signs.")).toBeVisible();
    await expect(section.locator("[data-fresh]")).toHaveCount(0);
    expect(await section.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    const words = new Map(Object.entries(data.words));
    const expected = data.practice.replace(/\{([^}]+)\}/g, (_, name: string) => words.get(name.replaceAll("|", ""))!);
    await expect(section.locator("p:has([data-word])")).toHaveText(expected);
    const letters = section.locator(`ul[lang=${lang}]`);
    await expect(letters.getByRole("listitem")).toHaveText(data.scenes.map(({ shape }) =>
      /^\p{M}/u.test(shape) ? "◌" + shape : shape
    ));
    expect(await letters.evaluate(ul => [...ul.children].every(li =>
      getComputedStyle(li).color === getComputedStyle(ul).color
    ))).toBe(true);
    await page.evaluate(() => document.fonts.ready);
    if (process.env.REVIEW) {
      await page.screenshot({ path: `docs/review/${page.viewportSize()!.width}-${lang}-practice.png` });
    }
    await section.locator(`[data-word] button[lang=${lang}]`).first().tap();
    await expect(section.getByRole("status")).toHaveText("Vi");
    await page.clock.fastForward(1999);
    await expect(section.getByRole("status")).toHaveText("Vi");
    await page.clock.fastForward(1);
    await expect(section.getByRole("status")).toHaveCount(0);
    expect(await storage(page)).toEqual(before);

    await button(page, "Back").tap();
    await expect(page.getByRole("region", { name: "Scene 9 of 9" })).toBeFocused();
    await expect(page.getByRole("listitem")).toHaveCount(9);
    expect(await last.allTextContents()).toEqual(ninth);
    expect(await storage(page)).toEqual(before);
    await page.clock.fastForward(500);
    await page.keyboard.press("ArrowRight");
    await expect(section).toBeFocused();
    await page.clock.fastForward(499);
    await page.keyboard.press("ArrowRight");
    await expect(section).toBeFocused();
    await page.clock.fastForward(1);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(`[data-board] [lang=${lang}]`)).toHaveText(data.places[0].native);
    await expect(section).toHaveCount(0);
    expect(await storage(page)).toEqual(before);
  });

  test(lang + " double presses stop on practice and then on the unanswered first sign at 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openNinth(page, route, false);
    const before = await storage(page);
    const keep = button(page, "Keep reading");
    async function doubleTapKeep() {
      await keep.scrollIntoViewIfNeeded();
      const point = await keep.evaluate(el => {
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
      await page.touchscreen.tap(point.x, point.y);
      await page.touchscreen.tap(point.x, point.y);
    }
    await doubleTapKeep();
    await expect(practice(page)).toBeVisible();
    // Also press the new control directly in case the layout put it elsewhere.
    await keep.tap();
    await expect(practice(page)).toBeVisible();
    await expect(page.locator("[data-board]")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.clock.fastForward(500);
    await doubleTapKeep();
    await button(page, "Check").tap();
    const board = page.locator("[data-board]");
    await expect(board.locator(`[lang=${lang}]`)).toHaveText(data.places[0].native);
    await expect(board.locator("[aria-live]")).toBeEmpty();
    await expect(button(page, "Check")).toBeVisible();
    expect(await storage(page)).toEqual(before);
  });
}
