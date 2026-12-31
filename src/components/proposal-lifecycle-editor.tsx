import { useState } from "react";
import { nextProposal, validateProposal, type ProposalRecord, type ProposalStatus } from "@/lib/proposal-lifecycle";

type SaveProposal=(candidate:ProposalRecord,expectedRevision:number)=>Promise<ProposalRecord>;
const labels:Record<ProposalStatus,string>={draft:"In development",submitted:"Submitted / awaiting decision",won:"Won",lost:"Lost",withdrawn:"Withdrawn"};
const allowed:Record<ProposalStatus,readonly ProposalStatus[]>={draft:["draft","submitted","withdrawn"],submitted:["submitted","won","lost","withdrawn"],won:["won"],lost:["lost"],withdrawn:["withdrawn"]};
// Controlled editor: a real authenticated repository owns persistence and revision.
// Mount with key=opportunityId+revision; never mount for unknown/unavailable data.
export function ProposalLifecycleEditor({record,today,save,account,externalDisabled=false}:{record:ProposalRecord;today:string;save:SaveProposal;account?:string;externalDisabled?:boolean}) {
 const [value,setValue]=useState(record);
 const [busy,setBusy]=useState(false);
 const [uncertain,setUncertain]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const terminal=["won","lost","withdrawn"].includes(record.status);
 const resolving=["won","lost","withdrawn"].includes(value.status);
 const patch=(p:Partial<ProposalRecord>)=>{setValue(v=>({...v,...p}));setMessage("");setError("");};
 const submit=async()=>{
  if(busy||uncertain||externalDisabled)return;
  setBusy(true);setError("");setMessage("");
  let attempted=false;
  try{
   const candidate=nextProposal(record,value,record.revision,today);
   // Transport submits the existing revision and proposed values; the gateway
   // performs the same validation and atomically increments the revision.
   attempted=true;
   const persisted=validateProposal(await save(value,record.revision),today);
   if(JSON.stringify(persisted)!==JSON.stringify(candidate))throw Error("Save receipt not verified; refresh before retrying.");
   setValue(persisted);setMessage("Proposal record saved.");
  }catch(e){if(attempted){setUncertain(true);setError("Save not confirmed. Refresh the authoritative record before retrying.");}else setError(e instanceof Error?e.message:"Invalid proposal record.");}
  finally{setBusy(false);}
 };
 return <form aria-label="Edit proposal lifecycle" className="space-y-3" onSubmit={e=>{e.preventDefault();void submit();}}>
  <h3 className="font-semibold">Proposal details</h3>
  {terminal&&<p>Recorded outcomes are closed. Corrections require a separately audited workflow.</p>}
  <fieldset disabled={externalDisabled||busy||uncertain||terminal||value.revision!==record.revision} className="grid gap-3 sm:grid-cols-2">
   <label>Status<select value={value.status} onChange={e=>patch({status:e.target.value as ProposalStatus,resolvedOn:null})} className="block w-full rounded border bg-background p-2">{allowed[record.status].map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
   <label>Actual submission date<input type="date" max={today} value={value.submittedOn??""} disabled={Boolean(record.submittedOn)||value.status==="draft"} onChange={e=>patch({submittedOn:e.target.value||null})} className="block w-full rounded border bg-background p-2"/></label>
   <label>Expected decision date<input type="date" min={value.submittedOn??undefined} value={value.expectedDecisionOn??""} onChange={e=>patch({expectedDecisionOn:e.target.value||null})} className="block w-full rounded border bg-background p-2"/></label>
   {resolving&&<label>Outcome date<input type="date" min={value.submittedOn??undefined} max={today} value={value.resolvedOn??""} onChange={e=>patch({resolvedOn:e.target.value||null})} className="block w-full rounded border bg-background p-2"/></label>}
   {account&&<label>Owner<select value={value.ownerId===account?"self":value.ownerId?"other":"none"} onChange={e=>patch({ownerId:e.target.value==="self"?account:null})} className="block w-full rounded border bg-background p-2"><option value="none" disabled={Boolean(record.ownerId&&record.ownerId!==account)}>Unassigned</option><option value="self" disabled={Boolean(record.ownerId&&record.ownerId!==account)}>Me</option>{record.ownerId&&record.ownerId!==account&&<option value="other" disabled>Another authorized team member</option>}</select></label>}
   <label>Follow-up interval (days)<input type="number" min={1} max={90} value={value.followUpDays} onChange={e=>patch({followUpDays:Number(e.target.value)})} className="block w-full rounded border bg-background p-2"/></label>
   <button type="submit" className="rounded border px-3 py-2">Save proposal</button>
  </fieldset>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  <p className="text-xs">Saving records a status only. It does not submit a proposal, send email, or change the RFP decision.</p>
 </form>;
}
