"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./admin.module.css";
import { formatOslo, formatPriceOre } from "@/lib/formatting";
import BookingsInsights, { Leaderboard } from "./BookingsInsights";
import AdminNav from "./AdminNav";
import type { HoursContext } from "@/lib/openingHoursShared";

export type Status = "pending" | "confirmed" | "cancelled" | "expired";
export type Kind = "single" | "recurring" | "block";
export type Source = "customer" | "admin";

export interface SlotInfo {
  startTime: string;
  endTime: string;
}

export interface BookingRow {
  id: string;
  status: Status;
  kind: Kind;
  source: Source;
  customerName: string;
  customerPhone: string;
  totalAmountOre: number;
  note: string | null;
  /** Satt kun for en turneringsbooking (se lib/settings/tournament.ts) – hvem kunden møter. */
  opponentName: string | null;
  /** Satt kun for en turneringsbooking – hvilken turnering (se Tournament i lib/db/types.ts). */
  tournamentId: string | null;
  /** Satt kun nar bookingen ble betalt med et klippekort i stedet for ekte betaling (se Klippekort i lib/db/types.ts). */
  klippekortId: string | null;
  createdAt: string;
  slots: SlotInfo[];
}

/**
 * Teksten som vises der prisen normalt star i "Siste bookinger". En
 * klippekort- eller turneringsbooking har totalAmountOre 0 fordi det
 * aldri tas noen ekte betaling - uten denne fremsto det som om bookingen
 * var gratis/uforklart, i stedet for a vise HVORFOR den ikke kostet noe.
 */
function paymentLabel(booking: BookingRow): string {
  if (booking.totalAmountOre === 0 && booking.klippekortId) return "Klippekort";
  if (booking.totalAmountOre === 0 && booking.tournamentId) return "Turneringskode";
  return formatPriceOre(booking.totalAmountOre);
}

function formatSlot(slot: SlotInfo): string {
  return formatOslo(slot.startTime, "EEEE d. MMM yyyy 'kl.' HH:mm");
}

/**
 * Kortere variant av formatSlot - uten ukedag og årstall - brukt KUN på
 * første linje i "Siste bookinger" (se whenPlayed under), der navn+dato må
 * dele plassen på én linje med knappen i hjørnet. formatSlot selv brukes
 * fortsatt uendret andre steder (f.eks. Avlys-bekreftelsen).
 */
function formatSlotCompact(slot: SlotInfo): string {
  return formatOslo(slot.startTime, "d. MMM 'kl.' HH:mm");
}

/**
 * Merket som vises i "Siste bookinger" – forteller HVORDAN det gikk med
 * bookingen, ikke bare rå status. En bekreftet booking skiller mellom
 * "Betalt" (vanlig kunde, via bookingsiden) og "Manuelt" (admin opprettet
 * den direkte, f.eks. "Book uten betaling") – begge grønne, siden begge er
 * en vellykket, bindende booking. Kun tre farger brukes totalt: grønt
 * (vellykket), gult (venter), rødt (feilet/avlyst).
 */
function statusBadge(booking: BookingRow): { label: string; className: string } {
  if (booking.status === "pending") return { label: "Venter på betaling", className: "badgePending" };
  if (booking.status === "cancelled") return { label: "Avlyst", className: "badgeCancelled" };
  if (booking.status === "expired") return { label: "Utløpt", className: "badgeExpired" };
  // confirmed
  return booking.source === "admin"
    ? { label: "Manuelt", className: "badgeConfirmed" }
    : { label: "Betalt", className: "badgeConfirmed" };
}

