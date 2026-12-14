# INFRA-01F — Domain and OAuth readiness

> Candidate production domain: `rfp.helpingpeoplehelp.com` (not provisioned in this sprint). Vercel deployment URLs must work for acceptance.

## DNS (custom domain — when approved)

| Type | Host | Value |
| --- | --- | --- |
| `CNAME` or `A` | `rfp` (or apex per registrar) | Vercel DNS target from Project → Domains |

Configure the domain in **Vercel → Project `rfp-intelligence-lab` → Settings → Domains**. Enable automatic HTTPS.

## Google Search Console

Verify domain or URL-prefix ownership for the public homepage and policy URLs before OAuth verification submission.

## Google Cloud OAuth client (keep existing Lovable URIs until cutover)

| Setting | Value |
| --- | --- |
| Authorized JavaScript origins | `https://{RFP_APPLICATION_ORIGIN}` (no path) per environment |
| Authorized redirect URIs | `https://{origin}/api/auth/google/callback` for each deployment; **retain** `https://rfp-intelligence-lab.lovable.app/api/auth/google/callback` during migration |
| Public homepage | `https://{origin}/` |
| Privacy policy | `https://{origin}/privacy` |
| Terms of use | `https://{origin}/terms` |

OAuth callback route path is fixed: `/api/auth/google/callback`.

## OAuth branding / verification (official checklist)

1. Configure consent screen with accurate app name **RFP Intelligence Lab**, user support email, and developer contact (operator-approved).
2. Publish privacy policy and terms URLs (routes implemented in this sprint).
3. Declare restricted scopes in use: Google Sheets (readonly and/or spreadsheets), Gmail send (only if digest delivery enabled), OpenID `email`.
4. Submit for verification if the project uses sensitive/restricted scopes in production.
5. Keep test users / allowlist aligned with `GOOGLE_ALLOWED_EMAILS` during testing.

References: [Google OAuth verification](https://support.google.com/cloud/answer/9110914), [API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy).

## Application links

Digest and email deep links derive from `RFP_APPLICATION_ORIGIN` via `GOOGLE_REDIRECT_URI` validation (`src/lib/registry-config.server.ts`, `src/lib/digest-email-html.server.ts`). Do not hardcode Lovable URLs in new configuration.

## Discovery automation

External scheduler (ChatGPT automation `6b19b0b42e148191a99ca8fac93afd3c`) must target the **coordinator endpoint on the active production origin** only after cutover. Update intake URL and bearer secret together; never run two writers against one registry.