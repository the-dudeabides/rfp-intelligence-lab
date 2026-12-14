-- Read-only writer authority readiness for hosted diagnostics (no session acquisition).

create or replace function public.rfp_writer_authority_readiness()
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
    return jsonb_build_object('ok', false, 'reason', 'writer_state_row_missing', 'administrative_pause', null);
  end if;
  return jsonb_build_object(
    'ok', true,
    'mode', s.mode,
    'fence', s.fence,
    'administrative_pause', s.administrative_pause,
    'inflight_request_id', coalesce(s.inflight_request_id, ''),
    'uncertain_request_id', coalesce(s.uncertain_request_id, '')
  );
end;
$$;

revoke all on function public.rfp_writer_authority_readiness() from public;
grant execute on function public.rfp_writer_authority_readiness() to service_role;