-- RFP writer authority: durable transactional coordination (RFP-RECOVERY-04)
-- Apply to hosted Supabase only after release approval; safe for isolated acceptance databases.

do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    create role service_role noinherit;
  end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    create role anon noinherit;
  end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    create role authenticated noinherit;
  end if;
end
$$;

create schema if not exists rfp_authority;

revoke all on schema rfp_authority from public;
grant usage on schema rfp_authority to postgres, service_role;

create table if not exists rfp_authority.writer_state (
  id smallint primary key default 1 check (id = 1),
  mode text not null default 'paused' check (mode in ('paused', 'intelligence', 'manual')),
  owner text not null default '',
  window_id text not null default '',
  fence bigint not null default 0 check (fence >= 0),
  expires_at_ms bigint not null default 0,
  inflight_request_id text not null default '',
  uncertain_request_id text not null default '',
  uncertain_since_ms bigint not null default 0,
  updated_at timestamptz not null default clock_timestamp()
);

insert into rfp_authority.writer_state (id) values (1) on conflict (id) do nothing;

create table if not exists rfp_authority.mutation_audit (
  id bigint generated always as identity primary key,
  request_id text not null,
  owner text not null,
  window_id text not null default '',
  fence bigint not null,
  outcome text not null check (outcome in ('acquired', 'mutation_begin', 'committed', 'aborted', 'uncertain', 'reconciled', 'released', 'rejected')),
  detail text not null default '',
  recorded_at_ms bigint not null,
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists mutation_audit_request_id_idx on rfp_authority.mutation_audit (request_id);
create index if not exists mutation_audit_recorded_at_idx on rfp_authority.mutation_audit (recorded_at_ms desc);

alter table rfp_authority.writer_state enable row level security;
alter table rfp_authority.mutation_audit enable row level security;

revoke all on table rfp_authority.writer_state from public, anon, authenticated;
revoke all on table rfp_authority.mutation_audit from public, anon, authenticated;
grant select, insert, update, delete on table rfp_authority.writer_state to service_role;
grant select, insert on table rfp_authority.mutation_audit to service_role;