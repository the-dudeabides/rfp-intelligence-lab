# Discovery Intake Contract

## Schema version 1 (JSON)

```json
{
  "schemaVersion": 1,
  "discoveryRunId": "RFP-RUN-20261212-0700-01",
  "requestId": "stable-idempotency-key-01",
  "submittedAt": "2026-12-12T12:00:00.000Z",
  "kind": "insert",
  "bundle": {
    "opportunity": ["RFP-EXAMPLE-01", "Issuer", "Scope", "RFP", "2027-06-01", "", "unknown", "Research", "Notes", "https://example.com/notice", 1],
    "qualification": ["RFP-EXAMPLE-01", "LAB-US-01 v0.2", "UNKNOWN", 10, 100, 10, "RESEARCH", "Partial"],
    "evidence": ["RFP-EXAMPLE-01", "https://example.com/evidence.pdf", "RFP-RUN-20261212-0700-01", "Original, amendments unverified"],
    "activity": ["RFP-EXAMPLE-01", 1, "New canonical discovery", "RFP-RUN-20261212-0700-01"],
    "run": ["RFP-RUN-20261212-0700-01", "2026-12-12", "LAB-US-01 v0.2", 1, "Daily discovery"]
  }
}
```

Kinds: `insert`, `zero_run`, `revision` (revision bundle per `ingestion-planner.ts`).

## Isolated staging queue (ChatGPT scheduler fallback)

When scheduled automation cannot attach HTTP Authorization headers, append rows to **`Discovery staging`** in workbook `GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID` (never the canonical registry). Headers:

`Schema version`, `Staging row ID`, `Discovery run ID`, `Request ID`, `Payload digest`, `Submitted at`, `Kind`, `Payload JSON`, `Source evidence`, `Run manifest JSON`, `Staged at`, `Ack status`, `Acknowledged at`, `Quarantine reason`

- `Schema version`: `1`
- `Staging row ID`: stable idempotency key unique within the workbook
- `Payload digest`: `intakePayloadDigest()` for the JSON payload
- `Payload JSON`: full discovery intake schema (same as HTTP body)
- Leave `Ack status` blank on submit; coordinator drain sets `ACKED` / `DUPLICATE` / `QUARANTINED`

Coordinator drain: `POST /api/discovery/staging/drain` with coordinator secret (`simulate` default; `commit` requires `RFP_DISCOVERY_STAGING_DRAIN_ENABLED=true`).

## Sheets fallback (recommended for ChatGPT automation)

Worksheet: **Discovery intake**  
Append one row:

| Column | Value |
|--------|-------|
| Intake ID | `{discoveryRunId}:{requestId}` |
| Discovery run ID | `RFP-RUN-…` |
| Request ID | stable key |
| Submitted at | ISO timestamp |
| Kind | `insert` / `zero_run` / `revision` |
| Payload JSON | `{"command":{...}}` same shape as HTTP body command |
| Status | `PENDING` |
| Outcome | leave blank |
| Principal | `discovery` |
| Processed at | blank |
| Rejection reason | blank |

Never write discovery evidence directly to Opportunities.

## Discovery run completion (required)

Worksheet: **Discovery run manifest** (`discoveryRunManifestHeaders`)

1. At run start, upsert a row with stable `Discovery run ID`, `Expected submission count`, and `Manifest request IDs JSON` (JSON array of stable `requestId` values).
2. Append intake rows for each manifest request ID.
3. Only after the **final** intake append, set `Submission complete` = `TRUE` and `Submission completed at` (ISO).
4. For zero-opportunity days, declare `Zero eligible declared` = `TRUE` and include the `zero_run` request ID in the manifest.

Digest eligibility requires **both** `Submission complete=TRUE` and terminal intake outcomes for every manifest request ID. Late rows after the completion marker block digest delivery until reconciled.

## HTTP intake

```http
POST /api/discovery/intake
Authorization: Bearer <RFP_DISCOVERY_INTAKE_SECRET>
Content-Type: application/json
```

Response `200`: `{ ok, intakeId, status: "QUEUED", receiptLookup }`.

## Retry rules

1. Reuse the same `requestId` for retries of the identical payload.
2. Before submitting a new write, read intake `Outcome` / `Status` and `Mutation receipts` for `(coordinator, requestId)`.
3. If outcome is `COMMITTED` or `NOOP`, do not mutate; proceed to digest planning via `Digest delivery plan`.
4. If `FAILED` / `UNKNOWN`, wait for coordinator reconcile — no blind duplicate writes with a new `requestId`.
5. Optional operator HTTP: `GET /api/mutation/receipt?principal=coordinator&requestId=…`.

## Zero-result run example

```json
{
  "schemaVersion": 1,
  "discoveryRunId": "RFP-RUN-20261212-0700-01",
  "requestId": "zero-20261212",
  "submittedAt": "2026-12-12T12:00:00Z",
  "kind": "zero_run",
  "bundle": {
    "row": ["RFP-RUN-20261212-0700-01", "2026-12-12", "LAB-US-01 v0.2", 0, "No new verified notices"]
  }
}
```