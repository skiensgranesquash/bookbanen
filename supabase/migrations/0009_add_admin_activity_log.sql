-- Aktivitetslogg per administrator (se AdminActivityLogEntry i
-- lib/db/types.ts og lib/auth/activityLog.ts) - admin kan klikke seg inn på
-- en enkelt administrator i Administratorer-fanen (se
-- app/admin/account/AccountSettings.tsx) og se hva personen faktisk har
-- gjort: innlogginger, bookinger/avlysninger/endringer, blokkeringer, og
-- endringer av andre admin-brukere.
--
-- admin_id er BEVISST ikke en fremmednøkkel til admin_users (samme mønster
-- som klippekort.batch_id IKKE er brukt for batch_name-snapshotet) - en
-- administrator kan bli slettet senere, og loggen skal fortsatt vise HVEM
-- som gjorde hva (se admin_name, et snapshot tatt på logg-tidspunktet).
create table if not exists admin_activity_log (
  id           uuid primary key default gen_random_uuid(),
  admin_id     uuid not null,
  admin_name   text not null,
  action       text not null,
  description  text not null,
  target_id    text,
  created_at   timestamptz not null default now()
);

-- Brukt av "Se aktivitet"-siden for én administrator - nyeste først, per admin.
create index admin_activity_log_admin_id_idx on admin_activity_log (admin_id, created_at desc);

-- Samme RLS-begrunnelse som tidligere migrasjoner: appen bruker utelukkende
-- service_role server-side, men RLS skrus likevel på som et ekstra lag siden
-- ingen policies er definert.
alter table admin_activity_log enable row level security;

grant select, insert, update, delete on table admin_activity_log to service_role;
