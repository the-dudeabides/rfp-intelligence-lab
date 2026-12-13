# Provisioning and release readiness (Windows / Lovable)

## Auxiliary worksheets (seven tabs)

Create tabs in the registry spreadsheet, then run idempotent header initialization:

```powershell
$origin = "https://rfp-intelligence-lab.lovable.app"
$secret = "<RFP_COORDINATOR_SECRET>"
Invoke-RestMethod -Method Post -Uri "$origin/api/coordinator/init-worksheets" `
  -Headers @{ Authorization = "Bearer $secret" }
```

Headers and bootstrap values are defined in `src/lib/worksheet-init.server.ts` (`auxiliaryWorksheetSpecs`). Rerun safely: matching headers return `verified`; missing tabs return `skipped_missing_tab` until the tab exists.

| Tab | Purpose |
|-----|---------|
| Discovery intake | Queue |
| Writer coordination | Advisory lease mirror |
| Mutation receipts | Idempotency audit |
| Digest ledger | Per-recipient delivery state |
| Digest delivery plan | Digest gating |
| Discovery run manifest | Submission completion protocol |
| Digest delivery queue | Hosted delivery orchestration audit |

## Machine Google account

1. Create a dedicated automation Google account (not interactive Josh/Darian users).
2. Share the registry spreadsheet (editor) with that account.
3. OAuth offline consent using the **same** OAuth client as production (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) with redirect `https://rfp-intelligence-lab.lovable.app/api/auth/google/callback`.
4. Capture the **refresh token** and store as Lovable secret `RFP_REGISTRY_REFRESH_TOKEN` (never commit).

### Offline OAuth (PowerShell smoke)

```powershell
# Open interactive consent in browser; exchange code manually for refresh token using your OAuth client.
# Store refresh token only in Lovable Secrets.
```

Verify token:

```powershell
Invoke-RestMethod -Method Post -Uri "$origin/api/coordinator/run" `
  -Headers @{ Authorization = "Bearer $secret" }
```

Expect JSON with `writerAuthorityProductionReady: true` only after migrations are applied and `rfp_writer_authority_probe` succeeds (not merely when secrets are present).

### Writer authority migrations (isolated / pre-production)

```powershell
# Do not apply to production Supabase (knlbupzwcehswsuaffpj) until release GO.
$DbUrl = "postgresql://postgres:postgres@127.0.0.1:54329/postgres"  # isolated acceptance example
Get-ChildItem supabase/migrations/*.sql | Sort-Object Name | ForEach-Object {
  psql $DbUrl -f $_.FullName
}
$env:RFP_WRITER_AUTHORITY_DATABASE_URL = $DbUrl
bun run test:writer-authority:postgres
```

Expected: 8/8 scenarios **PASS** in `writer-authority-postgres.acceptance.test.ts`.

## Secrets (Lovable)

| Secret | Required |
|--------|----------|
| `RFP_REGISTRY_REFRESH_TOKEN` | Yes (coordinator + delivery) |
| `RFP_COORDINATOR_SECRET` | Yes (cron + init) |
| `RFP_DISCOVERY_INTAKE_SECRET` | Optional HTTP intake |
| `RFP_WRITER_AUTHORITY_MODE=supabase` | Production writer exclusion |
| `RFP_SUPABASE_URL` | With supabase mode |
| `RFP_SUPABASE_SERVICE_ROLE_KEY` | With supabase mode |
| `RFP_WRITER_MODE=manual` | Human decisions when authorized |
| `RFP_ENABLE_WRITEBACK=true` | App decisions |
| `RFP_DIGEST_DELIVERY_ENABLED` | `false` until dry-run signed off |

## Hosted scheduling (processing only)

```powershell
# Ingestion coordinator — 07:10, 07:20, 07:30 America/New_York
Invoke-RestMethod -Method Post -Uri "$origin/api/coordinator/run" -Headers @{ Authorization = "Bearer $secret" }

# Digest delivery coordinator — after ingestion cycles (e.g. 07:35, 08:00)
Invoke-RestMethod -Method Post -Uri "$origin/api/digest/deliver" -Headers @{ Authorization = "Bearer $secret" }
```

Do **not** add a second discovery automation. Existing ChatGPT schedule remains discovery-only.

## Synthetic hosted smoke

1. Append `Discovery run manifest` row with `Submission complete=FALSE`, manifest JSON `["zero-smoke"]`.
2. Append `zero_run` intake (`PENDING`) for the same discovery run ID.
3. Set manifest `Submission complete=TRUE`.
4. Run coordinator cron; expect intake `COMMITTED` and digest plan `Suppress delivery=TRUE` for zero-eligible unless eligible opportunities exist.
5. Run digest deliver dry-run; confirm ledger `SENDING`/`SENT` only when suppression clears.

## ChatGPT scheduled integration

1. Write manifest before intake submissions with stable discovery run ID and expected request IDs.
2. Append intake rows; set manifest `Submission complete=TRUE` only after the final evidence row is appended.
3. Do not send HTML digest from the discovery job; hosted `POST /api/digest/deliver` (or read digest plan + ledger) resumes delivery independently.

## Rollback

1. `RFP_WRITER_MODE=paused`
2. Disable coordinator and digest delivery crons.
3. Set `Writer coordination` → `paused` via sheet or coordinator release.
4. Release Supabase writer session via RPC if enabled.
5. See `ROLLBACK-PLAN.md`.