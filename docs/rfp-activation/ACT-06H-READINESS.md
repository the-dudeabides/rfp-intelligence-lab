# ACT-06H | Unattended handoff

Release candidate based on ec58f4638ae387323bc7f089a72866c82cacd91c. The 07:00 America/New_York discovery task remains the only clock. The task emits a read-only structured report. It cannot dispatch under the maintenance override. No email is authorized.

## Verified before release

- Browser-free GitHub connector pushed an empty commit to rfp-intake-signal with an audit envelope for the existing SCRTD acknowledgement. GitHub run [49575093414](https://github.com/the-dudeabides/rfp-intelligence-lab/actions/runs/49575093414) validated the event and owner. No production worker received that pre-release event. The main listener must be deployed before end-to-end certification.
- Replayed the GitHub run metadata against the worker locally with simulated identity and HTTP responses. Tested prepare, preview, daily, modified staging, duplicate issuer, repeat append, partial and empty reports offline against the 36-record baseline. No synthetic records in production.
- The signal branch tree is 49cd6449524fc93612b4f0eb2c74fd4a3973f42f. Its only change from the base is .github/workflows/rfp-signal.yml. Never check it out or execute its contents in the identity-bearing job. Do not change any files when publishing a signal.

## Release and audit only

1. Check the reviewed head, checks and unchanged main. Preserve administrative pause, paused writer, disabled writeback, drain, controlled ingestion, recurring ingestion and delivery. Keep supervised binding empty. Enable RFP_DAILY_HANDOFF_ENABLED and RFP_RUNNER_PREVIEW_ENABLED only for the read-only transport check.
2. Verify deployed SHA equals main. Independently hash the exact unformatted ACKED staging row using SHA-256 of UTF-8 JSON.stringify(row). Publish a fresh audit signal using the steps below. Require matching workflow_run on main, audit confirmation, unchanged database and all worksheets. Turn off both temporary flags and redeploy paused. No write or schedule activation at this gate.
3. On any failure keep maintenance in place. No retry after ambiguous transport. A skipped workflow or HTTP 2xx alone is not certification.

## Publishing protocol

Owner account 121118587 only. Repository the-dudeabides/rfp-intelligence-lab. Use github fetch_commit with commit_sha rfp-intake-signal for the current parent and main for the release. Verify deployment and branch before dispatch. Create one commit with that signal parent, the fixed signal tree above, and only this message with one ASCII space between fields.

    rfph1 <audit|preview|daily> <40-character main SHA> <requestId> <lowercase row SHA-256>

Update only rfp-intake-signal with expected_sha set to its previous tip and force false. A conflict means stop. No real lead text, credentials or spreadsheet data in the commit. Treat identifiers and hashes as public. Do not push to main. The push job has no permissions. The main workflow checks run provenance, age, mode and SHA before obtaining a short-lived job credential. It does not download artifacts, execute branch code, accept reruns or retry network calls.

Check fetch_commit_workflow_runs with event push and the signal commit SHA. Then check event workflow_run against the main SHA, correlating the display title Discovery signal <push run ID>. Verify the actual dispatch job and its confirmation. A signal is not a receipt. Run sequentially and never publish another signal until the previous one is resolved.

## After separate activation approval only

Replace the read-only prompt restriction solely for this protocol while preserving research criteria, no email, no browser, no scheduler changes, no direct canonical writes. Confirm the task can access the approved connectors and Node 24. Keep prior blocked or held leads visible. Incomplete discovery is a hold. Only new, exact-deadline, budget-published inserts are eligible. Revisions, uncertain identity, insufficient proof and unrelated procurements stay in review.

Consume the fenced rfph1 report as JSON data only. Use the reviewed CLI and its pinned local dependencies from the deployed main commit. Pass stdin JSON with report, id, release, staging and registry. Staging is unformatted Discovery staging A:N with headers. Registry maps opportunities, qualification, evidence, activity, runs and sources to the six corresponding unformatted sheets including headers. Require current baseline, unique identities and resolved prior receipts.

- Run node tools/act-06h-handoff.mjs prepare. An empty result with action none requires no write. Otherwise append once only to the dedicated staging sheet, never to the registry. Stop on any unexpected mutation. Reread staging and all registry data.
- Run the same CLI with preview then daily using identical verified lead data and independent current reads. Each generates exactly one signal string. Verify preview success and unchanged state first. A lead must be less than one hour old and the upstream workflow less than 15 minutes old. Never manufacture freshness by updating timestamps.
- Live mode additionally requires RFP_RECURRING_INGESTION_ENABLED, controlled ingestion, drain, writeback, intelligence mode, healthy Supabase and no administrative pause. The unattended path rejects the legacy commit and supervised routes. Leave all digest and Gmail flags disabled.
- Require an exact five-tab append, matching committed intake and signed receipt, completed claim, released writer, one ACK, no other edits or delivery attempts, and an offline IDENTICAL_NOOP. If any result is uncertain, stop processing. Match the request ID and digest across claims, staging, receipts and canonical rows. A committed row missing an ACK requires reconciliation, never another insertion. A stale or changed row needs a fresh issuer review. Never auto-unpause or force an update.
- For shutdown set administrative pause, check outstanding work, disable recurring execution, drain, writeback, transport and controlled flags, deploy paused and confirm alias, worksheet and authority state. Retain discovery in read-only mode.
