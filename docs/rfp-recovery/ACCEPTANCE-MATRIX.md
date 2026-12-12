# Acceptance Matrix

Environment legend: **LOCAL** = vitest; **HOSTED** = production URL; **SCHEDULED** = ChatGPT 7am automation.

| ID | Scenario | Env | Result | Evidence |
|----|----------|-----|--------|----------|
| RFP-001 | Authenticated discovery intake | LOCAL | PASS | `recovery-acceptance.test.ts` |
| RFP-002 | Unauthorized intake rejected | LOCAL | PASS | same |
| RFP-003 | Invalid evidence rejected | LOCAL | PASS | same |
| RFP-004 | Duplicate submission handled | LOCAL | PASS | idempotent `requestId` parse test |
| RFP-005 | Browser-independent ingestion | LOCAL | PASS | `guarded-ingestion` + acceptance |
| RFP-006 | Concurrent writer protection | LOCAL | PASS | coordinator blocked without machine token |
| RFP-007 | Canonical record insertion | LOCAL | PASS | `ingestion-milestone.test.ts` planner |
| RFP-008 | Existing opportunity update | LOCAL | PASS | `planRevision` tests |
| RFP-009 | Human decisions preserved | LOCAL | PASS | `planRevision` APP row + planner blocks APP insert |
| RFP-010 | Archived opportunity protection | LOCAL | PASS | `reconciliation-preview` |
| RFP-011 | Stale record version rejected | LOCAL | PASS | `registry-gateway.test.ts` expectedVersion |
| RFP-012 | Identical mutation replay | LOCAL | PASS | `guarded-ingestion.test.ts` |
| RFP-013 | Mutation receipt lookup | LOCAL | PARTIAL | API implemented; hosted NOT RUN |
| RFP-014 | Interrupted mutation recovery | LOCAL | PASS | `guarded-ingestion.test.ts` UNKNOWN |
| RFP-015 | Registry and dashboard parity | LOCAL | PASS | integrity + parseRegistry tests |
| RFP-016 | Josh authentication and scope | LOCAL | PASS | allowlist tests; hosted BLOCKED |
| RFP-017 | Darian authentication and scope | LOCAL | PASS | additional allowlist tests; hosted BLOCKED |
| RFP-018 | Unauthorized decision rejected | LOCAL | PASS | `registry-gateway.test.ts` |
| RFP-019 | OAuth return-link integrity | LOCAL | PASS | `digest-oauth-return.test.tsx` |
| RFP-020 | Explicit decision confirmation | LOCAL | PASS | `email-deep-link.test.tsx` |
| RFP-021 | Digest opportunity deduplication | LOCAL | PASS | `digest-eligibility` test |
| RFP-022 | Recipient-specific delivery | LOCAL | PASS | `recipientRetryScope` test |
| RFP-023 | Partial delivery recovery | LOCAL | PASS | failed ledger retry scope test |
| RFP-024 | Successful delivery not repeated | LOCAL | PASS | dedupe ledger test |
| RFP-025 | Zero-opportunity digest suppression | LOCAL | PASS | digest plan test |
| RFP-026 | Blocked ingestion digest suppression | LOCAL | PASS | digest plan test |
| RFP-027 | Dashboard and original RFP links | LOCAL | PASS | `email-deep-link.test.tsx` |
| RFP-028 | All three decision actions | LOCAL | PASS | shortlist/decline/explore tests |
| RFP-029 | Unattended end-to-end execution | HOSTED | NOT RUN | Needs secrets + worksheets + cron |
| RFP-030 | Rollback and recovery readiness | LOCAL | PASS | `ROLLBACK-PLAN.md` + lease release logic |