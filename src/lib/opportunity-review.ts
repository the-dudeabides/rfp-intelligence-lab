import { budgetFacts, comparableCeiling } from "./budget-facts";
import { displayEngagementScope } from "./european-engagement";
import { structuredScope, type ScopeDetail } from "./scope-presentation";
export { scopeDetailNotice } from "./scope-presentation";
import { safeUrl, evidenceFor, type Opportunity, type Registry } from "./registry-model";
import { deadlineInstant, deadlineParts } from "./deadline";
import { validTimeframeReport } from "./timeframe-report";
import { recommendStaffing, type StaffingBudget } from "./staffing-recommendations";

export type BudgetReport = { amount: number; note: string };
const prefix = "Budget report:";

export function validBudgetReport(value: unknown): value is BudgetReport {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return Object.keys(v).length === 2 && typeof v["amount"] === "number" &&
    Number.isFinite(v["amount"]) && v["amount"] >= 0 && v["amount"] <= 1e12 &&
    typeof v["note"] === "string" && v["note"].trim().length > 0 && v["note"].length <= 300;
}
export function budgetEvent(report: BudgetReport): string {
  if (!validBudgetReport(report)) throw Error("Invalid budget report");
  return prefix + JSON.stringify({amount: report.amount, note: report.note.trim()});
}
export function parseBudgetEvent(event: unknown): BudgetReport | null {
  if (typeof event !== "string" || !event.startsWith(prefix)) return null;
  try {
    const value: unknown = JSON.parse(event.slice(prefix.length));
    return validBudgetReport(value) ? value : null;
  } catch { return null; }
}
export function latestBudgetReport(activity: unknown[][], id: string): {report: BudgetReport; run: string} | null {
  let result: {report: BudgetReport; run: string} | null = null;
  for (const row of activity.slice(1)) {
    const report = parseBudgetEvent(row[2]);
    if (row[0] === id && report && typeof row[3] === "string" && row[3].startsWith("BUDGET-"))
      result = {report, run: row[3]};
  }
  return result;
}

export function awaitingDecision(o: Opportunity): boolean {
  return !o.decision || o.decision === "Restore";
}

export function scopeSynopsis(scope:string):string {
  const display=displayEngagementScope(scope);
  const clean=(structuredScope(display)?.overview??display).replace(/\s+/g," ").trim();
  if(!clean)return "No scope recorded.";
  const excerpt=clean.split(/(?<=[.!?])\s+/).slice(0,2).join(" ").trim();
  return excerpt.length<=360?excerpt:excerpt.slice(0,357).trimEnd()+"…";
}

// Convert only unambiguous recorded instants. Preserve dates and unknown values.
export function displayReviewDeadline(raw: string): string {
  const instant = deadlineInstant(raw);
  if (instant !== null) {
    const date = new Date(instant);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles", year: "2-digit", month: "numeric", day: "numeric",
      hour: "numeric", minute: "2-digit", hour12: true,
    }).formatToParts(date);
    const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
    return part("month")+"/"+part("day")+"/"+part("year")+" "+part("hour")+":"+part("minute")+" "+part("dayPeriod")+" PT";
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  return m && deadlineParts(raw) ? Number(m[2])+"/"+Number(m[3])+"/"+m[1]!.slice(-2)+" (time unverified)" : raw || "Unknown";
}
export function compactBudget(n: number): string {
  if (n >= 1000000) return "$"+Number((n/1000000).toFixed(2))+"M";
  if (n >= 1000) return "$"+Number((n/1000).toFixed(1))+"K";
  return "$"+Math.round(n).toLocaleString("en-US");
}


