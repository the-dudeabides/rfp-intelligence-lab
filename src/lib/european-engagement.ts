import type { Opportunity } from "./registry-model";

// Read-only classification relative to HPH's US base. Explicit evidence-backed
// annotation for future records; recognize old flags and the exact historical
// IDs audited against their recorded solicitation/notes on 2026-12-26.
// This is NOT an eligibility or local-presence conclusion. Never infer from
// an issuer name, currency, timezone, generic global/Europe words or URL alone.
const scopeFlag = /\[\s*EUROPE\s+DELIVERY(?:\s*\/\s*PRESENCE\s+CHECK|\s*:\s*[^\]\r\n]+)\s*\]/gi;
const notesFlag = /(?:^|\n|[.!?]\s+)\s*(?:Geography flag:\s*(?:International engagement|European engagement)\b|EUROPE\s+DELIVERY(?:\s*\/\s*PRESENCE\s*CHECK)?\s*:|Europe-based procurement\s*:)/i;

// Historical opportunities, not a general keyword classifier. The audit
// covered non-US procurement/delivery and explicitly global engagements.
// Examples: UNESCO 324941 France; WHO 323204 Switzerland; Raising the
// Village multi-country rollout; Kazakhstan FAO; Toronto/Greenstone;
// IHRB migration corridors; MIM conference Rwanda; Burundi Tearfund.
// Retain all signed canonical rows, including archived and legacy flags.
const auditedInternationalIds = new Set([
 "RFP-UNICEF-RFPS-NYH-2026-503973",
 "RFP-HEIFER-20271204PD-COMPANY",
 "RFP-START-NETWORK-AI-HUMANITARIAN-ANALYSIS",
 "RFP-CARE-UK-AI-EXPERT-SUPPORT-2027",
 "RFP-NIMD-PROGRAMME-MEL-2027",
 "RFP-IRC-JR00006445-MMA-STRATEGY-EVALUATION",
 "RFP-UNOPS-324678-GPA-MEL",
 "RFP-EIT-UM-AI-MOBILITY-COMPETITIVENESS-STUDY",
 "RFP-TNLCF-C0193-AI-LEARNING-EVALUATION",
 "RFP-BRITISH-COUNCIL-UK1550-ALUMNI-HUBSPOT",
 "RFP-INNOVATION-SASKATCHEWAN-S-26-13-AI",
 "RFP-VAUGHAN-CHC-STRATEGIC-PLANNING",
 "RFP-NEXUS-UK-DATA-GOVERNANCE-2027",
 "RFP-SFA-RFP-018-2026-STRATEGY",
 "RFP-SFA-SHAREPOINT-DMS-MIGRATION",
 "RFP-COE-12281-MULTILEVEL-GOVERNANCE",
 "RFP-UNICEF-503983-MENTAL-HEALTH-DATA-EVIDENCE",
 "RFP-UNITAID-325319-PPH-EVALUATION",
 "RFP-EIT-UM-STRATEGIC-AGENDA-2028-2034",
 "RFP-UNHCR-325795-EVALUATION-FRAMEWORK",
 "RFP-PGCF-STRATEGIC-PLANNING-2027",
 "RFP-UNESCO-324941-DATA-AI",
 "RFP-VIETHOPE-READY-UNCA-2027",
 "RFP-VIETHOPE-READY-LMNA-2027",
 "RFP-MONEY-CHARITY-MEL-2027",
 "RFP-RAISING-THE-VILLAGE-VENN-2027",
 "RFP-IHRB-RESPONSIBLE-RECRUITMENT-CASE-STUDIES",
 "RFP-WHO-YEMEN-325995-HOSPITAL-KPIS",
 "RFP-MALARIA-CONSORTIUM-MIM-2027-COMMS",
 "RFP-WHO-EVALUATION-323204-LTA",
 "RFP-WHO-INDONESIA-103-2026-NATIONAL-HEALTH-PLAN",
 "RFP-WHO-AFRO-325280-INCLUSIVE-WORKPLACE",
 "RFP-UNDP-MDA-01183-CCIKMP-PORTAL",
 "RFP-UNDP-ZWE-02296-DRMIS",
 "RFP-SANAC-RFQ001122026-HIV-PREVENTION-ROADMAP",
 "RFP-CYSEC-18-2026-STRATEGIC-PLAN",
 "RFP-UNOPS-322819-SAF-STRATEGIC-MARKET-ANALYSIS",
 "RFP-SCOTTISH-ENTERPRISE-DEC569890-STRATEGY-FRAMEWORK",
 "RFP-DRC-DKHQ-00424938-IT-ARCHITECTURE",
 "RFP-UNESCO-326258-DEVSECOPS",
 "RFP-EIB-CFT-1862-PROCUREMENT-FRAMEWORK",
 "RFP-WHIZZ-KIDZ-WHEELCHAIR-IMPACT-RESEARCH-2027",
 "RFP-FAO-2026-58-AI-DIGITAL-MONITORING-KAZAKHSTAN",
 "RFP-GREENSTONE-ADMIN-2026-04",
 "RFP-TORONTO-SHELTER-NETWORK-CENTRALIZED-HOUSING-WORKER-QI-2027",
 "RFP-TORONTO-SHELTER-NETWORK-SCREENING-MATCHING-QI-2027",
 "RFP-OFFICE-FOR-STUDENTS-REGIONAL-ACCESS-PARTNERSHIPS-EVAL-2027",
 "RFP-UNICEF-RFPS-NYH-2027-503989",
 "RFP-HERTFORDSHIRE-FUTURES-HCC-11-26-CONSULTANCY-FRAMEWORK",
 "RFP-SASKATCHEWAN-RFSQ-0586-1-INFO-MANAGEMENT",
 "RFP-TEARFUND-BUSALICOM-BURUNDI-RESEARCH-2027",
]);

export const INTERNATIONAL_LABEL = "International";
export function isInternationalEngagement(o: Pick<Opportunity,"id"|"scope"|"notes">): boolean {
 return auditedInternationalIds.has(o.id) || Boolean(o.scope.match(scopeFlag)) || notesFlag.test(o.notes);
}

/** Display transformation only: never change the signed canonical scope. */
export function displayEngagementScope(scope:string):string {
 return scope.match(scopeFlag) ? scope.replace(scopeFlag,"").replace(/[ \t]+(?=[.,;!?])/g,"").replace(/ {2,}/g," ").trim() : scope;
}

/** Keep geography evidence separate from system notes and decision status.
 * Display only geographically relevant recorded requirements/caveats;
 * the full canonical source/notes remain available in advanced evidence.
 */
export function internationalConsiderations(o:Pick<Opportunity,"notes">):string[]{
 const phrases=o.notes.split(/\r?\n|(?<=[.!?])\s+/).map(line=>line.trim()).filter(Boolean);
 return phrases.filter(line=>!/^Issuer deadline:|^Period (?:of performance|source):|^Geography flag:/i.test(line))
  .filter(line=>/\b(?:local|in-person|on.?site|fieldwork|field experience|presence|establishment|residency|language|delivery partner|registration|partner-led|bidder eligibility|firm eligibility|eligible countries|UK eligibility|EU bidder|regional partner|travel)\b/i.test(line)&&/\b(?:confirm|verify|require\w*|mandatory|eligib\w*|unverified|unknown|only|check|need\w*|preferr\w*|review|before)\b/i.test(line))
  .map(line=>line.replace(/^EUROPE\s+DELIVERY(?:\s*\/\s*PRESENCE\s*CHECK)?\s*:\s*|^Europe-based procurement\s*:\s*/i,""))
  .slice(0,3);
}
