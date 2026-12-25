type Correction = { from: string; to: string };

export function applyCorrections(text: string, corrections: readonly Correction[]) {
  for (const { from, to } of corrections) {
    const start = text.indexOf(from);
    if (!from || start === -1 || start !== text.lastIndexOf(from)) {
      throw new Error(`Expected exactly one occurrence of "${from}"`);
    }
    text = text.slice(0, start) + to + text.slice(start + from.length);
  }
  return text;
}
