import { budgetFacts, comparableCeiling } from "./budget-facts";
import {deadlineParts,deadlineInstant} from "./deadline";
import { boundScopeDetail, type ScopeDetail } from "./scope-presentation";
export type Opportunity = { id:string; issuer:string; scope:string; type:string; deadline:string; budget:number|null; basis:string; state:string; notes:string; url:string; decision?:string; version:number; scopeEnrichment?:ScopeDetail };
export type Registry = { retrievedAt:string; opportunities:Opportunity[]; qualification:string[][]; runs:string[][]; sources:string[][]; writable:boolean; evidence:string[][]; activity:string[][]; integrityIssues:string[]; writerMode:string; shareEnabled?:boolean };
const str=(v:unknown)=>typeof v==="string"||typeof v==="number"?String(v):"";
function rows(v:unknown):unknown[][]{if(!Array.isArray(v)||!v.every(Array.isArray))throw Error("Unexpected registry schema");return v;}
export function parseRegistry(v:unknown):Registry {
 if(!v||typeof v!=="object")throw Error("Unexpected registry response");
 const x=v as Record<string,unknown>, r=rows(x["opportunities"]);
 const expected=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
 if(!expected.every((h,i)=>r[0]?.[i]===h))throw Error("Opportunity schema changed");
 const seen=new Set<string>();
 const decisions=new Map<string,string>();
 if(x["activity"]!==undefined){const a=rows(x["activity"]);if(!["ID","Version","Event","Run"].every((h,i)=>a[0]?.[i]===h))throw Error("Activity schema changed");for(const row of a.slice(1)){const event=str(row[2]),run=str(row[3]);if(run.startsWith("APP-")&&["APP:Archive","APP:Restore","APP:Shortlist","APP:Pursue","APP:Decline"].includes(event))decisions.set(str(row[0]),event.slice(4));}}
 const scopeMap=new Map<string,unknown>();
 if(Array.isArray(x["scopeEnrichments"]))for(const v of x["scopeEnrichments"]){
  if(v&&typeof v==="object"&&typeof v.id==="string")scopeMap.set(v.id,scopeMap.has(v.id)?null:v);
 }
 const opportunities=r.slice(1).filter(a=>str(a[0])).map(a=>{
 const id=str(a[0]);if(seen.has(id))throw Error("Duplicate opportunity ID");seen.add(id);
 const rawBudget=a[5];
 const parsed=typeof rawBudget==="number"?rawBudget:typeof rawBudget==="string"&&/^\$?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(rawBudget.trim())?Number(rawBudget.replace(/[$,\s]/g,"")):NaN;
 const budget=Number.isFinite(parsed)&&parsed>=0?parsed:null;
 const o:Opportunity={id,issuer:str(a[1]),scope:str(a[2]),type:str(a[3]),deadline:str(a[4]),budget,basis:str(a[6]),state:str(a[7]),notes:str(a[8]),url:str(a[9]),decision:decisions.get(id)??"",version:Number.isSafeInteger(Number(a[10]))&&Number(a[10])>0?Number(a[10]):0};
 const detail=boundScopeDetail(o,scopeMap.get(id));
 return detail?{...o,scopeEnrichment:detail}:o;
 });
 if(typeof x["retrievedAt"]!=="string"||!Number.isFinite(Date.parse(x["retrievedAt"])))throw Error("Missing retrieval timestamp");
 return {retrievedAt:x["retrievedAt"],opportunities,qualification:rows(x["qualification"]).map(a=>a.map(str)),runs:rows(x["runs"]).map(a=>a.map(str)),sources:rows(x["sources"]).map(a=>a.map(str)),writable:x["writable"]===true,integrityIssues:Array.isArray(x["integrityIssues"])?x["integrityIssues"].map(str):[],writerMode:str(x["writerMode"]),shareEnabled:x["shareEnabled"]===true,evidence:x["evidence"]===undefined?[]:rows(x["evidence"]).map(a=>a.map(str)),activity:x["activity"]===undefined?[]:rows(x["activity"]).map(a=>a.map(str))};
}
export function daysLeft(raw:string,now:Date):number|null{
 const d=deadlineParts(raw);if(!d)return null;
 const date=d.date;
 const p=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"numeric",day:"numeric"}).formatToParts(now);
 const part=(t:string)=>Number(p.find(x=>x.type===t)?.value);
 return Math.round((date-Date.UTC(part("year"),part("month")-1,part("day")))/86400000);
}
export function isSolicitation(type:string){return ["RFP","ITN","RFQ","IFB","ITB","RFT"].includes(type.trim().toUpperCase());}
export function isReview(o:Opportunity){return isSolicitation(o.type)&&["Research","Verifying","Qualified","Shortlisted","Pursuing"].includes(o.state);}
export function lifecycle(o:Opportunity,now:Date):"Active"|"Archive"|"Verification"|"Market intelligence"{
 if(["Archive","Decline"].includes(o.decision??"")||["Archived","Past deadline","Closed","No-bid","Declined"].includes(o.state)||deadlinePassed(o.deadline,now))return "Archive";
 if(["RFI","SOURCES SOUGHT"].includes(o.type.trim().toUpperCase()))return "Market intelligence";
 if(!isSolicitation(o.type))return "Verification";
 if(o.state==="Verifying"||deadlineKind(o.deadline)==="Unknown")return "Verification";
 return isReview(o)?"Active":"Verification";
}
export function deadlineKind(raw:string):"Fixed"|"Rolling"|"Unknown"{if(/^rolling\b/i.test(raw.trim()))return "Rolling";return daysLeft(raw,new Date(0))===null?"Unknown":"Fixed";}
export function deadlinePassed(raw:string,now:Date){
 const parsed=deadlineParts(raw);if(!parsed)return false;
 const cutoff=deadlineInstant(raw);
 if(cutoff!==null)return now.getTime()>=cutoff;
 // Unknown time or zone: retain through the last plausible US calendar day.
 const last=new Intl.DateTimeFormat("en-CA",{timeZone:"Pacific/Honolulu",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);const p=(t:string)=>last.find(x=>x.type===t)?.value??"";
 return p("year")+"-"+p("month")+"-"+p("day")>parsed.day;
}
export function qualificationRank(data:Registry,id:string){const r=data.qualification.slice(1).find(a=>a[0]===id&&a[1]==="LAB-US-01 v0.2");if(!r||[r[3],r[4],r[5]].some(v=>v===undefined||v.trim()===""))return null;const lower=Number(r[3]),upper=Number(r[4]),coverage=Number(r[5]);return [lower,upper,coverage].every(Number.isFinite)&&lower>=0&&upper>=lower&&upper<=100&&coverage>0&&coverage<=100?{lower,upper,coverage,gate:r[2]??"UNKNOWN",tier:r[6]??"RESEARCH"}:null;}
export function metrics(data:Registry,now:Date){
 const a=data.opportunities, active=a.filter(o=>lifecycle(o,now)==="Active");
 return {total:a.length,research:active.filter(o=>o.state==="Research").length,ceiling:active.reduce((n,o)=>n+(comparableCeiling(o)??0),0),due:active.filter(o=>{const d=daysLeft(o.deadline,now);return d!==null&&d>=0&&d<=7;}).length};
}
export function safeUrl(raw:string){try{const u=new URL(raw);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}

export const pursuitActions=["Archive","Restore","Shortlist","Pursue","Decline"] as const;
export type PursuitAction=(typeof pursuitActions)[number];
// Single source of truth for which manual decisions a record's current lifecycle permits.
// Restore is an append-only return to undecided review, not a change to issuer lifecycle.
// A closed/expired record cannot be reopened even when it also has a manual archive decision.
export function allowedDecisionActions(o:Opportunity,now:Date):PursuitAction[]{
 const current=lifecycle(o,now), restored=lifecycle({...o,decision:"Restore"},now);
 if(current==="Archive")return ["Archive","Decline"].includes(o.decision??"")&&restored!=="Archive"?["Restore"]:[];
 const inPursuit=["Pursue","Shortlist"].includes(o.decision??"")||(!o.decision&&["Pursuing","Shortlisted"].includes(o.state));
 return ["Archive","Shortlist","Pursue","Decline",...(inPursuit&&["Active","Verification"].includes(current)?["Restore" as const]:[])];
}

export function evidenceFor(data:Registry,id:string){return data.evidence.slice(1).filter(r=>r[0]===id).map(r=>({url:safeUrl(r[1]??""),origin:r[2]??"",status:r[3]??""}));}
export function submissionGroups(items:Opportunity[],now:Date){const groups=new Map<string,Opportunity[]>();for(const o of items){if(lifecycle(o,now)!=="Active"&&lifecycle(o,now)!=="Verification")continue;const kind=deadlineKind(o.deadline),key=kind==="Fixed"?deadlineParts(o.deadline)!.day:kind==="Rolling"?"Rolling":"Unknown";groups.set(key,[...(groups.get(key)??[]),o]);}return [...groups.entries()].sort(([a],[b])=>a.localeCompare(b));}

export function commercialMetrics(data:Registry,now:Date){
 const review=data.opportunities.filter(o=>["Active","Verification"].includes(lifecycle(o,now)));
 let rangeMin=0,rangeMax=0,rangeCount=0;
 for(const o of review){const f=budgetFacts(o);if(f.kind==="range"){rangeMin+=f.low;rangeMax+=f.high;rangeCount++;}}
 const qualifiedCeilings=review.filter(o=>{const f=budgetFacts(o);return f.kind==="ceiling"&&f.qualified;}).length;
 return {rangeMin,rangeMax,rangeCount,qualifiedCeilings,rolling:review.filter(o=>deadlineKind(o.deadline)==="Rolling").length,unknown:review.filter(o=>deadlineKind(o.deadline)==="Unknown").length};
}
