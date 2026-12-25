import { describe, expect, it } from "vitest";
import { completeWord, isRecording, scoreLines, wasTold } from "./sarvam-checks";

describe("whole-word decisions", () => {
  it("expands options without changing the rest of the sentence", () => {
    expect(completeWord("ನನ್ನ ಹೆಸ__ ರವಿ.", ["ರು", "ಲು", "ಟು", "ನೆ"])).toEqual({
      state: "ನನ್ನ ____ ರವಿ.",
      options: ["ಹೆಸರು", "ಹೆಸಲು", "ಹೆಸಟು", "ಹೆಸನೆ"],
    });
  });

  it("keeps terminal punctuation out of the options and keeps suffixes in them", () => {
    const last = completeWord("ಬೆಕ್ಕು ಇಲಿಯನ್ನು ಹಿ__ಯಿತು.", ["ಡಿ", "ಮೆ", "ಗು", "ಲೋ"]);
    expect(last.state).toBe("ಬೆಕ್ಕು ಇಲಿಯನ್ನು ____.");
    expect(last.options).toHaveLength(4);
    expect(last.options.every((word) => word.endsWith("ಯಿತು"))).toBe(true);
    expect(completeWord("ರಾ__ ಮನೆಗೆ ಬಂದ.", ["ಜ", "ಮ"]).options).toEqual(["ರಾಜ", "ರಾಮ"]);
  });
});

describe("line recordings", () => {
  const words = ["ಒಂದು", "ಊರಲ್ಲಿ", "ಒಬ್ಬ", "ರಾಜ", "ಇದ್ದ"];
  const full = words.join(" ");
  const wrong = full.replace("ರಾಜ", "ರಾಮ");

  it("matches only the requested stem and an audio extension", () => {
    expect(isRecording("line.wav", "line")).toBe(true);
    expect(isRecording("line-wrong.m4a", "line-wrong")).toBe(true);
    expect(isRecording("line-wrong.wav", "line")).toBe(false);
    expect(isRecording("line.wav", "line-wrong")).toBe(false);
    expect(isRecording("line.notes.wav", "line")).toBe(false);
    expect(isRecording("line.txt", "line")).toBe(false);
  });

  it("ignores pauses and punctuation inside words, including the two names", () => {
    const spaced = [...full].join(" , ");
    expect(scoreLines(spaced, [...wrong].join(" "))).toEqual({ score: 5, keptName: true, pass: true });
    expect(scoreLines(full, wrong + " " + [..."ರಾಜ"].join(" ")).pass).toBe(false);
    expect(scoreLines(full, full).pass).toBe(false);
  });

  it("counts ordered matches even after omissions or an early out-of-order word", () => {
    expect(scoreLines(words.slice(1).join(" "), wrong).pass).toBe(true);
    expect(scoreLines(words.slice(2).join(" "), wrong).pass).toBe(false);
    expect(scoreLines(words.toReversed().join(" "), wrong).score).toBe(1);
    expect(scoreLines(words.slice(1).join(" ") + words[0], wrong).score).toBe(4);
  });
});

it("counts 0.5 as told without rounding a smaller probability up", () => {
  expect(wasTold(0.5)).toBe(true);
  expect(wasTold(0.499999)).toBe(false);
});
