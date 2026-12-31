import {z} from "zod";
import {validateProposal,type ProposalRecord} from "./proposal-lifecycle";

// Additive v2 sidecar contract. No persistence, email or discovery authority is
// conferred by this module. A managed transactional RPC must enforce it too.
export const proposalStages=["in-development","awaiting-approval","ready-to-submit","submitted","awaiting-decision","shortlisted","won","lost","withdrawn"] as const;
export const submissionMethods=["email","issuer-portal","in-person","postal","other"] as const;
export type ProposalStage=typeof proposalStages[number];
const stageMap:Record<ProposalRecord["status"],readonly ProposalStage[]>={draft:["in-development","awaiting-approval","ready-to-submit"],submitted:["submitted","awaiting-decision","shortlisted"],won:["won"],lost:["lost"],withdrawn:["withdrawn"]};
export function allowedProposalStages(status:ProposalRecord["status"]){return stageMap[status];}
const stages=z.enum(proposalStages);
const opaque=z.string().min(1).max(256).regex(/^[A-Za-z0-9:_-]+$/);
const link=z.string().max(2048).refine(value=>{
 try{
  const u=new URL(value);
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||u.search)return false;
  const docs=u.hostname==="docs.google.com"&&/^\/document\/d\/[A-Za-z0-9_-]+\/edit$/.test(u.pathname);
  const drive=u.hostname==="drive.google.com"&&/^\/file\/d\/[A-Za-z0-9_-]+\/view$/.test(u.pathname);
  return (docs||drive)&&value===u.href;
 }catch{return false;}
},"Use a canonical restricted Google Docs or Drive file link (no query or fragment).");
export const proposalDetailsSchema=z.object({
 opportunityId:z.string().trim().min(1).max(256),baseRevision:z.number().int().min(1),
 stage:stages,submissionMethod:z.enum(submissionMethods).nullable(),
 proposalDocumentUrl:link.nullable()
}).strict();
export type ProposalDetails=z.infer<typeof proposalDetailsSchema>;
// Null is an authoritative absence (legacy record); stale metadata is not an
// empty sidecar. Never guess an approval, shortlisting, method, or document.
export function validateProposalDetails(record:ProposalRecord,details:unknown,today:string):ProposalDetails|null{
 const base=validateProposal(record,today);
 if(details===null)return null;
 const d=proposalDetailsSchema.parse(details);
 if(d.opportunityId!==base.opportunityId||d.baseRevision!==base.revision)throw Error("Proposal details require reconciliation");
 if(!stageMap[base.status].includes(d.stage))throw Error("Stage disagrees with authoritative proposal status");
 if(d.submissionMethod!==null&&!base.submittedOn)throw Error("Actual method requires recorded submission");
 return d;
}
export function validateDetailsUpdate(previous:ProposalRecord,previousDetails:unknown,next:ProposalRecord,input:unknown,today:string){
 const prior=validateProposalDetails(previous,previousDetails,today);
 const verified=validateProposalDetails(next,input,today);
 if(!verified||next.opportunityId!==previous.opportunityId||next.revision!==previous.revision+1)throw Error("Invalid proposal detail revision");
 if(previous.submittedOn&&prior?.submissionMethod&&verified.submissionMethod!==prior.submissionMethod)throw Error("Recorded submission method cannot be rewritten");
 if(["won","lost","withdrawn"].includes(previous.status)&&(!prior||prior.stage!==verified.stage||prior.submissionMethod!==verified.submissionMethod||prior.proposalDocumentUrl!==verified.proposalDocumentUrl))throw Error("Terminal details require audited correction");
 return verified;
}
// Browser-visible minimal verified history projection. No mailbox tokens,
// provider/thread IDs, message content, recipients, or auto-send capability.
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const n=Date.parse(s+"T00:00:00Z");return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s});
const event=z.object({receiptRef:opaque,kind:z.enum(["issuer-submission","issuer-response","verified-follow-up"]),occurredOn:day}).strict();
export type VerifiedCorrespondenceEvent=z.infer<typeof event>;
export function validateVerifiedHistory(record:ProposalRecord,history:unknown,today:string){
 const base=validateProposal(record,today);
 const rows=z.array(event).max(500).parse(history);
 const refs=new Set<string>();
 for(const row of rows){
  if(refs.has(row.receiptRef)||!base.submittedOn||row.occurredOn<base.submittedOn||row.occurredOn>today||(row.kind==="issuer-submission"&&row.occurredOn!==base.submittedOn)||(row.kind==="verified-follow-up"&&base.resolvedOn&&row.occurredOn>base.resolvedOn))throw Error("Correspondence history requires reconciliation");
  refs.add(row.receiptRef);
 }
 if(rows.filter(x=>x.kind==="issuer-submission").length>1)throw Error("Multiple original submissions require reconciliation");
 return rows;
}

export const proposalStageLabels:Record<ProposalStage,string>={"in-development":"In development","awaiting-approval":"Awaiting approval","ready-to-submit":"Ready to submit","submitted":"Submitted","awaiting-decision":"Awaiting decision","shortlisted":"Shortlisted","won":"Won","lost":"Lost","withdrawn":"Withdrawn"};
export function carryProposalDetails(previous:ProposalDetails,next:ProposalRecord):ProposalDetails{
 return {...previous,baseRevision:next.revision,stage:allowedProposalStages(next.status).includes(previous.stage)?previous.stage:allowedProposalStages(next.status)[0]!};
}
export type ProposalExtra={opportunityId:string;details:ProposalDetails|null;history:VerifiedCorrespondenceEvent[]};
export function readProposalExtras(body:unknown,records:readonly ProposalRecord[],today:string):Map<string,ProposalExtra>|null{
 if(!body||typeof body!=="object"||!("detailsV2" in body))return null;
 if(!Array.isArray(body.detailsV2)||body.detailsV2.length!==records.length)throw Error("Incomplete details response");
 const base=new Map(records.map(r=>[r.opportunityId,r]));
 const result=new Map<string,ProposalExtra>();
 const receipts=new Set<string>();
 for(const entry of body.detailsV2){
  if(!entry||typeof entry!=="object"||Object.keys(entry).length!==3||typeof entry.opportunityId!=="string"||!("details" in entry)||!("history" in entry)||result.has(entry.opportunityId))throw Error("Invalid details response");
  const r=base.get(entry.opportunityId);if(!r)throw Error("Mismatched details response");
  const history=validateVerifiedHistory(r,entry.history,today);
  for(const event of history){if(receipts.has(event.receiptRef)||!/^[A-Za-z0-9_-]{16,128}$/.test(event.receiptRef))throw Error("Invalid history receipt");receipts.add(event.receiptRef);}
  result.set(r.opportunityId,{opportunityId:r.opportunityId,details:validateProposalDetails(r,entry.details,today),history});
 }
 return result;
}
