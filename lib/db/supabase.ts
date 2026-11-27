import "server-only";
import { addDays } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { COURT_ID, TIME_ZONE } from "@/lib/config";
import { getSupabaseAdmin } from "./supabaseClient";
import type {
  AdminActivityAction,
  AdminActivityLogEntry,
  AdminRole,
  AdminUser,
  BookingGroup,
  BookingGroupWithSlots,
  BookingKind,
  BookingRepository,
  BookingSlot,
  BookingSource,
  BookingStatus,
  CreateResult,
  Klippekort,
  KlippekortBatch,
  KlippekortStatus,
  ListGroupsFilter,
  ListKlippekortFilter,
  NewBookingGroupInput,
  TimeRange,
  Tournament,
} from "./types";

/**
 * Produksjonsdriver mot Supabase/Postgres. Se
 * supabase/migrations/0001_init.sql for skjemaet – overlappbeskyttelsen
 * håndheves der av en EXCLUDE-constraint (btree_gist), så selv om to
 * forespørsler skulle treffe samme millisekund, kan ikke begge lykkes.
 *
 * Denne fila er IKKE testet mot et ekte Supabase-prosjekt av Claude (ingen
 * nettverkstilgang til Supabase i byggemiljøet der dette ble skrevet) – den
 * lokale JSON-driveren (lib/db/local.ts) er derimot kjørt og testet direkte.
 * Kjør gjennom testplanen i README mot et ekte (test-)Supabase-prosjekt før
 * dette går i produksjon.
 */

const EXCLUSION_VIOLATION = "23P01";

interface GroupRow {
  id: string;
  status: BookingStatus;
  kind: BookingKind;
  /** Mangler på rader satt inn før denne kolonnen fantes – se migrations/0002_add_booking_source.sql (DEFAULT 'customer'). */
  source: BookingSource | null;
  customer_name: string;
  customer_phone: string;
  total_amount_ore: number;
  payment_reference: string;
  hold_expires_at: string | null;
  note: string | null;
  /** Mangler på rader satt inn før denne kolonnen fantes – se migrations/0006_add_tournament_fields.sql. */
  opponent_name: string | null;
  /** Hvilken turnering (se migrations/0007_add_tournaments_table.sql) – null for alle andre bookinger, og null hvis selve turneringen senere slettes ("on delete set null"). */
  tournament_id: string | null;
  /** Hvilket klippekort (se migrations/0008_add_klippekort.sql) – null for alle andre bookinger, og null hvis klippekortet senere slettes ("on delete set null"). */
  klippekort_id: string | null;
  /** Satt kun hvis kunden ba om kvittering på e-post. */
  receipt_email: string | null;
  created_at: string;
  updated_at: string;
}

interface SlotRow {
  id: string;
  group_id: string;
  court_id: string;
  start_time: string;
  end_time: string;
}

