import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { chromium, type Page } from "@playwright/test";
import next from "next";

async function capture(page: Page) {
  // Walk through the real story so Chromium uses the production board and fonts.
  const advance = page.getByRole("button", { name: "Keep reading" });
  for (let i = 0; await advance.isVisible(); i++) {
    await page.getByRole("listitem").nth(i).waitFor();
    await advance.click();
  }

  const board = page.locator("[data-board]");
  const name = board.locator('[lang="kn"]');
  if (await name.textContent() !== "ರಾಮನಗರ" || await board.locator("[aria-live]").textContent()) {
    throw new Error("Expected the first station board with an empty strip");
  }

  // These changes are local to the screenshot. Leave the sign and its posts intact.
  await page.locator("h1").evaluate((heading) => {
    heading.textContent = "Can't read this yet? Give it two minutes.";
  });
  await page.addStyleTag({ content: `
    main { max-width: none !important; padding: 0 !important; }
    main section:has([data-board]) { max-width: none; width: 100%; }
    main section:has([data-board]) h1 { font-size: 56px; line-height: 1.2; text-align: center; white-space: nowrap; }
    main [data-board] { width: 760px; padding-bottom: 114px; margin: 34px auto 0 !important; }
    [data-board] + div { display: none; }
  ` });
  await page.evaluate(() => document.fonts.ready);
  mkdirSync("public", { recursive: true });
  const preview = await page.screenshot({ path: "public/preview.png" });

  // Reuse the sign's type, black ink and yellow background for the tab icon.
  await name.evaluate((label) => { label.textContent = "ಮಾ"; });
  await page.addStyleTag({ content: `
    main [data-board] { position: absolute; top: 0; left: 0; margin: 0 !important; }
    [data-board] > div {
      width: 256px; height: 256px; padding: 54px 0 0; border: 0;
      border-radius: 0; place-items: center; font-size: 140px;
    }
    [data-board] [aria-live] { display: none; }
  ` });
  await page.evaluate(() => document.fonts.ready);
  await board.locator(":scope > div").screenshot({ path: "app/icon.png" });

  // Leave a small copy in the ignored build directory for checking phone legibility.
  await page.evaluate(async (src) => {
    const image = new Image(400, 210);
    image.src = src;
    await image.decode();
    document.body.replaceChildren(image);
  }, "data:image/png;base64," + preview.toString("base64"));
  await page.locator("body > img").screenshot({ path: ".next/preview-400.png" });
}

const app = next({ dev: false, hostname: "127.0.0.1" });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local preview server");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      reducedMotion: "reduce",
    });
    await page.goto("http://127.0.0.1:" + address.port, { waitUntil: "networkidle" });
    await capture(page);
  } finally {
    await browser.close();
  }
} finally {
  server.close();
  server.closeAllConnections();
  await app.close();
}
