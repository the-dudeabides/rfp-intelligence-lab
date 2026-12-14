import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/legal-page-shell";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy | RFP Intelligence Lab" },
      { name: "description", content: "How RFP Intelligence Lab handles Google account data, registry information, and hosting." },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPageShell title="Privacy Policy">
      <p>Last updated: December 14, 2025. This policy describes how the RFP Intelligence Lab application (&quot;the application&quot;) operates today.</p>

      <h2>What the application is</h2>
      <p>
        The application is an internal decision-support tool for reviewing public procurement opportunities. It is not a
        public data broker and does not expose the opportunity registry to visitors who are not signed in with an authorized
        Google account.
      </p>

      <h2>Google account sign-in</h2>
      <p>
        Interactive users sign in with Google OAuth 2.0 using the configured OAuth client. The application requests OpenID
        Connect identity (email) and Google Sheets access scopes appropriate to the deployment&apos;s writeback setting.
        OAuth tokens and encrypted session cookies are used only to authenticate authorized users and access the registry on
        their behalf during an active session.
      </p>

      <h2>Google Sheets data</h2>
      <p>
        The canonical opportunity registry is stored in a Google Spreadsheet identified by configuration. Machine automation
        may use a separate offline refresh token with edit access for coordinated ingestion. Human-facing sessions read
        registry tabs (opportunities, qualification, evidence, activity, and related auxiliary sheets) server-side; registry
        contents are not embedded in public pages.
      </p>

      <h2>Gmail and digest delivery</h2>
      <p>
        When explicitly enabled in server configuration, the application can send daily digest emails through the Gmail API
        using Google credentials authorized for sending. Digest messages include links back to the configured application
        origin. Digest delivery can be disabled entirely; disabled deployments do not send email.
      </p>

      <h2>OAuth credentials and secrets</h2>
      <p>
        Google OAuth client secrets, coordinator bearer secrets, Supabase service credentials, and machine refresh tokens
        are stored as hosting environment secrets. They are read only on the server and are not included in browser
        JavaScript bundles.
      </p>

      <h2>Database processing</h2>
      <p>
        Transactional writer coordination and digest delivery authority may use a Supabase Postgres project (hosted by
        Supabase) when writer authority mode is set to Supabase. This stores coordination state and delivery lifecycle
        metadata—not a replacement for the Google Sheets canonical registry.
      </p>

      <h2>Hosting</h2>
      <p>
        The application may be served from Lovable-managed infrastructure and/or Vercel (Vercel Pro). Request handling,
        server-side rendering, and API routes execute in the configured hosting runtime. Application logs may include error
        diagnostics without intentionally logging OAuth tokens.
      </p>

      <h2>Access restrictions</h2>
      <p>
        Only Google accounts listed in server configuration (<code>GOOGLE_ALLOWED_EMAILS</code> and{" "}
        <code>GOOGLE_ADDITIONAL_ALLOWED_EMAILS</code>) may complete sign-in. API routes enforce origin checks against the
        explicitly configured application origin (<code>RFP_APPLICATION_ORIGIN</code>).
      </p>

      <h2>Data retention and deletion</h2>
      <p>
        Opportunity records, activity history, and auxiliary coordination rows live in the Google Spreadsheet until removed
        through normal registry processes. Writer authority and digest delivery tables in Supabase retain coordination
        metadata according to that database&apos;s configuration.
      </p>
      <p className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-amber-100">
        <strong>Unresolved — requires operator approval:</strong> formal organizational data retention periods, data
        processing agreements, and a documented end-user data deletion procedure beyond spreadsheet and Supabase administrative
        access.
      </p>

      <h2>Revoking Google access</h2>
      <p>
        Users can revoke the application&apos;s access to their Google account from{" "}
        <a href="https://myaccount.google.com/permissions" rel="noopener noreferrer" target="_blank">
          Google Account permissions
        </a>
        . Server-stored machine refresh tokens must be rotated or removed in hosting secrets to revoke automation access.
      </p>

      <h2>Google API Services User Data Policy</h2>
      <p>
        The application&apos;s use of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer" target="_blank">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements: Google user data is used only to provide the sign-in, registry access,
        optional writeback, and optional digest features described here; it is not sold or used for unrelated advertising.
      </p>

      <h2>Contact</h2>
      <p>
        For access questions, security concerns, or privacy requests, contact the application operator through your
        existing Helping People Help internal channel.
      </p>
      <p className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-amber-100">
        <strong>Unresolved — requires operator approval:</strong> publish a dedicated privacy contact email address for
        Google OAuth verification and public policy pages.
      </p>
    </LegalPageShell>
  );
}