import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BookId } from "../lib/progress";
import type { Kind } from "../lib/pages";

type Entry = { title: string; kind: Kind; description: string };
export type Book = Entry & { id: BookId; text: string };

const catalog: Record<BookId, Entry> = {
  "haavina-haadu": {
    title: "ಹಾವಿನ ಹಾಡು",
    kind: "poem",
    description: "The snake song. A children's poem in four verses, by Panje Mangesh Rao.",
  },
  "koti-chennaya-1": {
    title: "ಕೋಟಿ ಚೆನ್ನಯ",
    kind: "story",
    description: "Koti Chennaya. The opening of a 1924 telling of a legend from Tulu Nadu, by Panje Mangesh Rao.",
  },
};

// Only the two static routes and the shelf read the source files, at build time.
export function getBook(id: BookId): Book {
  const text = readFileSync(join(process.cwd(), "content/books", id + ".txt"), "utf8");
  return { id, ...catalog[id], text };
}
