import type { Opportunity } from "./registry-model";
import { deadlineInstant, deadlineParts } from "./deadline";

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

// These are suggestions from recorded scope text, never assignments or verified qualifications.
export function suggestedReviewRoles(scope: string): string[] {
  const rules: [RegExp, string][] = [
    [/\b(ai|artificial intelligence|machine learning)\b/i, "AI strategy and governance lead"],
    [/\b(data|analytics|evaluation|research)\b/i, "Data and research specialist"],
    [/\b(organizational|workforce|training|learning)\b/i, "Organizational development and learning specialist"],
    [/\b(facilitation|stakeholder|community|engagement)\b/i, "Stakeholder engagement facilitator"],
    [/\b(software|systems|integration|technology|platform)\b/i, "Technology and integration lead"],
    [/\b(strategy|strategic|planning)\b/i, "Strategy and planning lead"],
  ];
  return ["Project lead", ...rules.filter(([pattern])=>pattern.test(scope)).map(([,role])=>role)];
}
export function awaitingDecision(o: Opportunity): boolean {
  return !o.decision || o.decision === "Restore";
}

export function scopeSynopsis(scope:string):string {
  const clean=scope.replace(/\s+/g," ").trim();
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

type ScopeDetail = { overview: string; components: string[]; source?: string };
// Source-supported summaries for the two reviewed solicitations. Other records retain
// their recorded scope and explicitly identify the need for further research.
export function scopeDetail(o: Opportunity): ScopeDetail {
  if (/alpharetta/i.test(o.issuer) && /\bAI\b|artificial intelligence/i.test(o.scope)) return {
    overview: "Alpharetta seeks a consulting partner to assess AI use across city government and develop a two-year roadmap. The work should identify practical opportunities to improve operations, workforce effectiveness, decision support and citizen engagement. The partner will engage city leadership, departments and IT to shape the assessment. The roadmap should address responsible adoption, including governance, security, data management and public trust.",
    components: ["Assess citywide AI opportunities and current readiness.", "Engage elected officials, leadership, operational departments and IT.", "Develop an actionable two-year roadmap.", "Address governance, security, data management and public trust."],
    source: "https://pur.doas.ga.gov/gpr/eventDetails?eSourceNumber=PE-66085-NONST-2027-000000101&sourceSystemType=gpr20"
  };
  if (/charlotte works|charlotte.*CELC/i.test(o.issuer) && /navigator/i.test(o.scope)) return {
    overview: "Charlotte Works and CELC seek a partner to build and operate an AI-enabled workforce navigator. The first release focuses on job seekers and helps them find relevant services and career steps. The solution should use existing regional data and partner resources to support tailored referrals. Its architecture should support future audiences while protecting privacy and keeping the service maintainable.",
    components: ["Validate user needs and design the first release with partners.", "Build conversational guidance and tailored resource referrals.", "Integrate regional workforce data and maintain resource information.", "Provide hosting, support, privacy controls and outcome analytics."],
    source: "https://www.charlotteworks.com/wp-content/uploads/2026/11/Request-for-Proposals-%E2%80%94-AI-Enabled-Workforce-Ecosystem-Navigator.pdf"
  };
  const clean=o.scope.replace(/\s+/g," ").trim();
  const components=o.scope.split(/[;\n]+/).map(s=>s.trim()).filter(Boolean);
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
const responsibilities: Record<string,string> = {
  "Project lead":"Coordinate delivery, schedule and client communication.",
  "AI strategy and governance lead":"Review AI strategy and governance requirements.",
  "Data and research specialist":"Plan evidence collection and analysis.",
  "Organizational development and learning specialist":"Assess organizational learning and change needs.",
  "Stakeholder engagement facilitator":"Plan stakeholder engagement and facilitation.",
  "Technology and integration lead":"Review technical requirements and integration needs.",
  "Strategy and planning lead":"Develop strategic planning activities and deliverables.",
};
export function suggestedResponsibility(role:string):string {
  return responsibilities[role]??"Confirm responsibilities against the RFP.";
}

