-- RFP-AUTH-03: enforce administrative_pause at writer acquisition, verification, and mutation initiation.

create or replace function public.rfp_verify_writer_session(
  p_owner text,
  p_window_id text,
  p_mode text,
  p_fence bigint,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
  server_ms bigint;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  server_ms := public.rfp_authority_server_ms();

  select * into s from rfp_authority.writer_state where id = 1;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'writer_state_row_missing');
  end if;

  if s.mode is distinct from p_mode
    or s.owner is distinct from p_owner
    or s.window_id is distinct from p_window_id
    or s.fence is distinct from p_fence
    or s.expires_at_ms <= server_ms then
    return jsonb_build_object('valid', false, 'reason', 'Writer authority session stale or expired');
  end if;

  if s.administrative_pause then
    if s.inflight_request_id <> '' or s.uncertain_request_id <> '' then
      return jsonb_build_object('valid', true);
    end if;
    return jsonb_build_object(
      'valid', false,
      'reason', 'Administrative pause blocks writer session verification for new mutations'
    );
  end if;

  return jsonb_build_object('valid', true);
end;
$$;

create or replace function public.rfp_acquire_writer_session(
  p_owner text,
  p_window_id text,
  p_mode text,
  p_ttl_ms bigint,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
  next_fence bigint;
  expires bigint;
  held boolean;
  server_ms bigint;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  server_ms := public.rfp_authority_server_ms();

  if coalesce(length(trim(p_owner)), 0) = 0 or coalesce(length(trim(p_window_id)), 0) = 0 then
    return jsonb_build_object('acquired', false, 'reason', 'owner and window_id required', 'fence', null);
  end if;
  if p_mode not in ('intelligence', 'manual') then
    return jsonb_build_object('acquired', false, 'reason', 'invalid writer mode', 'fence', null);
  end if;
  if p_ttl_ms is null or p_ttl_ms < 1000 or p_ttl_ms > 3600000 then
    return jsonb_build_object('acquired', false, 'reason', 'ttl out of allowed bounds', 'fence', null);
  end if;

  select * into s from rfp_authority.writer_state where id = 1 for update;
  if not found then
    return jsonb_build_object('acquired', false, 'reason', 'writer_state_row_missing', 'fence', null);
  end if;

  if s.administrative_pause then
    return jsonb_build_object(
      'acquired', false,
      'reason', 'Administrative pause blocks new writer session acquisition',
      'fence', s.fence
    );
  end if;

  if s.uncertain_request_id <> '' then
    return jsonb_build_object(
      'acquired', false,
      'reason', 'Uncertain mutation quarantined; reconcile before acquiring',
      'fence', s.fence
    );
  end if;
  if s.inflight_request_id <> '' then
    return jsonb_build_object('acquired', false, 'reason', 'Canonical mutation in flight', 'fence', s.fence);
  end if;

  held := s.mode in ('intelligence', 'manual') and s.expires_at_ms > server_ms;
  if held and s.owner is distinct from p_owner then
    return jsonb_build_object('acquired', false, 'reason', 'Writer authority held by another owner', 'fence', s.fence);
  end if;

  next_fence := s.fence + 1;
  expires := server_ms + p_ttl_ms;

  update rfp_authority.writer_state
  set mode = p_mode,
      owner = p_owner,
      window_id = p_window_id,
      fence = next_fence,
      expires_at_ms = expires,
      updated_at = clock_timestamp()
  where id = 1;

  insert into rfp_authority.mutation_audit (request_id, owner, window_id, fence, outcome, detail, recorded_at_ms)
  values ('', p_owner, p_window_id, next_fence, 'acquired', p_mode, p_now_ms);

  return jsonb_build_object('acquired', true, 'fence', next_fence, 'expires_at_ms', expires);
end;
$$;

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
  server_ms bigint;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  server_ms := public.rfp_authority_server_ms();

  if coalesce(length(trim(p_request_id)), 0) = 0 then
    return jsonb_build_object('allowed', false, 'disposition', 'rejected', 'reason', 'request_id required');
  end if;

  select * into s from rfp_authority.writer_state where id = 1 for update;
  if not found then
    return jsonb_build_object(
      'allowed', false,
      'disposition', 'rejected',
      'reason', 'writer_state_row_missing'
    );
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

  if s.mode not in ('intelligence', 'manual')
    or s.owner is distinct from p_owner
    or s.window_id is distinct from p_window_id
    or s.fence is distinct from p_fence
    or s.expires_at_ms <= server_ms then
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

  if s.administrative_pause then
    return jsonb_build_object(
      'allowed', false,
      'disposition', 'rejected',
      'reason', 'Administrative pause blocks new canonical mutations'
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

create or replace function public.rfp_release_writer_session(
  p_owner text,
  p_fence bigint,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
  server_ms bigint;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  server_ms := public.rfp_authority_server_ms();

  select * into s from rfp_authority.writer_state where id = 1 for update;
  if not found then
    return jsonb_build_object('released', false, 'reason', 'writer_state_row_missing');
  end if;

  if s.owner is distinct from p_owner or s.fence is distinct from p_fence or s.expires_at_ms <= server_ms then
    return jsonb_build_object('released', false, 'reason', 'Writer authority session invalid at release');
  end if;
  if s.uncertain_request_id <> '' or s.inflight_request_id <> '' then
    return jsonb_build_object('released', false, 'reason', 'Inflight or uncertain mutation must complete or reconcile before release');
  end if;

  update rfp_authority.writer_state
  set mode = 'paused',
      owner = '',
      window_id = '',
      expires_at_ms = 0,
      updated_at = clock_timestamp()
  where id = 1;

  insert into rfp_authority.mutation_audit (request_id, owner, window_id, fence, outcome, detail, recorded_at_ms)
  values ('', p_owner, '', p_fence, 'released', '', p_now_ms);

  return jsonb_build_object('released', true);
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
  server_ms bigint;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  server_ms := public.rfp_authority_server_ms();
  select * into s from rfp_authority.writer_state where id = 1;
  if not found then
    return jsonb_build_object('mode', 'paused');
  end if;

  if env_mode = 'paused' then
    return jsonb_build_object('mode', 'paused');
  end if;

  if s.uncertain_request_id <> '' or s.inflight_request_id <> '' then
    return jsonb_build_object('mode', 'paused');
  end if;

  if s.administrative_pause then
    return jsonb_build_object('mode', 'paused');
  end if;

  if s.mode = 'intelligence' and s.expires_at_ms > server_ms then
    return jsonb_build_object('mode', 'intelligence');
  end if;

  if s.mode = 'manual' and s.expires_at_ms > server_ms and coalesce(length(trim(s.owner)), 0) > 0 then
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
declare
  updated_rows int;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  update rfp_authority.writer_state
  set administrative_pause = coalesce(p_paused, false),
      updated_at = clock_timestamp()
  where id = 1;

  get diagnostics updated_rows = row_count;
  if updated_rows <> 1 then
    return jsonb_build_object('ok', false, 'reason', 'writer_state_row_missing');
  end if;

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