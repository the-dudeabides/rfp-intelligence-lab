# RFP-ACTIVATION-01D — Simulation safety and staging integrity

Continues **feat/rfp-activation-01a** / PR #13. **Do not merge** until hosted acceptance passes. **Do not** apply production migrations, enable cron drains, alter ChatGPT automation, send email, or mutate the canonical registry.

## Corrective scope

| ID | Fix |
| --- | --- |
| P0-01 | Staging `simulate` drain is read-only: `classifyDiscoveryIntakeForStagingSimulation` — no Supabase claims, no intake append, no staging ack writes, no Gmail |
| P0-02 | Sheets reconcile requires JSON `digest` field exact match plus object `command` — no substring fallback |
| P0-03 | Per-invocation `newDiscoveryIntakeWorkerOwner()`; `in_flight` claims return `blocked`, never `duplicate` |
| P1-01 | Staging ack checks row fingerprint before PUT; ack failures reported; transient `blocked`/`unavailable` leave row `PENDING` |

## Zero-side-effect simulation evidence (local)

`activation-01d.acceptance.test.ts` **ACT-01D-01** asserts under operational memory authority (`RFP_WRITER_AUTHORITY_ALLOW_MEMORY=true`, no administrative pause):

- `appendCalls === 0`
- `stagingPutCalls === 0`
- `intakeClaimRpcCalls === 0`
- Notes include `{stagingRowId}:WOULD_QUEUE`
- Post-drain probe still receives `execution_grant` (no prior claim consumed identity)

## Local regression

```powershell
cd c:\Users\Josh_\projects\rfp-intelligence-lab
bun run test
bun run build
```

Optional Postgres intake certification (acceptance Supabase only):

```powershell
$env:RFP_WRITER_AUTHORITY_DATABASE_URL="postgresql://..."
bun run test:discovery-intake:postgres
```

## Hosted acceptance runbook (isolated staging architecture)

** Preconditions**

- Vercel preview with `RFP_ACCEPTANCE_MODE=true`
- `GOOGLE_SPREADSHEET_ID` = non-canonical fixture workbook
- `GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID` = isolated staging workbook (≠ canonical, ≠ intake sheet)
- `RFP_WRITER_AUTHORITY_MODE=supabase` + acceptance project credentials
- `RFP_DISCOVERY_STAGING_DRAIN_ENABLED=false` (commit drain stays off unless explicitly testing commit in isolation)
- Migrations applied **only** on acceptance Supabase: `20251214130000_rfp_discovery_intake_authority.sql`, `20251214140000_rfp_discovery_intake_execution_semantics.sql`

** Steps**

1. `GET /api/discovery/staging/preflight` — coordinator or intake bearer; expect `ok: true`, `readOnly: true`, isolated workbook id.
2. Seed one valid `PENDING` row on `Discovery staging` (schema v1, digest aligned to payload JSON).
3. `POST /api/discovery/staging/drain` body `{"mode":"simulate"}` — coordinator bearer only.
4. Expect HTTP 200, `mode: "simulate"`, note `*:WOULD_QUEUE` (or `WOULD_DUPLICATE` if intake row already exists), `blocked`/`rejected` consistent with classification, **no** change to staging ack columns `L:N` and **no** new `Discovery intake` row.
5. Re-run drain; counts should be stable (row still `PENDING`).
6. (Optional isolated commit proof) Enable drain commit only on disposable workbooks: set `RFP_DISCOVERY_STAGING_DRAIN_ENABLED=true`, repeat with `{"mode":"commit"}`; verify ack updates and intake projection; then disable flag.

** Forbidden in this release**

- Merging PR #13 to production default branch without sign-off
- Production Supabase migrations
- Scheduled staging drain cron
- Canonical registry spreadsheet writes