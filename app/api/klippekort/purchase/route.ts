import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { getPaymentProviderImpl } from "@/lib/payments";
import { normalizeNorwegianMobile } from "@/lib/phone";
import { generateKlippekortCode } from "@/lib/codeWords";
import { HOLD_MINUTES, VENUE_NAME } from "@/lib/config";
import { todayInClubTimeZone } from "@/lib/slots";

export const dynamic = "force-dynamic";

interface PurchaseBody {
  batchId?: string;
  packageId?: string;
  buyerName?: string;
  buyerPhone?: string;
  buyerEmail?: string;
  personalMessage?: string;
}

/**
 * POST /api/klippekort/purchase
 *
 * Oppretter et midlertidig "hold" (samme HOLD_MINUTES-mønster som en vanlig
 * booking, se lib/config.ts) og starter én betaling for klippekortet. Selve
 * klippekortet (kode + PDF) sendes IKKE her – det skjer først når
 * betalingen er bekreftet (se lib/reconcile.ts sin
 * reconcileKlippekortPurchase, og fallback-håndteringen i
 * app/api/squash/mock-payment/complete/route.ts og
 * app/api/squash/vipps-webhook/route.ts).
 */
export async function POST(request: NextRequest) {
  let body: PurchaseBody;
  try {
    body = (await request.json()) as PurchaseBody;
  } catch {
    return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 });
  }

  const buyerName = body.buyerName?.trim() ?? "";
  const buyerPhone = normalizeNorwegianMobile(body.buyerPhone ?? "");
  const buyerEmail = body.buyerEmail?.trim() ?? "";
  const personalMessage = body.personalMessage?.trim() || null;

  if (buyerName.length < 2 || buyerName.length > 100) {
    return NextResponse.json({ error: "Navn må være mellom 2 og 100 tegn." }, { status: 400 });
  }
  if (!buyerPhone) {
    return NextResponse.json(
      { error: "Ugyldig mobilnummer. Bruk et norsk mobilnummer, f.eks. 91234567." },
      { status: 400 }
    );
  }
  if (!buyerEmail || !buyerEmail.includes("@")) {
    return NextResponse.json({ error: "Ugyldig e-postadresse." }, { status: 400 });
  }
  if (!body.batchId || !body.packageId) {
    return NextResponse.json({ error: "Velg en periode og en pakke." }, { status: 400 });
  }

  const repo = await getRepository();
  const batches = await repo.listKlippekortBatches();
  const batch = batches.find((b) => b.id === body.batchId && b.active);
  if (!batch) {
    return NextResponse.json(
      { error: "Denne perioden er ikke tilgjengelig lenger. Last siden på nytt." },
      { status: 400 }
    );
  }
  const pkg = batch.packages.find((p) => p.id === body.packageId);
  if (!pkg) {
    return NextResponse.json({ error: "Denne pakken finnes ikke lenger. Last siden på nytt." }, { status: 400 });
  }

  const today = todayInClubTimeZone();
  if (batch.endDate < today) {
    return NextResponse.json({ error: "Denne perioden er utløpt." }, { status: 400 });
  }

  const klippekortId = randomUUID();
  const holdExpiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);

  // Koden må være unik blant BEKREFTEDE klippekort (se getKlippekortByCode)
  // – prøver noen ganger før vi gir opp, siden en kollisjon i praksis er
  // ekstremt sjelden med tre tilfeldige ord fra en pool på 36.
  let code = generateKlippekortCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await repo.getKlippekortByCode(code);
    if (!existing) break;
    code = generateKlippekortCode();
  }

  const klippekort = await repo.createKlippekortPurchase({
    id: klippekortId,
    batchId: batch.id,
    batchName: batch.name,
    quantity: pkg.quantity,
    priceOre: pkg.priceOre,
    code,
    buyerName,
    buyerPhone,
    buyerEmail,
    personalMessage,
    validFrom: batch.startDate,
    validTo: batch.endDate,
    holdExpiresAt: holdExpiresAt.toISOString(),
  });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    console.error("[klippekort/purchase] NEXT_PUBLIC_SITE_URL mangler.");
    await repo.updateKlippekortStatus(klippekortId, "cancelled", "pending");
    return NextResponse.json({ error: "Serverkonfigurasjonsfeil." }, { status: 500 });
  }

  try {
    const provider = await getPaymentProviderImpl();
    const payment = await provider.createPayment({
      reference: klippekortId,
      amountOre: klippekort.priceOre,
      phoneNumber: buyerPhone,
      description: `Klippekort (${pkg.quantity} kamper) – ${VENUE_NAME}`,
      returnUrl: `${siteUrl}/klippekort/confirmation?ref=${klippekortId}`,
    });

    return NextResponse.json({
      reference: klippekortId,
      redirectUrl: payment.redirectUrl,
      holdExpiresAt: holdExpiresAt.toISOString(),
    });
  } catch (err) {
    await repo.updateKlippekortStatus(klippekortId, "cancelled", "pending");
    console.error("[klippekort/purchase] feil ved oppstart av betaling:", err);
    return NextResponse.json({ error: "Kunne ikke starte betaling akkurat nå. Prøv igjen." }, { status: 502 });
  }
}
