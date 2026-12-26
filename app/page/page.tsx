"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useProgress } from "../../components/useProgress";
import { savedPage, useSavedPage } from "../../components/useSavedPage";
import { pageStats, renderPage } from "../../lib/page-reader";
import { proofPagePercent } from "../../lib/proof";
import common from "../page.module.css";
import reader from "../read/[book]/reader.module.css";
import { preparePhoto } from "./photo";
import styles from "./page.module.css";

const waiting = "Reading your page…";
const failure = "We couldn't read your page this time.";

function Result({ text, learned }: { text: string; learned: ReadonlySet<string> }) {
  const { percent, lettersToMost } = pageStats(text, learned);
  const preview = learned.size === 0 ? proofPagePercent(text) : 0;
  const lines = renderPage(text, learned).split("\n");
  return (
    <>
      <h1 tabIndex={-1}>{percent === 0 ? "This page is waiting for you."
        : percent === 100 ? "You can read this whole page."
        : `You can already read ${percent}% of this page.`}</h1>
      {percent < 80 && (
        <p className={styles.intro}>
          {preview > 0
            ? `Your first nine letters would let you read ${preview}% of it. They take about two minutes.`
            : `${lettersToMost} more ${lettersToMost === 1 ? "letter" : "letters"} would take you to 80%.`}
        </p>
      )}
      <p className={styles.text} data-page-text="" lang="kn">
        {lines.map((line, index) => (
          <span key={index}>{line}{index < lines.length - 1 && "\n"}</span>
        ))}
      </p>
      <div className={common.actions}>
        <Link className={common.primary} href={learned.size ? "/books" : "/"}>
          {preview > 0 ? "Learn nine letters" : "Learn more letters"}
        </Link>
        <button className={common.quiet} onClick={savedPage.clear}>Remove this page</button>
      </div>
      <p className={styles.note}>Read by Sarvam&apos;s Document AI. It may have small mistakes.</p>
    </>
  );
}

function Start() {
  const picker = useRef<HTMLInputElement>(null);
  const current = useRef<AbortController | null>(null);
  const [message, setMessage] = useState("");
  const busy = message === waiting;

  useEffect(() => {
    function cancel() {
      current.current?.abort();
      current.current = null;
    }
    function hide() {
      cancel();
      setMessage("");
    }
    window.addEventListener("pagehide", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
      cancel();
    };
  }, []);

  async function read(file?: File) {
    if (current.current) return;
    const request = new AbortController();
    const { signal } = request;
    current.current = request;
    setMessage(waiting);
    const timeout = window.setTimeout(() => request.abort(), 32_000);
    try {
      let photo: Blob;
      if (file) photo = file;
      else {
        const sample = await fetch("/sample-page.jpg", { signal });
        if (!sample.ok) throw new Error("Sample unavailable");
        photo = await sample.blob();
      }
      const jpeg = await preparePhoto(photo, signal);
      signal.throwIfAborted();
      if (!jpeg) {
        setMessage("We couldn't open that file. Try a photo.");
        return;
      }
      const body = new FormData();
      body.set("photo", jpeg);
      const response = await fetch("/api/page", { method: "POST", body, signal });
      const result = await response.json();
      signal.throwIfAborted();
      if (response.status === 422 && result.error === "no-kannada") {
        setMessage("We couldn't find any Kannada in that photo. Try again closer, in good light.");
      } else if (response.ok && typeof result.text === "string" && result.text.trim()) {
        savedPage.save(result.text);
      } else {
        setMessage(failure);
      }
    } catch {
      if (current.current === request) setMessage(failure);
    } finally {
      window.clearTimeout(timeout);
      if (current.current === request) current.current = null;
    }
  }

  return (
    <>
      <h1 tabIndex={-1}>A page you want to read</h1>
      <p className={styles.intro}>
        Take a photo of any printed Kannada page. You&apos;ll see it with the letters you know.
      </p>
      <input ref={picker} type="file" accept="image/*" hidden onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void read(file);
      }} />
      <div className={common.actions}>
        <button className={common.primary} disabled={busy} onClick={() => picker.current?.click()}>
          Choose a photo
        </button>
        <button className={common.quiet} disabled={busy} onClick={() => void read()}>
          Try a page from 1924
        </button>
      </div>
      <p className={styles.message} role="status">{message}</p>
      <p className={styles.note}>
        Your photo goes to Sarvam&apos;s Document AI to be read. Sarvam keeps photos and results for 45 days by default. Maatra saves only the text, in this browser.
      </p>
    </>
  );
}

export default function YourPage() {
  const progress = useProgress();
  const text = useSavedPage();
  const screen = !progress || text === null ? "loading" : text ? "result" : "start";
  const panel = useRef<HTMLDivElement>(null);
  const acceptAfter = useRef(0);

  useLayoutEffect(() => {
    if (screen === "loading") return;
    acceptAfter.current = performance.now() + 500;
    panel.current?.querySelector("h1")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [screen]);

  if (!progress || text === null) return null;
  return (
    <main className={common.reader}>
      <section className={styles.page}>
        <header className={reader.top}>
          <div><Link href="/books">Books</Link></div>
        </header>
        <div ref={panel} onClickCapture={(event) => {
          if (!(event.target instanceof Element && event.target.closest("button, a"))) return;
          const now = performance.now();
          if (now < acceptAfter.current) {
            event.preventDefault();
            event.stopPropagation();
          } else {
            acceptAfter.current = now + 500;
          }
        }}>
          {text ? <Result text={text} learned={new Set(progress.learned)} /> : <Start />}
        </div>
      </section>
    </main>
  );
}
