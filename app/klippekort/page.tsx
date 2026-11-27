import { Suspense } from "react";
import Link from "next/link";
import KlippekortPurchase from "./KlippekortPurchase";
import styles from "../booking.module.css";
import { getBranding } from "@/lib/settings/branding";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Kjøp klippekort | Bookbanen",
};

/**
 * Kjøpssiden for klippekort – egen, selvstendig side (ikke en del av selve
 * bookingskjemaet i app/page.tsx), lenket fra forsidens header (se
 * "Kjøp klippekort"-lenken i app/page.tsx).
 */
export default async function KlippekortPage() {
  const branding = await getBranding();

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <img
          src={branding.logoDataUrl ?? "/logo-squash.jpg"}
          alt={branding.clubName}
          className={styles.logo}
          width={96}
          height={96}
        />
        <div>
          <h1 className={styles.title}>Kjøp klippekort</h1>
          <p className={styles.subtitle}>
            {branding.clubName} &middot; Klipp holder seg gyldig ut hele perioden du kjøper &middot; betales med Vipps
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/" className={styles.secondaryButton}>
            Til booking
          </Link>
        </div>
      </div>

      <Suspense fallback={<div className={styles.card}>Laster …</div>}>
        <KlippekortPurchase />
      </Suspense>
    </main>
  );
}
