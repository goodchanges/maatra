import { continuePastPractice } from "./practice";
import { expect, test, type Page } from "@playwright/test";
import data from "../checks/page-cases.json" with { type: "json" };
import proof from "../content/proof.kn.json" with { type: "json" };
import { render, tokenize } from "../lib/akshara";
import { syllables } from "../lib/pages";

const sample = data.cases[0].blocks.map(block => block.text).join("\n\n");
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const preview = (percent: number) =>
  `Your first nine letters would let you read ${percent}% of it. They take about two minutes.`;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.route(/^(https:\/\/api\.sarvam\.ai\/|.*\/api\/page$)/, route => {
    expect.soft(route.request().url(), "Unexpected request").toBe("");
    return route.abort();
  });
  page.on("pageerror", error => { expect.soft(error).toBeUndefined(); });
});

async function openSaved(page: Page, text: string, learned: string[] = []) {
  await page.goto("/page");
  await page.evaluate(({ text, learned }) => {
    localStorage.setItem("maatra:page", text);
    localStorage.setItem("maatra:v1", JSON.stringify({ learned, books: {} }));
  }, { text, learned });
  await page.reload();
  await expect(page.locator("[data-page-text]")).toBeVisible();
}

test("offers the proof only when it helps a reader who has no letters", async ({ page }) => {
  const unfamiliar = syllables(tokenize(sample))[0].native;
  await openSaved(page, unfamiliar);
  await expect(page.getByText("2 more letters would take you to 80%.")).toBeVisible();
  await expect(link(page, "Learn more letters")).toHaveAttribute("href", "/");

  const place = proof.places[0].native;
  await openSaved(page, place, [proof.scenes[0].shape]);
  await expect(page.getByRole("heading")).toHaveText("This page is waiting for you.");
  await expect(page.getByText(/more letters would take you to 80%/)).toBeVisible();
  await expect(link(page, "Learn more letters")).toHaveAttribute("href", "/books");

  await openSaved(page, place);
  await expect(page.getByText(preview(100))).toBeVisible();
  await expect(link(page, "Learn nine letters")).toHaveAttribute("href", "/");
});

const book = "Read a Kannada book";
const back = (percent: number) => `See your page: you can now read ${percent}% of it`;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function fit(page: Page, state?: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.REVIEW && state) {
    await page.screenshot({ path: `docs/review/${page.viewportSize()!.width}-${state}.png` });
  }
}

async function finishProof(page: Page) {
  for (const [index] of proof.scenes.entries()) {
    await expect(page.locator("[data-scene]")).toHaveAttribute("data-scene", String(index + 1));
    await page.clock.fastForward(1100);
    await expect(page.getByRole("listitem")).toHaveCount(index + 1);
    await button(page, "Keep reading").tap();
  }
  await continuePastPractice(page);
  for (const place of proof.places) {
    await expect(page.locator("[data-board] [lang=kn]")).toHaveText(place.native);
    for (const action of ["Check", "I read it"]) {
      await expect(button(page, action)).toBeVisible();
      await page.clock.fastForward(510);
      await button(page, action).tap();
    }
  }
  await expect(page.getByRole("heading")).toContainText("all 4 place names");
  await expect(link(page, book)).toHaveAttribute("href", "/books");
  await expect(button(page, "Start again")).toBeVisible();
}

for (const blocked of [false, true]) {
  test(`from a saved page through the proof and back ${blocked ? "with blocked storage at 320 px" : "with local storage"}`, async ({ page }) => {
    if (blocked) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", { get() { throw new Error("Blocked"); } });
      });
      await page.route("**/api/page", route => route.fulfill({ json: { text: sample } }), { times: 1 });
      await page.goto("/page");
      await expect(page.getByRole("heading")).toBeFocused();
      await page.clock.fastForward(510);
      await button(page, "Try a page from 1924").tap();
    } else {
      await openSaved(page, sample);
    }

    await expect(page.getByRole("heading")).toHaveText("This page is waiting for you.");
    await expect(page.getByText(preview(22))).toBeVisible();
    await expect(page.getByText(/more letters would take/)).toHaveCount(0);
    const text = page.locator("[data-page-text]");
    expect(await text.textContent()).toBe(render(tokenize(sample), new Set()));
    await fit(page, blocked ? undefined : "page-first-nine");
    await page.clock.fastForward(510);
    await link(page, "Learn nine letters").tap();
    await expect(page).toHaveURL("/");
    await finishProof(page);
    await expect(page.getByRole("link")).toHaveText([book, back(22)]);
    await expect(link(page, back(22))).toHaveAttribute("href", "/page");
    await fit(page, blocked ? undefined : "final-with-page");

    await link(page, back(22)).tap();
    await expect(page).toHaveURL("/page");
    await expect(page.getByRole("heading")).toHaveText("You can already read 22% of this page.");
    await expect(page.getByText("19 more letters would take you to 80%.")).toBeVisible();
    await expect(link(page, "Learn more letters")).toHaveAttribute("href", "/books");
    const after = await text.textContent();
    expect(after).toMatch(/[\u0c80-\u0cff]/u);
    expect(after).toBe(render(tokenize(sample), new Set(proof.scenes.map(scene => scene.shape))));
    await fit(page);
  });
}

test("a returning reader keeps earlier letters and loses the final link after removing the page", async ({ page }) => {
  const extras = data.letters.twenty.filter(shape => !data.letters.nine.includes(shape));
  await openSaved(page, sample, extras);
  await expect(page.getByRole("heading")).toHaveText("You can already read 12% of this page.");
  await expect(link(page, "Learn more letters")).toHaveAttribute("href", "/books");
  await page.goto("/");
  await finishProof(page);
  await expect(page.getByRole("link")).toHaveText([book, back(49)]);
  await link(page, back(49)).tap();
  await expect(page.getByRole("heading")).toHaveText("You can already read 49% of this page.");

  await page.clock.fastForward(510);
  await button(page, "Remove this page").tap();
  await expect(page.getByRole("heading")).toHaveText("A page you want to read");
  await page.goto("/");
  await finishProof(page);
  await expect(page.getByRole("link")).toHaveText([book]);
});
