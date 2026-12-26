import Proof from "../../components/Proof";
import { places, scenes } from "../../lib/malayalam-proof";
import styles from "../page.module.css";

export default function MalayalamPage() {
  return (
    <main className={styles.reader}>
      <Proof lang="ml" scenes={scenes} places={places} />
    </main>
  );
}
