# INT-02 Browser-Independent Orchestration

## Design

ChatGPT scheduled discovery **must not** depend on bearer HTTP to the hosted app. The authoritative loop is:

1. **ChatGPT** appends `Discovery intake` rows (`Status=PENDING`) and `Digest ledger` sends only.
2. **Hosted processing scheduler** (not discovery) polls Sheets and runs `POST /api/coordinator/run` with `RFP_COORDINATOR_SECRET`.
3. **Coordinator** acquires `Writer coordination` lease, processes pending intake, writes canonical rows + `Mutation receipts`, updates intake outcome columns, upserts `Digest delivery plan`.
4. **ChatGPT** reads intake outcomes + digest plan from Sheets before sending HTML digest.

HTTP routes (`/api/mutation/receipt`, `/api/digest/plan`) remain for operator diagnostics; automation should treat Sheets as source of truth.

## Google Sheets limitations

`Writer coordination` is a **single-row optimistic lease**, not atomic CAS. Acquisition uses write → immediate re-read verification (`tryAcquireWriterLease`). Mutations re-check fence/owner/expiry at the guarded-ingest boundary and before canonical appends. True linearizable locking would require transactional storage (see `docs/ENG-16.md`); this is the smallest viable solution within the Sheets auxiliary worksheets.

## Worksheet: Digest delivery plan (new)

Headers from `coordination-contract.ts` → `digestDeliveryPlanHeaders`:

| Column | Meaning |
|--------|---------|
| Discovery run ID | Join key to intake rows |
| Digest run ID | Usually same as discovery run |
| Intake complete | `TRUE` when no intake rows for this run remain `PENDING`/`PROCESSING` |
| Ingestion state | `success` / `zero_eligible` / `blocked` / `failed` / `partial_discovery` |
| Suppress delivery | `TRUE` blocks digest email for this run |
| Suppression reason | Human-readable gating explanation |
| Eligible opportunity IDs | Comma-separated canonical IDs |
| Recipient delivery JSON | `[{ email, sentOpportunityIds, retryOpportunityIds }]` |
| Updated at | ISO timestamp (coordinator write) |

**Digest send rule:** only send when `Intake complete=TRUE` **and** `Suppress delivery=FALSE`. Partial intake always forces suppress with reason `intake processing incomplete`.

## Hosted coordinator scheduling (Lovable)

Production origin: `https://rfp-intelligence-lab.lovable.app`

Use an external cron or Lovable workflow (processing only — **not** a second discovery job):

```http
POST /api/coordinator/run
Authorization: Bearer <RFP_COORDINATOR_SECRET>
Host: rfp-intelligence-lab.lovable.app
```

Suggested schedule (America/New_York):

| Job | Time | Purpose |
|-----|------|---------|
| Existing ChatGPT discovery | 07:00 | Evidence only → intake append |
| Hosted coordinator poll | 07:10, 07:20, 07:30 | Process pending intake, refresh digest plan |
| Optional coordinator poll | Hourly off-peak | Drain retries / reconcile |

Coordinator does not discover opportunities; it only consumes `Discovery intake` queue rows.

## Secret provisioning

| Secret | Where | Notes |
|--------|-------|-------|
| `RFP_REGISTRY_REFRESH_TOKEN` | Lovable Secrets | Machine Google account with edit access to registry spreadsheet + auxiliary tabs |
| `RFP_COORDINATOR_SECRET` | Lovable Secrets | Random ≥32 chars; cron + optional operator HTTP |
| `RFP_DISCOVERY_INTAKE_SECRET` | Lovable Secrets | Optional HTTP intake only |
| `RFP_WRITER_MODE` | Lovable env | Keep `manual` for human decisions; coordinator uses lease row `intelligence` during runs |
| `RFP_ENABLE_WRITEBACK` | Lovable env | `true` when Josh authorizes app decisions |

Machine Google account setup:

1. Create dedicated service Google user (not Josh/Darian interactive accounts).
2. Share registry spreadsheet with editor access for that user only for automation ranges.
3. OAuth one-time offline consent → store refresh token as `RFP_REGISTRY_REFRESH_TOKEN` in Lovable (never commit).
4. Verify token by running coordinator once in maintenance window with synthetic `zero_run` intake.

## ChatGPT automation checklist (Sheets-only)

After 07:00 discovery:

1. Append intake row(s), `Status=PENDING`.
2. Wait for hosted coordinator cycle (read intake `Status` / `Outcome`).
3. Read `Digest delivery plan` row for matching `Discovery run ID`.
4. If `Suppress delivery=FALSE`, send digest; append `Digest ledger` per recipient/opportunity.
5. On `FAILED`/`UNKNOWN` intake outcomes, do not send digest; do not append duplicate intake with new `requestId`.