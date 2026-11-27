import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { SESSION_COOKIE_NAME, verifySessionCookieValue } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Øvre grense på hvor mange hendelser som hentes om gangen - romslig, men ikke ubegrenset. */
const ACTIVITY_LIMIT = 200;

/**
 * GET /api/admin/account/users/:id/activity
 *
 * Lister én enkelt administrators aktivitetslogg (se AdminActivityLogEntry i
 * lib/db/types.ts) - brukt fra "Se aktivitet" i Administratorer-fanen (se
 * app/admin/account/AccountSettings.tsx) og den tilhørende
 * app/admin/account/[id]/AdminActivityView.tsx.
 *
 * Beskyttet av middleware.ts på samme måte som /api/admin/account/users -
 * IKKE i noen av BOOKINGS_ONLY_ALLOWED_*-listene der, så en begrenset
 * administrator nektes automatisk, uten at middleware.ts trenger noen
 * endring for denne nye undersiden.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await verifySessionCookieValue(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) return NextResponse.json({ error: "Ikke innlogget." }, { status: 401 });

  const { id } = await params;

  const repo = await getRepository();
  const users = await repo.listAdminUsers();
  const target = users.find((u) => u.id === id);
  if (!target) {
    return NextResponse.json({ error: "Fant ingen admin-bruker med denne iden." }, { status: 404 });
  }

  const entries = await repo.listAdminActivity(id, ACTIVITY_LIMIT);

  return NextResponse.json({
    adminName: target.name,
    entries: entries.map((e) => ({
      id: e.id,
      action: e.action,
      description: e.description,
      targetId: e.targetId,
      createdAt: e.createdAt,
    })),
  });
}
