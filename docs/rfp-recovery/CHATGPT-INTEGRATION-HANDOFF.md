# ChatGPT Integration Handoff

## Existing automation (unchanged)

- **Name:** RFP Intelligence Lab · Daily Discovery & Ingestion  
- **ID:** `6b19b0b42e148191a99ca8fac93afd3c`  
- **Schedule:** 7:00 a.m. America/New_York  

Do **not** create a second discovery scheduler.

## Required workflow (Sheets-first — no HTTP dependency)

After discovery completes:

1. **Open the discovery run** on `Discovery run manifest`:
   - Stable `Discovery run ID`, manifest JSON of `requestId` values, `Expected submission count`.
   - Append to `Discovery intake` per `DISCOVERY-INTAKE-CONTRACT.md` (`Status=PENDING`).
   - After the **last** intake append, set `Submission complete=TRUE` (never before).

2. **Wait for hosted processing** (Josh-configured coordinator cron on Lovable — see `INTEGRATION-ORCHESTRATION.md`):
   - ChatGPT does **not** call `POST /api/coordinator/run`.
   - Poll intake columns: `Status`, `Outcome`, `Processed at`, `Rejection reason`.

3. **Confirm mutation** from Sheets (authoritative):
   - `Outcome` ∈ `COMMITTED`, `NOOP`, `BLOCKED`, `UNKNOWN` (via `FAILED` status).
   - Cross-check `Mutation receipts` for `(principal=coordinator, Request ID)`.

4. **Digest delivery** (hosted primary):
   - Josh-configured cron calls `POST /api/digest/deliver` (see `INTEGRATION-ORCHESTRATION.md`). Leave disabled until production activation.
   - Automation may read `Digest delivery plan` + `Digest ledger` for verification only.
   - Hosted Gmail delivery uses machine identity `rupert.janesko@gmail.com` with explicit recipients `josh.hirsch@gmail.com` and `darian@helpingpeoplehelp.com` (`RFP_DIGEST_RECIPIENT_EMAILS` override optional).
   - Do **not** send from ChatGPT once hosted delivery is enabled; HTML is rendered by the app transport.
   - `RFP_DIGEST_DELIVERY_ENABLED=false` performs zero sends and zero ledger writes. Dry-run (`RFP_DIGEST_DELIVERY_DRY_RUN=true`) is non-mutating.

5. Record each successful send in `Digest ledger` with `(digest_run_id, canonical_opportunity_id, recipient_email)` when not using hosted delivery coordinator.

### Optional HTTP (scheduled runner)

When Josh enables HTTP intake on preview acceptance:

1. Store **`RFP_DISCOVERY_INTAKE_SECRET`** in the ChatGPT Action secret vault — never paste values into prompts (reference secret **names** only).
2. Preflight: `GET /api/discovery/runtime-auth-diagnostic` (intake bearer).
3. Submit: `POST /api/discovery/intake` (JSON contract).
4. Reconcile: `GET /api/mutation/receipt?principal=coordinator&requestId=…` — intake bearer is sufficient; coordinator secret is **not** required for discovery runners.
5. Plan check: `GET /api/digest/plan?digestRunId=…&ingestionState=…` (intake or coordinator bearer).

Sheets-first intake remains valid; HTTP is additive for acceptance certification (`RFP-ACTIVATION-01A`).

## Permissions

- Sheets connector: append **Discovery intake**, append **Digest ledger**; read **Digest delivery plan**, **Mutation receipts**, intake outcomes; do **not** edit Opportunities directly.
- Do not embed secrets in prompts. Reference secret **names** only.

## Independent functional acceptance

1. Run discovery in partial mode fixture — zero canonical writes from browser.
2. Append one `zero_run` intake row; wait for coordinator; verify intake `COMMITTED` and `Search runs` via dashboard read.
3. Repeat same `requestId`; expect intake `NOOP`.
4. Incomplete intake (`PENDING`) must show `Suppress delivery=TRUE` on digest plan.
5. Josh/Darian: sign-in, deep link, confirm decision (existing UAT).

## Production activation sequence

1. Josh creates auxiliary worksheets (including **Digest delivery plan**) and machine Google refresh token secret.
2. Deploy merge to `main` / Lovable.
3. Enable hosted coordinator cron with `RFP_COORDINATOR_SECRET`.
4. Verify coordinator with synthetic `zero_run` intake (Sheets path).
5. Update automation instructions (this document).
6. Reconcile Dec 11–12 pending evidence (`PENDING-EVIDENCE-RECONCILIATION.md`).
7. Authorize production digest resumption.