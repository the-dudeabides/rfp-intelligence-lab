# ACT-04 | Controlled end-to-end acceptance

2026-12-14 ET / 2026-12-15 UTC. Candidate `3faa80a33e4f60d43d41e104a22a4992a1b2c0e2`.
CI https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49463803347 succeeded.
Hosted operator run `ACT-04-2026-12-15T04-34-00-853Z`: HOSTED_CHECKPOINT_PASS_PENDING_INDEPENDENT_SHEETS_READBACK, restore=true. Independent readback now complete.

| Gate | Result |
|---|---|
| Fixed-fixture coordinator, isolated targets and coordinator-only access | PASS |
| Scheduled staging consumption, checkpoint recovery and ACK | PASS |
| Fenced acceptance Search runs append + terminal receipt | PASS (zero-run only) |
| Repeated request, after-intake and after-commit checkpoint repair | PASS |
| Ambiguous write quarantine/no retry | LOCAL PASS; actual interrupted external write NOT RUN |
| General-purpose coordinator nonzero intake/insert/revision | NOT CERTIFIED |
| Production release and live delivery | NO-GO; explicit release approval required |

## Independent readback

Acceptance only: Supabase `pcccjzfiidkulktblqmr`, registry `1EOi1bImMpaww8UxKEm5sAu-LlRiYsLTk2ctAAmCqjkQ`, staging `1oJL_Jeq5VeqGzTWJtXJdBxzwo-xPg-17epJlfw1s_k0`.

- Discovery staging row 3 ACT-03-SCHED-001 exactly once; original digest/command unchanged; ACKED at 2026-12-15T04:34:25.538Z; quarantine blank. ACT-02D-SIM-001 still PENDING.
- Discovery intake row 4 exact request `req-act-03-sched-001`, run `RFP-RUN-ACT-03-SCHED-001`, status/outcome COMMITTED, principal coordinator, processed 2026-12-15T04:34:34.565Z. Previous two ACT-03 HTTP synthetic rows remain separate PENDING. Supabase intake claim COMPLETED fence 1, queue_status PENDING (claim records enqueue lifecycle, not downstream terminal status).
- Search runs row 2 exactly one fixture: ["RFP-RUN-ACT-03-SCHED-001","2026-12-14","ACT-03 scheduler synthetic",0,"Acceptance-only synthetic fixture"]. Opportunities, Qualification, Sources, Activity, Evidence still header-only in bounded readback; no opportunities created by zero-run.
- Mutation receipts row 2 exactly one coordinator/req-act-03-sched-001 COMMITTED, exact serialized zero command, recorded 2026-12-15T04:34:33.960Z, after DB commit. Runner asserted missing receipt at both prior checkpoints.
- Authority audit exactly two request-scoped entries: ID 20 mutation_begin fence 5 2026-12-15T04:34:26.337234Z, ID 21 committed fence 5 2026-12-15T04:34:26.9167Z. No second begin/commit. Total audit rows 27 preserved.
- Writer paused, administrative_pause true, fence 7, blank owner/window/inflight/uncertain. Digest attempts unchanged (previous QUARANTINED and simulated SENT).
- Temporary branch-scoped `RFP_ACT04_ACCEPTANCE_COORDINATOR_ENABLED` restored to false. No production changes, real email, or production cron changes.

## Release blocker

The generic coordinator has a premature receipt projection before the actual authoritative Sheets write and does not yet have certified interrupted multi-table insert or revision recovery. This specialized fixed fixture is deliberately not a substitute for that path. The zero-run acceptance result does not certify insertion of opportunities or live Gmail. A real production cutover depends on correcting generic receipt ordering and recovery, nonzero insert/revision certification in isolation, recipient-specific OAuth UAT, actual delivery authorization, and explicit release approval. No merge.

Hosted detailed runner JSON is local to the operator; this document records its reported output plus independent connector readback.
