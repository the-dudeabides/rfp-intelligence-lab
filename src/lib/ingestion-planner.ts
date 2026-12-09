import { registryHeaders, registryIntegrity } from "./registry-integrity";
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
