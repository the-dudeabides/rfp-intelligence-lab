import {useState} from "react";
import {allowedProposalStages,proposalDetailsSchema,validateProposalDetails,submissionMethods,type ProposalDetails,type ProposalStage,} from "@/lib/proposal-lifecycle-details";
import type {ProposalRecord} from "@/lib/proposal-lifecycle";
const stageLabels:Record<ProposalStage,string>={"in-development":"In development","awaiting-approval":"Awaiting approval","ready-to-submit":"Ready to submit","submitted":"Submitted","awaiting-decision":"Awaiting decision","shortlisted":"Shortlisted","won":"Won","lost":"Lost","withdrawn":"Withdrawn"};
const methodLabels={email:"Email","issuer-portal":"Issuer portal","in-person":"In person",postal:"Postal",other:"Other"} as const;
type Props={record:ProposalRecord;authoritativeDetails:ProposalDetails|null;today:string;canWrite:boolean;save:(candidate:ProposalDetails,expectedBaseRevision:number)=>Promise<{record:ProposalRecord;details:ProposalDetails}>};
// Mount only after an authenticated v2 read with verified sidecar authority;
// no local storage, no write-on-render and no fake fallback. Parent must remount
// on account/revision changes and independently verify the atomic save receipt.
export function ProposalDetailsEditor(props:Props){
 const {record,authoritativeDetails,today,canWrite,save}=props;
 const [stage,setStage]=useState<ProposalStage| "">(authoritativeDetails?.stage??"");
 const [method,setMethod]=useState<ProposalDetails["submissionMethod"]>(authoritativeDetails?.submissionMethod??null);
 const [document,setDocument]=useState(authoritativeDetails?.proposalDocumentUrl??"");
 const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState(false);
 let invalid=false;try{validateProposalDetails(record,authoritativeDetails,today);}catch{invalid=true;}
 const terminal=["won","lost","withdrawn"].includes(record.status);
 const disabled=!canWrite||busy||uncertain||saved||terminal||invalid;
 async function submit(){
  if(disabled)return;
  setError("");
  let candidate:ProposalDetails;
  try{candidate=proposalDetailsSchema.parse({opportunityId:record.opportunityId,baseRevision:record.revision+1,stage,submissionMethod:method,proposalDocumentUrl:document||null});validateProposalDetails({...record,revision:record.revision+1},candidate,today);}catch{setError("Choose a compatible stage and a canonical restricted document link.");return;}
  setBusy(true);
  try{
   const receipt=await save(candidate,record.revision);
   if(receipt.record.opportunityId!==record.opportunityId||receipt.record.revision!==record.revision+1||receipt.record.status!==record.status)throw Error("Incorrect base receipt");
   const checked=validateProposalDetails(receipt.record,receipt.details,today);
   if(!checked||JSON.stringify(checked)!==JSON.stringify(candidate))throw Error("Incorrect detail receipt");
   setSaved(true);
  }catch{setUncertain(true);setError("Save not confirmed. Refresh authoritative records before retrying.");}
  finally{setBusy(false);}
 }
 if(invalid)return <p role="alert">Proposal details require reconciliation. No edits are available.</p>;
 return <section className="space-y-3 rounded-lg border p-3" aria-label="Additional proposal details">
  <h3 className="font-semibold">Proposal stage and submission details</h3>
  {!authoritativeDetails&&<p className="text-sm">No additional stage or submission method has been recorded.</p>}
  <form onSubmit={e=>{e.preventDefault();void submit();}}>
   <fieldset className="grid gap-3 sm:grid-cols-2" disabled={disabled}>
    <label>Proposal stage<select className="block w-full rounded border p-2" value={stage} onChange={e=>setStage(e.target.value as ProposalStage|"")}><option value="">Select stage</option>{allowedProposalStages(record.status).map(s=><option key={s} value={s}>{stageLabels[s]}</option>)}</select></label>
    <label>Actual submission method<select className="block w-full rounded border p-2" value={method??""} disabled={disabled||!record.submittedOn||Boolean(authoritativeDetails?.submissionMethod)} onChange={e=>setMethod((e.target.value||null) as ProposalDetails["submissionMethod"])}><option value="">Not recorded</option>{submissionMethods.map(m=><option key={m} value={m}>{methodLabels[m]}</option>)}</select></label>
    <label className="sm:col-span-2">Restricted proposal document link<input className="block w-full rounded border p-2" type="url" value={document} onChange={e=>setDocument(e.target.value)} maxLength={2048} placeholder="https://docs.google.com/document/d/…/edit"/></label>
    <button className="rounded border px-3 py-2" type="submit">Save additional details</button>
   </fieldset>
  </form>
  {authoritativeDetails?.proposalDocumentUrl&&<a href={authoritativeDetails.proposalDocumentUrl} rel="noreferrer noopener" target="_blank">Open recorded proposal document</a>}
  {error&&<p role="alert">{error}</p>}{saved&&<p role="status">Details saved. Refresh to continue editing.</p>}
  {terminal&&<p className="text-sm">Terminal proposals require a separately audited correction.</p>}
 </section>;
}