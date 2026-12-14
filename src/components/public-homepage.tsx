import { Radar, ShieldCheck, Search, Users } from "lucide-react";

const panel = "rounded-xl border border-slate-800 bg-slate-900 p-5";

export function PublicHomepage() {
  return (
    <div className="mt-6 grid gap-6">
      <div className={panel}>
        <p className="text-xs tracking-widest text-teal-300">RFP INTELLIGENCE LAB</p>
        <h2 className="mt-2 text-2xl font-semibold">Decision support for consulting opportunities</h2>
        <p className="mt-3 text-sm text-slate-300">
          RFP Intelligence Lab, operated by Helping People Help, helps an authorized team discover public procurements,
          qualify opportunities against documented criteria, verify issuer sources, and prioritize pursuit decisions using
          a canonical registry—not cached marketing data on this page.
        </p>
        <ul className="mt-4 grid gap-3 text-sm text-slate-300 sm:grid-cols-2">
          <li className="flex gap-2">
            <Search className="mt-0.5 size-4 shrink-0 text-teal-300" aria-hidden />
            RFP discovery and qualification against stored scoring models
          </li>
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-300" aria-hidden />
            Opportunity research, evidence tracking, and verification workflows
          </li>
          <li className="flex gap-2">
            <Radar className="mt-0.5 size-4 shrink-0 text-teal-300" aria-hidden />
            Consulting opportunity prioritization and deadline review
          </li>
          <li className="flex gap-2">
            <Users className="mt-0.5 size-4 shrink-0 text-teal-300" aria-hidden />
            Internal collaboration, digest review, and explicit human decisions
          </li>
        </ul>
        <p className="mt-4 text-sm text-slate-400">
          Registry data, Google Sheets writeback, and Gmail digest delivery are available only to explicitly authorized
          Google accounts after sign-in. Independent verification of every issuer deadline and requirement remains
          mandatory.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <a href="/privacy" className="text-sm text-teal-300 underline">
            Privacy Policy
          </a>
          <a href="/terms" className="text-sm text-teal-300 underline">
            Terms of Use
          </a>
        </div>
      </div>
    </div>
  );
}