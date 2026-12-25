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

type Alignment = {
  cost: number;
  lit: number;
  wordCost: number;
  heard: boolean[];
};

function charge(path: Alignment, amount: number): Alignment {
  return { ...path, cost: path.cost + amount, wordCost: path.wordCost + amount };
}

// Only one word is in progress. It can recover at most one light, so a
// lead in completed words cannot be overtaken before the next boundary.
function best(a: Alignment, b: Alignment) {
  if (a.cost !== b.cost) return a.cost < b.cost ? a : b;
  if (a.lit !== b.lit) return a.lit > b.lit ? a : b;
  return a.wordCost <= b.wordCost ? a : b;
}

export function matchWords(line: string, heard: string): boolean[] {
  const words = line.trim().split(/\s+/u).filter(Boolean).map(sounds);
  const spoken = sounds(heard);

  // Each row aligns a printed prefix with every spoken prefix. Costs are
  // in hundredths. Extra speech before, between or after words costs 0.01
  // per syllable toward the alignment only.
  let row: Alignment[] = Array.from({ length: spoken.length + 1 }, (_, j) =>
    ({ cost: j, lit: 0, wordCost: 0, heard: [] }));

  for (const word of words) {
    for (const [index, printed] of word.entries()) {
      const boundary = index === word.length - 1;
      const next = [charge(row[0], 100)];
      for (let j = 1; j <= spoken.length; j++) {
        const sound = spoken[j - 1];
        const difference = printed.consonants !== sound.consonants ? 100 :
          printed.vowel !== sound.vowel ? 50 : 0;
        const paired = charge(row[j - 1], difference);
        const missing = charge(row[j], 100);
        const left = next[j - 1];
        const extra = boundary ? { ...left, cost: left.cost + 1 } : charge(left, 100);
        next.push(best(best(paired, missing), extra));
      }
      row = next;
    }

    row = row.map(({ cost, lit, wordCost, heard }) => {
      const matched = word.length > 0 && wordCost * 5 <= word.length * 100;
      return { cost, lit: lit + Number(matched), wordCost: 0, heard: [...heard, matched] };
    });
  }
  return row[spoken.length].heard;
}
