-- RPC surface for PostgREST (public schema); SECURITY DEFINER with fixed search_path.

create or replace function public.rfp_authority_server_ms()
returns bigint
language sql
stable
set search_path = rfp_authority, public
as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

create or replace function public.rfp_authority_assert_clock(p_now_ms bigint)
returns void
language plpgsql
set search_path = rfp_authority, public
as $$
declare
  skew_ms constant bigint := 300000;
  server_ms bigint;
begin
  server_ms := public.rfp_authority_server_ms();
  if p_now_ms is null or p_now_ms < 0 or abs(p_now_ms - server_ms) > skew_ms then
    raise exception 'clock_skew' using
      detail = format('client_ms=%s server_ms=%s max_skew_ms=%s', p_now_ms, server_ms, skew_ms);
  end if;
end;
$$;

create or replace function public.rfp_writer_authority_probe()
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
begin
  select * into s from rfp_authority.writer_state where id = 1 for share;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'writer_state_row_missing');
  end if;
  return jsonb_build_object('ok', true, 'mode', s.mode, 'fence', s.fence);
end;
$$;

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
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  select * into s from rfp_authority.writer_state where id = 1;
  if s.mode is distinct from p_mode
    or s.owner is distinct from p_owner
    or s.window_id is distinct from p_window_id
    or s.fence is distinct from p_fence
    or s.expires_at_ms <= p_now_ms then
    return jsonb_build_object('valid', false, 'reason', 'Writer authority session stale or expired');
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
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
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

  held := s.mode in ('intelligence', 'manual') and s.expires_at_ms > p_now_ms;
  if held and s.owner is distinct from p_owner then
    return jsonb_build_object('acquired', false, 'reason', 'Writer authority held by another owner', 'fence', s.fence);
  end if;

  next_fence := s.fence + 1;
  expires := p_now_ms + p_ttl_ms;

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
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  select * into s from rfp_authority.writer_state where id = 1 for update;

  if s.mode not in ('intelligence', 'manual')
    or s.owner is distinct from p_owner
    or s.window_id is distinct from p_window_id
    or s.fence is distinct from p_fence
    or s.expires_at_ms <= p_now_ms then
    return jsonb_build_object('allowed', false, 'reason', 'Writer authority session invalid at mutation boundary');
  end if;

  if s.uncertain_request_id <> '' then
    return jsonb_build_object('allowed', false, 'reason', 'Uncertain mutation quarantined; reconcile before retry');
  end if;
  if s.inflight_request_id <> '' and s.inflight_request_id is distinct from p_request_id then
    return jsonb_build_object('allowed', false, 'reason', 'Another canonical mutation is in flight');
  end if;
  if coalesce(length(trim(p_request_id)), 0) = 0 then
    return jsonb_build_object('allowed', false, 'reason', 'request_id required');
  end if;

  update rfp_authority.writer_state
  set inflight_request_id = p_request_id,
      updated_at = clock_timestamp()
  where id = 1;

  insert into rfp_authority.mutation_audit (request_id, owner, window_id, fence, outcome, detail, recorded_at_ms)
  values (p_request_id, p_owner, p_window_id, p_fence, 'mutation_begin', '', p_now_ms);

  return jsonb_build_object('allowed', true);
end;
$$;

