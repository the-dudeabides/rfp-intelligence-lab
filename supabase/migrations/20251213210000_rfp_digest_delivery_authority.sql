-- RFP-DIGEST-01/02/03: authoritative digest delivery ownership and lifecycle (Supabase).

create table if not exists rfp_authority.digest_delivery_attempt (
  attempt_id text primary key,
  digest_run_id text not null,
  discovery_run_id text not null default '',
  recipient_email text not null,
  status text not null default 'CLAIMED',
  fence bigint not null default 1 check (fence >= 1),
  worker_owner text not null default '',
  opportunity_ids jsonb not null default '[]'::jsonb,
  provider_message_id text not null default '',
  failure_class text not null default '',
  detail text not null default '',
  created_at_ms bigint not null,
  updated_at_ms bigint not null,
  constraint digest_delivery_status_check check (
    status in ('PENDING', 'CLAIMED', 'SENDING', 'SENT', 'FAILED_RETRYABLE', 'QUARANTINED')
  )
);

create index if not exists digest_delivery_run_recipient_idx
  on rfp_authority.digest_delivery_attempt (digest_run_id, lower(recipient_email));

create unique index if not exists digest_delivery_active_recipient_uq
  on rfp_authority.digest_delivery_attempt (digest_run_id, lower(recipient_email))
  where status in ('PENDING', 'CLAIMED', 'SENDING', 'QUARANTINED');

create index if not exists digest_delivery_status_updated_idx
  on rfp_authority.digest_delivery_attempt (status, updated_at_ms desc);

alter table rfp_authority.digest_delivery_attempt enable row level security;
revoke all on table rfp_authority.digest_delivery_attempt from public, anon, authenticated;
grant select, insert, update, delete on table rfp_authority.digest_delivery_attempt to service_role;

create or replace function public.rfp_digest_delivery_claim(
  p_attempt_id text,
  p_digest_run_id text,
  p_discovery_run_id text,
  p_recipient_email text,
  p_opportunity_ids jsonb,
  p_worker_owner text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  v_email text := lower(trim(coalesce(p_recipient_email, '')));
  v_owner text := coalesce(nullif(trim(p_worker_owner), ''), 'delivery-coordinator');
  v_active record;
  v_fence bigint;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  if coalesce(length(trim(p_attempt_id)), 0) = 0
    or coalesce(length(trim(p_digest_run_id)), 0) = 0
    or length(v_email) = 0 then
    return jsonb_build_object('claimed', false, 'reason', 'attempt_id, digest_run_id, and recipient_email required');
  end if;

  select d.attempt_id, d.status, d.fence
  into v_active
  from rfp_authority.digest_delivery_attempt d
  where d.digest_run_id = p_digest_run_id
    and lower(d.recipient_email) = v_email
    and d.status in ('PENDING', 'CLAIMED', 'SENDING', 'QUARANTINED')
  for update;

  if found and v_active.attempt_id is distinct from p_attempt_id then
    return jsonb_build_object(
      'claimed', false,
      'reason', 'Active digest delivery attempt already held for recipient',
      'status', v_active.status,
      'fence', v_active.fence
    );
  end if;

  if found and v_active.attempt_id = p_attempt_id then
    return jsonb_build_object('claimed', true, 'fence', v_active.fence, 'status', v_active.status, 'replayed', true);
  end if;

  select coalesce(max(d.fence), 0) + 1
  into v_fence
  from rfp_authority.digest_delivery_attempt d
  where d.digest_run_id = p_digest_run_id
    and lower(d.recipient_email) = v_email;

  insert into rfp_authority.digest_delivery_attempt (
    attempt_id,
    digest_run_id,
    discovery_run_id,
    recipient_email,
    status,
    fence,
    worker_owner,
    opportunity_ids,
    created_at_ms,
    updated_at_ms
  ) values (
    p_attempt_id,
    p_digest_run_id,
    coalesce(p_discovery_run_id, ''),
    v_email,
    'CLAIMED',
    v_fence,
    v_owner,
    coalesce(p_opportunity_ids, '[]'::jsonb),
    p_now_ms,
    p_now_ms
  );

  return jsonb_build_object('claimed', true, 'fence', v_fence, 'status', 'CLAIMED');
exception
  when unique_violation then
    return jsonb_build_object('claimed', false, 'reason', 'Concurrent digest delivery claim rejected');
end;
$$;

create or replace function public.rfp_digest_delivery_verify(
  p_attempt_id text,
  p_fence bigint,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  row rfp_authority.digest_delivery_attempt%rowtype;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  select * into row from rfp_authority.digest_delivery_attempt where attempt_id = p_attempt_id;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'attempt_not_found');
  end if;
  if row.fence is distinct from p_fence then
    return jsonb_build_object('valid', false, 'reason', 'fence_mismatch', 'status', row.status);
  end if;
  if row.status in ('SENT', 'FAILED_RETRYABLE') then
    return jsonb_build_object('valid', false, 'reason', 'attempt_terminal', 'status', row.status);
  end if;
  return jsonb_build_object('valid', true, 'status', row.status, 'fence', row.fence);
end;
$$;

create or replace function public.rfp_digest_delivery_transition(
  p_attempt_id text,
  p_fence bigint,
  p_from_status text,
  p_to_status text,
  p_provider_message_id text,
  p_failure_class text,
  p_detail text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  row rfp_authority.digest_delivery_attempt%rowtype;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  if p_to_status not in ('PENDING', 'CLAIMED', 'SENDING', 'SENT', 'FAILED_RETRYABLE', 'QUARANTINED') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_target_status');
  end if;

  select * into row
  from rfp_authority.digest_delivery_attempt
  where attempt_id = p_attempt_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'attempt_not_found');
  end if;
  if row.fence is distinct from p_fence then
    return jsonb_build_object('ok', false, 'reason', 'fence_mismatch');
  end if;
  if row.status is distinct from p_from_status then
    return jsonb_build_object('ok', false, 'reason', 'status_mismatch', 'status', row.status);
  end if;

  if p_to_status = 'SENT' and coalesce(length(trim(p_provider_message_id)), 0) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'provider_message_id_required_for_sent');
  end if;

  update rfp_authority.digest_delivery_attempt
  set status = p_to_status,
      provider_message_id = coalesce(p_provider_message_id, ''),
      failure_class = coalesce(p_failure_class, ''),
      detail = left(coalesce(p_detail, ''), 500),
      updated_at_ms = p_now_ms
  where attempt_id = p_attempt_id;

  return jsonb_build_object('ok', true, 'status', p_to_status);
