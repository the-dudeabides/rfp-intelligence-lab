# ACT-06E | Controlled ingestion and backlog recovery

December 15, 2026. Production baseline is the [ACT-06D merge](https://github.com/the-dudeabides/rfp-intelligence-lab/commit/549b032b387d5deabae7d5ede6c49916daf344eb). [Evidence](https://github.com/the-dudeabides/rfp-intelligence-lab/blob/48fe384acd55ad5e289f7c0aeb374498f40633b5/docs/rfp-activation/ACT-06D-PRODUCTION-EVIDENCE.md).

## Recovery ledger

34 opportunities, 28 qualifications, 44 evidence, 55 activity and 12 search runs. One completed intake and receipt. The separate staging workbook has an acknowledged Friends of Southwest Virginia row. Do not replay it. The 07:00 Eastern discovery task stays on its maintenance override. No change to cron, applications in production, Supabase state, digest eligibility or email.

| Discovery date | Evidence available | Treatment |
| --- | --- | --- |
| Dec 11 | Prior recovery handoff, 33 records and no inserts | No recoverable structured submission |
| Dec 12 | Exception 0700-01, one unverified lead and three rechecks | No issuer names in message |
| Dec 13 | Exception 0700-01, one unverified lead | Unattributed |
| Dec 14 | Exception 0700-01, two issuer-backed leads | Names missing. Do not infer correspondence from Dec 15 |
| Dec 15 | Task result 73614da6-fd30-8324-9ce8-fc5a7473e898 | LAHD located on issuer site. Prior Shasta, MSA and Kentucky leads reviewed. Registry read quota issue cleared on independent comparison |

The earlier counts may overlap. Task history showed dates and statuses but only the latest result body. The conversation page was inaccessible. Recover original candidate tables before claiming complete historical coverage. [Draft evidence](ACT-06E-REVIEW.json) is not a runnable batch.

- [Shasta County 27-12](https://procurement.opengov.com/portal/shastaca/projects/317025/document?section=all) is the sole pending staging row. Issuer sections 5, 6, 8 and 10, Addendum 1 and Q&A reviewed. Annual ceiling $40,000. Two optional renewal years, no guaranteed utilization. Mandatory CSBG knowledge, ROMA familiarity, written references, four service allocations totaling 100%. County confirms virtual delivery. Questions December 23 at 2 pm PT, response January 12 at 2 pm PT. Check outstanding Q&A before pursuit.
- [Massachusetts Service Alliance](https://www.mass-service.org/grants) announced December 29. Full package unavailable. No budget or cutoff inferred.
- [LAHD 231594](https://housing.lacity.gov/events/submission-deadline-information-technology-professional-services-request-for-proposals-rfp-2) confirms January 11 at 5 pm PT. Two categories, one solicitation. Hold for RAMP review.
- [Kentucky Legal Aid](https://www.lsntap.org/jobs-rfps/rfp-technology-assessment-and-technology-improvement-plan) closed December 14 on the listing. Hold unless extended.
- [Grantmakers In Aging](https://www.giaging.org/join-our-team) is a separate active proposal, outside automatic scope. Do not recreate that pursuit.
- Existing MCF, CLIR, MARC, Thornburg, RISE, St. Joseph and Friends of Southwest Virginia records remain untouched. Check amendments as revisions outside this insert-only route.

## Release boundary

POST /api/coordinator/controlled-run accepts a coordinator bearer only. Preview reads the production queue and registry. It issues a two-minute proof over the exact worksheets and row, without reserving a claim. The client compares an independently trusted SHA-256 of the 12 populated PENDING cells serialized with JSON.stringify. Never source approval from the preview response itself. Only the metadata and fingerprint travel in the runner request flow. No secret belongs in a task prompt, URL, command line or output.

1. Obtain release approval for the tested head. Deploy paused. Verify anonymous denial, authenticated preview and disabled commit. Use an authorized secret-bearing runner outside the build lifecycle. No production secrets in preview. The existing scheduled task has no such transport configured. Do not use an application deployment as a recurring worker.
2. Verify exactly one reviewed request, no other pending work and matching spreadsheet IDs, Supabase authority, current evidence and backups. Prior receipts must be authentic. No unexplained quarantine, recovery or processing state. The staged evidence expires December 16 at 08:27:25 ET. Refresh source evidence, timestamp, hash and reviewer approval after expiry. Never merely advance the clock fields.
3. Run node --test tools/act-06e-checks.mjs. With a protected production coordinator secret injected by the runner as RFP_COORDINATOR_SECRET, use node tools/act-06e-run.mjs req-act06e-shasta-27-12-001 cc5388654f5666adf6db91b3598308c675ddc365bbb5faf486a97ddd1f895674 preview. A preview does not authorize writes or prove the authority is unpaused.
4. Only in a separately approved window enable RFP_CONTROLLED_INGESTION_ENABLED, RFP_ENABLE_WRITEBACK and RFP_DISCOVERY_STAGING_DRAIN_ENABLED together, with intelligence mode, production runtime and Supabase. All mail, test, acceptance and memory modes remain off. Controlled mode blocks other recovery POSTs. Establish independent pause restoration first. The runner never clears pause. With authority released by the operator, replace preview with commit once. A fresh preview is mandatory. Immediately restore pause even on error, disable all write flags and return to paused mode.
5. Verify prior rows, exact five appends, one new committed intake, one signed receipt, one claim and one fenced commit, untouched human decisions, unchanged Dashboard inputs and recomputed totals. Expect 35 opportunities, 29 qualifications, 45 evidence, 56 activity, 13 runs, two intakes, two receipts and $405,000 in research ceilings only if the unchanged baseline and sole Shasta insert hold. Check ACK and empty delivery tables. No digest manifest is published by this route.
6. On timeout or partial state stop. Compare the receipt, claim, audit, staging and actual sheets. Missing ACK after commit is an acknowledgment repair issue. Never resubmit or delete history. A replay attempt cannot reinsert a committed request. Roll application back to paused deployment dpl_DPbS4JgYcPhqd6dijTkYuoRW8Z3v if necessary. Code rollback does not undo data.

This is a one-request controlled worker. Source verification is a trusted upstream review, not live source fetching by the server. Any same issuer or matching source URL goes to review. Regular unsupervised polling, a second daily job, backlog bulk writes and automatic email are outside this release.
