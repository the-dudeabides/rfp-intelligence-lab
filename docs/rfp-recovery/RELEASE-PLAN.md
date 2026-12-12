# Release Plan

1. Merge `feat/rfp-recovery-01` → `main` after CI green and PR review (Josh).
2. In Lovable secrets: set `RFP_REGISTRY_REFRESH_TOKEN`, `RFP_DISCOVERY_INTAKE_SECRET`, `RFP_COORDINATOR_SECRET`.
3. Create auxiliary worksheets with exact headers from `coordination-contract.ts`.
4. Hosted smoke: intake `zero_run` → coordinator → receipt → dashboard read.
5. Update ChatGPT automation per `CHATGPT-INTEGRATION-HANDOFF.md`.
6. Pending evidence reconciliation (`PENDING-EVIDENCE-RECONCILIATION.md`).
7. Re-enable digest only when `digest/plan` returns `suppress: false` for a real run.

**Do not** send production digest emails during steps 4–6.