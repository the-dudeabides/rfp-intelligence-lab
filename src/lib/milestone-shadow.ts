// Shadow-only parser for the Workstream A Evidence v2 and Milestones contract.
// Pure: no network, no writes, no mutation. No live API range exists; hosted registry views never call it.
import { milestoneTypes, type MilestoneType } from "./milestone-model";
import { safeUrl } from "./registry-model";
export const evidenceV2Headers=["Opportunity ID","Evidence ID","Source ID","URL","Origin run","Source section","Review status","Verified at","Amendment ID","Amendment status"] as const;
export const milestoneHeaders=["Opportunity ID","Milestone ID","Type","Raw value","Timezone","Verified UTC","Mandatory","Controlling","Evidence ID","Verified at","Amendment ID","Status","Claim group"] as const;
export const reviewStates=["verified","unverified","unknown"] as const;
export const amendmentStates=["verified","unverified","unknown","not-applicable"] as const;
export const milestoneStates=["recorded","superseded","unverified","disputed"] as const;
export type EvidenceV2={opportunityId:string;evidenceId:string;sourceId:string;url:string;originRun:string;sourceSection:string;review:(typeof reviewStates)[number];verifiedAt:string|null;amendmentId:string|null;amendmentStatus:(typeof amendmentStates)[number]};
export type ShadowMilestone={opportunityId:string;milestoneId:string;type:MilestoneType;raw:string;timezone:string|null;verifiedUtc:string|null;mandatory:boolean|null;controlling:boolean;evidenceId:string;verifiedAt:string|null;amendmentId:string|null;status:(typeof milestoneStates)[number];claimGroup:string|null};
export type ConflictGroup={claimGroup:string;opportunityId:string;type:MilestoneType;milestoneIds:string[];status:"disputed"};
export type ShadowResult={evidence:EvidenceV2[];milestones:ShadowMilestone[];conflicts:ConflictGroup[];errors:string[]};
const s=(v:unknown)=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
const instant=(v:string)=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19);
const headerOk=(rows:unknown[][],h:readonly string[])=>Array.isArray(rows[0])&&rows[0].length===h.length&&h.every((x,i)=>rows[0]?.[i]===x)&&rows.every(r=>Array.isArray(r)&&r.length<=h.length);
const bool=(v:string)=>v==="TRUE"?true:v==="FALSE"?false:v===""?null:undefined;
const oneOf=<T extends string>(list:readonly T[],v:string):v is T=>(list as readonly string[]).includes(v);
const zones:Record<string,string>={ET:"America/New_York",EST:"America/New_York",EDT:"America/New_York",CT:"America/Chicago",CST:"America/Chicago",CDT:"America/Chicago",MT:"America/Denver",MST:"America/Denver",MDT:"America/Denver",PT:"America/Los_Angeles",PST:"America/Los_Angeles",PDT:"America/Los_Angeles",AKT:"America/Anchorage",AKST:"America/Anchorage",AKDT:"America/Anchorage",HST:"Pacific/Honolulu"};
const offsets:Record<string,number>={EST:5,EDT:4,CST:6,CDT:5,MST:7,MDT:6,PST:8,PDT:7,AKST:9,AKDT:8,HST:10};
function localAt(ms:number,zone:string){const p=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ms));const g=(t:string)=>p.find(x=>x.type===t)?.value??"";return g("year")+"-"+g("month")+"-"+g("day")+" "+g("hour")+":"+g("minute");}
/** Verifies Verified UTC against an explicit raw local value; rejects DST-ambiguous or nonexistent local times for generic zone labels. */
export function normalizationValid(raw:string,timezone:string|null,utc:string):boolean{
 const m=/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}) ([A-Z]{2,4})$/.exec(raw);if(!m||!timezone||!instant(utc))return false;
 const z=m[4]??"";if(zones[z]!==timezone)return false;
 const at=Date.parse(utc);if(at%60000!==0)return false;
 const fixed=offsets[z];const local=(m[1]??"")+" "+(m[2]??"")+":"+(m[3]??"");
 if(fixed!==undefined)return at===Date.parse((m[1]??"")+"T"+(m[2]??"")+":"+(m[3]??"")+":00Z")+fixed*3600000&&localAt(at,timezone)===local;
 try{if(localAt(at,timezone)!==local)return false;return localAt(at-3600000,timezone)!==local&&localAt(at+3600000,timezone)!==local;}catch{return false;}
}
const normRaw=(v:string)=>v.trim().replace(/\s+/g," ").toUpperCase();
/** Conservative duplicate test: equal valid Verified UTC instants are the same claim regardless of raw formatting; otherwise compare normalized raw text. */
export function sameClaim(a:{raw:string;timezone:string|null;verifiedUtc:string|null},b:{raw:string;timezone:string|null;verifiedUtc:string|null}){
 const va=a.verifiedUtc!==null&&normalizationValid(a.raw,a.timezone,a.verifiedUtc),vb=b.verifiedUtc!==null&&normalizationValid(b.raw,b.timezone,b.verifiedUtc);
 if(va&&vb)return Date.parse(a.verifiedUtc??"")===Date.parse(b.verifiedUtc??"");
 return normRaw(a.raw)===normRaw(b.raw);
}
export function parseShadow(input:{opportunityIds:readonly string[];sourceIds:readonly string[];runIds:readonly string[];evidence:unknown[][];milestones:unknown[][]}):ShadowResult{
 const errors:string[]=[];const ids=new Set(input.opportunityIds),sources=new Set(input.sourceIds),runs=new Set(input.runIds);
 if(!headerOk(input.evidence,evidenceV2Headers))errors.push("Schema: evidence v2");
 if(!headerOk(input.milestones,milestoneHeaders))errors.push("Schema: milestones");
 if(errors.length)return {evidence:[],milestones:[],conflicts:[],errors};
 const evidence=new Map<string,EvidenceV2>();
 for(const r of input.evidence.slice(1)){
  const review=s(r[6]),amendmentStatus=s(r[9]);
  if(!oneOf(reviewStates,review)||!oneOf(amendmentStates,amendmentStatus)){errors.push("Invalid evidence state");continue;}
  const e:EvidenceV2={opportunityId:s(r[0]),evidenceId:s(r[1]),sourceId:s(r[2]),url:s(r[3]),originRun:s(r[4]),sourceSection:s(r[5]),review,verifiedAt:s(r[7])||null,amendmentId:s(r[8])||null,amendmentStatus};
  if(!e.evidenceId||evidence.has(e.evidenceId)){errors.push("Invalid or duplicate evidence ID");continue;}
  if(!ids.has(e.opportunityId))errors.push("Evidence opportunity join missing");
  if(!sources.has(e.sourceId))errors.push("Evidence source join missing");
  if(!runs.has(e.originRun))errors.push("Evidence run join missing");
  if(!safeUrl(e.url))errors.push("Invalid evidence URL");
  if((e.review==="verified"&&(!e.verifiedAt||!instant(e.verifiedAt)))||(e.verifiedAt!==null&&!instant(e.verifiedAt)))errors.push("Invalid evidence verification timestamp");
  if((e.amendmentStatus==="verified")!==(e.amendmentId!==null))errors.push("Amendment ID inconsistent with amendment status");
  evidence.set(e.evidenceId,e);
 }
 const milestones:ShadowMilestone[]=[];const seen=new Set<string>();
 for(const r of input.milestones.slice(1)){
  const type=s(r[2]),status=s(r[11]),mandatory=bool(s(r[6])),controlling=bool(s(r[7]));
  if(!oneOf(milestoneTypes,type)||!oneOf(milestoneStates,status)||mandatory===undefined||controlling===undefined||controlling===null){errors.push("Invalid milestone fields");continue;}
  const m:ShadowMilestone={opportunityId:s(r[0]),milestoneId:s(r[1]),type,raw:s(r[3]),timezone:s(r[4])||null,verifiedUtc:s(r[5])||null,mandatory,controlling,evidenceId:s(r[8]),verifiedAt:s(r[9])||null,amendmentId:s(r[10])||null,status,claimGroup:s(r[12])||null};
  const key=JSON.stringify([m.opportunityId,m.milestoneId]);
  if(!ids.has(m.opportunityId)||!m.milestoneId||!m.raw||seen.has(key))errors.push("Invalid milestone identity");seen.add(key);
  if(m.verifiedAt!==null&&!instant(m.verifiedAt))errors.push("Invalid milestone verification timestamp");
  if(m.verifiedUtc!==null&&!normalizationValid(m.raw,m.timezone,m.verifiedUtc))errors.push("Invalid normalized deadline");
  const ev=evidence.get(m.evidenceId);
  if(!ev)errors.push("Milestone evidence join missing");
  else{
   if(ev.opportunityId!==m.opportunityId)errors.push("Milestone evidence belongs to another opportunity");
   if(m.status!=="unverified"&&ev.review!=="verified")errors.push("Milestone status requires verified evidence");
   if(m.amendmentId!==ev.amendmentId)errors.push("Milestone amendment does not match evidence");
  }
  if(m.amendmentId&&![...evidence.values()].some(e=>e.amendmentId===m.amendmentId&&e.amendmentStatus==="verified"&&e.opportunityId===m.opportunityId))errors.push("Missing or invalid amendment reference");
  if((m.status==="disputed")!==(m.claimGroup!==null))errors.push("Claim group requires disputed status");
  if(m.controlling&&(m.type!=="initial submission"||m.status!=="recorded"))errors.push("Invalid controlling milestone");
  milestones.push(m);
 }
 const ctl=new Map<string,number>();for(const m of milestones)if(m.controlling&&m.status==="recorded"&&m.type==="initial submission")ctl.set(m.opportunityId,(ctl.get(m.opportunityId)??0)+1);
 if([...ctl.values()].some(n=>n>1))errors.push("Multiple controlling initial submissions");
 for(const m of milestones)if(m.status==="superseded"&&!milestones.some(o=>o!==m&&o.opportunityId===m.opportunityId&&o.type===m.type&&o.status==="recorded"&&o.amendmentId))errors.push("Superseded milestone without amendment replacement");
 const conflicts:ConflictGroup[]=[];const groups=new Map<string,ShadowMilestone[]>();
 for(const m of milestones)if(m.claimGroup)groups.set(m.claimGroup,[...(groups.get(m.claimGroup)??[]),m]);
 for(const [claimGroup,g] of groups){
  const first=g[0];if(!first)continue;
  if(g.length<2){errors.push("Conflict group needs at least two claims");continue;}
  if(g.some(m=>m.opportunityId!==first.opportunityId||m.type!==first.type)){errors.push("Conflict group mixes opportunities or types");continue;}
  if(g.some((m,i)=>g.some((o,j)=>j>i&&sameClaim(m,o)))){errors.push("Duplicate milestone claim");continue;}
  if(new Set(g.map(m=>evidence.get(m.evidenceId)?.sourceId)).size<g.length){errors.push("Conflict requires distinct sources");continue;}
  conflicts.push({claimGroup,opportunityId:first.opportunityId,type:first.type,milestoneIds:g.map(m=>m.milestoneId),status:"disputed"});
 }
 return {evidence:[...evidence.values()],milestones,conflicts,errors:[...new Set(errors)]};
}
/** Present the current raw Deadline field as a legacy, unclassified observation. */
export function legacyMilestone(raw:string){
 const tz=/\s(ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT|AKT|AKST|AKDT|HST)(?:\s|$)/.exec(raw);
 return {raw:raw||"Not recorded",role:"Unclassified",timezoneLabel:tz?.[1]??null,normalizedUtc:"Unknown",verifiedAt:"Unknown",controlling:"Unknown"};
}
