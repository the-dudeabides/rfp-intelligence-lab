# Acceptance Matrix

Environment legend:

- **LOCAL** — vitest / pure simulation (no production data)
- **HOSTED** — existing production hosted UAT/release gates (not interchangeable with isolated acceptance)
- **ISOLATED** — acceptance Supabase `pcccjzfiidkulktblqmr` and guarded noncanonical Vercel preview
- **SCHEDULED** — production automation + hosted coordinator cron, or explicitly isolated one-time scheduled producer test (stated per row)

## Mutually exclusive summary (no double counting)

| Bucket | Pass | Partial | Not run | Fail | Total rows |
|--------|------|---------|---------|------|------------|
| LOCAL | 50 | 1 | 0 | 0 | 51 |
| HOSTED | 0 | 0 | 5 | 0 | 5 |
| ISOLATED | 12 | 1 | 1 | 0 | 14 |
| SCHEDULED | 1 | 0 | 2 | 0 | 3 |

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
| REC-04-01 | Postgres writer authority transactional acceptance | LOCAL | PASS | `writer-authority-postgres.acceptance.test.ts` (requires explicitly authorized localhost `RFP_DISPOSABLE_TEST_DATABASE_URL`; never acceptance) |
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
| ACT-01A-07 | Hosted preview acceptance (noncanonical registry) | ISOLATED | PARTIAL | ACT-04 zero-run and ACT-05 nonzero insert/revision verified. Actual ambiguous provider recovery remains open |
| ACT-01A-08 | Scheduled runner HTTP intake (ChatGPT secret vault) | SCHEDULED | NOT RUN | Intake diagnostic + POST acceptance |
| ACT-02B-01 | Independent-connection Postgres concurrency certification | ISOLATED | PASS | Recertified 6/6: `ACT-02B-2026-12-15T03-44-51-589Z`, PIDs 46811/46812; 3 new tagged claims independently read back |
| ACT-02C-01 | Preview negative runtime auth (no bearer) | ISOLATED | PASS | Operator runner `ACT-02C02E-2026-12-15T03-59-35-583Z` HTTP/DB PASS; also intake-only drain rejected |
| ACT-02C-02 | Positive intake diagnostic + staging preflight | ISOLATED | PASS | Same run; asserted 200 JSON, safe machine token, registry connectivity, Supabase and isolated fixture preflight |
| ACT-02D-01 | Staging simulate drain read-only (pause + operational) | ISOLATED | PASS | Same run: paused BLOCKED x2; operational WOULD_QUEUE x2; independent unchanged Sheets readback |
| ACT-02D-02 | Zero authority mutation during simulate interval | ISOLATED | PASS | Runner per-phase fingerprints; post-run 3 claims, 0 digest attempts; only intentional pause-clear/restore audit rows |
| ACT-02E-01 | Acceptance RPC privilege hardening reconciliation | ISOLATED | PASS | Existing migration reconciled; 20/20 service_role, 0 anon/auth, 4/4 RLS |
| ACT-02E-02 / ACT-03A | Fresh disposable migration-chain replay | LOCAL | PASS | Ephemeral PostgreSQL 17 GitHub CI run 49461943109, all 10 migrations; no hosted DB reset |
| ACT-03B | Hosted intake, identical replay, conflicting payload, absent mutation receipt | ISOLATED | PASS | ACT-03-2026-12-15T04-21-03-084Z and independently matched one DB claim / one Sheets row |
| ACT-03C | Hosted simulated digest delivery and replay suppression | ISOLATED | PASS | Same run; exactly one SENT attempt with sim-provider ID; no real email |
| ACT-03D | Actual isolated scheduled Sheets producer | SCHEDULED | PASS | ACT-03-SCHED-001, exact 14 cells, one row, PENDING; not direct HTTP or production scheduled end-to-end |
| ACT-03E-01 / ACT-04B | Actual guarded staging consumer and acknowledgement (fixed zero-run) | ISOLATED | PASS | ACT-04 hosted run 04:34:00.853Z; ACKED readback |
| ACT-03E-02 / ACT-04C | Terminal coordinator mutation receipt (fixed zero-run) | ISOLATED | PASS | Same run; one committed audit, one run, one receipt; correct order |

ACT-03 evidence: [ACT-03-HOSTED-EVIDENCE.md](../rfp-activation/ACT-03-HOSTED-EVIDENCE.md). Production release remains NO-GO.

| ID | Scenario | Env | Result | Evidence |
|----|----------|-----|--------|----------|
| ACT-04D | Hosted after-intake and after-commit checkpoint recovery and replay | ISOLATED | PASS | One authoritative begin and commit; no duplicate intake, run, or receipt |
| ACT-04E-01 | Generic coordinator multi-table nonzero insert/revision with terminal receipt | ISOLATED | PASS | ACT-05 561176b hosted insert, amendment, replay and independent readback. Audit pairs 34/35 and 44/45 |
| ACT-04E-02 | Actual ambiguous external mutation recovery | ISOLATED | NOT RUN | Local fail-closed quarantine test passes; hosted interrupted provider write not executed |

ACT-04 evidence: [ACT-04-HOSTED-EVIDENCE.md](../rfp-activation/ACT-04-HOSTED-EVIDENCE.md). Production remains NO-GO.

## ACT-05 checkpoint

[Engineering evidence and rollback](../rfp-activation/ACT-05-READINESS.md). [ACT-05 isolated results](../rfp-activation/ACT-05-HOSTED-EVIDENCE.md) close ACT-04E-01. ACT-04E-02 remains open. Local provider simulation, disposable PostgreSQL and isolated operator execution are separate gates. Keep production on hold.
