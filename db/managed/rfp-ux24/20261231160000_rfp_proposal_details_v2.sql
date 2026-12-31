-- =============================================================================
-- RFP-UX-24  Proposal details sidecar + v2 save RPC            (ADDITIVE ONLY)
-- =============================================================================
-- AUTHORED, NOT APPLIED. This file has never been run against any remote
-- database. It was written against the documented contract of the target
-- schema, not against a live connection.
--
-- Leaves untouched (no ALTER, no DROP, no REPLACE, no GRANT/REVOKE, no trigger,
-- no foreign key):
--   public.rfp_proposal_lifecycle
--   public.rfp_proposal_lifecycle_audit
--   public.rfp_save_proposal(text, integer, jsonb, text)
--
-- Creates:
--   public.rfp_proposal_details                  sidecar, one row per opportunity
--   public.rfp_proposal_details_audit            append-only audit of the sidecar
--   public.rfp_proposal_verified_history         verified-correspondence projection
--   public.rfp_proposal_details_violation(...)   internal validator, no grants
--   public.rfp_proposal_details_reject_mutation()  trigger guard
--   public.rfp_proposal_verified_history_reject_write()  trigger guard
--   public.rfp_save_proposal_details_v2(...)     SECURITY DEFINER, service_role only
--
-- Contains no data: no INSERT of rows, no backfill, no inferred records.
-- Run as ONE transaction (the migration runner does this); every statement
-- either lands together or not at all.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Preflight: refuse to install unless the documented legacy contract is
--    present and the installing role can use it. Read-only catalog checks.
-- -----------------------------------------------------------------------------
do $preflight$
declare
  v_missing text;
  v_proc    regprocedure;
