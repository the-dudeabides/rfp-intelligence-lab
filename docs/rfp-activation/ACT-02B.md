# ACT-02B — Independent-connection PostgreSQL concurrency certification

**Status:** PASS  
**Run tag:** `ACT-02B-2026-12-15T02-27-34-674Z`  
**Started:** 2026-12-15T02:27:34.674Z  
**Completed:** 2026-12-15T02:27:36.321Z  
**Harness:** `src/test/act-02b-postgres.certification.test.ts` (uses `writer-authority-postgres.harness` RPC helpers; **does not** call `resetWriterAuthorityState` or truncate authority tables).

## Authorized database

| Check | Result |
| --- | --- |
| Supabase project ref | `pcccjzfiidkulktblqmr` (present in pooler username / host) |
| Project name | `rfp-intelligence-lab-acceptance` (operator-authorized target) |
| Pool host | `aws-2-us-east-1.pooler.supabase.com:5432` |
| `rfp_writer_authority_probe` | `ok: true` at start (`mode: paused`, `fence: 6`) |
| Production / canonical registry | **Not accessed** |

Connection string source: local `RFP_WRITER_AUTHORITY_DATABASE_URL` (session pooler).

## Independent connections

| Connection | `pg_backend_pid()` |
| --- | ---: |
| Left | 40520 |
| Right | 40517 |
| Distinct backends | **Yes** |

## Non-destructive posture

- No `resetWriterAuthorityState`, no `TRUNCATE` on `rfp_authority.*`.
- Preflight **released** an expired-or-active writer lease only when `writer_state` showed a held `intelligence`/`manual` session (operational cleanup after an earlier aborted run).
- New rows use `ACT-02B-{timestamp}` discovery run ids only; prior acceptance audit/mutation history preserved.

## Administrative pause

| Phase | `administrative_pause` |
| --- | --- |
| Before run | `false` |
| During concurrency scenarios (01–05) | Cleared only when pre-run pause was `true` (not required this run) |
| After certification | **`true`** (restored/enforced via `rfp_set_administrative_pause`) |

## Scenario matrix

| ID | Requirement | Overlap mechanism | Result |
| --- | --- | --- | --- |
| ACT-02B-01 | Concurrent writer exclusion | Parallel `rfp_acquire_writer_session` on two connections (same `p_now_ms`) | **PASS** — one `acquired: true` (fence 7), peer `Writer authority held by another owner` |
| ACT-02B-02 | Concurrent identical intake claims | Overlapping `rfp_discovery_intake_claim` while one session holds transactional row lock path | **PASS** — one `execution_grant`, other `in_flight` / holder mismatch |
| ACT-02B-03 | Conflicting payload rejection | Sequential claims, distinct digests, same identity | **PASS** — `conflict: true`, `payload_digest_mismatch` |
| ACT-02B-04 | Concurrent quarantine recovery | Parallel `rfp_discovery_intake_recover` after quarantine transition | **PASS** — exactly one `ok: true`, fence `1 → 2`; loser `recovery_requires_quarantined_status` (race with transition visibility) |
| ACT-02B-05 | Stale worker fence rejection | Valid session on left; `rfp_begin_canonical_mutation` on right with `fence - 1` | **PASS** — `allowed: false`, `disposition: rejected` |
| ACT-02B-06 | Administrative pause enforcement | `rfp_set_administrative_pause(true)` then acquire on right | **PASS** — `Administrative pause blocks new writer session acquisition` |

## Evidence snapshots (RPC payloads)

### ACT-02B-01 — writer acquire

- **Left:** `{ acquired: true, fence: 7, expires_at_ms: 1797301716393 }`
- **Right:** `{ acquired: false, fence: 7, reason: "Writer authority held by another owner" }`

### ACT-02B-02 — intake claim

- **Grant (right):** `disposition: execution_grant`, `worker_owner: worker-b`, `sheets_projection: grant`
- **Peer (left):** `disposition: in_flight`, `reason: active_execution_holder_mismatch`

### ACT-02B-03 — digest conflict

- **Conflict:** `disposition: rejected`, `conflict: true`, `reason: payload_digest_mismatch`

### ACT-02B-04 — fenced recovery

- **Success (right):** `ok: true`, `fence: 2`, `disposition: execution_grant`
- **Failure (left):** `ok: false`, `reason: recovery_requires_quarantined_status`

### ACT-02B-05 — stale fence

- **Stale begin:** `allowed: false`, `reason: Writer authority session invalid at mutation boundary`

### ACT-02B-06 — pause

- **Under pause:** `acquired: false`, `reason: Administrative pause blocks new writer session acquisition`

## Lock / serialization behavior

- Writer exclusion: both backends invoked `rfp_acquire_writer_session` in the same wall-clock window; Postgres serialized `writer_state` `FOR UPDATE`, yielding one winner and one explicit hold rejection.
- Intake claims: `discovery_intake_claim` row-level exclusivity produced a single `execution_grant` under concurrent workers.
- Recovery: parallel recover RPCs contended on the quarantined intake row; one fenced recovery succeeded.

## Re-run

```powershell
cd c:\Users\Josh_\projects\rfp-intelligence-lab
$env:RFP_WRITER_AUTHORITY_DATABASE_URL = "<acceptance pooler URL>"
npm run test:act-02b:postgres
```

Vitest prints a single-line `__ACT02B_JSON__…__END__` blob with full structured evidence for archival.

## Out of scope (explicitly not performed)

- Production Supabase or registry
- Google Sheets mutation
- Email / scheduled drains
- PR #13 merge or production deploy