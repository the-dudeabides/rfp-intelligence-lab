# Release Plan

1. Merge `feat/rfp-recovery-01` → `main` after CI green and PR review (Josh).
2. In Lovable secrets: set `RFP_REGISTRY_REFRESH_TOKEN`, `RFP_DISCOVERY_INTAKE_SECRET`, `RFP_COORDINATOR_SECRET`.
3. Create auxiliary worksheets (seven tabs) and run `POST /api/coordinator/init-worksheets` (`PROVISIONING.md`).
4. Enable hosted coordinator + digest delivery crons per `INTEGRATION-ORCHESTRATION.md` (processing only).
5. Configure Supabase writer authority per `WRITER-AUTHORITY-DEPENDENCY.md`.
6. Hosted smoke: manifest + `zero_run` intake → coordinator → digest dry-run.
7. Update ChatGPT automation per `CHATGPT-INTEGRATION-HANDOFF.md`.
8. Pending evidence reconciliation (`PENDING-EVIDENCE-RECONCILIATION.md`).
9. Re-enable digest only when manifest complete, `Intake complete=TRUE`, and `Suppress delivery=FALSE`.

**Do not** send production digest emails during steps 5–7.