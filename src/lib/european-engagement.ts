import type { Opportunity } from "./registry-model";

// Explicit source/research annotations only. Do not infer presence requirements
// from currency, timezone, an issuer name, or a generic mention of Europe.
const scopeFlag = /\[\s*EUROPE\s+DELIVERY(?:\s*\/\s*PRESENCE\s+CHECK|\s*:\s*[^\]\r\n]+)\s*\]/gi;
const notesFlag = /(?:^|\n|[.!?]\s+)\s*(?:Geography flag:\s*European engagement\b|EUROPE\s+DELIVERY(?:\s*\/\s*PRESENCE\s+CHECK)?\s*:|Europe-based procurement\s*:)/i;

// Older audited Research records predate the geography marker. Their existing
// canonical notes document respectively Hague meetings, a Brussels-based
// organization requirement, and European public governance procurement.
const auditedLegacyIds = new Set([
 "RFP-NIMD-PROGRAMME-MEL-2027",
 "RFP-EIT-UM-AI-MOBILITY-COMPETITIVENESS-STUDY",
 "RFP-COE-12281-MULTILEVEL-GOVERNANCE",
]);

export function isEuropeanEngagement(o: Pick<Opportunity,"id"|"scope"|"notes">): boolean {
 return auditedLegacyIds.has(o.id) || Boolean(o.scope.match(scopeFlag)) || notesFlag.test(o.notes);
}

/** Display transformation only: never change the signed canonical scope. */
export function displayEngagementScope(scope:string):string {
 return scope.match(scopeFlag) ? scope.replace(scopeFlag,"").replace(/[ \t]+(?=[.,;!?])/g,"").replace(/ {2,}/g," ").trim() : scope;
}
