# RFP-ACTIVATION-01B — Transactional intake and delivery hardening

Continues **feat/rfp-activation-01a** / PR #13. **Do not merge** until hosted acceptance passes.

## Workstream summary

| Stream | Scope |
| --- | --- |
| A | Supabase-backed discovery HTTP intake claims before optional Sheets projection |
| B | Synthetic Gmail certification uses digest delivery authority (`SYNTH-GMAIL:{run}` digest runs) |
| C | Scheduled runner transport — see [SCHEDULED-RUNNER-TRANSPORT.md](./SCHEDULED-RUNNER-TRANSPORT.md) |
| D | Local + optional Postgres acceptance tests |

## Safety defaults (unchanged)

Same controls as [ACTIVATION-01A.md](./ACTIVATION-01A.md): paused writer, writeback off, production digest off, acceptance mode on preview, no canonical registry mutations.

## Discovery HTTP intake (transactional)

1. **Identity:** `discoveryRunId` + `requestId` (intake id `{run}:{request}`).
2. **Digest:** normalized `intakePayloadDigest()` persisted on claim.
3. **Replay:** identical digest → `DUPLICATE` without Sheets append.
4. **Conflict:** same identity, different digest → **409**.
5. **Concurrency:** one authoritative claim per identity (Postgres `FOR UPDATE` + unique index).
6. **Lifecycle:** `CLAIMED` → `SHEETS_QUEUED` → `COMPLETED`; uncertain Sheets → `QUARANTINED` (503, reconcile before retry).
7. **Authority:** intake fails closed **503** when Supabase writer authority is not operational (memory allowed only with `RFP_WRITER_AUTHORITY_ALLOW_MEMORY=true` in isolated tests).

Supabase and Google Sheets are **not** atomically coupled.

### Migration (acceptance Supabase only)

Apply with other repo migrations on the **isolated acceptance** authority project:

- `supabase/migrations/20251214130000_rfp_discovery_intake_authority.sql`

## Synthetic Gmail certification

`POST /api/digest/deliver-test/gmail` requires:

- `RFP_DIGEST_TEST_GMAIL_AUTHORIZED=true`
- Production digest **disabled**
- **`idempotencyKey`** (8–128 chars) in JSON body or `X-RFP-Idempotency-Key`
- Optional **`certificationRunId`** (default `SYNTHETIC-GMAIL-CERT`)

Engineering/CI uses **simulated** transport unless `RFP_DIGEST_TEST_GMAIL_LIVE=true` (no Gmail API in CI).

Authoritative delivery uses `digest_delivery_attempt` with `digest_run_id = SYNTH-GMAIL:{certificationRunId}` — isolated from production digest ledger/plan rows.

## Local regression

```powershell
cd c:\Users\Josh_\projects\rfp-intelligence-lab
bun run test
bun run build
# Optional Postgres (isolated DB):
$env:RFP_WRITER_AUTHORITY_DATABASE_URL="postgresql://..."
bun run vitest run src/test/discovery-intake-postgres.acceptance.test.ts
```

## Hosted acceptance (preview)

| ID | Scenario | Evidence |
| --- | --- | --- |
| ACT-01B-01 | Concurrent identical intake HTTP | `activation-01b.acceptance.test.ts` + Postgres |
| ACT-01B-02 | Digest conflict 409 | same |
| ACT-01B-03 | Completion replay | same |
| ACT-01B-04 | Synthetic Gmail idempotent send | preview coordinator secret |
| ACT-01B-05 | Administrative pause | isolated authority project |