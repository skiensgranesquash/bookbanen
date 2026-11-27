import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { expireStaleHolds } from "@/lib/holds";
import {
  generateWeeklyDates,
  isDateBookable,
  isValidBookingDateString,
  isWithinOpeningHours,
  maxRecurringWeeksUntil,
  occurrenceRange,
  todayInClubTimeZone,
} from "@/lib/slots";
import { normalizeNorwegianMobile } from "@/lib/phone";
import {
  COURT_ID,
  durationMinutesToSlots,
  HOLD_MINUTES,
  isBookableDurationMinutes,
  MAX_RECURRING_WEEKS,
  VENUE_NAME,
} from "@/lib/config";
import { formatDurationMinutes } from "@/lib/formatting";
import { getPaymentProviderImpl } from "@/lib/payments";
import { effectiveHoursForDate, getHoursContext } from "@/lib/settings/openingHours";
import { getPricingSettings, priceForDuration } from "@/lib/settings/pricing";
import { getRecurringCutoffDate, getRecurringMaxWeeks } from "@/lib/settings/recurringLimit";
import { getEffectiveSingleBookingMaxDate } from "@/lib/settings/singleBookingLimit";
import { findValidTournamentByCode } from "@/lib/settings/tournament";
import { findValidKlippekortByCode } from "@/lib/settings/klippekort";

export const dynamic = "force-dynamic";

interface CreateBookingBody {
  mode?: "single" | "recurring";
  date?: string;
  time?: string;
  /** 30 eller 60 (minutter) – se BOOKABLE_DURATIONS_MINUTES i lib/config.ts. */
  duration?: number;
  weeks?: number;
  name?: string;
  phone?: string;
  /**
   * Turneringskode (se lib/settings/tournament.ts) – satt betyr at kunden
   * booker en turneringskamp i stedet for en vanlig booking: ingen betaling,
   * `opponentName` kreves i stedet for `phone`, og kun enkelttimer er lov
   * (se håndhevingen under).
   */
  tournamentCode?: string;
  /** Kun relevant sammen med tournamentCode – hvem kunden møter. */
  opponentName?: string;
  /**
   * Klippekortkode (se lib/settings/klippekort.ts) – satt betyr at kunden
   * booker med ett klipp fra et klippekort i stedet for å betale. I
   * motsetning til en turneringsbooking beholdes vanlig navn+telefon (ingen
   * erstatning for `phone`) – koden erstatter KUN selve betalingen. Kun
   * enkelttimer er lov, og kan ikke kombineres med tournamentCode.
   */
  klippekortCode?: string;
  /**
   * Satt kun hvis kunden krysset av for "Send kvittering på e-post" i
   * bookingskjemaet – helt uavhengig av turnerings-/klippekort-kode, gjelder
   * også dem. Lagres på selve BookingGroup (se receiptEmail i
   * lib/db/types.ts) og sender én samlekvittering (se lib/reconcile.ts).
   */
  receiptEmail?: string;
}

/**
 * POST /api/squash/bookings
 *
 * Enkeltøkt: { mode: "single", date, time, duration, name, phone }
 * Gjentakende: { mode: "recurring", date, time, duration, weeks, name, phone }
 *   – "date" er FØRSTE forekomst; samme ukedag/klokkeslett gjentas `weeks`
 *   ganger totalt (inkludert den første).
 *
 * `duration` må være 30 eller 60 (minutter) – kunden velger dette selv på
 * bookingsiden når de trykker på et klokkeslett (se BookingCalendar.tsx).
 * Prisen slås opp server-side fra adminpanelets priser (se
 * lib/settings/pricing.ts) – klienten sender ALDRI selve beløpet, kun
 * varigheten, slik at det ikke finnes noen vei til å booke med en annen pris
 * enn den klubben faktisk har satt.
 *
 * Oppretter et midlertidig "hold" på alle tidsrommene og starter én samlet
 * betaling for hele bookingen. Ingenting blir bindende før betalingen er
 * gjennomført – se lib/reconcile.ts.
 */
