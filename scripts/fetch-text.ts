import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { load } from "cheerio";
import corrections from "../content/source/corrections.json" with { type: "json" };
import { applyCorrections } from "../lib/corrections.ts";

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
      console.warn(`HTTP 429. Retrying in ${Math.ceil(ms / 1000)} s.`);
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
    // Only these print signatures interrupt sentences in this edition.
    .replace(/\n\n(?:1\*|3\*?)\n\n/g, " ")
    .trim()
    .normalize("NFC");
  if (pages.length !== 3 || !text.startsWith(title)) {
    throw new Error("Unexpected book markup. Check Wikisource before replacing the text.");
  }
  return text + "\n";
}

function correctTranscription(text: string): string {
  // A zero after a Kannada letter or mark can stand for anusvara. Keep digit runs intact.
  const misplacedZero = /(?<=\p{Script=Kannada})(?<=[\p{L}\p{M}])\u0ce6(?![\u0ce6-\u0cef])/gu;
  return text
    .replace(misplacedZero, "\u0c82")
    .replaceAll("\u0cbf\u0cbe", "\u0cc0")
    .replaceAll("\u0cc6\u0cc7", "\u0cc7");
}

const { text: html, revid } = await fetchPage();
if (revid !== 236040) throw new Error(`Expected Wikisource revision 236040, received ${revid}`);
const book = applyCorrections(correctTranscription(cleanText(html)), corrections["koti-chennaya"]);
const directory = new URL("../content/source/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL("koti-chennaya.txt", directory), book);
console.log(`Fetched revision ${revid} on ${new Date().toISOString()} (${book.length} characters).`);
