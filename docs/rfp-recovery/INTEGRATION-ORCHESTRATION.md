# INT-02 / INT-03 Browser-Independent Orchestration

## Design

ChatGPT scheduled discovery **must not** depend on bearer HTTP to the hosted app. The authoritative loop is:

1. **ChatGPT** writes `Discovery run manifest`, appends `Discovery intake` rows (`Status=PENDING`), and sets `Submission complete=TRUE` only after final evidence row.
2. **Hosted processing scheduler** (not discovery) polls Sheets and runs `POST /api/coordinator/run` with `RFP_COORDINATOR_SECRET`.
3. **Coordinator** acquires **writer authority** (transactional), mirrors `Writer coordination`, processes pending intake, writes canonical rows + `Mutation receipts`, updates intake outcomes, upserts `Digest delivery plan`.
4. **Hosted digest delivery scheduler** runs `POST /api/digest/deliver` (dry-run until Gmail provisioned) to resume eligible digests without keeping the ChatGPT discovery job alive.
5. **ChatGPT** (optional) may still read Sheets digest plan + ledger; hosted delivery does not require the discovery execution to remain active.

HTTP routes remain for operator diagnostics; automation should treat Sheets as source of truth.

## Writer exclusion

| Layer | Role |
|-------|------|
| **Writer authority** (Supabase RPC when configured) | Linearizable fence + inflight mutation gate — **authoritative** |
| **Writer coordination** worksheet | Advisory mirror for dashboard / `effectiveWriterMode` visibility |
| **Guarded ingest** (`guarded-ingestion.ts`) | In-memory planner + receipt contract inside coordinator |
| **`withAuthoritativeCanonicalMutation`** | Blocks stale owners from committing canonical Sheets writes |

Sheets-only lease acquire is **not** sufficient for production multi-instance exclusion. See `WRITER-AUTHORITY-DEPENDENCY.md`.

Local tests use `memory-simulated` authority (single-process serialization only).

## Worksheet: Discovery run manifest

Headers: `discoveryRunManifestHeaders` in `coordination-contract.ts`.

| Column | Meaning |
|--------|---------|
| Discovery run ID | Stable run key (matches intake) |
| Expected submission count | Cardinality check |
| Manifest request IDs JSON | `["req-a","req-b"]` stable idempotency keys |
| Submission complete | `TRUE` only after final intake append |
| Submission completed at | ISO timestamp |
| Zero eligible declared | `TRUE` for zero-result runs |
| Notes | Operator text |
| Updated at | Coordinator or discovery write |

Digest eligibility requires manifest completion **and** terminal intake outcomes for every manifest request ID.

## Worksheet: Digest delivery plan

Headers from `coordination-contract.ts` → `digestDeliveryPlanHeaders`:

| Column | Meaning |
|--------|---------|
| Discovery run ID | Join key to intake rows |
| Digest run ID | Usually same as discovery run |
| Intake complete | `TRUE` when manifest + ingestion processing complete |
| Ingestion state | `success` / `zero_eligible` / `blocked` / `failed` / `partial_discovery` |
| Suppress delivery | `TRUE` blocks digest email for this run |
| Suppression reason | Human-readable gating explanation |
| Eligible opportunity IDs | Comma-separated canonical IDs |
| Recipient delivery JSON | `[{ email, sentOpportunityIds, retryOpportunityIds }]` |
| Updated at | ISO timestamp (coordinator write) |

**Digest send rule:** only send when manifest complete, `Intake complete=TRUE`, **and** `Suppress delivery=FALSE`.

## Hosted scheduling (Lovable)

Production origin: `https://rfp-intelligence-lab.lovable.app`

Use an external cron or Lovable workflow (processing only — **not** a second discovery job):

```http
POST /api/coordinator/run
Authorization: Bearer <RFP_COORDINATOR_SECRET>
```

```http
POST /api/digest/deliver
Authorization: Bearer <RFP_COORDINATOR_SECRET>
```

```http
POST /api/coordinator/init-worksheets
Authorization: Bearer <RFP_COORDINATOR_SECRET>
```

Suggested schedule (America/New_York):

| Job | Time | Purpose |
|-----|------|---------|
| Existing ChatGPT discovery | 07:00 | Manifest + intake append only |
| Hosted coordinator poll | 07:10, 07:20, 07:30 | Process pending intake, refresh digest plan |
| Hosted digest delivery | 07:35, 08:00 | Resume eligible digest sends (dry-run safe) |
| Optional coordinator poll | Hourly off-peak | Drain retries / reconcile |

Coordinator does not discover opportunities; it only consumes `Discovery intake` queue rows.

## Secret provisioning

| Secret | Where | Notes |
|--------|-------|-------|
| `RFP_REGISTRY_REFRESH_TOKEN` | Lovable Secrets | Machine Google account with edit access to registry spreadsheet + auxiliary tabs |
| `RFP_COORDINATOR_SECRET` | Lovable Secrets | Random ≥32 chars; cron + operator HTTP |
| `RFP_DISCOVERY_INTAKE_SECRET` | Lovable Secrets | Optional HTTP intake only |
| `RFP_WRITER_AUTHORITY_MODE` | `supabase` for production | See `WRITER-AUTHORITY-DEPENDENCY.md` |
| `RFP_SUPABASE_URL` / `RFP_SUPABASE_SERVICE_ROLE_KEY` | Lovable Secrets | Writer authority RPC |
| `RFP_WRITER_MODE` | Lovable env | Keep `manual` for human decisions |
| `RFP_ENABLE_WRITEBACK` | Lovable env | `true` when Josh authorizes app decisions |
| `RFP_DIGEST_DELIVERY_ENABLED` | Lovable env | `false` until delivery transport signed off |

Full platform steps: `PROVISIONING.md`.

## Digest delivery semantics

- Ledger rows progress `SENDING` → `SENT` or `FAILED`.
- If email send succeeds but ledger update fails, coordinator reports `ledgerUncertain` — retries may duplicate email (not exactly-once).
- Dry-run transport (`RFP_DIGEST_DELIVERY_ENABLED` unset/false) exercises orchestration without SMTP/Gmail.

## ChatGPT automation checklist (Sheets-first)

After 07:00 discovery:

1. Upsert `Discovery run manifest`; append intake row(s); set `Submission complete=TRUE` last.
2. Wait for hosted coordinator cycle (read intake `Status` / `Outcome`).
3. Wait for digest delivery coordinator or read `Digest delivery plan` + `Digest ledger`.
4. Do not send digest while `Suppress delivery=TRUE` or manifest incomplete.
5. On `FAILED`/`UNKNOWN` intake outcomes, do not blind-append new `requestId` values.