# RFP Lab: manual opportunity sharing

Share is a two-way, user-initiated action. The authenticated and allowlisted Josh account shares only to Darian, and Darian only to Josh. Other signed-in accounts cannot use the endpoint; no recipient address can be supplied by the browser.

- Share appears on review cards, advanced table rows, and expanded list records when configured.
- A server-generated email preview shows the actual transport mailbox, recipient, sender attribution, opportunity summary, recorded deadline, budget, stored fit, source, and direct authenticated explore link. Adding a note invalidates the previous preview.
- Approve & send is the only action that dispatches. The sealed approval binds the authenticated user, canonical opportunity, note, rendered letter hash, and expiration.
- Recipient and opportunity data come from the existing allowlist and canonical Sheets read with the interactive user's Google session. The already configured dedicated Gmail mail grant is the transport, not the interactive session or registry refresh grant. Darian's shares are visibly attributed to Darian, via the Lab's existing configured mailbox.
- Durable mail-attempt RPCs use unique manual-share slots, recipient, opportunity ID, actor in worker_owner, provider ID and a payload hash. The same approval cannot dispatch twice, and uncertain delivery is quarantined. No changes to Opportunities, Activity, the discovery writer, or scheduled digest plan.
- No migration, new dependencies or daily digest flag changes are required. Sharing is restricted to the configured production application origin and known production authority, and only enabled if both participants are already allowlisted and the independent mail grant is present.
- Production UAT: Josh and Darian sign in independently, preview one opportunity, check direction, cancel, add a note and regenerate preview, then explicitly approve one email each if desired. Verify the received email and authenticated explore URL. Do not send a live test from an automated run.

Deployment acceptance: synthetic authorization, rendering, preview/approval, replay, ambiguous delivery, and cancel tests pass; production smoke-test via authorized authenticated account. No automatic live email is part of CI.
