import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  AdminActivityAction,
  AdminActivityLogEntry,
  AdminUser,
  BookingGroup,
  BookingGroupWithSlots,
  BookingRepository,
  BookingSlot,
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
 * Lokal, fil-basert database (data/db.json). Ment KUN for lokal utvikling
 * og testing – ingen eksterne kontoer, null oppsett, virker rett etter
 * `npm install`. Se lib/db/supabase.ts for produksjonsvarianten.
 *
 * IKKE bruk denne i produksjon: den håndterer ikke flere samtidige
 * serverinstanser (slik Vercel bruker), og filen skal ikke ligge i git
 * (den havner i .gitignore) siden den etter hvert inneholder ekte
 * navn/telefonnummer fra testbookinger.
 *
 * Samtidighet innad i ÉN Node-prosess (dvs. `npm run dev`) håndteres med en
 * enkel in-memory kø, slik at to forespørsler aldri kan lese-endre-skrive
 * filen om hverandre.
 */

interface DbShape {
  bookingGroups: BookingGroup[];
  bookingSlots: BookingSlot[];
  adminUsers: AdminUser[];
  tournaments: Tournament[];
  klippekortBatches: KlippekortBatch[];
  klippekorts: Klippekort[];
  adminActivityLog: AdminActivityLogEntry[];
  settings: Record<string, string>;
}

const DB_PATH = path.join(process.cwd(), "data", "db.json");

function emptyDb(): DbShape {
  return {
    bookingGroups: [],
    bookingSlots: [],
    adminUsers: [],
    tournaments: [],
    klippekortBatches: [],
    klippekorts: [],
    adminActivityLog: [],
    settings: {},
  };
}

/** Eldre lagrede bookinger (fra før `source`/`opponentName`-feltene fantes) mangler dem – `source` regnes da som en vanlig kundebooking, `opponentName` som null (ikke en turneringsbooking). */
function normalizeGroup(group: BookingGroup): BookingGroup {
  return {
    ...group,
    source: group.source ?? "customer",
    opponentName: group.opponentName ?? null,
    tournamentId: group.tournamentId ?? null,
    klippekortId: group.klippekortId ?? null,
    receiptEmail: group.receiptEmail ?? null,
  };
}

/** Eldre lagrede admin-brukere (fra før `role`-feltet fantes) mangler feltet – de regnes som fulle administratorer, akkurat som de alltid har vært. */
function normalizeAdminUser(user: AdminUser): AdminUser {
  return { ...user, role: user.role ?? "full" };
}

async function loadDb(): Promise<DbShape> {
  try {
    const text = await readFile(DB_PATH, "utf8");
    const parsed = JSON.parse(text) as Partial<DbShape>;
    return {
      bookingGroups: (parsed.bookingGroups ?? []).map(normalizeGroup),
      bookingSlots: parsed.bookingSlots ?? [],
      adminUsers: parsed.adminUsers ?? [],
      tournaments: parsed.tournaments ?? [],
      klippekortBatches: parsed.klippekortBatches ?? [],
      klippekorts: parsed.klippekorts ?? [],
      adminActivityLog: parsed.adminActivityLog ?? [],
      settings: parsed.settings ?? {},
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyDb();
    }
    throw err;
  }
}

