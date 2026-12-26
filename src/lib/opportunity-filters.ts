import { isInternationalEngagement } from "./european-engagement";
import { budgetFacts } from "./budget-facts";
import { latestBudgetReport, reviewDeadlineDay, scopeDetail, visibleManualNote } from "./opportunity-review";
import { latestTimeframeReport } from "./timeframe-report";
import { sourceTimeframeReport } from "./opportunity-decision-controls";
import { scopeServiceSkills } from "./staffing-recommendations";
import type { Opportunity, Registry } from "./registry-model";
import { requiresVerification } from "./opportunity-visibility";

// These exact procurement IDs are explicitly North American in the current source
// catalog (state/municipal/institutional jurisdiction or Canadian procurement).
// Do not classify arbitrary records by issuer name, currency, timezone or TLD.
// Canadian engagements retain the existing International tag (non-US), but the
// geography filter uses North America, not US versus non-US.
const northAmericaIds=new Set([
 "RFP-ALPHARETTA-27-104","RFP-CHARLOTTEWORKS-202611-AINAV",
 "RFP-LAWYERING-202611-STRATEGY","RFP-FAMU-0005-2027",
 "RFP-SHASTA-27-12","RFP-MASS-SERVICE-ALLIANCE-NEEDS-ASSESSMENT-2027",
 "RFP-KAUFFMAN-TEACH-KC-EVALUATION-2027","RFP-UMARYLAND-BPM059969-SAFE-MEL",
 "RFP-EPC-MN-CRADLE-TO-CAREER-DATA-PROTOTYPE",
 "RFP-INNOVATION-SASKATCHEWAN-S-26-13-AI","RFP-VAUGHAN-CHC-STRATEGIC-PLANNING",
 "RFP-DEKALB-IL-STRATEGIC-PLANNING-2027","RFP-PGCF-STRATEGIC-PLANNING-2027",
 "RFP-GREENSTONE-ADMIN-2026-04","RFP-FARMINGTON-NM-27-170274",
 "RFP-TORONTO-SHELTER-NETWORK-CENTRALIZED-HOUSING-WORKER-QI-2027",
 "RFP-TORONTO-SHELTER-NETWORK-SCREENING-MATCHING-QI-2027",
 "RFP-TOWN-OF-AVON-CO-DISCOVER-AVON-WEBSITE-2027",
 "RFP-COLLEGE-OF-MARIN-MCCD27-DWPS-02","RFP-VALLEY-WATER-VW0765-STRATEGIC-LEADERSHIP",
 "RFP-CITY-OF-SEAFORD-DE-WEBSITE-2027","RFP-CITY-OF-ARNOLD-MO-WEBSITE-2027",
 "RFP-CEDAR-CITY-UT-WEBSITE-HOST-REDESIGN-2027","RFP-SASKATCHEWAN-RFSQ-0586-1-INFO-MANAGEMENT",
 "RFP-PENNSYLVANIA-DGS-4400035343-CONSULTING-ITQ",
 // Additional exact IDs audited against recorded regional delivery/issuer evidence, Dec 26.
 "RFP-THORNBURG-20261204-AIDO",
 "RFP-DTID-202611-WEB",
 "RFP-FRIENDSSTPAUL-20261116-WEB",
 "RFP-TREASURY-2099AC27N00006",
 "RFP-RISE-20261204-STRATEGY",
 "RFP-NEWPORTNEWS-27-2371-3608",
 "RFP-PIEDMONT-20261124-WEB",
 "RFP-VTC-27-058",
 "RFP-OTIC-19-2026",
 "RFP-ACAM-GHOYC-SP-2026-27",
 "RFP-CDI-20261130-WEB",
 "RFP-CHA-13200-STRATEGY",
 "RFP-CHUGACH-26-27",
 "RFP-APUGLOBAL-2026-SSE-02",
 "RFP-MARC-20261201-STRATEGY",
 "RFP-CAPSTJOE-20261123-STRATEGY",
 "RFP-LIFEPATH-ADMIN-2027-002",
 "RFP-MCF-20261201-AI-EIR",
 "RFP-FSWVA-20261116-STRATEGY",
 "RFP-SCRTD-2026-1111",
 "RFP-ACCESSLIVING-AI-INDEPENDENCE-PILOT",
 "RFP-PENINSULA-FAMILY-SERVICE-COMMS-PLANNING-2027",
 "RFP-CAAA-COP3-EVALUATION-2027",
 "RFP-WILLAMETTE-RURAL-HEALTH-EVALUATION-2027",
 "RFP-ECIDA-MARKETING-PLAN-2027",
 "RFP-ECIDA-REBRANDING-2027",
 "RFP-HILLSBOROUGH-LITHIA-COMMUNITY-ENGAGEMENT",
 "RFP-OSBHA-RESOURCE-DEVELOPMENT-2027",
 "RFP-GLOBAL-GROWERS-COMMUNICATIONS-2027",
 "RFP-TRIANGLE-COMMUNITY-CENTER-FRACTIONAL-DEVELOPMENT-2027",
 "RFP-CHICO-2027-COUNCIL-STRATEGIC-PLANNING",
 "RFP-GLISTEN-POLICY-LANDSCAPE-2027",
 "RFP-CRG-MEDIATOR-PATHWAYS-2027",
 "RFP-HAZELWOOD-HSDSTRPLAN26",
 "RFP-SAN-MARINO-2026-REQ-034",
 "RFP-CONCORD-FREE-PUBLIC-LIBRARY-27-2035",
 "RFP-PDR-COALITION-COORDINATION-2027",
]);
export function geography(o:Opportunity):"north-america"|"international"|"unknown" {
 if(northAmericaIds.has(o.id)||/(?:^|\n)\s*Geography flag:\s*North America\s*(?:$|\n)/i.test(o.notes))return "north-america";
 return isInternationalEngagement(o)||/^(?:Geography flag:\s*(?:Europe|Other international region|Global))\s*$/im.test(o.notes)?"international":"unknown";
}

