# RFP Recovery Baseline

**Verified start:** `1345f9e` on `feat/rfp-recovery-01` (clean tree at sprint open).  
**Production URL:** `https://rfp-intelligence-lab.lovable.app/`  
**Canonical registry:** Google Sheets (`GOOGLE_SPREADSHEET_ID`), six core worksheets enforced by `registry-integrity.ts`.

## Deployed capability already in main

| Area | Evidence |
|------|----------|
| OAuth + PKCE + encrypted session | `src/lib/registry-gateway.server.ts`, `docs/RFP-08C.md` |
| Merged Google allowlists | Commit `2242443` pattern + `registry-gateway.test.ts` |
| Digest OAuth return links | Commits `2242443`, `1345f9e`, `digest-oauth-return.test.tsx` |
| Email deep links + explicit decision confirmation | `7d0e0f2`, `email-deep-link.test.tsx`, `docs/DAILY-DIGEST-LINKS.md` |
| Archive exclusion in Opportunities views | `9aa20d2`, workspace filters |
| Pure ingestion planners + guarded transaction contract | `ingestion-planner.ts`, `guarded-ingestion.ts`, tests |
| Writer mode env barrier (`paused` / `manual` / `intelligence`) | `RFP_WRITER_MODE`, decision `423` when not `manual` |
| CI | `.github/workflows/ci.yml` — build, `tsc`, vitest |

## Sprint additions (this branch)

- Authenticated discovery intake API + durable queue contract (Sheets tab).
- Server-side ingestion coordinator with lease row, mutation receipts, machine refresh auth.
- Digest eligibility planner API (suppression rules, per-recipient ledger contract).
- Reconciliation dry-run helper (`reconciliation-preview.ts`).
- Recovery documentation and acceptance matrix.

## Production revision

Hosted production tracks Lovable-connected `main` (last verified `1345f9e`). This branch is **not** deployed until authorized merge.

## Required secrets (Lovable)

| Secret | Purpose |
|--------|---------|
| Existing Google OAuth secrets | Dashboard read/decision |
| `RFP_REGISTRY_REFRESH_TOKEN` | Machine read/write for coordinator (dedicated Google account) |
| `RFP_DISCOVERY_INTAKE_SECRET` | Bearer auth for optional HTTP intake |
| `RFP_COORDINATOR_SECRET` | Bearer auth for coordinator + receipt/digest plan reads |

## Auxiliary worksheets (create in registry spreadsheet)

1. `Discovery intake` — headers per `coordination-contract.ts`
2. `Writer coordination` — advisory lease mirror
3. `Mutation receipts` — idempotency audit
4. `Digest ledger` — `(digest_run_id, canonical_opportunity_id, recipient)` delivery state  
5. `Digest delivery plan` — per discovery run digest gating (`digestDeliveryPlanHeaders`)
6. `Discovery run manifest` — submission completion protocol
7. `Digest delivery queue` — hosted delivery orchestration audit

Do not place intake rows in canonical opportunity tables.