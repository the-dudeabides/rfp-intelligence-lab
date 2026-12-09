// Frozen reduced registry contract for supervised pilot. No mutation or network I/O.
export const registryHeaders={opportunities:["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"],qualification:["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"],runs:["Run ID","Date","Profile","Count","Notes"],sources:["Source ID","Category","Coverage"],activity:["ID","Version","Event","Run"],evidence:["ID","URL","Evidence origin","Verification status"]} as const;
type Key=keyof typeof registryHeaders;
export function registryIntegrity(input:Record<Key,unknown[][]>){
 const errors:string[]=[];
 for(const k of Object.keys(registryHeaders) as Key[]){const h=registryHeaders[k],r=input[k];if(!Array.isArray(r)||!Array.isArray(r[0])||r[0].length!==h.length||!h.every((v,i)=>r[0]?.[i]===v)||r.some(x=>!Array.isArray(x)||x.length>h.length))errors.push("Schema: "+k);}
 if(errors.length)return errors;
 const records=new Map<string,number>();
 for(const r of input.opportunities.slice(1)){const id=r[0];if(typeof id!=="string"||!id.trim()||records.has(id)||typeof r[10]!=="number"||!Number.isInteger(r[10])||r[10]<1){errors.push("Invalid or duplicate opportunity");continue;}records.set(id,r[10]);}
 const profiles=new Set<string>(),runIds=new Set<string>(),versions=new Map<string,number>();
 for(const r of input.runs.slice(1)){if(typeof r[0]!=="string"||!r[0]||runIds.has(r[0]))errors.push("Invalid or duplicate run");else runIds.add(r[0]);}
 for(const r of input.qualification.slice(1)){const id=String(r[0]),key=JSON.stringify([id,r[1]]);if(!records.has(id)||profiles.has(key)||typeof r[1]!=="string"||!r[1])errors.push("Invalid qualification identity");profiles.add(key);const [lo,hi,c]=r.slice(3,6);if(typeof lo!=="number"||typeof hi!=="number"||typeof c!=="number"||![lo,hi,c].every(Number.isFinite)||lo<0||hi>100||hi<lo||c<0||c>100||Math.abs(hi-lo-(100-c))>0.01||(["PRIORITY","STRONG"].includes(String(r[6]).toUpperCase())&&(r[2]!=="PASS"||c<80)))errors.push("Invalid qualification bounds or gates");}
 for(const r of input.evidence.slice(1)){if(!records.has(String(r[0])))errors.push("Orphan evidence");}
 for(const r of input.activity.slice(1)){const id=String(r[0]),v=r[1];if(!records.has(id)||typeof v!=="number"||!Number.isInteger(v)||v<1||v>(records.get(id)??0))errors.push("Invalid activity identity or version");else versions.set(id,Math.max(v,versions.get(id)??0));}
 for(const [id,v] of records)if(versions.get(id)!==v)errors.push("Missing current activity version");
 return errors;
}