export async function POST(request: NextRequest) {
  let body: CreateBookingBody;
  try {
    body = (await request.json()) as CreateBookingBody;
  } catch {
    return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 });
  }

  const mode = body.mode === "recurring" ? "recurring" : "single";
  const { date, time } = body;
  const weeks = Number(body.weeks ?? 1);
  const name = body.name?.trim() ?? "";
  const phone = normalizeNorwegianMobile(body.phone ?? "");
  const tournamentCode = body.tournamentCode?.trim() ?? "";
  const opponentNameInput = body.opponentName?.trim() ?? "";
  const isTournamentBooking = tournamentCode.length > 0;
  const klippekortCode = body.klippekortCode?.trim() ?? "";
  const isKlippekortBooking = klippekortCode.length > 0;
  const receiptEmail = body.receiptEmail?.trim() ?? "";

  if (isTournamentBooking && isKlippekortBooking) {
    return NextResponse.json(
      { error: "Kan ikke bruke både turneringskode og klippekortkode samtidig." },
      { status: 400 }
    );
  }
  if ((isTournamentBooking || isKlippekortBooking) && mode !== "single") {
    return NextResponse.json(
      { error: "Turnerings- eller klippekortkode kan bare brukes på enkelttimer, ikke gjentakende bookinger." },
      { status: 400 }
    );
  }
  if (receiptEmail && !receiptEmail.includes("@")) {
    return NextResponse.json({ error: "Ugyldig e-postadresse for kvittering." }, { status: 400 });
  }

  if (!isBookableDurationMinutes(body.duration)) {
    return NextResponse.json({ error: "Ugyldig varighet – må være 30 eller 60 minutter." }, { status: 400 });
  }
  const duration = body.duration;
  const durationSlots = durationMinutesToSlots(duration);

  if (!date || !isValidBookingDateString(date)) {
    return NextResponse.json({ error: "Ugyldig dato." }, { status: 400 });
  }
  if (mode === "single") {
    const maxDate = await getEffectiveSingleBookingMaxDate();
    if (!isDateBookable(date, maxDate)) {
      return NextResponse.json({ error: "Datoen er ikke bookbar." }, { status: 400 });
    }
  }
  if (mode === "recurring" && date < todayInClubTimeZone()) {
    return NextResponse.json({ error: "Startdatoen kan ikke være i fortiden." }, { status: 400 });
  }
  if (!time || !/^\d{2}:\d{2}$/.test(time)) {
    return NextResponse.json({ error: "Ugyldig klokkeslett." }, { status: 400 });
  }
  if (mode === "recurring" && (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_RECURRING_WEEKS)) {
    return NextResponse.json({ error: `Antall uker må være mellom 1 og ${MAX_RECURRING_WEEKS}.` }, { status: 400 });
  }
  if (name.length < 2 || name.length > 100) {
    return NextResponse.json({ error: "Navn må være mellom 2 og 100 tegn." }, { status: 400 });
  }

  let matchedTournamentId: string | null = null;
  let matchedKlippekortId: string | null = null;
  if (isTournamentBooking) {
    if (opponentNameInput.length < 2 || opponentNameInput.length > 100) {
      return NextResponse.json({ error: "Motstanders navn må være mellom 2 og 100 tegn." }, { status: 400 });
    }
    const matchedTournament = await findValidTournamentByCode(tournamentCode);
    if (!matchedTournament) {
      return NextResponse.json({ error: "Ugyldig eller utløpt turneringskode." }, { status: 400 });
    }
    matchedTournamentId = matchedTournament.id;
  } else if (!phone) {
    return NextResponse.json(
      { error: "Ugyldig mobilnummer. Bruk et norsk mobilnummer, f.eks. 91234567." },
      { status: 400 }
    );
  } else if (isKlippekortBooking) {
    const matchedKlippekort = await findValidKlippekortByCode(klippekortCode);
    if (!matchedKlippekort) {
      return NextResponse.json(
        { error: "Ugyldig eller utløpt klippekortkode, eller ingen klipp igjen på kortet." },
        { status: 400 }
      );
    }
    matchedKlippekortId = matchedKlippekort.id;
  }

  const dates = mode === "recurring" ? generateWeeklyDates(date, weeks) : [date];

  // Klubbens egen, admin-styrte grense for hvor langt frem i tid en
  // gjentakende booking har lov til å gå (se lib/settings/recurringLimit.ts)
  // – uavhengig av MAX_RECURRING_WEEKS over, og sjekket her på nytt (ikke
  // bare i forhåndsvisningen kunden så FØR betaling), siden dette er den
  // ekte, atomiske opprettelsen.
  if (mode === "recurring") {
    const [cutoffDate, maxWeeksSetting] = await Promise.all([getRecurringCutoffDate(), getRecurringMaxWeeks()]);
    const maxWeeksEffective = maxRecurringWeeksUntil(date, cutoffDate, maxWeeksSetting);
    if (weeks > maxWeeksEffective) {
      return NextResponse.json(
        {
          error:
            maxWeeksEffective > 0
              ? `Rekken er for lang – maks ${maxWeeksEffective} ${
                  maxWeeksEffective === 1 ? "uke" : "uker"
                } er tillatt fra denne startdatoen (grense satt av klubben). Juster antall uker eller startdato.`
              : "Det er ikke lenger mulig å starte en gjentakende rekke fra denne datoen (grense satt av klubben).",
        },
        { status: 400 }
      );
    }
  }

  const occurrences = dates.map((d) => occurrenceRange(d, time, durationSlots));

  if (occurrences.some((o) => !o)) {
    return NextResponse.json({ error: "Klokkeslettet finnes ikke i timeplanen." }, { status: 400 });
  }
  const validOccurrences = occurrences as Array<{ startTime: Date; endTime: Date }>;

  // Hver dato i rekken kan ha sine EGNE åpningstider (ukedagens standard,
  // eller en "ferie/annerledesdag"-unntak) – slå opp alt i ett oppslag og
  // sjekk hver forekomst mot sin egen dags effektive åpningstid, i stedet
  // for én global åpningstid for alle datoene.
  const hoursContext = await getHoursContext();
  const outOfHoursIndex = validOccurrences.findIndex(
    (o, i) => !isWithinOpeningHours(o.startTime, o.endTime, effectiveHoursForDate(dates[i], hoursContext))
  );
  if (outOfHoursIndex !== -1) {
    return NextResponse.json(
      {
        error:
          mode === "recurring"
            ? `${dates[outOfHoursIndex]} er stengt eller har andre åpningstider – juster klokkeslett eller antall uker.`
            : "Denne dagen er stengt, eller klokkeslettet passer ikke innenfor åpningstidene.",
      },
      { status: 400 }
    );
  }
  if (validOccurrences[0].startTime.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Denne tiden har allerede passert." }, { status: 400 });
  }

  try {
    await expireStaleHolds();
  } catch (err) {
    console.error("[bookings] kunne ikke rydde opp utløpte holds før booking:", err);
  }

  // Turneringsbooking: bindende med en gang, ingen betaling – se
  // createTournamentBooking i lib/db/types.ts. `isTournamentBooking` har
  // allerede tvunget mode til "single" over, så validOccurrences har
  // nøyaktig ett tidsrom her.
  if (isTournamentBooking) {
    const repo = await getRepository();
    const createResult = await repo.createTournamentBooking({
      customerName: name,
      opponentName: opponentNameInput,
      tournamentId: matchedTournamentId,
      receiptEmail: receiptEmail || null,
      range: {
        startTime: validOccurrences[0].startTime.toISOString(),
        endTime: validOccurrences[0].endTime.toISOString(),
      },
    });

    if (!createResult.ok) {
      return NextResponse.json(
        {
          error: "Beklager, den tiden ble akkurat tatt av noen andre. Velg en annen tid.",
          conflicts: createResult.conflicts,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ reference: createResult.group.id, confirmed: true });
  }

  // TypeScript ser ikke at phone alltid er en ikke-null streng herfra og ut
  // (den er bare null for en turneringsbooking, som allerede har returnert
  // over) – denne sjekken er i praksis alltid usann her, men gir resten av
  // funksjonen en konkret string-type for phone i stedet for string | null.
  if (!phone) {
    return NextResponse.json(
      { error: "Ugyldig mobilnummer. Bruk et norsk mobilnummer, f.eks. 91234567." },
      { status: 400 }
    );
  }

  // Klippekort-innløsning: bindende med en gang, ingen betaling – se
  // redeemKlippekortForBooking i lib/db/types.ts. I motsetning til en
  // turneringsbooking beholdes navn+telefon som normalt (koden erstatter
  // kun selve betalingen, ikke kontaktfeltene).
  if (isKlippekortBooking) {
    const repo = await getRepository();
    const createResult = await repo.redeemKlippekortForBooking({
      klippekortId: matchedKlippekortId!,
      customerName: name,
      customerPhone: phone,
      receiptEmail: receiptEmail || null,
      range: {
        startTime: validOccurrences[0].startTime.toISOString(),
        endTime: validOccurrences[0].endTime.toISOString(),
      },
    });

    if ("noKlippLeft" in createResult) {
      return NextResponse.json({ error: "Dette klippekortet har ingen klipp igjen." }, { status: 400 });
    }

    if (!createResult.ok) {
      return NextResponse.json(
        {
          error: "Beklager, den tiden ble akkurat tatt av noen andre. Velg en annen tid.",
          conflicts: createResult.conflicts,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ reference: createResult.group.id, confirmed: true });
  }

  const bookingId = randomUUID();
  const holdExpiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
  const pricing = await getPricingSettings();
  const totalAmountOre = priceForDuration(pricing, duration) * validOccurrences.length;

  const repo = await getRepository();
  const createResult = await repo.createGroupWithSlots({
    id: bookingId,
    kind: mode,
    customerName: name,
    customerPhone: phone,
    totalAmountOre,
    holdExpiresAt: holdExpiresAt.toISOString(),
    receiptEmail: receiptEmail || null,
    slots: validOccurrences.map((o) => ({
      courtId: COURT_ID,
      startTime: o.startTime.toISOString(),
      endTime: o.endTime.toISOString(),
    })),
  });

  if (!createResult.ok) {
    return NextResponse.json(
      {
        error:
          mode === "recurring"
            ? "Én eller flere av datoene i rekken er allerede opptatt. Juster tidspunkt eller antall uker."
            : "Beklager, den tiden ble akkurat tatt av noen andre. Velg en annen tid.",
        conflicts: createResult.conflicts,
      },
      { status: 409 }
    );
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    console.error("[bookings] NEXT_PUBLIC_SITE_URL mangler.");
    await repo.cancelGroupAsAdmin(bookingId);
    return NextResponse.json({ error: "Serverkonfigurasjonsfeil." }, { status: 500 });
  }

  const description =
    mode === "recurring"
      ? `Squash ${time} hver uke i ${validOccurrences.length} uker fra ${date} (${formatDurationMinutes(duration)}) – ${VENUE_NAME}`
      : `Squash ${time}, ${date} (${formatDurationMinutes(duration)}) – ${VENUE_NAME}`;

  try {
    const provider = await getPaymentProviderImpl();
    const payment = await provider.createPayment({
      reference: bookingId,
      amountOre: totalAmountOre,
      phoneNumber: phone,
      description,
      returnUrl: `${siteUrl}/confirmation?ref=${bookingId}`,
    });

    return NextResponse.json({
      reference: bookingId,
      redirectUrl: payment.redirectUrl,
      holdExpiresAt: holdExpiresAt.toISOString(),
    });
  } catch (err) {
    // Klarte ikke å starte betalingen – rull tilbake holdet med en gang, slik
    // at tidene blir ledige igjen for andre.
    await repo.cancelGroupAsAdmin(bookingId);
    console.error("[bookings] feil ved oppstart av betaling:", err);
    return NextResponse.json(
      { error: "Kunne ikke starte betaling akkurat nå. Prøv igjen." },
      { status: 502 }
    );
  }
}
