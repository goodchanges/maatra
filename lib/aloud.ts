import { shapeSound, tokenize } from "./akshara.ts";
import { syllables } from "./pages.ts";

// Keep the consonant cluster distinct from the vowel so that a vowel-only
// substitution can cost half as much. Use shapes to avoid spelling across spaces.
function sounds(text: string) {
  return syllables(tokenize(text)).map(({ shapes: [base, ...tail] }) => {
    const independent = /^[\u0c85-\u0c94]$/u.test(base);
    // Each aspirated consonant follows its plain counterpart in Unicode.
    const consonants = independent ? "" : base
      .replace(/[ಖಘಛಝಠಢಥಧಫಭ]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 1))
      .replace(/ಳ/gu, "ಲ").replace(/ಣ/gu, "ನ").replace(/[ಶಷ]/gu, "ಸ")
      .replace(/(.)್\1/gu, "$1");
    const mark = /^[\u0c82\u0c83]$/u;
    const vowel = independent ? base : tail.find((shape) => !mark.test(shape));
    const sound = vowel ? shapeSound(vowel) : "a";
    return {
      consonants: consonants + tail.filter((shape) => mark.test(shape)).join(""),
      vowel: sound?.replace("aa", "a").replace("ee", "i").replace("oo", "u"),
    };
  });
}

export function matchWords(line: string, heard: string): boolean[] {
  const words = line.trim().split(/\s+/u).filter(Boolean).map(sounds);
  const printed = words.flatMap((word, index) => word.map((sound) => ({ ...sound, index })));
  const spoken = sounds(heard);
  const n = printed.length;
  const m = spoken.length;

  // Minimum cost of aligning each pair of prefixes, in hundredths.
  // Skipping speech costs 0.01 at a word boundary and 1 inside a word.
  const cost = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  const extra = (i: number) => printed[i - 1].index === printed[i]?.index ? 100 : 1;
  function change(i: number, j: number) {
    const a = printed[i - 1];
    const b = spoken[j - 1];
    if (a.consonants !== b.consonants) return 100;
    return a.vowel === b.vowel ? 0 : 50;
  }
  for (let j = 1; j <= m; j++) cost[0][j] = j;
  for (let i = 1; i <= n; i++) {
    cost[i][0] = i * 100;
    for (let j = 1; j <= m; j++) {
      cost[i][j] = Math.min(
        cost[i - 1][j - 1] + change(i, j),
        cost[i - 1][j] + 100,
        cost[i][j - 1] + extra(i),
      );
    }
  }

  // Walk one best alignment back. Speech outside words breaks ties in the
  // alignment but is never charged to a neighbouring word.
  const errors = words.map(() => 0);
  let i = n;
  let j = m;
  while (i > 0) {
    const word = printed[i - 1].index;
    if (j && cost[i][j] === cost[i - 1][j - 1] + change(i, j)) {
      errors[word] += change(i, j);
      i--;
      j--;
    } else if (cost[i][j] === cost[i - 1][j] + 100) {
      errors[word] += 100;
      i--;
    } else {
      if (extra(i) === 100) errors[word] += 100;
      j--;
    }
  }
  return words.map((word, index) => word.length > 0 && errors[index] * 5 <= word.length * 100);
}
