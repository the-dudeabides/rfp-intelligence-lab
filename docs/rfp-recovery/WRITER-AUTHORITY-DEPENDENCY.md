# Writer authority dependency (minimum infrastructure)

## Finding

The application **does not** ship an activated transactional database or Supabase migrations. Google Sheets auxiliary tabs (including `Writer coordination`) cannot provide atomic compare-and-swap. The guarded ingestion contract (`guarded-ingestion.ts`) requires a serializable store adapter for linearizable writer exclusion.

## Required production dependency

| Component | Purpose |
|-----------|---------|
| Lovable-managed **Supabase Postgres** (or equivalent approved transactional store) | Single-row writer authority with RPC fences |
| `RFP_WRITER_AUTHORITY_MODE=supabase` | Select durable adapter |
| `RFP_SUPABASE_URL` + `RFP_SUPABASE_SERVICE_ROLE_KEY` | Server-only RPC access |

Without these secrets, the coordinator runs in **`memory-simulated`** mode for local acceptance only. Hosted multi-instance runs remain **NO-GO**.

## RPC contract (apply via Lovable — not in repo migrations)

```sql
create table if not exists rfp_writer_authority (
  id int primary key default 1 check (id = 1),
  mode text not null default 'paused',
  owner text not null default '',
  window_id text not null default '',
  fence int not null default 0,
  expires_at_ms bigint not null default 0,
  inflight_request_id text not null default ''
);

insert into rfp_writer_authority (id) values (1) on conflict do nothing;
```

Implement RPC functions:

- `rfp_acquire_writer_session(p_owner, p_window_id, p_mode, p_ttl_ms, p_now_ms)` — atomic CAS on `fence`, reject when held or inflight.
- `rfp_begin_canonical_mutation(p_owner, p_window_id, p_fence, p_request_id, p_now_ms)` — verify session + set `inflight_request_id`.
- `rfp_end_canonical_mutation(p_owner, p_fence, p_request_id, p_outcome)` — clear inflight; optional pause on `aborted`.
- `rfp_release_writer_session(p_owner, p_fence, p_now_ms)` — pause mode when fence matches.
- `rfp_effective_app_writer_mode(p_env_mode, p_now_ms)` — return `intelligence` when active intelligence session held.

Server adapter: `src/lib/writer-authority.server.ts` (`createSupabaseWriterAuthorityStore`).

## Coordination boundary

1. **Acquire** authoritative session (Supabase).
2. **Mirror** advisory state to `Writer coordination` worksheet for dashboard visibility.
3. **Guarded ingest** in memory (`AtomicStore`) with matching fence/window.
4. **`withAuthoritativeCanonicalMutation`** wraps every canonical Sheets append/replace.
5. **Release** authority session; advisory lease row returns to `paused`.

Application decisions (`/api/registry/decision`) consult authoritative `effectiveAppWriterMode` in addition to the Sheets lease row.