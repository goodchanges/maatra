import { expect, test } from "@playwright/test";
import proof from "../content/proof.kn.json" with { type: "json" };

for (const interruption of ["reload", "Back", "Books"]) {
  test("verse 3 still teaches its letters after " + interruption, async ({ page }) => {
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript((learned) => {
      if (!localStorage.getItem("maatra:v1")) {
        localStorage.setItem("maatra:v1", JSON.stringify({ learned, books: {} }));
      }
    }, proof.scenes.map((scene) => scene.shape));
    await page.goto("/read/haavina-haadu");
    const verse = page.locator("[data-page]");
    const keep = page.getByRole("button", { name: "Keep reading" });
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("maatra:v1")!));

    for (const number of [1, 2]) {
      await expect(verse).toHaveAttribute("data-page", String(number));
      await page.clock.fastForward(1100);
      await keep.tap();
    }

    await expect(verse).toHaveAttribute("data-page", "3");
    await page.clock.fastForward(200);
    const pending = await saved();
    expect(pending.learned).toHaveLength(15);
    expect(pending.books["haavina-haadu"]).toEqual({ current: 2, seen: 2, finished: 2 });

    if (interruption === "reload") {
      await page.reload();
    } else if (interruption === "Back") {
      await page.getByRole("button", { name: "Back" }).tap();
      await expect(verse).toHaveAttribute("data-page", "2");
      await keep.tap();
    } else {
      await page.getByRole("link", { name: "Books" }).tap();
      await page.getByRole("link", { name: "Continue on page 3" }).tap();
    }

    await expect(verse).toHaveAttribute("data-page", "3");
    await page.clock.fastForward(1100);
    await expect(verse.locator("[data-fresh]").first()).toBeVisible();
    expect((await saved()).learned.slice(15)).toEqual(["ತ", "ನ್ನ"]);
    await keep.tap();
    await expect(verse).toHaveAttribute("data-page", "4");
    await page.clock.fastForward(1100);
    await keep.tap();
    await expect(page.locator("main")).toContainText("You know 20 letters.");
    expect((await saved()).learned).toHaveLength(20);
  });
}