async function saveDb(db: DbShape): Promise<void> {
  await mkdir(path.dirname(DB_PATH), { recursive: true });
  await writeFile(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

// Enkel async-kø: alt som rører filen kjøres etter tur, aldri samtidig.
let queue: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = queue.then(fn, fn);
  // Svelg feil i køen selv (ellers stopper køen opp for alltid etter én feil),
  // men la feilen fortsatt kastes videre til kalleren av withLock.
  queue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return new Date(aStart).getTime() < new Date(bEnd).getTime() &&
    new Date(aEnd).getTime() > new Date(bStart).getTime();
}

const ACTIVE_STATUSES: BookingStatus[] = ["pending", "confirmed"];

function toGroupWithSlots(group: BookingGroup, allSlots: BookingSlot[]): BookingGroupWithSlots {
  return { ...group, slots: allSlots.filter((s) => s.groupId === group.id) };
}

function findConflictsIn(
  db: DbShape,
  courtId: string,
  ranges: TimeRange[],
  excludeGroupId?: string
): TimeRange[] {
  const activeGroupIds = new Set(
    db.bookingGroups
      .filter((g) => ACTIVE_STATUSES.includes(g.status) && g.id !== excludeGroupId)
      .map((g) => g.id)
  );
  const activeSlots = db.bookingSlots.filter(
    (s) => s.courtId === courtId && activeGroupIds.has(s.groupId)
  );

  return ranges.filter((range) =>
    activeSlots.some((slot) => rangesOverlap(range.startTime, range.endTime, slot.startTime, slot.endTime))
  );
}

async function createGroupWithSlotsInternal(
  db: DbShape,
  input: NewBookingGroupInput
): Promise<{ db: DbShape; result: CreateResult }> {
  const ranges = input.slots.map((s) => ({ startTime: s.startTime, endTime: s.endTime }));
  const courtId = input.slots[0]?.courtId ?? "1";
  const conflicts = findConflictsIn(db, courtId, ranges);

  if (conflicts.length > 0) {
    return { db, result: { ok: false, conflicts } };
  }

  const now = new Date().toISOString();
  const group: BookingGroup = {
    id: input.id,
    status: "pending",
    kind: input.kind,
    source: input.source ?? "customer",
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    totalAmountOre: input.totalAmountOre,
    paymentReference: input.id,
    holdExpiresAt: input.holdExpiresAt,
    note: input.note ?? null,
    opponentName: input.opponentName ?? null,
    tournamentId: input.tournamentId ?? null,
    klippekortId: input.klippekortId ?? null,
    receiptEmail: input.receiptEmail ?? null,
    createdAt: now,
    updatedAt: now,
  };

  const slots: BookingSlot[] = input.slots.map((s) => ({
    id: randomUUID(),
    groupId: group.id,
    courtId: s.courtId,
    startTime: s.startTime,
    endTime: s.endTime,
  }));

  const nextDb: DbShape = {
    ...db,
    bookingGroups: [...db.bookingGroups, group],
    bookingSlots: [...db.bookingSlots, ...slots],
  };

  return { db: nextDb, result: { ok: true, group: toGroupWithSlots(group, slots) } };
}

export const localRepository: BookingRepository = {
  async findConflicts(courtId, ranges) {
    const db = await loadDb();
    return findConflictsIn(db, courtId, ranges);
  },

  async createGroupWithSlots(input) {
    return withLock(async () => {
      const db = await loadDb();
      const { db: nextDb, result } = await createGroupWithSlotsInternal(db, input);
      if (result.ok) {
        await saveDb(nextDb);
      }
      return result;
    });
  },

  async getGroupByReference(reference) {
    const db = await loadDb();
    const group = db.bookingGroups.find((g) => g.id === reference);
    if (!group) return null;
    return toGroupWithSlots(group, db.bookingSlots);
  },

  async updateGroupStatus(reference, next, expectedCurrent) {
    return withLock(async () => {
      const db = await loadDb();
      const group = db.bookingGroups.find((g) => g.id === reference);
      if (!group) return null;

      if (group.status !== expectedCurrent) {
        // Noen andre har allerede endret status (f.eks. en samtidig webhook-
        // levering) – returner gjeldende sannhet i stedet for å overskrive.
        return toGroupWithSlots(group, db.bookingSlots);
      }

      group.status = next;
      group.updatedAt = new Date().toISOString();
      if (next !== "pending") group.holdExpiresAt = null;

      await saveDb(db);
      return toGroupWithSlots(group, db.bookingSlots);
    });
  },

  async expireStaleHolds() {
    await withLock(async () => {
      const db = await loadDb();
      const now = Date.now();
      let changed = false;

      for (const group of db.bookingGroups) {
        if (
          group.status === "pending" &&
          group.holdExpiresAt &&
          new Date(group.holdExpiresAt).getTime() < now
        ) {
          group.status = "expired";
          group.holdExpiresAt = null;
          group.updatedAt = new Date().toISOString();
          changed = true;
        }
      }

      if (changed) await saveDb(db);
    });
  },

  async listGroups(_filter: ListGroupsFilter) {
    // Datasettet for én bane er lite nok til at vi bare returnerer alt og
    // lar admin-UI-et filtrere/sortere selv – slipper tidssone-fallgruver
    // ved å filtrere på dato her.
    const db = await loadDb();
    return db.bookingGroups
      .map((g) => toGroupWithSlots(g, db.bookingSlots))
      .sort((a, b) => {
        const aStart = a.slots[0]?.startTime ?? a.createdAt;
        const bStart = b.slots[0]?.startTime ?? b.createdAt;
        return aStart.localeCompare(bStart);
      });
  },

  async cancelGroupAsAdmin(reference) {
    return withLock(async () => {
      const db = await loadDb();
      const group = db.bookingGroups.find((g) => g.id === reference);
      if (!group) return null;

      const snapshotBeforeCancel = toGroupWithSlots(group, db.bookingSlots);

      group.status = "cancelled";
      group.holdExpiresAt = null;
      group.updatedAt = new Date().toISOString();

      await saveDb(db);
      return snapshotBeforeCancel;
    });
  },

  async createBlock(ranges, note) {
    return withLock(async () => {
      const db = await loadDb();
      const { db: nextDb, result } = await createGroupWithSlotsInternal(db, {
        id: randomUUID(),
        kind: "block",
        source: "admin",
        customerName: note,
        customerPhone: "",
        totalAmountOre: 0,
        holdExpiresAt: null,
        note,
        slots: ranges.map((range) => ({ courtId: "1", startTime: range.startTime, endTime: range.endTime })),
      });

      if (result.ok) {
        // Blokkeringer er bindende med en gang – ingen betaling å vente på.
        const created = nextDb.bookingGroups.find((g) => g.id === result.group.id);
        if (created) created.status = "confirmed";
        result.group.status = "confirmed";
        await saveDb(nextDb);
      }

      return result;
    });
  },

  async createAdminBooking({ customerName, customerPhone, totalAmountOre, ranges }) {
    return withLock(async () => {
      const db = await loadDb();
      const { db: nextDb, result } = await createGroupWithSlotsInternal(db, {
        id: randomUUID(),
        kind: ranges.length > 1 ? "recurring" : "single",
        source: "admin",
        customerName,
        customerPhone,
        totalAmountOre,
        holdExpiresAt: null,
        note: null,
        slots: ranges.map((range) => ({ courtId: "1", startTime: range.startTime, endTime: range.endTime })),
      });

      if (result.ok) {
        // Bindende med en gang – admin booker uten betaling, akkurat som en blokkering.
        const created = nextDb.bookingGroups.find((g) => g.id === result.group.id);
        if (created) created.status = "confirmed";
        result.group.status = "confirmed";
        await saveDb(nextDb);
      }

      return result;
    });
  },

  async createTournamentBooking({ customerName, opponentName, tournamentId, receiptEmail, range }) {
    return withLock(async () => {
      const db = await loadDb();
      const { db: nextDb, result } = await createGroupWithSlotsInternal(db, {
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
        slots: [{ courtId: "1", startTime: range.startTime, endTime: range.endTime }],
      });

      if (result.ok) {
        // Bindende med en gang, akkurat som createAdminBooking/createBlock over – ingen betaling involvert.
        const created = nextDb.bookingGroups.find((g) => g.id === result.group.id);
        if (created) created.status = "confirmed";
        result.group.status = "confirmed";
        await saveDb(nextDb);
      }

      return result;
    });
  },

  async redeemKlippekortForBooking({ klippekortId, customerName, customerPhone, receiptEmail, range }) {
    return withLock(async () => {
      const db = await loadDb();
      const klippekort = db.klippekorts.find((k) => k.id === klippekortId);
      if (!klippekort || klippekort.remainingKlipp < 1) {
        return { ok: false, noKlippLeft: true } as const;
      }

      const { db: nextDb, result } = await createGroupWithSlotsInternal(db, {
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
        slots: [{ courtId: "1", startTime: range.startTime, endTime: range.endTime }],
      });

      if (result.ok) {
        const created = nextDb.bookingGroups.find((g) => g.id === result.group.id);
        if (created) created.status = "confirmed";
        result.group.status = "confirmed";

        // Trekk klippet i den NYE databasekopien (nextDb) – den som faktisk
        // skrives til disk under – i SAMME withLock-blokk som selve
        // bookingen, slik at ingen annen forespørsel kan rekke inn mellom
        // sjekken over og trekket her (det er nøyaktig det withLock-køen
        // finnes for).
        const nextKlippekort = nextDb.klippekorts.find((k) => k.id === klippekortId);
        if (nextKlippekort) nextKlippekort.remainingKlipp -= 1;

        await saveDb(nextDb);
      }

      return result;
    });
  },

  async updateBookingDetails(id, patch) {
    return withLock(async () => {
      const db = await loadDb();
      const group = db.bookingGroups.find((g) => g.id === id);
      if (!group) return { ok: false, conflicts: [] };

      if (patch.range) {
        const slot = db.bookingSlots.find((s) => s.groupId === id);
        if (!slot) return { ok: false, conflicts: [] };

        const conflicts = findConflictsIn(
          db,
          slot.courtId,
          [{ startTime: patch.range.startTime, endTime: patch.range.endTime }],
          id
        );
        if (conflicts.length > 0) return { ok: false, conflicts };

        slot.startTime = patch.range.startTime;
        slot.endTime = patch.range.endTime;
      }

      if (patch.customerName !== undefined) group.customerName = patch.customerName;
      if (patch.customerPhone !== undefined) group.customerPhone = patch.customerPhone;
      group.updatedAt = new Date().toISOString();

      await saveDb(db);
      return { ok: true, group: toGroupWithSlots(group, db.bookingSlots) };
    });
  },

  async reactivateGroupAsAdmin(id, patch) {
    return withLock(async () => {
      const db = await loadDb();
      const group = db.bookingGroups.find((g) => g.id === id);
      if (!group) return { ok: false, conflicts: [] };

      const slots = db.bookingSlots.filter((s) => s.groupId === id);
      if (slots.length === 0) return { ok: false, conflicts: [] };

      // Kalleren (API-ruten) har allerede sjekket at et nytt tidsrom
      // (patch.range) kun sendes inn for kind "single" – da har gruppen
      // nøyaktig én slot, så det er trygt å anta slots[0] under. For andre
      // kinds (f.eks. en gjentakende rekke) sjekkes alle slottene som de er.
      const proposedRanges = patch.range
        ? [{ startTime: patch.range.startTime, endTime: patch.range.endTime }]
        : slots.map((s) => ({ startTime: s.startTime, endTime: s.endTime }));

      const conflicts = findConflictsIn(db, slots[0].courtId, proposedRanges, id);
      if (conflicts.length > 0) return { ok: false, conflicts };

      if (patch.range) {
        slots[0].startTime = patch.range.startTime;
        slots[0].endTime = patch.range.endTime;
      }

      if (patch.customerName !== undefined) group.customerName = patch.customerName;
      if (patch.customerPhone !== undefined) group.customerPhone = patch.customerPhone;
      group.status = "confirmed";
      group.updatedAt = new Date().toISOString();

      await saveDb(db);
      return { ok: true, group: toGroupWithSlots(group, db.bookingSlots) };
    });
  },

  async findCustomerNameByPhone(phone) {
    const db = await loadDb();
    const matches = db.bookingGroups
      .filter((g) => g.kind !== "block" && g.customerPhone === phone)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return matches[0]?.customerName ?? null;
  },

  async getAdminByEmail(email) {
    const db = await loadDb();
    const user = db.adminUsers.find((u) => u.email.toLowerCase() === email.toLowerCase());
    return user ? normalizeAdminUser(user) : null;
  },

  async createAdminUser(input) {
    return withLock(async () => {
      const db = await loadDb();
      const user: AdminUser = {
        id: randomUUID(),
        email: input.email,
        name: input.name,
        passwordHash: input.passwordHash,
        passwordSalt: input.passwordSalt,
        role: input.role ?? "full",
        createdAt: new Date().toISOString(),
      };
      db.adminUsers.push(user);
      await saveDb(db);
      return user;
    });
  },

  async listAdminUsers() {
    const db = await loadDb();
    return db.adminUsers.map(normalizeAdminUser);
  },

  async updateAdminPassword(id, passwordHash, passwordSalt) {
    return withLock(async () => {
      const db = await loadDb();
      const user = db.adminUsers.find((u) => u.id === id);
      if (!user) throw new Error("Fant ingen admin-bruker med denne iden.");
      user.passwordHash = passwordHash;
      user.passwordSalt = passwordSalt;
      await saveDb(db);
    });
  },

  async updateAdminUser(id, patch) {
    return withLock(async () => {
      const db = await loadDb();
      const user = db.adminUsers.find((u) => u.id === id);
      if (!user) throw new Error("Fant ingen admin-bruker med denne iden.");
      if (patch.name !== undefined) user.name = patch.name;
      if (patch.email !== undefined) user.email = patch.email;
      if (patch.role !== undefined) user.role = patch.role;
      await saveDb(db);
      return normalizeAdminUser(user);
    });
  },

  async deleteAdminUser(id) {
    return withLock(async () => {
      const db = await loadDb();
      const exists = db.adminUsers.some((u) => u.id === id);
      if (!exists) throw new Error("Fant ingen admin-bruker med denne iden.");
      db.adminUsers = db.adminUsers.filter((u) => u.id !== id);
      await saveDb(db);
    });
  },

  async listTournaments() {
    const db = await loadDb();
    return [...db.tournaments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createTournament(input) {
    return withLock(async () => {
      const db = await loadDb();
      const tournament: Tournament = {
        id: randomUUID(),
        name: input.name,
        code: input.code,
        active: input.active,
        expiresAt: input.expiresAt,
        createdAt: new Date().toISOString(),
      };
      db.tournaments.push(tournament);
      await saveDb(db);
      return tournament;
    });
  },

  async updateTournament(id, patch) {
    return withLock(async () => {
      const db = await loadDb();
      const tournament = db.tournaments.find((t) => t.id === id);
      if (!tournament) throw new Error("Fant ingen turnering med denne iden.");
      if (patch.name !== undefined) tournament.name = patch.name;
      if (patch.code !== undefined) tournament.code = patch.code;
      if (patch.active !== undefined) tournament.active = patch.active;
      if (patch.expiresAt !== undefined) tournament.expiresAt = patch.expiresAt;
      await saveDb(db);
      return tournament;
    });
  },

  async deleteTournament(id) {
    return withLock(async () => {
      const db = await loadDb();
      const exists = db.tournaments.some((t) => t.id === id);
      if (!exists) throw new Error("Fant ingen turnering med denne iden.");
      db.tournaments = db.tournaments.filter((t) => t.id !== id);
      await saveDb(db);
    });
  },

  async listKlippekortBatches() {
    const db = await loadDb();
    return [...db.klippekortBatches].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createKlippekortBatch(input) {
    return withLock(async () => {
      const db = await loadDb();
      const batch: KlippekortBatch = {
        id: randomUUID(),
        name: input.name,
        active: input.active,
        startDate: input.startDate,
        endDate: input.endDate,
        packages: input.packages.map((p) => ({ id: randomUUID(), quantity: p.quantity, priceOre: p.priceOre })),
        createdAt: new Date().toISOString(),
      };
      db.klippekortBatches.push(batch);
      await saveDb(db);
      return batch;
    });
  },

  async updateKlippekortBatch(id, patch) {
    return withLock(async () => {
      const db = await loadDb();
      const batch = db.klippekortBatches.find((b) => b.id === id);
      if (!batch) throw new Error("Fant ingen klippekort-periode med denne iden.");
      if (patch.name !== undefined) batch.name = patch.name;
      if (patch.active !== undefined) batch.active = patch.active;
      if (patch.startDate !== undefined) batch.startDate = patch.startDate;
      if (patch.endDate !== undefined) batch.endDate = patch.endDate;
      if (patch.packages !== undefined) {
        batch.packages = patch.packages.map((p) => ({ id: randomUUID(), quantity: p.quantity, priceOre: p.priceOre }));
      }
      await saveDb(db);
      return batch;
    });
  },

  async deleteKlippekortBatch(id) {
    return withLock(async () => {
      const db = await loadDb();
      const exists = db.klippekortBatches.some((b) => b.id === id);
      if (!exists) throw new Error("Fant ingen klippekort-periode med denne iden.");
      db.klippekortBatches = db.klippekortBatches.filter((b) => b.id !== id);
      await saveDb(db);
    });
  },

  async createKlippekortPurchase(input) {
    return withLock(async () => {
      const db = await loadDb();
      const now = new Date().toISOString();
      const klippekort: Klippekort = {
        id: input.id,
        status: "pending",
        batchId: input.batchId,
        batchName: input.batchName,
        quantity: input.quantity,
        remainingKlipp: input.quantity,
        priceOre: input.priceOre,
        code: input.code,
        buyerName: input.buyerName,
        buyerPhone: input.buyerPhone,
        buyerEmail: input.buyerEmail,
        personalMessage: input.personalMessage,
        validFrom: input.validFrom,
        validTo: input.validTo,
        paymentReference: input.id,
        holdExpiresAt: input.holdExpiresAt,
        reminderSentAt: null,
        createdAt: now,
        updatedAt: now,
      };
      db.klippekorts.push(klippekort);
      await saveDb(db);
      return klippekort;
    });
  },

  async getKlippekortByReference(reference) {
    const db = await loadDb();
    return db.klippekorts.find((k) => k.id === reference) ?? null;
  },

  async updateKlippekortStatus(reference, next, expectedCurrent) {
    return withLock(async () => {
      const db = await loadDb();
      const klippekort = db.klippekorts.find((k) => k.id === reference);
      if (!klippekort) return null;
      if (klippekort.status !== expectedCurrent) return klippekort;

      klippekort.status = next;
      klippekort.updatedAt = new Date().toISOString();
      if (next !== "pending") klippekort.holdExpiresAt = null;

      await saveDb(db);
      return klippekort;
    });
  },

  async expireStaleKlippekortHolds() {
    await withLock(async () => {
      const db = await loadDb();
      const now = Date.now();
      let changed = false;

      for (const klippekort of db.klippekorts) {
        if (
          klippekort.status === "pending" &&
          klippekort.holdExpiresAt &&
          new Date(klippekort.holdExpiresAt).getTime() < now
        ) {
          klippekort.status = "expired";
          klippekort.holdExpiresAt = null;
          klippekort.updatedAt = new Date().toISOString();
          changed = true;
        }
      }

      if (changed) await saveDb(db);
    });
  },

  async getKlippekortByCode(code) {
    const db = await loadDb();
    const normalized = code.trim().toLowerCase();
    return db.klippekorts.find((k) => k.status === "confirmed" && k.code.toLowerCase() === normalized) ?? null;
  },

  async listKlippekortDueForReminder(cutoffDateInclusive) {
    const db = await loadDb();
    return db.klippekorts.filter(
      (k) => k.status === "confirmed" && k.remainingKlipp > 0 && !k.reminderSentAt && k.validTo <= cutoffDateInclusive
    );
  },

  async markKlippekortReminderSent(id) {
    return withLock(async () => {
      const db = await loadDb();
      const klippekort = db.klippekorts.find((k) => k.id === id);
      if (klippekort) {
        klippekort.reminderSentAt = new Date().toISOString();
        await saveDb(db);
      }
    });
  },

  async listAllKlippekort(filter) {
    const db = await loadDb();
    let results = [...db.klippekorts];
    if (filter?.status) {
      results = results.filter((k) => k.status === filter.status);
    }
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
    return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async listBookingsByKlippekortId(klippekortId) {
    const db = await loadDb();
    return db.bookingGroups
      .filter((g) => g.klippekortId === klippekortId)
      .map((g) => toGroupWithSlots(g, db.bookingSlots))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async logAdminActivity(entry) {
    return withLock(async () => {
      const db = await loadDb();
      const logEntry: AdminActivityLogEntry = {
        id: randomUUID(),
        adminId: entry.adminId,
        adminName: entry.adminName,
        action: entry.action,
        description: entry.description,
        targetId: entry.targetId ?? null,
        createdAt: new Date().toISOString(),
      };
      db.adminActivityLog.push(logEntry);
      await saveDb(db);
    });
  },

  async listAdminActivity(adminId, limit) {
    const db = await loadDb();
    const sorted = db.adminActivityLog
      .filter((e) => e.adminId === adminId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return typeof limit === "number" ? sorted.slice(0, limit) : sorted;
  },

  async getSetting(key) {
    const db = await loadDb();
    return db.settings[key] ?? null;
  },

  async setSetting(key, value) {
    return withLock(async () => {
      const db = await loadDb();
      db.settings[key] = value;
      await saveDb(db);
    });
  },
};
