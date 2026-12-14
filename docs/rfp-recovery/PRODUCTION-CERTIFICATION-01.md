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

3. Simulated transport (requires `RFP_DIGEST_TEST_SEND_AUTHORIZED=true` for POST; uses synthetic fixtures only — no production plan, queue, or ledger mutations):

```bash
curl -sS -X POST -H "Authorization: Bearer $RFP_COORDINATOR_SECRET" \
  "https://rfp-intelligence-lab.lovable.app/api/digest/deliver-test"
```

4. Optional Gmail synthetic (requires **`RFP_DIGEST_TEST_GMAIL_AUTHORIZED=true`**, production digest **disabled**, Josh authorization — sends only to `RFP_DIGEST_TEST_RECIPIENT`):

```bash
curl -sS -X POST -H "Authorization: Bearer $RFP_COORDINATOR_SECRET" \
  "https://<preview-origin>/api/digest/deliver-test/gmail"
```

## Local acceptance

```powershell
npm run test
npm run test:digest-delivery:postgres   # requires RFP_WRITER_AUTHORITY_DATABASE_URL or DATABASE_URL
```

CI: `.github/workflows/ci.yml` (canonical). Record the run URL on the PR after push.

## Digest delivery ownership (RFP-DIGEST-01)

Authoritative per-recipient delivery attempts live in Supabase (`rfp_authority.digest_delivery_attempt`), not the Sheets queue lease row.

- Apply migrations `20251213210000_rfp_digest_delivery_authority.sql` and `20251213220000_rfp_digest_delivery_transactional_corrections.sql` on the approved project **before** enabling Gmail transport.
- Gmail request boundary: the coordinator calls external transport only after authoritative `claim`, database-granted `CLAIMED→SENDING`, ledger staging, and a passing `verify()` on the attempt fence. Authoritative `already_delivered` repairs Sheets projections only (no provider call). Administrative pause is enforced in the database at **new claims** and **CLAIMED→SENDING**; in-flight `SENDING` completions and explicit quarantine reconciliation remain available.
- Sheets `Digest delivery queue` and `Digest ledger` remain audit projections only.
- Concurrent workers receive at most one active `CLAIMED` / `SENDING` / `QUARANTINED` row per `(digest_run_id, recipient_email)`.
- Provider Gmail message IDs are persisted in the authoritative attempt row before Sheets ledger confirmation when possible.

### Ambiguous Gmail outcome reconciliation (RFP-DIGEST-03)

With **gmail.send** scope only, the coordinator cannot read the Gmail mailbox to prove delivery after an ambiguous HTTP outcome. When an attempt enters `QUARANTINED`:

1. Query authoritative state: `select * from rfp_authority.digest_delivery_attempt where status = 'QUARANTINED' order by updated_at_ms desc;`
2. If Josh confirms the message exists in the sender mailbox (manual UI check), call `rfp_digest_delivery_reconcile(attempt_id, fence, 'sent_external', '<gmail_message_id>', <now_ms>)` via service role.
3. If Josh confirms no message was accepted, reconcile with `'failed_external'` (no provider ID).
4. Update Sheets ledger rows for that `attempt_id` to match the reconciled status; do **not** retry send until reconcile completes.
5. Never assume exactly-once Gmail delivery; treat `SENT` as best-effort acceptance recorded at send time.

## Production activation sequence

1. Apply migrations `20251213120000_rfp_authority_readiness_diagnostic.sql` and `20251213210000_rfp_digest_delivery_authority.sql` to production Supabase.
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