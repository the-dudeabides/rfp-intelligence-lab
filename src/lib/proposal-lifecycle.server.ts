// Proposal persistence is independent of discovery and canonical decision writes.
import { emptyProposal, easternDay, nextProposal, validateProposal, type ProposalRecord } from "./proposal-lifecycle";
import {carryProposalDetails, validateProposalDetails,validateDetailsUpdate,validateVerifiedHistory,type ProposalDetails,type VerifiedCorrespondenceEvent} from "./proposal-lifecycle-details";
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
export async function serveProposalLifecycle(req:Request,backend:Backend,access:Access,now=new Date(),detailsEnabled=false):Promise<Response>{
 if(req.method!=="GET"&&req.method!=="POST")return reply({error:"Method not allowed"},405);
 if(req.headers.get("X-RFP-Preference-Account")!==access.account)return reply({error:"Account changed; reload"},403);
 if(req.method==="POST"&&(req.headers.get("origin")!==new URL(req.url).origin||!access.canWrite))return reply({error:"Proposal write not allowed"},403);
 if(!backend.supabaseUrl||!backend.supabaseServiceKey)return reply({error:"Proposal persistence unavailable"},503);
 const today=easternDay(now);
 try{
  const base=new URL(backend.supabaseUrl.replace(/\/$/,"")+"/rest/v1/");
  if(base.protocol!=="https:")throw Error("Invalid backend");
  const auth={apikey:backend.supabaseServiceKey,Authorization:"Bearer "+backend.supabaseServiceKey};
  const getTable=async(table:string,select:string,order:string,id?:string):Promise<Record<string,unknown>[]>=>{
   const target=new URL(table,base);
   target.searchParams.set("select",select);
   target.searchParams.set("order",order);
   if(id)target.searchParams.set("opportunity_id","eq."+id);
   const result=await fetch(target,{headers:{...auth,Prefer:"count=exact"}});
   if(!result.ok)throw Error("Proposal repository unavailable");
   const rows:unknown=await result.json();
   if(!Array.isArray(rows))throw Error("Invalid rows");
   const count=result.headers.get("content-range")?.split("/").pop();
   if(!count||!/^\d+$/.test(count)||Number(count)!==rows.length)throw Error("Incomplete proposal repository");
   return rows.map(row=>{if(!row||typeof row!=="object"||Array.isArray(row))throw Error("Invalid repository row");return row as Record<string,unknown>;});
  };
  const getRows=async(id?:string):Promise<ProposalRecord[]>=>{
   const rows=await getTable("rfp_proposal_lifecycle","opportunity_id,revision,record","opportunity_id.asc",id);
   const seen=new Set<string>();
   return rows.map(row=>{
    const record=validateProposal(row['record'],today);
    if(record.revision<1||row['opportunity_id']!==record.opportunityId||row['revision']!==record.revision||seen.has(record.opportunityId))throw Error("Inconsistent proposal row");
    seen.add(record.opportunityId);return record;
   });
  };
  const getExtras=async(records:ProposalRecord[],id?:string)=>{
   const [sidecars,history]=await Promise.all([
    getTable("rfp_proposal_details","opportunity_id,base_revision,details","opportunity_id.asc",id),
    getTable("rfp_proposal_verified_history","opportunity_id,base_revision,receipt_ref,kind,occurred_on","opportunity_id.asc,occurred_on.asc,receipt_ref.asc",id)
   ]);
   const byId=new Map(records.map(r=>[r.opportunityId,r]));
   const extras=new Map<string,{opportunityId:string;details:ProposalDetails|null;history:VerifiedCorrespondenceEvent[]}>(records.map(r=>[r.opportunityId,{opportunityId:r.opportunityId,details:null,history:[]} ]));
   const seen=new Set<string>(),receipts=new Set<string>();
   for(const row of sidecars){
    const key=String(row['opportunity_id']),record=byId.get(key),entry=extras.get(key);
    if(!record||!entry||seen.has(key)||row['base_revision']!==record.revision||row['opportunity_id']!==key)throw Error("Sidecar reconciliation required");
    const checked=validateProposalDetails(record,row['details'],today);if(!checked)throw Error("Missing sidecar");
    seen.add(key);entry.details=checked;
   }
   for(const row of history){
    const key=String(row['opportunity_id']),record=byId.get(key),entry=extras.get(key);
    if(!record||!entry||row['opportunity_id']!==key||typeof row['base_revision']!=="number"||!Number.isInteger(row['base_revision'])||row['base_revision']<1||row['base_revision']>record.revision||typeof row['receipt_ref']!=="string"||!/^[A-Za-z0-9_-]{16,128}$/.test(row['receipt_ref'])||receipts.has(row['receipt_ref']))throw Error("History reconciliation required");
    receipts.add(row['receipt_ref']);entry.history.push(...validateVerifiedHistory(record,[{receiptRef:row['receipt_ref'],kind:row['kind'],occurredOn:row['occurred_on']}],today));
   }
   for(const [key,entry] of extras)entry.history=validateVerifiedHistory(byId.get(key)!,entry.history,today);
   return extras;
  };
  if(req.method==="GET"){
   const records=await getRows();
   if(!detailsEnabled)return reply({records,canWrite:access.canWrite});
   const extras=await getExtras(records);
   return reply({records,canWrite:access.canWrite,detailsV2:[...extras.values()]});
  }
  if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"JSON required"},415);
  let proposed:ProposalRecord,detailInput:unknown=undefined;
  try{
   const body=await readBody(req);
   if(body&&typeof body==="object"&&"record" in body&&"details" in body){
    if(!detailsEnabled||Object.keys(body).length!==2)throw Error("V2 disabled");
    proposed=validateProposal(body.record,today);detailInput=body.details;
    if(detailInput===undefined||detailInput===null)throw Error("Explicit details required");
   }else proposed=validateProposal(body,today);
  }catch{return reply({error:"Invalid proposal"},400);}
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
  let nextDetails:ProposalDetails|null=null;
  if(detailsEnabled){
   const extras=await getExtras(rows,proposed.opportunityId);
   const previousDetails=extras.get(proposed.opportunityId)?.details??null;
   if(detailInput!==undefined||previousDetails){
    // Ordinary base edits preserve the verified details. A changed canonical status
    // explicitly selects the corresponding base stage, never infers approval or shortlist.
    const carried=previousDetails?carryProposalDetails(previousDetails,next):null;
    try{nextDetails=validateDetailsUpdate(previous,previousDetails,next,detailInput!==undefined?detailInput:carried,today);}catch{return reply({error:"Invalid or stale proposal details; refresh"},409);}
   }
  }
  const result=await fetch(new URL(nextDetails?"rpc/rfp_save_proposal_details_v2":"rpc/rfp_save_proposal",base),{method:"POST",headers:{...auth,"Content-Type":"application/json"},body:JSON.stringify({p_opportunity_id:next.opportunityId,p_expected_revision:previous.revision,p_record:next,...(nextDetails?{p_details:nextDetails}:{}),p_actor:access.actor})});
  if(!result.ok){const err=await result.json().catch(()=>null);if(result.status===409||["40001","RFP01","RFP02"].includes(err?.code))return reply({error:"Proposal changed; refresh"},409);throw Error("Save unconfirmed");}
  const receipt=await result.json();
  const saved=validateProposal(nextDetails?receipt.record:receipt,today);
  if(JSON.stringify(saved)!==JSON.stringify(next))throw Error("Unverified proposal receipt");
  if(nextDetails){
   if(!receipt||Object.keys(receipt).length!==2)throw Error("Unexpected receipt fields");
   const checked=validateProposalDetails(saved,receipt.details,today);
   if(JSON.stringify(checked)!==JSON.stringify(nextDetails))throw Error("Unverified details receipt");
   return reply({record:saved,details:checked});
  }
  return reply({record:saved});
 }catch{return reply({error:"Proposal persistence unavailable. Refresh before retrying."},503);}
}
