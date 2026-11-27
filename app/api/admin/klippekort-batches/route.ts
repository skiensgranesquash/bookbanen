import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { isValidDateString } from "@/lib/settings/openingHours";

export const dynamic = "force-dynamic";

interface PackageBody {
  quantity?: number;
  priceOre?: number;
}

interface CreateBody {
  name?: string;
  active?: boolean;
  startDate?: string;
  endDate?: string;
  packages?: PackageBody[];
}

function validatePackages(input: PackageBody[] | undefined): Array<{ quantity: number; priceOre: number }> | null {
  if (!Array.isArray(input) || input.length === 0) return null;
  const packages: Array<{ quantity: number; priceOre: number }> = [];
  for (const p of input) {
    const quantity = Number(p.quantity);
    const priceOre = Number(p.priceOre);
    if (!Number.isInteger(quantity) || quantity < 1) return null;
    if (!Number.isInteger(priceOre) || priceOre < 0) return null;
    packages.push({ quantity, priceOre });
  }
  return packages;
}

/**
 * GET  /api/admin/klippekort-batches – lister alle klippekort-perioder (nyeste først).
 * POST /api/admin/klippekort-batches – opprett en ny periode.
 *
 * Beskyttet av middleware.ts – IKKE i noen av BOOKINGS_ONLY_ALLOWED_*-listene
 * der, så en begrenset ("bookings_only") administrator nektes automatisk,
 * akkurat som resten av Oppsett/Vipps/Utseende/Koder.
 */
export async function GET() {
  try {
    const repo = await getRepository();
    const batches = await repo.listKlippekortBatches();
    return NextResponse.json({ batches });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Kunne ikke hente klippekort-perioder." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  let body: CreateBody;
  try {
    body = (await request.json()) as CreateBody;
  } catch {
    return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  const active = body.active === true;
  const startDate = body.startDate ?? "";
  const endDate = body.endDate ?? "";
  const packages = validatePackages(body.packages);

  if (name.length < 2 || name.length > 100) {
    return NextResponse.json({ error: "Navn må være mellom 2 og 100 tegn." }, { status: 400 });
  }
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    return NextResponse.json(
      { error: "Ugyldig start- eller sluttdato (forventet format ÅÅÅÅ-MM-DD)." },
      { status: 400 }
    );
  }
  if (endDate < startDate) {
    return NextResponse.json({ error: "Sluttdato kan ikke være før startdato." }, { status: 400 });
  }
  if (!packages) {
    return NextResponse.json(
      {
        error:
          "Minst én pakke kreves, hver med et gyldig antall kamper (heltall, minst 1) og en gyldig pris (øre, 0 eller mer).",
      },
      { status: 400 }
    );
  }

  try {
    const repo = await getRepository();
    const batch = await repo.createKlippekortBatch({ name, active, startDate, endDate, packages });
    return NextResponse.json({ batch });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Kunne ikke opprette klippekort-periode." },
      { status: 400 }
    );
  }
}
