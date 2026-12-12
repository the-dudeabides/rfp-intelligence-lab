# Recovery Architecture

```text
ChatGPT Scheduled Discovery (6b19b0b4…)
        |
        +--> [Preferred when available] POST /api/discovery/intake (Bearer)
        |
        +--> [Production default] Append "Discovery intake" worksheet row
        v
Staged evidence queue (append-only, non-canonical)
        v
POST /api/coordinator/run (Bearer, cron or post-discovery hook)
        v
Authoritative ingestion coordinator
  - Acquire "Writer coordination" lease (intelligence)
  - Load canonical snapshot
  - Plan + guarded-ingest in memory
  - Append canonical rows via machine token
  - Write "Mutation receipts"
  - Release lease (paused)
        +--> Canonical registry worksheets
        +--> Dashboard GET /api/registry (user OAuth)
        +--> GET /api/digest/plan for digest automation
                    v
             Digest ledger + email automation (ChatGPT)
```

## Principles

- **One canonical writer:** coordinator holds intelligence lease; app decisions require `manual` env mode.
- **Evidence producers:** ChatGPT discovery only; no duplicate schedulers.
- **Idempotency:** `requestId` + principal in mutation receipts; guarded ingest replays return `NOOP`.
- **Human decisions preserved:** ingestion planner rejects `APP:*` activity rows and manual dispositions on revision.
- **Browser independence:** intake + coordinator are server APIs; no interactive session required.

## Endpoints

| Method | Path | Auth |
|--------|------|------|
| POST | `/api/discovery/intake` | `RFP_DISCOVERY_INTAKE_SECRET` |
| POST | `/api/coordinator/run` | `RFP_COORDINATOR_SECRET` |
| GET | `/api/mutation/receipt` | Coordinator or intake secret |
| GET | `/api/digest/plan` | Coordinator or intake secret |

Existing OAuth routes unchanged.