begin
  if pg_catalog.to_regclass('public.rfp_proposal_lifecycle') is null then
    raise exception 'RFP-UX-24 preflight: public.rfp_proposal_lifecycle not found';
  end if;
  if pg_catalog.to_regclass('public.rfp_proposal_lifecycle_audit') is null then
    raise exception 'RFP-UX-24 preflight: public.rfp_proposal_lifecycle_audit not found';
  end if;

  select pg_catalog.string_agg(e.col || ' ' || e.typ, ', ')
    into v_missing
    from (values
            ('opportunity_id', 'text'),
            ('revision',       'integer'),
            ('record',         'jsonb'),
            ('updated_at',     'timestamp with time zone'),
            ('updated_by',     'text')
         ) as e(col, typ)
   where not exists (
           select 1
             from pg_catalog.pg_attribute a
            where a.attrelid = 'public.rfp_proposal_lifecycle'::regclass
              and a.attname  = e.col
              and not a.attisdropped
              and pg_catalog.format_type(a.atttypid, a.atttypmod) = e.typ);
  if v_missing is not null then
    raise exception 'RFP-UX-24 preflight: public.rfp_proposal_lifecycle lacks column(s): %', v_missing;
  end if;

  if not exists (
       select 1
         from pg_catalog.pg_index i
         join pg_catalog.pg_attribute a
           on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
        where i.indrelid = 'public.rfp_proposal_lifecycle'::regclass
          and i.indisprimary
          and i.indnatts = 1
          and a.attname = 'opportunity_id') then
    raise exception 'RFP-UX-24 preflight: public.rfp_proposal_lifecycle primary key is not (opportunity_id)';
  end if;

  v_proc := pg_catalog.to_regprocedure('public.rfp_save_proposal(text,integer,jsonb,text)');
  if v_proc is null then
    raise exception 'RFP-UX-24 preflight: public.rfp_save_proposal(text,integer,jsonb,text) not found';
  end if;
  if (select p.prorettype from pg_catalog.pg_proc p where p.oid = v_proc) <> 'jsonb'::regtype then
    raise exception 'RFP-UX-24 preflight: public.rfp_save_proposal does not return jsonb';
  end if;

  -- The v2 RPC runs as the role that installs this migration (its owner).
  if not pg_catalog.has_function_privilege(current_user, v_proc, 'EXECUTE') then
    raise exception 'RFP-UX-24 preflight: role % cannot EXECUTE public.rfp_save_proposal', current_user;
  end if;
  if not pg_catalog.has_table_privilege(current_user, 'public.rfp_proposal_lifecycle', 'SELECT')
     or not pg_catalog.has_table_privilege(current_user, 'public.rfp_proposal_lifecycle', 'UPDATE') then
    raise exception 'RFP-UX-24 preflight: role % needs SELECT and UPDATE (row lock) on public.rfp_proposal_lifecycle', current_user;
  end if;

  -- The new tables use FORCE ROW LEVEL SECURITY with no policies, so the owner
  -- must be able to bypass RLS or the definer RPC would see and write nothing.
  if not exists (select 1 from pg_catalog.pg_roles r
                  where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'RFP-UX-24 preflight: installing role % has neither SUPERUSER nor BYPASSRLS; forced RLS would block the definer RPC', current_user;
  end if;

  select pg_catalog.string_agg(n, ', ') into v_missing
    from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as n
   where not exists (select 1 from pg_catalog.pg_roles r where r.rolname = n);
  if v_missing is not null then
    raise exception 'RFP-UX-24 preflight: missing role(s): %', v_missing;
  end if;
end
$preflight$;


-- -----------------------------------------------------------------------------
-- 1. Sidecar: current details, one row per opportunity.
--    Deliberately NO foreign key to public.rfp_proposal_lifecycle: a foreign key
--    would change how the legacy table behaves and is locked.
-- -----------------------------------------------------------------------------
create table public.rfp_proposal_details (
  opportunity_id text        not null,
  base_revision  integer     not null,
  details        jsonb       not null,
  updated_at     timestamptz not null default pg_catalog.now(),
  updated_by     text        not null,
  constraint rfp_proposal_details_pkey primary key (opportunity_id),
  constraint rfp_proposal_details_base_revision_positive check (base_revision >= 1),
  constraint rfp_proposal_details_is_object check (pg_catalog.jsonb_typeof(details) = 'object'),
  constraint rfp_proposal_details_opportunity_matches
    check ((details ->> 'opportunityId') = opportunity_id),
  constraint rfp_proposal_details_revision_matches
    check ((details ->> 'baseRevision') = base_revision::text),
  constraint rfp_proposal_details_actor_present check (pg_catalog.btrim(updated_by) <> '')
);

comment on table public.rfp_proposal_details is
  'RFP-UX-24 sidecar to public.rfp_proposal_lifecycle. Written only by public.rfp_save_proposal_details_v2. base_revision is the lifecycle revision these details were saved with; a row whose base_revision differs from the lifecycle revision is stale and must be reconciled, never overwritten.';


-- -----------------------------------------------------------------------------
-- 2. Append-only audit of the sidecar.
-- -----------------------------------------------------------------------------
create table public.rfp_proposal_details_audit (
  audit_id       bigint generated always as identity,
  opportunity_id text        not null,
  base_revision  integer     not null,
  actor          text        not null,
  prior_details  jsonb,
  details        jsonb       not null,
  created_at     timestamptz not null default pg_catalog.now(),
  constraint rfp_proposal_details_audit_pkey primary key (audit_id),
  constraint rfp_proposal_details_audit_one_per_revision unique (opportunity_id, base_revision),
  constraint rfp_proposal_details_audit_base_revision_positive check (base_revision >= 1),
  constraint rfp_proposal_details_audit_actor_present check (pg_catalog.btrim(actor) <> ''),
  constraint rfp_proposal_details_audit_details_is_object
    check (pg_catalog.jsonb_typeof(details) = 'object'),
  constraint rfp_proposal_details_audit_prior_is_object
    check (prior_details is null or pg_catalog.jsonb_typeof(prior_details) = 'object')
);

comment on table public.rfp_proposal_details_audit is
  'RFP-UX-24 append-only audit of public.rfp_proposal_details. One row per (opportunity_id, base_revision). UPDATE, DELETE and TRUNCATE are rejected by trigger for every role.';


-- -----------------------------------------------------------------------------
-- 3. Verified-correspondence history projection.
--    Holds only: an opaque receipt reference, a kind, a date, and the canonical
--    (opportunity_id, base_revision) it is tied to. No tokens, no mailbox or
--    thread identifiers, no message text. Nothing in this migration can write
--    to it; writes are reserved for a later Phase 2D certified-authorization
--    migration, which must replace the guard trigger below on purpose.
-- -----------------------------------------------------------------------------
create table public.rfp_proposal_verified_history (
  history_id     bigint generated always as identity,
  opportunity_id text        not null,
  base_revision  integer     not null,
  kind           text        not null,
  receipt_ref    text        not null,
  occurred_on    date        not null,
  recorded_at    timestamptz not null default pg_catalog.now(),
  constraint rfp_proposal_verified_history_pkey primary key (history_id),
  constraint rfp_proposal_verified_history_receipt_unique unique (receipt_ref),
  constraint rfp_proposal_verified_history_base_revision_positive check (base_revision >= 1),
  constraint rfp_proposal_verified_history_kind_known
    check (kind in ('issuer-submission', 'issuer-response', 'verified-follow-up')),
  constraint rfp_proposal_verified_history_receipt_opaque
    check (receipt_ref ~ '^[A-Za-z0-9_-]{16,128}$')
);

-- At most one original (issuer-submission) per opportunity.
create unique index rfp_proposal_verified_history_one_original
  on public.rfp_proposal_verified_history (opportunity_id)
  where kind = 'issuer-submission';

create index rfp_proposal_verified_history_opportunity_revision_idx
  on public.rfp_proposal_verified_history (opportunity_id, base_revision);

comment on table public.rfp_proposal_verified_history is
  'RFP-UX-24 read-only projection of verified correspondence. receipt_ref is an opaque reference only. All INSERT/UPDATE/DELETE/TRUNCATE are rejected by trigger until a Phase 2D certified-authorization migration provides the single write path.';


-- -----------------------------------------------------------------------------
-- 4. Guards.
-- -----------------------------------------------------------------------------
create function public.rfp_proposal_details_reject_mutation()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  raise exception 'rfp_details_v2: % on %.% is not allowed (append-only)',
    tg_op, tg_table_schema, tg_table_name
    using errcode = 'RFP06';
end
$fn$;

create function public.rfp_proposal_verified_history_reject_write()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  raise exception 'rfp_details_v2: % on %.% is not allowed (writes reserved for Phase 2D certified authorization)',
    tg_op, tg_table_schema, tg_table_name
    using errcode = 'RFP06';
end
$fn$;

create trigger rfp_proposal_details_audit_no_update_delete
  before update or delete on public.rfp_proposal_details_audit
  for each row execute function public.rfp_proposal_details_reject_mutation();

create trigger rfp_proposal_details_audit_no_truncate
  before truncate on public.rfp_proposal_details_audit
  for each statement execute function public.rfp_proposal_details_reject_mutation();

-- The sidecar is updated in place by the v2 RPC, but rows are never removed.
create trigger rfp_proposal_details_no_delete
  before delete on public.rfp_proposal_details
  for each row execute function public.rfp_proposal_details_reject_mutation();

create trigger rfp_proposal_details_no_truncate
  before truncate on public.rfp_proposal_details
  for each statement execute function public.rfp_proposal_details_reject_mutation();

create trigger rfp_proposal_verified_history_no_row_write
  before insert or update or delete on public.rfp_proposal_verified_history
  for each row execute function public.rfp_proposal_verified_history_reject_write();

create trigger rfp_proposal_verified_history_no_truncate
  before truncate on public.rfp_proposal_verified_history
  for each statement execute function public.rfp_proposal_verified_history_reject_write();


-- -----------------------------------------------------------------------------
-- 5. Internal validator. Returns NULL when p_details is a valid details object
--    for (p_opportunity_id, p_base_revision) alongside canonical record
--    p_record, otherwise a short reason code. Used for both the proposed and
--    the previously stored details. No role is granted EXECUTE.
-- -----------------------------------------------------------------------------
create function public.rfp_proposal_details_violation(
  p_details        jsonb,
  p_opportunity_id text,
  p_base_revision  integer,
  p_record         jsonb
)
returns text
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_status text;
  v_stage  text;
  v_method jsonb;
  v_url    jsonb;
begin
  if p_details is null or pg_catalog.jsonb_typeof(p_details) is distinct from 'object' then
    return 'details_not_object';
  end if;

  if not (p_details ?& array['opportunityId', 'baseRevision', 'stage',
                             'submissionMethod', 'proposalDocumentUrl'])
     or (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(p_details)) <> 5 then
    return 'details_keys_not_exact';
  end if;

  if pg_catalog.jsonb_typeof(p_details -> 'opportunityId') <> 'string'
     or (p_details ->> 'opportunityId') is distinct from p_opportunity_id then
    return 'details_opportunity_mismatch';
  end if;

  -- Text comparison on purpose: 2.0, 2e0 and "2" are all rejected for revision 2.
  if pg_catalog.jsonb_typeof(p_details -> 'baseRevision') <> 'number'
     or (p_details -> 'baseRevision')::text is distinct from p_base_revision::text then
    return 'details_base_revision_mismatch';
  end if;

  if p_record is null
     or pg_catalog.jsonb_typeof(p_record) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_record -> 'status') is distinct from 'string' then
    return 'record_status_not_canonical';
  end if;
  v_status := p_record ->> 'status';
  if v_status not in ('draft', 'submitted', 'won', 'lost', 'withdrawn') then
    return 'record_status_not_canonical';
  end if;

  if pg_catalog.jsonb_typeof(p_details -> 'stage') <> 'string' then
    return 'details_stage_invalid';
  end if;
  v_stage := p_details ->> 'stage';
  if not (case v_status
            when 'draft'     then v_stage in ('in-development', 'awaiting-approval', 'ready-to-submit')
            when 'submitted' then v_stage in ('submitted', 'awaiting-decision', 'shortlisted')
            else v_stage = v_status          -- won / lost / withdrawn
          end) then
    return 'details_stage_not_allowed_for_status';
  end if;

  v_method := p_details -> 'submissionMethod';
  if pg_catalog.jsonb_typeof(v_method) = 'null' then
    null;
  elsif pg_catalog.jsonb_typeof(v_method) = 'string'
        and (v_method #>> '{}') in ('email', 'issuer-portal', 'in-person', 'postal', 'other') then
    if pg_catalog.jsonb_typeof(p_record -> 'submittedOn') is distinct from 'string'
       or pg_catalog.btrim(p_record ->> 'submittedOn') = '' then
      return 'details_submission_method_without_submitted_on';
    end if;
  else
    return 'details_submission_method_invalid';
  end if;

  v_url := p_details -> 'proposalDocumentUrl';
  if pg_catalog.jsonb_typeof(v_url) = 'null' then
    null;
  elsif pg_catalog.jsonb_typeof(v_url) = 'string'
        and pg_catalog.char_length(v_url #>> '{}') > 2048 then
    return 'details_document_url_too_long';
  elsif pg_catalog.jsonb_typeof(v_url) = 'string'
        and (   (v_url #>> '{}') ~ '^https://docs\.google\.com/document/d/[A-Za-z0-9_-]+/edit$'
             or (v_url #>> '{}') ~ '^https://drive\.google\.com/file/d/[A-Za-z0-9_-]+/view$') then
    null;
  else
    return 'details_document_url_invalid';
  end if;

  return null;
end
$fn$;


-- -----------------------------------------------------------------------------
-- 6. v2 save RPC. Saves the canonical record through the UNCHANGED legacy RPC
--    and the details sidecar in the same transaction, or nothing at all.
--
--    SQLSTATEs raised here:
--      RFP01  revision conflict (base or sidecar moved; re-read, do not replay)
--      RFP02  reconciliation required (sidecar stale, orphaned or inconsistent)
--      RFP03  invalid input
--      RFP04  immutable or terminal details would change
--      RFP05  legacy RPC result did not match what was asked for
--      RFP06  (triggers) forbidden write on audit / history / sidecar delete
--    Errors raised by public.rfp_save_proposal itself pass through unchanged.
--    There is no EXCEPTION handler in this function: any error aborts the whole
--    call, including the legacy base write and its audit row.
-- -----------------------------------------------------------------------------
create function public.rfp_save_proposal_details_v2(
  p_opportunity_id    text,
  p_expected_revision integer,
  p_record            jsonb,
  p_details           jsonb,
  p_actor             text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_next        integer;
  v_base        public.rfp_proposal_lifecycle%rowtype;
  v_base_found  boolean;
  v_prev        public.rfp_proposal_details%rowtype;
  v_prev_found  boolean;
  v_last_audit  public.rfp_proposal_details_audit%rowtype;
  v_violation   text;
  v_saved       jsonb;
  v_rows        integer;
begin
  -- 6.1 Arguments -------------------------------------------------------------
  if p_opportunity_id is null or pg_catalog.btrim(p_opportunity_id) = '' then
    raise exception 'rfp_details_v2: opportunity_id_required' using errcode = 'RFP03';
  end if;
  if p_actor is null or pg_catalog.btrim(p_actor) = '' then
    raise exception 'rfp_details_v2: actor_required' using errcode = 'RFP03';
  end if;
  -- Upper bound checked BEFORE the increment below, so expected + 1 can never
  -- overflow integer.
  if p_expected_revision is null
     or p_expected_revision < 0
     or p_expected_revision >= 2147483647 then
    raise exception 'rfp_details_v2: expected_revision_invalid' using errcode = 'RFP03';
  end if;
  if p_record is null or p_details is null then
    raise exception 'rfp_details_v2: record_and_details_required' using errcode = 'RFP03';
  end if;

  v_next := p_expected_revision + 1;

  -- 6.2 Proposed canonical record: only what v2 itself relies on. Full
  --     validation of the record stays with the legacy RPC.
  if pg_catalog.jsonb_typeof(p_record) <> 'object'
     or not (p_record ?& array['opportunityId', 'revision', 'status', 'ownerId',
                               'submittedOn', 'expectedDecisionOn', 'resolvedOn',
                               'lastFollowUpOn', 'correspondenceRef', 'followUpDays'])
     or (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(p_record)) <> 10 then
    raise exception 'rfp_details_v2: record_keys_not_exact' using errcode = 'RFP03';
  end if;
  if pg_catalog.jsonb_typeof(p_record -> 'opportunityId') <> 'string'
     or (p_record ->> 'opportunityId') <> p_opportunity_id then
    raise exception 'rfp_details_v2: record_opportunity_mismatch' using errcode = 'RFP03';
  end if;
  if pg_catalog.jsonb_typeof(p_record -> 'revision') <> 'number'
     or (p_record -> 'revision')::text <> v_next::text then
    raise exception 'rfp_details_v2: record_revision_must_be_expected_plus_one' using errcode = 'RFP03';
  end if;

  -- 6.3 Serialise v2 callers per opportunity. Covers revision zero, where no
  --     base row exists to lock; the legacy RPC's own CAS still protects
  --     against a concurrent legacy writer.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('public.rfp_proposal_details:' || p_opportunity_id, 0));

  -- 6.4 Lock the base row, then read it --------------------------------------
  select b.* into v_base
    from public.rfp_proposal_lifecycle b
   where b.opportunity_id = p_opportunity_id
     for update;
  v_base_found := found;

  if v_base_found then
    if v_base.revision is distinct from p_expected_revision then
      raise exception 'rfp_details_v2: revision_conflict (expected %, base is at %)',
        p_expected_revision, v_base.revision using errcode = 'RFP01';
    end if;
  elsif p_expected_revision <> 0 then
    raise exception 'rfp_details_v2: revision_conflict (expected %, no base record)',
      p_expected_revision using errcode = 'RFP01';
  end if;

  -- 6.5 Previous sidecar must be aligned with the base, and itself valid ------
  select d.* into v_prev
    from public.rfp_proposal_details d
   where d.opportunity_id = p_opportunity_id
     for update;
  v_prev_found := found;

  select a.* into v_last_audit
    from public.rfp_proposal_details_audit a
   where a.opportunity_id = p_opportunity_id
   order by a.base_revision desc
   limit 1;

  if v_prev_found then
    if not v_base_found then
      raise exception 'rfp_details_v2: reconciliation_required (details exist without a base record)'
        using errcode = 'RFP02';
    end if;
    if v_prev.base_revision <> v_base.revision then
      raise exception 'rfp_details_v2: reconciliation_required (details at base revision %, base is at %)',
        v_prev.base_revision, v_base.revision using errcode = 'RFP02';
    end if;
    v_violation := public.rfp_proposal_details_violation(
      v_prev.details, p_opportunity_id, v_base.revision, v_base.record);
    if v_violation is not null then
      raise exception 'rfp_details_v2: reconciliation_required (stored details invalid: %)', v_violation
        using errcode = 'RFP02';
    end if;
    if v_last_audit.audit_id is null
       or v_last_audit.base_revision <> v_prev.base_revision
       or v_last_audit.details <> v_prev.details then
      raise exception 'rfp_details_v2: reconciliation_required (details do not match their latest audit row)'
        using errcode = 'RFP02';
    end if;
  elsif v_last_audit.audit_id is not null then
    raise exception 'rfp_details_v2: reconciliation_required (details audit exists without details)'
      using errcode = 'RFP02';
  end if;

  -- 6.6 Proposed details -------------------------------------------------------
  v_violation := public.rfp_proposal_details_violation(
    p_details, p_opportunity_id, v_next, p_record);
  if v_violation is not null then
    raise exception 'rfp_details_v2: %', v_violation using errcode = 'RFP03';
  end if;

  -- A recorded submission method never changes.
  if v_prev_found
     and pg_catalog.jsonb_typeof(v_prev.details -> 'submissionMethod') <> 'null'
     and (p_details -> 'submissionMethod') <> (v_prev.details -> 'submissionMethod') then
    raise exception 'rfp_details_v2: submission_method_immutable' using errcode = 'RFP04';
  end if;

  -- Once the stored base record is terminal, the routine path may only carry
  -- existing details forward unchanged. It may not create the first details
  -- for a terminal record either: with no sidecar there is nothing to
  -- preserve, so that is a correction. The separately audited correction path
  -- is intentionally not part of this migration.
  if v_base_found and (v_base.record ->> 'status') in ('won', 'lost', 'withdrawn') then
    if not v_prev_found then
      raise exception 'rfp_details_v2: terminal_details_require_audited_correction (no details exist for this terminal record)'
        using errcode = 'RFP04';
    end if;
    if (p_details -> 'stage')               <> (v_prev.details -> 'stage')
       or (p_details -> 'submissionMethod')    <> (v_prev.details -> 'submissionMethod')
       or (p_details -> 'proposalDocumentUrl') <> (v_prev.details -> 'proposalDocumentUrl') then
      raise exception 'rfp_details_v2: terminal_details_locked' using errcode = 'RFP04';
    end if;
  end if;

  -- 6.7 Canonical save through the unchanged legacy RPC, same transaction -----
  v_saved := public.rfp_save_proposal(p_opportunity_id, p_expected_revision, p_record, p_actor);

  if v_saved is null or v_saved <> p_record then
    raise exception 'rfp_details_v2: legacy_result_mismatch (returned record differs from the submitted record)'
      using errcode = 'RFP05';
  end if;

  select b.* into v_base
    from public.rfp_proposal_lifecycle b
   where b.opportunity_id = p_opportunity_id
     for update;
  if not found
     or v_base.revision is distinct from v_next
     or v_base.record is distinct from v_saved then
    raise exception 'rfp_details_v2: legacy_result_mismatch (stored base record differs from the returned record)'
      using errcode = 'RFP05';
  end if;

  -- 6.8 Sidecar compare-and-set, then audit ------------------------------------
  if v_prev_found then
    update public.rfp_proposal_details d
       set base_revision = v_next,
           details       = p_details,
           updated_at    = pg_catalog.now(),
           updated_by    = p_actor
     where d.opportunity_id = p_opportunity_id
       and d.base_revision  = v_prev.base_revision;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'rfp_details_v2: revision_conflict (details moved during save)' using errcode = 'RFP01';
    end if;
  else
    insert into public.rfp_proposal_details (opportunity_id, base_revision, details, updated_by)
    values (p_opportunity_id, v_next, p_details, p_actor);
  end if;

  insert into public.rfp_proposal_details_audit
    (opportunity_id, base_revision, actor, prior_details, details)
  values
    (p_opportunity_id, v_next, p_actor,
     case when v_prev_found then v_prev.details end,
     p_details);

  return pg_catalog.jsonb_build_object('record', v_saved, 'details', p_details);
end
$fn$;

comment on function public.rfp_save_proposal_details_v2(text, integer, jsonb, jsonb, text) is
  'RFP-UX-24. Saves a canonical proposal record through the unchanged public.rfp_save_proposal and its details sidecar in one transaction. Returns {"record": ..., "details": ...}. service_role only.';


-- -----------------------------------------------------------------------------
-- 7. Row level security: enabled and forced, with no policies at all.
-- -----------------------------------------------------------------------------
alter table public.rfp_proposal_details          enable row level security;
alter table public.rfp_proposal_details          force  row level security;
alter table public.rfp_proposal_details_audit    enable row level security;
alter table public.rfp_proposal_details_audit    force  row level security;
alter table public.rfp_proposal_verified_history enable row level security;
alter table public.rfp_proposal_verified_history force  row level security;


-- -----------------------------------------------------------------------------
-- 8. Privileges. Start from nothing (this also undoes any default privileges
--    the platform hands out on new objects), then grant the minimum.
--    service_role: read the three tables, execute the v2 RPC. No INSERT,
--    UPDATE, DELETE or TRUNCATE on any table for any API role.
-- -----------------------------------------------------------------------------
revoke all on table public.rfp_proposal_details          from public, anon, authenticated, service_role;
revoke all on table public.rfp_proposal_details_audit    from public, anon, authenticated, service_role;
revoke all on table public.rfp_proposal_verified_history from public, anon, authenticated, service_role;

revoke all on sequence public.rfp_proposal_details_audit_audit_id_seq
  from public, anon, authenticated, service_role;
revoke all on sequence public.rfp_proposal_verified_history_history_id_seq
  from public, anon, authenticated, service_role;

revoke all on function public.rfp_proposal_details_violation(jsonb, text, integer, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.rfp_proposal_details_reject_mutation()
  from public, anon, authenticated, service_role;
revoke all on function public.rfp_proposal_verified_history_reject_write()
  from public, anon, authenticated, service_role;
revoke all on function public.rfp_save_proposal_details_v2(text, integer, jsonb, jsonb, text)
  from public, anon, authenticated, service_role;

grant select on table public.rfp_proposal_details          to service_role;
grant select on table public.rfp_proposal_details_audit    to service_role;
grant select on table public.rfp_proposal_verified_history to service_role;

grant execute on function public.rfp_save_proposal_details_v2(text, integer, jsonb, jsonb, text)
  to service_role;