export const filterOptions={
 geography:[["all","All geographies"],["north-america","North America"],["international","International"],["europe","Europe"],["other-international","International (region unclassified)"],["unknown","Geography unknown"]],
 deadline:[["all","Any deadline"],["7","Next 7 days (PT)"],["8to14","8–14 days (PT)"],["15to30","15–30 days (PT)"],["30plus","31+ days (PT)"],["rolling","Rolling"],["expired","Past deadline"],["unknown","Deadline unknown"]],
 budget:[["all","Any budget"],["under25","Under $25K"],["25to50","$25K–<$50K"],["50to100","$50K–<$100K"],["100to250","$100K–<$250K"],["250plus","$250K+"],["unknown","Budget undisclosed / non-comparable"]],
 quality:[["all","Any evidence state"],["verification","Verification required"],["timeframe","Timeframe research needed"],["budget","Budget research needed"],["scope","Scope research needed"],["complete","No unresolved evidence gaps"]],
 skill:[["all","All service areas"],["artificial intelligence","AI"],["technology consulting","Technology / CRM / data"],["web development","Web development"],["strategic planning","Strategic planning"],["marketing communications","Marketing & communications"],["evaluation","Research & evaluation"],["fundraising","Fundraising"],["organizational development","Organizational development / capacity building"],["facilitation","Facilitation"],["finance","Finance"],["unknown","Service area unclassified"]],
 delivery:[["all","Any delivery model"],["remote","Remote"],["hybrid","Hybrid"],["onsite","On-site required"],["unknown","Delivery model unspecified"]],
 discovered:[["all","Any discovery date"],["today","Discovered today"],["7","Discovered 1–7 days ago"],["30","Discovered 8–30 days ago"],["older","Discovered 31+ days ago"],["unknown","Discovery date unknown"]],
 duration:[["all","Any engagement duration"],["under3","Under 3 months"],["3to6","3–<6 months"],["6to12","6–<12 months"],["12plus","12+ months"],["unknown","Duration unknown"]]
} as const;
export type FilterKey=keyof typeof filterOptions;
export type OpportunityFilters={ [K in FilterKey]:string };
export const emptyFilters:OpportunityFilters={geography:"all",deadline:"all",budget:"all",quality:"all",skill:"all",delivery:"all",discovered:"all",duration:"all"};
export const activeFilterCount=(f:OpportunityFilters)=>Object.values(f).filter(v=>v!=="all").length;

