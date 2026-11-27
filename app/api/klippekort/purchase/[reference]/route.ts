import { NextRequest, NextResponse } from "next/server";
import { reconcileKlippekortPurchase } from "@/lib/reconcile";

export const dynamic = "force-dynamic";

// NB: Next.js 15 gjorde `params` asynkron (en Promise) – se samme kommentar
// i app/api/squash/bookings/[reference]/route.ts.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ reference: string }> }) {
  try {
    const { reference } = await params;
    const klippekort = await reconcileKlippekortPurchase(reference);

    if (!klippekort) {
      return NextResponse.json({ error: "Fant ingen klippekort-kjøp med denne referansen." }, { status: 404 });
    }

    // Bevisst KUN status og beløp – ikke kode/navn/telefon/e-post – siden
    // denne referansen i prinsippet kan havne i en nettleserhistorikk.
    return NextResponse.json({
      status: klippekort.status,
      totalAmountOre: klippekort.priceOre,
    });
  } catch (err) {
    console.error("[klippekort/purchase/:reference] feil ved statussjekk:", err);
    return NextResponse.json({ error: "Kunne ikke hente status akkurat nå." }, { status: 500 });
  }
}
