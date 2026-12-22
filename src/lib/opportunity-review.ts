import type { Opportunity } from "./registry-model";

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

// Format only recognized local date/time strings. Preserve the issuer's zone and unknown formats.
export function displayReviewDeadline(raw: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2})\s+(ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT))?$/i.exec(raw.trim());
  if (!m) return raw || "Unknown";
  const [,year,month,day,hour,minute,zone]=m;
  if (!year || !month || !day) return raw;
  const date=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)));
  if (date.getUTCFullYear()!==Number(year)||date.getUTCMonth()+1!==Number(month)||date.getUTCDate()!==Number(day)) return raw;
  const label=Number(month)+"/"+Number(day)+"/"+year.slice(-2);
  if (!hour || !minute || !zone) return label;
  const h=Number(hour), min=Number(minute);
  if(h>23||min>59)return raw;
  return label+" "+(h%12||12)+":"+minute+" "+(h<12?"AM":"PM")+" "+zone.toUpperCase();
}

// Extract a short excerpt from the recorded scope without adding claims.
export function scopeSynopsis(scope: string): string {
  const clean=scope.replace(/\s+/g," ").trim();
  if(!clean)return "No scope recorded.";
  const sentences=clean.split(/(?<=[.!?])\s+/);
  const excerpt=(sentences?.slice(0,2).join(" ").trim()||clean);
  if(excerpt.length<=360)return excerpt+(excerpt.length<clean.length&&!/[.!?]$/.test(excerpt)?"…":"");
  const cut=excerpt.lastIndexOf(" ",357);
  return excerpt.slice(0,cut>200?cut:357).trimEnd()+"…";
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
