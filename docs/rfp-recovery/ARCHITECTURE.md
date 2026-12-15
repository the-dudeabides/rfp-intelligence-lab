# Recovery Architecture

```text
ChatGPT Scheduled Discovery (6b19b0b4…)
        |
        +--> Append "Discovery intake" worksheet row (Status=PENDING)
        v
Staged evidence queue (append-only, non-canonical)
        v
Hosted processing cron (NOT discovery)
POST /api/coordinator/run (Bearer RFP_COORDINATOR_SECRET)
        v
Authoritative ingestion coordinator
  - Optimistic acquire "Writer coordination" lease (verify after write)
  - Load canonical snapshot
  - Plan + guarded-ingest in memory (fence-checked)
  - Re-verify lease at mutation boundary
  - Append canonical rows via machine token
  - Write "Mutation receipts" + intake outcome columns
  - Upsert "Digest delivery plan"
  - Release lease (paused)
        +--> Canonical registry worksheets
        +--> Dashboard GET /api/registry (user OAuth, effective writer mode)
        +--> ChatGPT reads digest plan + ledger (Sheets)
                    v
             Digest email automation (ChatGPT)
```

## Principles

- **One canonical writer:** coordinator holds intelligence lease; app decisions require effective `manual` mode.
- **Evidence producers:** ChatGPT discovery only; no duplicate schedulers.
- **Processing scheduler:** hosted coordinator cron may poll intake; it must not perform discovery.
- **Idempotency:** `requestId` + principal in mutation receipts; guarded ingest replays return `NOOP`.
- **Human decisions preserved:** ingestion planner rejects `APP:*` activity rows and manual dispositions on revision.
- **Browser independence:** ChatGPT uses Sheets for intake + digest gating; HTTP APIs are optional.

## Endpoints

| Method | Path | Auth | Automation |
|--------|------|------|------------|
| POST | `/api/discovery/intake` | `RFP_DISCOVERY_INTAKE_SECRET` | Optional |
| POST | `/api/coordinator/run` | `RFP_COORDINATOR_SECRET` | Hosted cron only |
| GET | `/api/discovery/runtime-auth-diagnostic` | `RFP_DISCOVERY_INTAKE_SECRET` | Discovery runner |
| GET | `/api/mutation/receipt` | Coordinator **or** intake bearer | Discovery / operator |
| GET | `/api/digest/plan` | Coordinator **or** intake bearer | Discovery / operator |
| POST | `/api/digest/deliver-test/gmail` | Coordinator + `RFP_DIGEST_TEST_GMAIL_AUTHORIZED` | Acceptance only |

Existing OAuth routes unchanged.

## Auxiliary worksheets

See `coordination-contract.ts` and `INTEGRATION-ORCHESTRATION.md` for **Digest delivery plan** (fifth auxiliary tab).