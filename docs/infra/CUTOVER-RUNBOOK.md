# INFRA-01I — Production cutover and rollback

**Do not execute production cutover during the engineering sprint.** Lovable remains the paused rollback environment.

## Preconditions

- [ ] Candidate commit SHA reviewed and merged to `main` after PR acceptance
- [ ] Vercel preview URL passes hosted acceptance (synthetic data, writeback/digest disabled)
- [ ] Production Vercel env: `RFP_WRITER_MODE=paused`, `RFP_ENABLE_WRITEBACK=false`, `RFP_DIGEST_DELIVERY_ENABLED=false`, `RFP_DIGEST_TEST_SEND_AUTHORIZED=false`, `RFP_WRITER_AUTHORITY_MODE=supabase`
- [ ] Supabase `administrative_pause=true` confirmed
- [ ] No Vercel cron schedules enabled

## 1. Vercel preview acceptance

1. Link GitHub repo `the-dudeabides/rfp-intelligence-lab` to Vercel project `rfp-intelligence-lab` (single project; no duplicates).
2. Set preview environment variables per `docs/infra/ENVIRONMENT.md` with isolated secrets.
3. Deploy branch `feat/rfp-vercel-migration-01` / merge candidate.
4. Run hosted checks: public `/`, `/privacy`, `/terms`; `GET /api/registry` → 401; coordinator diagnostic with bearer; origin mismatch → 403.

PowerShell (after `vercel login`):

```powershell
cd $env:USERPROFILE\Projects\rfp-intelligence-lab
bun install --frozen-lockfile
vercel link --project rfp-intelligence-lab
vercel pull --environment=preview
vercel build
vercel deploy --prebuilt
```

## 2. Production environment (Vercel)

1. Copy production secrets from Lovable (do not revoke Lovable credentials yet).
2. Set `RFP_APPLICATION_ORIGIN` to production URL (custom domain or `*.vercel.app`).
3. Set matching `GOOGLE_REDIRECT_URI`.
4. Keep safety flags paused/disabled per mandatory settings.

## 3. Google OAuth

1. Add new authorized origins + redirect URIs for Vercel production.
2. Update OAuth consent screen homepage + policy links.
3. **After** successful Vercel verification, plan credential rotation (new coordinator secrets, optional new OAuth client) — not in this sprint.

## 4. Custom domain

1. Add `rfp.helpingpeoplehelp.com` in Vercel when approved.
2. Update `RFP_APPLICATION_ORIGIN` and `GOOGLE_REDIRECT_URI`.
3. Re-verify Search Console and OAuth URLs.

## 5. Cutover sequence (future)

1. Enable Vercel production deployment.
2. Pause Lovable processing schedules (already disabled).
3. Point discovery automation coordinator URL to Vercel production origin **only** after writer/digest safety review.
4. Smoke test sign-in, registry read, diagnostic, origin enforcement.
5. Monitor Supabase pause and writer mode.

## 6. Rollback to Lovable

1. Revert DNS to `rfp-intelligence-lab.lovable.app` if custom domain was switched.
2. Redeploy last known-good Lovable `main` commit (`0a11044` or later certified SHA).
3. Restore discovery automation to Lovable coordinator endpoints.
4. **Prevent dual writers**: only one environment may have `RFP_ENABLE_WRITEBACK=true` or live digest delivery at a time.

## 7. Vercel schedules (future — inactive)

Document only; do not enable in this sprint.

| Job | Schedule (America/New_York) | Endpoint | Auth |
| --- | --- | --- | --- |
| Coordinator run | TBD after cutover | `POST /api/coordinator/run` | `Authorization: Bearer $RFP_COORDINATOR_SECRET` |
| Digest deliver | TBD | `POST /api/digest/deliver` | Coordinator bearer |

Use staggered cron times and idempotent coordinator logic to prevent overlap with ChatGPT discovery (07:00 ET). Store cron definitions in `vercel.json` only when authorized.

## Lovable project

- Do **not** delete or disconnect the Lovable project.
- Keep as read-only rollback target with processing disabled.