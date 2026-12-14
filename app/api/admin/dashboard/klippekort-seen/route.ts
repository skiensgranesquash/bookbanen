import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { SESSION_COOKIE_NAME, verifySessionCookieValue } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * GET/POST /api/admin/dashboard/klippekort-seen
 *
 * Lagrer NAR (ISO-tidsstempel) DENNE innloggede administratoren sist var
 * innom oversikten og sa "Solgte klippekort"-boksen (se
 * app/admin/BookingsInsights.tsx) - brukt til a avgjore om "(ny)" skal
 * vises der. Egen nokkel PER ADMIN (session.sub) i den allerede
 * eksisterende generiske nokkel/verdi-lagringen (getSetting/setSetting i
 * lib/db/types.ts, se app_settings-tabellen) - IKKE delt mellom
 * administratorer, og krever ingen ny tabell/migrasjon.
 *
 * IKKE i noen av BOOKINGS_ONLY_ALLOWED_*-listene i middleware.ts, sa en
 * begrenset ("bookings_only") administrator nektes automatisk - samme som
 * resten av klippekort-/turnerings-dataene denne boksen bygger pa.
 */
function settingKey(adminId: string): string {
  return `dashboard_klippekort_seen:${adminId}`;
}

export async function GET(request: NextRequest) {
  const session = await verifySessionCookieValue(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) {
    return NextResponse.json({ error: "Ikke innlogget." }, { status: 401 });
  }

  const repo = await getRepository();
  const lastSeenAt = await repo.getSetting(settingKey(session.sub));
  return NextResponse.json({ lastSeenAt });
}

export async function POST(request: NextRequest) {
  const session = await verifySessionCookieValue(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) {
    return NextResponse.json({ error: "Ikke innlogget." }, { status: 401 });
  }

  const repo = await getRepository();
  await repo.setSetting(settingKey(session.sub), new Date().toISOString());
  return NextResponse.json({ ok: true });
}
