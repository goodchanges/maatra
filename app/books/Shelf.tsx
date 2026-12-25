"use client";

import Link from "next/link";
import { useRef } from "react";
import { progress, useProgress } from "../../components/useProgress";
import { savedPage, useSavedPage } from "../../components/useSavedPage";
import { render, tokenize } from "../../lib/akshara";
import { aloudPage } from "../../lib/aloud-page";
import { coverage } from "../../lib/order";
import { makePages, syllables } from "../../lib/pages";
import { bookmark } from "../../lib/progress";
import type { Book } from "../catalog";
import common from "../page.module.css";
import styles from "./shelf.module.css";

function Forget({ count }: { count: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className={styles.forget} onClick={() => dialog.current?.showModal()}>Forget my letters</button>
      <dialog className={styles.confirm} ref={dialog} aria-labelledby="question">
        <form method="dialog">
          <p id="question">
            {count === 0 ? "Forget saved pages and start over?" :
              `Forget all ${count} ${count === 1 ? "letter" : "letters"} and start over?`}
          </p>
          <div className={common.actions}>
            <button className={common.primary}>Keep them</button>
            <button className={common.quiet} onClick={() => {
              savedPage.clear();
              progress.forget();
            }}>Forget them</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export default function Shelf({ books }: { books: Book[] }) {
  const saved = useProgress();
  const page = useSavedPage();
  if (!saved) return null;
  const learned = new Set(saved.learned);

  return (
    <div className={styles.shelf}>
      <h1>Books</h1>
      {!learned.size && (
        <Link className={styles.invitation} href="/">New here? Learn your first nine letters in two minutes.</Link>
      )}
      <ul>
        {books.map(({ id, title, text, kind, description }) => {
          const pages = makePages(text, kind);
          const percent = Math.round(100 * coverage(syllables(pages.flat()), learned));
          const position = bookmark(saved, id, pages.length);
          const finished = position?.finished === pages.length && !position.pendingPart;
          const resume = position && !(position.current === 0 && position.finished === pages.length);
          return (
            <li key={id}>
              <div>
                <h2>{render(tokenize(title), learned)}</h2>
                <p>{description}</p>
                {percent > 0 && <p className={styles.coverage}>You can already read {percent}% of it</p>}
              </div>
              <div className={styles.links}>
                <Link className={common.primary} href={`/read/${id}`}>
                  {resume ? `Continue on page ${position.current + 1}` : "Read"}
                </Link>
                {finished && aloudPage(id, learned).canOpen && (
                  <Link className={common.quiet} href={`/read/${id}/aloud`}>Read aloud</Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Link className={`${styles.invitation} ${styles.page}`} href="/page">
        {page ? `Your page: you can read ${Math.round(100 * coverage(syllables(tokenize(page)), learned))}% of it`
          : "Have your own Kannada page? Take a photo of it."}
      </Link>
      {(page || learned.size > 0 || Object.keys(saved.books).length > 0) && <Forget count={learned.size} />}
      <p className={styles.credit}>Words are spoken by Bulbul, an AI voice from Sarvam.</p>
    </div>
  );
}
