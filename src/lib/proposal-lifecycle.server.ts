// Proposal persistence is independent of discovery and canonical decision writes.
import { emptyProposal, easternDay, nextProposal, validateProposal, type ProposalRecord } from "./proposal-lifecycle";
type Backend={supabaseUrl:string;supabaseServiceKey:string};
type Access={actor:string;account:string;canWrite:boolean;canonicalIds:ReadonlySet<string>};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
const maxBytes=16*1024;
async function readBody(req:Request):Promise<unknown>{
 const reader=req.body?.getReader();if(!reader)throw Error("Invalid body");
 let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error("Body too large");}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
export async function serveProposalLifecycle(req:Request,backend:Backend,access:Access,now=new Date()):Promise<Response>{
 if(req.method!=="GET"&&req.method!=="POST")return reply({error:"Method not allowed"},405);
 if(req.headers.get("X-RFP-Preference-Account")!==access.account)return reply({error:"Account changed; reload"},403);
 if(req.method==="POST"&&(req.headers.get("origin")!==new URL(req.url).origin||!access.canWrite))return reply({error:"Proposal write not allowed"},403);
 if(!backend.supabaseUrl||!backend.supabaseServiceKey)return reply({error:"Proposal persistence unavailable"},503);
 const today=easternDay(now);
 try{
  const base=new URL(backend.supabaseUrl.replace(/\/$/,"")+"/rest/v1/");
  if(base.protocol!=="https:")throw Error("Invalid backend");
  const auth={apikey:backend.supabaseServiceKey,Authorization:"Bearer "+backend.supabaseServiceKey};
  const getRows=async(id?:string):Promise<ProposalRecord[]>=>{
   const target=new URL("rfp_proposal_lifecycle",base);
   target.searchParams.set("select","opportunity_id,revision,record");
   target.searchParams.set("order","opportunity_id.asc");
   if(id)target.searchParams.set("opportunity_id","eq."+id);
   const result=await fetch(target,{headers:{...auth,Prefer:"count=exact"}});
   if(!result.ok)throw Error("Proposal repository unavailable");
   const rows:unknown=await result.json();
   if(!Array.isArray(rows))throw Error("Invalid rows");
   const count=result.headers.get("content-range")?.split("/").pop();
   if(!count||!/^\d+$/.test(count)||Number(count)!==rows.length)throw Error("Incomplete proposal repository");
   const seen=new Set<string>();
   return rows.map(row=>{
    const record=validateProposal(row.record,today);
    if(record.revision<1||row.opportunity_id!==record.opportunityId||row.revision!==record.revision||seen.has(record.opportunityId))throw Error("Inconsistent proposal row");
    seen.add(record.opportunityId);return record;
   });
  };
  if(req.method==="GET")return reply({records:await getRows(),canWrite:access.canWrite});
  if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"JSON required"},415);
  let proposed:ProposalRecord;
  try{proposed=validateProposal(await readBody(req),today);}catch{return reply({error:"Invalid proposal"},400);}
  if(!access.canonicalIds.has(proposed.opportunityId))return reply({error:"Canonical opportunity unavailable"},404);
  const rows=await getRows(proposed.opportunityId);
  if(rows.length>1)throw Error("Duplicate proposal");
  const previous=rows[0]??emptyProposal(proposed.opportunityId);
  if(previous.revision!==proposed.revision)return reply({error:"Proposal changed; refresh"},409);
  // Ordinary editor can claim or release its own ownership, never impersonate another account.
  if(proposed.ownerId!==previous.ownerId&&!((proposed.ownerId===access.account&&previous.ownerId===null)||(proposed.ownerId===null&&previous.ownerId===access.account)))return reply({error:"Invalid owner assignment"},403);
  // Binding correspondence is reserved for a separately verified provider adapter.
  if(proposed.correspondenceRef!==previous.correspondenceRef)return reply({error:"Correspondence must be verified separately"},403);
  if(proposed.lastFollowUpOn!==previous.lastFollowUpOn)return reply({error:"Follow-up recording requires verified correspondence"},403);
  let next:ProposalRecord;
  try{next=nextProposal(previous,proposed,proposed.revision,today);}catch{return reply({error:"Invalid proposal transition"},400);}
  const result=await fetch(new URL("rpc/rfp_save_proposal",base),{method:"POST",headers:{...auth,"Content-Type":"application/json"},body:JSON.stringify({p_opportunity_id:next.opportunityId,p_expected_revision:previous.revision,p_record:next,p_actor:access.actor})});
  if(!result.ok){const err=await result.json().catch(()=>null);if(result.status===409||err?.code==="40001")return reply({error:"Proposal changed; refresh"},409);throw Error("Save unconfirmed");}
  const saved=validateProposal(await result.json(),today);
  if(JSON.stringify(saved)!==JSON.stringify(next))throw Error("Unverified proposal receipt");
  return reply({record:saved});
 }catch{return reply({error:"Proposal persistence unavailable. Refresh before retrying."},503);}
}
