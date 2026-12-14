# RFP-RECOVERY-07 Production Certification

## Hosted coordinator side-effect verification (P0-03)

The production invocation with `processed=0`, `committed=0`, and `writerAuthority=memory-simulated` could still have performed **advisory** worksheet mutations before digest eligibility:

| Worksheet | Possible side effect when pending intake existed | Expected when queue empty |
|-----------|---------------------------------------------------|---------------------------|
| `Writer coordination` | Lease mirror row written then released | No row change if blocked before acquire (certified builds fail closed earlier) |
| `Digest delivery plan` | Upsert for touched discovery runs | None when no pending intake rows |
| `Discovery intake` | Status → `PROCESSING` only after acquire | None when no `PENDING` rows |

### Read-only verification (machine Sheets read)

Using the machine Google identity (`RFP_REGISTRY_REFRESH_TOKEN`), read-only:

1. `Writer coordination!A:G` — compare `Fence`, `Mode`, `Owner`, `Updated at` against last known baseline; a one-shot coordinator with zero processed intake should not leave `Mode=intelligence` owned by `coordinator`.
2. `Discovery intake` — filter `Status` for rows modified during deployment window; confirm no new `PROCESSING` / `COMMITTED` without matching `Mutation receipts`.
3. `Mutation receipts` — search `Principal=coordinator` for new rows in the deployment window.
4. `Digest delivery plan` — confirm `Updated at` unchanged for unrelated runs.
5. `Digest ledger` — confirm no new `SENDING` / `SENT` rows.

Do not delete audit evidence. Record findings in the execution ledger only.

## Authenticated read-only hosted readiness

```bash
curl -sS -H "Authorization: Bearer $RFP_COORDINATOR_SECRET" \
  "https://rfp-intelligence-lab.lovable.app/api/coordinator/runtime-auth-diagnostic"
```

## Synthetic digest acceptance (no production email)

1. Set `RFP_DIGEST_TEST_RECIPIENT=josh.hirsch@gmail.com` (Lovable secret/env).
2. Preview HTML (read-only):

```bash
curl -sS -H "Authorization: Bearer $RFP_COORDINATOR_SECRET" \
  "https://rfp-intelligence-lab.lovable.app/api/digest/deliver-test/preview"
```

3. Simulated transport (requires `RFP_DIGEST_TEST_SEND_AUTHORIZED=true` for POST):

```bash
curl -sS -X POST -H "Authorization: Bearer $RFP_COORDINATOR_SECRET" \
  "https://rfp-intelligence-lab.lovable.app/api/digest/deliver-test"
```

## Production activation sequence

1. Apply new migration `20251213120000_rfp_authority_readiness_diagnostic.sql` to production Supabase.
2. Confirm diagnostic: `supabaseRpcProbe=success`, `administrativePause` as intended.
3. Set `RFP_WRITER_AUTHORITY_MODE=supabase`, verify `productionWriterAuthority: true` on diagnostic only (do not run coordinator until Josh authorizes).
4. Enable `RFP_WRITER_MODE=intelligence` + `RFP_ENABLE_WRITEBACK=true` only during coordinated activation.
5. Enable digest: `RFP_DIGEST_DELIVERY_ENABLED=true`, `RFP_DIGEST_FROM_EMAIL=rupert.janesko@gmail.com`, verify Gmail `gmail.send` scope on machine refresh token.
6. Enable hosted cron schedules from `INTEGRATION-ORCHESTRATION.md`.

## Rollback

1. Disable coordinator and digest crons.
2. Set `RFP_WRITER_MODE=paused`, `RFP_ENABLE_WRITEBACK=false`, `RFP_DIGEST_DELIVERY_ENABLED=false`.
3. `rfp_set_administrative_pause(true, <now_ms>)` via service role if needed.
4. Re-run readiness diagnostic; expect `overallMaintenanceReadiness=blocked`.

## Hosted schedules (prepared, disabled)

| Job | Cron (America/New_York) | Status |
|-----|-------------------------|--------|
| ChatGPT discovery | 07:00 | Existing automation `6b19b0b42e148191a99ca8fac93afd3c` |
| Hosted coordinator | 10,20,30 7 * * * | Disabled until activation |
| Hosted digest delivery | 35 7,0 8 * * * | Disabled until activation |