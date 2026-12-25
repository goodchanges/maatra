export function completeWord(sentence: string, parts: string[]) {
  const frame = sentence.match(/[^\s.]*__[^\s.]*/u)?.[0];
  if (!frame) throw new Error("No word with a blank in " + sentence);
  return {
    state: sentence.replace(frame, "____"),
    options: parts.map((part) => frame.replace("__", part)),
  };
}

export const line = ["ಒಂದು", "ಊರಲ್ಲಿ", "ಒಬ್ಬ", "ರಾಜ", "ಇದ್ದ"];
export type Clip = "line" | "line-wrong";

export function isRecording(filename: string, name: Clip) {
  const match = filename.match(/^([^.]+)\.(wav|mp3|aac|aiff?|ogg|opus|flac|mp4|m4a|amr|wma|webm|pcm)$/i);
  return match?.[1].toLowerCase() === name;
}

function compact(text: string) {
  return text.replace(/[\s\p{P}\u200b-\u200d]/gu, "").normalize("NFC");
}

export function scoreLines(transcript: string, changedTranscript: string) {
  const heard = compact(transcript);
  const expected = line.map(compact);

  // With five words there are only 32 subsequences. Try both skipping and
  // matching each word so a late match cannot hide several earlier ones.
  function inOrder(index: number, offset: number): number {
    if (index === expected.length) return 0;
    const word = expected[index];
    const start = heard.indexOf(word, offset);
    const skip = inOrder(index + 1, offset);
    return start === -1 ? skip : Math.max(skip, 1 + inOrder(index + 1, start + word.length));
  }

  const score = inOrder(0, 0);
  const changed = compact(changedTranscript);
  const keptName = changed.includes(compact("ರಾಮ")) && !changed.includes(compact("ರಾಜ"));
  return { score, keptName, pass: score >= 4 && keptName };
}

export function wasTold(probability: number) {
  return probability >= 0.5;
}
