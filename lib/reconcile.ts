import "server-only";
import { getRepository } from "@/lib/db";
import { getPaymentProviderImpl } from "@/lib/payments";
import { sendBookingReceiptEmail } from "@/lib/email/bookingReceipt";
import { sendKlippekortReceiptEmail, sendKlippekortCardEmail } from "@/lib/email/klippekortEmails";
import type { BookingGroupWithSlots, Klippekort } from "@/lib/db/types";

/**
 * Henter den kanoniske betalingsstatusen for en booking og oppdaterer
 * databasen deretter. Brukt av:
 * - webhooken fra Vipps (ekte modus)
 * - bekreftelsessiden når den poller status (begge moduser – i mock-modus
 *   er dette en rask, lokal sjekk siden /api/squash/mock-payment/complete
 *   allerede har satt riktig status)
 */
export async function reconcileBooking(reference: string): Promise<BookingGroupWithSlots | null> {
  const repo = await getRepository();
  const group = await repo.getGroupByReference(reference);
  if (!group) return null;

  // Allerede ferdig behandlet – ingenting å gjøre. Dette er også det som
  // demper hvor ofte vi faktisk kaller ut til Vipps når siden poller oss.
  if (group.status !== "pending") return group;

  const provider = await getPaymentProviderImpl();
  const outcome = await provider.reconcilePendingPayment({
    reference,
    amountOre: group.totalAmountOre,
  });

  if (outcome === "pending") return group;

  const updated = await repo.updateGroupStatus(reference, outcome, "pending");

  // Sendes KUN akkurat her, i det øyeblikket statusen faktisk går fra
  // "pending" til "confirmed" (updateGroupStatus er betinget – treffer IKKE
  // om noen andre allerede rakk å endre statusen i mellomtiden) – garanterer
  // at kvitteringen aldri sendes mer enn én gang, uansett hvor mange ganger
  // webhooken/pollingen kaller denne funksjonen. I mock-modus skjer den
  // tilsvarende overgangen i stedet i
  // app/api/squash/mock-payment/complete/route.ts, som sender e-posten selv
  // på nøyaktig samme måte.
  if (updated && updated.status === "confirmed") {
    await sendBookingReceiptEmail(updated).catch((err) =>
      console.error("[reconcile] klarte ikke sende bookingkvittering:", err)
    );
  }

  return updated ?? group;
}

/**
 * Samme mønster som reconcileBooking over, bare for et klippekort-kjøp (se
 * app/api/klippekort/purchase/route.ts) i stedet for en vanlig booking –
 * delt referanse-rom, men en helt egen tabell/status. Sender BEGGE
 * klippekort-e-postene (kvittering + selve kortet med PDF) akkurat én gang,
 * i samme øyeblikk som statusen faktisk går fra "pending" til "confirmed".
 */
export async function reconcileKlippekortPurchase(reference: string): Promise<Klippekort | null> {
  const repo = await getRepository();
  const klippekort = await repo.getKlippekortByReference(reference);
  if (!klippekort) return null;

  if (klippekort.status !== "pending") return klippekort;

  const provider = await getPaymentProviderImpl();
  const outcome = await provider.reconcilePendingPayment({
    reference,
    amountOre: klippekort.priceOre,
  });

  if (outcome === "pending") return klippekort;

  const updated = await repo.updateKlippekortStatus(reference, outcome, "pending");

  if (updated && updated.status === "confirmed") {
    await sendKlippekortReceiptEmail(updated).catch((err) =>
      console.error("[reconcile] klarte ikke sende klippekort-kvittering:", err)
    );
    await sendKlippekortCardEmail(updated).catch((err) =>
      console.error("[reconcile] klarte ikke sende klippekort-epost:", err)
    );
  }

  return updated ?? klippekort;
}
