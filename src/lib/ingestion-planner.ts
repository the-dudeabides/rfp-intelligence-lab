import { registryHeaders, registryIntegrity } from "./registry-integrity.ts";
export type Snapshot=Parameters<typeof registryIntegrity>[0];
type Cell=string|number;
export type InsertBundle={opportunity:Cell[];qualification:Cell[];evidence:Cell[];activity:Cell[];run:Cell[]};
type Target="opportunities"|"qualification"|"evidence"|"activity"|"runs";
export type Plan={status:"INSERT"|"IDENTICAL_NOOP"|"BLOCKED";reason:string;appends:{target:Target;row:Cell[]}[]};
const blocked=(reason:string):Plan=>({status:"BLOCKED",reason,appends:[]});
const normalized=(r:unknown[],width:number)=>Array.from({length:width},(_,i)=>r[i]??"");
const same=(a:unknown[],b:unknown[],w:number)=>JSON.stringify(normalized(a,w))===JSON.stringify(normalized(b,w));
const url=(v:unknown)=>{try{const u=new URL(String(v));return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}};
const validText=(v:unknown)=>typeof v==="string"&&v.trim().length>0;
export function planInsert(snapshot:Snapshot,bundle:InsertBundle):Plan{
 if(registryIntegrity(snapshot).length)return blocked("Invalid baseline integrity");
 if(!bundle||typeof bundle!=="object")return blocked("Invalid bundle");
 const entries:{target:Target;row:Cell[]}[]=[{target:"opportunities",row:bundle.opportunity},{target:"qualification",row:bundle.qualification},{target:"evidence",row:bundle.evidence},{target:"activity",row:bundle.activity},{target:"runs",row:bundle.run}];
 if(entries.some(({target,row})=>!Array.isArray(row)||row.length!==registryHeaders[target].length||row.some(v=>typeof v!=="string"&&(typeof v!=="number"||!Number.isFinite(v)))))return blocked("Invalid row shape");
 const o=bundle.opportunity,q=bundle.qualification,e=bundle.evidence,a=bundle.activity,r=bundle.run,id=o[0],run=r[0];
 if(typeof id!=="string"||!/^RFP-[A-Za-z0-9_-]{1,180}$/.test(id)||!validText(o[1])||!validText(o[2])||!validText(o[3])||o[10]!==1||!["Research","Verifying","Market intelligence"].includes(String(o[7]))||!url(o[9]))return blocked("Invalid new opportunity");
 if(typeof run!=="string"||!/^RFP-RUN-[A-Za-z0-9_-]+$/.test(run)||r[3]!==1||!/^\d{4}-\d{2}-\d{2}$/.test(String(r[1]))||!validText(r[4]))return blocked("Invalid run");
 if(q[0]!==id||e[0]!==id||a[0]!==id||a[1]!==1||a[3]!==run||e[2]!==run||q[1]!==r[2]||!validText(q[1])||!url(e[1])||!validText(e[3])||!validText(q[7])||!validText(a[2])||String(a[2]).startsWith("APP:"))return blocked("Invalid ownership or provenance");
 if(!["UNKNOWN","PASS","FAIL"].includes(String(q[2])))return blocked("Invalid gate summary");
 const lo=q[3],hi=q[4],cov=q[5];
 if(typeof lo!=="number"||typeof hi!=="number"||typeof cov!=="number"||lo>cov)return blocked("Invalid scoring");
 const tier=q[2]==="FAIL"?"NO-BID":q[2]!=="PASS"||cov<80?"RESEARCH":lo>=85?"PRIORITY":lo>=70?"STRONG":lo>=50?"RESEARCH":"LOW";
 if(q[6]!==tier)return blocked("Tier mismatch");
 if(o[5]===""&&String(o[6]).startsWith("ceiling "))return blocked("Budget basis mismatch");
 if(o[5]!==""&&(typeof o[5]!=="number"||o[5]<0||!/^ceiling |^range |^fixed /i.test(String(o[6]))))return blocked("Unsupported numeric budget");
 const existing=entries.map(({target,row})=>snapshot[target].slice(1).filter(x=>x[0]===row[0]));
 if(existing.some(x=>x.length)){
  if(existing.every((x,i)=>x.length===1&&same(x[0]!,entries[i]!.row,registryHeaders[entries[i]!.target].length)))return {status:"IDENTICAL_NOOP",reason:"All five rows already committed identically",appends:[]};
  return blocked("Existing identity, partial commit or conflicting replay");
 }
 // Canonical ID is the primary key. Conservative same-issuer/scope screening; upstream aliases need research.
 const norm=(v:unknown)=>String(v).toLowerCase().replace(/[^a-z0-9]/g,"");
 if(snapshot.opportunities.slice(1).some(x=>norm(x[1])===norm(o[1])&&norm(x[2])===norm(o[2])))return blocked("Possible duplicate issuer and scope");
 const next={...snapshot};for(const {target,row} of entries)next[target]=[...snapshot[target],row.slice()];
 if(registryIntegrity(next).length)return blocked("Proposed registry fails integrity");
 return {status:"INSERT",reason:"Validated append-only plan; not authorization to write",appends:entries.map(({target,row})=>({target,row:row.slice()}))};
}

