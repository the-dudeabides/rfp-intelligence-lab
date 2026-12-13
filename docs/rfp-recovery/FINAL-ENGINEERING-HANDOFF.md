# Final Engineering Handoff (Recovery Sprint)

## Summary

Browser-independent discovery uses **Sheets manifest + intake → hosted coordinator cron → authoritative writer gate → canonical writes**, with **digest plan gating** and **hosted digest delivery cron** (`POST /api/digest/deliver`). Writer authority (Supabase RPC when configured) enforces mutation ownership; Sheets `Writer coordination` is advisory. Discovery digest eligibility requires manifest submission completion **and** ingestion processing completion.

## Branch / commits

- Branch: `feat/rfp-recovery-01`
- Base: `1345f9e`
- Prior verified: `fdd848a` (INT-02/03 docs)
- PR: https://github.com/the-dudeabides/rfp-intelligence-lab/pull/9
- Final SHA: *(see RFP-RECOVERY-05 commit on this branch)* — supersedes `18bd16c` / `4ba6a63`

## GO / NO-GO (engineering pre-authorization)

| Gate | Engineering recommendation |
|------|----------------------------|
| Code merge | **GO** after CI + PR review |
| Production deployment | **NO-GO** until secrets + worksheets |
| Writer authority (hosted) | **NO-GO** until migrations applied on approved Supabase + probe passes |
| Writer authority (isolated Postgres) | **GO** — `bun run test:writer-authority:postgres` with `RFP_WRITER_AUTHORITY_DATABASE_URL` |
| Discovery intake activation | **NO-GO** until seven auxiliary worksheets + manifest protocol |
| Canonical ingestion activation | **NO-GO** until machine token + writer authority verified hosted |
| Hosted coordinator cron | **NO-GO** until `RFP_COORDINATOR_SECRET` + cron wired |
| Hosted digest delivery cron | **NO-GO** until dry-run smoke + optional Gmail |
| Production digest activation | **NO-GO** until digest plan + ledger verified |
| Unattended scheduled operation | **NO-GO** until SCHEDULED acceptance |

## Josh actions (secrets + cron)

Follow `PROVISIONING.md` (PowerShell examples). Minimum:

1. Create **seven** auxiliary worksheet tabs; run `POST /api/coordinator/init-worksheets`.
2. Provision secrets per `INTEGRATION-ORCHESTRATION.md` + `WRITER-AUTHORITY-DEPENDENCY.md`.
3. Enable coordinator cron (`/api/coordinator/run`) and digest delivery cron (`/api/digest/deliver`).
4. Hosted smoke: manifest + `zero_run` intake → coordinator → digest dry-run.

## ChatGPT actions

Follow `CHATGPT-INTEGRATION-HANDOFF.md` — maintain manifest, append intake, rely on hosted coordinators for processing and delivery resume.

## Key files

- `src/lib/writer-authority.server.ts`
- `src/lib/canonical-mutation.server.ts`
- `src/lib/discovery-run-completion.ts`
- `src/lib/ingestion-coordinator.server.ts`
- `src/lib/digest-delivery-coordinator.server.ts`
- `src/lib/worksheet-init.server.ts`
- `src/test/recovery-03-acceptance.test.ts`
- `src/test/writer-authority-postgres.acceptance.test.ts`
- `src/test/writer-authority.adapter.test.ts`
- `supabase/migrations/20251213040000_rfp_authority_schema.sql`
- `supabase/migrations/20251213040001_rfp_authority_rpcs.sql`
- `docs/rfp-recovery/WRITER-AUTHORITY-DEPENDENCY.md`
- `docs/rfp-recovery/PROVISIONING.md`

## package-lock.json

Untracked `package-lock.json` is prettier-ignored; primary lockfile remains `bun.lock`. Do not commit incidental lock regeneration unless npm becomes the canonical installer.