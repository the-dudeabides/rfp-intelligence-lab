export type Opportunity = { id:string; issuer:string; scope:string; type:string; deadline:string; budget:number|null; basis:string; state:string; notes:string; url:string; decision?:string; version:number };
export type Registry = { retrievedAt:string; opportunities:Opportunity[]; qualification:string[][]; runs:string[][]; sources:string[][]; writable:boolean; evidence:string[][]; activity:string[][]; integrityIssues:string[]; writerMode:string };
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
 const opportunities=r.slice(1).filter(a=>str(a[0])).map(a=>{
 const id=str(a[0]);if(seen.has(id))throw Error("Duplicate opportunity ID");seen.add(id);
 const budget=typeof a[5]==="number"&&Number.isFinite(a[5])&&a[5]>=0?a[5]:null;
 return {id,issuer:str(a[1]),scope:str(a[2]),type:str(a[3]),deadline:str(a[4]),budget,basis:str(a[6]),state:str(a[7]),notes:str(a[8]),url:str(a[9]),decision:decisions.get(id)??"",version:typeof a[10]==="number"?a[10]:0};
 });
 if(typeof x["retrievedAt"]!=="string"||!Number.isFinite(Date.parse(x["retrievedAt"])))throw Error("Missing retrieval timestamp");
 return {retrievedAt:x["retrievedAt"],opportunities,qualification:rows(x["qualification"]).map(a=>a.map(str)),runs:rows(x["runs"]).map(a=>a.map(str)),sources:rows(x["sources"]).map(a=>a.map(str)),writable:x["writable"]===true,integrityIssues:Array.isArray(x["integrityIssues"])?x["integrityIssues"].map(str):[],writerMode:str(x["writerMode"]),evidence:x["evidence"]===undefined?[]:rows(x["evidence"]).map(a=>a.map(str)),activity:x["activity"]===undefined?[]:rows(x["activity"]).map(a=>a.map(str))};
}
export function daysLeft(raw:string,now:Date):number|null{
 const m=/^(\d{4})-(\d{2})-(\d{2})(?:\s|$)/.exec(raw);if(!m)return null;
 const date=Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]));
 if(new Date(date).toISOString().slice(0,10)!==raw.slice(0,10))return null;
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
 const days=daysLeft(raw,now);if(days===null)return false;
 const match=/^\d{4}-\d{2}-\d{2} (\d{2}):(\d{2}) (ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT|AKT|AKST|AKDT|HST)(?:\s|$)/.exec(raw);
 if(match&&Number(match[1])<24&&Number(match[2])<60){
 const zones:Record<string,string>={ET:"America/New_York",CT:"America/Chicago",MT:"America/Denver",PT:"America/Los_Angeles",AKT:"America/Anchorage"};
 const offsets:Record<string,number>={EST:5,EDT:4,CST:6,CDT:5,MST:7,MDT:6,PST:8,PDT:7,AKST:9,AKDT:8,HST:10};
 const z=match[3]??"", offset=offsets[z], zone=zones[z];
 if(offset!==undefined)return now.getTime()>=Date.parse(raw.slice(0,10)+"T"+match[1]+":"+match[2]+":00Z")+offset*3600000;
 if(zone){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);const p=(t:string)=>parts.find(x=>x.type===t)?.value??"";return p("year")+"-"+p("month")+"-"+p("day")+" "+p("hour")+":"+p("minute")>=raw.slice(0,16);}
 }
 // Unknown time or zone: retain through the last plausible US calendar day.
 const last=new Intl.DateTimeFormat("en-CA",{timeZone:"Pacific/Honolulu",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);const p=(t:string)=>last.find(x=>x.type===t)?.value??"";
 return p("year")+"-"+p("month")+"-"+p("day")>raw.slice(0,10);
}
export function qualificationRank(data:Registry,id:string){const r=data.qualification.slice(1).find(a=>a[0]===id&&a[1]==="LAB-US-01 v0.2");if(!r||[r[3],r[4],r[5]].some(v=>v===undefined||v.trim()===""))return null;const lower=Number(r[3]),upper=Number(r[4]),coverage=Number(r[5]);return [lower,upper,coverage].every(Number.isFinite)&&lower>=0&&upper>=lower&&upper<=100&&coverage>0&&coverage<=100?{lower,upper,coverage,gate:r[2]??"UNKNOWN",tier:r[6]??"RESEARCH"}:null;}
export function metrics(data:Registry,now:Date){
 const a=data.opportunities, active=a.filter(o=>lifecycle(o,now)==="Active");
 return {total:a.length,research:active.filter(o=>o.state==="Research").length,ceiling:active.filter(o=>/^ceiling\s/i.test(o.basis)).reduce((n,o)=>n+(o.budget??0),0),due:active.filter(o=>{const d=daysLeft(o.deadline,now);return d!==null&&d>=0&&d<=7;}).length};
}
export function safeUrl(raw:string){try{const u=new URL(raw);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}

export const pursuitActions=["Archive","Restore","Shortlist","Pursue","Decline"] as const;
export type PursuitAction=(typeof pursuitActions)[number];

export function evidenceFor(data:Registry,id:string){return data.evidence.slice(1).filter(r=>r[0]===id).map(r=>({url:safeUrl(r[1]??""),origin:r[2]??"",status:r[3]??""}));}
export function submissionGroups(items:Opportunity[],now:Date){const groups=new Map<string,Opportunity[]>();for(const o of items){if(lifecycle(o,now)!=="Active"&&lifecycle(o,now)!=="Verification")continue;const kind=deadlineKind(o.deadline),key=kind==="Fixed"?o.deadline.slice(0,10):kind==="Rolling"?"Rolling":"Unknown";groups.set(key,[...(groups.get(key)??[]),o]);}return [...groups.entries()].sort(([a],[b])=>a.localeCompare(b));}

export function commercialMetrics(data:Registry,now:Date){const active=data.opportunities.filter(o=>lifecycle(o,now)==="Active");let rangeMin=0,rangeMax=0,rangeCount=0;for(const o of active){const match=/^range\s+(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/i.exec(o.basis.trim());if(match){const lo=Number(match[1]),hi=Number(match[2]);if(lo>=0&&hi>=lo&&o.budget===hi){rangeMin+=lo;rangeMax+=hi;rangeCount++;}}}const review=data.opportunities.filter(o=>["Active","Verification"].includes(lifecycle(o,now)));return {rangeMin,rangeMax,rangeCount,rolling:review.filter(o=>deadlineKind(o.deadline)==="Rolling").length,unknown:review.filter(o=>deadlineKind(o.deadline)==="Unknown").length};}
