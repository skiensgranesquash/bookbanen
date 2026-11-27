"use client";

import { useEffect, useState } from "react";
import styles from "../booking.module.css";
import { formatOslo, formatPriceOre } from "@/lib/formatting";

interface KlippekortPackageDto {
  id: string;
  quantity: number;
  priceOre: number;
}

interface KlippekortBatchDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  packages: KlippekortPackageDto[];
}

/**
 * Kjøpsflyt for klippekort: velg periode+pakke (knapper i samme stil som
 * varighetsvelgeren i BookingCalendar.tsx), fyll inn kjøper-info, betal med
 * Vipps. Selve klippekortet (kode + PDF) sendes IKKE her – det skjer i en
 * egen e-post først når betalingen er bekreftet (se
 * lib/email/klippekortEmails.ts og lib/reconcile.ts).
 */
export default function KlippekortPurchase() {
  const [batches, setBatches] = useState<KlippekortBatchDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);

  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [personalMessage, setPersonalMessage] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/squash/klippekort-batches")
      .then((res) => res.json() as Promise<{ batches?: KlippekortBatchDto[]; error?: string }>)
      .then((data) => {
        if (data.error) {
          setLoadError(data.error);
          return;
        }
        setBatches(data.batches ?? []);
      })
      .catch(() => setLoadError("Kunne ikke hente tilgjengelige klippekort akkurat nå."));
  }, []);

  const selectedBatch = batches?.find((b) => b.id === selectedBatchId) ?? null;
  const selectedPackage = selectedBatch?.packages.find((p) => p.id === selectedPackageId) ?? null;

  function selectPackage(batchId: string, packageId: string) {
    setSelectedBatchId(batchId);
    setSelectedPackageId(packageId);
    setErrorMessage(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBatch || !selectedPackage) return;

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/klippekort/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: selectedBatch.id,
          packageId: selectedPackage.id,
          buyerName,
          buyerPhone,
          buyerEmail,
          personalMessage,
        }),
      });
      const data = (await res.json()) as { redirectUrl?: string; error?: string };

      if (!res.ok || !data.redirectUrl) {
        setErrorMessage(data.error ?? "Noe gikk galt. Prøv igjen.");
        setSubmitting(false);
        return;
      }

      window.location.href = data.redirectUrl;
    } catch {
      setErrorMessage("Kunne ikke starte betaling. Sjekk internettforbindelsen og prøv igjen.");
      setSubmitting(false);
    }
  }

  if (loadError) {
    return (
      <div className={styles.card}>
        <p className={styles.error}>{loadError}</p>
      </div>
    );
  }

  if (!batches) {
    return <div className={styles.card}>Laster …</div>;
  }

  if (batches.length === 0) {
    return (
      <div className={styles.card}>
        <p>Det er ingen klippekort til salgs akkurat nå. Sjekk igjen senere.</p>
      </div>
    );
  }

  return (
    <div className={styles.card}>
      {batches.map((batch) => (
        <div key={batch.id} style={{ marginBottom: 20 }}>
          <p className={styles.durationPickerLabel}>
            {batch.name}
            <span className={styles.subtitleText}>
              {" "}
              – gyldig til {formatOslo(batch.endDate, "d. MMM yyyy")}
            </span>
          </p>
          <div className={styles.durationPickerOptions}>
            {batch.packages.map((pkg) => (
              <button
                key={pkg.id}
                type="button"
                className={styles.durationOption}
                style={
                  selectedPackageId === pkg.id
                    ? { borderColor: "var(--brand-dark)", background: "#eef4ff" }
                    : undefined
                }
                onClick={() => selectPackage(batch.id, pkg.id)}
              >
                <span className={styles.durationOptionLabel}>{pkg.quantity} kamper</span>
                <span className={styles.durationOptionPrice}>{formatPriceOre(pkg.priceOre)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}

      {selectedBatch && selectedPackage && (
        <form onSubmit={handleSubmit} className={styles.form}>
          <p className={styles.subtitleText}>
            Valgt: {selectedPackage.quantity} kamper ({formatPriceOre(selectedPackage.priceOre)}) fra{" "}
            {selectedBatch.name}.
          </p>

          <div className={styles.formRow}>
            <label htmlFor="klippekort-buyer-name">Ditt navn</label>
            <input
              id="klippekort-buyer-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              autoComplete="name"
            />
          </div>

          <div className={styles.formRow}>
            <label htmlFor="klippekort-buyer-phone">Mobilnummer (Vipps)</label>
            <input
              id="klippekort-buyer-phone"
              type="tel"
              required
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              autoComplete="tel"
            />
          </div>

          <div className={styles.formRow}>
            <label htmlFor="klippekort-buyer-email">E-postadresse</label>
            <input
              id="klippekort-buyer-email"
              type="email"
              required
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              autoComplete="email"
            />
            <p className={styles.subtitleText}>
              Kvittering sendes hit med en gang, selve klippekortet (kode + PDF) i en egen e-post når betalingen er
              bekreftet.
            </p>
          </div>

          <div className={styles.formRow}>
            <label htmlFor="klippekort-personal-message">Personlig melding (valgfritt)</label>
            <input
              id="klippekort-personal-message"
              type="text"
              maxLength={200}
              value={personalMessage}
              onChange={(e) => setPersonalMessage(e.target.value)}
              placeholder="F.eks. en hilsen hvis dette er en gave"
            />
          </div>

          {errorMessage && <p className={styles.error}>{errorMessage}</p>}

          <button type="submit" className={styles.submitButton} disabled={submitting}>
            {submitting ? "Starter Vipps …" : `Betal ${formatPriceOre(selectedPackage.priceOre)} med Vipps`}
          </button>
        </form>
      )}
    </div>
  );
}
