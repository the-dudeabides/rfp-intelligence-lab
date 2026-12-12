# Release Plan

1. Merge `feat/rfp-recovery-01` → `main` after CI green and PR review (Josh).
2. In Lovable secrets: set `RFP_REGISTRY_REFRESH_TOKEN`, `RFP_DISCOVERY_INTAKE_SECRET`, `RFP_COORDINATOR_SECRET`.
3. Create auxiliary worksheets with exact headers from `coordination-contract.ts` (five tabs including **Digest delivery plan**).
4. Enable hosted coordinator cron per `INTEGRATION-ORCHESTRATION.md` (processing only).
5. Hosted smoke: intake `zero_run` → coordinator → intake outcome + dashboard read.
6. Update ChatGPT automation per `CHATGPT-INTEGRATION-HANDOFF.md`.
7. Pending evidence reconciliation (`PENDING-EVIDENCE-RECONCILIATION.md`).
8. Re-enable digest only when `Digest delivery plan` shows `Suppress delivery=FALSE` and `Intake complete=TRUE`.

**Do not** send production digest emails during steps 5–7.