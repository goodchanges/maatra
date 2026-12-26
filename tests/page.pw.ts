import { expect, test, type Page } from "@playwright/test";
import data from "../checks/page-cases.json" with { type: "json" };
import { render, tokenize } from "../lib/akshara";
import { syllables } from "../lib/pages";

const invitation = "Have your own Kannada page? Take a photo of it.";
const choose = "Choose a photo";
const sample = "Try a page from 1924";
const title = "A page you want to read";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const scan = data.cases[0].blocks.map(b => b.text).join("\n\n");
const station = data.cases[4].blocks[0].text;
const pageText = (page: Page) => page.locator("[data-page-text]");
const status = (page: Page) => page.getByRole("status");
const ready = (page: Page) => page.clock.fastForward(500);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 60_000);
  await page.route(/^(https:\/\/api\.sarvam\.ai\/|.*\/api\/page$)/, route => {
    expect.soft(route.request().url(), "Unexpected call without a stand-in").toBe("");
    return route.abort();
  });
  page.on("pageerror", error => { expect.soft(error).toBeUndefined(); });
});

async function learned(page: Page, letters: string[]) {
  await page.addInitScript(letters => {
    if (!localStorage.getItem("maatra:v1")) localStorage.setItem("maatra:v1", JSON.stringify({ learned: letters, books: {} }));
  }, letters);
}

async function fit(page: Page, state?: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (state && process.env.REVIEW) {
    await page.screenshot({ path: `docs/review/${page.viewportSize()!.width}-page-${state}.png` });
  }
}

async function display(page: Page, text: string, shapes: string[]) {
  await expect(pageText(page)).toBeVisible();
  expect(await pageText(page).textContent()).toBe(render(tokenize(text), new Set(shapes)));
  expect(syllables(tokenize(await pageText(page).innerText())).flatMap(s => s.shapes).filter(s => !shapes.includes(s))).toEqual([]);
  await fit(page);
}

for (const [index, percent] of [[0, 99], [1, 1]]) {
  test(`the bookshelf link and result both show ${percent}% for partial coverage`, async ({ page }) => {
    const [first, last] = data.letters.nine;
    await learned(page, [data.letters.nine[index]]);
    await page.addInitScript(text => localStorage.setItem("maatra:page", text), (first + " ").repeat(400) + last);
    await page.goto("/books");
    await link(page, `Your page: you can read ${percent}% of it`).tap({ timeout: 5000 });
    await expect(heading(page, `You can already read ${percent}% of this page.`)).toBeFocused();
  });
}

test("opens the page from the bookshelf", async ({ page }) => {
  await page.goto("/books");
  await expect(link(page, invitation)).toHaveAttribute("href", "/page");
  await link(page, invitation).tap();
  await expect(heading(page, title)).toBeFocused();
  await expect(button(page, choose)).toBeEnabled();
  await expect(button(page, sample)).toBeEnabled();
  await fit(page, "start");
});

// A sideways phone-sized test image with EXIF orientation 6 (rotate 90°).
// The colored halves distinguish clockwise rotation from just swapping dimensions.
async function sidewaysPhoto(page: Page) {
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 2000;
    c.height = 1000;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 1000, 1000);
    ctx.fillStyle = "blue";
    ctx.fillRect(1000, 0, 1000, 1000);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const raw = Buffer.from(base64, "base64");
  const exif = Buffer.concat([
    Buffer.from("Exif\0\0"),
    Buffer.from("49492a0008000000010012010300010000000600000000000000", "hex"),
    Buffer.from("test-location-marker"),
  ]);
  return Buffer.concat([raw.subarray(0, 2), Buffer.from([255, 225, 0, exif.length + 2]), exif, raw.subarray(2)]);
}

declare global {
  interface Window {
    inspectPhoto: typeof createImageBitmap;
    photoUrls: string[];
    releasedUrls: string[];
    finishDecode?: () => void;
    upload: { file: File; signal?: AbortSignal | null; count: number };
  }
}