// Source-supported summaries for the two reviewed solicitations. Other records retain
// their recorded scope and explicitly identify the need for further research.
export function scopeDetail(o: Opportunity): ScopeDetail {
  if(o.scopeEnrichment)return o.scopeEnrichment;
  const structured=structuredScope(displayEngagementScope(o.scope));
  if(structured)return structured;
  if (o.id==="RFP-ALPHARETTA-27-104" && /\bAI\b|artificial intelligence/i.test(o.scope)) return {
    overview: "Alpharetta seeks a consulting partner to assess AI use across city government and develop a two-year roadmap. The work should identify practical opportunities to improve operations, workforce effectiveness, decision support and citizen engagement. The partner will engage city leadership, departments and IT to shape the assessment. The roadmap should address responsible adoption, including governance, security, data management and public trust.",
    components: ["Assess citywide AI opportunities and current readiness.", "Engage elected officials, leadership, operational departments and IT.", "Develop an actionable two-year roadmap.", "Address governance, security, data management and public trust."],
    source: "https://pur.doas.ga.gov/gpr/eventDetails?eSourceNumber=PE-66085-NONST-2027-000000101&sourceSystemType=gpr20"
  };
  if (o.id==="RFP-CHARLOTTEWORKS-202611-AINAV" && /navigator/i.test(o.scope)) return {
    overview: "Charlotte Works and CELC seek a partner to build and operate an AI-enabled workforce navigator. The first release focuses on job seekers and helps them find relevant services and career steps. The solution should use existing regional data and partner resources to support tailored referrals. Its architecture should support future audiences while protecting privacy and keeping the service maintainable.",
    components: ["Validate user needs and design the first release with partners.", "Build conversational guidance and tailored resource referrals.", "Integrate regional workforce data and maintain resource information.", "Provide hosting, support, privacy controls and outcome analytics."],
    source: "https://www.charlotteworks.com/wp-content/uploads/2026/11/Request-for-Proposals-%E2%80%94-AI-Enabled-Workforce-Ecosystem-Navigator.pdf"
  };
  if (o.id==="RFP-LAWYERING-202611-STRATEGY" && /strategic|planning/i.test(o.scope)) return {
    overview: "The Lawyering Project seeks a strategic planning partner to guide development of its next five-year plan. The consultant will design and facilitate a process that engages the board, staff and external stakeholders, including clients, partners and funders. The work includes assessing current programs and organizational operations, with periodic feedback from the executive team. The consultant will synthesize findings into the plan and help the executive team define progress measures.",
    components: ["Design the planning process and stakeholder engagement approach.", "Facilitate meetings and collect input from internal and external stakeholders.", "Assess program impact and operational strengths and weaknesses.", "Develop the five-year plan and progress metrics with the executive team."],
    source: "https://jobs.workable.com/view/4EGyyNK78kLEeZpKu6FZYe/remote-strategic-planning-consultant-%28request-for-proposals%29-in-united-states-at-the-lawyering-project"
  };
  if(o.id==="RFP-ACCESSLIVING-AI-INDEPENDENCE-PILOT")return {
    overview:"Access Living seeks a consultant to assess community needs and design an AI independence pilot for disabled participants. The assessment will inform a selection of accessible tools and a practical training curriculum. The consultant will support group sessions and individual coaching alongside Access Living staff. The engagement concludes with an evaluation, recommendations for sustainability, and a reusable toolkit.",
    components:["Conduct an accessible needs assessment with participants and staff.","Evaluate AI tools for accessibility, privacy, learning needs and cost.","Develop accessible lessons and support group and individual training.","Evaluate outcomes and deliver recommendations and a reusable toolkit."],
    source:"https://www.accessliving.org/get-involved/job-openings/request-for-proposals-ai-for-independence-pilot-program-consultant/"
  };
  if(o.id==="RFP-CFO-2026-DIGITALADVOCACY")return {
    overview:"The Center for Organizing seeks a technical discovery partner for a proposed digital advocacy platform. The work will assess the intended users and evaluate existing tools and integration options. The consultant will examine feasibility for collecting submissions, identifying decision-makers and managing information. The final recommendations should define an MVP, estimated costs and a phased roadmap.",
    components:["Assess user needs and essential platform requirements.","Compare existing civic technology and development options.","Evaluate accessibility, privacy, security and consent.","Recommend an MVP, cost estimates and a phased roadmap."],
    source:"https://upcdn.io/kW15bXk/raw/RFPs/001j4000000i7FXAAY-1794515031684.pdf"
  };
  const displayScope=displayEngagementScope(o.scope);
  const clean=displayScope.replace(/\s+/g," ").trim();
  const components=displayScope.split(/[;\n]+/).map(s=>s.trim()).filter(Boolean);
  return {overview: clean || "Scope has not been recorded.", components: components.length>1?components:[],};
}

