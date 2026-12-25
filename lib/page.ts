import { tokenize } from "./akshara.ts";
import { syllables } from "./pages.ts";

// The shelf and reader import page-reader directly to keep HTML parsing on the server.
export { pageStats, renderPage } from "./page-reader.ts";

export type PageBlock = { text: string; layout_tag: string; reading_order: number };

const entities: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&nbsp;": "\u00a0",
};

function decodeEntity(entity: string) {
  if (entity[1] !== "#") return entities[entity];
  const hex = entity[2].toLowerCase() === "x";
  const code = parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "\uFFFD";
  return String.fromCodePoint(code);
}

// Scan forward only. A tag consumes its attributes once, even if the closing
// quote or '>' is missing. Nested markup never needs a tree or a stack.
export function tableText(html: string) {
  const tag = /<(\/?)([a-z][a-z0-9:-]*)(?=[\s/>]|$)/iy;
  const entity = /&(?:amp|lt|gt|quot|nbsp|#(?:\d+|[xX][\da-fA-F]+));/y;
  const output: string[] = [];
  let cell = "";
  let hidden = "";
  let inRow = false;

  function flush(newline: boolean) {
    const value = cell.trim();
    if (value) {
      if (output.length && output.at(-1) !== "\n") output.push(" ");
      output.push(value);
    }
    if (newline) output.push("\n");
    cell = "";
  }

  for (let i = 0; i < html.length;) {
    if (!hidden && html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    tag.lastIndex = i;
    const match = html[i] === "<" && tag.exec(html);
    if (match) {
      const closing = match[1] === "/";
      const name = match[2].toLowerCase();
      i = tag.lastIndex;
      if (hidden && !(closing && name === hidden)) continue;

      let quote = "";
      while (i < html.length) {
        const ch = html[i++];
        if (quote) {
          if (ch === quote) quote = "";
        } else if (ch === "'" || ch === '"') quote = ch;
        else if (ch === ">") break;
      }
      if (name === "script" || name === "style") hidden = closing ? "" : name;
      else if (name === "tr") {
        if (closing || inRow) flush(true);
        inRow = !closing;
      } else if (name === "br") flush(true);
      else if (name === "td" || name === "th") flush(false);
      continue;
    }
    entity.lastIndex = i;
    const code = !hidden && html[i] === "&" && entity.exec(html);
    if (code) {
      cell += decodeEntity(code[0]);
      i = entity.lastIndex;
    } else {
      if (!hidden) cell += html[i];
      i++;
    }
  }
  flush(false);
  return output.join("");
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
