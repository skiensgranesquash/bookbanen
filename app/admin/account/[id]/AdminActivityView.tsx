"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "../../admin.module.css";
import { formatOslo } from "@/lib/formatting";
import AdminNav from "../../AdminNav";

type AdminActivityAction =
  | "login"
  | "manual_booking_created"
  | "booking_cancelled"
  | "booking_updated"
  | "booking_reactivated"
  | "block_created"
  | "admin_user_created"
  | "admin_user_updated"
  | "admin_user_deleted"
  | "klippekort_email_resent";

const ACTION_LABEL: Record<AdminActivityAction, string> = {
  login: "Innlogging",
  manual_booking_created: "Booket squash",
  booking_cancelled: "Avlyste booking",
  booking_updated: "Endret booking",
  booking_reactivated: "Gjenåpnet booking",
  block_created: "Blokkerte tid",
  admin_user_created: "Opprettet administrator",
  admin_user_updated: "Endret administrator",
  admin_user_deleted: "Slettet administrator",
  klippekort_email_resent: "Sendte klippekort-e-post på nytt",
};

interface ActivityRow {
  id: string;
  action: AdminActivityAction;
  description: string;
  targetId: string | null;
  createdAt: string;
}

/**
 * Viser aktivitetsloggen (se AdminActivityLogEntry i lib/db/types.ts) for
 * ÉN administrator - nådd ved å klikke "Se aktivitet" på raden hennes i
 * Administratorer-fanen (se ../AccountSettings.tsx). Henter fra
 * /api/admin/account/users/:id/activity, som også håndhever at kun en full
 * administrator får se dette (se middleware.ts).
 */
export default function AdminActivityView({ adminId }: { adminId: string }) {
  const [adminName, setAdminName] = useState<string | null>(null);
  const [entries, setEntries] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/account/users/${adminId}/activity`, { cache: "no-store" });
        const data = (await res.json()) as { adminName?: string; entries?: ActivityRow[]; error?: string };
        if (!res.ok) throw new Error(data.error ?? "Kunne ikke hente aktivitet.");
        if (!cancelled) {
          setAdminName(data.adminName ?? null);
          setEntries(data.entries ?? []);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Kunne ikke hente aktivitet akkurat nå.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adminId]);

  return (
    <>
      <AdminNav active="konto" />
      <main className={styles.page}>
        <div className={styles.tabPanel}>
          <Link
            href="/admin/account"
            className={styles.secondaryButton}
            style={{ display: "inline-block", marginBottom: 16 }}
          >
            ← Tilbake til administratorer
          </Link>

          <h1 className={styles.title}>Aktivitet{adminName ? ` – ${adminName}` : ""}</h1>
          <p className={styles.subtitle}>
            Innlogginger, bookinger/avlysninger/endringer, blokkeringer og endringer av andre administratorer denne
            personen har gjort – nyeste øverst.
          </p>

          {loading && <p>Laster …</p>}
          {error && <p className={styles.error}>{error}</p>}

          {!loading && !error && entries.length === 0 && <p>Ingen registrert aktivitet ennå.</p>}

          {!loading && entries.length > 0 && (
            <div className={styles.bookingList}>
              {entries.map((entry) => (
                <div key={entry.id} className={styles.card}>
                  <div className={styles.bookingMeta}>
                    {formatOslo(entry.createdAt, "d. MMM yyyy HH:mm")} &middot; {ACTION_LABEL[entry.action]}
                  </div>
                  <div>{entry.description}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
