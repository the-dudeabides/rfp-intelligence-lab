-- RFP-DIGEST-05/06/07: completed-delivery dedup, lifecycle matrix, administrative pause in claim/send auth.

create unique index if not exists digest_delivery_sent_recipient_uq
  on rfp_authority.digest_delivery_attempt (digest_run_id, lower(recipient_email))
  where status = 'SENT';

create or replace function rfp_authority.digest_delivery_assert_operational_for_new_work()
returns jsonb
language plpgsql
security definer
set search_path = rfp_authority, public
as $$
declare
  s rfp_authority.writer_state%rowtype;
begin
  select * into s from rfp_authority.writer_state where id = 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'writer_state_row_missing');
  end if;
  if s.administrative_pause then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Administrative pause blocks digest delivery coordination'
    );
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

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
  v_completed record;
  v_fence bigint;
  v_ops jsonb;
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  if coalesce(length(trim(p_attempt_id)), 0) = 0
    or coalesce(length(trim(p_digest_run_id)), 0) = 0
    or length(v_email) = 0 then
    return jsonb_build_object('claimed', false, 'reason', 'attempt_id, digest_run_id, and recipient_email required');
  end if;

  v_ops := rfp_authority.digest_delivery_assert_operational_for_new_work();
  if coalesce((v_ops ->> 'ok')::boolean, false) is not true then
    return jsonb_build_object('claimed', false, 'reason', v_ops ->> 'reason');
  end if;

  perform 1
  from rfp_authority.digest_delivery_attempt d
  where d.digest_run_id = p_digest_run_id
    and lower(d.recipient_email) = v_email
  for update;

  select
    d.attempt_id,
    d.discovery_run_id,
    d.status,
    d.fence,
    d.provider_message_id,
    d.opportunity_ids
  into v_completed
  from rfp_authority.digest_delivery_attempt d
  where d.digest_run_id = p_digest_run_id
    and lower(d.recipient_email) = v_email
    and d.status = 'SENT'
  order by d.updated_at_ms desc
  limit 1;

  if found then
    return jsonb_build_object(
      'claimed', false,
      'already_delivered', true,
      'reason', 'Authoritative delivery already completed for recipient',
      'attempt_id', v_completed.attempt_id,
      'discovery_run_id', v_completed.discovery_run_id,
      'status', v_completed.status,
      'fence', v_completed.fence,
      'provider_message_id', v_completed.provider_message_id,
      'opportunity_ids', coalesce(v_completed.opportunity_ids, '[]'::jsonb)
    );
  end if;

  select d.attempt_id, d.status, d.fence
  into v_active
  from rfp_authority.digest_delivery_attempt d
  where d.digest_run_id = p_digest_run_id
    and lower(d.recipient_email) = v_email
    and d.status in ('PENDING', 'CLAIMED', 'SENDING', 'QUARANTINED');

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
    select
      d.attempt_id,
      d.discovery_run_id,
      d.status,
      d.fence,
      d.provider_message_id,
      d.opportunity_ids
    into v_completed
    from rfp_authority.digest_delivery_attempt d
    where d.digest_run_id = p_digest_run_id
      and lower(d.recipient_email) = v_email
      and d.status = 'SENT'
    limit 1;
    if found then
      return jsonb_build_object(
        'claimed', false,
        'already_delivered', true,
        'reason', 'Authoritative delivery already completed for recipient',
        'attempt_id', v_completed.attempt_id,
        'discovery_run_id', v_completed.discovery_run_id,
        'status', v_completed.status,
        'fence', v_completed.fence,
        'provider_message_id', v_completed.provider_message_id,
        'opportunity_ids', coalesce(v_completed.opportunity_ids, '[]'::jsonb)
      );
    end if;
    return jsonb_build_object('claimed', false, 'reason', 'Concurrent digest delivery claim rejected');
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
  v_ops jsonb;
  v_next_provider text;
  v_failure text := coalesce(nullif(trim(p_failure_class), ''), '');