create or replace function public.rfp_end_canonical_mutation(
  p_owner text,
  p_fence bigint,
  p_request_id text,
  p_outcome text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  if p_outcome not in ('committed', 'aborted', 'uncertain') then
    return jsonb_build_object('ok', false, 'reason', 'invalid outcome');
  end if;

  select * into s from rfp_authority.writer_state where id = 1 for update;

  if s.owner is distinct from p_owner or s.fence is distinct from p_fence then
    return jsonb_build_object('ok', false, 'reason', 'Writer authority session mismatch at mutation end');
  end if;
  if s.inflight_request_id is distinct from p_request_id then
    return jsonb_build_object('ok', false, 'reason', 'Inflight request mismatch');
  end if;

  if p_outcome = 'uncertain' then
    update rfp_authority.writer_state
    set uncertain_request_id = p_request_id,
        uncertain_since_ms = p_now_ms,
        updated_at = clock_timestamp()
    where id = 1;
  else
    update rfp_authority.writer_state
    set inflight_request_id = '',
        uncertain_request_id = case when uncertain_request_id = p_request_id then '' else uncertain_request_id end,
        uncertain_since_ms = case when uncertain_request_id = p_request_id then 0 else uncertain_since_ms end,
        mode = case when p_outcome = 'aborted' then 'paused' else mode end,
        owner = case when p_outcome = 'aborted' then '' else owner end,
        window_id = case when p_outcome = 'aborted' then '' else window_id end,
        updated_at = clock_timestamp()
    where id = 1;
  end if;

  insert into rfp_authority.mutation_audit (request_id, owner, window_id, fence, outcome, detail, recorded_at_ms)
  values (p_request_id, p_owner, s.window_id, p_fence, p_outcome, '', p_now_ms);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.rfp_reconcile_uncertain_mutation(
  p_owner text,
  p_fence bigint,
  p_request_id text,
  p_resolution text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  if p_resolution not in ('committed_external', 'aborted_external') then
    return jsonb_build_object('ok', false, 'reason', 'invalid reconciliation resolution');
  end if;

  select * into s from rfp_authority.writer_state where id = 1 for update;

  if s.owner is distinct from p_owner or s.fence is distinct from p_fence then
    return jsonb_build_object('ok', false, 'reason', 'Writer authority session mismatch at reconciliation');
  end if;
  if s.uncertain_request_id is distinct from p_request_id then
    return jsonb_build_object('ok', false, 'reason', 'No matching uncertain mutation to reconcile');
  end if;

  update rfp_authority.writer_state
  set inflight_request_id = '',
      uncertain_request_id = '',
      uncertain_since_ms = 0,
      mode = case when p_resolution = 'aborted_external' then 'paused' else mode end,
      owner = case when p_resolution = 'aborted_external' then '' else owner end,
      window_id = case when p_resolution = 'aborted_external' then '' else window_id end,
      updated_at = clock_timestamp()
  where id = 1;

  insert into rfp_authority.mutation_audit (request_id, owner, window_id, fence, outcome, detail, recorded_at_ms)
  values (p_request_id, p_owner, s.window_id, p_fence, 'reconciled', p_resolution, p_now_ms);

  return jsonb_build_object('ok', true);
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
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  select * into s from rfp_authority.writer_state where id = 1 for update;

  if s.owner is distinct from p_owner or s.fence is distinct from p_fence or s.expires_at_ms <= p_now_ms then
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
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  select * into s from rfp_authority.writer_state where id = 1;
  if s.mode = 'intelligence' and s.expires_at_ms > p_now_ms then
    return jsonb_build_object('mode', 'intelligence');
  end if;
  if env_mode = 'paused' or s.mode = 'paused' then
    return jsonb_build_object('mode', 'paused');
  end if;
  return jsonb_build_object('mode', env_mode);
end;
$$;

revoke all on function public.rfp_authority_server_ms() from public;
revoke all on function public.rfp_authority_assert_clock(bigint) from public;
revoke all on function public.rfp_writer_authority_probe() from public;
revoke all on function public.rfp_verify_writer_session(text, text, text, bigint, bigint) from public;
revoke all on function public.rfp_acquire_writer_session(text, text, text, bigint, bigint) from public;
revoke all on function public.rfp_begin_canonical_mutation(text, text, bigint, text, bigint) from public;
revoke all on function public.rfp_end_canonical_mutation(text, bigint, text, text, bigint) from public;
revoke all on function public.rfp_reconcile_uncertain_mutation(text, bigint, text, text, bigint) from public;
revoke all on function public.rfp_release_writer_session(text, bigint, bigint) from public;
revoke all on function public.rfp_effective_app_writer_mode(text, bigint) from public;

grant execute on function public.rfp_writer_authority_probe() to service_role;
grant execute on function public.rfp_verify_writer_session(text, text, text, bigint, bigint) to service_role;
grant execute on function public.rfp_acquire_writer_session(text, text, text, bigint, bigint) to service_role;
grant execute on function public.rfp_begin_canonical_mutation(text, text, bigint, text, bigint) to service_role;
grant execute on function public.rfp_end_canonical_mutation(text, bigint, text, text, bigint) to service_role;
grant execute on function public.rfp_reconcile_uncertain_mutation(text, bigint, text, text, bigint) to service_role;
grant execute on function public.rfp_release_writer_session(text, bigint, bigint) to service_role;
grant execute on function public.rfp_effective_app_writer_mode(text, bigint) to service_role;