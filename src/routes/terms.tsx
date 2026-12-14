import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/legal-page-shell";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Use | RFP Intelligence Lab" },
      { name: "description", content: "Terms for authorized use of the RFP Intelligence Lab decision-support application." },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPageShell title="Terms of Use">
      <p>Last updated: December 14, 2025.</p>

      <h2>Authorized use</h2>
      <p>
        RFP Intelligence Lab is provided for internal decision support by explicitly authorized users. Access requires a
        Google account on the configured allowlist. Do not attempt to bypass authentication, origin checks, or writer safety
        controls.
      </p>

      <h2>Not issuer verification</h2>
      <p>
        Registry contents, qualification scores, and digest summaries are aids for prioritization. They do not replace
        independent review of official issuer postings, amendments, deadlines, and submission requirements. Users remain
        responsible for verifying all opportunity information before acting.
      </p>

      <h2>Registry changes</h2>
      <p>
        Writeback to the Google Sheets registry and automated ingestion are governed by server-side writer mode, coordinator
        secrets, and administrative pause settings. Human decisions submitted through the workspace require an authorized
        writable session when writeback is enabled.
      </p>

      <h2>Availability</h2>
      <p>
        The application may be unavailable during maintenance, hosting migration, or upstream API outages (Google or
        Supabase). Scheduled processing and digest delivery may be disabled independently of the web UI.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Use the application only for legitimate procurement intelligence work aligned with your authorization. Do not probe
        coordinator or discovery endpoints without valid machine credentials. Do not exfiltrate registry data to unauthorized
        parties.
      </p>

      <h2>Disclaimer</h2>
      <p>
        The application is provided as-is for internal operations. No warranty is made regarding completeness of opportunity
        data, delivery of email digests, or fitness for a particular procurement outcome.
      </p>
      <p className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-amber-100">
        <strong>Unresolved — requires operator approval:</strong> governing law, liability limitations, and whether these
        terms should name a specific legal entity as service provider.
      </p>
    </LegalPageShell>
  );
}