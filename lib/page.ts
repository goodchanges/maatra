import { load } from "cheerio/slim";
import { tokenize } from "./akshara.ts";
import { syllables } from "./pages.ts";

// The shelf and reader import page-reader directly to keep HTML parsing on the server.
export { pageStats, renderPage } from "./page-reader.ts";

export type PageBlock = { text: string; layout_tag: string; reading_order: number };

function tableText(html: string) {
  const $ = load(html);
  $("script, style").remove();
  $("br").replaceWith("\n");
  const rows = $("tr").toArray().map((row) => $(row).children("th, td").toArray()
    .map((cell) => $(cell).text().trim()).join(" ").trim());
  return rows.length ? rows.join("\n") : $.root().text();
}

export function pageText(blocks: readonly PageBlock[]) {
  const text = blocks.filter((block) => block.layout_tag !== "image")
    .sort((a, b) => a.reading_order - b.reading_order)
    .map((block) => (block.layout_tag === "table" ? tableText(block.text) : block.text).trim())
    .filter(Boolean).join("\n\n");

  if (text.length <= 6000) return text;
  const prefix = text.slice(0, 6000);
  return (/\s/u.test(text[6000]) ? prefix : prefix.replace(/\S+$/u, "")).trimEnd();
}

// Longest common subsequence. Each printed or recognized syllable can match once.
export function orderedSyllables(printed: string, answer: string) {
  const source = syllables(tokenize(printed));
  const read = syllables(tokenize(answer));
  let previous = new Uint32Array(read.length + 1);
  for (const unit of source) {
    const row = new Uint32Array(previous.length);
    for (let j = 1; j <= read.length; j++) {
      row[j] = unit.native === read[j - 1].native
        ? previous[j - 1] + 1 : Math.max(previous[j], row[j - 1]);
    }
    previous = row;
  }
  return [previous[read.length], source.length];
}
