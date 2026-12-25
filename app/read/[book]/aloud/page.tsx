import { notFound } from "next/navigation";
import { bookIds } from "../../../../lib/progress";
import common from "../../../page.module.css";
import Aloud from "./Aloud";
import styles from "./aloud.module.css";

export function generateStaticParams() {
  return bookIds.map((book) => ({ book }));
}

export default async function ReadAloud({ params }: { params: Promise<{ book: string }> }) {
  const { book } = await params;
  const id = bookIds.find((item) => item === book);
  if (!id) notFound();
  return (
    <main className={`${common.reader} ${styles.reader}`}>
      <Aloud key={id} book={id} />
    </main>
  );
}
