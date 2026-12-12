# Final Engineering Handoff (Recovery Sprint)

## Summary

Browser-independent discovery ingestion uses **Sheets intake → hosted coordinator cron → canonical writes**, with **Sheets-readable intake outcomes and digest delivery plan** so ChatGPT automation does not require bearer HTTP. Writer coordination uses optimistic lease acquire + fence checks at the guarded-ingest and Sheets commit boundaries. Digest suppression blocks sends until intake reaches terminal states.

## Branch / commits

- Branch: `feat/rfp-recovery-01`
- Base: `1345f9e`
- Final SHA: `9d08261` (INT-02/03)
- Prior SHA: `72fd3d9`
- PR: https://github.com/the-dudeabides/rfp-intelligence-lab/pull/9

## GO / NO-GO (engineering pre-authorization)

| Gate | Engineering recommendation |
|------|----------------------------|
| Code merge | **GO** after CI + PR review |
| Production deployment | **NO-GO** until secrets + worksheets |
| Discovery intake activation | **NO-GO** until worksheets exist |
| Canonical ingestion activation | **NO-GO** until machine token verified hosted |
| Hosted coordinator cron | **NO-GO** until `RFP_COORDINATOR_SECRET` + cron wired |
| Pending evidence reconciliation | **NO-GO** until ChatGPT handoff |
| Production digest activation | **NO-GO** until digest plan + ledger verified |
| Unattended scheduled operation | **NO-GO** until SCHEDULED acceptance |

## Josh actions (secrets + cron)

1. Create **five** auxiliary worksheets (`BASELINE.md`); include new **Digest delivery plan**.
2. Provision Lovable secrets per `INTEGRATION-ORCHESTRATION.md`:
   - `RFP_REGISTRY_REFRESH_TOKEN` (machine Google refresh token)
   - `RFP_COORDINATOR_SECRET` (≥32 random chars)
   - `RFP_DISCOVERY_INTAKE_SECRET` (optional HTTP intake)
3. Keep `RFP_WRITER_MODE=manual` and `RFP_ENABLE_WRITEBACK=true` when authorizing human decisions.
4. Configure **processing-only** cron hitting `POST /api/coordinator/run` at 07:10–07:30 ET (see `INTEGRATION-ORCHESTRATION.md`).
5. Authorize merge/deploy; run synthetic `zero_run` intake + coordinator smoke.
6. Review dry-run reconciliation report.

## Darian actions

1. Optional: repeat digest deep-link UAT on hosted deployment.

## ChatGPT actions

Follow `CHATGPT-INTEGRATION-HANDOFF.md` — append intake, **read Sheets outcomes + digest plan**, maintain digest ledger. Do not depend on coordinator HTTP from the runner.

## Key files

- `src/lib/ingestion-coordinator.server.ts`
- `src/lib/writer-lease.server.ts`
- `src/lib/digest-plan-sheets.server.ts`
- `src/lib/sheets-registry.server.ts`
- `src/lib/recovery-gateway.server.ts`
- `src/test/concurrency-acceptance.test.ts`
- `docs/rfp-recovery/INTEGRATION-ORCHESTRATION.md`