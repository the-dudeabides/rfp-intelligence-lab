# ChatGPT Integration Handoff

## Existing automation (unchanged)

- **Name:** RFP Intelligence Lab · Daily Discovery & Ingestion  
- **ID:** `6b19b0b42e148191a99ca8fac93afd3c`  
- **Schedule:** 7:00 a.m. America/New_York  

## Required workflow change

After discovery completes:

1. **Submit evidence** using the Sheets connector (recommended):
   - Append to `Discovery intake` worksheet per `DISCOVERY-INTAKE-CONTRACT.md`.
   - Set Status = `PENDING`.
   - Use stable `requestId` per run mutation.

2. **Trigger ingestion** (choose one):
   - Call `POST https://rfp-intelligence-lab.lovable.app/api/coordinator/run` with `Authorization: Bearer <RFP_COORDINATOR_SECRET>` when bearer POST is available to the runner.
   - Or rely on Josh-authorized hosted cron calling the same endpoint after discovery.

3. **Confirm mutation** via `GET /api/mutation/receipt?principal=coordinator&requestId=…`.

4. **Plan digest** via `GET /api/digest/plan?digestRunId=…&ingestionState=success|blocked|zero_eligible|failed|partial_discovery`.

5. Send HTML digest only when `suppress: false`. Record each successful send in `Digest ledger` with `(digest_run_id, canonical_opportunity_id, recipient_email)`.

## Permissions

- Sheets connector: append **Discovery intake**, append **Digest ledger**; do **not** edit Opportunities directly.
- Do not embed secrets in prompts. Reference secret **names** only.

## Independent functional acceptance

1. Run discovery in partial mode fixture — zero canonical writes from browser.
2. Append one `zero_run` intake row; run coordinator; verify `Search runs` row via dashboard read.
3. Repeat same `requestId`; expect `NOOP` receipt.
4. Blocked ingestion (`ingestionState=blocked`) must yield `suppress: true` on digest plan.
5. Josh/Darian: sign-in, deep link, confirm decision (existing UAT).

## Production activation sequence

1. Josh creates auxiliary worksheets and machine Google refresh token secret.
2. Deploy merge to `main` / Lovable.
3. Verify coordinator on staging secret with synthetic `zero_run`.
4. Update automation instructions (step 1–5 above).
5. Reconcile Dec 11–12 pending evidence (`PENDING-EVIDENCE-RECONCILIATION.md`).
6. Authorize production digest resumption.