import { NextRequest, NextResponse } from "next/server";
import { getActivePaymentProvider } from "@/lib/settings/vippsSettings";
import { getRepository } from "@/lib/db";
import { sendBookingReceiptEmail } from "@/lib/email/bookingReceipt";
import { sendKlippekortReceiptEmail, sendKlippekortCardEmail } from "@/lib/email/klippekortEmails";

export const dynamic = "force-dynamic";

interface CompleteBody {
  reference?: string;
  outcome?: "approved" | "aborted";
}

/**
 * POST /api/squash/mock-payment/complete
 *
 * Kun tilgjengelig når betalingsleverandøren er "mock" (lokal testing).
 * Simulerer det en ekte Vipps-webhook ellers ville gjort: setter bookingen
 * ELLER klippekort-kjøpet (begge bruker samme generiske mock-betalingsside,
 * se lib/payments/mock.ts) til "confirmed"/"cancelled" med én gang brukeren
 * klikker i den simulerte Vipps-siden (se app/mock-vipps).
 *
 * Denne ruten ville vært et alvorlig sikkerhetshull i ekte drift (hvem som
 * helst kunne "bekreftet" en booking/et kjøp uten å betale) – derfor 403
 * hvis mock ikke er den aktive leverandøren.
 */
export async function POST(request: NextRequest) {
  if ((await getActivePaymentProvider()) !== "mock") {
    return NextResponse.json({ error: "Kun tilgjengelig i lokal testmodus (Vipps er aktivert)." }, { status: 403 });
  }

  let body: CompleteBody;
  try {
    body = (await request.json()) as CompleteBody;
  } catch {
    return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 });
  }

  if (!body.reference || (body.outcome !== "approved" && body.outcome !== "aborted")) {
    return NextResponse.json({ error: "Mangler reference/outcome." }, { status: 400 });
  }

  const repo = await getRepository();
  const nextStatus = body.outcome === "approved" ? "confirmed" : "cancelled";

  const group = await repo.getGroupByReference(body.reference);
  if (group) {
    if (group.status !== "pending") {
      // Allerede avgjort (f.eks. dobbeltklikk) – bare fortell hva den ble.
      return NextResponse.json({ status: group.status });
    }

    const updated = await repo.updateGroupStatus(body.reference, nextStatus, "pending");
    if (updated && updated.status === "confirmed") {
      await sendBookingReceiptEmail(updated).catch((err) =>
        console.error("[mock-payment] klarte ikke sende bookingkvittering:", err)
      );
    }
    return NextResponse.json({ status: updated?.status ?? nextStatus });
  }

  // Ikke en booking – prøv et klippekort-kjøp (samme referanse-rom, se
  // app/api/klippekort/purchase/route.ts).
  const klippekort = await repo.getKlippekortByReference(body.reference);
  if (!klippekort) {
    return NextResponse.json(
      { error: "Fant ingen booking eller klippekort-kjøp med denne referansen." },
      { status: 404 }
    );
  }

  if (klippekort.status !== "pending") {
    return NextResponse.json({ status: klippekort.status });
  }

  const updatedKlippekort = await repo.updateKlippekortStatus(body.reference, nextStatus, "pending");
  if (updatedKlippekort && updatedKlippekort.status === "confirmed") {
    await sendKlippekortReceiptEmail(updatedKlippekort).catch((err) =>
      console.error("[mock-payment] klarte ikke sende klippekort-kvittering:", err)
    );
    await sendKlippekortCardEmail(updatedKlippekort).catch((err) =>
      console.error("[mock-payment] klarte ikke sende klippekort-epost:", err)
    );
  }

  return NextResponse.json({ status: updatedKlippekort?.status ?? nextStatus });
}
