import { QualificationDetails } from "@/components/qualification-details";
import { OpportunityTags } from "@/components/opportunity-tags";
import type { FilterKey, OpportunityFilters } from "@/lib/opportunity-filters";
import { useState, type ReactNode } from "react";
import { InternationalEngagementDetails } from "@/components/european-engagement-tag";
import { OpportunityTimeframeEditor, type SaveTimeframe } from "@/components/opportunity-timeframe-editor";
import { OpportunityTeamBuilder } from "@/components/opportunity-team-builder";
import { OpportunityBudgetNotes, OpportunityManualNotes } from "@/components/opportunity-budget-notes";
import { OpportunitySourceLink, ReviewDecisionButtons, RecordedDecision } from "@/components/opportunity-review-actions";
import { daysLeft, lifecycle, type Opportunity, type Registry, type PursuitAction } from "@/lib/registry-model";
import { displayReviewDeadline, reviewDisposition, scopeDetail, scopeDetailNotice, scopeSynopsis, type BudgetReport, type ManualNote } from "@/lib/opportunity-review";

export function OpportunityReviewCard({opportunity:o,data,onDecision,onBudget,onNote,onTimeframe,busy,expanded=false,now=new Date(),pursuitActions,filters,onFilter}:{
 opportunity:Opportunity; data:Registry; onDecision:(id:string,action:PursuitAction)=>Promise<boolean>;
 onBudget:(id:string,report:BudgetReport)=>Promise<boolean>;
 onNote:(id:string,note:ManualNote)=>Promise<boolean>; onTimeframe?:SaveTimeframe; busy:boolean; expanded?:boolean; now?:Date; pursuitActions?:ReactNode; filters?:OpportunityFilters|undefined;onFilter?:((key:FilterKey,value:string)=>void)|undefined;
}){
 const [detailsOpen,setDetailsOpen]=useState(expanded);
 const [message,setMessage]=useState("");
 const scope=scopeDetail(o);
 const disposition=reviewDisposition(o), days=daysLeft(o.deadline,now);
 const unavailable=o.id==="RFP-LAWYERING-202611-STRATEGY";
 async function decide(action:PursuitAction){
  setMessage("Saving "+action.toLowerCase()+"…");
  const ok=await onDecision(o.id,action);
  setMessage(ok?"":"Decision not confirmed. Refresh before retrying.");
 }
 return <article className="hph-card p-5" aria-label={"Review "+o.issuer}>
  <div className="flex flex-wrap items-start justify-between gap-4">
   <div className="min-w-0 flex-1"><h3 className="text-lg font-semibold">{o.issuer}</h3><p className="mt-1 text-xs text-slate-400">{disposition==="Active opportunities"?"In pursuit":disposition==="Other"?lifecycle(o,now):disposition}{o.decision&&o.decision!=="Restore"&&<span className="ml-2"><RecordedDecision opportunity={o}/></span>}</p><p className="mt-1 text-sm text-slate-300">{scopeSynopsis(o.scope)}</p>

   </div>
   <div className="flex flex-wrap justify-end gap-2">
    <OpportunitySourceLink opportunity={o} data={data}/>
    {pursuitActions??<ReviewDecisionButtons opportunity={o} data={data} now={now} busy={busy} onDecision={(_,action)=>void decide(action)}/>}
   </div>
  </div>
  <OpportunityTags opportunity={o} data={data} now={now} filters={filters} onFilter={onFilter}/>
  <div className="mt-4 grid gap-4 border-t border-slate-700 pt-3 text-sm sm:grid-cols-3">
     <div><p className="text-slate-400">Deadline</p><p className="font-medium">{displayReviewDeadline(o.deadline)}</p>{days!==null&&days>=0&&days<=7&&<span className="rfp-deadline-badge" data-urgency={days<=2?"urgent":"soon"}>{days} calendar days</span>}</div>
     <div><p className="text-slate-400">Budget</p><OpportunityBudgetNotes opportunity={o} data={data} busy={busy} onBudget={onBudget} onNote={onNote}/></div>
     <div><p className="text-slate-400">Project timeframe</p><OpportunityTimeframeEditor opportunity={o} data={data} busy={busy} onTimeframe={onTimeframe} showValue valueOnly/></div>
    </div>
  <OpportunityManualNotes opportunity={o} data={data}/>
  {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
  <details className="mt-4 border-t border-slate-700 pt-3" open={expanded||undefined} onToggle={e=>setDetailsOpen(e.currentTarget.open)}>
   <summary className="cursor-pointer text-sm text-teal-300">Opportunity synopsis</summary>
   {detailsOpen&&<>
   <h4 className="mt-3 font-semibold">Scope summary</h4><p className="text-sm text-slate-300">{scope.overview}</p>
   {scope.components.length>0&&<ul className="mt-2 list-disc pl-5 text-sm text-slate-300">{scope.components.map(c=><li key={c}>{c}</li>)}</ul>}
   {unavailable&&<p className="mt-2 text-xs text-amber-200">Historical scope summary. The original posting is unavailable for verification.</p>}
   {scope.document&&<a href={scope.document} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs text-teal-300 underline">Scope source</a>}
   {scopeDetailNotice(scope)&&<p className="mt-2 text-xs text-slate-400">{scopeDetailNotice(scope)}</p>}
   <QualificationDetails opportunity={o} data={data} now={now}/>
   <InternationalEngagementDetails opportunity={o}/>
   <OpportunityTeamBuilder opportunity={o} data={data}/>
   </>}
  </details>
 </article>;
}


