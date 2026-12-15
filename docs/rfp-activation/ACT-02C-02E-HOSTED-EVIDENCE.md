# ACT-02C–02E — Hosted acceptance continuation

**Last updated:** 2026-12-15T03:30Z (UTC)  
**Overall status:** PARTIAL / **NO-GO** for merge or production activation  
**Acceptance Supabase:** `pcccjzfiidkulktblqmr` only  
**Preview alias (configured):** `https://rfp-intelligence-lab-git-feat-rfp-activa-66c3e4-joshhirsch-7930.vercel.app`

No production access, canonical registry writes, schedules, commit drain, email, audit truncation, or PR #13 merge.

## Remote integration

| Item | Value |
| --- | --- |
| Integrated remote through | `4254396` (`docs: record ACT-02C through ACT-02E hosted evidence…`) |
| Local ACT-02B preserved | Fast-forward merge + stash pop; harness not overwritten |
| ACT-02B commit on branch | `782c9ba` (`test(activation-02b): add Postgres concurrency certification harness`) |
| GitHub PR #13 candidate (pre-push) | `4254396` — Vercel deployment **SUCCESS** (`6Bi1WhHWWu8BJLNyEtxCEVakKeC7`) |
| Post-ACT-02B preview | Re-verify Vercel preview SHA after push of `782c9ba` + certification tooling |

## ACT-02B — complete (LOCAL + acceptance DB)

| Check | Result |
| --- | --- |
| Credential review (`ACT-02B.md`, harness) | No connection strings or bearer material in committed files |
| Harness + evidence committed | `782c9ba` |
| Re-run on acceptance (Vitest, distinct PIDs) | **PASS** — run `ACT-02B-2026-12-15T03-27-23-019Z`, PIDs 45202 / 45206 |
| `administrative_pause` after run | **`true`** (restored in harness `finally`) |

See `docs/rfp-activation/ACT-02B.md` and `npm run test:act-02b:postgres`.

## ACT-02C — blocked on Vercel team auth + preview secrets

Prior operator evidence (commit `4254396` baseline) at deployment `e414085` / alias:

- Branch preview env: acceptance mode, isolated workbook IDs, `pcccjzfiidkulktblqmr`, commit drain off, memory fallback off.
- Negative (no app bearer): `401` JSON Unauthorized on runtime-auth-diagnostic and staging preflight via authorized `vercel curl` on the alias.

**This session:**

| Step | Result |
| --- | --- |
| Unauthenticated browser/curl to alias | `302` → Vercel SSO (deployment protection) |
| `vercel curl` with workspace OIDC | No automatic bypass (project not resolved under current CLI login) |
| CLI login | Token on disk is `operations-4137`; **no access** to `joshhirsch-7930` / `prj_W5XfRBjgFfFSg5Cvb6YUgP29wyYt` |
| `vercel env pull` (preview app secrets) | **Not available** without Josh team login |
| Positive intake diagnostic + staging preflight | **NOT RUN** |
| Negative replay via CLI | **NOT RUN** (same blocker) |

**Operator unblock (required):** Log in to Vercel as a member of **joshhirsch-7930**, `vercel link` to `rfp-intelligence-lab`, then either:

1. `vercel env pull .env.preview.local --environment=preview` and export `RFP_APPLICATION_ORIGIN`, `RFP_DISCOVERY_INTAKE_SECRET`, `RFP_COORDINATOR_SECRET`, `RFP_REGISTRY_REFRESH_TOKEN`, optional `VERCEL_PROTECTION_BYPASS`, then `npm run cert:act-02c-02e:hosted`, or  
2. Run authenticated `vercel curl` manually per `tools/act-02c-02e-hosted-cert.mjs`.

Do not commit pulled env files.

## ACT-02D — fixture prepared; simulation HTTP pending

Fixture seed (preparation write, not simulate side effect) unchanged from prior record: staging row `ACT-02D-SIM-001`, run `RFP-RUN-ACT-02D-20261214`, request `req-act-02d-sim-001`.

**Authority readback** (acceptance DB, 2026-12-15 after ACT-02B activity):

| Table | count / ordered-json MD5 |
| --- | --- |
| `writer_state` | 1 / `b9cca73c1adb8f99853e60898e8f0507` |
| `discovery_intake_claim` | 8 / `efbb2e8ee639b063a7203b371af411d5` |
| `mutation_audit` | 26 / `4027ec423f79c14916b2b4ca92b08957` |
| `digest_delivery_attempt` | 0 / `d751713988987e9331980363e24189ce` |

`administrative_pause`: **true**. Simulation drains (paused ×2, operational ×2), Sheets readback, and zero-mutation proof: **NOT RUN** (requires ACT-02C HTTP + Sheets token).

## ACT-02E — acceptance DB privileges verified; reconciliation documented

| Check | Result |
| --- | --- |
| Migration chain on acceptance | `20261214193407` baseline → `20261214193426` privilege hardening (reconciled in repo `aa3c443`) |
| `public.rfp_*` functions | **20** total; **20/20** `service_role` EXECUTE; **0** anon; **0** authenticated |
| `rfp_authority.*` RLS | enabled (four tables) |
| New migrations applied this session | **None** |
| Runner | `node tools/act-02e-db-readback.mjs` with acceptance `RFP_WRITER_AUTHORITY_DATABASE_URL` |

## Local regression (release gate)

| Step | Result |
| --- | --- |
| `npm test` (no acceptance DB URL in env) | **331 passed**, 40 skipped |
| `npx tsc --noEmit` | **PASS** (after ACT-02B harness `ts-nocheck` for dynamic RPC JSON) |
| `npm run build` | **PASS** |

## Tooling added

- `tools/act-02c-02e-hosted-cert.mjs` — hosted HTTP + simulate drains + authority fingerprint gate  
- `tools/act-02e-db-readback.mjs` — acceptance privilege/fingerprint readback  
- `npm run cert:act-02c-02e:hosted`

## Outstanding before GO

1. Josh: Vercel login to **joshhirsch-7930** + preview env secrets in shell (see ACT-02C).  
2. Execute positive/negative HTTP and ACT-02D simulate matrix; append redacted evidence JSON.  
3. Confirm preview deployment SHA matches branch HEAD after final push.  
4. Reconcile `docs/rfp-recovery/ACCEPTANCE-MATRIX.md` ACT-02* rows to PASS where hosted steps complete.