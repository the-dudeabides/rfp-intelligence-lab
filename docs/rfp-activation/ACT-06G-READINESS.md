# ACT-06G | Supervised discovery handoff

Base abd2f641e237c44cd9b93b448600543809b50d55. Release approval pending. No schedule or email changes.

## Review

The December 15 scheduled result contained no new verified budget-published lead. LAHD 231594 lacks confirmed pricing. The separate supervised search found [SCRTD 2026-1111](https://scrtd.org/fixed-route-service-classification-and-ada-paratransit-compliance-study-rfp-2026-1111/). The [issuer RFP](https://scrtd.org/wp-content/uploads/2026/11/SCRTD_RFP_2026-1111.pdf) covers operational planning, demand and cost analysis, transit compliance and implementation. Budget ceiling $150,000 inclusive of options. Due 2027-01-08 17:00 Mountain, 2027-01-09 00:00 UTC. Check December 18 addenda. Research only. Minimum specialist experience and references remain unverified for our team.

No matching issuer, ID or URL in 35 opportunities or 45 evidence records. At the initial snapshot the planner returned INSERT across five tabs and IDENTICAL_NOOP on replay. Separate production intake and receipt records plus staging ACK must also reconcile.

## Producer contract for the existing discovery task

Keep maintenance mode until separately authorized. No new timer. The adapter consumes one explicitly reviewed object matching ACT-06G-REVIEW.json, never free text, estimates or credential material. Keep the original verification timestamp through readback. A missing exact cutoff, stale review, unknown budget, conflicting identity or missing attestation requires review. The 24-hour evidence limit applies again before commit. Never refresh a timestamp without rechecking sources. A scheduled producer and actor still require live certification before recurring activation.

1. Read the staging A:N values unformatted, including headers and retaining numeric types. Validate registry integrity and candidate identity separately. Use Node 24 and pipe JSON with keys lead and staging to node tools/act-06g-handoff.mjs prepare. Apply the resulting appendCells only once to the dedicated staging workbook after comparing the preimage and confirming the writer is paused. Never apply it to the canonical workbook.
2. Independently reread staging and pipe the same input shape with the new grid to node tools/act-06g-handoff.mjs verify. Require the exact pending row. The only generated event is a preview. No credential or raw source record goes to Actions. Do not retry an uncertain append.
3. Use the pinned owner workflow on main with the exact inputs. For this review the request is req-insert-scrtd-2026-1111 and the row SHA-256 is e4f83889a72fd6223fc3ee9333fe59c348832052cb2c52891ab84f7968d47464. Verify preview while paused, then compare all tabs and authority state.

## Separate production release gate

Require passing checks, unchanged approved SHA, matching production main and clean baseline. Preserve the administrative pause until the single supervised run. Keep recurring ingestion, acceptance, live Gmail and all digest flags off. No automatic retry.

For the single supervised deployment set RFP_SUPERVISED_INGESTION to requestId:rowHash:issuedAtEpochMs at issuance, never future dated. This binding expires after 15 minutes. Enable only the reviewed controlled switches (runner preview, controlled ingestion, staging drain, intelligence writer and writeback) on the approved SHA. Require a fresh read of all controls. Temporarily clear administrative pause for one owner workflow_dispatch in supervised mode. The binding blocks legacy recovery POSTs and ordinary recurring commits. The worker verifies its own identity, row, budget, evidence, projection, database grant, signed receipt and acknowledgment.

Restore administrative pause immediately on exit, including failure or lost response. Verify no active or uncertain writer. Restore paused environment and redeploy with all temporary switches and the binding disabled. Inspect any previous writable deployment. Require one new completed claim, one canonical commit, one signed receipt and one ACK. Check all 15 registry tabs and staging independently against the expected projection. Prove duplicate suppression offline against the readback. Never replay a live mutation to test an ambiguous result. No release of the daily maintenance override or email authorization is implied.
