import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import type { KlippekortStatus } from "@/lib/db/types";

export const dynamic = "force-dynamic";

const VALID_STATUSES: KlippekortStatus[] = ["pending", "confirmed", "cancelled", "expired"];

/**
 * GET /api/admin/klippekort?search=&status=
 *
 * Admin sin oversikt over ALLE solgte klippekort, uavhengig av hvilken
 * periode de kommer fra (se
 * app/admin/koder/solgte-klippekort/SoldKlippekortManager.tsx - IKKE samme
 * side som app/admin/koder/klippekort/KlippekortManager.tsx, som kun
 * administrerer PERIODENE/pakkene admin kan selge fra). `search` matcher
 * kjøpers navn/telefon/e-post ELLER kortets kode.
 *
 * IKKE i noen av BOOKINGS_ONLY_ALLOWED_*-listene i middleware.ts, så en
 * begrenset ("bookings_only") administrator nektes automatisk - akkurat som
 * resten av Koder-fanen, som allerede er skjult/stengt for den rollen.
 */
export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams.get("search") ?? undefined;
  const statusParam = request.nextUrl.searchParams.get("status");
  const status =
    statusParam && VALID_STATUSES.includes(statusParam as KlippekortStatus)
      ? (statusParam as KlippekortStatus)
      : undefined;

  const repo = await getRepository();
  const cards = await repo.listAllKlippekort({ search, status });

  return NextResponse.json({
    cards: cards.map((k) => ({
      id: k.id,
      status: k.status,
      batchName: k.batchName,
      quantity: k.quantity,
      remainingKlipp: k.remainingKlipp,
      priceOre: k.priceOre,
      code: k.code,
      buyerName: k.buyerName,
      buyerPhone: k.buyerPhone,
      buyerEmail: k.buyerEmail,
      validFrom: k.validFrom,
      validTo: k.validTo,
      createdAt: k.createdAt,
    })),
  });
}
