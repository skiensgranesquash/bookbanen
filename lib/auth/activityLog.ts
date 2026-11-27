import "server-only";
import type { NextRequest } from "next/server";
import { getRepository } from "@/lib/db";
import type { AdminActivityAction } from "@/lib/db/types";
import { SESSION_COOKIE_NAME, verifySessionCookieValue } from "./session";

/**
 * Logger en administrators handling, vanligvis ut fra sesjonscookien i selve
 * forespørselen. Har kalleren ALLEREDE verifisert sesjonen selv (de fleste
 * admin-rutene gjør det for å returnere 401 ved manglende innlogging - se
 * f.eks. app/api/admin/account/users/[id]/route.ts), sendes den inn som
 * `knownSession` i stedet for å verifisere HMAC-signaturen på nytt.
 *
 * Svelger ALLTID feil selv - en administrators faktiske handling (bookingen,
 * slettingen, osv.) skal ALDRI kunne mislykkes bare fordi selve
 * aktivitetsloggingen feiler et sted. En eventuell feil havner i
 * serverloggen (console.error), ikke hos administratoren.
 */
export async function logAdminActivity(
  request: NextRequest,
  action: AdminActivityAction,
  description: string,
  options?: { targetId?: string | null; knownSession?: { sub: string; name: string } | null }
): Promise<void> {
  try {
    const session =
      options?.knownSession !== undefined
        ? options.knownSession
        : await verifySessionCookieValue(request.cookies.get(SESSION_COOKIE_NAME)?.value);
    if (!session) return;

    const repo = await getRepository();
    await repo.logAdminActivity({
      adminId: session.sub,
      adminName: session.name,
      action,
      description,
      targetId: options?.targetId ?? null,
    });
  } catch (err) {
    console.error("[admin-activity-log] kunne ikke logge aktivitet:", err);
  }
}