async function olderPhone(page: Page) {
  await page.addInitScript(() => {
    // Keep the native decoder only for inspecting the outgoing JPEG in the test.
    window.inspectPhoto = window.createImageBitmap.bind(window);
    window.createImageBitmap = () => { throw new Error("Unsupported bitmap options"); };
    window.photoUrls = [];
    window.releasedUrls = [];
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = blob => {
      const url = create(blob);
      if (blob instanceof Blob && blob.type.startsWith("image/")) window.photoUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = url => {
      if (window.photoUrls.includes(url)) window.releasedUrls.push(url);
      revoke(url);
    };
  });
}

async function released(page: Page, count: number) {
  const { opened, closed } = await page.evaluate(() => ({ opened: window.photoUrls, closed: window.releasedUrls }));
  expect(opened).toHaveLength(count);
  expect(closed).toEqual(opened);
}

async function watchUpload(page: Page) {
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (url, init) => {
      if (url === "/api/page" && init?.body instanceof FormData) {
        window.upload = {
          file: init.body.get("photo") as File,
          signal: init.signal,
          count: (window.upload?.count ?? 0) + 1,
        };
      }
      return send(url, init);
    };
  });
}

test("uploads an upright JPEG without EXIF, reloads, learns more in the poem and removes the page", async ({ page }) => {
  await learned(page, data.letters.nine);
  await olderPhone(page);
  await watchUpload(page);
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/page", async route => {
    expect(route.request().method()).toBe("POST");
    await gate.promise;
    await route.fulfill({ json: { text: scan } });
  }, { times: 1 });
  await page.goto("/page");
  await expect(heading(page, title)).toBeFocused();
  await ready(page);
  const input = page.locator("input[type=file]");
  await expect(input).toHaveAttribute("accept", "image/*");
  expect(await input.getAttribute("capture")).toBeNull();
  const buffer = await sidewaysPhoto(page);
  const picker = page.waitForEvent("filechooser");
  await button(page, choose).tap();
  await (await picker).setFiles({ name: "private.jpg", mimeType: "image/jpeg", buffer });
  await expect(status(page)).toHaveText("Reading your page…");
  await expect(button(page, choose)).toBeDisabled();
  await expect(button(page, sample)).toBeDisabled();
  await expect.poll(() => page.evaluate(() => window.upload?.count)).toBe(1);
  await released(page, 1);
  const upload = await page.evaluate(async () => {
    const file = window.upload.file;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const jpeg = new TextDecoder().decode(bytes);
    const image = await window.inspectPhoto(file);
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 2;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(image, 0, 0, 1, 2);
    const pixels = ctx.getImageData(0, 0, 1, 2).data;
    return {
      width: image.width, height: image.height, type: file.type, signature: [...bytes.slice(0, 3)],
      upright: pixels[0] > pixels[2] && pixels[6] > pixels[4],
      metadata: jpeg.includes("Exif") || jpeg.includes("test-location-marker"), name: file.name,
    };
  });
  expect(upload).toEqual({
    width: 800, height: 1600, type: "image/jpeg", signature: [255, 216, 255],
    upright: true, metadata: false, name: "page.jpg",
  });
  gate.resolve();
  const first = "You can already read 22% of this page.";
  await expect(heading(page, first)).toBeFocused();
  await expect(page.getByText("19 more letters would take you to 80%.")).toBeVisible();
  await display(page, scan, data.letters.nine);
  expect(await page.evaluate(() => localStorage.getItem("maatra:page"))).toBe(scan);
  await page.reload();
  await expect(heading(page, first)).toBeFocused();
  await ready(page);
  await link(page, "Learn more letters").tap();
  await expect(link(page, "Your page: you can read 22% of it")).toHaveAttribute("href", "/page");
  await page.locator('a[href="/read/haavina-haadu"]').tap();
  for (let i = 1; i <= 4; i++) {
    await expect(page.locator("[data-page]")).toHaveAttribute("data-page", String(i));
    await page.clock.fastForward(1100);
    await expect(page.getByText("New on this page")).toBeVisible();
    await button(page, "Keep reading").tap();
  }
  await link(page, "Books").tap();
  await link(page, "Your page: you can read 49% of it").tap();
  await expect(heading(page, "You can already read 49% of this page.")).toBeFocused();
  await expect(page.getByText("10 more letters would take you to 80%.")).toBeVisible();
  await display(page, scan, data.letters.twenty);
  await fit(page, "result");
  await ready(page);
  await button(page, "Remove this page").tap();
  await expect(heading(page, title)).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem("maatra:page"))).toBeNull();
  await link(page, "Books").tap();
  await expect(link(page, invitation)).toBeVisible();
});

