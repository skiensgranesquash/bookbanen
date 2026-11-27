import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { todayInClubTimeZone } from "@/lib/slots";

export const dynamic = "force-dynamic";

/**
 * GET /api/squash/klippekort-batches
 *
 * Offentlig (ingen innlogging kreves) – lister periodene kunden faktisk kan
 * kjøpe klippekort fra akkurat nå: markert aktive AV ADMIN, OG fortsatt
 * innenfor sin egen gyldighetsperiode (en periode admin glemte å skru av
 * etter at den gikk ut, skal uansett ikke dukke opp på kjøpssiden). Brukt av
 * app/klippekort/KlippekortPurchase.tsx.
 */
export async function GET() {
  try {
    const repo = await getRepository();
    const batches = await repo.listKlippekortBatches();
    const today = todayInClubTimeZone();
    const purchasable = batches.filter((b) => b.active && b.endDate >= today);
    return NextResponse.json({ batches: purchasable });
  } catch (err) {
    console.error("[klippekort-batches] feil ved henting:", err);
    return NextResponse.json({ error: "Kunne ikke hente klippekort-perioder." }, { status: 500 });
  }
}
