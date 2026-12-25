import { expect, test } from "@playwright/test";

test("shares the Maatra station board on Open Graph and X", async ({ page }) => {
  await page.goto("/");
  const title = "Maatra: read the language you already speak";
  const description = "A book reader for people who speak Kannada but can't read it. Kannada letters take over from English ones, one at a time.";
  const alt = "A yellow railway station board with a name in Kannada and an empty strip below it.";
  const site = "https://maatra-wheat.vercel.app";
  const image = site + "/preview.png";
  await expect(page).toHaveTitle(title);
  const tags = {
    description,
    "og:type": "website",
    "og:url": site,
    "og:title": title,
    "og:description": description,
    "og:image": image,
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": alt,
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": image,
    "twitter:image:alt": alt,
  };
  for (const [name, content] of Object.entries(tags)) {
    const attr = name.startsWith("og:") ? "property" : "name";
    await expect(page.locator(`meta[${attr}="${name}"]`)).toHaveAttribute("content", content);
  }

  // Exercise the local production assets without calling the deployed site.
  const icon = await page.locator('link[rel="icon"]').getAttribute("href");
  expect(icon).toBeTruthy();
  const dims = await page.evaluate(async (paths) => {
    return Promise.all(paths.map(async (path) => {
      const img = new Image();
      img.src = path;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }));
  }, [new URL(image).pathname, new URL(icon!, page.url()).pathname]);
  expect(dims).toEqual([[1200, 630], [256, 256]]);
});
