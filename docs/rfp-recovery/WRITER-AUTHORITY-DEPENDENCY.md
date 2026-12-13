# Writer authority dependency (transactional Supabase)

## Finding

Google Sheets `Writer coordination` is advisory only. Linearizable writer exclusion and canonical mutation fences require Postgres RPCs in schema `rfp_authority`.

## Version-controlled migrations (repo)

Apply **only** to an isolated acceptance database until production release approval:

| File | Purpose |
|------|---------|
| `supabase/migrations/20251213040000_rfp_authority_schema.sql` | `rfp_authority.writer_state`, `mutation_audit`, RLS |
| `supabase/migrations/20251213040001_rfp_authority_rpcs.sql` | Public RPC surface + `service_role` grants |
| `supabase/migrations/20251213050000_rfp_authority_auth_defects.sql` | RFP-AUTH-01/02 gate dispositions, idle vs admin pause |
| `supabase/migrations/20251213060000_rfp_authority_admin_pause_enforcement.sql` | RFP-AUTH-03 administrative pause at acquire, verify, and mutation begin |

Hosted production project `knlbupzwcehswsuaffpj` must **not** receive migrations without explicit release GO.

## Server configuration

| Secret / env | Purpose |
|--------------|---------|
| `RFP_WRITER_AUTHORITY_MODE=supabase` | Select durable adapter |
| `RFP_SUPABASE_URL` | PostgREST base (server-only) |
| `RFP_SUPABASE_SERVICE_ROLE_KEY` | RPC execution (never in browser code) |

`writerAuthorityProductionReady` returns true only when `rfp_writer_authority_probe` succeeds (not credential presence alone).

## RPC contract

| Function | Role |
|----------|------|
| `rfp_writer_authority_probe()` | Operational readiness probe |
| `rfp_acquire_writer_session(p_owner, p_window_id, p_mode, p_ttl_ms, p_now_ms)` | Transactional CAS on `fence` |
| `rfp_verify_writer_session(p_owner, p_window_id, p_mode, p_fence, p_now_ms)` | Session validity (server clock skew ≤ 5m) |
| `rfp_begin_canonical_mutation(...)` | Returns `disposition`: `granted`, `in_flight`, `committed_replay`, or `rejected` (never re-opens a duplicate in-flight slot) |
| `rfp_set_administrative_pause(p_paused, p_now_ms)` | Explicit operator pause; blocks manual even when env is `manual` |
| `rfp_end_canonical_mutation(..., p_outcome)` | `committed` / `aborted` / `uncertain` (quarantine) |
| `rfp_reconcile_uncertain_mutation(..., p_resolution)` | Required before uncertain retry |
| `rfp_release_writer_session(p_owner, p_fence, p_now_ms)` | Safe lease release |
| `rfp_effective_app_writer_mode(p_env_mode, p_now_ms)` | App decision gating |

Permissions: `EXECUTE` granted to `service_role` only; tables in `rfp_authority` have RLS enabled with no `anon` / `authenticated` policies.

Server adapter: `src/lib/writer-authority.server.ts` (`createSupabaseWriterAuthorityStore`).

## Coordination boundary

1. **Acquire** authoritative session (Supabase RPC).
2. **Mirror** advisory state to `Writer coordination`.
3. **Guarded ingest** in memory (`AtomicStore`) with matching fence/window.
4. **`withAuthoritativeCanonicalMutation`** wraps coordinator canonical writes **and** `/api/registry/decision` app commits.
5. **Release** authority session; advisory lease row returns to `paused`.

## Postgres acceptance (isolated)

```powershell
# Example: local Postgres 16
docker run --rm -e POSTGRES_PASSWORD=postgres -p 54329:5432 -d postgres:16
$env:RFP_WRITER_AUTHORITY_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:54329/postgres"
bun run test:writer-authority:postgres
```

Expected: all scenarios in `src/test/writer-authority-postgres.acceptance.test.ts` **PASS** (skipped automatically when `RFP_WRITER_AUTHORITY_DATABASE_URL` is unset in default CI).