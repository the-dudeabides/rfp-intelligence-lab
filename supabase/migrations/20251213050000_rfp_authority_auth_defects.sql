-- RFP-RECOVERY-05: RFP-AUTH-01 duplicate in-flight gate, RFP-AUTH-02 idle vs administrative pause

alter table rfp_authority.writer_state
  add column if not exists administrative_pause boolean not null default false;

create or replace function public.rfp_begin_canonical_mutation(
  p_owner text,
  p_window_id text,
  p_fence bigint,
  p_request_id text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
  prior_committed boolean;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  if coalesce(length(trim(p_request_id)), 0) = 0 then
    return jsonb_build_object('allowed', false, 'disposition', 'rejected', 'reason', 'request_id required');
  end if;

  select exists (
    select 1
    from rfp_authority.mutation_audit ma
    where ma.request_id = p_request_id
      and (
        ma.outcome = 'committed'
        or (ma.outcome = 'reconciled' and ma.detail = 'committed_external')
      )
  ) into prior_committed;

  if prior_committed then
    return jsonb_build_object(
      'allowed', false,
      'disposition', 'committed_replay',
      'reason', 'Canonical mutation already committed for this request ID'
    );
  end if;

  select * into s from rfp_authority.writer_state where id = 1 for update;

  if s.mode not in ('intelligence', 'manual')
    or s.owner is distinct from p_owner
    or s.window_id is distinct from p_window_id
    or s.fence is distinct from p_fence
    or s.expires_at_ms <= p_now_ms then
    return jsonb_build_object(
      'allowed', false,
      'disposition', 'rejected',
      'reason', 'Writer authority session invalid at mutation boundary'
    );
  end if;

  if s.uncertain_request_id <> '' then
    return jsonb_build_object(
      'allowed', false,
      'disposition', 'rejected',
      'reason', 'Uncertain mutation quarantined; reconcile before retry'
    );
  end if;

  if s.inflight_request_id = p_request_id then
    return jsonb_build_object(
      'allowed', false,
      'disposition', 'in_flight',
      'reason', 'Canonical mutation already in flight for this request ID'
    );
  end if;

  if s.inflight_request_id <> '' then
    return jsonb_build_object(
      'allowed', false,
      'disposition', 'rejected',
      'reason', 'Another canonical mutation is in flight'
    );
  end if;

  update rfp_authority.writer_state
  set inflight_request_id = p_request_id,
      updated_at = clock_timestamp()
  where id = 1;

  insert into rfp_authority.mutation_audit (request_id, owner, window_id, fence, outcome, detail, recorded_at_ms)
  values (p_request_id, p_owner, p_window_id, p_fence, 'mutation_begin', '', p_now_ms);

  return jsonb_build_object('allowed', true, 'disposition', 'granted');
end;
$$;

create or replace function public.rfp_effective_app_writer_mode(
  p_env_mode text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
  env_mode text := coalesce(nullif(trim(p_env_mode), ''), 'paused');
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  select * into s from rfp_authority.writer_state where id = 1;

  if env_mode = 'paused' then
    return jsonb_build_object('mode', 'paused');
  end if;

  if s.uncertain_request_id <> '' or s.inflight_request_id <> '' then
    return jsonb_build_object('mode', 'paused');
  end if;

  if s.administrative_pause then
    return jsonb_build_object('mode', 'paused');
  end if;

  if s.mode = 'intelligence' and s.expires_at_ms > p_now_ms then
    return jsonb_build_object('mode', 'intelligence');
  end if;

  if s.mode = 'manual' and s.expires_at_ms > p_now_ms and coalesce(length(trim(s.owner)), 0) > 0 then
    return jsonb_build_object('mode', 'manual');
  end if;

  return jsonb_build_object('mode', env_mode);
end;
$$;

create or replace function public.rfp_set_administrative_pause(
  p_paused boolean,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  update rfp_authority.writer_state
  set administrative_pause = coalesce(p_paused, false),
      updated_at = clock_timestamp()
  where id = 1;

  insert into rfp_authority.mutation_audit (request_id, owner, window_id, fence, outcome, detail, recorded_at_ms)
  select
    '',
    coalesce(s.owner, ''),
    coalesce(s.window_id, ''),
    s.fence,
  case when coalesce(p_paused, false) then 'admin_pause_set' else 'admin_pause_cleared' end,
    '',
    p_now_ms
  from rfp_authority.writer_state s where s.id = 1;

  return jsonb_build_object('ok', true, 'administrative_pause', coalesce(p_paused, false));
end;
$$;

alter table rfp_authority.mutation_audit
  drop constraint if exists mutation_audit_outcome_check;

alter table rfp_authority.mutation_audit
  add constraint mutation_audit_outcome_check
  check (outcome in (
    'acquired', 'mutation_begin', 'committed', 'aborted', 'uncertain', 'reconciled', 'released',
    'rejected', 'admin_pause_set', 'admin_pause_cleared'
  ));

revoke all on function public.rfp_set_administrative_pause(boolean, bigint) from public;
grant execute on function public.rfp_set_administrative_pause(boolean, bigint) to service_role;