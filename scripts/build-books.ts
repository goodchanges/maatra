import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import corrections from "../content/source/corrections.json" with { type: "json" };
import { applyCorrections } from "../lib/corrections.ts";

const source = new URL("../content/source/koti-chennaya.txt", import.meta.url);
const books = new URL("../content/books/", import.meta.url);
const pageTitle = "ಪುಟ:ಕನ್ನಡದ ಬಾವುಟ.djvu/೧೩೯";
const revision = 260721;

type PageResult = {
  query?: {
    pages: {
      title: string;
      revisions?: { revid: number; slots: { main: { content: string } } }[];
    }[];
  };
  error?: { info: string };
};

async function fetchPoem() {
  const url = new URL("https://kn.wikisource.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    prop: "revisions",
    revids: String(revision),
    rvslots: "main",
    rvprop: "ids|content",
    format: "json",
    formatversion: "2",
  }).toString();

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers: { "User-Agent": "Maatra/1.0 (book text importer)" },
    });
    if (response.status === 429 && attempt < 5) {
      const seconds = Number(response.headers.get("Retry-After")) || 5 * 2 ** attempt;
      await response.body?.cancel();
      console.warn(`HTTP 429. Retrying in ${seconds} s.`);
      await wait(seconds * 1000);
      continue;
    }
    if (!response.ok) throw new Error(`Wikisource returned HTTP ${response.status}`);
    const result: PageResult = await response.json();
    const page = result.query?.pages[0];
    const rev = page?.revisions?.[0];
    if (page?.title !== pageTitle || rev?.revid !== revision) {
      throw new Error(result.error?.info ?? "Unexpected Wikisource page or revision");
    }

    // The scan also contains the end of the preceding poem.
    const text = rev.slots.main.content.split("೨೨. ಹಾವಿನ ಹಾಡು")[1];
    const poem = text?.match(/<poem>([\s\S]*?)<\/poem>/)?.[1];
    const verses = poem?.trim().replace(/^ +/gm, "").split("\n\n");
    if (verses?.length !== 4 || verses.some((verse) => verse.split("\n").length !== 4)) {
      throw new Error("Expected four verses of four lines each");
    }
    return verses.join("\n\n");
  }
}

async function opening() {
  const text = await readFile(source, "utf8");
  const paragraphs = text.trim().split(/\r?\n\r?\n/);
  const start = paragraphs.findIndex((p) => p.startsWith("ಬಹುಕಾಲದ ಹಿಂದೆ"));
  if (start < 0) throw new Error("Missing opening paragraph of Koti Chennaya");
  const ending = "ಎಂಬವನು ಒಬ್ಬನಾಗಿದ್ದನು.";
  const opening = paragraphs.slice(start).join("\n\n");
  const end = opening.indexOf(ending);
  if (end < 0) throw new Error("Missing closing sentence of the Koti Chennaya excerpt");
  const story = opening.slice(0, end + ending.length);
  const words = story.split(/\s+/u).filter((word) => /\p{L}/u.test(word));
  if (story.split("\n\n").length !== 10 || words.length !== 479) {
    throw new Error("Unexpected Koti Chennaya excerpt. Expected 10 paragraphs and 479 words.");
  }
  return story;
}

const story = await opening();
const poem = applyCorrections(await fetchPoem(), corrections["haavina-haadu"]);
await mkdir(books, { recursive: true });
await writeFile(new URL("haavina-haadu.txt", books), poem + "\n");
await writeFile(new URL("koti-chennaya-1.txt", books), story + "\n");
console.log(`The snake song: 4 verses, 16 lines from revision ${revision} fetched on ${new Date().toISOString()}.`);
console.log("Koti Chennaya: 10 paragraphs, 479 words from the local text.");
