import "server-only";
import { getRepository } from "@/lib/db";
import { todayInClubTimeZone } from "@/lib/slots";
import type { Klippekort } from "@/lib/db/types";

/**
 * Innløsning av klippekort ved booking (se redeemKlippekortForBooking i
 * lib/db/types.ts og håndteringen i app/api/squash/bookings/route.ts) – i
 * likhet med lib/settings/tournament.ts sin findValidTournamentByCode er
 * dette KUN selve kode-oppslaget + gyldighetssjekken, kalt BÅDE av den
 * offentlige "er denne koden gyldig akkurat nå"-sjekken (se
 * app/api/squash/klippekort-code/route.ts, kalt mens kunden skriver) OG av
 * selve bookingen (sjekket på nytt server-side – aldri stol på klientens
 * egen sjekk alene).
 */

/**
 * Finner et BEKREFTET klippekort med denne koden som fortsatt er innenfor
 * sin gyldighetsperiode OG har klipp igjen – uten hensyn til store/små
 * bokstaver eller ekstra mellomrom. Selve nedtrekkingen av klipp skjer
 * ATOMISK i redeemKlippekortForBooking, ikke her – denne funksjonen er en
 * ren, side-effektfri sjekk.
 */
export async function findValidKlippekortByCode(inputCode: string): Promise<Klippekort | null> {
  const trimmed = inputCode.trim();
  if (!trimmed) return null;

  const repo = await getRepository();
  const klippekort = await repo.getKlippekortByCode(trimmed);
  if (!klippekort) return null;
  if (klippekort.remainingKlipp < 1) return null;

  const today = todayInClubTimeZone();
  if (today < klippekort.validFrom || today > klippekort.validTo) return null;

  return klippekort;
}

export async function isKlippekortCodeValid(inputCode: string): Promise<boolean> {
  return (await findValidKlippekortByCode(inputCode)) !== null;
}
