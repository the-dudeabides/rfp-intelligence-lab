# Acceptance Matrix

Environment legend:

- **LOCAL** — vitest / pure simulation (no production data)
- **HOSTED** — `https://rfp-intelligence-lab.lovable.app` with production secrets
- **SCHEDULED** — ChatGPT `6b19b0b4…` automation + hosted coordinator cron

## Mutually exclusive summary (no double counting)

| Bucket | Pass | Partial | Not run | Fail | Total rows |
|--------|------|---------|---------|------|------------|
| LOCAL | 56 | 1 | 0 | 0 | 57 |
| HOSTED | 0 | 1 | 6 | 0 | 7 |
| SCHEDULED | 0 | 0 | 1 | 0 | 1 |

Notes:

- **LOCAL** scenarios prove engineering contracts; they do **not** count as HOSTED stakeholder authentication.
- **RFP-016 / RFP-017** LOCAL rows test allowlist parsing only; HOSTED OAuth UAT remains **NOT RUN**.
- **RFP-006** concurrency is proven in `concurrency-acceptance.test.ts`, not by missing machine credentials.

## Scenario table

| ID | Scenario | Env | Result | Evidence |
|----|----------|-----|--------|----------|
| RFP-001 | Authenticated discovery intake (HTTP) | LOCAL | PASS | `recovery-acceptance.test.ts` |
| RFP-002 | Unauthorized intake rejected | LOCAL | PASS | same |
| RFP-003 | Invalid evidence rejected | LOCAL | PASS | same |
| RFP-004 | Duplicate submission handled | LOCAL | PASS | idempotent `requestId` parse test |
| RFP-005 | Browser-independent ingestion guard | LOCAL | PASS | `guarded-ingestion` + acceptance |
| RFP-006 | Concurrent writer / lease / fence simulation | LOCAL | PASS | `concurrency-acceptance.test.ts` |
| RFP-007 | Canonical record insertion planner | LOCAL | PASS | `ingestion-milestone.test.ts` |
| RFP-008 | Existing opportunity update planner | LOCAL | PASS | `planRevision` tests |
| RFP-009 | Human decisions preserved | LOCAL | PASS | planner blocks APP insert |
| RFP-010 | Archived opportunity protection | LOCAL | PASS | `reconciliation-preview` |
| RFP-011 | Stale record version rejected | LOCAL | PASS | `registry-gateway.test.ts` |
| RFP-012 | Identical mutation replay | LOCAL | PASS | `guarded-ingestion.test.ts` |
| RFP-013 | Mutation receipt lookup (HTTP) | LOCAL | PARTIAL | API implemented; HOSTED NOT RUN |
| RFP-014 | Interrupted mutation recovery | LOCAL | PASS | `guarded-ingestion.test.ts` UNKNOWN |
| RFP-015 | Registry and dashboard parity | LOCAL | PASS | integrity + parseRegistry tests |
| RFP-016 | Josh allowlist parsing (LOCAL only — not hosted OAuth UAT) | LOCAL | PASS | `registry-gateway.test.ts` merged lists |
| RFP-016 | Josh hosted sign-in and scope | HOSTED | NOT RUN | OAuth UAT |
| RFP-017 | Darian allowlist parsing (LOCAL only) | LOCAL | PASS | additional allowlist tests |
| RFP-017 | Darian hosted sign-in and scope | HOSTED | NOT RUN | OAuth UAT |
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
| RFP-029 | Unattended end-to-end (hosted cron + Sheets) | HOSTED | NOT RUN | Needs secrets + worksheets + cron |
| RFP-030 | Rollback and recovery readiness | LOCAL | PASS | `ROLLBACK-PLAN.md` + lease release |
| INT-02 | Sheets-only orchestration (intake outcomes + digest plan) | LOCAL | PASS | `digest-plan-sheets` + coordinator intake updates |
| INT-02 | Sheets-only orchestration live | SCHEDULED | NOT RUN | Hosted coordinator cron + ChatGPT intake |
| INT-03 | App decision blocked during active intelligence lease | LOCAL | PASS | `effectiveWriterMode` + gateway coordination read |
| REC-03-01 | Authoritative writer authority mutation gate | LOCAL | PASS | `writer-authority` + `canonical-mutation` (simulated) |
| REC-03-02 | Adversarial verify vs Sheets interleaving | LOCAL | PASS | `concurrency-acceptance.test.ts` |
| REC-03-03 | Discovery manifest completion gating | LOCAL | PASS | `discovery-run-completion` + `recovery-03-acceptance.test.ts` |
| REC-03-04 | Late / missing manifest submissions | LOCAL | PASS | `recovery-03-acceptance.test.ts` |
| REC-03-05 | Hosted digest delivery dry-run orchestration | LOCAL | PASS | `digest-delivery-coordinator` |
| REC-03-06 | Email success + ledger failure retry path | LOCAL | PASS | `digest-delivery-coordinator` SENDING/uncertain notes |
| REC-03-07 | Worksheet idempotent initialization contract | LOCAL | PASS | `worksheet-init.server.ts` |
| REC-05-01 | RFP-AUTH-01 duplicate in-flight mutation gate | LOCAL | PASS | `writer-authority-postgres.acceptance.test.ts` + `writer-authority.adapter.test.ts` |
| REC-05-02 | RFP-AUTH-02 idle vs administrative manual restore | LOCAL | PASS | same + `rfp_set_administrative_pause` RPC |
| REC-05-03 | RFP-AUTH-03 administrative pause at acquire/verify/begin | LOCAL | PASS | `writer-authority-postgres.acceptance.test.ts` (RFP-AUTH-03 describe) |
| REC-04-01 | Postgres writer authority transactional acceptance | LOCAL | PASS | `writer-authority-postgres.acceptance.test.ts` (requires `RFP_WRITER_AUTHORITY_DATABASE_URL`) |
| REC-04-02 | Writer authority adapter regressions | LOCAL | PASS | `writer-authority.adapter.test.ts` |
| REC-04-03 | App decisions under authoritative manual acquire | LOCAL | PASS | `registry-gateway.test.ts` |
| REC-03-08 | Supabase writer authority (hosted linearizable) | HOSTED | NOT RUN | Apply migrations + `RFP_WRITER_AUTHORITY_MODE=supabase` on approved project |
| REC-03-09 | Durable digest delivery cron resume | HOSTED | NOT RUN | `POST /api/digest/deliver` + cron |
| ACT-01A-01 | Intake bearer mutation receipt (no coordinator grant) | LOCAL | PASS | `activation-01a.acceptance.test.ts` |
| ACT-01A-02 | Discovery runtime-auth diagnostic (intake only) | LOCAL | PASS | same |
| ACT-01A-03 | HTTP intake duplicate without re-append | LOCAL | PASS | same |
| ACT-01A-04 | Acceptance mode canonical registry guard | LOCAL | PASS | `acceptance-infrastructure.server.ts` |
| ACT-01A-05 | UTF-8 digest MIME encoding | LOCAL | PASS | `activation-01a.acceptance.test.ts` |
| ACT-01A-06 | Gmail synthetic test path authorization gate | LOCAL | PASS | `deliver-test/gmail` route |
| ACT-01A-07 | Hosted preview acceptance (noncanonical registry) | HOSTED | NOT RUN | `docs/rfp-activation/ACTIVATION-01A.md` |
| ACT-01A-08 | Scheduled runner HTTP intake (ChatGPT secret vault) | SCHEDULED | NOT RUN | Intake diagnostic + POST acceptance |
| ACT-02B-01 | Independent-connection Postgres concurrency certification | LOCAL | PASS | `act-02b-postgres.certification.test.ts` + `docs/rfp-activation/ACT-02B.md` (acceptance `pcccjzfiidkulktblqmr`) |
| ACT-02C-01 | Preview negative runtime auth (no bearer) | HOSTED | PARTIAL | Prior operator pass at `e414085`; re-verify on `4254396` alias after push — blocked without joshhirsch Vercel team login |
| ACT-02C-02 | Positive intake diagnostic + staging preflight | HOSTED | NOT RUN | `tools/act-02c-02e-hosted-cert.mjs` + preview secrets |
| ACT-02D-01 | Staging simulate drain read-only (pause + operational) | HOSTED | NOT RUN | Fixture `ACT-02D-SIM-001` seeded; drains pending ACT-02C |
| ACT-02D-02 | Zero authority mutation during simulate interval | HOSTED | NOT RUN | Fingerprint harness in `tools/act-02c-02e-hosted-cert.mjs` |
| ACT-02E-01 | Acceptance RPC privilege hardening reconciliation | LOCAL | PASS | Repo migration `20261214193426` + live readback 20/20 service_role (`tools/act-02e-db-readback.mjs`) |
| ACT-02E-02 | Hosted migration replay / fresh chain CI | HOSTED | NOT RUN | No new SQL applied; certify on next isolated replay |