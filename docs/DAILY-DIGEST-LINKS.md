# Daily digest dashboard URL contract

Production: `https://rfp-intelligence-lab.lovable.app/?opportunityId=<encoded canonical ID>&emailAction=shortlist|decline|explore`

Build with `URLSearchParams` (or encode the ID once with `encodeURIComponent`). Use the exact, case-sensitive canonical ID, not an issuer, row number or display title. Both parameters are required for a digest link. Values must be strings; unsupported actions and unknown IDs fail closed. Other query keys cannot trigger writes.

| Email button | emailAction | App behavior |
| --- | --- | --- |
| Interested | shortlist | Opens exact details and offers Confirm Shortlist |
| Don't Pursue | decline | Opens exact details and offers Confirm Decline |
| Explore | explore | Opens exact details; no decision |

GET, SSR, hydration, reload, scanners and previews never submit a decision. An authorized user must explicitly confirm. Confirmation uses the existing same-origin POST `/api/registry/decision`, a new request ID and the currently loaded expected version; the server retains authorization, writer mode, integrity, version, append-only audit and exact readback guards. Failures are not automatically retried. Refresh/reopen before another attempt. Successful decisions are followed by a fresh registry GET.

When signed out, Sign in with Google preserves the validated digest link. The sign-in endpoint accepts `returnTo` only as a root-relative `/?opportunityId=...&emailAction=...` URL (maximum 512 characters, exactly those two unique parameters). External/absolute/protocol-relative URLs, other paths, fragments, malformed values, extra or duplicate parameters and unsupported actions fall back to `/`. The server seals the validated target in the existing encrypted, expiring OAuth flow cookie with state and verifier; callback query parameters cannot override it. After successful authorized sign-in, the callback restores that target, without any decision submission. Sheet access and write consent remain prerequisites for decisions. Read-only or integrity-failed sessions cannot confirm.

Non-archived records open in the existing Opportunities view with an ephemeral exact-ID filter. Archived records open in the existing Archive page, with no email decision prompt; they are never reintroduced into Opportunities. Navigation or Show all records clears the temporary filter. No stored views, local storage or canonical changes occur from links.

## Workstream B handoff (requirements only; not implemented here)

- Send only records newly inserted by the existing discovery run and exactly read back from the canonical registry; do not email candidates or unconfirmed inserts.
- Send one daily digest after the existing 7 a.m. discovery run. Reuse its schedule; do not create a duplicate schedule. Keep its existing configured time zone.
- Include official RFP link, dashboard link, issuer/title/scope, deadline with published time zone, published budget only (unknown stays unknown), and verified key requirements. Do not substitute supplier estimates for issuer budgets.
- Recipients: Josh at his previously supplied address and Darian at `darian@helpingpeoplehelp.com`. Josh's address must be taken from the authorized existing configuration; it was not available in this sprint's supplied context and must not be guessed.
- Email buttons use the contract above. Email generation, delivery, recipient configuration and scheduling are outside this app-side sprint.