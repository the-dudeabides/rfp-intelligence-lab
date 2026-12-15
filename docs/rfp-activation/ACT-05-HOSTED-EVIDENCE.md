# ACT-05 hosted acceptance | December 15, 2026 ET

**PASS for the isolated shared coordinator. Production remains NO-GO.** [Candidate 561176bad224786ecb12466b88a3c470c6b5c389](https://github.com/the-dudeabides/rfp-intelligence-lab/commit/561176bad224786ecb12466b88a3c470c6b5c389) on [PR 13](https://github.com/the-dudeabides/rfp-intelligence-lab/pull/13). Operator run ACT-05-2026-12-15T05-18-40-963Z used the protected branch alias on dpl_4eCaw3RFRUMkmsZ9AwaUZ4cHiSq2. [CI 49469654499](https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49469654499) passed build, TypeScript and tests (349 passed, 40 skipped, all 12 ACT-05 tests passed). Fresh disposable PostgreSQL 17 verified all ten pinned migration hashes, independent workers and stale release, 20 service RPCs, zero anonymous/authenticated grants and 4 RLS tables.

## Operator results and independent verification

The runner recorded HTTP 409 during pause and while the supervisor held the lease. Both insert and amendment passed preparation, commit without receipt, missing receipt repair and replay. The conflicting digest was rejected for each completed claim. Each repair and replay reported zero commits and one no-op. No permanent authorization flag was added. Do not run these identities again.

Independent SQL readback on pcccjzfiidkulktblqmr and unformatted A:Z value readback of the [registry](https://docs.google.com/spreadsheets/d/1EOi1bImMpaww8UxKEm5sAu-LlRiYsLTk2ctAAmCqjkQ/edit) and [staging](https://docs.google.com/spreadsheets/d/1oJL_Jeq5VeqGzTWJtXJdBxzwo-xPg-17epJlfw1s_k0/edit) confirmed the following. Times are UTC on December 15.

| Request | Prepare / commit / repair / replay fences | Begin / commit audit IDs | DB committed | Receipt | Queue terminal |
|---|---|---|---|---|---|
| req-act05-insert-001 | 9 / 10 / 11 / 12 | 34 / 35 | 05:19:15.613127 | 05:19:22.971 | 05:19:24.025 |
| req-act05-revision-001 | 13 / 14 / 15 / 16 | 44 / 45 | 05:19:48.405691 | 05:19:54.784 | 05:19:55.442 |

- Each pair had one matching owner and fence. Exactly two new COMPLETED claims, each at claim fence 1. PENDING on the claims describes the original enqueue. Intake rows 5 and 6 are COMMITTED/COMMITTED. Receipt rows 3 and 4 each match the exact persisted command digest, request and DB claim. The runner validated signed receipts via authenticated GET. Independent comparison checked proof format, identity and timestamps without retrieving signing secrets.
- Reconstructed both commands from the queue against the pinned baseline. The version 1 insert exactly matched the amendment's expected row. The single RFP-ACT05-FICTION-001 is now version 2 with deadline 2027-02-08. One qualification, two evidence rows, two activity rows and three total runs including the previous zero-run. All 16 acceptance tabs matched the expected values including the two untouched staging records, original pending fixtures and ACT-04 evidence. No extra plan, queue or ledger rows.
- 27 to 51 audit rows. New events cover two pause transitions, nine acquisition/release pairs and four mutation events. Prior audit rows, six prior claims and both delivery attempts independently matched the operator's pre-run ordered JSON MD5 fingerprints (750030408f727da642057df89a62089c, abe40fb663b5d757278142bfaf832d1a, 2d7d332120a92ed78868b591a6b0a5be respectively). Final administrative pause true, mode paused, fence 16, owner/window/inflight/uncertain empty.
- Production readback matched all 15 worksheet fingerprints including 33 opportunities and no receipts. Production authority paused at fence 0 with no audit events. Writeback and delivery false, writer paused on both targets. Preview staging drain, ACT-04 authorization and test Gmail flags false. No schedule changes.
- Checkpoint interruption was controlled. Lost provider response, partial persistence, stale revision and manual disposition tests used simulation. No hosted ambiguous mutation, real email, stakeholder UAT, or production activation is certified.

See [readiness and rollback](ACT-05-READINESS.md) for the separate release gates.
