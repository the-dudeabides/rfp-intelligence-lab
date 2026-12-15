# ACT-06I | Daily digest and operational monitoring

Release candidate only. Existing 07:00 America/New_York task remains the sole discovery and ingestion producer. No new migration. No historic backfill. Keep the legacy digest coordinator, Gmail test modes and direct Gmail actions off.

## Release gates

1. Verify the approved head, checks and unchanged production baseline. Coordinate main, production alias and the existing task's exact SHA pin outside a run. Deploy with all new gates off. Update the pin even if mail stays off. Verify runner and production readback. Never repin to a preview.
2. Check one signed history end to end and a zero-day preview. Confirm matching allowed accounts, sender and production recipients against the existing fixed pair. Confirm both recipients can sign in before group activation. No recipient overrides in signals.
3. Obtain separate approval for a single operator canary. Provision RFP_MAIL_REFRESH_TOKEN only through encrypted production configuration for the operator, with the configured Google client, gmail.send and gmail.metadata. Keep it distinct from Sheets credentials. No token in chat, repository, signal or logs. Set RFP_MAIL_CANARY_DAY to the approved Eastern YYYYMMDD for that deployment only. Send one canary via the relay, verify Gmail Sent and the authority record, confirm operator receipt, clear the gate and redeploy. Never infer inbox receipt from Sent.
4. Only after separate group approval, use RFP_DAILY_DIGEST_ENABLED=true and RFP_DAILY_ALERTS_ENABLED=true. Keep RFP_DIGEST_DELIVERY_ENABLED=false. Replace the task's email prohibitions and flag checks narrowly with the finalization rules below. Keep issuer contact, ad hoc Gmail, drafts, testing, retries and legacy operations prohibited.
5. Enable the independent monitor with GitHub repository variable RFP_MONITOR_ENABLED=true only after approval. Verify a manual run, Actions failure notifications and the first scheduled cycle. The monitor is read-only with no OIDC, database or mail credentials. At 15:17 UTC (10:17 EST, 11:17 EDT) it requires one confirmed closeout since 07:00 Eastern at the current release. It fails on skipped or failed dispatch, missing closeout, duplicate markers, incomplete history, later activity or release drift. A disabled job skips. GitHub outages and disabled notifications require independent operator review.

## Daily task finalization rules

Preserve the ACT-06H-R1 search, staging, writer, evidence, receipt, history and no-replay rules. After the final lead, independently compare the complete intended list against all today's Eastern daily requests, signed receipts, exact five-tab projections, claims, ACKs and released writer. Require unchanged other tabs and no mail changes during ingestion. No partial digest. For healthy completion including zero use kind digest and a JSON array of all reconciled daily request IDs as stdin. A healthy empty set produces an empty marker without Gmail or a delivery claim. Close within one hour of the oldest verification, with more than five minutes remaining to each deadline. A stale batch requires review.

On incomplete discovery use partial. On ingestion failure use blocked. On uncertain delivery use delivery. For a missed run use missing only after operator review. All notices and canary use [] and go only to the operator. One alert slot per Eastern day. Never transmit free text or lead data in a signal. Pause, unavailable services or authentication failure can prevent alerts too. Report in the task and inspect Actions separately. Never auto-unpause.

Use Node 24 from the verified release with the same immutable private input for both steps.

```sh
node tools/act-06i-closeout.mjs preview "$RELEASE" "$KIND" < ids.json
node tools/act-06i-closeout.mjs daily "$RELEASE" "$KIND" < ids.json
```

Run one step at a time. Each prints one metadata-only rfph1 signal. Follow the existing owner-only signal push procedure and pin the unchanged signal tree. Require both successful jobs and confirmed=true plus the closeout log. Require preview ready or empty, then recheck state before daily. Preview does not check Gmail authorization. An alert never qualifies as a healthy closeout.

For sent or duplicate independently require one matching SENT row, provider ID and Sent metadata for the exact fixed envelope. The operator owns the single group claim. discovery_run_id stores the closeout hash and opportunity_ids identifies all included rows. Verify expected headers, no CC/BCC, and unchanged worksheets and ingestion authority. No mail writes to the legacy per-recipient Sheets projections. A duplicate must not add an attempt. Never log addresses, headers, credentials or raw messages in Actions.

## Failure and rollback

Any ambiguity, including lost responses, CLAIMED, SENDING or QUARANTINED, requires human reconciliation. No automatic resend or clearing claims. Compare provider ID, X-RFP-Closeout, exact recipients, day and immutable IDs. Disable the new gates, remove the canary day and monitor variable, restore the ingestion-only task text with matching release pin and deploy. Preserve the existing intake flags unless writer integrity is in doubt, in which case follow ACT-06H shutdown. Rolling back the application alone causes SHA drift. Reconcile main, deployment and task together.
