import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import proof from "../content/proof.kn.json" with { type: "json" };
import { newLetters } from "../lib/letters";
import { makePages } from "../lib/pages";

const verses = makePages(readFileSync("content/books/haavina-haadu.txt", "utf8"), "poem");

async function openBook(page: Page, poem: boolean) {
  const learned = new Set(proof.scenes.map((scene) => scene.shape));
  const count = poem ? 1 : verses.length;
  for (let i = 0; i < count; i++) {
    for (const shape of newLetters(verses, i, learned, "poem")) learned.add(shape);
  }
  const books = { "haavina-haadu": { current: poem ? 1 : 0, seen: count, finished: count } };
  await page.addInitScript((data) => localStorage.setItem("maatra:v1", data),
    JSON.stringify({ learned: [...learned], books }));
  await page.goto(poem ? "/read/haavina-haadu" : "/read/koti-chennaya-1");
  await expect(page.locator("[data-page]")).toHaveAttribute("data-page", poem ? "2" : "1");
}

async function openLastScene(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (let i = 1; i < proof.scenes.length; i++) {
    await expect(page.locator("[data-scene]")).toHaveAttribute("data-scene", String(i));
    await page.clock.fastForward(1100);
    await expect(page.getByRole("listitem")).toHaveCount(i);
    await page.keyboard.press("ArrowRight");
  }
  await expect(page.locator("[data-scene]")).toHaveAttribute("data-scene", "9");
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function measure(page: Page) {
  return page.locator("p:has([data-word])").evaluate((paragraph) => {
    // Measure the ink inside the word, not its reserved box or a letter's
    // enlarged tap target. Include the ordinary English words in the proof.
    const range = document.createRange();
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    const words: { left: number; right: number; middle: number }[] = [];
    let space = true;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement!;
      if (parent.closest('[aria-hidden="true"]')) continue;
      for (const match of (node.textContent ?? "").matchAll(/\S+|\s+/gu)) {
        if (/\s/u.test(match[0])) {
          space = true;
          continue;
        }
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const rect = (parent.closest("[data-native]") ?? range).getBoundingClientRect();
        if (space) {
          words.push({ left: rect.left, right: rect.right, middle: rect.top + rect.height / 2 });
        } else {
          words[words.length - 1].right = rect.right;
        }
        space = false;
      }
    }

    const edge = paragraph.getBoundingClientRect().left;
    const lineHeight = parseFloat(getComputedStyle(paragraph).lineHeight);
    const starts: number[] = [];
    const gaps: number[] = [];
    const lines = words.map((word, i) => {
      const previous = words[i - 1];
      if (!previous || word.middle - previous.middle > lineHeight / 2) starts.push(word.left - edge);
      else gaps.push(word.left - previous.right);
      return starts.length;
    });
    return { lines, starts, gaps };
  });
}

for (const example of ["verse 2", "story page 1", "proof scene 9"]) {
  test(example + " holds each line and closes the gaps after the change", async ({ page }) => {
    // Freeze before navigation so even a slow font load cannot reveal the letters.
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now + 60_000);
    if (example === "proof scene 9") await openLastScene(page);
    else await openBook(page, example === "verse 2");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("[data-fresh]")).toHaveCount(0);
    const before = await measure(page);

    await page.clock.fastForward(1100);
    await expect(page.locator("[data-fresh]").first()).toBeVisible();
    expect((await measure(page)).lines).toEqual(before.lines);
    await page.locator("p:has([data-word])").evaluate(async (p) => {
      await Promise.all(p.getAnimations({ subtree: true }).map((a) => a.finished));
    });
    const after = await measure(page);
    expect(after.lines).toEqual(before.lines);
    expect(after.starts.length).toBeGreaterThan(1);
    expect(Math.max(...after.starts.map(Math.abs))).toBeLessThanOrEqual(0.5);
    expect(after.gaps.length).toBeGreaterThan(1);
    expect(Math.min(...after.gaps)).toBeGreaterThan(0);
    expect(Math.max(...after.gaps) - Math.min(...after.gaps)).toBeLessThanOrEqual(1);
  });
}
