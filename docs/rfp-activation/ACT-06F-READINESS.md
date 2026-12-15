# ACT-06F | Recurring ingestion readiness and deadline remediation

December 15, 2026. Base 13aba70f40488bf0ed60e98d8efa55e0ca064e46. Release pending. No activation or production change in this PR.

## Deadline check

The app now preserves raw text and derives a calendar date separately from an exact cutoff. The date drives grouping and Eastern calendar countdown. Committing requires a valid, unambiguous instant matching the evidence manifest. Missing zones, DST gaps and repeated local hours without an explicit offset fail closed. A calendar date alone never establishes an ingestible cutoff. Supported dates start with YYYY-MM-DD or a full English month and day. A strict ISO UTC timestamp is also accepted in the app. The Dashboard handles date prefixes for the existing registry and does not determine expiry.

| Case | Expected result |
| --- | --- |
| Shasta | January 12, 2027 2 pm Pacific, 22:00 UTC. 28 calendar days on December 15 |
| Friends of Southwest Virginia | December 16, 2026 noon EST, 17:00 UTC |
| Rolling and unverified | No fabricated date |
| February 29 | Valid in 2028, rejected in 2027 |

A private en_US Sheets copy confirmed 27 review rows, unchanged values for the other 26 rows after matching by issuer and scope, and B14 falling from 4 to 3. The temporary copy was trashed. No issuer text was edited.

## Separate release decision

1. Confirm CI, unchanged main and PR head. Record production alias and verify administrative pause, no in-flight or uncertain work, two claims, two committed receipts, two ACKs and zero deliveries. Snapshot all 15 registry tabs and staging. Stop on drift.
2. Only after approval, merge and deploy paused. Keep writer mode paused, writeback, controlled ingestion, recurring ingestion, drain, all digest and live Gmail switches off. Enable only RFP_RUNNER_PREVIEW_ENABLED for the read-only certification. Verify the production SHA matches main, including the workflow file. Missing VERCEL_GIT_COMMIT_SHA blocks dispatch.
3. For the separate spreadsheet correction verify the production registry binding, en_US locale, Dashboard sheet ID and exact old A17 formula. Submit only the apply object from ACT-06F-DASHBOARD.json via spreadsheets.batchUpdate. Require one formula change. Re-read A17, B14 and every queue row, allowing calendar rollover. Compare every other input to the snapshot. On failed verification use rollback only if the current formula still exactly matches this patch. Never replace an unexpected edit.
4. Independently read Discovery staging A:N with UNFORMATTED_VALUE. For the existing Shasta ACK use the exact array returned by Sheets, with numeric schema version and no padding. Hash UTF-8 JSON.stringify(row) with SHA-256 and encode lowercase hex. Input the fourth cell as requestId and that hash as rowHash. Never submit raw records or secrets to GitHub. Workflow inputs may be public.
5. As the pinned owner, use GitHub Actions on main to dispatch RFP controlled worker in **audit** mode. Verify one success and independently confirm all tabs, pause, fence, claim, audit and delivery state unchanged. Verify unauthorized requests are rejected. Disable the preview flag after the check. On failure leave paused and reconcile. No retry after ambiguous transport.
6. Production certification requires actual GitHub OIDC and hosted readback. A PR preview, signed synthetic test or successful build cannot establish that result. No live write is part of this gate.

## Later activation prerequisites

The worker accepts workflow_dispatch and repository_dispatch of type rfp-reviewed-v1 with client_payload containing mode, requestId and rowHash. It has no schedule. GitHub issues a short-lived token for the mode and row. The server checks issuer, algorithm, age, audience, repository and owner IDs, actor, workflow, branch, deployed SHA, hosted runner and attempt. No coordinator credential leaves production. Only the pinned owner is accepted. A bot or GitHub App actor requires separate trust review. The existing discovery task has no dispatch integration in this change.

Preview reads one pending insert. Commit additionally requires all guarded switches, operational Supabase authority and an unpaused writer. The server rechecks staging, prior receipts, evidence freshness and the entire registry projection, then verifies the signed receipt and ACK. No auto-unpause, bulk processing, email or automatic retry. Concurrent dispatch is unsupported. Submit one request at a time and reconcile before issuing another.

Before any recurring activation, certify the producer and its independently computed hash, check effective actor identity, test one supervised fresh opportunity with explicit write approval, confirm no duplicate on replay and rehearse pause restoration. Any ambiguity requires stopping, checking claims, receipts and staging, and preserving the evidence. Do not rerun the job.

## Backlog disposition

Reviewed against registry and staging on December 15. No new staging writes.

| Lead | Decision |
| --- | --- |
| Friends and Shasta | Already committed and acknowledged. Do not resubmit. |
| [Massachusetts Service Alliance](https://www.mass-service.org/grants) | December 29. Announcement lacks an exact time, zone and budget. Hold for full package and amendments. |
| [Los Angeles Housing Department](https://housing.lacity.gov/events/submission-deadline-information-technology-professional-services-request-for-proposals-rfp-2) | January 11 at 5 pm PT per submission instructions. RAMP 231594 package, amendments, eligibility, budget and capacity remain unverified. Hold. |
| [Kentucky Legal Aid](https://www.lsntap.org/sites/default/files/2026-11/request-for-proposals-tech-assessment-1.pdf) | December 14 at 5 pm CST passed. No verified extension. Exclude. |
| Grantmakers In Aging | Already handled in a separate proposal workstream. No automatic insert. |
| December 12 to 14 exceptions | Four mentions in count-only notices. Identities and overlap unconfirmed. Keep open for recovery from source run records. |

Release, recurring ingestion and email delivery are separate decisions. Preserve the existing 7 am Eastern maintenance override.
