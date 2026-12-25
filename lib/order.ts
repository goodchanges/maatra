import { isReadable, type Syllable } from "./akshara.ts";

type Group = { syllable: Syllable; weight: number };
type Score = { gain: number; frequency: number };

function groupSyllables(syllables: Syllable[]): Group[] {
  // Context can change the spelling of the same native text, but never its shapes.
  const groups = new Map<string, Group>();
  for (const syllable of syllables) {
    const group = groups.get(syllable.native);
    if (group) group.weight++;
    else groups.set(syllable.native, { syllable, weight: 1 });
  }
  return [...groups.values()];
}

export function coverage(syllables: Syllable[], learned: ReadonlySet<string>): number {
  if (syllables.length === 0) return 1;
  let readable = 0;
  for (const { syllable, weight } of groupSyllables(syllables)) {
    if (isReadable(syllable, learned)) readable += weight;
  }
  return readable / syllables.length;
}

export function readablePercent(syllables: Syllable[], learned: ReadonlySet<string>): number {
  if (!syllables.length) return 0;
  const fraction = coverage(syllables, learned);
  if (fraction === 0) return 0;
  if (fraction === 1) return 100;
  return Math.min(99, Math.max(1, Math.round(100 * fraction)));
}

function choose(groups: Group[], learned: ReadonlySet<string>): string | null {
  const scores = new Map<string, Score>();
  for (const { syllable, weight } of groups) {
    const missing = new Set(syllable.shapes.filter((shape) => !learned.has(shape)));
    for (const shape of missing) {
      const score = scores.get(shape) ?? { gain: 0, frequency: 0 };
      score.frequency += weight;
      if (missing.size === 1) score.gain += weight;
      scores.set(shape, score);
    }
  }

  let best: string | null = null;
  let top: Score = { gain: -1, frequency: -1 };
  for (const [shape, score] of scores) {
    // Kannada shapes are all in the BMP, so < gives lexicographic code-point order.
    if (
      best === null ||
      score.gain > top.gain ||
      (score.gain === top.gain && score.frequency > top.frequency) ||
      (score.gain === top.gain && score.frequency === top.frequency && shape < best)
    ) {
      best = shape;
      top = score;
    }
  }
  return best;
}

export function nextShape(syllables: Syllable[], learned: ReadonlySet<string>): string | null {
  return choose(groupSyllables(syllables), learned);
}

export function learningOrder(syllables: Syllable[], limit = Infinity): string[] {
  const groups = groupSyllables(syllables);
  const learned = new Set<string>();
  while (learned.size < limit) {
    const shape = choose(groups, learned);
    if (shape === null) break;
    learned.add(shape);
  }
  return [...learned];
}