export type RevisionBundle={expected:Cell[];opportunity:Cell[];evidence:Cell[];activity:Cell[];run:Cell[];kind:"amendment"|"closure";verifiedByResearch:boolean};
export type RevisionPlan={status:"UPDATE"|"IDENTICAL_NOOP"|"BLOCKED";reason:string;replacement?:{id:string;expected:Cell[];row:Cell[]};appends:{target:Target;row:Cell[]}[]};
const denyRevision=(reason:string):RevisionPlan=>({status:"BLOCKED",reason,appends:[]});
const rowValid=(target:Target,row:Cell[])=>Array.isArray(row)&&row.length===registryHeaders[target].length&&row.every(v=>typeof v==="string"||(typeof v==="number"&&Number.isFinite(v)));
const runValid=(r:Cell[],count:number)=>rowValid("runs",r)&&typeof r[0]==="string"&&/^RFP-RUN-[A-Za-z0-9_-]+$/.test(r[0])&&/^\d{4}-\d{2}-\d{2}$/.test(String(r[1]))&&validText(r[2])&&r[3]===count&&validText(r[4]);
export function planZeroRun(snapshot:Snapshot,row:Cell[]):Plan{
 if(registryIntegrity(snapshot).length||!runValid(row,0))return blocked("Invalid baseline or zero-result run");
 const old=snapshot.runs.slice(1).filter(r=>r[0]===row[0]);
 if(old.length)return old.length===1&&same(old[0]!,row,5)?{status:"IDENTICAL_NOOP",reason:"Run already recorded",appends:[]}:blocked("Run ID conflict");
 return {status:"INSERT",reason:"Record completed zero-result run only",appends:[{target:"runs",row:row.slice()}]};
}
export function planRevision(snapshot:Snapshot,b:RevisionBundle):RevisionPlan{
 if(registryIntegrity(snapshot).length)return denyRevision("Invalid baseline integrity");
 if(!b||!["amendment","closure"].includes(b.kind)||b.verifiedByResearch!==true)return denyRevision("Research verification required");
 if(!rowValid("opportunities",b.expected)||!rowValid("opportunities",b.opportunity)||!rowValid("evidence",b.evidence)||!rowValid("activity",b.activity)||!runValid(b.run,0))return denyRevision("Invalid revision shape");
 const old=b.expected,n=b.opportunity,id=old[0],v=old[10],run=b.run[0];
 if(typeof id!=="string"||!/^RFP-[A-Za-z0-9_-]{1,180}$/.test(id)||typeof v!=="number"||!Number.isInteger(v)||v<1||n[0]!==id||n[1]!==old[1]||n[3]!==old[3]||n[10]!==v+1||!url(n[9]))return denyRevision("Identity or version changed incorrectly");
 if(b.evidence[0]!==id||b.evidence[2]!==run||!url(b.evidence[1])||!validText(b.evidence[3])||b.activity[0]!==id||b.activity[1]!==v+1||b.activity[3]!==run||!validText(b.activity[2])||String(b.activity[2]).startsWith("APP:"))return denyRevision("Invalid revision provenance");
 if(b.kind==="closure"?n[7]!=="Closed":!["Research","Verifying","Market intelligence"].includes(String(n[7])))return denyRevision("Unsupported intelligence disposition");
 if(!["Research","Verifying","Market intelligence"].includes(String(old[7])) || old[8]!==n[8])return denyRevision("Preserve existing manual disposition");
 if(n[5]!==old[5]||n[6]!==old[6])return denyRevision("Budget changes require separate validated contract");
 if(same(old.slice(0,10),n.slice(0,10),10))return denyRevision("No material opportunity change");
 const current=snapshot.opportunities.slice(1).filter(r=>r[0]===id);
 const existingRun=snapshot.runs.slice(1).filter(r=>r[0]===run);
 const evidence=snapshot.evidence.slice(1).filter(r=>r[2]===run),activity=snapshot.activity.slice(1).filter(r=>r[3]===run);
 if(existingRun.length||evidence.length||activity.length){
  if(current.length===1&&same(current[0]!,n,11)&&existingRun.length===1&&same(existingRun[0]!,b.run,5)&&evidence.length===1&&same(evidence[0]!,b.evidence,4)&&activity.length===1&&same(activity[0]!,b.activity,4))return {status:"IDENTICAL_NOOP",reason:"Revision already committed",appends:[]};
  return denyRevision("Partial or conflicting revision replay");
 }
 if(current.length!==1||!same(current[0]!,old,11))return denyRevision("Stale expected opportunity");
 const next={...snapshot,opportunities:snapshot.opportunities.map((r,i)=>i&&r[0]===id?n.slice():r),evidence:[...snapshot.evidence,b.evidence],activity:[...snapshot.activity,b.activity],runs:[...snapshot.runs,b.run]};
 if(registryIntegrity(next).length)return denyRevision("Proposed registry fails integrity");
 return {status:"UPDATE",reason:"Verified revision plan; not authorization to write",replacement:{id,expected:old.slice(),row:n.slice()},appends:[{target:"evidence",row:b.evidence.slice()},{target:"activity",row:b.activity.slice()},{target:"runs",row:b.run.slice()}]};
}
