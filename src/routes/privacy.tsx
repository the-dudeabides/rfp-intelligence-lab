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
      <p>
        Last updated: December 14, 2026. This policy describes how RFP Intelligence Lab (&quot;the application&quot;),
        operated by Helping People Help, handles information when you use the service.
      </p>

      <h2>Application operator</h2>
      <p>
        Helping People Help operates the application and is responsible for the processing practices described in this
        policy.
      </p>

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

      <h2>Data retention</h2>
      <p>
        Opportunity records, activity history, and related registry content remain in the Google Spreadsheet until removed
        through normal registry workflows or administrative spreadsheet changes. Writer authority and digest delivery tables
        in Supabase, when enabled, store coordination and delivery metadata for as long as those rows support active
        processing; they are not purged on a fixed calendar schedule unless administrators remove or reset that data.
      </p>
      <p>
        Encrypted session cookies end when sessions expire or cookies are cleared. Hosting and database providers may retain
        backups or operational logs according to their own settings; application logs are intended for error diagnostics and
        are not designed to store OAuth tokens or full registry exports.
      </p>

      <h2>Data access and deletion requests</h2>
      <p>
        Signed-in authorized users can review registry content available through the workspace during an active session. To
        request access to personal information the operator holds about you outside routine in-app views, or to request
        deletion of operator-held data associated with your use of the application, email{" "}
        <a href="mailto:josh.hirsch@gmail.com">josh.hirsch@gmail.com</a> from the Google account in question (or otherwise
        identify that account) and describe your request. The operator will respond using reasonable efforts. Some information
        may remain where deletion would break shared registry integrity, interfere with security or abuse investigation, or
        where a copy already exists in spreadsheet history, provider backups, or logs the operator does not fully control.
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
        For access questions, security concerns, or privacy requests, contact Helping People Help at{" "}
        <a href="mailto:josh.hirsch@gmail.com">josh.hirsch@gmail.com</a>.
      </p>
    </LegalPageShell>
  );
}