export type ManualNote = { text: string };
export function validManualNote(v: unknown): v is ManualNote {
  return !!v && typeof v==="object" && Object.keys(v).length===1 &&
    typeof (v as ManualNote).text==="string" && (v as ManualNote).text.trim().length>0 && (v as ManualNote).text.length<=1500;
}
export function noteEvent(note: ManualNote): string {
  if (!validManualNote(note)) throw Error("Invalid note");
  return "NOTE:"+JSON.stringify({text:note.text.trim()});
}
export function latestManualNote(activity: unknown[][], id: string): {note:ManualNote;run:string}|null {
  let found: {note:ManualNote;run:string}|null=null;
  for (const row of activity.slice(1)) {
    if(row[0]!==id || typeof row[2]!=="string" || !row[2].startsWith("NOTE:") || typeof row[3]!=="string" || !row[3].startsWith("NOTE-")) continue;
    try {const note:unknown=JSON.parse(row[2].slice(5)); if(validManualNote(note))found={note,run:row[3]};} catch { /* Ignore invalid historical notes. */ }
  }
  return found;
}
// Shared presentation rules for the overview and registry views.
export function reviewDisposition(o: Opportunity): "Active opportunities" | "Awaiting your decision" | "Other" {
  if (["Archive", "Decline"].includes(o.decision ?? "")) return "Other";
  if (["Pursue", "Shortlist"].includes(o.decision ?? "") ||
      (!o.decision && ["Pursuing", "Shortlisted"].includes(o.state))) return "Active opportunities";
  return awaitingDecision(o) ? "Awaiting your decision" : "Other";
}
// Source figures are immutable evidence, separate from the working budget.