/** Antall kalenderdager fra admins egen enhets-klokke til "YYYY-MM-DD"-datoen – kan være negativt (datoen har passert). */
function daysUntil(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

/**
 * Påminnelse om klubbens egen grense for gjentakende bookinger (satt under
 * Åpningstider → "Grense for gjentakende bookinger", se
 * lib/settings/recurringLimit.ts) – vises øverst her siden dette er den
 * første siden admin ser etter innlogging. Rødt og værende hver dag etter
 * at datoen har passert, gult siste uke før den passerer, usynlig resten av
 * tiden (eller når ingen dato er satt).
 */
function RecurringCutoffReminder({ cutoffDate }: { cutoffDate: string | null }) {
  if (!cutoffDate) return null;
  const days = daysUntil(cutoffDate);
  if (days > 7) return null;

  const formatted = formatOslo(cutoffDate, "d. MMMM yyyy");
  const passed = days < 0;

  return (
    <div className={`${styles.reminderBanner} ${passed ? styles.reminderBannerDanger : styles.reminderBannerWarning}`}>
      <span>
        {passed ? (
          <>
            Siste dato for gjentakende bookinger ({formatted}) har passert. Nye gjentakende bookinger kan ikke lenger
            opprettes forbi denne datoen.
          </>
        ) : (
          <>
            Siste dato for gjentakende bookinger ({formatted}) nærmer seg –{" "}
            {days === 0 ? "i dag" : `${days} ${days === 1 ? "dag" : "dager"} igjen`}.
          </>
        )}
      </span>
      <Link href="/admin/opening-hours" className={styles.secondaryButton}>
        {passed ? "Sett ny dato" : "Se/endre dato"}
      </Link>
    </div>
  );
}

export default function AdminDashboard() {
  const router = useRouter();

  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [recurringCutoff, setRecurringCutoff] = useState<string | null>(null);
  // Åpningstidene (ukentlig standard + unntak) – hentes via
  // /api/admin/bookings/hours (IKKE /api/admin/settings/hours, som en
  // "bookings_only"-administrator ikke får kalle, se middleware.ts) og gis
  // videre til BookingsInsights, som markerer stengte dager med rødt i
  // kalenderen OG forhåndsviser en gjentakende rekkes datoer FØR "Book
  // rekken" trykkes.
  const [hoursContext, setHoursContext] = useState<HoursContext | null>(null);

  // "Mest aktive bookere"/"Siste bookinger" henter nå UAVHENGIG av
  // kalenderen over (som fortsatt bruker `bookings`/`loadBookings` uendret,
  // bundet til det opprinnelige faste vinduet rundt dagens dato) – egen
  // state, egen henting, med en egen dato-velger som STANDARD viser
  // absolutt all historikk (tomme datoer = "history=1" uten fromDate/toDate,
  // se app/api/admin/bookings/route.ts).
  const [historyBookings, setHistoryBookings] = useState<BookingRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyFromDate, setHistoryFromDate] = useState("");
  const [historyToDate, setHistoryToDate] = useState("");

  const loadHistoryBookings = useCallback(async (fromDate: string, toDate: string) => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const params = new URLSearchParams({ history: "1" });
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);
      const res = await fetch(`/api/admin/bookings?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Kunne ikke hente historikk.");
      const data = (await res.json()) as { bookings: BookingRow[] };
      setHistoryBookings(data.bookings);
    } catch {
      setHistoryError("Kunne ikke hente historikk akkurat nå.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // Henter på nytt hver gang datoene endres – OGSÅ ved første rendering
  // (begge starter som "", som betyr "alle datoer", se loadHistoryBookings).
  useEffect(() => {
    loadHistoryBookings(historyFromDate, historyToDate);
  }, [historyFromDate, historyToDate, loadHistoryBookings]);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/bookings", { cache: "no-store" });
      if (!res.ok) throw new Error("Kunne ikke hente bookinger.");
      const data = (await res.json()) as { bookings: BookingRow[] };
      setBookings(data.bookings);
    } catch {
      setError("Kunne ikke hente bookinger akkurat nå.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/me")
      .then((res) => {
        if (!res.ok) {
          router.push("/admin/login");
          return null;
        }
        return res.json() as Promise<{ name: string; email: string }>;
      })
      .then((data) => {
        if (data) setUser(data);
      });

    loadBookings();
  }, [router, loadBookings]);

  // Grensen for gjentakende bookinger – egen, uavhengig henting, siden den
  // ikke er del av /api/admin/bookings sitt svar.
  useEffect(() => {
    fetch("/api/admin/settings/recurring-limit", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ cutoffDate: string | null }>) : null))
      .then((data) => {
        if (data) setRecurringCutoff(data.cutoffDate ?? null);
      })
      .catch(() => {
        // Ikke kritisk – admin ser bare ikke påminnelsen denne gangen.
      });
  }, []);

  // Samme "ikke kritisk"-mønster som over – mislykkes hentingen, viser
  // kalenderen bare ingen rød markering for stengte dager (se
  // BookingsInsights.tsx), i stedet for å feile noe annet.
  useEffect(() => {
    fetch("/api/admin/bookings/hours", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<HoursContext>) : null))
      .then((data) => {
        if (data) setHoursContext(data);
      })
      .catch(() => {
        // Ikke kritisk – se kommentaren over.
      });
  }, []);

  async function handleCancel(id: string, label: string) {
    if (!window.confirm(`Avlyse "${label}"? Dette kan ikke angres.`)) return;

    setCancellingId(id);
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; warning?: string };
      if (!res.ok) {
        window.alert(data.error ?? "Kunne ikke avlyse bookingen.");
      } else if (data.warning) {
        window.alert(data.warning);
      }
      await Promise.all([loadBookings(), loadHistoryBookings(historyFromDate, historyToDate)]);
    } finally {
      setCancellingId(null);
    }
  }

  // "Siste bookinger" er en logg over faktiske bookingforsøk (kundens egne,
  // admin sine manuelle, OG mislykkede/avlyste) – IKKE blokkeringer av banen,
  // som har sin egen dedikerte visning i kalenderen over. API-et
  // (app/api/admin/bookings/route.ts) sorterer allerede etter når bookingen
  // ble OPPRETTET (nyest øverst), så det holder å filtrere bort "block" her.
  const visibleBookings = historyBookings.filter((b) => b.kind !== "block");

  return (
    <>
      <AdminNav active="oversikt" />
      <main className={styles.page}>
        <div className={styles.tabPanel}>
          <h1 className={styles.title}>Bookinger</h1>
          {user && <p className={styles.subtitle}>Innlogget som {user.name}</p>}

          <RecurringCutoffReminder cutoffDate={recurringCutoff} />

          {!loading && !error && (
            <BookingsInsights
              bookings={bookings}
              historyBookings={historyBookings}
              onChanged={loadBookings}
              onCancel={handleCancel}
              hoursContext={hoursContext}
            />
          )}

          <div className={styles.filterRow} style={{ flexWrap: "wrap", marginBottom: 4 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <label htmlFor="history-from-date" style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
                Historikk fra
              </label>
              <input
                id="history-from-date"
                type="date"
                value={historyFromDate}
                onChange={(e) => setHistoryFromDate(e.target.value)}
                style={{ width: "auto" }}
              />
              <label htmlFor="history-to-date" style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
                til
              </label>
              <input
                id="history-to-date"
                type="date"
                value={historyToDate}
                onChange={(e) => setHistoryToDate(e.target.value)}
                style={{ width: "auto" }}
              />
              {(historyFromDate || historyToDate) && (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => {
                    setHistoryFromDate("");
                    setHistoryToDate("");
                  }}
                >
                  Alle datoer
                </button>
              )}
            </div>
            <p className={styles.bookingMeta} style={{ margin: 0 }}>
              Styrer «Mest aktive bookere» og «Siste bookinger» under – uten noen datoer valgt vises all historikk.
            </p>
          </div>

          <div className={styles.threeColRow}>
            <div className={styles.card}>
              <Leaderboard bookings={historyBookings} />
            </div>

            <div className={styles.card}>
              <div className={styles.filterRow}>
                <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Siste bookinger</h2>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => loadHistoryBookings(historyFromDate, historyToDate)}
                >
                  Oppdater
                </button>
              </div>
              <p className={styles.bookingMeta} style={{ marginTop: 4 }}>
                Alle bookingforsøk, nyeste øverst – også avlyste, utløpte og de admin har registrert manuelt.
              </p>

              {historyLoading && <p>Laster …</p>}
              {historyError && <p className={styles.error}>{historyError}</p>}

              {!historyLoading && visibleBookings.length === 0 && <p>Ingen bookinger å vise.</p>}

              <div className={`${styles.bookingList} ${styles.recentBookingsScroll}`}>
                {visibleBookings.map((booking) => {
                  const label = `${booking.customerName} – ${booking.slots.length > 1 ? `${booking.slots.length} økter` : formatSlot(booking.slots[0])}`;
                  const whenPlayed =
                    booking.slots.length > 1
                      ? `${booking.slots.length} økter, første ${formatSlotCompact(booking.slots[0])}`
                      : formatSlotCompact(booking.slots[0]);
                  const badge = statusBadge(booking);

                  return (
                    <div key={booking.id} className={styles.bookingRow}>
                      {(booking.status === "pending" || booking.status === "confirmed") && (
                        <button
                          type="button"
                          className={`${styles.dangerButton} ${styles.bookingRowCancel}`}
                          disabled={cancellingId === booking.id}
                          onClick={() => handleCancel(booking.id, label)}
                        >
                          {cancellingId === booking.id ? "Avlyser …" : "Avlys"}
                        </button>
                      )}

                      <div className={styles.bookingRowLine1}>
                        <strong>{booking.customerName}</strong> – {whenPlayed}
                      </div>

                      <div className={styles.bookingRowLine2}>
                        <span className={`${styles.badge} ${styles[badge.className]}`}>{badge.label}</span>
                        {booking.kind === "recurring" && (
                          <span className={`${styles.badge} ${styles.badgeBlock}`}>Gjentakende ({booking.slots.length})</span>
                        )}
                        <span>
                          {paymentLabel(booking)} &middot; booket {formatOslo(booking.createdAt, "d. MMM yyyy 'kl.' HH:mm")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
