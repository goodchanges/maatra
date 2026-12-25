import { bookIds } from "../../lib/progress";
import { getBook } from "../catalog";
import styles from "../page.module.css";
import Shelf from "./Shelf";

export default function Books() {
  return (
    <main className={styles.reader}>
      <Shelf books={bookIds.map(getBook)} />
    </main>
  );
}
