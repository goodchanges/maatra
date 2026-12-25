"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BookId } from "../../../../lib/progress";
import { record } from "../record";

export type Status = "ready" | "waiting" | "recording" | "checking" | "all" | "some" | "miss" | "failed" | "denied";

// One controller follows the attempt from microphone permission through the check.
// The response contains only word flags. No transcript belongs on this page.
export function useReadingVoice(book: BookId, line: number, lit: boolean[], onHeard: (lit: boolean[]) => void) {
  const [status, setStatus] = useState<Status>("ready");
  const [checked, setChecked] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const active = useRef<AbortController | null>(null);
  const done = useRef<(() => void) | undefined>(undefined);

  function cancel() {
    active.current?.abort();
    active.current = null;
    done.current = undefined;
  }

  const reset = useCallback(() => {
    cancel();
    setStatus("ready");
  }, []);

  useEffect(() => {
    window.addEventListener("pagehide", reset);
    return () => {
      window.removeEventListener("pagehide", reset);
      cancel();
    };
  }, [reset]);

  async function check(attempt: AbortController, audio: File) {
    if (attempt.signal.aborted) return;
    done.current = undefined;
    if (!audio.size) {
      active.current = null;
      setStatus("miss");
      return;
    }
    setStatus("checking");
    const body = new FormData();
    body.set("book", book);
    body.set("line", String(line));
    body.set("audio", audio);
    const timer = window.setTimeout(() => attempt.abort(), 15000);
    try {
      const response = await fetch("/api/aloud", { method: "POST", body, signal: attempt.signal });
      const { heard, error } = await response.json();
      if (attempt.signal.aborted) return;
      if (response.status === 422 && error === "silence") {
        setChecked(true);
        setStatus("miss");
        return;
      }
      if (!response.ok || !Array.isArray(heard) || heard.length !== lit.length ||
          !heard.every((flag) => typeof flag === "boolean")) {
        throw new Error("Check unavailable");
      }
      setChecked(true);
      const combined = lit.map((wasLit, i) => wasLit || heard[i]);
      onHeard(combined);
      setStatus(combined.every(Boolean) ? "all" : heard.some(Boolean) ? "some" : "miss");
    } catch {
      if (active.current === attempt) setStatus("failed");
    } finally {
      window.clearTimeout(timer);
      if (active.current === attempt) active.current = null;
    }
  }

  async function start() {
    if (active.current) return;
    const attempt = new AbortController();
    active.current = attempt;
    setStatus("waiting");
    setSeconds(0);
    function denied() {
      if (active.current !== attempt) return;
      cancel();
      setStatus("denied");
    }
    try {
      const stop = await record(attempt.signal, setSeconds, (audio) => check(attempt, audio), denied, 12);
      if (stop && !attempt.signal.aborted) {
        // A second press can land on Done as soon as permission is granted.
        // Only guard manual stops. The timer and cancellation still stop immediately.
        const started = performance.now();
        done.current = () => {
          if (performance.now() - started >= 500) stop();
        };
        setStatus("recording");
      }
    } catch {
      denied();
    }
  }

  return { status, seconds, checked, start, stop: () => done.current?.(), reset };
}
