// Account preferences are separate from canonical registry data. Credentials stay server-side.
import {readPresets,type FilterPreset} from "./saved-filter-presets";
export type PreferenceState={revision:number;presets:FilterPreset[]};
export type PreferenceBackend={supabaseUrl:string;supabaseServiceKey:string};
const maxBytes=96*1024;
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const response=(body:unknown,status=200)=>Response.json(body,{status,headers});
export async function accountPreferenceKey(email:string):Promise<string>{
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("rfp-account-filter-preferences-v2:"+email.trim().toLowerCase()));
 return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}
function validRevision(v:unknown):v is number{return typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<2147483647;}
function rowState(row:unknown):PreferenceState{
 if(!row||typeof row!=="object")throw Error("Invalid preference state");
 const r=row as Record<string,unknown>;
 if(!validRevision(r['revision'])||r['revision']===0||!Array.isArray(r['presets']))throw Error("Invalid preference state");
 return {revision:r['revision'],presets:readPresets(JSON.stringify(r['presets']))};
}
export async function serveAccountFilterPresets(req:Request,email:string,backend:PreferenceBackend):Promise<Response>{
 if(req.method!=="GET"&&req.method!=="POST")return response({error:"Method not allowed"},405);
 if(req.method==="POST"&&req.headers.get("origin")!==new URL(req.url).origin)return response({error:"Invalid origin"},403);
 if(!backend.supabaseUrl||!backend.supabaseServiceKey)return response({error:"Account presets unavailable"},503);
 try{
  const account=await accountPreferenceKey(email);
  const url=new URL(backend.supabaseUrl.replace(/\/$/,"")+"/rest/v1/rfp_filter_preferences");
  if(url.protocol!=="https:")throw Error("Invalid preference backend");
  const auth={apikey:backend.supabaseServiceKey,Authorization:"Bearer "+backend.supabaseServiceKey};
  const filter=new URL(url);filter.searchParams.set("account_key","eq."+account);filter.searchParams.set("select","revision,presets");
  const load=async():Promise<PreferenceState>=>{
   const result=await fetch(filter,{headers:auth});if(!result.ok)throw Error("Preferences unavailable");
   const rows:unknown=await result.json();if(!Array.isArray(rows)||rows.length>1)throw Error("Invalid preference state");
   return rows.length===0?{revision:0,presets:[]}:rowState(rows[0]);
  };
  if(req.method==="GET")return response(await load());
  if(!req.headers.get("content-type")?.startsWith("application/json"))return response({error:"JSON required"},415);
  // Read a bounded stream, including chunked requests.
  const reader=req.body?.getReader();if(!reader)return response({error:"Invalid presets"},400);
  let size=0;const chunks:Uint8Array[]=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return response({error:"Presets too large"},413);}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}
  let revision:number,presets:FilterPreset[];
  try{const body=JSON.parse(new TextDecoder().decode(bytes));if(!body||!validRevision(body.revision)||!Array.isArray(body.presets)||Object.keys(body).some(k=>k!=="revision"&&k!=="presets"))throw Error();revision=body.revision;presets=readPresets(JSON.stringify(body.presets));}
  catch{return response({error:"Invalid presets"},400);}
  const next={revision:revision+1,presets,updated_at:new Date().toISOString()};
  const writeUrl=new URL(revision===0?url:filter);if(revision!==0)writeUrl.searchParams.set("revision","eq."+revision);
  const result=await fetch(writeUrl,{method:revision===0?"POST":"PATCH",headers:{...auth,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(revision===0?{account_key:account,...next}:next)});
  if(revision===0&&result.status===409)return response({error:"Presets changed on another device",...await load()},409);
  if(!result.ok)throw Error("Preferences unavailable");
  const rows:unknown=await result.json();if(!Array.isArray(rows)||rows.length>1)throw Error("Invalid preference state");
  if(!rows.length)return response({error:"Presets changed on another device",...await load()},409);
  return response(rowState(rows[0]));
 }catch{return response({error:"Account presets unavailable. Try again later."},503);}
}
