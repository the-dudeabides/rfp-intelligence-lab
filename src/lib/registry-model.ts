export type Opportunity = { id:string; issuer:string; scope:string; type:string; deadline:string; budget:number|null; basis:string; state:string; notes:string; url:string };
export type Registry = { retrievedAt:string; opportunities:Opportunity[]; qualification:string[][]; runs:string[][]; sources:string[][] };
const str=(v:unknown)=>typeof v==="string"||typeof v==="number"?String(v):"";
function rows(v:unknown):unknown[][]{if(!Array.isArray(v)||!v.every(Array.isArray))throw Error("Unexpected registry schema");return v;}
export function parseRegistry(v:unknown):Registry {
 if(!v||typeof v!=="object")throw Error("Unexpected registry response");
 const x=v as Record<string,unknown>, r=rows(x["opportunities"]);
 const expected=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
 if(!expected.every((h,i)=>r[0]?.[i]===h))throw Error("Opportunity schema changed");
 const seen=new Set<string>();
 const opportunities=r.slice(1).filter(a=>str(a[0])).map(a=>{
 const id=str(a[0]);if(seen.has(id))throw Error("Duplicate opportunity ID");seen.add(id);
 const budget=typeof a[5]==="number"&&Number.isFinite(a[5])&&a[5]>=0?a[5]:null;
 return {id,issuer:str(a[1]),scope:str(a[2]),type:str(a[3]),deadline:str(a[4]),budget,basis:str(a[6]),state:str(a[7]),notes:str(a[8]),url:str(a[9])};
 });
 if(typeof x["retrievedAt"]!=="string"||!Number.isFinite(Date.parse(x["retrievedAt"])))throw Error("Missing retrieval timestamp");
 return {retrievedAt:x["retrievedAt"],opportunities,qualification:rows(x["qualification"]).map(a=>a.map(str)),runs:rows(x["runs"]).map(a=>a.map(str)),sources:rows(x["sources"]).map(a=>a.map(str))};
}
export function daysLeft(raw:string,now:Date):number|null{
 const m=/^(\d{4})-(\d{2})-(\d{2})(?:\s|$)/.exec(raw);if(!m)return null;
 const date=Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]));
 if(new Date(date).toISOString().slice(0,10)!==raw.slice(0,10))return null;
 const p=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"numeric",day:"numeric"}).formatToParts(now);
 const part=(t:string)=>Number(p.find(x=>x.type===t)?.value);
 return Math.round((date-Date.UTC(part("year"),part("month")-1,part("day")))/86400000);
}
export function isReview(o:Opportunity){return o.type==="RFP"&&["Research","Verifying","Qualified","Shortlisted","Pursuing"].includes(o.state);}
export function metrics(data:Registry,now:Date){
 const a=data.opportunities;
 return {total:a.length,research:a.filter(o=>o.state==="Research"&&o.type==="RFP").length,ceiling:a.filter(o=>o.state==="Research"&&o.type==="RFP"&&/^ceiling\s/i.test(o.basis)).reduce((n,o)=>n+(o.budget??0),0),due:a.filter(o=>{const d=daysLeft(o.deadline,now);return isReview(o)&&d!==null&&d>=0&&d<=7;}).length};
}
export function safeUrl(raw:string){try{const u=new URL(raw);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
