<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Merge the primary and optional additional Google email allowlists only inside the server gateway, normalizing whitespace and case; this permits additive access configuration without replacing existing secrets.
- Validate email deep links in the root content route and resolve exact canonical IDs only after registry access; GET and root-route hydration never submit decisions. Legacy/digest links require explicit in-Lab confirmation. For new manually shared emails only, Josh authorized SHARE-07: an encrypted, recipient/version/decision-run-bound link plus a verified top-level user-activated browser navigation may issue a short-lived session-bound grant; the visible dedicated bridge submits that grant to a same-origin POST, which uses the existing guarded decision API. Unauthenticated, prefetched, unverified, expired, stale, cross-origin and mismatched-session requests remain read-only. No mutation solely on GET, OAuth callback or root hydration.
- OAuth digest returns accept only validated root-relative digest URLs and are bound inside the existing encrypted flow cookie; callbacks revalidate that sealed target and never use a callback query redirect, preventing open redirects.
