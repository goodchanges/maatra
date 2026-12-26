import { continuePastPractice } from "./practice";
import { expect, test, type Page } from "@playwright/test";
import proof from "../content/proof.kn.json" with { type: "json" };

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const scene = (page: Page) => page.locator("[data-scene]");

async function doubleTap(page: Page, name: string) {
  // The second tap must hit the same spot, even when a different button is there.
  const target = button(page, name);
  await expect(target).toBeVisible();
  const { x, y } = await target.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
}

async function finishChange(page: Page) {
  await expect(scene(page).locator("[data-fresh]").first()).toBeVisible();
  await scene(page).evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
}

test("a double tap in scene 2 stops in scene 3", async ({ page }) => {
  await page.goto("/");
  await finishChange(page);
  await button(page, "Keep reading").tap();
  await expect(scene(page)).toHaveAttribute("data-scene", "2");
  await finishChange(page);
  await doubleTap(page, "Keep reading");
  await expect(scene(page)).toHaveAttribute("data-scene", "3");
  await finishChange(page);
  await expect(scene(page)).toHaveAttribute("data-scene", "3");
});

test("an early press reveals the letters and forward controls wait for the change", async ({ page }) => {
  await page.goto("/");
  const keep = button(page, "Keep reading");
  await expect(scene(page).getByRole("listitem")).toHaveCount(0);
  await keep.tap();
  await expect(scene(page)).toHaveAttribute("data-scene", "1");
  await expect(scene(page).getByRole("listitem")).toHaveCount(1);
  expect(await scene(page).evaluate((el) =>
    el.getAnimations({ subtree: true }).some((a) => a.playState === "running")
  )).toBe(true);
  await page.keyboard.press("ArrowRight");
  await keep.tap();
  await expect(scene(page)).toHaveAttribute("data-scene", "1");
  await finishChange(page);
  await page.keyboard.press("ArrowRight");
  await expect(scene(page)).toHaveAttribute("data-scene", "2");
  await page.keyboard.press("Space");
  await expect(scene(page).getByRole("listitem")).toHaveCount(2);
  await page.keyboard.press("Enter");
  await expect(scene(page)).toHaveAttribute("data-scene", "2");
  await button(page, "Back").tap();
  await expect(scene(page)).toHaveAttribute("data-scene", "1");
});

test("reduced motion still takes one press to reveal, then advances immediately", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  for (const [i, key] of ["Enter", "Space", "ArrowRight"].entries()) {
    await expect(scene(page).getByRole("listitem")).toHaveCount(i);
    await page.keyboard.press(key);
    await expect(scene(page)).toHaveAttribute("data-scene", String(i + 1));
    await expect(scene(page).getByRole("listitem")).toHaveCount(i + 1);
    await page.keyboard.press(key);
    await expect(scene(page)).toHaveAttribute("data-scene", String(i + 2));
  }
});

test("Right Arrow moves on from a focused Kannada letter", async ({ page }) => {
  await page.goto("/");
  await finishChange(page);
  const letter = scene(page).locator("button[lang=kn]").first();
  await letter.click();
  await expect(letter).toBeFocused();
  await expect(scene(page).getByRole("status")).toHaveText("ja");
  await page.keyboard.press("ArrowRight");
  await expect(scene(page)).toHaveAttribute("data-scene", "2");
});

async function openBoards(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  for (let i = 0; i < proof.scenes.length; i++) {
    await page.clock.fastForward(1100);
    await expect(scene(page).getByRole("listitem")).toHaveCount(i + 1);
    await button(page, "Keep reading").tap();
  }
  await continuePastPractice(page);
  await expect(button(page, "Check")).toBeVisible();
  await page.clock.fastForward(501);
}

test("a double tap on Check reveals the same board without scoring it", async ({ page }) => {
  await openBoards(page);
  await doubleTap(page, "Check");
  const board = page.locator("[data-board]");
  await expect(board.locator("[lang=kn]")).toHaveText(proof.places[0].native);
  await expect(board.locator("[aria-live]")).toHaveText(proof.places[0].english);
  for (const [i] of proof.places.entries()) {
    if (i > 0) {
      await page.clock.fastForward(501);
      await button(page, "Check").tap();
    }
    await page.clock.fastForward(501);
    await button(page, "Not quite").tap();
  }
  await expect(page.getByRole("heading")).toContainText("0 of 4");
});

test("a double tap on I read it leaves the next board unanswered", async ({ page }) => {
  await openBoards(page);
  await button(page, "Check").tap();
  await page.clock.fastForward(501);
  await doubleTap(page, "I read it");
  const board = page.locator("[data-board]");
  await expect(board.locator("[lang=kn]")).toHaveText(proof.places[1].native);
  await expect(board.locator("[aria-live]")).toBeEmpty();
  await expect(button(page, "Check")).toBeVisible();
});

async function expectReadingFocus(page: Page) {
  const target = page.locator("section:focus, h1:focus");
  await expect(target).toHaveAttribute("tabindex", "-1");
  await expect(target).toHaveCSS("outline-style", "none");
}

test("focus follows navigation, checks, the result and restart without stealing initial focus", async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await finishChange(page);
  await expect(page.locator("body")).toBeFocused();
  for (let i = 0; i < proof.scenes.length; i++) {
    await expect(scene(page)).toHaveAttribute("data-scene", String(i + 1));
    await page.clock.fastForward(1100);
    await expect(scene(page).getByRole("listitem")).toHaveCount(i + 1);
    await page.keyboard.press("Enter");
    if (i + 1 < proof.scenes.length) {
      await expect(scene(page)).toHaveAttribute("data-scene", String(i + 2));
    } else {
      await continuePastPractice(page, true);
      await expect(button(page, "Check")).toBeVisible();
    }
    await expectReadingFocus(page);
    if (i === 0) {
      await page.keyboard.press("ArrowLeft");
      await expect(scene(page)).toHaveAttribute("data-scene", "1");
      await expectReadingFocus(page);
      await page.clock.fastForward(1100);
      await expect(scene(page).getByRole("listitem")).toHaveCount(1);
      await page.keyboard.press("ArrowRight");
      await expect(scene(page)).toHaveAttribute("data-scene", "2");
      await expectReadingFocus(page);
    }
  }
  for (const place of proof.places) {
    await expect(page.locator("[data-board] [lang=kn]")).toHaveText(place.native);
    await page.clock.fastForward(501);
    await button(page, "Check").tap();
    await expect(button(page, "I read it")).toBeFocused();
    await page.clock.fastForward(501);
    await page.keyboard.press("Enter");
    await expectReadingFocus(page);
  }
  await expect(page.getByRole("heading")).toContainText("all 4");
  await button(page, "Start again").tap();
  await expect(scene(page)).toHaveAttribute("data-scene", "1");
  await expectReadingFocus(page);
});

test("board controls ignore keyboard presses through 499 ms and accept them at 500 ms", async ({ page }) => {
  await openBoards(page);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 1000));
  await page.keyboard.press("Tab");
  await expect(button(page, "Check")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "I read it")).toBeFocused();
  await page.clock.fastForward(499);
  await page.keyboard.press("Enter");
  await expect(button(page, "I read it")).toBeFocused();
  await page.clock.fastForward(1);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-board] [lang=kn]")).toHaveText(proof.places[1].native);
  await page.keyboard.press("Tab");
  await expect(button(page, "Check")).toBeFocused();
  await page.clock.fastForward(499);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-board] [aria-live]")).toBeEmpty();
  await page.clock.fastForward(1);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-board] [aria-live]")).toHaveText(proof.places[1].english);
});
