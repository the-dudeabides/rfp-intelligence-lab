# Final Engineering Handoff (Recovery Sprint)

## Summary

Browser-independent discovery uses **Sheets manifest + intake → hosted coordinator cron → authoritative writer gate → canonical writes**, with **digest plan gating** and **hosted digest delivery cron** (`POST /api/digest/deliver`). Writer authority and **digest delivery authority** (Supabase RPC when configured) enforce mutation and send ownership; Sheets `Writer coordination`, `Digest delivery queue`, and `Digest ledger` are advisory projections. Discovery digest eligibility requires manifest submission completion **and** ingestion processing completion.

## Branch / commits

- Branch: `feat/rfp-production-certification-01`
- PR: https://github.com/the-dudeabides/rfp-intelligence-lab/pull/11
- Prior verified: `be4ba83` (writer safety fail-closed)
- RFP-DIGEST-07B candidate: see latest push SHA on PR #11

## GO / NO-GO (engineering pre-authorization)

| Gate | Engineering recommendation |
|------|----------------------------|
| Code merge | **GO** after CI + PR review |
| Production deployment | **NO-GO** until secrets + worksheets |
| Writer authority (hosted) | **NO-GO** until migrations applied on approved Supabase + readiness RPC passes |
| Digest delivery authority | **NO-GO** until `20251213210000` + `20251213220000` digest delivery migrations applied |
| Writer authority (isolated Postgres) | **GO** — `npm run test:writer-authority:postgres` with `RFP_WRITER_AUTHORITY_DATABASE_URL` |
| Digest delivery (isolated Postgres) | **GO** — `npm run test:digest-delivery:postgres` with same DB URL |
| Discovery intake activation | **NO-GO** until seven auxiliary worksheets + manifest protocol |
| Canonical ingestion activation | **NO-GO** until machine token + writer authority verified hosted |
| Hosted coordinator cron | **NO-GO** until `RFP_COORDINATOR_SECRET` + cron wired |
| Hosted digest delivery cron | **NO-GO** until dry-run smoke + Gmail + digest authority migration |
| Production digest activation | **NO-GO** until digest plan + ledger verified |
| Unattended scheduled operation | **NO-GO** until SCHEDULED acceptance |

## Josh actions (secrets + cron)

Follow `PROVISIONING.md` (PowerShell examples). Minimum:

1. Create **seven** auxiliary worksheet tabs; run `POST /api/coordinator/init-worksheets`.
2. Provision secrets per `INTEGRATION-ORCHESTRATION.md` + `WRITER-AUTHORITY-DEPENDENCY.md`.
3. Apply Supabase migrations through `20251213220000_rfp_digest_delivery_transactional_corrections.sql`.
4. Enable coordinator cron (`/api/coordinator/run`) and digest delivery cron (`/api/digest/deliver`) only after activation checklist in `PRODUCTION-CERTIFICATION-01.md`.
5. Hosted smoke: manifest + `zero_run` intake → coordinator → digest dry-run → synthetic `deliver-test`.

## ChatGPT actions

Follow `CHATGPT-INTEGRATION-HANDOFF.md` — maintain manifest, append intake, rely on hosted coordinators for processing and delivery resume.

## Key files

- `src/lib/writer-authority.server.ts`
- `src/lib/digest-delivery-authority.server.ts`
- `src/lib/writer-safety-preflight.server.ts`
- `src/lib/canonical-mutation.server.ts`
- `src/lib/digest-delivery-coordinator.server.ts`
- `src/lib/digest-delivery-transport.server.ts`
- `src/lib/runtime-maintenance-diagnostic.server.ts`
- `src/test/digest-delivery-certification.test.ts`
- `src/test/digest-delivery-postgres.acceptance.test.ts`
- `supabase/migrations/20251213210000_rfp_digest_delivery_authority.sql`
- `docs/rfp-recovery/PRODUCTION-CERTIFICATION-01.md`

## Hosted acceptance procedure (read-only / synthetic)

1. `GET /api/coordinator/runtime-auth-diagnostic` with coordinator bearer — expect sanitized errors, no secrets, `administrativePause` from readiness RPC.
2. `GET /api/digest/deliver-test/preview` — synthetic HTML only.
3. `POST /api/digest/deliver-test` with `RFP_DIGEST_TEST_SEND_AUTHORIZED=true` — simulated transport, zero Sheets mutations.
4. Do **not** run `POST /api/digest/deliver` in production until Josh authorizes Gmail and migrations are applied.

## package-lock.json

Untracked `package-lock.json` is prettier-ignored; primary lockfile remains `bun.lock`. Do not commit incidental lock regeneration unless npm becomes the canonical installer.