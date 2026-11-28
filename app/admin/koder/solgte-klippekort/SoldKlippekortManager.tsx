"use client";

import { useEffect, useState } from "react";
import styles from "../../admin.module.css";
import { formatOslo } from "@/lib/formatting";
import AdminNav from "../../AdminNav";
import KoderTabs from "../KoderTabs";

type KlippekortStatus = "pending" | "confirmed" | "cancelled" | "expired";

const STATUS_LABEL: Record<KlippekortStatus, string> = {
  pending: "Venter på betaling",
  confirmed: "Bekreftet",
  cancelled: "Avbrutt",
  expired: "Utløpt",
};

interface KlippekortRow {
  id: string;
  status: KlippekortStatus;
  batchName: string;
  quantity: number;
  remainingKlipp: number;
  priceOre: number;
  code: string;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  validFrom: string;
  validTo: string;
  createdAt: string;
}

interface DetailBooking {
  id: string;
  status: string;
  createdAt: string;
  slots: Array<{ startTime: string; endTime: string }>;
}

interface Detail {
  card: KlippekortRow & { personalMessage: string | null };
  bookings: DetailBooking[];
}

function formatKr(ore: number): string {
  return (ore / 100).toLocaleString("nb-NO", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/**
 * "Solgte klippekort" - underfane under Koder (se
 * app/admin/koder/KoderTabs.tsx), IKKE samme side som Klippekort-fanen
 * (KlippekortManager.tsx), som kun administrerer PERIODENE/pakkene admin kan
 * selge fra. Her ser admin i stedet ALLE faktisk solgte kort på tvers av
 * perioder - kjøper, gjenstående saldo, og (ved å klikke på et kort)
 * nøyaktig hvilke økter som er trukket fra det.
 */
export default function SoldKlippekortManager() {
  const [cards, setCards] = useState<KlippekortRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<KlippekortStatus | "">("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [resendingId, setResendingId] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<{ id: string; ok: boolean; text: string } | null>(null);

  async function load(searchValue: string, statusValue: KlippekortStatus | "") {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchValue.trim()) params.set("search", searchValue.trim());
      if (statusValue) params.set("status", statusValue);
      const res = await fetch(`/api/admin/klippekort?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Kunne ikke hente klippekort.");
      const data = (await res.json()) as { cards: KlippekortRow[] };
      setCards(data.cards);
    } catch {
      setError("Kunne ikke hente klippekort akkurat nå.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load("", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetch(`/api/admin/klippekort/${selectedId}`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Detail>) : null))
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  /**
   * Sender kvittering + kode på nytt for ETT klippekort - se
   * app/api/admin/klippekort/[id]/resend/route.ts. Kun ment for de
   * (sjeldne) tilfellene en kunde sier de ikke fikk e-posten, eller har
   * rotet bort koden - se saken med Anders der Mailjet-nøklene manglet i
   * produksjon.
   */
  async function handleResend(id: string) {
    setResendingId(id);
    setResendMessage(null);
    try {
      const res = await fetch(`/api/admin/klippekort/${id}/resend`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setResendMessage({ id, ok: false, text: data.error ?? "Kunne ikke sende e-post." });
        return;
      }
      setResendMessage({ id, ok: true, text: "Sendt på nytt." });
    } catch {
      setResendMessage({ id, ok: false, text: "Kunne ikke sende akkurat nå." });
    } finally {
      setResendingId(null);
    }
  }

  return (
    <>
      <AdminNav active="koder" />
      <main className={styles.page}>
        <div className={styles.tabPanel}>
          <KoderTabs active="solgte-klippekort" />
          <h1 className={styles.title}>Solgte klippekort</h1>
          <p className={styles.subtitle}>
            Alle klippekort som er kjøpt, uavhengig av hvilken periode de kommer fra – søk på kjøper eller kode, og
            klikk på et kort for å se nøyaktig hvilke økter som er trukket fra saldoen.
          </p>

          <div className={styles.card}>
            <form
              className={styles.filterRow}
              onSubmit={(e) => {
                e.preventDefault();
                load(search, status);
              }}
            >
              <input
                type="text"
                placeholder="Søk på navn, telefon, e-post eller kode"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ flex: 1, minWidth: 220 }}
              />
              <select
                value={status}
                onChange={(e) => {
                  const next = e.target.value as KlippekortStatus | "";
                  setStatus(next);
                  load(search, next);
                }}
              >
                <option value="">Alle statuser</option>
                <option value="confirmed">Bekreftet</option>
                <option value="pending">Venter på betaling</option>
                <option value="cancelled">Avbrutt</option>
                <option value="expired">Utløpt</option>
              </select>
              <button type="submit" className={styles.secondaryButton}>
                Søk
              </button>
            </form>

            {loading && <p>Laster …</p>}
            {error && <p className={styles.error}>{error}</p>}
            {!loading && cards.length === 0 && <p>Ingen klippekort funnet.</p>}

            {!loading && cards.length > 0 && (
              <div className={styles.userList}>
                {cards.map((c) => (
                  <div
                    key={c.id}
                    className={styles.userRow}
                    style={{ cursor: "pointer" }}
                    onClick={() => setSelectedId(c.id)}
                  >
                    <div>
                      <strong>{c.buyerName}</strong>
                      <div className={styles.bookingMeta}>
                        {c.buyerPhone} &middot; {c.buyerEmail}
                      </div>
                    </div>
                    <div className={styles.bookingMeta}>
                      {c.batchName} &middot; kode <strong>{c.code}</strong> &middot; {STATUS_LABEL[c.status]}
                    </div>
                    <div className={styles.bookingMeta}>
                      {c.remainingKlipp} av {c.quantity} klipp igjen &middot; {formatKr(c.priceOre)} kr &middot; gyldig{" "}
                      {formatOslo(c.validFrom, "d. MMM yyyy")}–{formatOslo(c.validTo, "d. MMM yyyy")}
                    </div>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        disabled={c.status !== "confirmed" || resendingId === c.id}
                        onClick={() => handleResend(c.id)}
                        title={
                          c.status !== "confirmed"
                            ? "Kan bare ettersendes for bekreftede (betalte) klippekort"
                            : undefined
                        }
                      >
                        {resendingId === c.id ? "Sender …" : "Send e-post på nytt"}
                      </button>
                      {resendMessage?.id === c.id && (
                        <span className={resendMessage.ok ? styles.bookingMeta : styles.error}>
                          {resendMessage.text}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedId && (
            <div className={styles.card}>
              <div className={styles.filterRow}>
                <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Brukshistorikk</h2>
                <button type="button" className={styles.secondaryButton} onClick={() => setSelectedId(null)}>
                  Lukk
                </button>
              </div>

              {detailLoading && <p>Laster …</p>}

              {!detailLoading && detail && (
                <>
                  <p className={styles.bookingMeta}>
                    {detail.card.buyerName} &middot; kode <strong>{detail.card.code}</strong> &middot;{" "}
                    {detail.card.remainingKlipp} av {detail.card.quantity} klipp igjen
                  </p>
                  {detail.card.personalMessage && (
                    <p className={styles.bookingMeta}>Personlig melding: «{detail.card.personalMessage}»</p>
                  )}

                  {detail.bookings.length === 0 && <p>Ingen økter brukt ennå.</p>}

                  {detail.bookings.length > 0 && (
                    <div className={styles.bookingList}>
                      {detail.bookings.map((b) => (
                        <div key={b.id} className={styles.bookingMeta}>
                          {b.slots.map((s) => formatOslo(s.startTime, "d. MMM yyyy HH:mm")).join(", ")} &middot;{" "}
                          {b.status === "confirmed" ? "Bekreftet" : b.status === "cancelled" ? "Avlyst" : b.status}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
