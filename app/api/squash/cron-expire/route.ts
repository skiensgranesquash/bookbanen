import { NextRequest, NextResponse } from "next/server";
import { expireStaleHolds } from "@/lib/holds";
import { getRepository } from "@/lib/db";
import { sendKlippekortReminderEmail } from "@/lib/email/klippekortEmails";

export const dynamic = "force-dynamic";

/**
 * GET /api/squash/cron-expire
 *
 * Sikkerhetsnett: frigjør "pending"-holds som har gått ut (booking OG
 * klippekort-kjøp), i tilfelle ingen har besøkt availability/bookings-
 * endepunktene (som ellers også rydder opp ved hver forespørsel). Sender
 * også 30-dagers-påminnelsen for klippekort som nærmer seg slutten av
 * gyldighetsperioden sin og fortsatt har klipp igjen. Kalles av Vercel Cron
 * i produksjon (se vercel.json) – uten betydning lokalt.
 *
 * NB: 30-dagers-vinduet forutsetter at denne ruten faktisk kalles minst én
 * gang per dag (eller oftere) – sjekk at Vercel Cron-oppsettet (eller
 * tilsvarende ekstern kaller) faktisk treffer denne ruten daglig, ellers kan
 * påminnelsen komme (eller utebli) feil.
 */
export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization");

  if (!expected || provided !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await expireStaleHolds();

  try {
    const repo = await getRepository();
    await repo.expireStaleKlippekortHolds();

    // "30 dager igjen" = gyldig til og med 30 dager frem i tid fra i dag.
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + 30);
    const cutoffDateInclusive = cutoff.toISOString().slice(0, 10);

    const dueForReminder = await repo.listKlippekortDueForReminder(cutoffDateInclusive);
    for (const klippekort of dueForReminder) {
      await sendKlippekortReminderEmail(klippekort).catch((err) =>
        console.error("[cron-expire] klarte ikke sende klippekort-påminnelse:", err)
      );
      await repo.markKlippekortReminderSent(klippekort.id);
    }
  } catch (err) {
    console.error("[cron-expire] feil ved klippekort-opprydding/påminnelse:", err);
  }

  return NextResponse.json({ ok: true });
}
