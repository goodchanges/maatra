import proof from "../content/proof.kn.json";
import { tokenize, type Token } from "./akshara";
import { readablePercent } from "./order";
import { syllables } from "./pages";

const words = new Map(Object.entries(proof.words));

function storyTokens(text: string): Token[] {
  const tokens: Token[] = [];
  let start = 0;
  for (const match of text.matchAll(/\{([^}]+)\}/g)) {
    const [marker, spelling] = match;
    if (match.index > start) tokens.push({ type: "other", text: text.slice(start, match.index) });

    const parts = spelling.split("|");
    const native = words.get(parts.join(""));
    if (!native) throw new Error("Unknown story word " + marker);
    const word = tokenize(native);
    if (word.length !== parts.length) throw new Error("Mismatched syllables in " + marker);
    word.forEach((token, i) => {
      if (token.type !== "syllable") throw new Error("Invalid story syllable in " + marker);
      tokens.push({ type: "syllable", syllable: { ...token.syllable, roman: parts[i] } });
    });
    start = match.index + marker.length;
  }
  if (start < text.length) tokens.push({ type: "other", text: text.slice(start) });
  return tokens;
}

export const scenes = proof.scenes.map(({ shape, text }) => ({
  shape,
  tokens: storyTokens(text),
}));

export const places = proof.places;

const proofShapes = new Set(scenes.map(scene => scene.shape));

export function proofPagePercent(text: string, learned: ReadonlySet<string> = proofShapes) {
  return readablePercent(syllables(tokenize(text)), learned);
}