function pacificDay(date:Date){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
 return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-");
}
export function budgetFloor(o:Opportunity,data:Registry):number|null{
 const reported=latestBudgetReport(data.activity,o.id);
 if(reported)return reported.report.amount;
 const f=budgetFacts(o);
 return f.kind==="range"?f.low:f.kind==="published"?f.amount:f.kind==="ceiling"&&!f.qualified?f.amount:null;
}
export function withinPacificDays(o:Opportunity,now:Date,days:number){
 const difference=(Date.parse(reviewDeadlineDay(o.deadline))-Date.parse(pacificDay(now)))/86400000;
 return Number.isFinite(difference)&&difference>=0&&difference<=days;
}
export function researchGaps(o:Opportunity,data:Registry){
 const timeframe=latestTimeframeReport(data.activity,o.id)?.report??sourceTimeframeReport(o,data);
 const detail=scopeDetail(o);
 return {timeframe:!timeframe||timeframe.status==="unknown",budget:budgetFloor(o,data)===null,scope:detail.level==="limited"||(!detail.source&&detail.level!=="reviewed"&&detail.level!=="notice"&&detail.level!=="recorded")};
}
// Explicit delivery evidence only. A remote-capable issuer or online submission
// is not evidence of remote project delivery; conflicting signals stay unknown.
export function deliveryModel(o:Opportunity){
 const detail=scopeDetail(o);
 const recorded=[o.notes,o.scope,...(detail.source?[detail.overview,...detail.components]:[])].join("\n");
 const flags=Array.from(recorded.matchAll(/^Delivery (?:model|mode):\s*(remote|hybrid|on[- ]site|in[- ]person)\s*$/gim),m=>m[1]!.toLowerCase().replace(/on[- ]site|in[- ]person/,"onsite"));
 if(flags.length)return new Set(flags).size===1?flags[0]!:"unknown";
 // Verified recorded scope/notes can establish an available mode or a required
 // on-site component. Do not treat unverified requirements or submission
 // logistics as delivery. Explicit hybrid outranks a single component.
 const clauses=recorded.split(/\n|;|[.!?]\s+/).filter(c=>! /\b(?:unverified|unknown|not yet verified|not verified|confirm|verify|possible|uncertain|needs? review|need(?:s)? to|eligibility|submission|finalist)\b/i.test(c));
 const remote=clauses.some(c=>/\b(?:fully remote|remote-first|100% remote|(?:remote|virtual) (?:engagement|delivery|consultancy|consulting|work)|remote US (?:contract|engagement)|remote US, ?|US remote|virtual delivery permitted)\b/i.test(c)||/^\s*remote\s*$/i.test(c));
 const hybrid=clauses.some(c=>/\b(?:hybrid (?:engagement|delivery|consultancy|work)|remote and on[- ]site delivery)\b/i.test(c));
 const onsite=clauses.some(c=>/\b(?:on[- ]site (?:engagement|delivery|consultancy|work|sessions?|workshops?)|in[- ]person delivery|mandatory in[- ]person|must (?:be based|attend).{0,130}in[- ]person|weekly on[- ]?site|two-day on[- ]?site|onsite Santa Fe)\b/i.test(c));
 return hybrid||remote&&onsite?"hybrid":remote?"remote":onsite?"onsite":"unknown";
}
export function discoveryDay(o:Opportunity,data:Registry):string|null{
 // Version 1 activity linked to an actual recorded intake/import run. Later
 // amendments or manual decisions never reset the original discovery date.
 const runIds=new Set(data.activity.slice(1).filter(r=>r[0]===o.id&&r[1]==="1"&&!!r[3]&&!/^APP:/.test(r[2]??"")).map(r=>r[3]));
 const days=data.runs.slice(1).filter(r=>runIds.has(r[0])&&/^\d{4}-\d{2}-\d{2}$/.test(r[1]??"")&&Number.isFinite(Date.parse(r[1]!))).map(r=>r[1]!);
 return days.sort()[0]??null;
}
function durationMonths(o:Opportunity,data:Registry):number|null{
 const r=latestTimeframeReport(data.activity,o.id)?.report??sourceTimeframeReport(o,data);
 if(!r||!["confirmed","published","estimated"].includes(r.status))return null;
 const p=r.period.trim().replace(/[–—]/g,"-");
 // The existing evidence status remains visible in the timeframe field.
 // Classify a known initial term, not optional renewals or submission dates.
 const primary=p.replace(/^(?:initial|approximately|approx\.)\s+/i,"");
 const nwords:Record<string,number>={one:1,two:2,three:3,four:4,five:5};
 const number=(x:string)=>nwords[x.toLowerCase()]??Number(x);
 const scale=(unit:string)=>/^year/i.test(unit)?12:/^week/i.test(unit)?7/30.4375:1;
 const interval=/^(\d+(?:\.\d+)?)\s*(?:-|or|to)\s*(\d+(?:\.\d+)?)\s*[- ]?\s*(months?|years?|weeks?)\b/i.exec(primary);
 if(interval){
  const lo=Number(interval[1])*scale(interval[3]!),hi=Number(interval[2])*scale(interval[3]!);
  return lo>0&&hi>=lo&&durationBand(lo)===durationBand(hi)?lo:null;
 }
 const explicit=/^(\d+(?:\.\d+)?|one|two|three|four|five)\s*[- ]?\s*(months?|years?|weeks?)\b/i.exec(primary);
 if(explicit){
  const n=number(explicit[1]!)*scale(explicit[2]!);
  return n>0?n:null;
 }
 // Month-to-month and start/end date ranges; ignore trailing qualifications,
 // but don't use a single target milestone or an unverified start.
 const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
 const range=/^([a-z]+)(?:\s+(\d{1,2}),?)?(?:\s+(\d{4}))?\s*(?:-|to)\s*([a-z]+)(?:\s+(\d{1,2}),?)?\s+(\d{4})(?=$|[\s;(])/i.exec(primary);
 if(!range)return null;
 const start=months.indexOf(range[1]!.toLowerCase()),end=months.indexOf(range[4]!.toLowerCase());
 if(start<0||end<0||(!range[3]&&end<start))return null;
 const y1=Number(range[3]??range[6]),y2=Number(range[6]);
 if(range[2]&&range[5]){
  const startDate=Date.UTC(y1,start,Number(range[2])),endDate=Date.UTC(y2,end,Number(range[5]));
  if(new Date(startDate).getUTCMonth()!==start||new Date(endDate).getUTCMonth()!==end)return null;
  const n=(endDate-startDate+86400000)/86400000/30.4375;
  return n>0?n:null;
 }
 if(range[2]||range[5])return null;
 const n=(y2-y1)*12+end-start+1;
 return n>0?n:null;
}
function budgetBand(n:number|null){return n===null?"unknown":n<25000?"under25":n<50000?"25to50":n<100000?"50to100":n<250000?"100to250":"250plus";}
function deadlineBand(o:Opportunity,now:Date){
 const day=reviewDeadlineDay(o.deadline);
 if(day==="Rolling")return "rolling";
 const d=(Date.parse(day)-Date.parse(pacificDay(now)))/86400000;
 return !Number.isFinite(d)?"unknown":d<0?"expired":d<=7?"7":d<=14?"8to14":d<=30?"15to30":"30plus";
}
function discoveryBand(o:Opportunity,data:Registry,now:Date){
 const first=discoveryDay(o,data),age=first?(Date.parse(pacificDay(now))-Date.parse(first))/86400000:NaN;
 return !Number.isFinite(age)||age<0?"unknown":age===0?"today":age<=7?"7":age<=30?"30":"older";
}
function durationBand(n:number|null){return n===null?"unknown":n<3?"under3":n<6?"3to6":n<12?"6to12":"12plus";}
function isEurope(o:Opportunity){
 return geography(o)==="international"&&(/(?:^|\n)\s*Geography flag:\s*(?:European engagement|Europe)\s*(?:$|\n)/i.test(o.notes)||/\[\s*EUROPE\s+DELIVERY/i.test(o.scope)||/^(?:Europe-based procurement|EUROPE DELIVERY)\s*:/im.test(o.notes));
}
export type OpportunityTag={key:FilterKey;value:string;label:string};
export function opportunityCategories(o:Opportunity,data:Registry,now:Date):Record<FilterKey,string[]>{
 const geo=geography(o),detail=scopeDetail(o),gaps=researchGaps(o,data);
 const skills=scopeServiceSkills(detail.source?[o.scope,detail.overview,...detail.components].join("; "):o.scope);
 const recognized=skills.filter(s=>filterOptions.skill.some(([v])=>v===s));
 const quality=Object.entries(gaps).filter(([,v])=>v).map(([k])=>k);
 if(requiresVerification(o,now))quality.unshift("verification");
 return {geography:geo==="international"?[geo,isEurope(o)?"europe":"other-international"]:[geo],deadline:[deadlineBand(o,now)],budget:[budgetBand(budgetFloor(o,data))],quality:quality.length?quality:["complete"],skill:recognized.length?recognized:["unknown"],delivery:[deliveryModel(o)],discovered:[discoveryBand(o,data,now)],duration:[durationBand(durationMonths(o,data))]};
}
export function opportunityTags(o:Opportunity,data:Registry,now:Date):OpportunityTag[]{
 const c=opportunityCategories(o,data,now);
 const keys:FilterKey[]=["geography","skill","budget","deadline","delivery","duration","discovered","quality"];
 return keys.flatMap(key=>c[key].filter(v=>v!=="other-international").map(value=>({key,value,label:filterOptions[key].find(([v])=>v===value)?.[1]??value})));
}
export function matchesOpportunity(o:Opportunity,data:Registry,now:Date,f:OpportunityFilters,query=""){
 const q=query.trim().toLowerCase();
 if(q==="international"){if(!isInternationalEngagement(o)&&geography(o)!=="international")return false;}
 else if(q){
  const detail=scopeDetail(o);
  const notes=visibleManualNote(o,data)?.note.text??"";
  if(![o.issuer,o.id,o.type,o.scope,o.notes,notes,detail.overview,...detail.components,isInternationalEngagement(o)?"International":""].join(" ").toLowerCase().includes(q))return false;
 }
 if(!activeFilterCount(f))return true;
 const categories=opportunityCategories(o,data,now);
 for(const key of Object.keys(filterOptions) as FilterKey[]){
  const value=f[key];
  if(!value||value==="all")continue;
  // Compatibility for the tested DAR-02 provisional bands.
  if(key==="budget"&&["25to75","75to150","150plus"].includes(value)){
   const n=budgetFloor(o,data);
   if(n===null||!(value==="25to75"?n>=25000&&n<75000:value==="75to150"?n>=75000&&n<150000:n>=150000))return false;
  }else if(key==="deadline"&&value==="30"){if(!withinPacificDays(o,now,30))return false;}
  else if(!categories[key].includes(value))return false;
 }
 return true;
}
