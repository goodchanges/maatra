import type { Syllable, Token } from "./akshara";

type Story = {
  words: Record<string, string>;
  scenes: { text: string; shape: string }[];
  practice: string;
};
type SplitWord = (word: string) => Pick<Syllable, "native" | "shapes">[];

export function makeScenes(story: Story, split: SplitWord) {
  const words = new Map(Object.entries(story.words));
  function parse(text: string) {
    const tokens: Token[] = [];
    let start = 0;
    for (const match of text.matchAll(/\{([^}]+)\}/g)) {
      const [marker, spelling] = match;
      if (match.index > start) tokens.push({ type: "other", text: text.slice(start, match.index) });

      const parts = spelling.split("|");
      const native = words.get(parts.join(""));
      if (!native) throw new Error("Unknown story word " + marker);
      const units = split(native);
      if (units.length !== parts.length) throw new Error("Mismatched syllables in " + marker);
      units.forEach((unit, i) => {
        tokens.push({ type: "syllable", syllable: { ...unit, roman: parts[i] } });
      });
      start = match.index + marker.length;
    }
    if (start < text.length) tokens.push({ type: "other", text: text.slice(start) });
    return tokens;
  }

  return {
    scenes: story.scenes.map(({ shape, text }) => ({ shape, tokens: parse(text) })),
    practice: parse(story.practice),
  };
}
