// Shadow-only parser for future Evidence v2 and Milestones rows. Pure: no network, no writes, no mutation.
// No live API range exists for these rows; hosted registry views do not call this parser.
import { milestoneTypes, validateMilestones, type Milestone, type MilestoneType } from "./milestone-model";
import { safeUrl } from "./registry-model";
export const evidenceV2Headers=["Evidence ID","Opportunity ID","URL","Source ID","Run ID","Verification status","Verified at"] as const;
export const milestoneHeaders=["Opportunity ID","Milestone ID","Type","Deadline raw","Timezone","Normalized UTC","Mandatory","Controlling","Evidence ID","Verified at","Amendment ID","Status"] as const;
export type EvidenceV2={evidenceId:string;opportunityId:string;url:string;sourceId:string;runId:string;verified:boolean;verifiedAt:string|null};
export type ShadowMilestone=Milestone&{evidenceId:string};
export type ConflictGroup={opportunityId:string;type:MilestoneType;milestoneIds:string[];status:"disputed"};
export type ShadowResult={evidence:EvidenceV2[];milestones:ShadowMilestone[];conflicts:ConflictGroup[];errors:string[]};
const s=(v:unknown)=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
const instant=(v:string)=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v));
const headerOk=(rows:unknown[][],h:readonly string[])=>Array.isArray(rows[0])&&rows[0].length===h.length&&h.every((x,i)=>rows[0]?.[i]===x)&&rows.every(r=>Array.isArray(r)&&r.length<=h.length);
const bool=(v:string)=>v==="TRUE"?true:v==="FALSE"?false:v===""?null:undefined;
export function parseShadow(input:{opportunityIds:readonly string[];sourceIds:readonly string[];runIds:readonly string[];evidence:unknown[][];milestones:unknown[][]}):ShadowResult{
 const errors:string[]=[];const ids=new Set(input.opportunityIds),sources=new Set(input.sourceIds),runs=new Set(input.runIds);
 if(!headerOk(input.evidence,evidenceV2Headers))errors.push("Schema: evidence v2");
 if(!headerOk(input.milestones,milestoneHeaders))errors.push("Schema: milestones");
 if(errors.length)return {evidence:[],milestones:[],conflicts:[],errors};
 const evidence=new Map<string,EvidenceV2>();
 for(const r of input.evidence.slice(1)){
  const e:EvidenceV2={evidenceId:s(r[0]),opportunityId:s(r[1]),url:s(r[2]),sourceId:s(r[3]),runId:s(r[4]),verified:s(r[5])==="Verified",verifiedAt:s(r[6])||null};
  if(!e.evidenceId||evidence.has(e.evidenceId)){errors.push("Invalid or duplicate evidence ID");continue;}
  if(!ids.has(e.opportunityId))errors.push("Evidence opportunity join missing");
  if(!sources.has(e.sourceId))errors.push("Evidence source join missing");
  if(!runs.has(e.runId))errors.push("Evidence run join missing");
  if(!safeUrl(e.url))errors.push("Invalid evidence URL");
  if(e.verified!==(e.verifiedAt!==null)||(e.verifiedAt!==null&&!instant(e.verifiedAt)))errors.push("Invalid evidence verification timestamp");
  evidence.set(e.evidenceId,e);
 }
 const milestones:ShadowMilestone[]=[];
 for(const r of input.milestones.slice(1)){
  const type=s(r[2]),status=s(r[11]),mandatory=bool(s(r[6])),controlling=bool(s(r[7])),ev=evidence.get(s(r[8]));
  if(!(milestoneTypes as readonly string[]).includes(type)||!["recorded","superseded","unverified"].includes(status)||mandatory===undefined||controlling===undefined||controlling===null){errors.push("Invalid milestone fields");continue;}
  if(!ev){errors.push("Milestone evidence join missing");continue;}
  if(ev.opportunityId!==s(r[0]))errors.push("Milestone evidence belongs to another opportunity");
  if(status==="recorded"&&!ev.verified)errors.push("Recorded milestone requires verified evidence");
  milestones.push({opportunityId:s(r[0]),milestoneId:s(r[1]),type:type as MilestoneType,raw:s(r[3]),timezone:s(r[4])||null,verifiedUtc:s(r[5])||null,mandatory,controlling,evidenceUrl:ev.url,verifiedAt:s(r[9]),amendmentId:s(r[10])||null,status:status as Milestone["status"],evidenceId:ev.evidenceId});
 }
 errors.push(...validateMilestones(milestones,ids));
 // Amendment consistency: a superseded date needs a non-superseded replacement of the same type carrying an amendment ID.
 for(const m of milestones){
  const replacement=milestones.some(o=>o!==m&&o.opportunityId===m.opportunityId&&o.type===m.type&&o.status!=="superseded"&&o.amendmentId);
  if(m.status==="superseded"&&(m.controlling||!replacement))errors.push("Superseded milestone without amendment replacement");
  if(m.amendmentId&&m.status==="superseded"&&milestones.some(o=>o!==m&&o.amendmentId===m.amendmentId&&o.opportunityId===m.opportunityId&&o.type===m.type&&o.status!=="superseded"))errors.push("Amendment status inconsistent");
 }
 // Conflicts: current (non-superseded) claims of the same type that disagree.
 const conflicts:ConflictGroup[]=[];const groups=new Map<string,ShadowMilestone[]>();
 for(const m of milestones)if(m.status!=="superseded"){const k=JSON.stringify([m.opportunityId,m.type]);groups.set(k,[...(groups.get(k)??[]),m]);}
 for(const g of groups.values()){
  if(g.length<2||g[0]?.type!=="initial submission")continue;
  const claim=(m:ShadowMilestone)=>m.verifiedUtc??m.raw;
  if(new Set(g.map(claim)).size<2){errors.push("Duplicate milestone claim");continue;}
  const srcs=new Set(g.map(m=>evidence.get(m.evidenceId)?.sourceId));
  if(srcs.size<g.length){errors.push("Conflict requires distinct sources");continue;}
  if(g.some(m=>m.controlling))errors.push("Disputed milestone cannot be controlling");
  conflicts.push({opportunityId:g[0].opportunityId,type:g[0].type,milestoneIds:g.map(m=>m.milestoneId),status:"disputed"});
 }
 return {evidence:[...evidence.values()],milestones,conflicts,errors:[...new Set(errors)]};
}
/** Present the current raw Deadline field as a legacy, unclassified observation. */
export function legacyMilestone(raw:string){
 const tz=/\s(ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT|AKT|AKST|AKDT|HST)(?:\s|$)/.exec(raw);
 return {raw:raw||"Not recorded",role:"Unclassified",timezoneLabel:tz?.[1]??null,normalizedUtc:"Unknown",verifiedAt:"Unknown",controlling:"Unknown"};
}
