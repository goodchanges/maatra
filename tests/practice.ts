import type { Page } from "@playwright/test";

export async function continuePastPractice(page: Page, keyboard = false) {
  const practice = page.getByRole("region", { name: "Practice before the signs" });
  const keep = practice.getByRole("button", { name: "Keep reading", exact: true });
  await keep.waitFor();
  await page.clock.fastForward(500);
  if (keyboard) await keep.press("Enter");
  else await keep.tap();
}
