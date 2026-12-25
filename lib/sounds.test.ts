import { readFileSync, statSync } from "node:fs";
import { expect, it } from "vitest";
import { tokenize } from "./akshara";
import { splitWords } from "./words";

it("has a nonempty local MP3 for every word in both books", () => {
  const manifest: Record<string, string> = JSON.parse(readFileSync("public/sounds/manifest.json", "utf8"));
  const expected = new Set<string>();
  for (const id of ["haavina-haadu", "koti-chennaya-1"]) {
    const text = readFileSync("content/books/" + id + ".txt", "utf8");
    for (const word of splitWords(tokenize(text))) {
      if (word.native) expected.add(word.native);
    }
  }
  expect(new Set(Object.keys(manifest))).toEqual(expected);
  expect(new Set(Object.values(manifest)).size).toBe(expected.size);
  for (const word of expected) {
    const file = manifest[word];
    expect(file).toMatch(/^[a-z0-9-]+\.mp3$/);
    expect(statSync("public/sounds/" + file).size).toBeGreaterThan(0);
  }
});
