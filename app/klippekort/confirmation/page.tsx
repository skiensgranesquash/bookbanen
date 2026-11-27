import { Suspense } from "react";
import KlippekortConfirmationStatus from "./KlippekortConfirmationStatus";
import styles from "../../booking.module.css";

export const metadata = {
  title: "Klippekort-bekreftelse | Bookbanen",
};

export default function KlippekortConfirmationPage() {
  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <img src="/logo-squash.jpg" alt="Bookbanen" className={styles.logo} width={96} height={96} />
        <div>
          <h1 className={styles.title}>Kjøp av klippekort</h1>
        </div>
      </div>

      <Suspense fallback={<div className={styles.card}>Laster …</div>}>
        <KlippekortConfirmationStatus />
      </Suspense>
    </main>
  );
}
