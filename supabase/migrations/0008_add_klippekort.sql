-- Klippekort: admin oppretter navngitte perioder ("batches"), hver med sin
-- egen gyldighet (start_date/end_date) og sine egne fritt konfigurerbare
-- pakker (jsonb-array av {id, quantity, priceOre}, se KlippekortPackage i
-- lib/db/types.ts – IKKE en egen tabell, siden pakkene kun gir mening
-- sammen med perioden sin, og admin redigerer dem som en helhet i
-- app/admin/koder/klippekort/KlippekortManager.tsx).
create table if not exists klippekort_batches (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  active      boolean not null default false,
  start_date  date not null,
  end_date    date not null,
  packages    jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now()
);

-- Selve kortet – id er TEXT og app-generert (randomUUID()), akkurat som
-- booking_groups.id, siden den doble som betalingsreferansen (samme
-- referanse-rom som Vipps/mock-betalingen, se
-- app/api/klippekort/purchase/route.ts).
create table if not exists klippekort (
  id                 text primary key,
  status             text not null check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  batch_id           uuid references klippekort_batches(id) on delete set null,
  batch_name         text not null,
  quantity           integer not null,
  remaining_klipp    integer not null,
  price_ore          integer not null,
  code               text not null,
  buyer_name         text not null,
  buyer_phone        text not null,
  buyer_email        text not null,
  personal_message   text,
  valid_from         date not null,
  valid_to           date not null,
  payment_reference  text not null,
  hold_expires_at    timestamptz,
  reminder_sent_at   timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- Gjenbruker samme touch_updated_at()-funksjon som booking_groups (definert
-- i 0001_init.sql) – ingen grunn til en egen kopi av samme trigger-logikk.
create trigger klippekort_touch_updated_at
  before update on klippekort
  for each row
  execute function touch_updated_at();

-- Koder må være unike blant BEKREFTEDE kort (se getKlippekortByCode i
-- lib/db/supabase.ts) – en "pending" eller "cancelled" rad med samme kode
-- (f.eks. et aldri fullført kjøp) skal ikke blokkere en senere, faktisk
-- betalt bruk av samme ordkombinasjon. lower(code) siden oppslaget er
-- case-insensitive (ilike).
create unique index klippekort_code_confirmed_idx
  on klippekort (lower(code))
  where (status = 'confirmed');

-- Brukt av den daglige påminnelses-jobben (30 dager før utløp, se
-- app/api/squash/cron-expire/route.ts) – partial på status='confirmed' siden
-- det kun er bekreftede, fortsatt-ubrukte kort som er aktuelle.
create index klippekort_valid_to_idx
  on klippekort (valid_to)
  where (status = 'confirmed');

-- Hvilket klippekort en gitt booking ble løst inn med (kun satt for en
-- klippekort-booking, se redeemKlippekortForBooking i lib/db/types.ts) –
-- "on delete set null" slik at bookinghistorikken ikke forsvinner om kortet
-- skulle bli slettet. receipt_email er en helt uavhengig, egen feature (se
-- samme kolonne sin bruk i app/api/squash/bookings/route.ts) og gjelder ALLE
-- bookingtyper, ikke bare klippekort.
alter table booking_groups add column if not exists klippekort_id text references klippekort(id) on delete set null;
alter table booking_groups add column if not exists receipt_email text;

-- Samme RLS-begrunnelse som 0001_init.sql: appen bruker utelukkende
-- service_role server-side, men RLS skrus likevel på som et ekstra lag siden
-- ingen policies er definert.
alter table klippekort_batches enable row level security;
alter table klippekort         enable row level security;

grant select, insert, update, delete on table klippekort_batches to service_role;
grant select, insert, update, delete on table klippekort         to service_role;

-- Defensiv re-grant: 0007_add_tournaments_table.sql opprettet "tournaments"
-- uten noen tilhørende GRANT-setning (et ekte hull i den migrasjonen,
-- oppdaget ved gjennomgang her) – retter det opp nå i stedet for en egen,
-- forsinket migrasjon. "grant" er idempotent, så dette er trygt å kjøre selv
-- om tournaments-tabellen allerede skulle ha riktige rettigheter fra før.
grant select, insert, update, delete on table tournaments to service_role;
