import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { CLUB_NAME, VENUE_NAME } from "@/lib/config";
import type { Klippekort } from "@/lib/db/types";

/**
 * Genererer selve klippekort-PDF-en som legges ved klippekort-e-posten (se
 * lib/email/klippekortEmails.ts), ment for utskrift. Viser BEVISST ALDRI
 * prisen (den står kun i den separate kvitteringsmailen) – kun antall
 * klipp, koden, gyldighetsperioden og en kort bruksanvisning.
 */
export async function generateKlippekortPdf(klippekort: Klippekort): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 595]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const { width } = page.getSize();
  const marginX = 40;
  let y = 540;

  function centerText(text: string, size: number, useFont = font, color = rgb(0.1, 0.1, 0.1)) {
    const textWidth = useFont.widthOfTextAtSize(text, size);
    page.drawText(text, { x: (width - textWidth) / 2, y, size, font: useFont, color });
  }

  centerText(CLUB_NAME, 14, fontBold, rgb(0.2, 0.2, 0.2));
  y -= 20;
  centerText(VENUE_NAME, 10, font, rgb(0.4, 0.4, 0.4));
  y -= 50;

  centerText("KLIPPEKORT", 26, fontBold);
  y -= 34;
  centerText(klippekort.batchName, 13, font, rgb(0.35, 0.35, 0.35));
  y -= 60;

  centerText(`${klippekort.quantity} KLIPP`, 22, fontBold, rgb(0.1, 0.35, 0.65));
  y -= 70;

  const codeDisplay = klippekort.code.toUpperCase().split("-").join("  ·  ");
  centerText(codeDisplay, 20, fontBold);
  y -= 50;

  centerText(`Gyldig fra ${klippekort.validFrom} til ${klippekort.validTo}`, 11, font, rgb(0.3, 0.3, 0.3));
  y -= 50;

  const instructions = [
    "1. Gå til bookbanen.no og velg ønsket tid.",
    "2. Kryss av for \"Bruk klippekort\" og skriv inn koden over.",
    "3. Bookingen bekreftes med én gang – ingen betaling trengs.",
  ];
  for (const line of instructions) {
    page.drawText(line, { x: marginX, y, size: 11, font, color: rgb(0.15, 0.15, 0.15) });
    y -= 20;
  }

  y -= 20;
  const footnote =
    "Dette klippekortet kan deles fritt – alle som har koden kan bruke klipp fra det, helt til klippene er brukt opp eller gyldighetsperioden er ute.";
  const words = footnote.split(" ");
  let line = "";
  const maxWidth = width - marginX * 2;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, 9) > maxWidth) {
      page.drawText(line, { x: marginX, y, size: 9, font, color: rgb(0.45, 0.45, 0.45) });
      y -= 14;
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) {
    page.drawText(line, { x: marginX, y, size: 9, font, color: rgb(0.45, 0.45, 0.45) });
  }

  return doc.save();
}
