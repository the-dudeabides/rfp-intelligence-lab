# INFRA-01C — Environment configuration contract

All variables are read server-side unless noted. Validation summarizes runtime behavior from `src/lib/*.server.ts`.

| Name | Required | Secret | Preview strategy | Production strategy | Purpose | Validation |
| --- | --- | --- | --- | --- | --- | --- |
| `RFP_APPLICATION_ORIGIN` | **Yes** | No | Unique `https://*.vercel.app` preview URL | `https://rfp.helpingpeoplehelp.com` (when approved) or interim Vercel production URL | Canonical HTTPS origin for origin guards, digest links, OAuth alignment | Must be `https://` with empty path; no trailing slash; must match request origin |
| `GOOGLE_CLIENT_ID` | **Yes** | No | Same test OAuth client or isolated test client | Production Google OAuth client | Google OAuth client identifier | Non-empty string |
| `GOOGLE_CLIENT_SECRET` | **Yes** | **Yes** | Test client secret | Production client secret | OAuth token exchange; session cookie encryption | Non-empty; never exposed to browser |
| `GOOGLE_REDIRECT_URI` | **Yes** | No | `{preview_origin}/api/auth/google/callback` | `{production_origin}/api/auth/google/callback` (+ retain Lovable URI in GCP until cutover) | OAuth redirect | Must exactly equal `{RFP_APPLICATION_ORIGIN}/api/auth/google/callback` |
| `GOOGLE_SPREADSHEET_ID` | **Yes** | No | Fixture / readonly copy spreadsheet (preferred) | `1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM` | Canonical registry spreadsheet | `^[\w-]+$` |
| `GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID` | Optional (staging transport) | No | Isolated staging workbook | Separate workbook from canonical registry | ChatGPT staging handoff queue (`Discovery staging` tab) | Must differ from `GOOGLE_SPREADSHEET_ID` |
| `RFP_DISCOVERY_STAGING_DRAIN_ENABLED` | No | No | `false` | `false` until operator enables commit drain | Allows `POST /api/discovery/staging/drain` with `"mode":"commit"` | Exact string `true` |
| `GOOGLE_ALLOWED_EMAILS` | **Yes**\* | No | Synthetic allowlist | Production allowlist | Primary authorized Google accounts | Comma-separated emails; merged with additional list; at least one required |
| `GOOGLE_ADDITIONAL_ALLOWED_EMAILS` | No | No | Extra test users | Additive production users | Secondary allowlist | Optional comma-separated emails |
| `RFP_COORDINATOR_SECRET` | **Yes** (machine routes) | **Yes** | Random ≥32 chars unique to preview | Unique production secret | Bearer auth for coordinator/digest/diagnostic routes | Constant-time compare; 503 if missing |
| `RFP_DISCOVERY_INTAKE_SECRET` | Optional | **Yes** | Preview-only secret | Production intake secret | Bearer auth for discovery HTTP intake | 503 if route used without secret |
| `RFP_REGISTRY_REFRESH_TOKEN` | **Yes** (machine Sheets) | **Yes** | Disabled or isolated test token | Production machine account token | Offline Google access for ingestion/digest reads | Required for machine token exchange |
| `RFP_SUPABASE_URL` | When `RFP_WRITER_AUTHORITY_MODE=supabase` | No | Preview Supabase or readonly probe | `knlbupzwcehswsuaffpj` project URL | Writer authority RPC | URL; also accepts legacy `SUPABASE_URL` |
| `RFP_SUPABASE_SERVICE_ROLE_KEY` | When supabase mode | **Yes** | Preview service key | Production service role key | Supabase RPC authentication | Non-empty; also accepts `SUPABASE_SERVICE_ROLE_KEY` |
| `RFP_WRITER_AUTHORITY_MODE` | **Yes** (hosted) | No | `supabase` | `supabase` | Selects writer authority backend | `supabase` or `memory` (memory only if `RFP_WRITER_AUTHORITY_ALLOW_MEMORY=true`) |
| `RFP_WRITER_AUTHORITY_ALLOW_MEMORY` | No | No | `true` only in local/tests | `false` / unset | Allows in-memory authority (non-production) | Must not be `true` on hosted production |
| `RFP_WRITER_MODE` | No (default `paused`) | No | `paused` | `paused` until authorized | App writer mode gate | `manual`, `intelligence`, or `paused` |
| `RFP_ENABLE_WRITEBACK` | No | No | `false` | `false` until authorized | Enables Sheets decision writeback | Exact string `true` to enable |
| `RFP_DIGEST_DELIVERY_ENABLED` | No | No | `false` | `false` until authorized | Enables Gmail digest delivery coordinator | Exact string `true` to enable |
| `RFP_DIGEST_FROM_EMAIL` | When delivery enabled | No | Synthetic sender | Authorized Gmail sender | Digest From address | Email format expected by transport |
| `RFP_DIGEST_RECIPIENT_EMAILS` | No | No | Test inboxes | Production distro | Override default digest recipients | Comma-separated emails |
| `RFP_DIGEST_TEST_RECIPIENT` | No | No | Operator test inbox | Authorized test inbox | Target for deliver-test routes | Lowercased email |
| `RFP_DIGEST_TEST_SEND_AUTHORIZED` | No | No | `false` | `false` | Permits deliver-test send | Exact string `true` required to send |
| `RFP_DIGEST_TEST_GMAIL_AUTHORIZED` | No | No | `false` | `false` | Permits `POST /api/digest/deliver-test/gmail` (synthetic fixtures, test recipient only) | Requires `RFP_DIGEST_DELIVERY_ENABLED=false` |
| `RFP_ACCEPTANCE_MODE` | No | No | `true` on preview acceptance | `false` | Blocks canonical registry ID and production write/digest flags | Exact string `true` |
| `RFP_DIGEST_TRANSPORT` | No | No | `simulated` | `gmail` when authorized | Digest transport selection | `simulated` skips live Gmail |
| `RFP_DIGEST_DELIVERY_DRY_RUN` | No | No | `true` | Per operator | Dry-run delivery path | `true` selects dry-run mode |
| `NITRO_PRESET` | No | No | `vercel` | `vercel` | Nitro deploy target (non-Lovable builds) | Default `vercel` in `vite.config.ts` |
| `LOVABLE_NITRO_PRESET` | Lovable only | No | Set by Lovable | Set by Lovable | Pins Cloudflare output on Lovable | Do not set on Vercel |

\*At least one email must be present across `GOOGLE_ALLOWED_EMAILS` and `GOOGLE_ADDITIONAL_ALLOWED_EMAILS`.

## Session signing

Interactive session cookies are sealed using `GOOGLE_CLIENT_SECRET` (no separate session secret env var).

## Example file

See repository root `.env.example` (placeholders only).

## Lovable rollback compatibility

After this change ships, Lovable production must set `RFP_APPLICATION_ORIGIN=https://rfp-intelligence-lab.lovable.app` and keep `GOOGLE_REDIRECT_URI` aligned. Without it, `registryConfig()` fails closed with HTTP 503.