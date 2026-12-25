"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Part } from "../../../lib/retelling";
import common from "../../page.module.css";
import reader from "./reader.module.css";
import { record } from "./record";
import styles from "./retell.module.css";

type Props = {
  part: Part;
  onComplete: () => void;
  onContinue: () => void;
  onPage: (page: number) => void;
};

type Screen =
  | { kind: "start"; silent?: boolean }
  | { kind: "permission" }
  | { kind: "recording"; stop: () => void }
  | { kind: "typing"; refused?: boolean }
  | { kind: "checking"; spoken: boolean }
  | { kind: "result"; mentioned: string[]; heard?: string }
  | { kind: "failed" };

export default function Retell({ part, onComplete, onContinue, onPage }: Props) {
  const [screen, show] = useState<Screen>({ kind: "start" });
  const [seconds, setSeconds] = useState(0);
  const [draft, setDraft] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const active = useRef<AbortController | null>(null);
  const acceptAfter = useRef(0);
  const actions = `${common.actions} ${styles.actions}`;

  useLayoutEffect(() => {
    // The second tap on Keep reading can land on a newly mounted button.
    acceptAfter.current = performance.now() + 500;
  }, []);

  useLayoutEffect(() => {
    if (screen.kind === "typing") box.current?.focus();
    else heading.current?.focus();
  }, [screen.kind]);

  useEffect(() => {
    function leave() {
      active.current?.abort();
      active.current = null;
    }
    function hide() {
      leave();
      setDraft("");
      show({ kind: "start" });
    }
    window.addEventListener("pagehide", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
      leave();
    };
  }, []);

  async function check(input: string | File) {
    if (active.current) return;
    const attempt = new AbortController();
    active.current = attempt;
    const spoken = typeof input !== "string";
    const body = new FormData();
    body.set("part", String(part.part));
    body.set(spoken ? "audio" : "text", input);
    show({ kind: "checking", spoken });
    setDraft("");
    const timer = window.setTimeout(() => attempt.abort(), 15000);
    try {
      const response = await fetch("/api/retell", {
        method: "POST", body, signal: attempt.signal,
      });
      const result = await response.json();
      if (attempt.signal.aborted) return;
      if (spoken && response.status === 422 && result.error === "silence") {
        show({ kind: "start", silent: true });
        return;
      }
      if (!response.ok || typeof result.text !== "string" || !Array.isArray(result.mentioned) ||
          !result.mentioned.every((id: unknown) => part.events.some((event) => event.id === id))) {
        throw new Error("Check unavailable");
      }
      show({ kind: "result", mentioned: result.mentioned, heard: spoken ? result.text : undefined });
      onComplete();
    } catch {
      // Leaving clears active. A timeout aborts this same, still-current check.
      if (active.current === attempt) show({ kind: "failed" });
    } finally {
      window.clearTimeout(timer);
      if (active.current === attempt) active.current = null;
    }
  }

  function typeInstead(refused = false) {
    active.current?.abort();
    active.current = null;
    show({ kind: "typing", refused });
  }

  async function start() {
    if (active.current) return;
    const mic = new AbortController();
    active.current = mic;
    setSeconds(0);
    show({ kind: "permission" });
    try {
      const stop = await record(mic.signal, setSeconds, (audio) => {
        active.current = null;
        if (audio.size) void check(audio);
        else show({ kind: "start", silent: true });
      }, () => typeInstead(true));
      if (stop && !mic.signal.aborted) show({ kind: "recording", stop });
    } catch {
      if (!mic.signal.aborted) typeInstead(true);
    }
  }

  const result = screen.kind === "result" ? screen : null;
  const recap = result || screen.kind === "failed";
  const remembered = part.events.filter((event) => result?.mentioned.includes(event.id));
  const missing = part.events.filter((event) => !result?.mentioned.includes(event.id));
  let title = "What happened so far?";
  if (screen.kind === "failed") title = "We couldn't check it this time. Here's what happened:";
  if (result) title = remembered.length
    ? `You remembered ${remembered.length} of ${part.events.length}.`
    : "Here's what happened.";

  return (
    <section className={styles.panel}>
      <header className={reader.top}>
        <div><Link href="/books">Books</Link><span>Koti Chennaya · Part {part.part}</span></div>
      </header>
      <h1 ref={heading} tabIndex={-1} aria-live="polite">{title}</h1>
      {!recap && <p className={styles.prompt}>Tell it back in your own words. Kannada, English, Hindi or a mix is fine.</p>}

      {(screen.kind === "start" || screen.kind === "permission") && <>
        {screen.kind === "start" && screen.silent && (
          <p role="status">We didn&apos;t hear anything. Try again, or type it.</p>
        )}
        <div className={`${actions} ${styles.start}`} onClickCapture={(event) => {
          if (performance.now() < acceptAfter.current) event.stopPropagation();
        }}>
          <button className={common.primary} onClick={start} disabled={screen.kind === "permission"}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="2" width="6" height="13" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6" />
            </svg>
            {screen.kind === "permission" ? "Waiting for microphone…" : "Start talking"}
          </button>
          <button className={common.quiet} onClick={() => typeInstead()}>Type instead</button>
          <button className={common.quiet} onClick={onContinue}>Skip</button>
        </div>
      </>}

      {screen.kind === "recording" && <>
        <div className={styles.timer} role="timer">0:{String(seconds).padStart(2, "0")} of 0:25</div>
        <progress aria-label="Recording time" value={seconds} max="25" />
        <div className={actions}><button className={common.primary} onClick={screen.stop}>Done</button></div>
      </>}
      {["start", "permission", "recording"].includes(screen.kind) && (
        <p className={styles.note}>Your voice goes to Sarvam&apos;s Saaras to become text. Maatra doesn&apos;t save it.</p>
      )}

      {screen.kind === "typing" && <>
        {screen.refused && <p role="status">We couldn&apos;t use the microphone. You can type it instead.</p>}
        <div className={styles.label}>
          <label htmlFor="story">Your story</label>
          <span>{draft.length} / 600</span>
        </div>
        <textarea ref={box} id="story" value={draft} onChange={(e) => setDraft(e.target.value)}
          rows={4} maxLength={600} autoComplete="off" />
        <div className={actions}>
          <button className={common.primary} disabled={!draft.trim()} onClick={() => check(draft)}>Check</button>
          <button className={common.quiet} onClick={onContinue}>Skip</button>
        </div>
      </>}

      {screen.kind === "checking" && (
        <p role="status">{screen.spoken ? "Listening to your story…" : "Reading your story…"}</p>
      )}

      {recap && <>
        {remembered.length > 0 && <ul className={styles.remembered}>
          {remembered.map((event) => <li key={event.id}>{event.text}</li>)}
        </ul>}
        {remembered.length > 0 && missing.length > 0 && <h2>Also in this part</h2>}
        {missing.length > 0 && <ul className={styles.missing}>
          {missing.map((event) => (
            <li key={event.id}>
              <span>{event.text}</span>
              <a href={`#page-${event.page}`} onClick={(e) => {
                e.preventDefault();
                onPage(event.page);
              }}>page {event.page}</a>
              {result && <button className={common.quiet} onClick={() => {
                show({ ...result, mentioned: [...result.mentioned, event.id] });
                heading.current?.focus();
              }}>I said that</button>}
            </li>
          ))}
        </ul>}
        {result?.heard && <p className={styles.note}>We heard: {result.heard}</p>}
        <div className={actions}>
          <button className={common.primary} onClick={onContinue}>Keep reading</button>
          {result && <button className={common.quiet} onClick={() => show({ kind: "start" })}>Try again</button>}
        </div>
        {result && <p className={styles.note}>Checked by Sarvam&apos;s Prism.</p>}
      </>}
    </section>
  );
}