// Legacy timeframe backfills used NOTE events with an exact source-bound marker
// pair. Such evidence is not a user-facing note. Preserve it verbatim in history
// (and for timeframe derivation); do not discard mixed or ordinary note content.
export function visibleManualNote(o:Opportunity,data:Registry) {
  const sources=new Set([safeUrl(o.url),...evidenceFor(data,o.id).map(e=>e.url)].filter(Boolean));
  const evidenceOnly=(row:unknown[])=>{
    if(row[0]!==o.id||typeof row[2]!=="string"||!row[2].startsWith("NOTE:"))return false;
    try {
      const value:unknown=JSON.parse(row[2].slice(5));
      if(!validManualNote(value))return false;
      const lines=value.text.trim().split(/\r?\n/).filter(l=>l.trim());
      const structured=lines.length===1&&lines[0]?.match(/^Timeframe evidence: (.+)$/);
      if(structured){
        const report:unknown=JSON.parse(structured[1]!);
        return validTimeframeReport(report)&&["published","estimated","not_specified","unknown"].includes(report.status)&&Boolean(report.evidence.trim()&&sources.has(safeUrl(report.sourceUrl)));
      }
      const period=lines[0]?.match(/^Period of performance: (.{1,200})$/);
      const source=lines[1]?.match(/^Period source: (\S+)$/);
      const url=source?.[1]&&safeUrl(source[1]);
      return Boolean(period?.[1]?.trim()&&url&&sources.has(url)&&(lines.length===2||lines.length===3&&lines[2]?.startsWith("Source: ")));
    } catch { return false; }
  };
  return latestManualNote(data.activity.filter((row,index)=>index===0||!evidenceOnly(row)),o.id);
}
export function sourceBudgetDisplay(o: Opportunity): string {
  const f=budgetFacts(o);
  if(o.id==="RFP-SHASTA-27-12"&&f.kind==="ceiling")return compactBudget(f.amount)+" (annual ceiling recorded, issuer unverified)";
  if(f.kind==="range")return compactBudget(f.low)+"–"+compactBudget(f.high)+" (published range)";
  if(f.kind==="ceiling")return compactBudget(f.amount)+" (published"+(f.qualified?", qualified":"")+")";
  if(f.kind==="published")return compactBudget(f.amount)+" (published)";
  if(o.budget!==null)return compactBudget(o.budget)+" (basis unverified)";
  if(o.scopeEnrichment?.budgetEvidence?.label)return o.scopeEnrichment.budgetEvidence.label;
  // Intake can retain native amounts or unverified-currency issuer quotations in
  // Budget basis without filling Published USD. Display the qualified recorded
  // wording, never interpret it as a comparable USD budget or staffing amount.
  const recorded=/^(?:not published in USD;\s*|unknown USD;\s*)([^\r\n]+)$/i.exec(o.basis.trim())?.[1];
  if(recorded&&/\d/.test(recorded)&&(
    /^not published in USD;/i.test(o.basis.trim())||
    /^issuer-posted listing indicates\b/i.test(recorded)
  ))return "Recorded source basis (not comparable USD): "+recorded;
  return "Unknown";
}
// Activity is append-only and scoped by canonical ID, so a manual report
// survives decisions, restores, automatic ingestion and source-version updates.
export function budgetDisplay(o: Opportunity, activity: unknown[][]): string {
  const report=latestBudgetReport(activity,o.id);
  return report?compactBudget(report.report.amount)+" (reported)":sourceBudgetDisplay(o);
}
export function workingBudgetSortValue(o: Opportunity, activity: unknown[][]): number {
  return latestBudgetReport(activity,o.id)?.report.amount ?? o.budget ?? -1;
}
export function publishedCeiling(o: Opportunity): number {
  return comparableCeiling(o)??0;
}
export function reviewDeadlineDay(raw: string): string {
  const instant = deadlineInstant(raw);
  if (instant !== null) {
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(instant);
    const p = (type: string) => parts.find(x => x.type === type)!.value;
    return p("year") + "-" + p("month") + "-" + p("day");
  }
  return deadlineParts(raw)?.day ?? (/^rolling\b/i.test(raw.trim()) ? "Rolling" : "Unknown");
}

// Latest manual working budget overrides source figures. A range uses its
// lower bound; qualified annual/optional limits are not extrapolated.
export function staffingBudget(o:Opportunity,activity:unknown[][]):StaffingBudget {
 const manual=latestBudgetReport(activity,o.id);
 if(manual)return {amount:manual.report.amount,basis:"reported"};
 const facts=budgetFacts(o);
 if(facts.kind==="range")return {amount:facts.low,basis:"range"};
 if(facts.kind==="published")return {amount:facts.amount,basis:"published"};
 if(facts.kind==="ceiling")return {amount:facts.amount,basis:facts.qualified||/optional|conditional|no guaranteed/i.test(o.basis)?"qualified":"published"};
 return {amount:null,basis:"unknown"};
}
export function reviewStaffing(o:Opportunity,activity:unknown[][]){
 // Phase 3 overlays are display enrichment, not a new staffing policy.
 const {scopeEnrichment: _displayOnly,...recorded}=o;
 const detail=scopeDetail(recorded);
 const scope=detail.source?[o.scope,detail.overview,...detail.components].join("; "):o.scope;
 return recommendStaffing(scope,staffingBudget(o,activity));
}
