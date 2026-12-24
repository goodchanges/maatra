import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { load } from "cheerio";

const title = "ಕೋಟಿ ಚೆನ್ನಯ";
const endpoint = new URL("https://kn.wikisource.org/w/api.php");
endpoint.search = new URLSearchParams({
  action: "parse",
  page: title,
  prop: "text|revid",
  format: "json",
  formatversion: "2",
}).toString();

type ParseResult = {
  parse?: { text: string; revid: number };
  error?: { info: string };
};

async function fetchPage() {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(endpoint, {
      headers: { "User-Agent": "Maatra/1.0 (book text importer)" },
    });
    if (response.status === 429 && attempt < 5) {
      const retry = response.headers.get("Retry-After");
      const delay = retry && /^\d+$/.test(retry)
        ? Number(retry) * 1000
        : Date.parse(retry ?? "") - Date.now();
      const ms = Number.isFinite(delay) ? Math.max(1000, delay) : 5000 * 2 ** attempt;
      await response.body?.cancel();
      console.warn(`HTTP 429. Retrying in ${Math.ceil(ms / 1000)} seconds.`);
      await wait(ms);
      continue;
    }
    if (!response.ok) throw new Error(`Wikisource returned HTTP ${response.status}`);
    const result: ParseResult = await response.json();
    if (!result.parse?.text) throw new Error(result.error?.info ?? "Missing page HTML");
    return result.parse;
  }
}

function cleanText(html: string) {
  // Source line wraps are spaces in HTML. Only explicit breaks separate lines.
  const $ = load(html.replace(/[\r\n]+/g, " "));
  const pages = $(".prp-pages-output");
  pages.find("style, script, .pagenum, .ws-noexport, .mw-editsection, nav").remove();
  pages.find("br").replaceWith("\n");
  pages.find("p, h2, div, hr").after("\n\n");
  const text = pages.toArray()
    .map((page) => $(page).text())
    .join("\n\n")
    .replace(/[^\S\n]+/gu, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    // Short numbered print signatures (some starred) interrupt sentences.
    .replace(/\n\n[0-9]{1,3}\*?\n\n/g, " ")
    .trim()
    .normalize("NFC");
  if (pages.length !== 3 || !text.startsWith(title)) {
    throw new Error("Unexpected book markup. Check Wikisource before replacing the text.");
  }
  return text + "\n";
}

const { text: html, revid } = await fetchPage();
const book = cleanText(html);
const directory = new URL("../content/source/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL("koti-chennaya.txt", directory), book);
console.log(`Fetched revision ${revid} on ${new Date().toISOString()} (${book.length} characters).`);
