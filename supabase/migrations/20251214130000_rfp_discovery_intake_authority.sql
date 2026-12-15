-- RFP-ACTIVATION-01B: authoritative discovery HTTP intake claims (Supabase writer authority).

create table if not exists rfp_authority.discovery_intake_claim (
  intake_id text primary key,
  discovery_run_id text not null,
  request_id text not null,
  payload_digest text not null,
  status text not null default 'CLAIMED',
  fence bigint not null default 1 check (fence >= 1),
  queue_status text not null default '',
  worker_owner text not null default 'discovery-intake',
  detail text not null default '',
  created_at_ms bigint not null,
  updated_at_ms bigint not null,
  constraint discovery_intake_status_check check (
    status in ('CLAIMED', 'SHEETS_QUEUED', 'COMPLETED', 'QUARANTINED')
  )
);

create unique index if not exists discovery_intake_identity_uq
  on rfp_authority.discovery_intake_claim (discovery_run_id, request_id);

create index if not exists discovery_intake_status_updated_idx
  on rfp_authority.discovery_intake_claim (status, updated_at_ms desc);

alter table rfp_authority.discovery_intake_claim enable row level security;
revoke all on table rfp_authority.discovery_intake_claim from public, anon, authenticated;
grant select, insert, update, delete on table rfp_authority.discovery_intake_claim to service_role;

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
    return jsonb_build_object('claimed', false, 'reason', 'discovery_run_id, request_id, and payload_digest required');
  end if;

  v_ops := rfp_authority.digest_delivery_assert_operational_for_new_work();
  if coalesce((v_ops ->> 'ok')::boolean, false) is not true then
    return jsonb_build_object('claimed', false, 'reason', v_ops ->> 'reason');
  end if;

  select * into v_row
  from rfp_authority.discovery_intake_claim c
  where c.discovery_run_id = trim(p_discovery_run_id)
    and c.request_id = trim(p_request_id)
  for update;

  if found then
    if v_row.payload_digest is distinct from trim(p_payload_digest) then
      return jsonb_build_object(
        'claimed', false,
        'conflict', true,
        'reason', 'payload_digest_mismatch',
        'intake_id', v_row.intake_id,
        'status', v_row.status,
        'fence', v_row.fence
      );
    end if;
    if v_row.status in ('SHEETS_QUEUED', 'COMPLETED') then
      return jsonb_build_object(
        'claimed', false,
        'already_completed', true,
        'replayed', true,
        'intake_id', v_row.intake_id,
        'status', v_row.status,
        'fence', v_row.fence,
        'queue_status', nullif(v_row.queue_status, '')
      );
    end if;
    return jsonb_build_object(
      'claimed', true,
      'replayed', true,
      'intake_id', v_row.intake_id,
      'status', v_row.status,
      'fence', v_row.fence,
      'needs_sheets', v_row.status in ('CLAIMED', 'QUARANTINED')
    );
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
    'intake_id', v_intake_id,
    'status', 'CLAIMED',
    'fence', 1,
    'needs_sheets', true
  );
exception
  when unique_violation then
    return jsonb_build_object('claimed', false, 'reason', 'Concurrent discovery intake claim rejected');
end;
$$;

create or replace function public.rfp_discovery_intake_transition(
  p_intake_id text,
  p_fence bigint,
  p_from_status text,
  p_to_status text,
  p_queue_status text,
  p_detail text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  row rfp_authority.discovery_intake_claim%rowtype;
  v_ops jsonb;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  select * into row from rfp_authority.discovery_intake_claim where intake_id = p_intake_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'intake_claim_not_found');
  end if;
  if row.fence is distinct from p_fence then
    return jsonb_build_object('ok', false, 'reason', 'fence_mismatch', 'status', row.status);
  end if;
  if row.status is distinct from p_from_status then
    return jsonb_build_object('ok', false, 'reason', 'status_mismatch', 'status', row.status);
  end if;

  if p_to_status = 'SHEETS_QUEUED' and p_from_status in ('CLAIMED', 'QUARANTINED') then
    null;
  elsif p_to_status = 'COMPLETED' and p_from_status = 'SHEETS_QUEUED' then
    null;
  elsif p_to_status = 'QUARANTINED' and p_from_status in ('CLAIMED', 'SHEETS_QUEUED') then
    null;
  else
    return jsonb_build_object('ok', false, 'reason', 'invalid_lifecycle_transition', 'status', row.status);
  end if;

  if p_to_status in ('SHEETS_QUEUED') then
    v_ops := rfp_authority.digest_delivery_assert_operational_for_new_work();
    if coalesce((v_ops ->> 'ok')::boolean, false) is not true then
      return jsonb_build_object('ok', false, 'reason', v_ops ->> 'reason');
    end if;
  end if;

  update rfp_authority.discovery_intake_claim
  set
    status = p_to_status,
    queue_status = coalesce(nullif(trim(p_queue_status), ''), queue_status),
    detail = coalesce(nullif(trim(p_detail), ''), detail),
    updated_at_ms = p_now_ms
  where intake_id = p_intake_id;

  return jsonb_build_object('ok', true, 'status', p_to_status, 'queue_status', p_queue_status);
end;
$$;

revoke all on function public.rfp_discovery_intake_claim(text, text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.rfp_discovery_intake_transition(text, bigint, text, text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.rfp_discovery_intake_claim(text, text, text, text, bigint) to service_role;
grant execute on function public.rfp_discovery_intake_transition(text, bigint, text, text, text, text, bigint) to service_role;