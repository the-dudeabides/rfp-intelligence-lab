// Read-only interim relevance labels and deadline diagnostics. Labels never mutate canonical records.
import { deadlineKind, type Opportunity, type Registry } from "@/lib/registry-model";
export const v03WebsiteLedExclusions = ["RFP-LUND-20261109-WEB","RFP-CDCPDA-202611-WEB","RFP-DTID-202611-WEB","RFP-FRIENDSSTPAUL-20261116-WEB","RFP-HAC-202611-WEB","RFP-PIEDMONT-20261124-WEB","RFP-VTC-27-058","RFP-OTIC-19-2026","RFP-CDI-20261130-WEB"] as const;
const excluded = new Set<string>(v03WebsiteLedExclusions);
export function isV03Excluded(id:string){return excluded.has(id);}
export function profileLabel(id:string){return isV03Excluded(id)?"Excluded · website-led project":"Needs relevance review";}
export function deadlineDiagnostics(data:Registry,items:Opportunity[]){
 const ev=(id:string)=>data.evidence.slice(1).filter(r=>r[0]===id);
 return {
  rolling:items.filter(o=>deadlineKind(o.deadline)==="Rolling").length,
  unknown:items.filter(o=>deadlineKind(o.deadline)==="Unknown").length,
  withoutEvidence:items.filter(o=>ev(o.id).length===0).length,
  unverifiedEvidenceRows:items.reduce((n,o)=>n+ev(o.id).filter(r=>(r[3]??"").trim().toLowerCase()!=="verified").length,0),
 };
}
