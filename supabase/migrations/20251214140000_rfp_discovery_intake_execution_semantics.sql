-- RFP-ACTIVATION-01C: exclusive intake execution, quarantine recovery, worker fencing.

create or replace function public.rfp_discovery_intake_claim_existing(
  v_row rfp_authority.discovery_intake_claim,
  p_payload_digest text,
  p_worker_owner text
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
begin
  if v_row.payload_digest is distinct from p_payload_digest then
    return jsonb_build_object(
      'claimed', false,
      'disposition', 'rejected',
      'conflict', true,
      'reason', 'payload_digest_mismatch',
      'intake_id', v_row.intake_id,
      'status', v_row.status,
      'fence', v_row.fence,
      'worker_owner', v_row.worker_owner
    );
  end if;

  if v_row.status = 'COMPLETED' then
    return jsonb_build_object(
      'claimed', false,
      'disposition', 'completed_replay',
      'already_completed', true,
      'replayed', true,
      'intake_id', v_row.intake_id,
      'status', v_row.status,
      'fence', v_row.fence,
      'worker_owner', v_row.worker_owner,
      'queue_status', nullif(v_row.queue_status, '')
    );
  end if;

  if v_row.status = 'SHEETS_QUEUED' then
    return jsonb_build_object(
      'claimed', false,
      'disposition', 'in_flight',
      'reason', 'sheets_projection_in_progress',
      'intake_id', v_row.intake_id,
      'status', v_row.status,
      'fence', v_row.fence,
      'worker_owner', v_row.worker_owner,
      'queue_status', nullif(v_row.queue_status, '')
    );
  end if;

  if v_row.status = 'QUARANTINED' then
    return jsonb_build_object(
      'claimed', false,
      'disposition', 'uncertain',
      'quarantined', true,
      'reason', 'quarantined_claim_requires_fenced_recovery',
      'intake_id', v_row.intake_id,
      'status', v_row.status,
      'fence', v_row.fence,
      'worker_owner', v_row.worker_owner
    );
  end if;

  if v_row.worker_owner is distinct from p_worker_owner then
    return jsonb_build_object(
      'claimed', false,
      'disposition', 'in_flight',
      'reason', 'active_execution_holder_mismatch',
      'intake_id', v_row.intake_id,
      'status', v_row.status,
      'fence', v_row.fence,
      'worker_owner', v_row.worker_owner
    );
  end if;

  return jsonb_build_object(
    'claimed', true,
    'disposition', 'in_flight',
    'replayed', true,
    'intake_id', v_row.intake_id,
    'status', v_row.status,
    'fence', v_row.fence,
    'worker_owner', v_row.worker_owner,
    'sheets_projection', 'holder'
  );
end;
$$;

create or replace function public.rfp_discovery_intake_claim(
  p_discovery_run_id text,
  p_request_id text,
  p_payload_digest text,
  p_worker_owner text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  v_intake_id text := trim(coalesce(p_discovery_run_id, '')) || ':' || trim(coalesce(p_request_id, ''));
  v_owner text := coalesce(nullif(trim(p_worker_owner), ''), 'discovery-intake');
  v_row rfp_authority.discovery_intake_claim%rowtype;
  v_ops jsonb;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  if coalesce(length(trim(p_discovery_run_id)), 0) = 0
    or coalesce(length(trim(p_request_id)), 0) = 0
    or coalesce(length(trim(p_payload_digest)), 0) = 0 then
    return jsonb_build_object(
      'claimed', false,
      'disposition', 'rejected',
      'reason', 'discovery_run_id, request_id, and payload_digest required'
    );
  end if;

  v_ops := rfp_authority.digest_delivery_assert_operational_for_new_work();
  if coalesce((v_ops ->> 'ok')::boolean, false) is not true then
    return jsonb_build_object('claimed', false, 'disposition', 'rejected', 'reason', v_ops ->> 'reason');
  end if;

  select * into v_row
  from rfp_authority.discovery_intake_claim c
  where c.discovery_run_id = trim(p_discovery_run_id)
    and c.request_id = trim(p_request_id)
  for update;

  if found then
    return public.rfp_discovery_intake_claim_existing(v_row, trim(p_payload_digest), v_owner);
  end if;

  insert into rfp_authority.discovery_intake_claim (
    intake_id,
    discovery_run_id,
    request_id,
    payload_digest,
    status,
    fence,
    worker_owner,
    created_at_ms,
    updated_at_ms
  ) values (
    v_intake_id,
    trim(p_discovery_run_id),
    trim(p_request_id),
    trim(p_payload_digest),
    'CLAIMED',
    1,
    v_owner,
    p_now_ms,
    p_now_ms
  );

  return jsonb_build_object(
    'claimed', true,
    'disposition', 'execution_grant',
    'intake_id', v_intake_id,
    'status', 'CLAIMED',
    'fence', 1,
    'worker_owner', v_owner,
    'sheets_projection', 'grant'
  );
exception
  when unique_violation then
    select * into v_row
    from rfp_authority.discovery_intake_claim c
    where c.discovery_run_id = trim(p_discovery_run_id)
      and c.request_id = trim(p_request_id)
    for update;
    if not found then
      return jsonb_build_object(
        'claimed', false,
        'disposition', 'rejected',
        'reason', 'Concurrent discovery intake claim rejected'
      );
    end if;
    return public.rfp_discovery_intake_claim_existing(v_row, trim(p_payload_digest), v_owner);
end;
$$;

create or replace function public.rfp_discovery_intake_recover(
  p_intake_id text,
  p_payload_digest text,
  p_worker_owner text,
  p_fence bigint,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  v_owner text := coalesce(nullif(trim(p_worker_owner), ''), 'discovery-intake');
  v_row rfp_authority.discovery_intake_claim%rowtype;
  v_ops jsonb;
  v_fence bigint;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  if coalesce(length(trim(p_intake_id)), 0) = 0
    or coalesce(length(trim(p_payload_digest)), 0) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'intake_id and payload_digest required');
  end if;

  v_ops := rfp_authority.digest_delivery_assert_operational_for_new_work();
  if coalesce((v_ops ->> 'ok')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'reason', v_ops ->> 'reason');
  end if;

  select * into v_row
  from rfp_authority.discovery_intake_claim
  where intake_id = trim(p_intake_id)
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'intake_claim_not_found');
  end if;

  if v_row.status is distinct from 'QUARANTINED' then
    return jsonb_build_object('ok', false, 'reason', 'recovery_requires_quarantined_status', 'status', v_row.status);
  end if;

  if v_row.payload_digest is distinct from trim(p_payload_digest) then
    return jsonb_build_object('ok', false, 'reason', 'payload_digest_mismatch', 'status', v_row.status);
  end if;

  if v_row.fence is distinct from p_fence then
    return jsonb_build_object('ok', false, 'reason', 'fence_mismatch', 'status', v_row.status, 'fence', v_row.fence);
  end if;

  v_fence := v_row.fence + 1;

  update rfp_authority.discovery_intake_claim
  set
    status = 'CLAIMED',
    fence = v_fence,
    worker_owner = v_owner,
    detail = 'fenced_recovery',
    updated_at_ms = p_now_ms
  where intake_id = v_row.intake_id;

  return jsonb_build_object(
    'ok', true,
    'disposition', 'execution_grant',
    'intake_id', v_row.intake_id,
    'status', 'CLAIMED',
    'fence', v_fence,
    'worker_owner', v_owner,
    'sheets_projection', 'grant'
  );
end;
$$;

revoke all on function public.rfp_discovery_intake_claim_existing(rfp_authority.discovery_intake_claim, text, text) from public, anon, authenticated;
revoke all on function public.rfp_discovery_intake_recover(text, text, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.rfp_discovery_intake_claim_existing(rfp_authority.discovery_intake_claim, text, text) to service_role;
grant execute on function public.rfp_discovery_intake_recover(text, text, text, bigint, bigint) to service_role;