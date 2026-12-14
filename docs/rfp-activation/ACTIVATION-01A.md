# RFP-ACTIVATION-01A — Guarded ingestion and delivery acceptance

Baseline: `main` @ `4d9bbe8`. **Do not merge** until hosted acceptance gates below pass.

## Safety defaults (preserved)

| Control | Required value during acceptance |
| --- | --- |
| `RFP_WRITER_MODE` | `paused` |
| `RFP_ENABLE_WRITEBACK` | `false` |
| `RFP_DIGEST_DELIVERY_ENABLED` | `false` |
| `RFP_DIGEST_TEST_SEND_AUTHORIZED` | `false` unless running simulated deliver-test |
| `RFP_DIGEST_TEST_GMAIL_AUTHORIZED` | `false` until Josh authorizes one Gmail synthetic |
| `RFP_ACCEPTANCE_MODE` | `true` on preview acceptance |
| ChatGPT discovery schedule | Unchanged (`6b19b0b4…`, 07:00 ET) |

## Isolated hosted acceptance infrastructure

1. **Noncanonical registry** — point `GOOGLE_SPREADSHEET_ID` at a copy workbook (not `1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM`).
2. **Isolated writer authority** — use a dedicated Supabase project (apply repo migrations; never the production authority project during acceptance).
3. Set `RFP_ACCEPTANCE_MODE=true` on the Vercel preview. Machine routes fail closed if the canonical spreadsheet ID is configured or writeback/digest production flags are enabled.

## Scheduled runner HTTP (no secrets in prompts)

Store `RFP_DISCOVERY_INTAKE_SECRET` in the **ChatGPT Action / connector secret vault**, not in automation instructions.

| Step | Request |
| --- | --- |
| Preflight | `GET /api/discovery/runtime-auth-diagnostic` — Bearer intake secret |
| Submit evidence | `POST /api/discovery/intake` — JSON per `DISCOVERY-INTAKE-CONTRACT.md` |
| Reconcile mutation | `GET /api/mutation/receipt?principal=coordinator&requestId=…` — **intake or coordinator** bearer (intake does not need coordinator privilege) |
| Digest planning | `GET /api/digest/plan?digestRunId=…` — intake or coordinator bearer |

Coordinator cron (`POST /api/coordinator/run`) and production digest (`POST /api/digest/deliver`) remain coordinator-only.

## Discovery intake certification

- Payload validation: Zod schema in `discovery-intake.ts`.
- Stable identity: `intakeId = {discoveryRunId}:{requestId}`.
- Duplicate HTTP intake: existing queue row returns `status: "DUPLICATE"` without a second append.
- Fenced ingestion + receipt reconciliation: local proofs in `guarded-ingestion.test.ts`, `recovery-03-acceptance.test.ts`, postgres writer authority suites.

## Digest delivery acceptance paths

| Path | Transport | Authorization |
| --- | --- | --- |
| `GET /api/digest/deliver-test/preview` | HTML only | Coordinator |
| `POST /api/digest/deliver-test` | Simulated | `RFP_DIGEST_TEST_SEND_AUTHORIZED=true` |
| `POST /api/digest/deliver-test/gmail` | Gmail API to `RFP_DIGEST_TEST_RECIPIENT` only | `RFP_DIGEST_TEST_GMAIL_AUTHORIZED=true` and production digest **disabled** |

No production ledger or digest plan mutations on synthetic test routes.

## Local regression (Windows PowerShell)

```powershell
cd c:\Users\Josh_\projects\rfp-intelligence-lab
bun run test
bun run test:writer-authority:postgres   # optional; needs RFP_WRITER_AUTHORITY_DATABASE_URL
```

Record CI URL on the PR after push.

## Hosted acceptance matrix (preview)

| ID | Scenario | Result | Evidence |
| --- | --- | --- | --- |
| ACT-01A-01 | Intake bearer reads mutation receipt | NOT RUN | `activation-01a.acceptance.test.ts` (local) |
| ACT-01A-02 | Discovery runtime diagnostic (intake auth) | NOT RUN | same + manual curl |
| ACT-01A-03 | HTTP intake duplicate handling | NOT RUN | hosted Sheets copy |
| ACT-01A-04 | Acceptance mode blocks canonical spreadsheet | NOT RUN | preview env |
| ACT-01A-05 | Simulated deliver-test (no Gmail) | NOT RUN | `PRODUCTION-CERTIFICATION-01.md` |
| ACT-01A-06 | Gmail synthetic to test inbox | NOT RUN | Josh authorization only |
| ACT-01A-07 | Coordinator cron ingest fence (dry) | NOT RUN | `POST /api/coordinator/run` on copy registry |

## Lovable rollback

Keep `RFP_APPLICATION_ORIGIN=https://rfp-intelligence-lab.lovable.app` and aligned `GOOGLE_REDIRECT_URI` on Lovable if rolling back from Vercel preview.