function mapGroup(row: GroupRow): BookingGroup {
  return {
    id: row.id,
    status: row.status,
    kind: row.kind,
    source: row.source ?? "customer",
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    totalAmountOre: row.total_amount_ore,
    paymentReference: row.payment_reference,
    holdExpiresAt: row.hold_expires_at,
    note: row.note,
    opponentName: row.opponent_name ?? null,
    tournamentId: row.tournament_id ?? null,
    klippekortId: row.klippekort_id ?? null,
    receiptEmail: row.receipt_email ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSlot(row: SlotRow): BookingSlot {
  return {
    id: row.id,
    groupId: row.group_id,
    courtId: row.court_id,
    startTime: row.start_time,
    endTime: row.end_time,
  };
}

interface TournamentRow {
  id: string;
  name: string;
  code: string;
  active: boolean;
  expires_at: string | null;
  created_at: string;
}

function mapTournament(row: TournamentRow): Tournament {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    active: row.active,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

interface KlippekortPackageJson {
  id: string;
  quantity: number;
  priceOre: number;
}

interface KlippekortBatchRow {
  id: string;
  name: string;
  active: boolean;
  start_date: string;
  end_date: string;
  /** Lagret som jsonb – se migrations/0008_add_klippekort.sql. */
  packages: KlippekortPackageJson[];
  created_at: string;
}

function mapKlippekortBatch(row: KlippekortBatchRow): KlippekortBatch {
  return {
    id: row.id,
    name: row.name,
    active: row.active,
    startDate: row.start_date,
    endDate: row.end_date,
    packages: row.packages ?? [],
    createdAt: row.created_at,
  };
}

interface KlippekortRow {
  id: string;
  status: KlippekortStatus;
  batch_id: string | null;
  batch_name: string;
  quantity: number;
  remaining_klipp: number;
  price_ore: number;
  code: string;
  buyer_name: string;
  buyer_phone: string;
  buyer_email: string;
  personal_message: string | null;
  valid_from: string;
  valid_to: string;
  payment_reference: string;
  hold_expires_at: string | null;
  reminder_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapKlippekort(row: KlippekortRow): Klippekort {
  return {
    id: row.id,
    status: row.status,
    batchId: row.batch_id,
    batchName: row.batch_name,
    quantity: row.quantity,
    remainingKlipp: row.remaining_klipp,
    priceOre: row.price_ore,
    code: row.code,
    buyerName: row.buyer_name,
    buyerPhone: row.buyer_phone,
    buyerEmail: row.buyer_email,
    personalMessage: row.personal_message,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    paymentReference: row.payment_reference,
    holdExpiresAt: row.hold_expires_at,
    reminderSentAt: row.reminder_sent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface AdminActivityLogRow {
  id: string;
  admin_id: string;
  admin_name: string;
  action: AdminActivityAction;
  description: string;
  target_id: string | null;
  created_at: string;
}

function mapAdminActivityLogEntry(row: AdminActivityLogRow): AdminActivityLogEntry {
  return {
    id: row.id,
    adminId: row.admin_id,
    adminName: row.admin_name,
    action: row.action,
    description: row.description,
    targetId: row.target_id,
    createdAt: row.created_at,
  };
}

async function fetchGroupWithSlots(reference: string): Promise<BookingGroupWithSlots | null> {
  const supabase = getSupabaseAdmin();

  const { data: groupRow, error: groupError } = await supabase
    .from("booking_groups")
    .select("*")
    .eq("id", reference)
    .maybeSingle();

  if (groupError) throw new Error(`Kunne ikke hente booking: ${groupError.message}`);
  if (!groupRow) return null;

  const { data: slotRows, error: slotsError } = await supabase
    .from("booking_slots")
    .select("*")
    .eq("group_id", reference);

  if (slotsError) throw new Error(`Kunne ikke hente tidsluker: ${slotsError.message}`);

  return {
    ...mapGroup(groupRow as GroupRow),
    slots: ((slotRows as SlotRow[] | null) ?? []).map(mapSlot),
  };
}

async function findConflictsImpl(
  courtId: string,
  ranges: TimeRange[],
  excludeGroupId?: string
): Promise<TimeRange[]> {
  if (ranges.length === 0) return [];
  const supabase = getSupabaseAdmin();

  const minStart = ranges.reduce((min, r) => (r.startTime < min ? r.startTime : min), ranges[0].startTime);
  const maxEnd = ranges.reduce((max, r) => (r.endTime > max ? r.endTime : max), ranges[0].endTime);

  let query = supabase
    .from("booking_slots")
    .select("start_time,end_time")
    .eq("court_id", courtId)
    .eq("blocks_time", true)
    .lt("start_time", maxEnd)
    .gt("end_time", minStart);

  // Ekskluderer bookingens EGNE slots fra konfliktsjekken – brukt når admin
  // flytter klokkeslettet på en eksisterende booking (updateBookingDetails),
  // slik at "flytt til samme tid" eller "ingen endring" aldri feiler på seg selv.
  if (excludeGroupId) query = query.neq("group_id", excludeGroupId);

  const { data, error } = await query;

  if (error) throw new Error(`Kunne ikke sjekke ledige tider: ${error.message}`);

  const activeSlots = (data as Array<{ start_time: string; end_time: string }> | null) ?? [];

  return ranges.filter((range) =>
    activeSlots.some(
      (slot) =>
        new Date(range.startTime).getTime() < new Date(slot.end_time).getTime() &&
        new Date(range.endTime).getTime() > new Date(slot.start_time).getTime()
    )
  );
}

async function insertGroupWithSlots(
  input: NewBookingGroupInput,
  initialStatus: BookingStatus
): Promise<CreateResult> {
  const supabase = getSupabaseAdmin();
  const courtId = input.slots[0]?.courtId ?? COURT_ID;
  const ranges = input.slots.map((s) => ({ startTime: s.startTime, endTime: s.endTime }));

  // Rask, hyggelig feilmelding i det vanlige tilfellet. Den faktiske
  // race-beskyttelsen er EXCLUDE-constraint-en i databasen (sjekket under).
  const preConflicts = await findConflictsImpl(courtId, ranges);
  if (preConflicts.length > 0) {
    return { ok: false, conflicts: preConflicts };
  }

  const { error: groupError } = await supabase.from("booking_groups").insert({
    id: input.id,
    status: initialStatus,
    kind: input.kind,
    source: input.source ?? "customer",
    customer_name: input.customerName,
    customer_phone: input.customerPhone,
    total_amount_ore: input.totalAmountOre,
    payment_reference: input.id,
    hold_expires_at: input.holdExpiresAt,
    note: input.note ?? null,
    opponent_name: input.opponentName ?? null,
    tournament_id: input.tournamentId ?? null,
    klippekort_id: input.klippekortId ?? null,
    receipt_email: input.receiptEmail ?? null,
  });

  if (groupError) {
    throw new Error(`Kunne ikke opprette booking-gruppe: ${groupError.message}`);
  }

  const { error: slotsError } = await supabase.from("booking_slots").insert(
    input.slots.map((s) => ({
      group_id: input.id,
      court_id: s.courtId,
      start_time: s.startTime,
      end_time: s.endTime,
    }))
  );

  if (slotsError) {
    // Rull tilbake gruppen igjen – se filkommentaren øverst om hvorfor dette
    // er trygt nok uten en ekte databasetransaksjon i vårt tilfelle.
    await supabase.from("booking_groups").delete().eq("id", input.id);

    if (slotsError.code === EXCLUSION_VIOLATION) {
      const conflicts = await findConflictsImpl(courtId, ranges);
      return { ok: false, conflicts: conflicts.length > 0 ? conflicts : ranges };
    }
    throw new Error(`Kunne ikke opprette tidsluker: ${slotsError.message}`);
  }

  const group = await fetchGroupWithSlots(input.id);
  if (!group) throw new Error("Uventet: fant ikke nyopprettet booking rett etter innsetting.");
  return { ok: true, group };
}

export const supabaseRepository: BookingRepository = {
  async findConflicts(courtId, ranges) {
    return findConflictsImpl(courtId, ranges);
  },

  async createGroupWithSlots(input) {
    return insertGroupWithSlots(input, "pending");
  },

  async getGroupByReference(reference) {
    return fetchGroupWithSlots(reference);
  },

  async updateGroupStatus(reference, next, expectedCurrent) {
    const supabase = getSupabaseAdmin();
    // Betinget oppdatering (kun hvis status faktisk fortsatt er
    // expectedCurrent). Hvis ingen rad matcher (fordi noen andre allerede
    // endret den), gjør vi ingenting og returnerer bare gjeldende sannhet
    // under – helt i tråd med kontrakten i lib/db/types.ts.
    const { error } = await supabase
      .from("booking_groups")
      .update({ status: next, hold_expires_at: null })
      .eq("id", reference)
      .eq("status", expectedCurrent);

    if (error) throw new Error(`Kunne ikke oppdatere bookingstatus: ${error.message}`);
    return fetchGroupWithSlots(reference);
  },

  async expireStaleHolds() {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("booking_groups")
      .update({ status: "expired", hold_expires_at: null })
      .eq("status", "pending")
      .lt("hold_expires_at", new Date().toISOString());

    if (error) throw new Error(`Klarte ikke å rydde opp utløpte holds: ${error.message}`);
  },

  async listGroups(filter: ListGroupsFilter) {
    const supabase = getSupabaseAdmin();

    // Begrenser hvor mye som faktisk hentes til et vindu rundt dagens dato
    // (se app/api/admin/bookings/route.ts, som alltid sender fromDate/
    // toDate) i stedet for ALT noensinne booket. Parameteret het tidligere
    // "_filter" MED VILJE (for å markere at det ikke ble brukt) og ble
    // fullstendig ignorert – adminpanelet hentet derfor hele
    // bookingshistorikken på HVERT eneste kall, og ble tregere og tregere jo
    // lenger klubben hadde brukt systemet. fromDate/toDate tolkes som lokale
    // (klubbens tidssone) kalenderdatoer, akkurat som "hele dagen"-
    // blokkeringer i app/api/admin/block/route.ts.
    let relevantGroupIds: string[] | null = null;
    if (filter.fromDate || filter.toDate) {
      let idsQuery = supabase.from("booking_slots").select("group_id");
      if (filter.fromDate) {
        idsQuery = idsQuery.gte("start_time", fromZonedTime(`${filter.fromDate}T00:00:00`, TIME_ZONE).toISOString());
      }
      if (filter.toDate) {
        const exclusiveEnd = addDays(fromZonedTime(`${filter.toDate}T00:00:00`, TIME_ZONE), 1);
        idsQuery = idsQuery.lt("start_time", exclusiveEnd.toISOString());
      }
      const { data: idRows, error: idError } = await idsQuery;
      if (idError) throw new Error(`Kunne ikke hente bookinger: ${idError.message}`);
      relevantGroupIds = Array.from(new Set((idRows ?? []).map((r) => r.group_id as string)));
      if (relevantGroupIds.length === 0) return [];
    }

    let groupsQuery = supabase.from("booking_groups").select("*");
    let slotsQuery = supabase.from("booking_slots").select("*");
    if (relevantGroupIds) {
      groupsQuery = groupsQuery.in("id", relevantGroupIds);
      slotsQuery = slotsQuery.in("group_id", relevantGroupIds);
    }

    const [{ data: groupRows, error: groupError }, { data: slotRows, error: slotError }] = await Promise.all([
      groupsQuery,
      slotsQuery,
    ]);

    if (groupError) throw new Error(`Kunne ikke hente bookinger: ${groupError.message}`);
    if (slotError) throw new Error(`Kunne ikke hente tidsluker: ${slotError.message}`);

    const slots = ((slotRows as SlotRow[] | null) ?? []).map(mapSlot);

    return ((groupRows as GroupRow[] | null) ?? [])
      .map(mapGroup)
      .map((group) => ({ ...group, slots: slots.filter((s) => s.groupId === group.id) }))
      .sort((a, b) => {
        const aStart = a.slots[0]?.startTime ?? a.createdAt;
        const bStart = b.slots[0]?.startTime ?? b.createdAt;
        return aStart.localeCompare(bStart);
      });
  },

  async cancelGroupAsAdmin(reference) {
    const existing = await fetchGroupWithSlots(reference);
    if (!existing) return null;

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("booking_groups")
      .update({ status: "cancelled", hold_expires_at: null })
      .eq("id", reference);

    if (error) throw new Error(`Kunne ikke avlyse booking: ${error.message}`);
    return existing;
  },

  async createBlock(ranges, note) {
    const { randomUUID } = await import("node:crypto");
    return insertGroupWithSlots(
      {
        id: randomUUID(),
        kind: "block",
        source: "admin",
        customerName: note,
        customerPhone: "",
        totalAmountOre: 0,
        holdExpiresAt: null,
        note,
        slots: ranges.map((range) => ({ courtId: COURT_ID, startTime: range.startTime, endTime: range.endTime })),
      },
      "confirmed"
    );
  },

  async createAdminBooking({ customerName, customerPhone, totalAmountOre, ranges }) {
    const { randomUUID } = await import("node:crypto");
    return insertGroupWithSlots(
      {
        id: randomUUID(),
        kind: ranges.length > 1 ? "recurring" : "single",
        source: "admin",
        customerName,
        customerPhone,
        totalAmountOre,
        holdExpiresAt: null,
        note: null,
        slots: ranges.map((range) => ({ courtId: COURT_ID, startTime: range.startTime, endTime: range.endTime })),
      },
      "confirmed"
    );
  },

  async createTournamentBooking({ customerName, opponentName, tournamentId, receiptEmail, range }) {
    const { randomUUID } = await import("node:crypto");
    return insertGroupWithSlots(
      {
        id: randomUUID(),
        kind: "single",
        source: "customer",
        customerName,
        customerPhone: "",
        totalAmountOre: 0,
        holdExpiresAt: null,
        note: null,
        opponentName,
        tournamentId,
        receiptEmail: receiptEmail ?? null,
        slots: [{ courtId: COURT_ID, startTime: range.startTime, endTime: range.endTime }],
      },
      "confirmed"
    );
  },

  async redeemKlippekortForBooking({ klippekortId, customerName, customerPhone, receiptEmail, range }) {
    const supabase = getSupabaseAdmin();

    const { data: existingRow, error: fetchError } = await supabase
      .from("klippekort")
      .select("*")
      .eq("id", klippekortId)
      .maybeSingle();
    if (fetchError) throw new Error(`Kunne ikke slå opp klippekort: ${fetchError.message}`);
    const existing = existingRow ? mapKlippekort(existingRow as KlippekortRow) : null;
    if (!existing || existing.remainingKlipp < 1) {
      return { ok: false, noKlippLeft: true } as const;
    }

    // Trekk klippet FØRST, betinget på at saldoen fortsatt er akkurat det vi
    // nettopp leste ("compare-and-swap", samme prinsipp som
    // updateGroupStatus bruker for status). Hvis to forespørsler leser samme
    // saldo samtidig, er det kun ÉN av disse UPDATE-ene som faktisk treffer
    // en rad – den andre får en tom liste tilbake og gir opp uten å opprette
    // noen booking. Bookingen opprettes uansett ETTERPÅ, og klippet legges
    // tilbake under hvis den skulle feile (tiden tatt i mellomtiden).
    const { data: decrementedRows, error: decrementError } = await supabase
      .from("klippekort")
      .update({ remaining_klipp: existing.remainingKlipp - 1 })
      .eq("id", klippekortId)
      .eq("remaining_klipp", existing.remainingKlipp)
      .select();
    if (decrementError) throw new Error(`Kunne ikke trekke klipp: ${decrementError.message}`);
    if (!decrementedRows || decrementedRows.length === 0) {
      return { ok: false, noKlippLeft: true } as const;
    }

    const { randomUUID } = await import("node:crypto");
    const result = await insertGroupWithSlots(
      {
        id: randomUUID(),
        kind: "single",
        source: "customer",
        customerName,
        customerPhone,
        totalAmountOre: 0,
        holdExpiresAt: null,
        note: null,
        klippekortId,
        receiptEmail: receiptEmail ?? null,
        slots: [{ courtId: COURT_ID, startTime: range.startTime, endTime: range.endTime }],
      },
      "confirmed"
    );

    if (!result.ok) {
      // Tiden ble tatt av noen andre i mellomtiden (svært sjeldent, siden
      // koden på forhånd har sjekket at tiden var ledig) – legg klippet
      // tilbake slik at kunden ikke mister det for en booking som aldri ble
      // noe av.
      await supabase.from("klippekort").update({ remaining_klipp: existing.remainingKlipp }).eq("id", klippekortId);
    }

    return result;
  },

  async updateBookingDetails(id, patch) {
    const existing = await fetchGroupWithSlots(id);
    if (!existing) return { ok: false, conflicts: [] };

    const supabase = getSupabaseAdmin();

    if (patch.range) {
      const slot = existing.slots[0];
      if (!slot) return { ok: false, conflicts: [] };

      const conflicts = await findConflictsImpl(
        slot.courtId,
        [{ startTime: patch.range.startTime, endTime: patch.range.endTime }],
        id
      );
      if (conflicts.length > 0) return { ok: false, conflicts };

      const { error: slotError } = await supabase
        .from("booking_slots")
        .update({ start_time: patch.range.startTime, end_time: patch.range.endTime })
        .eq("id", slot.id);
      if (slotError) throw new Error(`Kunne ikke flytte tidsrommet: ${slotError.message}`);
    }

    const groupPatch: { customer_name?: string; customer_phone?: string } = {};
    if (patch.customerName !== undefined) groupPatch.customer_name = patch.customerName;
    if (patch.customerPhone !== undefined) groupPatch.customer_phone = patch.customerPhone;

    if (Object.keys(groupPatch).length > 0) {
      const { error } = await supabase.from("booking_groups").update(groupPatch).eq("id", id);
      if (error) throw new Error(`Kunne ikke oppdatere booking: ${error.message}`);
    }

    const updated = await fetchGroupWithSlots(id);
    if (!updated) throw new Error("Uventet: fant ikke booking rett etter oppdatering.");
    return { ok: true, group: updated };
  },

  async reactivateGroupAsAdmin(id, patch) {
    const existing = await fetchGroupWithSlots(id);
    if (!existing) return { ok: false, conflicts: [] };

    const supabase = getSupabaseAdmin();

    // Kalleren (API-ruten) har allerede sjekket at et nytt tidsrom
    // (patch.range) kun sendes inn for kind "single" – da har gruppen
    // nøyaktig én slot. For andre kinds (f.eks. en gjentakende rekke)
    // sjekkes alle slottene som de er.
    const proposedRanges = patch.range
      ? [{ startTime: patch.range.startTime, endTime: patch.range.endTime }]
      : existing.slots.map((s) => ({ startTime: s.startTime, endTime: s.endTime }));

    const courtId = existing.slots[0]?.courtId ?? COURT_ID;
    const conflicts = await findConflictsImpl(courtId, proposedRanges, id);
    if (conflicts.length > 0) return { ok: false, conflicts };

    if (patch.range) {
      const slot = existing.slots[0];
      if (!slot) return { ok: false, conflicts: [] };
      const { error: slotError } = await supabase
        .from("booking_slots")
        .update({ start_time: patch.range.startTime, end_time: patch.range.endTime })
        .eq("id", slot.id);
      if (slotError) throw new Error(`Kunne ikke flytte tidsrommet: ${slotError.message}`);
    }

    const groupPatch: { status: string; customer_name?: string; customer_phone?: string } = {
      status: "confirmed",
    };
    if (patch.customerName !== undefined) groupPatch.customer_name = patch.customerName;
    if (patch.customerPhone !== undefined) groupPatch.customer_phone = patch.customerPhone;

    const { error } = await supabase.from("booking_groups").update(groupPatch).eq("id", id);
    if (error) throw new Error(`Kunne ikke aktivere booking på nytt: ${error.message}`);

    const updated = await fetchGroupWithSlots(id);
    if (!updated) throw new Error("Uventet: fant ikke booking rett etter aktivering.");
    return { ok: true, group: updated };
  },

  async findCustomerNameByPhone(phone) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("booking_groups")
      .select("customer_name")
      .eq("customer_phone", phone)
      .neq("kind", "block")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(`Kunne ikke slå opp kundenavn: ${error.message}`);
    return (data as { customer_name: string } | null)?.customer_name ?? null;
  },

  async getAdminByEmail(email) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("admin_users")
      .select("*")
      .eq("email", email.toLowerCase())
      .maybeSingle();

    if (error) throw new Error(`Kunne ikke slå opp admin-bruker: ${error.message}`);
    if (!data) return null;

    const row = data as {
      id: string;
      email: string;
      name: string;
      password_hash: string;
      password_salt: string;
      role: string | null;
      created_at: string;
    };
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      passwordSalt: row.password_salt,
      role: (row.role as AdminRole | null) ?? "full",
      createdAt: row.created_at,
    };
  },

  async createAdminUser(input) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("admin_users")
      .insert({
        email: input.email.toLowerCase(),
        name: input.name,
        password_hash: input.passwordHash,
        password_salt: input.passwordSalt,
        role: input.role ?? "full",
      })
      .select()
      .single();

    if (error) throw new Error(`Kunne ikke opprette admin-bruker: ${error.message}`);
    const row = data as {
      id: string;
      email: string;
      name: string;
      password_hash: string;
      password_salt: string;
      role: string | null;
      created_at: string;
    };
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      passwordSalt: row.password_salt,
      role: (row.role as AdminRole | null) ?? "full",
      createdAt: row.created_at,
    };
  },

  async listAdminUsers(): Promise<AdminUser[]> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("admin_users").select("*");
    if (error) throw new Error(`Kunne ikke liste admin-brukere: ${error.message}`);
    return (
      (data as Array<{
        id: string;
        email: string;
        name: string;
        password_hash: string;
        password_salt: string;
        role: string | null;
        created_at: string;
      }> | null) ?? []
    ).map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      passwordSalt: row.password_salt,
      role: (row.role as AdminRole | null) ?? "full",
      createdAt: row.created_at,
    }));
  },

  async updateAdminPassword(id, passwordHash, passwordSalt) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("admin_users")
      .update({ password_hash: passwordHash, password_salt: passwordSalt })
      .eq("id", id);
    if (error) throw new Error(`Kunne ikke oppdatere passord: ${error.message}`);
  },

  async updateAdminUser(id, patch) {
    const supabase = getSupabaseAdmin();
    // Satt sammen med spredning (ikke en mellomliggende Record<string,string>-
    // variabel) slik at TypeScript kan sjekke resultatet direkte mot den
    // håndskrevne admin_users-Update-typen i database.types.ts – samme
    // årsak som typecheck-feilen opponent_name ga i turneringsrunden.
    const { data, error } = await supabase
      .from("admin_users")
      .update({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.email !== undefined ? { email: patch.email.toLowerCase() } : {}),
        ...(patch.role !== undefined ? { role: patch.role } : {}),
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(`Kunne ikke oppdatere admin-bruker: ${error.message}`);
    const row = data as {
      id: string;
      email: string;
      name: string;
      password_hash: string;
      password_salt: string;
      role: string | null;
      created_at: string;
    };
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      passwordSalt: row.password_salt,
      role: (row.role as AdminRole | null) ?? "full",
      createdAt: row.created_at,
    };
  },

  async deleteAdminUser(id) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("admin_users").delete().eq("id", id);
    if (error) throw new Error(`Kunne ikke slette admin-bruker: ${error.message}`);
  },

  async listTournaments() {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("tournaments")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Kunne ikke liste turneringer: ${error.message}`);
    return ((data as TournamentRow[] | null) ?? []).map(mapTournament);
  },

  async createTournament(input) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("tournaments")
      .insert({ name: input.name, code: input.code, active: input.active, expires_at: input.expiresAt })
      .select()
      .single();
    if (error) throw new Error(`Kunne ikke opprette turnering: ${error.message}`);
    return mapTournament(data as TournamentRow);
  },

  async updateTournament(id, patch) {
    const supabase = getSupabaseAdmin();
    // Satt sammen med spredning (samme mønster som updateAdminUser over) –
    // samme årsak som typecheck-feilen opponent_name ga i turneringsrunden.
    const { data, error } = await supabase
      .from("tournaments")
      .update({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.code !== undefined ? { code: patch.code } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        ...(patch.expiresAt !== undefined ? { expires_at: patch.expiresAt } : {}),
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(`Kunne ikke oppdatere turnering: ${error.message}`);
    return mapTournament(data as TournamentRow);
  },

  async deleteTournament(id) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("tournaments").delete().eq("id", id);
    if (error) throw new Error(`Kunne ikke slette turnering: ${error.message}`);
  },

  async listKlippekortBatches() {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("klippekort_batches")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Kunne ikke liste klippekort-perioder: ${error.message}`);
    return ((data as unknown as KlippekortBatchRow[] | null) ?? []).map(mapKlippekortBatch);
  },

  async createKlippekortBatch(input) {
    const supabase = getSupabaseAdmin();
    const { randomUUID } = await import("node:crypto");
    const { data, error } = await supabase
      .from("klippekort_batches")
      .insert({
        name: input.name,
        active: input.active,
        start_date: input.startDate,
        end_date: input.endDate,
        packages: input.packages.map((p) => ({ id: randomUUID(), quantity: p.quantity, priceOre: p.priceOre })),
      })
      .select()
      .single();
    if (error) throw new Error(`Kunne ikke opprette klippekort-periode: ${error.message}`);
    return mapKlippekortBatch(data as unknown as KlippekortBatchRow);
  },

  async updateKlippekortBatch(id, patch) {
    const supabase = getSupabaseAdmin();
    const { randomUUID } = await import("node:crypto");
    const { data, error } = await supabase
      .from("klippekort_batches")
      .update({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        ...(patch.startDate !== undefined ? { start_date: patch.startDate } : {}),
        ...(patch.endDate !== undefined ? { end_date: patch.endDate } : {}),
        ...(patch.packages !== undefined
          ? { packages: patch.packages.map((p) => ({ id: randomUUID(), quantity: p.quantity, priceOre: p.priceOre })) }
          : {}),
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(`Kunne ikke oppdatere klippekort-periode: ${error.message}`);
    return mapKlippekortBatch(data as unknown as KlippekortBatchRow);
  },

  async deleteKlippekortBatch(id) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("klippekort_batches").delete().eq("id", id);
    if (error) throw new Error(`Kunne ikke slette klippekort-periode: ${error.message}`);
  },

  async createKlippekortPurchase(input) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("klippekort")
      .insert({
        id: input.id,
        status: "pending",
        batch_id: input.batchId,
        batch_name: input.batchName,
        quantity: input.quantity,
        remaining_klipp: input.quantity,
        price_ore: input.priceOre,
        code: input.code,
        buyer_name: input.buyerName,
        buyer_phone: input.buyerPhone,
        buyer_email: input.buyerEmail,
        personal_message: input.personalMessage,
        valid_from: input.validFrom,
        valid_to: input.validTo,
        payment_reference: input.id,
        hold_expires_at: input.holdExpiresAt,
      })
      .select()
      .single();
    if (error) throw new Error(`Kunne ikke opprette klippekort-kjøp: ${error.message}`);
    return mapKlippekort(data as KlippekortRow);
  },

  async getKlippekortByReference(reference) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("klippekort").select("*").eq("id", reference).maybeSingle();
    if (error) throw new Error(`Kunne ikke hente klippekort: ${error.message}`);
    return data ? mapKlippekort(data as KlippekortRow) : null;
  },

  async updateKlippekortStatus(reference, next, expectedCurrent) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("klippekort")
      .update({ status: next, hold_expires_at: null })
      .eq("id", reference)
      .eq("status", expectedCurrent);
    if (error) throw new Error(`Kunne ikke oppdatere klippekort-status: ${error.message}`);
    const { data } = await supabase.from("klippekort").select("*").eq("id", reference).maybeSingle();
    return data ? mapKlippekort(data as KlippekortRow) : null;
  },

  async expireStaleKlippekortHolds() {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("klippekort")
      .update({ status: "expired", hold_expires_at: null })
      .eq("status", "pending")
      .lt("hold_expires_at", new Date().toISOString());
    if (error) throw new Error(`Klarte ikke å rydde opp utløpte klippekort-holds: ${error.message}`);
  },

  async getKlippekortByCode(code) {
    const supabase = getSupabaseAdmin();
    // Rømmer % og _ (SQL LIKE-jokertegn) slik at en kode som tilfeldigvis
    // inneholder dem (bør aldri skje med ordkombinasjonskoder fra
    // lib/codeWords.ts, men koden kommer uansett fra en offentlig, ubeskyttet
    // rute) ikke oppfører seg som et jokertegn i ilike-sammenligningen under.
    const escaped = code.trim().replace(/[%_]/g, (m) => `\\${m}`);
    const { data, error } = await supabase
      .from("klippekort")
      .select("*")
      .eq("status", "confirmed")
      .ilike("code", escaped)
      .maybeSingle();
    if (error) throw new Error(`Kunne ikke slå opp klippekort-kode: ${error.message}`);
    return data ? mapKlippekort(data as KlippekortRow) : null;
  },

  async listKlippekortDueForReminder(cutoffDateInclusive) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("klippekort")
      .select("*")
      .eq("status", "confirmed")
      .gt("remaining_klipp", 0)
      .is("reminder_sent_at", null)
      .lte("valid_to", cutoffDateInclusive);
    if (error) throw new Error(`Kunne ikke liste klippekort som trenger påminnelse: ${error.message}`);
    return ((data as KlippekortRow[] | null) ?? []).map(mapKlippekort);
  },

  async markKlippekortReminderSent(id) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("klippekort")
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(`Kunne ikke markere påminnelse som sendt: ${error.message}`);
  },

  async listAllKlippekort(filter) {
    const supabase = getSupabaseAdmin();
    let query = supabase.from("klippekort").select("*").order("created_at", { ascending: false });
    if (filter?.status) {
      query = query.eq("status", filter.status);
    }
    const { data, error } = await query;
    if (error) throw new Error(`Kunne ikke liste klippekort: ${error.message}`);
    // Fritekstsøket filtreres i JS (ikke SQL ilike) - datasettet for én bane
    // er lite nok til at det ikke er noe reelt ytelsestap, og det slipper
    // unna enhver fallgruve med å escape SQL LIKE-jokertegn i søketeksten.
    let results = ((data as KlippekortRow[] | null) ?? []).map(mapKlippekort);
    if (filter?.search?.trim()) {
      const needle = filter.search.trim().toLowerCase();
      results = results.filter(
        (k) =>
          k.buyerName.toLowerCase().includes(needle) ||
          k.buyerPhone.toLowerCase().includes(needle) ||
          k.buyerEmail.toLowerCase().includes(needle) ||
          k.code.toLowerCase().includes(needle)
      );
    }
    return results;
  },

  async listBookingsByKlippekortId(klippekortId) {
    const supabase = getSupabaseAdmin();
    const { data: groupRows, error: groupError } = await supabase
      .from("booking_groups")
      .select("*")
      .eq("klippekort_id", klippekortId)
      .order("created_at", { ascending: false });
    if (groupError) throw new Error(`Kunne ikke hente bookinger for klippekort: ${groupError.message}`);

    const groups = (groupRows as GroupRow[] | null) ?? [];
    if (groups.length === 0) return [];

    const groupIds = groups.map((g) => g.id);
    const { data: slotRows, error: slotError } = await supabase
      .from("booking_slots")
      .select("*")
      .in("group_id", groupIds);
    if (slotError) throw new Error(`Kunne ikke hente tidsluker for klippekort: ${slotError.message}`);

    const slots = ((slotRows as SlotRow[] | null) ?? []).map(mapSlot);
    return groups.map(mapGroup).map((group) => ({ ...group, slots: slots.filter((s) => s.groupId === group.id) }));
  },

  async logAdminActivity(entry) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("admin_activity_log").insert({
      admin_id: entry.adminId,
      admin_name: entry.adminName,
      action: entry.action,
      description: entry.description,
      target_id: entry.targetId ?? null,
    });
    if (error) throw new Error(`Kunne ikke logge administratoraktivitet: ${error.message}`);
  },

  async listAdminActivity(adminId, limit) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from("admin_activity_log")
      .select("*")
      .eq("admin_id", adminId)
      .order("created_at", { ascending: false });
    if (typeof limit === "number") query = query.limit(limit);
    const { data, error } = await query;
    if (error) throw new Error(`Kunne ikke hente administratoraktivitet: ${error.message}`);
    return ((data as AdminActivityLogRow[] | null) ?? []).map(mapAdminActivityLogEntry);
  },

  async getSetting(key) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("app_settings").select("value").eq("key", key).maybeSingle();
    if (error) throw new Error(`Kunne ikke lese innstilling: ${error.message}`);
    return (data as { value: string } | null)?.value ?? null;
  },

  async setSetting(key, value) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("app_settings")
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error(`Kunne ikke lagre innstilling: ${error.message}`);
  },
};
