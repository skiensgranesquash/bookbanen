import "server-only";
import { sendEmail } from "./mailjet";
import { CLUB_NAME, VENUE_NAME } from "@/lib/config";
import { formatOslo } from "@/lib/formatting";
import type { BookingGroupWithSlots } from "@/lib/db/types";

function formatKr(ore: number): string {
  return (ore / 100).toLocaleString("nb-NO", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/**
 * Kvittering på e-post for en VANLIG booking (ikke klippekort) – kunden ber
 * om dette med en avkrysningsboks i bookingskjemaet (se
 * app/BookingCalendar.tsx), og oppgir da en e-postadresse (lagret som
 * receiptEmail på selve BookingGroup, se lib/db/types.ts). Siden en
 * gjentakende booking er ÉN BookingGroup med én slot PER uke (se
 * filkommentaren i lib/db/types.ts), holder det å sende DENNE ene e-posten
 * PER gruppe for at en gjentakende rekke skal få nøyaktig én samlekvittering
 * i stedet for én per uke.
 */
export async function sendBookingReceiptEmail(group: BookingGroupWithSlots): Promise<void> {
  if (!group.receiptEmail) return;

  const sortedSlots = [...group.slots].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const slotLines = sortedSlots.map((s) => formatOslo(s.startTime, "EEEE d. MMM yyyy 'kl.' HH:mm"));

  const subject =
    group.kind === "recurring" ? `Kvittering – squashbooking (${sortedSlots.length} uker)` : "Kvittering – squashbooking";

  const text = [
    `Hei ${group.customerName},`,
    "",
    "Her er kvitteringen for bookingen din:",
    "",
    ...slotLines,
    "",
    `Totalt: kr ${formatKr(group.totalAmountOre)}`,
    "",
    `${CLUB_NAME} – ${VENUE_NAME}`,
  ].join("\n");

  const html = `
    <p>Hei ${group.customerName},</p>
    <p>Her er kvitteringen for bookingen din:</p>
    <ul>${slotLines.map((l) => `<li>${l}</li>`).join("")}</ul>
    <p><strong>Totalt: kr ${formatKr(group.totalAmountOre)}</strong></p>
    <p>${CLUB_NAME} – ${VENUE_NAME}</p>
  `;

  await sendEmail({ to: group.receiptEmail, toName: group.customerName, subject, textBody: text, htmlBody: html });
}
