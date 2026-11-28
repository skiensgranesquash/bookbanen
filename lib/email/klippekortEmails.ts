import "server-only";
import { sendEmail } from "./mailjet";
import type { SendEmailResult } from "./mailjet";
import { generateKlippekortPdf } from "@/lib/pdf/klippekortPdf";
import { CLUB_NAME, VENUE_NAME } from "@/lib/config";
import type { Klippekort } from "@/lib/db/types";

function formatKr(ore: number): string {
  return (ore / 100).toLocaleString("nb-NO", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/**
 * Sendes til kjøperen RETT ETTER bekreftet betaling – viser pris, pakke og
 * periodenavn, og forklarer at selve klippekortet (koden + PDF-en) kommer i
 * en EGEN e-post rett etter denne. Viser ALDRI klippekortkoden selv (den
 * ligger kun i klippekort-mailen, se sendKlippekortCardEmail under).
 */
export async function sendKlippekortReceiptEmail(klippekort: Klippekort): Promise<SendEmailResult> {
  const subject = `Kvittering – klippekort, ${CLUB_NAME}`;
  const text = [
    `Hei ${klippekort.buyerName},`,
    "",
    "Takk for kjøpet! Her er kvitteringen din:",
    "",
    `Periode: ${klippekort.batchName}`,
    `Antall klipp: ${klippekort.quantity}`,
    `Pris: kr ${formatKr(klippekort.priceOre)}`,
    "",
    "Selve klippekortet (med koden du/mottakeren skal bruke) kommer i en egen e-post rett etter denne, med kortet vedlagt som PDF for utskrift.",
    "",
    "Klippekortet kan deles fritt med andre – alle som har koden kan bruke klipp fra det.",
    "",
    `${CLUB_NAME} – ${VENUE_NAME}`,
  ].join("\n");

  const html = `
    <p>Hei ${klippekort.buyerName},</p>
    <p>Takk for kjøpet! Her er kvitteringen din:</p>
    <table cellpadding="4" style="border-collapse:collapse">
      <tr><td><strong>Periode</strong></td><td>${klippekort.batchName}</td></tr>
      <tr><td><strong>Antall klipp</strong></td><td>${klippekort.quantity}</td></tr>
      <tr><td><strong>Pris</strong></td><td>kr ${formatKr(klippekort.priceOre)}</td></tr>
    </table>
    <p>Selve klippekortet (med koden du/mottakeren skal bruke) kommer i en egen e-post rett etter denne, med kortet vedlagt som PDF for utskrift.</p>
    <p>Klippekortet kan deles fritt med andre – alle som har koden kan bruke klipp fra det.</p>
    <p>${CLUB_NAME} – ${VENUE_NAME}</p>
  `;

  return sendEmail({ to: klippekort.buyerEmail, toName: klippekort.buyerName, subject, textBody: text, htmlBody: html });
}

/**
 * Sendes RETT ETTER kvitteringsmailen over – inneholder selve koden og
 * klippekortet vedlagt som PDF (se lib/pdf/klippekortPdf.ts). Viser ALDRI
 * prisen (den ligger kun i kvitteringen).
 */
export async function sendKlippekortCardEmail(klippekort: Klippekort): Promise<SendEmailResult> {
  const subject = `Klippekortet ditt – ${klippekort.batchName}`;
  const codeDisplay = klippekort.code.toUpperCase().split("-").join(" · ");

  const text = [
    `Hei ${klippekort.buyerName},`,
    "",
    `Her er klippekortet ditt – ${klippekort.quantity} klipp, gyldig fra ${klippekort.validFrom} til ${klippekort.validTo}.`,
    "",
    `Kode: ${codeDisplay}`,
    "",
    "Slik bruker du det:",
    "1. Gå til bookbanen.no og velg ønsket tid.",
    "2. Kryss av for \"Bruk klippekort\" og skriv inn koden.",
    "3. Bookingen bekreftes med én gang – ingen betaling trengs.",
    "",
    "Klippekortet kan deles fritt – alle som har koden kan bruke klipp fra det. Kortet er også vedlagt som PDF, klar for utskrift.",
    "",
    `${CLUB_NAME} – ${VENUE_NAME}`,
  ].join("\n");

  const html = `
    <p>Hei ${klippekort.buyerName},</p>
    <p>Her er klippekortet ditt – <strong>${klippekort.quantity} klipp</strong>, gyldig fra ${klippekort.validFrom} til ${klippekort.validTo}.</p>
    <p style="font-size:1.3em; letter-spacing:1px;"><strong>${codeDisplay}</strong></p>
    <p>Slik bruker du det:</p>
    <ol>
      <li>Gå til bookbanen.no og velg ønsket tid.</li>
      <li>Kryss av for "Bruk klippekort" og skriv inn koden.</li>
      <li>Bookingen bekreftes med én gang – ingen betaling trengs.</li>
    </ol>
    <p>Klippekortet kan deles fritt – alle som har koden kan bruke klipp fra det. Kortet er også vedlagt som PDF, klar for utskrift.</p>
    <p>${CLUB_NAME} – ${VENUE_NAME}</p>
  `;

  try {
    const pdfBytes = await generateKlippekortPdf(klippekort);
    const base64 = Buffer.from(pdfBytes).toString("base64");
    return sendEmail({
      to: klippekort.buyerEmail,
      toName: klippekort.buyerName,
      subject,
      textBody: text,
      htmlBody: html,
      attachments: [{ ContentType: "application/pdf", Filename: "klippekort.pdf", Base64Content: base64 }],
    });
  } catch (err) {
    console.error("[email] klarte ikke generere/sende klippekort-PDF, sender uten vedlegg:", err);
    return sendEmail({ to: klippekort.buyerEmail, toName: klippekort.buyerName, subject, textBody: text, htmlBody: html });
  }
}

/**
 * 30-dagers-påminnelse (se app/api/squash/cron-expire/route.ts) – sendes én
 * gang per klippekort, rett før gyldighetsperioden går ut, hvis det
 * fortsatt har klipp igjen.
 */
export async function sendKlippekortReminderEmail(klippekort: Klippekort): Promise<void> {
  const subject = `Klippekortet ditt utløper snart – ${klippekort.batchName}`;
  const text = [
    `Hei ${klippekort.buyerName},`,
    "",
    `Klippekortet ditt (${klippekort.batchName}) har ${klippekort.remainingKlipp} klipp igjen, og er gyldig til ${klippekort.validTo}.`,
    "Etter den datoen forsvinner klippene som ikke er brukt.",
    "",
    `${CLUB_NAME} – ${VENUE_NAME}`,
  ].join("\n");

  const html = `
    <p>Hei ${klippekort.buyerName},</p>
    <p>Klippekortet ditt (${klippekort.batchName}) har <strong>${klippekort.remainingKlipp} klipp</strong> igjen, og er gyldig til <strong>${klippekort.validTo}</strong>.</p>
    <p>Etter den datoen forsvinner klippene som ikke er brukt.</p>
    <p>${CLUB_NAME} – ${VENUE_NAME}</p>
  `;

  await sendEmail({ to: klippekort.buyerEmail, toName: klippekort.buyerName, subject, textBody: text, htmlBody: html });
}
