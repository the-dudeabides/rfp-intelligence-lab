import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Activity, CalendarDays, Database, LayoutDashboard, Radar, Search, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "RFP Intelligence Lab | Command center" }, { name: "description", content: "Independent procurement intelligence workspace" }] }),
  component: Index,
});

const sections = [
  { name: "Overview", icon: LayoutDashboard, description: "Pipeline composition and verified contract ceilings." },
  { name: "Opportunities", icon: Search, description: "Explore procurement notices, evidence and eligibility." },
  { name: "Deadlines", icon: CalendarDays, description: "Review submissions, questions and mandatory meetings." },
  { name: "Qualification", icon: ShieldCheck, description: "Evaluate evidence, mandatory gates and score ranges." },
  { name: "Sources", icon: Database, description: "Inspect source coverage and discovery history." },
] as const;

function Index() {
  const [active, setActive] = useState<(typeof sections)[number]["name"]>("Overview");
  const section = sections.find((item) => item.name === active) ?? sections[0];
  return (
    <div className="min-h-[80vh] rounded-xl bg-slate-950 text-slate-100">
      <div className="grid min-h-[80vh] lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="border-b border-slate-800 p-4 lg:border-r lg:border-b-0">
          <div className="mb-6 flex items-center gap-3 px-2">
            <Radar className="size-8 text-teal-300" aria-hidden="true" />
            <div><p className="font-semibold">Intelligence Lab</p><p className="text-xs text-slate-400">Procurement workspace</p></div>
          </div>
          <nav aria-label="Workspace" className="flex flex-wrap gap-1 lg:flex-col">
            {sections.map(({ name, icon: Icon }) => (
              <button key={name} type="button" aria-pressed={active === name} onClick={() => setActive(name)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-teal-300 ${active === name ? "bg-teal-950 text-teal-200" : "text-slate-300 hover:bg-slate-800"}`}>
                <Icon className="size-4" aria-hidden="true" />{name}
              </button>
            ))}
          </nav>
        </aside>
        <section className="min-w-0 p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-medium uppercase tracking-widest text-teal-300">RFP Intelligence</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{active}</h1><p className="mt-2 text-sm text-slate-400">{section.description}</p></div>
            <span className="rounded-full border border-amber-800 px-3 py-1 text-xs text-amber-200">Registry not connected</span>
          </div>
          {active === "Overview" && <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {["Canonical records", "Research candidates", "Published ceilings", "Upcoming deadlines"].map((label) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-5"><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-3xl font-semibold">Unavailable</p><p className="mt-2 text-xs text-slate-400">Awaiting authenticated registry</p></div>
            ))}
          </div>}
          <div role="status" className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
            <Activity className="mb-3 size-6 text-teal-300" aria-hidden="true" />
            <h2 className="text-lg font-semibold">Registry integration pending</h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">This workspace does not contain sample or cached procurement data. Actual records will appear only after secure read access to the canonical registry is configured and validated.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
