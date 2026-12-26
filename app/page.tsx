"use client";

import Link from "next/link";
import Proof from "../components/Proof";
import { progress, useProgress } from "../components/useProgress";
import { useSavedPage } from "../components/useSavedPage";
import { places, practice, proofPagePercent, scenes } from "../lib/proof";
import styles from "./page.module.css";

function SavedPageLink() {
  const text = useSavedPage();
  const progress = useProgress();
  if (!text || !progress) return null;

  const percent = proofPagePercent(text, new Set(progress.learned));
  return (
    <Link className={styles.quiet} prefetch={false} href="/page">
      See your page: you can now read {percent}% of it
    </Link>
  );
}

export default function Page() {
  const saved = useProgress();
  return (
    <main className={styles.reader}>
      {saved && (
        <Proof lang="kn" scenes={scenes} practice={practice} places={places} returning={saved.learned.length > 0}
          onLearn={progress.learn} savedPageLink={<SavedPageLink />} />
      )}
    </main>
  );
}