test("sample uses the same route, ignores a second press and is cleared by Forget my letters", async ({ page }) => {
  await learned(page, data.letters.nine);
  await watchUpload(page);
  let uploads = 0;
  let samples = 0;
  page.on("request", request => {
    if (request.url().endsWith("/sample-page.jpg")) samples++;
  });
  await page.route("**/api/page", async route => {
    uploads++;
    await route.fulfill({ json: { text: station } });
  });
  await page.goto("/page");
  await expect(heading(page, title)).toBeFocused();
  await page.clock.fastForward(499);
  await button(page, sample).press("Enter");
  await page.clock.fastForward(1);
  await button(page, sample).press("Enter");
  await expect(heading(page, "You can read this whole page.")).toBeFocused();
  await display(page, station, data.letters.nine);
  await expect(page.getByText(/more letters? would take/)).toHaveCount(0);
  expect(samples).toBe(1);
  expect(uploads).toBe(1);
  expect(await page.evaluate(() => window.upload.file.type)).toBe("image/jpeg");
  await page.clock.fastForward(100);
  await button(page, "Remove this page").tap();
  await expect(pageText(page)).toBeVisible();
  await page.reload();
  await expect(heading(page, "You can read this whole page.")).toBeFocused();
  await ready(page);
  await link(page, "Learn more letters").tap();
  await expect(link(page, "Your page: you can read 100% of it")).toBeVisible();
  await button(page, "Forget my letters").tap();
  await button(page, "Forget them").tap();
  await expect(link(page, invitation)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("maatra:page"))).toBeNull();
  expect(uploads).toBe(1);
});

test("announces all three problems and keeps both actions usable", async ({ page }) => {
  await olderPhone(page);
  await page.goto("/page");
  await expect(heading(page, title)).toBeFocused();
  const scanProblems = [
    [422, "no-kannada", "We couldn't find any Kannada in that photo. Try again closer, in good light."],
    [503, "unavailable", "We couldn't read your page this time."],
  ] as const;
  for (const [code, error, message] of scanProblems) {
    await page.route("**/api/page", r => r.fulfill({ status: code, json: { error } }), { times: 1 });
    await ready(page);
    await button(page, sample).tap();
    await expect(status(page)).toHaveText(message);
    await expect(button(page, choose)).toBeEnabled();
    await expect(button(page, sample)).toBeEnabled();
    if (code === 422) await fit(page, "problem");
  }
  await ready(page);
  await page.locator('input[type=file]').setInputFiles({
    name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("broken"),
  });
  await expect(status(page)).toHaveText("We couldn't open that file. Try a photo.");
  await released(page, 3);
  await expect(button(page, choose)).toBeEnabled();
  await expect(button(page, sample)).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem("maatra:page"))).toBeNull();
});

