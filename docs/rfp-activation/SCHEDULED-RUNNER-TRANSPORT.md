# ChatGPT scheduled discovery — authenticated transport options

**Constraint:** Scheduled ChatGPT automations do **not** receive custom GPT Action credential vaults. Instructions must reference secret **names** only; credentials live in connector or gateway configuration.

## Evaluated options

### 1. Supported authenticated connector HTTP (recommended if available)

If the scheduler can invoke an **OpenAI connector** with server-stored auth:

| Property | Recommendation |
| --- | --- |
| Method | `POST` / `GET` only to Vercel preview **application origin** |
| Intake | `POST /api/discovery/intake` with `Authorization: Bearer <RFP_DISCOVERY_INTAKE_SECRET>` |
| Preflight | `GET /api/discovery/runtime-auth-diagnostic` (same bearer) |
| Receipt | `GET /api/mutation/receipt?principal=coordinator&requestId=…` (intake bearer sufficient) |
| Privilege | **Do not** grant `RFP_COORDINATOR_SECRET` to the scheduler |

This satisfies least privilege: intake + read receipts + digest plan only.

**Demonstration requirement:** Run one scheduled task that calls `runtime-auth-diagnostic`, then a dry-run intake against the **acceptance** spreadsheet id with a throwaway `requestId`, and confirm `DUPLICATE` on replay.

### 2. Dedicated least-privilege connector

Create a connector scoped to:

- Host: `https://<preview-host>` (or production app origin when approved)
- Headers: single static bearer (`RFP_DISCOVERY_INTAKE_SECRET`)
- Allowed paths: `/api/discovery/*`, `/api/mutation/receipt`, `/api/digest/plan`

No coordinator routes, no registry browser OAuth, no Gmail test routes.

### 3. Isolated durable staging queue (fallback)

If **no** scheduler-attached connector can attach Authorization headers:

1. Scheduler writes evidence to an **isolated** queue (e.g. dedicated Sheets tab, S3-equivalent, or email dropbox) **without** touching the canonical registry.
2. Vercel cron or operator job calls `POST /api/discovery/staging/drain` (coordinator secret) which validates staged rows and routes through transactional intake. **Default:** simulate mode; commit requires `RFP_DISCOVERY_STAGING_DRAIN_ENABLED=true` (disabled in INFRA-01C release).

Properties:

- Scheduler credentials never include coordinator secret.
- Intake transactional claims still execute on the coordinator side.
- Extra latency and operational monitoring required.

**Do not** embed refresh tokens, service keys, or intake secrets in prompt text or scheduled message bodies.

## What not to do

- Direct canonical registry writes from the scheduler.
- Pasting `RFP_DISCOVERY_INTAKE_SECRET` into automation instructions.
- Using coordinator secret for discovery submission.

## Recommended path

1. Prove **option 1** on Vercel preview with `RFP_ACCEPTANCE_MODE=true` and noncanonical `GOOGLE_SPREADSHEET_ID`.
2. If OpenAI scheduling cannot attach connector auth, implement **option 3** with a single drain cron and document the queue schema in `DISCOVERY-INTAKE-CONTRACT.md`.

## References

- [ACTIVATION-01A.md](./ACTIVATION-01A.md) — intake contract and env matrix
- [DISCOVERY-INTAKE-CONTRACT.md](../rfp-recovery/DISCOVERY-INTAKE-CONTRACT.md)