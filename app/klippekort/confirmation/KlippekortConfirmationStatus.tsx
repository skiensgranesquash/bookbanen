"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import styles from "../../booking.module.css";
import { formatPriceOre } from "@/lib/formatting";

type Status = "loading" | "pending" | "confirmed" | "cancelled" | "expired" | "not_found" | "error";

interface StatusResponse {
  status?: "pending" | "confirmed" | "cancelled" | "expired";
  totalAmountOre?: number;
  error?: string;
}

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 60_000;

/**
 * Samme polling-mønster som app/confirmation/ConfirmationStatus.tsx, men for
 * et klippekort-kjøp – viser bevisst INGEN kode/detaljer her (de kommer i en
 * egen e-post, se lib/email/klippekortEmails.ts), kun en enkel
 * "sjekk e-posten din"-melding.
 */
export default function KlippekortConfirmationStatus() {
  const searchParams = useSearchParams();
  const reference = searchParams.get("ref");

  const [status, setStatus] = useState<Status>("loading");
  const [totalAmountOre, setTotalAmountOre] = useState(0);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    if (!reference) {
      setStatus("not_found");
      return;
    }

    let cancelled = false;
    startedAtRef.current = Date.now();

    async function poll() {
      try {
        const res = await fetch(`/api/klippekort/purchase/${reference}`, { cache: "no-store" });
        const data = (await res.json()) as StatusResponse;

        if (cancelled) return;

        if (!res.ok || !data.status) {
          setStatus("not_found");
          return;
        }

        setStatus(data.status);
        if (typeof data.totalAmountOre === "number") setTotalAmountOre(data.totalAmountOre);

        if (data.status === "pending" && Date.now() - startedAtRef.current < POLL_TIMEOUT_MS) {
          setTimeout(poll, POLL_INTERVAL_MS);
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    }

    poll();
    return () => {
      cancelled = true;
    };
  }, [reference]);

  return (
    <div className={`${styles.card} ${styles.status}`}>
      {status === "loading" && (
        <>
          <div className={styles.statusIcon}>⏳</div>
          <p>Henter status …</p>
        </>
      )}

      {status === "pending" && (
        <>
          <div className={styles.statusIcon}>⏳</div>
          <p>Venter på bekreftelse fra Vipps …</p>
          <p className={styles.subtitleText}>Dette tar vanligvis bare noen sekunder. Ikke lukk siden.</p>
        </>
      )}

      {status === "confirmed" && (
        <>
          <div className={styles.statusIcon}>✅</div>
          <p>
            <strong>Takk for kjøpet!</strong>
          </p>
          <p>
            Du får to e-poster: én kvittering med en gang, og én med selve klippekortet (kode og PDF) – sjekk
            innboksen din (og evt. søppelpost).
          </p>
          {totalAmountOre > 0 && <p className={styles.subtitleText}>Betalt: {formatPriceOre(totalAmountOre)}</p>}
        </>
      )}

      {(status === "cancelled" || status === "expired") && (
        <>
          <div className={styles.statusIcon}>❌</div>
          <p>Betalingen ble ikke gjennomført, så klippekortet er ikke kjøpt.</p>
          <p>Du kan gå tilbake og prøve på nytt.</p>
        </>
      )}

      {status === "not_found" && (
        <>
          <div className={styles.statusIcon}>❓</div>
          <p>Fant ingen kjøp å vise. Sjekk lenken, eller gå tilbake og prøv igjen.</p>
        </>
      )}

      {status === "error" && (
        <>
          <div className={styles.statusIcon}>⚠️</div>
          <p>Klarte ikke å hente status akkurat nå. Prøv å laste siden på nytt.</p>
        </>
      )}

      {status !== "loading" && status !== "pending" && (
        <div className={styles.statusActions}>
          <a href="/klippekort" className={styles.secondaryButton}>
            {status === "confirmed" ? "Kjøp et til" : "Tilbake"}
          </a>
        </div>
      )}
    </div>
  );
}
