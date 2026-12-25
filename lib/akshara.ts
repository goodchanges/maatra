export type Syllable = {
  native: string;
  shapes: string[];
  roman: string;
};

export type Token =
  | { type: "syllable"; syllable: Syllable }
  | { type: "other"; text: string };

// Only assigned letters in the Kannada ranges can start a syllable.
const consonants: Record<string, string> = {
  ಕ: "k", ಖ: "kh", ಗ: "g", ಘ: "gh", ಙ: "ng",
  ಚ: "ch", ಛ: "chh", ಜ: "j", ಝ: "jh", ಞ: "ny",
  ಟ: "t", ಠ: "th", ಡ: "d", ಢ: "dh", ಣ: "n",
  ತ: "t", ಥ: "th", ದ: "d", ಧ: "dh", ನ: "n",
  ಪ: "p", ಫ: "ph", ಬ: "b", ಭ: "bh", ಮ: "m",
  ಯ: "y", ರ: "r", ಱ: "r", ಲ: "l", ಳ: "l",
  ೞ: "l", ವ: "v", ಶ: "sh", ಷ: "sh", ಸ: "s", ಹ: "h",
};

const vowels: Record<string, string> = {
  ಅ: "a", ಆ: "aa", ಇ: "i", ಈ: "ee", ಉ: "u", ಊ: "oo", ಋ: "ru",
  "\u0c8c": "lu", ಎ: "e", ಏ: "e", ಐ: "ai", ಒ: "o", ಓ: "o", ಔ: "au",
};

const signs: Record<string, string> = {
  "ಾ": "aa", "ಿ": "i", "ೀ": "ee", "ು": "u", "ೂ": "oo", "ೃ": "ru",
  "\u0cc4": "roo", "ೆ": "e", "ೇ": "e", "ೈ": "ai", "ೊ": "o", "ೋ": "o", "ೌ": "au",
};

const nukta = "\u0cbc";
const virama = "್";
const anusvara = "ಂ";
const visarga = "\u0c83";
const labials = new Set(["ಪ", "ಫ", "ಬ", "ಭ", "ಮ"]);

function startsSyllable(char: string) {
  return Boolean(consonants[char] || vowels[char]);
}

export function tokenize(text: string): Token[] {
  const input = text.normalize("NFC");
  const tokens: Token[] = [];
  let i = 0;

  // Advance over joiners without including them in shape keys or spellings.
  // Slicing the original span below keeps their exact positions in native.
  function take() {
    const char = input[i++];
    while (input[i] === "\u200c" || input[i] === "\u200d") i++;
    return char;
  }

  while (i < input.length) {
    const start = i;
    if (!startsSyllable(input[i])) {
      do { i++; } while (i < input.length && !startsSyllable(input[i]));
      tokens.push({ type: "other", text: input.slice(start, i) });
      continue;
    }

    const shapes: string[] = [];
    let roman = "";
    if (vowels[input[i]]) {
      const vowel = take();
      shapes.push(vowel);
      roman = vowels[vowel];
    } else {
      let cluster = "";
      while (true) {
        const letter = take();
        cluster += letter;
        if (input[i] === nukta) cluster += take();

        const hasVirama = input[i] === virama;
        if (hasVirama) take();
        const next = input[i];
        const joined = hasVirama && Boolean(consonants[next]);
        const shortCh = joined && letter === "ಚ" && (next === "ಚ" || next === "ಛ");
        roman += shortCh ? "c" : consonants[letter];

        if (joined) {
          cluster += virama;
          continue;
        }

        shapes.push(cluster);
        if (hasVirama) {
          shapes.push(virama);
        } else if (signs[next]) {
          const sign = take();
          shapes.push(sign);
          roman += signs[sign];
        } else {
          roman += "a";
        }
        break;
      }
    }

    const beforeMarks = shapes.length;
    while (input[i] === anusvara || input[i] === visarga) shapes.push(take());
    for (let m = beforeMarks; m < shapes.length; m++) {
      if (shapes[m] === visarga) roman += "h";
      else roman += !startsSyllable(input[i]) || labials.has(input[i]) ? "m" : "n";
    }

    tokens.push({
      type: "syllable",
      syllable: { native: input.slice(start, i), shapes, roman },
    });
  }
  return tokens;
}

export function isReadable(s: Syllable, learned: ReadonlySet<string>): boolean {
  return s.shapes.every((shape) => learned.has(shape));
}

export function toLatinDigits(text: string): string {
  return text.replace(/[\u0ce6-\u0cef]/gu, (digit) => String(digit.charCodeAt(0) - 0x0ce6));
}

export function render(tokens: Token[], learned: ReadonlySet<string>): string {
  return tokens.map((token) => {
    if (token.type === "other") return toLatinDigits(token.text);
    const { syllable } = token;
    return isReadable(syllable, learned) ? syllable.native : syllable.roman;
  }).join("");
}

export function shapeSound(shape: string): string | undefined {
  if (Object.hasOwn(signs, shape)) return signs[shape];
  if (shape === anusvara) return "m";
  if (shape === visarga) return "h";
  if (shape === virama) return "no vowel";
  const [token] = tokenize(shape);
  if (token?.type === "syllable" && token.syllable.shapes[0] === shape) return token.syllable.roman;
}