begin
  perform public.rfp_authority_assert_clock(p_now_ms);

  if p_to_status not in ('SENDING', 'SENT', 'FAILED_RETRYABLE', 'QUARANTINED') then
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

  if row.status in ('SENT', 'FAILED_RETRYABLE') then
    return jsonb_build_object('ok', false, 'reason', 'attempt_terminal_immutable', 'status', row.status);
  end if;
  if row.status = 'QUARANTINED' then
    return jsonb_build_object('ok', false, 'reason', 'quarantined_requires_reconcile', 'status', row.status);
  end if;

  if p_to_status = 'SENDING' then
    if row.status is distinct from 'CLAIMED' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_lifecycle_transition');
    end if;
    v_ops := rfp_authority.digest_delivery_assert_operational_for_new_work();
    if coalesce((v_ops ->> 'ok')::boolean, false) is not true then
      return jsonb_build_object('ok', false, 'reason', v_ops ->> 'reason');
    end if;
  elsif p_to_status = 'SENT' then
    if row.status is distinct from 'SENDING' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_lifecycle_transition');
    end if;
    if coalesce(length(trim(p_provider_message_id)), 0) = 0 then
      return jsonb_build_object('ok', false, 'reason', 'provider_message_id_required_for_sent');
    end if;
  elsif p_to_status = 'FAILED_RETRYABLE' then
    if row.status = 'CLAIMED' then
      if coalesce(length(trim(row.provider_message_id)), 0) > 0 then
        return jsonb_build_object('ok', false, 'reason', 'invalid_lifecycle_transition');
      end if;
      if v_failure = '' then
        return jsonb_build_object('ok', false, 'reason', 'failure_class_required_for_retryable_failure');
      end if;
    elsif row.status = 'SENDING' then
      if v_failure = '' then
        return jsonb_build_object('ok', false, 'reason', 'failure_class_required_for_definite_non_delivery');
      end if;
    else
      return jsonb_build_object('ok', false, 'reason', 'invalid_lifecycle_transition');
    end if;
  elsif p_to_status = 'QUARANTINED' then
    if row.status is distinct from 'SENDING' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_lifecycle_transition');
    end if;
  end if;

  if coalesce(length(trim(row.provider_message_id)), 0) > 0
    and coalesce(length(trim(p_provider_message_id)), 0) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'provider_message_id_immutable');
  end if;

  v_next_provider := case
    when coalesce(length(trim(p_provider_message_id)), 0) > 0 then trim(p_provider_message_id)
    else row.provider_message_id
  end;

  update rfp_authority.digest_delivery_attempt
  set status = p_to_status,
      provider_message_id = v_next_provider,
      failure_class = case when v_failure <> '' then v_failure else failure_class end,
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
  v_existing_sent text;
  v_next_provider text;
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

  if target = 'SENT' then
    select d.attempt_id
    into v_existing_sent
    from rfp_authority.digest_delivery_attempt d
    where d.digest_run_id = row.digest_run_id
      and lower(d.recipient_email) = lower(row.recipient_email)
      and d.status = 'SENT'
      and d.attempt_id is distinct from row.attempt_id
    limit 1;
    if found then
      return jsonb_build_object('ok', false, 'reason', 'recipient_already_delivered', 'attempt_id', v_existing_sent);
    end if;
  end if;

  if coalesce(length(trim(row.provider_message_id)), 0) > 0
    and coalesce(length(trim(p_provider_message_id)), 0) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'provider_message_id_immutable');
  end if;

  v_next_provider := case
    when coalesce(length(trim(p_provider_message_id)), 0) > 0 then trim(p_provider_message_id)
    else row.provider_message_id
  end;

  update rfp_authority.digest_delivery_attempt
  set status = target,
      provider_message_id = v_next_provider,
      detail = left(coalesce(row.detail, '') || ' | reconciled:' || p_resolution, 500),
      failure_class = case when target = 'FAILED_RETRYABLE' then coalesce(nullif(trim(row.failure_class), ''), 'reconciled_external') else failure_class end,
      updated_at_ms = p_now_ms
  where attempt_id = p_attempt_id;

  return jsonb_build_object('ok', true, 'status', target);
end;
$$;

revoke all on function rfp_authority.digest_delivery_assert_operational_for_new_work() from public;