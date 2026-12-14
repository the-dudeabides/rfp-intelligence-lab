# RFP-ACTIVATION-01C — Exclusive execution and staging queue

Continues **feat/rfp-activation-01a** / PR #13. **Do not merge** until hosted acceptance passes. **Do not** apply production migrations or enable staging drain schedules.

## Workstream summary

| Stream | Scope |
| --- | --- |
| A | Exclusive intake execution — worker fencing, `execution_grant` vs `in_flight` replays |
| B | Ambiguous persistence recovery — digest + identity reconcile, quarantine + `rfp_discovery_intake_recover` |
| C | Real concurrency certification — independent Postgres connections + held-append HTTP test |
| D | Isolated Google Sheets staging queue transport (separate workbook id) |
| E | Release acceptance — local tests, build, CI matrix |

## Discovery intake execution semantics

`rfp_discovery_intake_claim` returns a **disposition**:

| Disposition | Meaning |
| --- | --- |
| `execution_grant` | New or recovered holder may reserve Sheets projection |
| `in_flight` | Same identity already held or `SHEETS_QUEUED` projection active |
| `completed_replay` | Authoritative `COMPLETED` — no append |
| `uncertain` | `QUARANTINED` — requires `rfp_discovery_intake_recover` |
| `rejected` | Conflict, pause, or validation failure |

Sheets append path reserves projection (`CLAIMED` → `SHEETS_QUEUED`) before calling Google append, then completes (`SHEETS_QUEUED` → `COMPLETED`) only after authoritative transitions succeed.

## Staging queue (isolated workbook)

| Item | Value |
| --- | --- |
| Env | `GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID` (must differ from `GOOGLE_SPREADSHEET_ID`) |
| Worksheet | `Discovery staging` |
| Headers | See `discoveryStagingQueueHeaders` in `coordination-contract.ts` |
| Preflight | `GET /api/discovery/staging/preflight` (intake or coordinator bearer) |
| Drain | `POST /api/discovery/staging/drain` body `{ "mode": "simulate" \| "commit" }` (coordinator bearer) |
| Commit gate | `RFP_DISCOVERY_STAGING_DRAIN_ENABLED=true` (default **off**) |

Treat staged rows as **untrusted**. Duplicate staging row IDs quarantine. Malformed digest / identity quarantine. Ack columns `L:N` reconcile operator-visible status.

Scheduled Vercel cron wiring is documented only — **not enabled** in this release.

## Migration inventory (acceptance Supabase only)

Apply in order on the **isolated acceptance** authority project:

1. `supabase/migrations/20251214130000_rfp_discovery_intake_authority.sql`
2. `supabase/migrations/20251214140000_rfp_discovery_intake_execution_semantics.sql`

## Local regression

```powershell
cd c:\Users\Josh_\projects\rfp-intelligence-lab
bun run test
bun run build
$env:RFP_WRITER_AUTHORITY_DATABASE_URL="postgresql://..."
bun run test:discovery-intake:postgres
```

## Hosted acceptance matrix

| ID | Scenario | Evidence |
| --- | --- | --- |
| ACT-01C-01 | Different workers — only grant holder | `activation-01c.acceptance.test.ts` |
| ACT-01C-02 | Quarantine + fenced recovery | same + Postgres recover RPC |
| ACT-01C-03 | Concurrent HTTP — one append | same |
| ACT-01C-04 | Duplicate/conflicting Sheets rows | same |
| ACT-01C-05 | Staging preflight + simulate drain | same |
| ACT-01C-06 | Concurrent synthetic Gmail HTTP | same |
| ACT-01C-07 | Simulated certification identity | same |
| ACT-01C-08 | Stale fence transitions blocked | same |
| ACT-01C-09 | Staging drain coordinator-only | same |
| PG-01C-01 | Independent-connection concurrent claim | `discovery-intake-postgres.acceptance.test.ts` |
| PG-01C-02 | `anon` role cannot execute intake RPCs | same |

## Operational configuration (preview)

Set on Vercel preview with `RFP_ACCEPTANCE_MODE=true`:

- Noncanonical `GOOGLE_SPREADSHEET_ID`
- `GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID` (isolated copy workbook)
- `RFP_WRITER_AUTHORITY_MODE=supabase` + acceptance Supabase credentials
- `RFP_DISCOVERY_STAGING_DRAIN_ENABLED=false` until operator enables commit drain

No changes to the existing ChatGPT automation prompt in this release.