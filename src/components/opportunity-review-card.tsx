import { useState } from "react";
import { evidenceFor, safeUrl, type Opportunity, type Registry, type PursuitAction } from "@/lib/registry-model";
import { displayReviewDeadline, latestBudgetReport, suggestedReviewRoles, scopeSynopsis, suggestedResponsibility, validBudgetReport, type BudgetReport } from "@/lib/opportunity-review";

const button="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-40";
const usd=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n);
type Decision="Pursue"|"Decline"|"Archive";
export function OpportunityReviewCard({opportunity:o,data,onDecision,onBudget,busy,expanded=false}:{
 opportunity:Opportunity; data:Registry; onDecision:(id:string,action:PursuitAction)=>Promise<boolean>;
 onBudget:(id:string,report:BudgetReport)=>Promise<boolean>; busy:boolean; expanded?:boolean;
}){
 const reported=latestBudgetReport(data.activity,o.id)?.report;
 const [editing,setEditing]=useState(false);
 const [amount,setAmount]=useState("");
 const [note,setNote]=useState("");
 const [confirm,setConfirm]=useState<Decision|null>(null);
 const [message,setMessage]=useState("");
 const source=evidenceFor(data,o.id).find(e=>e.url&&/\b(rfp|solicitation|request for proposals|original procurement)\b/i.test(e.origin)&&/\.pdf(?:$|[?#])/i.test(e.url))?.url??safeUrl(o.url);
 const canWrite=data.writable&&!busy;
 function startEdit(){setAmount(reported?String(reported.amount):o.budget===null?"":String(o.budget));setNote(reported?.note??"");setMessage("");setEditing(true);}
 async function save(){
  const report={amount:Number(amount),note:note.trim()};
  if(!amount.trim()||!validBudgetReport(report)){setMessage("Enter a valid USD amount and a source note (up to 300 characters).");return;}
  const ok=await onBudget(o.id,report);
  if(ok){setEditing(false);setMessage("Reported budget saved.");}
  else setMessage("Budget not confirmed. Refresh before retrying.");
 }
 async function decide(){
  if(!confirm)return;
  const ok=await onDecision(o.id,confirm);
  if(ok){setMessage(confirm+" confirmed.");setConfirm(null);}
  else setMessage("Decision not confirmed. Refresh before retrying.");
 }
 return <article className="hph-card p-5" aria-label={"Review "+o.issuer}>
  <div className="flex flex-wrap items-start justify-between gap-4">
   <div className="min-w-0 flex-1"><h3 className="text-lg font-semibold">{o.issuer}</h3><p className="mt-1 text-sm text-slate-300">{o.scope}</p>
    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
     <p><span className="text-slate-400">Deadline </span>{displayReviewDeadline(o.deadline)}</p>
     <p><span className="text-slate-400">Budget </span>{reported?usd(reported.amount)+" (reported)":o.budget===null?"Unknown":usd(o.budget)}</p>
     {canWrite&&<button className="text-teal-300 underline" onClick={startEdit}>Edit budget</button>}
    </div>
    {reported&&<p className="mt-1 text-xs text-slate-400">Reported source: {reported.note} · Published budget: {o.budget===null?"Unknown":usd(o.budget)}</p>}
   </div>
   <div className="flex flex-wrap justify-end gap-2">
    {source?<a className={button} href={source} target="_blank" rel="noopener noreferrer">RFP Review</a>:<span className="text-sm text-slate-400">RFP link unavailable</span>}
    <button className={button} disabled={!canWrite} onClick={()=>{setConfirm("Pursue");setMessage("");}}>Pursue</button>
    <button className={button} disabled title="Automated pursuit is deferred pending approval controls">Auto-Pursue</button>
    <button className={button} disabled={!canWrite} onClick={()=>{setConfirm("Decline");setMessage("");}}>Decline</button>
    <button className={button} disabled={!canWrite} onClick={()=>{setConfirm("Archive");setMessage("");}}>Archive</button>
   </div>
  </div>
  {confirm&&<div className="mt-3 border-t border-slate-700 pt-3" role="group" aria-label="Confirm decision">
   <p>Confirm {confirm} for {o.issuer}?</p>
   <button className={button} disabled={!canWrite} onClick={decide}>Confirm {confirm}</button>{" "}
   <button className={button} disabled={busy} onClick={()=>setConfirm(null)}>Cancel</button>
  </div>}
  {editing&&<form className="mt-3 grid gap-2 border-t border-slate-700 pt-3" onSubmit={e=>{e.preventDefault();void save();}}>
   <label>Reported budget (USD)<input className={button+" block"} type="number" min="0" max="1000000000000" step="any" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
   <label>Source or conversation note<input className={button+" block w-full"} required maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <p className="text-xs text-slate-400">Saved to the activity history. The published issuer budget remains unchanged.</p>
   <div><button className={button} disabled={!canWrite} type="submit">Save budget</button>{" "}<button className={button} type="button" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button></div>
  </form>}
  {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
  <details className="mt-4 border-t border-slate-700 pt-3" open={expanded||undefined}>
   <summary className="cursor-pointer text-sm text-teal-300">Opportunity synopsis</summary>
   <h4 className="mt-3 font-semibold">Scope summary</h4><p className="text-sm text-slate-300">{scopeSynopsis(o.scope)}</p>
   <details className="mt-2"><summary className="cursor-pointer text-sm text-teal-300">Full recorded scope</summary><p className="text-sm text-slate-300">{o.scope||"No scope recorded."}</p></details>
   {o.notes&&<><h4 className="mt-3 font-semibold">Recorded notes</h4><p className="text-sm text-slate-300">{o.notes}</p></>}
   <h4 className="mt-3 font-semibold">Suggested roles and responsibilities</h4>
   <ul className="list-disc pl-5 text-sm text-slate-300">{suggestedReviewRoles(o.scope).map(role=><li key={role}><strong>{role}</strong> · {suggestedResponsibility(role)}</li>)}</ul>
   <p className="mt-1 text-xs text-slate-400">Proposed responsibilities based on recorded scope. Confirm roles and candidate fit in Team Builder.</p>
   <a className={button+" mt-3 inline-block text-teal-300"} href="https://hph-command-hub.vercel.app/consultants/consultants.html">Open Team Builder</a>
   <p className="mt-2 text-xs text-slate-400">Mission Control may require sign-in. Select or enter this opportunity in Team Builder. This link does not transfer the opportunity automatically.</p>
  </details>
 </article>;
}
