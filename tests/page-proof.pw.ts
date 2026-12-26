import { expect, test, type Page } from "@playwright/test";
import data from "../checks/page-cases.json" with { type: "json" };
import proof from "../content/proof.kn.json" with { type: "json" };
import { tokenize } from "../lib/akshara";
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
