# ACT-03 | Controlled operational activation evidence

Date: 2026-12-14 ET (UTC evidence dates 2026-12-15).
Certified application candidate: `a0efa67d3800f926ee1890d28f7b1f758c84b626`.
CI: https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49461943109 (validate and disposable-migration-cert succeeded).
Scope: isolated acceptance only; PR #13 unmerged; production activation **NO-GO**.

## Gates

| Gate | Outcome | Evidence |
|---|---|---|
| ACT-03A | PASS | Fresh PostgreSQL 17 disposable service applied all 10 migrations; 20/20 RPC service_role-only, 0 anon/auth grants, 4/4 RLS, writer probe passed. Run 49460728703 and corrected candidate 49461943109. |
| ACT-03B | PASS | Operator output for ACT-03-2026-12-15T04-21-03-084Z: INTAKE_HTTP_DB_PASS_PENDING_INDEPENDENT_SHEETS_READBACK. Auth, administrative pause, intake creation, exact duplicate, conflict HTTP 409 and authorized absent receipt HTTP 404 passed. Independent acceptance DB and Sheets readback completed below. |
| ACT-03C | PASS (simulated only) | Same run: SIMULATED_PASS; one simulated attempt, zero new attempted sends on replay; exact provider ID and one authoritative SENT row. No live Gmail certification. |
| ACT-03D | PASS (producer only) | Actual one-time scheduled ChatGPT run wrote ACT-03-SCHED-001 via native Google Sheets connector. 14/14 cells, exact compact JSON digest, PENDING, no acknowledgement or quarantine. Independent readback below. Not an authenticated direct scheduled HTTP POST. |
| ACT-03E | PARTIAL / NO-GO | Acceptance HTTP and simulated delivery certified. Staging consumer commit drain and terminal coordinator mutation receipt remain NOT RUN; production writeback guard intentionally unchanged. Production OAuth UAT and actual delivery gates remain separate. |

## Independent readback

Acceptance DB `pcccjzfiidkulktblqmr`, intake workbook `1EOi1bImMpaww8UxKEm5sAu-LlRiYsLTk2ctAAmCqjkQ`; staging workbook `1oJL_Jeq5VeqGzTWJtXJdBxzwo-xPg-17epJlfw1s_k0`.

- Discovery intake A1:J100: exactly two tagged synthetic records, one per distinct certification run (04-16-27-030Z and 04-21-03-084Z). Both PENDING, discovery principal, no processed timestamp. Each matches exactly one COMPLETED DB claim, fence 1, queue_status PENDING, exact payload digest. These are separate runs, not duplicate processing.
- Digest: failed original run digest-ACT-03-2026-12-15T04-16-27-030Z preserved QUARANTINED, fence 1, no provider ID. Successful run digest-ACT-03-2026-12-15T04-21-03-084Z exactly one SENT, fence 1, provider_message_id sim-digest-ACT-03-2026-12-15T04-21-03-084Z. The hosted runner asserted simulated transport, 1 attempted first send, 0 attempted replay and same simulated provider identity.
- Staging A1:N100: original ACT-02D-SIM-001 plus exactly one ACT-03-SCHED-001, both PENDING. New row is 3, schema 1, run RFP-RUN-ACT-03-SCHED-001, request req-act-03-sched-001, zero_run, timestamp 2026-12-15T04:00:00Z, source Synthetic one-shot scheduled transport, manifest {}, exact compact digest, ack fields blank other than PENDING. No staging consumer was run.
- Writer final paused, administrative_pause=true, fence 3, no owner/window/inflight/uncertain request. Audit history preserved (15 rows).

## Incident and remediation

The first hosted attempt failed with Expected simulated delivery only. Acceptance preview lacked a Gmail sender address; the simulator improperly required it and the failed result lacked a failure class. The exact stranded attempt was fenced into QUARANTINED under administrative pause, never retried or erased. The simulator no longer needs a live sender; actual Gmail still does. Configuration failures are explicitly classified. A senderless simulation/replay regression and exact simulated provider assertion passed CI. Corrected run succeeded.

Temporary branch-scoped RFP_DIGEST_TEST_GMAIL_AUTHORIZED reset to false after certification (2026-12-15 UTC), live Gmail remains false, production digest/writeback false. No canonical registry writes, live email, changes to production DB, daily production schedule or production deployment. Evidence records operator summary and independent connector readback; the operator's detailed evidence JSON is local and not claimed as committed.

## Remaining release gates

- Design narrowly isolated coordinator commit path that can exercise actual staged intake drain, canonical-equivalent acceptance-only mutations and terminal receipt without enabling production writeback or weakening acceptance guards.
- Certify downstream idempotent drain/acknowledgement and terminal receipts; maintain admin pause outside approved window.
- Explicit staged release approval and production stakeholder/authentication, operational and delivery criteria before any production activation.
