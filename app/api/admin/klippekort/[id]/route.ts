import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/klippekort/:id
 *
 * Ett enkelt klippekort + brukshistorikken dens (alle bookinger løst inn med
 * nettopp dette kortet, se redeemKlippekortForBooking i lib/db/types.ts) -
 * brukt av "drill-down"-visningen i
 * app/admin/koder/solgte-klippekort/SoldKlippekortManager.tsx.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepository();

  const card = await repo.getKlippekortByReference(id);
  if (!card) {
    return NextResponse.json({ error: "Fant ingen klippekort med denne iden." }, { status: 404 });
  }

  const bookings = await repo.listBookingsByKlippekortId(id);

  return NextResponse.json({
    card: {
      id: card.id,
      status: card.status,
      batchName: card.batchName,
      quantity: card.quantity,
      remainingKlipp: card.remainingKlipp,
      priceOre: card.priceOre,
      code: card.code,
      buyerName: card.buyerName,
      buyerPhone: card.buyerPhone,
      buyerEmail: card.buyerEmail,
      personalMessage: card.personalMessage,
      validFrom: card.validFrom,
      validTo: card.validTo,
      createdAt: card.createdAt,
    },
    bookings: bookings.map((b) => ({
      id: b.id,
      status: b.status,
      createdAt: b.createdAt,
      slots: b.slots
        .map((s) => ({ startTime: s.startTime, endTime: s.endTime }))
        .sort((a, b2) => a.startTime.localeCompare(b2.startTime)),
    })),
  });
}
