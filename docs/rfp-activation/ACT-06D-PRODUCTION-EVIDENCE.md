# ACT-06D | Supervised production insert, December 15, 2026

**PASS for one supervised insert.** Darian's interactive confirmation is deferred. No authorization for recurring ingestion or mail.

## Release

[PR #18](https://github.com/the-dudeabides/rfp-intelligence-lab/pull/18) merged the approved b17345e1f3d7e1866d10465277c9c90658c228c6 into main at 549b032b387d5deabae7d5ede6c49916daf344eb with zero file differences from the candidate. [Candidate CI](https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49477329144) and Vercel passed. The GitHub connector returned no separate workflow run for the merge SHA. Final production dpl_DPbS4JgYcPhqd6dijTkYuoRW8Z3v READY on the merge SHA. Home 200. Anonymous registry, coordinator diagnostic, staging preflight and receipt requests 401.

## Authentication and operator scope

The initial check identified a Sheets 403 on staging with successful canonical reads. OAuth user identity and Drive metadata were unavailable to the Sheets token. A blank, privately shared permission probe distinguished the existing registry operator from the staging owner. The probe was trashed. Only the verified operator was added to staging as an editor, without email. No credentials were rotated or exported. Hosted paused preflight confirmed coordinator authentication, Google exchange, registry read, Supabase pause, one pending row, no receipt and blocked simulation.

Temporary production build configurations ran the preflight and time-limited operator. Operator commit bfc3357c92a457d8753916d80c05f51d8d4d7fc7, deployment dpl_Bf8pfRqR9yi19ZsXbYSUjbfrdQur. Only the operator process enabled drain and intelligence writeback. It called the merged gateway in-process with bearer authentication after a separate manual pause release. The deployed HTTP receipt endpoint verified the signed result. The public write endpoints were not tested in enabled mode. No mutation was repeated. The operator and its build configuration are absent from main and final production.

## Evidence

- Staging ACT06D-FSWVA-001, SHA-256 of original JSON cell array bd4e2d09fa4918e758d3b2dc50ad3b856270112bfce8c482293a85a2144f3564, ACKED. Only acknowledgment status and time changed.
- RFP-RUN-20261215-ACT06D-001 / req-act06d-fswva-20261116-001 / RFP-FSWVA-20261116-STRATEGY. Friends of Southwest Virginia, Research, $100,000 ceiling.
- Supabase administrative pause cleared 08:10:30.995 ET and set 08:10:44.226 ET. Audit IDs 1 through 6 recorded clear, acquire, mutation begin, commit, release and pause. Same worker and fence 1 on acquisition through release. Exactly one COMPLETED claim with matching payload digest. No owner, window, inflight or uncertain request. Zero delivery attempts.
- Independent Google Sheets reads before, immediately after and after the final deployment covered A1:Z250 on each worksheet. Both post-write snapshots matched. All previous operational rows matched. New business rows matched the approved bundle exactly. Replanning returned IDENTICAL_NOOP.

| Worksheet | Before | After | Verification |
| --- | ---: | ---: | --- |
| Opportunities | 33 | 34 | Row 35 |
| Qualification | 27 | 28 | Row 29 |
| Evidence | 43 | 44 | Row 45 |
| Activity | 54 | 55 | Row 56 |
| Search runs | 11 | 12 | Row 13 |
| Discovery intake | 0 | 1 | COMMITTED, exact command and digest |
| Mutation receipts | 0 | 1 | COMMITTED, coordinator, signed |
| Dashboard | 42 | 43 | Formulas and literals unchanged. Prior review entries preserved. Research 25 to 26, ceilings $265,000 to $365,000, due within seven days 5 to 6 |
| Sources | 8 | 8 | Unchanged |
| Profiles | 1 | 1 | Unchanged |
| Writer coordination | 1 | 1 | Unchanged |
| Discovery run manifest | 0 | 0 | Unchanged |
| Digest ledger | 0 | 0 | Unchanged |
| Digest delivery plan | 0 | 0 | Unchanged |
| Digest delivery queue | 0 | 0 | Unchanged |

Final mode paused, Supabase authority, writeback false, no drain enablement, digest delivery and test authorization false. Daily 07:00 America/New_York research-only maintenance override remains in effect. Do not rerun the consumed request or infer unattended readiness.
