# ACT-06E-R1 | Shasta production evidence

December 15, 2026 ET. **PASS for authenticated transport, one insert and pause restoration.** One open display defect described below. No authorization for ongoing writes or mail.

## Release identity

- [PR #19](https://github.com/the-dudeabides/rfp-intelligence-lab/pull/19) approved candidate ef0eaf21e1fa56b3a88aa49936bfea41b70291f5. [CI](https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49551223666) and Vercel succeeded. GitHub merge 13aba70f40488bf0ed60e98d8efa55e0ca064e46 had zero file differences from the candidate. Vercel reported success on the merge. No separate GitHub Actions run was returned for the merge.
- Initial paused production dpl_4j4FcRUna88Yxosq7xZRUxVxu6yR. Final production dpl_4aPL6dLFzEDLYk7pzsVZu4cgHHe6 READY on the exact merge at https://rfp-intelligence-lab.vercel.app. Homepage 200. Anonymous registry, controlled route and request-specific receipt 401.
- Temporary operator branches ran time-limited checks in production builds with the existing credential. No change to project settings or application logic. Paused probe dpl_FVKMAxQmhiUfdXj8kmaCSNg7NAwS authenticated over HTTPS, verified the exact preview (200), absent receipt (404) and disabled commit (423). The disabled probe omitted the proof. It never attempted a valid mutation.
- Window dpl_6JtY5tnbvDqzgHSmvJML2vG6nwYe differed from the merge only in deployment configuration. The restricted operator dpl_987smoDSC9mfVnYFw7qNquPhmkkP waited for explicit administrative release and used the reviewed transport over HTTPS. The second preview, commit and signed receipt lookup returned 200. Pause restored before receipt lookup. No replay or automatic retry.

## Source and request

[County OpenGov 317025](https://procurement.opengov.com/portal/shastaca/projects/317025/document?section=all), RFP 27-12. Rechecked OPEN, one December 14 addendum to section 10, zero other notices, questions December 23 at 2 pm Pacific, response January 12, 2027 at 2 pm Pacific. Annual ceiling $40,000 for initial one year with optional renewals. Q&A confirms virtual delivery and mandatory knowledge of Community Services Block Grant requirements. Bidder fit remains unassessed.

- ACT06E-SHASTA-001, RFP-RUN-20261215-ACT06E-001, req-act06e-shasta-27-12-001, RFP-SHASTA-27-12.
- Staging A3:L3 pre-insert SHA-256 cc5388654f5666adf6db91b3598308c675ddc365bbb5faf486a97ddd1f895674. Original payload and manifest exactly matched the reviewed JSON.
- Audit 7–12 in order: pause cleared 08:43:36.626 ET, acquired, mutation begin, committed, released, pause set 08:43:48.727 ET. Owner worker-b06e972e-125b-44d6-b36d-cdff712473b1, writer fence 2. One new completed intake claim with exact digest. The intake claim has its own fence 1. No pending owner, window, uncertain or inflight request. Two total claims, twelve total audit records and zero delivery attempts.

## Independent readback

All 15 tabs plus staging, bounded A1:Z250, compared entered and effective cell values. Pre-release and immediately pre-window snapshots matched. Two post-window snapshots matched. Every old operational row remained unchanged. The approved five business rows matched cell for cell.

| Tab | Before | After | Result |
| --- | ---: | ---: | --- |
| Opportunities | 34 | 35 | Row 36, Research |
| Qualification | 28 | 29 | Row 30, unknown gates |
| Evidence | 44 | 45 | Row 46 |
| Activity | 55 | 56 | Row 57 |
| Search runs | 12 | 13 | Row 14 |
| Discovery intake | 1 | 2 | Row 3 committed with exact command and digest |
| Mutation receipts | 1 | 2 | Row 3 committed, signed coordinator proof |
| Dashboard | 43 | 44 | Inputs unchanged. Research count 27, ceilings $405,000. See exception |
| Sources | 8 | 8 | Unchanged |
| Profiles | 1 | 1 | Unchanged |
| Writer coordination | 1 | 1 | Unchanged |
| Discovery run manifest | 0 | 0 | Unchanged |
| Digest ledger | 0 | 0 | Unchanged |
| Digest delivery plan | 0 | 0 | Unchanged |
| Digest delivery queue | 0 | 0 | Unchanged |
| Discovery staging | 2 | 2 | Only L3 and M3 changed. Both rows now ACKED |

## Dashboard exception

Dashboard A17 recognizes only a leading YYYY-MM-DD. Shasta's raw date is correct and appears in the queue. Its calculated days remaining is blank, so unknown dates rose from three to four. All previous queue entries match. No formula or raw deadline edits made. Recommend a separate formula change to parse leading English month dates with a four-digit year while preserving ISO dates and leaving rolling, unverified and embedded review dates alone. Test against these four cases. Shasta should show 28 days on December 15 and the other three should stay blank. Never reinsert this request.

The 07:00 America/New_York research-only maintenance override and schedule were compared unchanged. Production mode paused, writeback false, digest delivery and test send false. No recurring ingestion or new job. The request is consumed.