test("wrapped lines hang by 1.2em at 320 px and copying keeps the printed breaks", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await learned(page, data.letters.twenty);
  const text = data.cases[0].blocks.slice(3, 5).map(block => block.text).join("\n\n");
  await page.addInitScript(text => localStorage.setItem("maatra:page", text), text);
  await page.goto("/page");
  await display(page, text, data.letters.twenty);
  const result = pageText(page);
  const copy = await result.evaluate(element => {
    const selection = window.getSelection()!;
    selection.selectAllChildren(element);
    const text = selection.toString();
    selection.removeAllRanges();
    return text;
  });
  expect(copy).toBe(render(tokenize(text), new Set(data.letters.twenty)));

  const lines = result.locator(":scope > *");
  expect(await lines.count()).toBe(text.split("\n").length);
  const { indent, next, gap } = await result.evaluate(element => {
    const [first, second] = element.children;
    const style = getComputedStyle(first);
    const height = parseFloat(style.lineHeight);
    const range = document.createRange();
    range.selectNodeContents(first);
    const rects = [...range.getClientRects()];
    const wrap = rects.find(rect => rect.top > rects[0].top + height / 2)!;
    range.selectNodeContents(second);
    const blank = [...element.children].find(line => !line.textContent?.trim())!;
    return {
      indent: (wrap.left - rects[0].left) / parseFloat(style.fontSize),
      next: range.getClientRects()[0].left - rects[0].left,
      gap: blank.getBoundingClientRect().height / height,
    };
  });
  expect(indent).toBeCloseTo(1.2, 1);
  expect(next).toBeCloseTo(0, 1);
  expect(gap).toBeCloseTo(1, 1);
});

test("with storage blocked, text is literal and readable at 320 px without knowing any shapes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Blocked"); } });
  });
  const text = scan + '\n\n<img src=x onerror="alert(1)"> ' + "a".repeat(90);
  await page.route("**/api/page", r => r.fulfill({ json: { text } }), { times: 1 });
  await page.goto("/page");
  await expect(heading(page, title)).toBeFocused();
  await fit(page);
  await ready(page);
  await button(page, sample).tap();
  await expect(heading(page, "This page is waiting for you.")).toBeFocused();
  await display(page, text, []);
  await expect(pageText(page).locator("img")).toHaveCount(0);
  expect(await pageText(page).innerText()).not.toMatch(/[\u0c80-\u0cff]/u);
  await expect(link(page, "Learn nine letters")).toHaveAttribute("href", "/");
  await link(page, "Books").tap();
  await link(page, "Your page: you can read 0% of it").tap();
  await expect(heading(page, "This page is waiting for you.")).toBeFocused();
  await ready(page);
  await button(page, "Remove this page").tap();
  await expect(heading(page, title)).toBeFocused();
});

test("leaving during decode releases the photo immediately and prevents an upload", async ({ page }) => {
  await olderPhone(page);
  await watchUpload(page);
  await page.addInitScript(() => {
    HTMLImageElement.prototype.decode = () => new Promise<void>(resolve => { window.finishDecode = resolve; });
  });
  await page.goto("/page");
  await expect(heading(page, title)).toBeFocused();
  await ready(page);
  await page.locator("input[type=file]").setInputFiles({
    name: "private.jpg", mimeType: "image/jpeg", buffer: await sidewaysPhoto(page),
  });
  await expect.poll(() => page.evaluate(() => !!window.finishDecode)).toBe(true);
  await link(page, "Books").tap();
  await expect(link(page, invitation)).toBeVisible();
  await released(page, 1);
  await page.evaluate(() => window.finishDecode!());
  await ready(page);
  await released(page, 1);
  expect(await page.evaluate(() => window.upload)).toBeUndefined();
  expect(await page.evaluate(() => localStorage.getItem("maatra:page"))).toBeNull();
});

test("leaving the screen cancels the pending upload without saving a late answer", async ({ page }) => {
  await watchUpload(page);
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/page", async route => {
    await gate.promise;
    await route.fulfill({ json: { text: station } });
  });
  await page.goto("/page");
  await expect(heading(page, title)).toBeFocused();
  await ready(page);
  await button(page, sample).tap();
  await expect.poll(() => page.evaluate(() => window.upload?.count)).toBe(1);
  await link(page, "Books").tap();
  await expect(page).toHaveURL("/books");
  await expect.poll(() => page.evaluate(() => window.upload.signal?.aborted)).toBe(true);
  gate.resolve();
  await expect(link(page, invitation)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("maatra:page"))).toBeNull();
});
