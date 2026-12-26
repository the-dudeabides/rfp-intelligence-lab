import { isInternationalEngagement } from "./european-engagement";
import { budgetFacts } from "./budget-facts";
import { latestBudgetReport, reviewDeadlineDay, scopeDetail, reviewStaffing, visibleManualNote } from "./opportunity-review";
import { latestTimeframeReport } from "./timeframe-report";
import { sourceTimeframeReport } from "./opportunity-decision-controls";
import type { Opportunity, Registry } from "./registry-model";
import { requiresVerification } from "./opportunity-visibility";

// These exact procurement IDs are explicitly North American in the current canonical registry and source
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
 return isInternationalEngagement(o)?"international":"unknown";
}

export const filterOptions={
 geography:[["all","All geographies"],["north-america","North America"],["international","International / global (outside North America)"],["unknown","Geography unclassified"]],
 deadline:[["all","Any deadline"],["7","Next 7 days (PT)"],["30","Next 30 days (PT)"],["rolling","Rolling"],["unknown","Deadline unknown"]],
 budget:[["all","Any budget"],["under25","Under $25K"],["25to75","$25K–<$75K"],["75to150","$75K–<$150K"],["150plus","$150K+"],["unknown","Unknown / non-comparable"]],
 quality:[["all","Any evidence state"],["verification","Verification required"],["timeframe","Timeframe research needed"],["budget","Budget research needed"],["scope","Scope research needed"],["complete","No unresolved evidence gaps"]],
 skill:[["all","All service areas"],["artificial intelligence","AI"],["technology consulting","Technology / CRM / data"],["web development","Web development"],["strategic planning","Strategic planning"],["marketing communications","Marketing & communications"],["evaluation","Research & evaluation"],["fundraising","Fundraising"],["organizational development","Organizational development"],["facilitation","Facilitation"],["finance","Finance"]]
} as const;
export type FilterKey=keyof typeof filterOptions;
export type OpportunityFilters={ [K in FilterKey]:string };
export const emptyFilters:OpportunityFilters={geography:"all",deadline:"all",budget:"all",quality:"all",skill:"all"};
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
export function matchesOpportunity(o:Opportunity,data:Registry,now:Date,f:OpportunityFilters,query=""){
 const q=query.trim().toLowerCase();
 if(q==="international"){if(!isInternationalEngagement(o))return false;}
 else if(q){
  const detail=scopeDetail(o);
  const notes=visibleManualNote(o,data)?.note.text??"";
  if(![o.issuer,o.id,o.type,o.scope,o.notes,notes,detail.overview,...detail.components,isInternationalEngagement(o)?"International":""].join(" ").toLowerCase().includes(q))return false;
 }
 if(f.geography!=="all"&&geography(o)!==f.geography)return false;
 if(f.deadline!=="all"){
  const day=reviewDeadlineDay(o.deadline);
  if(f.deadline==="rolling"||f.deadline==="unknown"){if(day.toLowerCase()!==f.deadline)return false;}
  else if(!withinPacificDays(o,now,Number(f.deadline)))return false;
 }
 if(f.budget!=="all"){
  const n=budgetFloor(o,data);
  const band=n===null?"unknown":n<25000?"under25":n<75000?"25to75":n<150000?"75to150":"150plus";
  if(f.budget!==band)return false;
 }
 if(f.quality!=="all"){
  const gaps=researchGaps(o,data);
  if(f.quality==="verification"){if(!requiresVerification(o,now))return false;}
  else if(f.quality==="complete"){if(Object.values(gaps).some(Boolean)||requiresVerification(o,now))return false;}
  else if(!gaps[f.quality as keyof typeof gaps])return false;
 }
 if(f.skill!=="all"&&!reviewStaffing(o,data.activity).roles.slice(1).some(r=>r.skill===f.skill))return false;
 return true;
}
