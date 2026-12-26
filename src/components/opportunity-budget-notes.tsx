import { useState } from "react";
import { allowedDecisionActions, type Opportunity, type Registry } from "@/lib/registry-model";
import { budgetDisplay, latestBudgetReport, visibleManualNote, sourceBudgetDisplay, validBudgetReport, validManualNote, type BudgetReport, type ManualNote } from "@/lib/opportunity-review";

export type SaveBudget=(id:string,report:BudgetReport)=>Promise<boolean>;
export type SaveNote=(id:string,note:ManualNote)=>Promise<boolean>;
const field="block w-full rounded-lg border border-slate-700 bg-background px-3 py-2 text-sm";
const button="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-40";

// Presentation-only editor shared by cards and table rows; writes still use the
// existing exact-record guarded Budget and Note actions.
export function OpportunityBudgetNotes({opportunity:o,data,busy,onBudget,onNote}:{opportunity:Opportunity;data:Registry;busy:boolean;onBudget:SaveBudget;onNote:SaveNote}){
 const reported=latestBudgetReport(data.activity,o.id)?.report;
 const savedNote=visibleManualNote(o,data)?.note.text;
 const [editing,setEditing]=useState<"budget"|"note"|null>(null);
 const [amount,setAmount]=useState("");
 const [budgetNote,setBudgetNote]=useState("");
 const [note,setNote]=useState("");
 const [message,setMessage]=useState("");
 const [saving,setSaving]=useState(false);
 const canWrite=data.writable&&!busy&&!saving&&data.integrityIssues.length===0&&allowedDecisionActions(o,new Date()).includes("Pursue");
 function editBudget(){setAmount(reported?String(reported.amount):o.budget===null?"":String(o.budget));setBudgetNote(reported?.note??"");setMessage("");setEditing("budget");}
 function editNote(){setNote(savedNote??"");setMessage("");setEditing("note");}
 async function save(){
  if(!canWrite||!editing)return;
  const kind=editing;
  const report={amount:Number(amount),note:budgetNote.trim()};
  const manualNote={text:note.trim()};
  if(kind==="budget"&&(!amount.trim()||!validBudgetReport(report))){setMessage("Enter a valid USD amount and a source note.");return;}
  if(kind==="note"&&!validManualNote(manualNote)){setMessage("Enter a note of up to 1,500 characters.");return;}
  setSaving(true);setMessage("");
  try{
   const ok=kind==="budget"?await onBudget(o.id,report):await onNote(o.id,manualNote);
   if(ok){setEditing(null);setMessage(kind==="budget"?"Reported budget saved.":"Note saved.");}
   else setMessage(kind==="budget"?"Budget not confirmed. Refresh before retrying.":"Note not confirmed. Refresh before retrying.");
  }catch{setMessage(kind==="budget"?"Budget not confirmed. Refresh before retrying.":"Note not confirmed. Refresh before retrying.");}
  finally{setSaving(false);}
 }
 return <div className="min-w-0 space-y-2">
  <p className="font-medium">{budgetDisplay(o,data.activity)}</p>
  {!reported&&o.budget===null&&o.scopeEnrichment?.budgetEvidence&&<a href={o.scopeEnrichment.budgetEvidence.source} target="_blank" rel="noopener noreferrer" className="text-xs text-teal-300 underline">Budget source</a>}
  {canWrite&&!editing&&<div className="flex flex-wrap gap-x-3 gap-y-1 text-sm"><button type="button" className="text-teal-300 underline" onClick={editBudget}>Edit budget</button><button type="button" className="text-teal-300 underline" onClick={editNote}>{savedNote?"Edit notes":"Add Notes"}</button></div>}
  {editing&&<form className="grid gap-2 border-t border-slate-700 pt-2 text-sm" onSubmit={e=>{e.preventDefault();void save();}}>
   {editing==="budget"?<>
    <label>Reported budget (USD)<input className={field} type="number" min="0" max="1000000000000" step="any" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <label>Source or conversation note<input className={field} required maxLength={300} value={budgetNote} onChange={e=>setBudgetNote(e.target.value)}/></label>
    <p className="text-xs text-slate-400">Issuer budget: {sourceBudgetDisplay(o)}. Original issuer information is retained.</p>
   </>:<label>Opportunity notes<textarea className={field} maxLength={1500} required value={note} onChange={e=>setNote(e.target.value)}/></label>}
   <div className="flex flex-wrap gap-2"><button className={button} disabled={!canWrite} type="submit">{editing==="budget"?"Save budget":"Save notes"}</button><button className={button} disabled={saving} type="button" onClick={()=>{setEditing(null);setMessage("");}}>Cancel</button></div>
  </form>}
  {message&&<p className="text-sm" role="status">{message}</p>}
 </div>;
}

export function OpportunityManualNotes({opportunity:o,data}:{opportunity:Opportunity;data:Registry}){
 const note=visibleManualNote(o,data)?.note.text;
 return note?<div className="mt-3"><h4 className="font-semibold">Notes</h4><p className="whitespace-pre-wrap break-words text-sm">{note}</p></div>:null;
}
