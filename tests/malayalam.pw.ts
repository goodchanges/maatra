import { continuePastPractice } from "./practice";
import { expect, test, type Page } from "@playwright/test";
import proof from "../content/proof.ml.json" with { type: "json" };
import kannada from "../content/proof.kn.json" with { type: "json" };

const toMalayalam = "Already read Kannada? Try it in Malayalam.";
const toKannada = "Already read Malayalam? Try it in Kannada.";
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 60_000);
  page.on("pageerror", error => { expect.soft(error).toBeUndefined(); });
  await page.route("https://api.sarvam.ai/**", route => {
    expect.soft(route.request().url(), "Unexpected request").toBe("");
    return route.abort();
  });
});

async function fit(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("both first scenes link to each other and Kannada downloads no Malayalam fonts", async ({ page }) => {
  const downloads: string[] = [];
  page.on("request", request => {
    if (request.resourceType() === "font") downloads.push(request.url());
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(link(page, toMalayalam)).toHaveAttribute("href", "/malayalam");
  await fit(page);
  await expect(button(page, "Keep reading")).toBeInViewport({ ratio: 1 });
  const fromKannada = new Set(downloads);
  expect(fromKannada.size).toBeGreaterThan(0);
  await link(page, toMalayalam).tap();
  await expect(page).toHaveURL("/malayalam");
  await expect(link(page, toKannada)).toHaveAttribute("href", "/");
  await fit(page);
  await expect(button(page, "Keep reading")).toBeInViewport({ ratio: 1 });
  const malayalamFonts = await page.evaluate(() => {
    const urls = [];
    for (const sheet of document.styleSheets) {
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSFontFaceRule) || !/Malayalam/i.test(rule.style.fontFamily)) continue;
        const url = rule.style.getPropertyValue("src").match(/url\(["']?([^"')]+)/)?.[1];
        if (url) urls.push(new URL(url, sheet.href ?? location.href).href);
      }
    }
    return urls;
  });
  expect(malayalamFonts.filter(url => downloads.includes(url)).length).toBeGreaterThanOrEqual(2);
  expect(malayalamFonts.filter(url => fromKannada.has(url))).toEqual([]);
  await page.setViewportSize({ width: 320, height: 640 });
  // Measure at the first layout pass, after MorphText has set the new line breaks.
  const width = await page.evaluate(() => new Promise<number>(resolve => {
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      resolve(document.documentElement.scrollWidth);
    });
    observer.observe(document.documentElement);
  }));
  expect(width).toBe(320);
  await fit(page);
  await link(page, toKannada).tap();
  await expect(page).toHaveURL("/");
  await expect(link(page, toMalayalam)).toBeVisible();
  await fit(page);
});

async function checkFont(page: Page, selector: string, name: RegExp) {
  // Ask Chromium which font drew the glyphs, including any fallback.
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  await session.detach();
  expect(fonts.filter(font => font.isCustomFont && font.glyphCount > 0).map(font => font.familyName))
    .toEqual([expect.stringMatching(name)]);
}

async function lines(page: Page) {
  return page.locator("[data-before]").evaluateAll(words =>
    words.map(word => Math.round(word.getBoundingClientRect().top))
  );
}

for (const mode of ["touch", "keyboard", "320 px"]) {
  test("Malayalam offline by " + mode + " leaves Kannada storage untouched", async ({ page, context }) => {
    const keyboard = mode !== "touch";
    if (keyboard) await page.emulateMedia({ reducedMotion: "reduce" });
    if (mode === "320 px") await page.setViewportSize({ width: 320, height: 640 });
    const initial: Record<string, string> = keyboard ? {
      "maatra:v1": JSON.stringify({
        learned: kannada.scenes.map(scene => scene.shape),
        books: { "haavina-haadu": { current: 2, seen: 3, finished: 2 } },
      }),
      "maatra:page": kannada.places[0].native,
    } : {};
    const writes: string[] = [];
    page.on("console", message => {
      if (message.text().startsWith("localStorage.")) writes.push(message.text());
    });
    await page.addInitScript(values => {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
      for (const method of ["setItem", "removeItem", "clear"] as const) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (this: Storage, ...args: string[]) {
          if (this === localStorage) console.warn("localStorage." + method);
          return Reflect.apply(original, this, args);
        };
      }
    }, initial);
    const storage = () => page.evaluate(() => ({ ...localStorage }));
    const save = async (state: string) => {
      if (process.env.REVIEW && !keyboard) {
        await page.screenshot({ animations: "disabled", path: `docs/review/${page.viewportSize()!.width}-ml-${state}.png` });
      }
    };

    await page.goto("/malayalam", { waitUntil: "networkidle" });
    const scene = page.locator("[data-scene]");
    await expect(scene).toHaveAttribute("data-scene", "1");
    await fit(page);
    expect(await storage()).toEqual(initial);
    const offlineRequests: string[] = [];
    page.on("request", request => offlineRequests.push(request.url()));
    await context.setOffline(true);

    for (const [index, { shape }] of proof.scenes.entries()) {
      await expect(scene).toHaveAttribute("data-scene", String(index + 1));
      await expect(link(page, toKannada)).toHaveCount(index === 0 ? 1 : 0);
      await fit(page);
      const before = await lines(page);
      await page.clock.fastForward(1100);
      await expect(scene.getByRole("listitem")).toHaveCount(index + 1);
      await expect(scene.locator("ul[lang=ml] li").last()).toContainText(shape);
      await expect(scene.locator("[data-fresh] button[lang=ml]").first()).toBeVisible();
      await expect(scene.locator("[lang=kn]")).toHaveCount(0);
      expect(await lines(page)).toEqual(before);
      const animations = await scene.evaluate(async element => {
        const running = element.getAnimations({ subtree: true });
        await Promise.all(running.map(animation => animation.finished));
        return running.length;
      });
      if (keyboard) expect(animations).toBe(0);
      else expect(animations).toBeGreaterThan(0);
      expect(await lines(page)).toEqual(before);
      await fit(page);
      if (index === 0) {
        await expect(button(page, "Keep reading")).toBeInViewport({ ratio: 1 });
        await checkFont(page, "[data-native] button span", /Noto Serif Malayalam/i);
      }
      if (index === 0 || index === 6) await save("scene-" + (index + 1));
      if (index === 8) expect((await scene.locator("[data-word]").allTextContents()).join("")).not.toMatch(/[a-z]/i);
      if (keyboard) await page.keyboard.press("ArrowRight");
      else await button(page, "Keep reading").tap();
    }

    await continuePastPractice(page, keyboard);
    const boards = page.locator("[data-board]");
    await expect(page.getByRole("heading")).toHaveText("These are real places. What does this one say?");
    for (const [index, place] of proof.places.entries()) {
      await expect(boards.locator("[lang=ml]")).toHaveText(place.native);
      await expect(boards.locator("[aria-live]")).toBeEmpty();
      await fit(page);
      if (index === 0) {
        await checkFont(page, "[data-board] [lang=ml]", /Anek Malayalam/i);
        await save("board");
      }
      const press = async (name: string) => {
        if (keyboard) await button(page, name).press("Enter");
        else await button(page, name).tap();
      };
      await page.clock.fastForward(499);
      await press("Check");
      await expect(boards.locator("[aria-live]")).toBeEmpty();
      await page.clock.fastForward(1);
      await press("Check");
      await expect(boards.locator("[aria-live]")).toHaveText(place.english);
      await fit(page);
      const answer = index === 1 ? "Not quite" : "I read it";
      await page.clock.fastForward(499);
      await press(answer);
      await expect(boards.locator("[lang=ml]")).toHaveText(place.native);
      await page.clock.fastForward(1);
      await press(answer);
    }

    await expect(page.getByRole("heading")).toHaveText(
      "You just read 3 of 4 place names in a script you couldn't read when you opened this page."
    );
    await expect(boards.locator("[lang=ml]")).toHaveText(proof.places.map(place => place.native));
    await expect(boards.locator("[aria-live]")).toHaveText(proof.places.map(place => place.english));
    await expect(page.getByText("Maatra's books are in Kannada. They work the same way.")).toBeVisible();
    await expect(page.getByRole("link")).toHaveText(["Read a Kannada book"]);
    await expect(link(page, "Read a Kannada book")).toHaveAttribute("href", "/books");
    await fit(page);
    if (mode !== "320 px") {
      await expect(link(page, "Read a Kannada book")).toBeInViewport({ ratio: 1 });
      await expect(button(page, "Start again")).toBeInViewport({ ratio: 1 });
    }
    await save("final");
    await button(page, "Start again").tap();
    await expect(scene).toHaveAttribute("data-scene", "1");
    await expect(scene.getByRole("listitem")).toHaveCount(0);
    expect(await storage()).toEqual(initial);
    expect(writes).toEqual([]);
    expect(offlineRequests).toEqual([]);
  });
}