end;
$$;

create or replace function public.rfp_digest_delivery_reconcile(
  p_attempt_id text,
  p_fence bigint,
  p_resolution text,
  p_provider_message_id text,
  p_now_ms bigint
)
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  row rfp_authority.digest_delivery_attempt%rowtype;
  target text;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);
  if p_resolution not in ('sent_external', 'failed_external') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_resolution');
  end if;

  select * into row
  from rfp_authority.digest_delivery_attempt
  where attempt_id = p_attempt_id
  for update;

  if not found or row.fence is distinct from p_fence then
    return jsonb_build_object('ok', false, 'reason', 'attempt_not_found_or_fence_mismatch');
  end if;
  if row.status is distinct from 'QUARANTINED' then
    return jsonb_build_object('ok', false, 'reason', 'not_quarantined', 'status', row.status);
  end if;

  target := case when p_resolution = 'sent_external' then 'SENT' else 'FAILED_RETRYABLE' end;
  if target = 'SENT' and coalesce(length(trim(p_provider_message_id)), 0) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'provider_message_id_required_for_sent');
  end if;

  update rfp_authority.digest_delivery_attempt
  set status = target,
      provider_message_id = coalesce(p_provider_message_id, row.provider_message_id, ''),
      detail = left(coalesce(row.detail, '') || ' | reconciled:' || p_resolution, 500),
      updated_at_ms = p_now_ms
  where attempt_id = p_attempt_id;

  return jsonb_build_object('ok', true, 'status', target);
end;
$$;

revoke all on function public.rfp_digest_delivery_claim(text, text, text, text, jsonb, text, bigint) from public;
revoke all on function public.rfp_digest_delivery_verify(text, bigint, bigint) from public;
revoke all on function public.rfp_digest_delivery_transition(text, bigint, text, text, text, text, text, bigint) from public;
revoke all on function public.rfp_digest_delivery_reconcile(text, bigint, text, text, bigint) from public;

grant execute on function public.rfp_digest_delivery_claim(text, text, text, text, jsonb, text, bigint) to service_role;
grant execute on function public.rfp_digest_delivery_verify(text, bigint, bigint) to service_role;
grant execute on function public.rfp_digest_delivery_transition(text, bigint, text, text, text, text, text, bigint) to service_role;
grant execute on function public.rfp_digest_delivery_reconcile(text, bigint, text, text, bigint) to service_role;