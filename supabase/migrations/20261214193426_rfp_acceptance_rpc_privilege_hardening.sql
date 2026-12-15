-- ACT-02E: Reconcile the existing hosted acceptance privilege hardening migration.
-- Source: acceptance Supabase migration 20261214193426, already applied there.
-- No data modifications. Do not apply to production as part of this sprint.
do $$ declare r record; begin for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'rfp\_%' escape '\' loop execute format('revoke all on function %s from public, anon, authenticated',r.signature); execute format('grant execute on function %s to service_role',r.signature); end loop; end $$;
