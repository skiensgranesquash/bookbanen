import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { isValidDateString } from "@/lib/settings/openingHours";

export const dynamic = "force-dynamic";

interface PackageBody {
  quantity?: number;
  priceOre?: number;
}

interface PatchBody {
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
 * PATCH  /api/admin/klippekort-batches/[id] – endre navn/aktiv/datoer/pakker.
 * DELETE /api/admin/klippekort-batches/[id] – slett perioden (allerede solgte
 *        klippekort fra den beholdes, se batch_id i migrasjonen – "on delete
 *        set null" – de har uansett sine egne snapshot-verdier).
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 });
  }

  const patch: {
    name?: string;
    active?: boolean;
    startDate?: string;
    endDate?: string;
    packages?: Array<{ quantity: number; priceOre: number }>;
  } = {};

  if (body.name !== undefined) {
    const name = body.name.trim();
    if (name.length < 2 || name.length > 100) {
      return NextResponse.json({ error: "Navn må være mellom 2 og 100 tegn." }, { status: 400 });
    }
    patch.name = name;
  }

  if (body.active !== undefined) patch.active = body.active === true;

  if (body.startDate !== undefined) {
    if (!isValidDateString(body.startDate)) {
      return NextResponse.json({ error: "Ugyldig startdato (forventet format ÅÅÅÅ-MM-DD)." }, { status: 400 });
    }
    patch.startDate = body.startDate;
  }

  if (body.endDate !== undefined) {
    if (!isValidDateString(body.endDate)) {
      return NextResponse.json({ error: "Ugyldig sluttdato (forventet format ÅÅÅÅ-MM-DD)." }, { status: 400 });
    }
    patch.endDate = body.endDate;
  }

  if (patch.startDate && patch.endDate && patch.endDate < patch.startDate) {
    return NextResponse.json({ error: "Sluttdato kan ikke være før startdato." }, { status: 400 });
  }

  if (body.packages !== undefined) {
    const packages = validatePackages(body.packages);
    if (!packages) {
      return NextResponse.json(
        {
          error:
            "Minst én pakke kreves, hver med et gyldig antall kamper (heltall, minst 1) og en gyldig pris (øre, 0 eller mer).",
        },
        { status: 400 }
      );
    }
    patch.packages = packages;
  }

  try {
    const repo = await getRepository();
    const batch = await repo.updateKlippekortBatch(id, patch);
    return NextResponse.json({ batch });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Kunne ikke oppdatere klippekort-periode." },
      { status: 400 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const repo = await getRepository();
    await repo.deleteKlippekortBatch(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Kunne ikke slette klippekort-periode." },
      { status: 400 }
    );
  }
}
