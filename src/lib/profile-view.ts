// Read-only dashboard profile views. View filters never mutate canonical records.
import { deadlineKind, type Opportunity, type Registry } from "@/lib/registry-model";
export const v03WebsiteLedExclusions = ["RFP-LUND-20261109-WEB","RFP-CDCPDA-202611-WEB","RFP-DTID-202611-WEB","RFP-FRIENDSSTPAUL-20261116-WEB","RFP-HAC-202611-WEB","RFP-PIEDMONT-20261124-WEB","RFP-VTC-27-058","RFP-OTIC-19-2026","RFP-CDI-20261130-WEB"] as const;
const excluded = new Set<string>(v03WebsiteLedExclusions);
export const profileViews = [
 {id:"all",label:"All canonical records"},
 {id:"v03-candidates",label:"LAB-US-01 v0.3 candidate view"},
 {id:"v03-exclusions",label:"v0.3 website-led exclusions"},
] as const;
export type ProfileView = (typeof profileViews)[number]["id"];
export function isV03Excluded(id:string){return excluded.has(id);}
export function profileLabel(id:string){return isV03Excluded(id)?"v0.3 website-led exclusion":"Not excluded (no relevance decision)";}
export function inView(o:Opportunity,view:ProfileView){return view==="all"||(view==="v03-exclusions")===isV03Excluded(o.id);}
/** Returns a new registry whose opportunity list is filtered; every other array and each record object is shared unchanged. */
export function projectRegistry(data:Registry,view:ProfileView):Registry{return view==="all"?data:{...data,opportunities:data.opportunities.filter(o=>inView(o,view))};}
export function stateCounts(items:Opportunity[]){const research=items.filter(o=>o.state==="Research").length,verifying=items.filter(o=>o.state==="Verifying").length;return {research,verifying,combined:research+verifying};}
export function deadlineDiagnostics(data:Registry,items:Opportunity[]){
 const ev=(id:string)=>data.evidence.slice(1).filter(r=>r[0]===id);
 return {
  rolling:items.filter(o=>deadlineKind(o.deadline)==="Rolling").length,
  unknown:items.filter(o=>deadlineKind(o.deadline)==="Unknown").length,
  withoutEvidence:items.filter(o=>ev(o.id).length===0).length,
  unverifiedEvidenceRows:items.reduce((n,o)=>n+ev(o.id).filter(r=>(r[3]??"").trim().toLowerCase()!=="verified").length,0),
 };
}
