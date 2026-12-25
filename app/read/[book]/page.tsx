import { notFound } from "next/navigation";
import { bookIds } from "../../../lib/progress";
import { getBook } from "../../catalog";
import common from "../../page.module.css";
import Reader from "./Reader";
import styles from "./reader.module.css";

export function generateStaticParams() {
  return bookIds.map((book) => ({ book }));
}

export default async function Read({ params }: { params: Promise<{ book: string }> }) {
  const { book } = await params;
  const id = bookIds.find((name) => name === book);
  if (!id) notFound();
  const current = getBook(id);
  return (
    <main className={`${common.reader} ${styles.reading} ${styles[current.kind]}`}>
      <Reader key={id} book={current}
        nextStory={current.kind === "poem" ? getBook("koti-chennaya-1").text : undefined} />
    </main>
  );
}
