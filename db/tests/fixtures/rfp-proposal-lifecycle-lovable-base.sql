-- RFP-ENH-02 Phase 2B: shared proposal lifecycle (additive, isolated).
-- Writes happen only through public.rfp_save_proposal (compare-and-swap on revision).

create table public.rfp_proposal_lifecycle (
  opportunity_id text primary key
    constraint rfp_proposal_lifecycle_opportunity_id_format
      check (opportunity_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  revision integer not null
    constraint rfp_proposal_lifecycle_revision_positive
      check (revision > 0),
  record jsonb not null
    constraint rfp_proposal_lifecycle_record_matches_columns
      check (
        coalesce(
          jsonb_typeof(record) = 'object'
          and jsonb_typeof(record -> 'opportunityId') = 'string'
          and record ->> 'opportunityId' = opportunity_id
          and jsonb_typeof(record -> 'revision') = 'number'
          and record -> 'revision' = to_jsonb(revision),
          false
        )
      ),
  updated_at timestamptz not null default now(),
  updated_by text not null
    constraint rfp_proposal_lifecycle_updated_by_format
      check (
        length(updated_by) between 1 and 254
        and updated_by = btrim(updated_by)
        and updated_by !~ '[[:cntrl:]]'
      )
);

create table public.rfp_proposal_lifecycle_audit (
  opportunity_id text not null
    constraint rfp_proposal_lifecycle_audit_opportunity_id_format
      check (opportunity_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  revision integer not null
    constraint rfp_proposal_lifecycle_audit_revision_positive
      check (revision > 0),
  actor text not null
    constraint rfp_proposal_lifecycle_audit_actor_format
      check (
        length(actor) between 1 and 254
        and actor = btrim(actor)
        and actor !~ '[[:cntrl:]]'
      ),
  prior_record jsonb
    constraint rfp_proposal_lifecycle_audit_prior_object
      check (prior_record is null or jsonb_typeof(prior_record) = 'object'),
  record jsonb not null
    constraint rfp_proposal_lifecycle_audit_record_matches_columns
      check (
        coalesce(
          jsonb_typeof(record) = 'object'
          and record ->> 'opportunityId' = opportunity_id
          and record -> 'revision' = to_jsonb(revision),
          false
        )
      ),
  created_at timestamptz not null default now(),
  constraint rfp_proposal_lifecycle_audit_pkey primary key (opportunity_id, revision),
  constraint rfp_proposal_lifecycle_audit_prior_only_after_first
    check ((revision = 1) = (prior_record is null))
);

-- Append-only enforcement for the audit table, independent of grants.
create function public.rfp_proposal_lifecycle_audit_reject_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'rfp_proposal_lifecycle_audit is append-only'
    using errcode = '42501';
end;
$$;

create trigger rfp_proposal_lifecycle_audit_no_update_delete
  before update or delete on public.rfp_proposal_lifecycle_audit
  for each row execute function public.rfp_proposal_lifecycle_audit_reject_change();

create trigger rfp_proposal_lifecycle_audit_no_truncate
  before truncate on public.rfp_proposal_lifecycle_audit
  for each statement execute function public.rfp_proposal_lifecycle_audit_reject_change();

-- Strict deny: no policies; only service_role may read; nobody writes directly.
revoke all on table public.rfp_proposal_lifecycle from public, anon, authenticated, service_role;
revoke all on table public.rfp_proposal_lifecycle_audit from public, anon, authenticated, service_role;
grant select on table public.rfp_proposal_lifecycle to service_role;
grant select on table public.rfp_proposal_lifecycle_audit to service_role;

alter table public.rfp_proposal_lifecycle enable row level security;
alter table public.rfp_proposal_lifecycle_audit enable row level security;

-- Atomic compare-and-swap save with same-transaction audit.
create function public.rfp_save_proposal(
  p_opportunity_id text,
  p_expected_revision integer,
  p_record jsonb,
  p_actor text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_revision integer;
  v_prior jsonb;
  v_rows integer;
  v_now timestamptz := now();
begin
  if p_opportunity_id is null
    or p_opportunity_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' then
    raise exception 'invalid opportunity id' using errcode = '22023';
  end if;

  if p_actor is null
    or length(p_actor) not between 1 and 254
    or p_actor <> btrim(p_actor)
    or p_actor ~ '[[:cntrl:]]' then
    raise exception 'invalid actor' using errcode = '22023';
  end if;

  if p_expected_revision is null
    or p_expected_revision < 0
    or p_expected_revision >= 2147483647 then
    raise exception 'invalid expected revision' using errcode = '22023';
  end if;

  v_new_revision := p_expected_revision + 1;

  if p_record is null or jsonb_typeof(p_record) is distinct from 'object' then
    raise exception 'record must be a JSON object' using errcode = '22023';
  end if;

  if octet_length(p_record::text) > 262144 then
    raise exception 'record too large' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'opportunityId') is distinct from 'string'
    or (p_record ->> 'opportunityId') is distinct from p_opportunity_id then
    raise exception 'record.opportunityId must equal the opportunity id' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'revision') is distinct from 'number'
    or (p_record -> 'revision') is distinct from to_jsonb(v_new_revision) then
    raise exception 'record.revision must equal expected revision + 1' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'status') is distinct from 'string'
    or (p_record ->> 'status') not in (
      'not_started', 'drafting', 'in_review', 'ready_to_submit',
      'submitted', 'awarded', 'not_awarded', 'withdrawn'
    ) then
    raise exception 'record.status is missing or not allowed' using errcode = '22023';
  end if;

  if p_expected_revision = 0 then
    insert into public.rfp_proposal_lifecycle
      (opportunity_id, revision, record, updated_at, updated_by)
    values
      (p_opportunity_id, v_new_revision, p_record, v_now, p_actor)
    on conflict (opportunity_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;
    v_prior := null;
  else
    select l.record into v_prior
    from public.rfp_proposal_lifecycle l
    where l.opportunity_id = p_opportunity_id
      and l.revision = p_expected_revision
    for update;
    if not found then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;

    update public.rfp_proposal_lifecycle l
    set revision = v_new_revision,
        record = p_record,
        updated_at = v_now,
        updated_by = p_actor
    where l.opportunity_id = p_opportunity_id
      and l.revision = p_expected_revision;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;
  end if;

  insert into public.rfp_proposal_lifecycle_audit
    (opportunity_id, revision, actor, prior_record, record, created_at)
  values
    (p_opportunity_id, v_new_revision, p_actor, v_prior, p_record, v_now);

  return p_record;
end;
$$;

revoke all on function public.rfp_save_proposal(text, integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.rfp_proposal_lifecycle_audit_reject_change() from public, anon, authenticated, service_role;
grant execute on function public.rfp_save_proposal(text, integer, jsonb, text) to service_role;

-- RFP-ENH-02 Phase 2B corrective migration: align with the verified Phase 2A record contract.
-- Additive: no rows touched, audit protections unchanged.

alter table public.rfp_proposal_lifecycle
  drop constraint rfp_proposal_lifecycle_opportunity_id_format,
  add constraint rfp_proposal_lifecycle_opportunity_id_trimmed
    check (length(opportunity_id) between 1 and 256 and opportunity_id !~ '^\s|\s$');

alter table public.rfp_proposal_lifecycle_audit
  drop constraint rfp_proposal_lifecycle_audit_opportunity_id_format,
  add constraint rfp_proposal_lifecycle_audit_opportunity_id_trimmed
    check (length(opportunity_id) between 1 and 256 and opportunity_id !~ '^\s|\s$');

-- Defense in depth; NOT VALID so pre-correction synthetic rows are left untouched.
alter table public.rfp_proposal_lifecycle
  add constraint rfp_proposal_lifecycle_status_enum
    check (coalesce(record ->> 'status' in ('draft', 'submitted', 'won', 'lost', 'withdrawn'), false)) not valid;

create or replace function public.rfp_save_proposal(
  p_opportunity_id text,
  p_expected_revision integer,
  p_record jsonb,
  p_actor text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_keys constant text[] := array[
    'opportunityId', 'revision', 'status', 'ownerId', 'submittedOn',
    'expectedDecisionOn', 'resolvedOn', 'lastFollowUpOn', 'correspondenceRef', 'followUpDays'
  ];
  v_new_revision integer;
  v_record jsonb;
  v_prior jsonb;
  v_prior_status text;
  v_status text;
  v_key text;
  v_text text;
  v_date date;
  v_submitted date;
  v_expected date;
  v_resolved date;
  v_follow_up date;
  v_today_et date := (now() at time zone 'America/New_York')::date;
  v_rows integer;
  v_now timestamptz := now();
begin
  -- Arguments.
  if p_opportunity_id is null
    or length(p_opportunity_id) not between 1 and 256
    or p_opportunity_id ~ '^\s|\s$' then
    raise exception 'invalid opportunity id' using errcode = '22023';
  end if;

  if p_actor is null
    or length(p_actor) not between 1 and 254
    or p_actor <> btrim(p_actor)
    or p_actor ~ '[[:cntrl:]]' then
    raise exception 'invalid actor' using errcode = '22023';
  end if;

  if p_expected_revision is null
    or p_expected_revision < 0
    or p_expected_revision >= 2147483647 then
    raise exception 'invalid expected revision' using errcode = '22023';
  end if;
  v_new_revision := p_expected_revision + 1;

  -- Exact record shape.
  if p_record is null or jsonb_typeof(p_record) is distinct from 'object' then
    raise exception 'record must be a JSON object' using errcode = '22023';
  end if;
  if octet_length(p_record::text) > 262144 then
    raise exception 'record too large' using errcode = '22023';
  end if;
  if not (p_record ?& c_keys)
    or (select count(*) from jsonb_object_keys(p_record)) <> array_length(c_keys, 1) then
    raise exception 'record must contain exactly the contract keys' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'opportunityId') is distinct from 'string'
    or (p_record ->> 'opportunityId') is distinct from p_opportunity_id then
    raise exception 'record.opportunityId must equal the opportunity id' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'revision') is distinct from 'number'
    or (p_record ->> 'revision') !~ '^[0-9]{1,10}$'
    or (p_record ->> 'revision')::numeric <> p_expected_revision then
    raise exception 'record.revision must be the nonnegative integer expected revision' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'status') is distinct from 'string'
    or (p_record ->> 'status') not in ('draft', 'submitted', 'won', 'lost', 'withdrawn') then
    raise exception 'record.status is not allowed' using errcode = '22023';
  end if;
  v_status := p_record ->> 'status';

  foreach v_key in array array['ownerId', 'correspondenceRef'] loop
    if jsonb_typeof(p_record -> v_key) = 'null' then
      continue;
    end if;
    if jsonb_typeof(p_record -> v_key) is distinct from 'string'
      or length(p_record ->> v_key) > 256
      or (p_record ->> v_key) ~ '^\s|\s$' then
      raise exception 'record.% must be null or a trimmed string of at most 256 characters', v_key
        using errcode = '22023';
    end if;
  end loop;

  if jsonb_typeof(p_record -> 'followUpDays') is distinct from 'number'
    or (p_record ->> 'followUpDays') !~ '^[0-9]{1,2}$'
    or (p_record ->> 'followUpDays')::integer not between 1 and 90 then
    raise exception 'record.followUpDays must be an integer from 1 to 90' using errcode = '22023';
  end if;

  foreach v_key in array array['submittedOn', 'expectedDecisionOn', 'resolvedOn', 'lastFollowUpOn'] loop
    v_date := null;
    if jsonb_typeof(p_record -> v_key) <> 'null' then
      v_text := p_record ->> v_key;
      if jsonb_typeof(p_record -> v_key) is distinct from 'string'
        or v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'record.% must be null or YYYY-MM-DD', v_key using errcode = '22023';
      end if;
      begin
        v_date := v_text::date;
      exception when others then
        raise exception 'record.% is not a real calendar date', v_key using errcode = '22023';
      end;
      if to_char(v_date, 'YYYY-MM-DD') is distinct from v_text then
        raise exception 'record.% is not a real calendar date', v_key using errcode = '22023';
      end if;
    end if;
    case v_key
      when 'submittedOn' then v_submitted := v_date;
      when 'expectedDecisionOn' then v_expected := v_date;
      when 'resolvedOn' then v_resolved := v_date;
      else v_follow_up := v_date;
    end case;
  end loop;

  -- Status and date rules.
  if v_status in ('submitted', 'won', 'lost') and v_submitted is null then
    raise exception 'status % requires submittedOn', v_status using errcode = '22023';
  end if;
  if v_status = 'draft'
    and (v_submitted is not null or v_resolved is not null or v_follow_up is not null) then
    raise exception 'draft forbids submittedOn, resolvedOn and lastFollowUpOn' using errcode = '22023';
  end if;
  if v_status in ('won', 'lost', 'withdrawn') and v_resolved is null then
    raise exception 'status % requires resolvedOn', v_status using errcode = '22023';
  end if;
  if v_submitted > v_today_et or v_resolved > v_today_et or v_follow_up > v_today_et then
    raise exception 'actual dates cannot be in the future (Eastern Time)' using errcode = '22023';
  end if;
  if v_resolved < v_submitted or v_follow_up < v_submitted then
    raise exception 'actual dates cannot precede submittedOn' using errcode = '22023';
  end if;
  if v_expected < v_submitted then
    raise exception 'expectedDecisionOn cannot precede submittedOn' using errcode = '22023';
  end if;
  if v_follow_up > v_resolved then
    raise exception 'lastFollowUpOn cannot be after resolvedOn' using errcode = '22023';
  end if;

  v_record := p_record || jsonb_build_object('revision', v_new_revision);

  if p_expected_revision = 0 then
    -- A new record starts from draft.
    if v_status not in ('draft', 'submitted', 'withdrawn') then
      raise exception 'status transition not allowed' using errcode = '22023';
    end if;
    -- Server gate: the routine save never records correspondence or follow-ups.
    if jsonb_typeof(p_record -> 'correspondenceRef') <> 'null'
      or jsonb_typeof(p_record -> 'lastFollowUpOn') <> 'null' then
      raise exception 'correspondenceRef and lastFollowUpOn cannot be changed by this save'
        using errcode = '22023';
    end if;

    insert into public.rfp_proposal_lifecycle
      (opportunity_id, revision, record, updated_at, updated_by)
    values
      (p_opportunity_id, v_new_revision, v_record, v_now, p_actor)
    on conflict (opportunity_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;
    v_prior := null;
  else
    select l.record into v_prior
    from public.rfp_proposal_lifecycle l
    where l.opportunity_id = p_opportunity_id
      and l.revision = p_expected_revision
    for update;
    if not found then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;

    v_prior_status := v_prior ->> 'status';
    if not coalesce(
      case v_prior_status
        when 'draft' then v_status in ('draft', 'submitted', 'withdrawn')
        when 'submitted' then v_status in ('submitted', 'won', 'lost', 'withdrawn')
        when 'won' then v_status = 'won'
        when 'lost' then v_status = 'lost'
        when 'withdrawn' then v_status = 'withdrawn'
        else false
      end,
      false
    ) then
      raise exception 'status transition not allowed' using errcode = '22023';
    end if;

    if (p_record -> 'correspondenceRef') is distinct from (v_prior -> 'correspondenceRef')
      or (p_record -> 'lastFollowUpOn') is distinct from (v_prior -> 'lastFollowUpOn') then
      raise exception 'correspondenceRef and lastFollowUpOn cannot be changed by this save'
        using errcode = '22023';
    end if;

    update public.rfp_proposal_lifecycle l
    set revision = v_new_revision,
        record = v_record,
        updated_at = v_now,
        updated_by = p_actor
    where l.opportunity_id = p_opportunity_id
      and l.revision = p_expected_revision;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;
  end if;

  insert into public.rfp_proposal_lifecycle_audit
    (opportunity_id, revision, actor, prior_record, record, created_at)
  values
    (p_opportunity_id, v_new_revision, p_actor, v_prior, v_record, v_now);

  return v_record;
end;
$$;

revoke all on function public.rfp_save_proposal(text, integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.rfp_save_proposal(text, integer, jsonb, text) to service_role;

-- RFP-ENH-02 Phase 2B final contract reconciliation.
-- Additive: replaces only the body of public.rfp_save_proposal; no rows touched.

create or replace function public.rfp_save_proposal(
  p_opportunity_id text,
  p_expected_revision integer,
  p_record jsonb,
  p_actor text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_keys constant text[] := array[
    'opportunityId', 'revision', 'status', 'ownerId', 'submittedOn',
    'expectedDecisionOn', 'resolvedOn', 'lastFollowUpOn', 'correspondenceRef', 'followUpDays'
  ];
  v_new_revision integer;
  v_prior jsonb;
  v_prior_status text;
  v_status text;
  v_key text;
  v_text text;
  v_date date;
  v_submitted date;
  v_expected date;
  v_resolved date;
  v_follow_up date;
  v_today_et date := (now() at time zone 'America/New_York')::date;
  v_rows integer;
  v_now timestamptz := now();
begin
  -- Arguments.
  if p_opportunity_id is null
    or length(p_opportunity_id) not between 1 and 256
    or p_opportunity_id ~ '^\s|\s$' then
    raise exception 'invalid opportunity id' using errcode = '22023';
  end if;

  if p_actor is null
    or length(p_actor) not between 1 and 254
    or p_actor <> btrim(p_actor)
    or p_actor ~ '[[:cntrl:]]' then
    raise exception 'invalid actor' using errcode = '22023';
  end if;

  if p_expected_revision is null
    or p_expected_revision < 0
    or p_expected_revision >= 2147483647 then
    raise exception 'invalid expected revision' using errcode = '22023';
  end if;
  v_new_revision := p_expected_revision + 1;

  -- Exact record shape.
  if p_record is null or jsonb_typeof(p_record) is distinct from 'object' then
    raise exception 'record must be a JSON object' using errcode = '22023';
  end if;
  if octet_length(p_record::text) > 262144 then
    raise exception 'record too large' using errcode = '22023';
  end if;
  if not (p_record ?& c_keys)
    or (select count(*) from jsonb_object_keys(p_record)) <> array_length(c_keys, 1) then
    raise exception 'record must contain exactly the contract keys' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'opportunityId') is distinct from 'string'
    or (p_record ->> 'opportunityId') is distinct from p_opportunity_id then
    raise exception 'record.opportunityId must equal the opportunity id' using errcode = '22023';
  end if;

  -- RPC boundary: the record is the proposed next record.
  if jsonb_typeof(p_record -> 'revision') is distinct from 'number'
    or (p_record ->> 'revision') !~ '^[0-9]{1,10}$'
    or (p_record ->> 'revision')::numeric <> v_new_revision then
    raise exception 'record.revision must equal expected revision + 1' using errcode = '22023';
  end if;

  if jsonb_typeof(p_record -> 'status') is distinct from 'string'
    or (p_record ->> 'status') not in ('draft', 'submitted', 'won', 'lost', 'withdrawn') then
    raise exception 'record.status is not allowed' using errcode = '22023';
  end if;
  v_status := p_record ->> 'status';

  foreach v_key in array array['ownerId', 'correspondenceRef'] loop
    if jsonb_typeof(p_record -> v_key) = 'null' then
      continue;
    end if;
    if jsonb_typeof(p_record -> v_key) is distinct from 'string'
      or length(p_record ->> v_key) not between 1 and 256
      or (p_record ->> v_key) ~ '^\s|\s$' then
      raise exception 'record.% must be null or a trimmed nonempty string of at most 256 characters', v_key
        using errcode = '22023';
    end if;
  end loop;

  if jsonb_typeof(p_record -> 'followUpDays') is distinct from 'number'
    or (p_record ->> 'followUpDays') !~ '^[0-9]{1,2}$'
    or (p_record ->> 'followUpDays')::integer not between 1 and 90 then
    raise exception 'record.followUpDays must be an integer from 1 to 90' using errcode = '22023';
  end if;

  foreach v_key in array array['submittedOn', 'expectedDecisionOn', 'resolvedOn', 'lastFollowUpOn'] loop
    v_date := null;
    if jsonb_typeof(p_record -> v_key) <> 'null' then
      v_text := p_record ->> v_key;
      if jsonb_typeof(p_record -> v_key) is distinct from 'string'
        or v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'record.% must be null or YYYY-MM-DD', v_key using errcode = '22023';
      end if;
      begin
        v_date := v_text::date;
      exception when others then
        raise exception 'record.% is not a real calendar date', v_key using errcode = '22023';
      end;
      if to_char(v_date, 'YYYY-MM-DD') is distinct from v_text then
        raise exception 'record.% is not a real calendar date', v_key using errcode = '22023';
      end if;
    end if;
    case v_key
      when 'submittedOn' then v_submitted := v_date;
      when 'expectedDecisionOn' then v_expected := v_date;
      when 'resolvedOn' then v_resolved := v_date;
      else v_follow_up := v_date;
    end case;
  end loop;

  -- Status and date rules.
  if v_status in ('submitted', 'won', 'lost') and v_submitted is null then
    raise exception 'status % requires submittedOn', v_status using errcode = '22023';
  end if;
  if v_status = 'draft' and (v_submitted is not null or v_follow_up is not null) then
    raise exception 'draft forbids submittedOn and lastFollowUpOn' using errcode = '22023';
  end if;
  if v_status in ('won', 'lost', 'withdrawn') and v_resolved is null then
    raise exception 'status % requires resolvedOn', v_status using errcode = '22023';
  end if;
  if v_status in ('draft', 'submitted') and v_resolved is not null then
    raise exception 'resolvedOn must be null for status %', v_status using errcode = '22023';
  end if;
  if v_submitted > v_today_et or v_resolved > v_today_et or v_follow_up > v_today_et then
    raise exception 'actual dates cannot be in the future (Eastern Time)' using errcode = '22023';
  end if;
  if v_resolved < v_submitted or v_follow_up < v_submitted then
    raise exception 'actual dates cannot precede submittedOn' using errcode = '22023';
  end if;
  if v_expected < v_submitted then
    raise exception 'expectedDecisionOn cannot precede submittedOn' using errcode = '22023';
  end if;
  if v_follow_up > v_resolved then
    raise exception 'lastFollowUpOn cannot be after resolvedOn' using errcode = '22023';
  end if;

  if p_expected_revision = 0 then
    -- A new record starts from draft.
    if v_status not in ('draft', 'submitted', 'withdrawn') then
      raise exception 'status transition not allowed' using errcode = '22023';
    end if;
    -- Server gate: the routine save never records correspondence or follow-ups.
    if jsonb_typeof(p_record -> 'correspondenceRef') <> 'null'
      or jsonb_typeof(p_record -> 'lastFollowUpOn') <> 'null' then
      raise exception 'correspondenceRef and lastFollowUpOn cannot be changed by this save'
        using errcode = '22023';
    end if;

    insert into public.rfp_proposal_lifecycle
      (opportunity_id, revision, record, updated_at, updated_by)
    values
      (p_opportunity_id, v_new_revision, p_record, v_now, p_actor)
    on conflict (opportunity_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;
    v_prior := null;
  else
    select l.record into v_prior
    from public.rfp_proposal_lifecycle l
    where l.opportunity_id = p_opportunity_id
      and l.revision = p_expected_revision
    for update;
    if not found then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;

    v_prior_status := v_prior ->> 'status';
    if not coalesce(
      case v_prior_status
        when 'draft' then v_status in ('draft', 'submitted', 'withdrawn')
        when 'submitted' then v_status in ('submitted', 'won', 'lost', 'withdrawn')
        when 'won' then v_status = 'won'
        when 'lost' then v_status = 'lost'
        when 'withdrawn' then v_status = 'withdrawn'
        else false
      end,
      false
    ) then
      raise exception 'status transition not allowed' using errcode = '22023';
    end if;

    -- Existing actual dates are immutable.
    if jsonb_typeof(v_prior -> 'submittedOn') = 'string'
      and (p_record -> 'submittedOn') is distinct from (v_prior -> 'submittedOn') then
      raise exception 'submittedOn is immutable once set' using errcode = '22023';
    end if;
    if jsonb_typeof(v_prior -> 'resolvedOn') = 'string'
      and (p_record -> 'resolvedOn') is distinct from (v_prior -> 'resolvedOn') then
      raise exception 'resolvedOn is immutable once set' using errcode = '22023';
    end if;

    -- Last follow-up never moves backward (or is cleared).
    if jsonb_typeof(v_prior -> 'lastFollowUpOn') = 'string'
      and (v_follow_up is null or (p_record ->> 'lastFollowUpOn') < (v_prior ->> 'lastFollowUpOn')) then
      raise exception 'lastFollowUpOn cannot move backward' using errcode = '22023';
    end if;

    -- Server gate: the routine save never records correspondence or follow-ups.
    if (p_record -> 'correspondenceRef') is distinct from (v_prior -> 'correspondenceRef')
      or (p_record -> 'lastFollowUpOn') is distinct from (v_prior -> 'lastFollowUpOn') then
      raise exception 'correspondenceRef and lastFollowUpOn cannot be changed by this save'
        using errcode = '22023';
    end if;

    -- Terminal records: no expected-decision or follow-up edits.
    if v_prior_status in ('won', 'lost', 'withdrawn')
      and ((p_record -> 'expectedDecisionOn') is distinct from (v_prior -> 'expectedDecisionOn')
        or (p_record -> 'followUpDays') is distinct from (v_prior -> 'followUpDays')) then
      raise exception 'terminal records cannot change expectedDecisionOn or follow-up settings'
        using errcode = '22023';
    end if;

    update public.rfp_proposal_lifecycle l
    set revision = v_new_revision,
        record = p_record,
        updated_at = v_now,
        updated_by = p_actor
    where l.opportunity_id = p_opportunity_id
      and l.revision = p_expected_revision;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'proposal revision conflict' using errcode = '40001';
    end if;
  end if;

  insert into public.rfp_proposal_lifecycle_audit
    (opportunity_id, revision, actor, prior_record, record, created_at)
  values
    (p_opportunity_id, v_new_revision, p_actor, v_prior, p_record, v_now);

  return p_record;
end;
$$;

revoke all on function public.rfp_save_proposal(text, integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.rfp_save_proposal(text, integer, jsonb, text) to service_role;
