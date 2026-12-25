import { useState } from "react";
import { EuropeanEngagementTag, EuropeanEngagementDetails } from "@/components/european-engagement-tag";
import { displayEngagementScope } from "@/lib/european-engagement";
import { OpportunityTimeframeEditor, type SaveTimeframe } from "@/components/opportunity-timeframe-editor";
import { OpportunityTeamBuilder } from "@/components/opportunity-team-builder";
import { projectTimeframe } from "@/lib/opportunity-decision-controls";
import { OpportunitySourceLink, ReviewDecisionButtons } from "@/components/opportunity-review-actions";
import { type Opportunity, type Registry, type PursuitAction } from "@/lib/registry-model";
import { displayReviewDeadline, budgetDisplay, sourceBudgetDisplay, latestBudgetReport, latestManualNote, scopeDetail, validBudgetReport, validManualNote, type BudgetReport, type ManualNote } from "@/lib/opportunity-review";

const button="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-40";

export function OpportunityReviewCard({opportunity:o,data,onDecision,onBudget,onNote,onTimeframe,busy,expanded=false}:{
 opportunity:Opportunity; data:Registry; onDecision:(id:string,action:PursuitAction)=>Promise<boolean>;
 onBudget:(id:string,report:BudgetReport)=>Promise<boolean>;
 onNote:(id:string,note:ManualNote)=>Promise<boolean>; onTimeframe?:SaveTimeframe; busy:boolean; expanded?:boolean;
}){
 const reported=latestBudgetReport(data.activity,o.id)?.report;
 const savedNote=latestManualNote(data.activity,o.id)?.note.text;
 const [editing,setEditing]=useState(false);
 const [detailsOpen,setDetailsOpen]=useState(expanded);
 const [editingNote,setEditingNote]=useState(false);
 const [amount,setAmount]=useState("");
 const [budgetNote,setBudgetNote]=useState("");
 const [note,setNote]=useState("");
 const [message,setMessage]=useState("");
 const scope=scopeDetail(o);
 const unavailable=o.id==="RFP-LAWYERING-202611-STRATEGY";
 const canWrite=data.writable&&!busy&&data.integrityIssues.length===0;
 function startEdit(){setAmount(reported?String(reported.amount):o.budget===null?"":String(o.budget));setBudgetNote(reported?.note??"");setMessage("");setEditing(true);}
 async function saveBudget(){
  const report={amount:Number(amount),note:budgetNote.trim()};
  if(!amount.trim()||!validBudgetReport(report)){setMessage("Enter a valid USD amount and a source note.");return;}
  const ok=await onBudget(o.id,report);
  if(ok){setEditing(false);setMessage("Reported budget saved.");}else setMessage("Budget not confirmed. Refresh before retrying.");
 }
 async function saveNote(){
  const value={text:note.trim()};
  if(!validManualNote(value)){setMessage("Enter a note of up to 1,500 characters.");return;}
  const ok=await onNote(o.id,value);
  if(ok){setEditingNote(false);setMessage("Note saved.");}else setMessage("Note not confirmed. Refresh before retrying.");
 }
 async function decide(action:PursuitAction){
  setMessage("Saving "+action.toLowerCase()+"…");
  const ok=await onDecision(o.id,action);
  if(!ok)setMessage("Decision not confirmed. Refresh before retrying.");
 }
 return <article className="hph-card p-5" aria-label={"Review "+o.issuer}>
  <div className="flex flex-wrap items-start justify-between gap-4">
   <div className="min-w-0 flex-1"><h3 className="text-lg font-semibold">{o.issuer}<EuropeanEngagementTag opportunity={o}/></h3><p className="mt-1 text-sm text-slate-300">{displayEngagementScope(o.scope)}</p>
    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
     <p><span className="text-slate-400">Deadline </span>{displayReviewDeadline(o.deadline)}</p>
     <div><p><span className="text-slate-400">Budget </span>{budgetDisplay(o,data.activity)}</p>{reported&&<p className="mt-1 text-xs text-slate-400">Issuer budget: {sourceBudgetDisplay(o)}</p>}<p className="mt-1"><span className="text-slate-400">Project timeframe </span>{projectTimeframe(o,data)}</p></div>
     {canWrite&&<button className="text-teal-300 underline" onClick={startEdit}>Edit budget</button>}
      <OpportunityTimeframeEditor opportunity={o} data={data} busy={busy} onTimeframe={onTimeframe}/>
      {canWrite&&<button className="text-teal-300 underline" onClick={()=>{setNote(savedNote??"");setEditingNote(true);setMessage("");}}>{savedNote?"Edit notes":"Add Notes"}</button>}
    </div>
   </div>
   <div className="flex flex-wrap justify-end gap-2">
    <OpportunitySourceLink opportunity={o} data={data}/>
    <ReviewDecisionButtons opportunity={o} data={data} now={new Date()} busy={busy} onDecision={(_,action)=>void decide(action)}/>
   </div>
  </div>
  {editing&&<form className="mt-3 grid gap-2 border-t border-slate-700 pt-3" onSubmit={e=>{e.preventDefault();void saveBudget();}}>
   <label>Reported budget (USD)<input className={button+" block"} type="number" min="0" max="1000000000000" step="any" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
   <label>Source or conversation note<input className={button+" block w-full"} required maxLength={300} value={budgetNote} onChange={e=>setBudgetNote(e.target.value)}/></label>
   <p className="text-xs text-slate-400">Used as the working budget in Opportunities, Pursuit and Team Builder. Saved to activity history; the issuer budget remains unchanged.</p>
   <div><button className={button} disabled={!canWrite} type="submit">Save budget</button>{" "}<button className={button} type="button" onClick={()=>setEditing(false)}>Cancel</button></div>
  </form>}
  {editingNote&&<form className="mt-3 grid gap-2 border-t border-slate-700 pt-3" onSubmit={e=>{e.preventDefault();void saveNote();}}>
   <label>Opportunity notes<textarea className={button+" block w-full"} maxLength={1500} required value={note} onChange={e=>setNote(e.target.value)}/></label>
   <div><button className={button} disabled={!canWrite} type="submit">Save notes</button>{" "}<button className={button} type="button" onClick={()=>setEditingNote(false)}>Cancel</button></div>
  </form>}
  {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
  <details className="mt-4 border-t border-slate-700 pt-3" open={expanded||undefined} onToggle={e=>setDetailsOpen(e.currentTarget.open)}>
   <summary className="cursor-pointer text-sm text-teal-300">Opportunity synopsis</summary>
   {detailsOpen&&<>
   <h4 className="mt-3 font-semibold">Scope summary</h4><p className="text-sm text-slate-300">{scope.overview}</p>
   {scope.components.length>0&&<ul className="mt-2 list-disc pl-5 text-sm text-slate-300">{scope.components.map(c=><li key={c}>{c}</li>)}</ul>}
   {unavailable&&<p className="mt-2 text-xs text-amber-200">Historical scope summary. The original posting is unavailable for verification.</p>}
   {!scope.source&&<p className="mt-2 text-xs text-slate-400">Recorded scope may be incomplete. Review the RFP for details.</p>}
   <EuropeanEngagementDetails opportunity={o}/>
   {savedNote&&<><h4 className="mt-3 font-semibold">Recorded notes</h4><p className="whitespace-pre-wrap text-sm text-slate-300">{savedNote}</p></>}
   <OpportunityTeamBuilder opportunity={o} data={data}/>
   </>}
  </details>
 </article>;
}

