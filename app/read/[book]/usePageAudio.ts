"use client";

import { useEffect, useRef, useState } from "react";
import type { Playback } from "../../../components/MorphText";
import type { Token } from "../../../lib/akshara";
import { splitWords } from "../../../lib/words";
import manifest from "../../../public/sounds/manifest.json";

const files: Record<string, string> = manifest;

// BookPage is keyed by page. Its player and preloaded sounds live only as
// long as the displayed page, even when two pages contain the same word.
export function usePageAudio(tokens: Token[]): Playback & { stop: () => void } {
  const clips = useRef(new Map<string, HTMLAudioElement>());
  const current = useRef<{ audio: HTMLAudioElement } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => {
    const sounds = clips.current;
    for (const { native } of splitWords(tokens)) {
      if (!files[native] || sounds.has(native)) continue;
      const audio = new Audio();
      audio.preload = "auto";
      audio.src = "/sounds/" + files[native];
      sounds.set(native, audio);
    }
    return () => {
      current.current = null;
      for (const audio of sounds.values()) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      sounds.clear();
    };
  }, [tokens]);

  function stop() {
    current.current?.audio.pause();
    current.current = null;
    setPlaying(null);
  }

  function play(native: string, id: string) {
    stop();
    const audio = clips.current.get(native);
    if (!audio || audio.error) return;

    // Each tap has its own identity, even on the same element. A previous
    // play() promise can settle after the user has already switched words.
    const attempt = { audio };
    current.current = attempt;
    const ended = () => {
      if (current.current === attempt) {
        current.current = null;
        setPlaying(null);
      }
    };
    audio.onended = audio.onerror = ended;
    try {
      if (audio.currentTime > 0) audio.currentTime = 0;
      void audio.play().then(() => {
        if (current.current === attempt && !audio.paused) setPlaying(id);
      }, ended);
    } catch {
      ended();
    }
  }

  return { play, playing, stop };
}
