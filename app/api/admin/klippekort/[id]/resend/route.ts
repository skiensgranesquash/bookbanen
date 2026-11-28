import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { sendKlippekortReceiptEmail, sendKlippekortCardEmail } from "@/lib/email/klippekortEmails";
import { logAdminActivity } from "@/lib/auth/activityLog";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/klippekort/:id/resend
 *
 * Sender kvitterings- og kode-e-postene på nytt for et ALLEREDE BEKREFTET
 * klippekort-kjøp - nøyaktig samme innhold/PDF som ved selve kjøpet (se
 * lib/reconcile.ts sin reconcileKlippekortPurchase, som sender dem FØRSTE
 * gang). Brukt fra "Solgte klippekort"-fanen (se
 * app/admin/koder/solgte-klippekort/SoldKlippekortManager.tsx) når en kunde
 * sier de ikke har fått e-posten, eller har rotet bort koden.
 *
 * I MOTSETNING TIL normal sending (som aldri skal stoppe et kjøp/en booking,
 * se kommentaren i lib/email/mailjet.ts) rapporterer denne ruten EKTE
 * suksess/feil tilbake til admin, siden dette er en bevisst, manuell handling
 * admin forventer et ærlig svar på - se saken der Mailjet-nøklene manglet i
 * produksjon, der nettopp stille feiling var problemet.
 *
 * IKKE i noen av BOOKINGS_ONLY_ALLOWED_*-listene i middleware.ts, så en
 * begrenset ("bookings_only") administrator nektes automatisk - akkurat som
 * resten av Koder-fanen.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepository();

  const card = await repo.getKlippekortByReference(id);
  if (!card) {
    return NextResponse.json({ ok: false, error: "Fant ingen klippekort med denne iden." }, { status: 404 });
  }
  if (card.status !== "confirmed") {
    return NextResponse.json(
      { ok: false, error: "Kan bare ettersende e-post for bekreftede (betalte) klippekort." },
      { status: 400 }
    );
  }

  const receiptResult = await sendKlippekortReceiptEmail(card);
  const cardResult = await sendKlippekortCardEmail(card);

  if (!receiptResult.ok || !cardResult.ok) {
    const failures = [!receiptResult.ok ? receiptResult.message : null, !cardResult.ok ? cardResult.message : null]
      .filter(Boolean)
      .join(" / ");
    return NextResponse.json({ ok: false, error: `Sendingen feilet: ${failures}` }, { status: 502 });
  }

  await logAdminActivity(
    request,
    "klippekort_email_resent",
    `Sendte kvittering og kode på nytt for klippekort ${card.code} (${card.buyerName}, ${card.buyerEmail})`,
    { targetId: card.id }
  );

  return NextResponse.json({ ok: true });
}
