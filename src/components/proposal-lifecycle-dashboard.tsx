import { useState } from "react";
import { followUp, proposalSummary, type ProposalRecord, type ProposalStatus } from "@/lib/proposal-lifecycle";

import {proposalStageLabels,type ProposalExtra} from "@/lib/proposal-lifecycle-details";
type ProposalIdentity = {id:string;issuer:string};
type View = "all" | ProposalStatus | "follow-up";
const labels:Record<ProposalStatus,string>={draft:"In development",submitted:"Submitted / awaiting decision",won:"Won",lost:"Lost",withdrawn:"Withdrawn"};
const views:readonly {value:View;label:string}[]=[{value:"all",label:"All proposals"},{value:"draft",label:"In development"},{value:"submitted",label:"Awaiting decision"},{value:"follow-up",label:"Follow-up due"},{value:"won",label:"Won"},{value:"lost",label:"Lost"},{value:"withdrawn",label:"Withdrawn"}];

// This is a controlled, read-only projection of an authenticated proposal
// repository response. It must never use browser storage or infer records from
// opportunity decision state. Until the gateway is integrated it is test-only.
export function ProposalLifecycleDashboard({records,opportunities,today,account,onSelect,extras}:{records:readonly ProposalRecord[]|null;opportunities:readonly ProposalIdentity[];today:string;account?:string;onSelect?:(id:string)=>void;extras?:ReadonlyMap<string,ProposalExtra>|null}) {
  const [view,setView]=useState<View>("all");
  if(records===null)return <section aria-label="Proposal lifecycle"><h2 className="font-semibold">Proposal lifecycle</h2><p role="status">Proposal records are unavailable. No outcomes or submissions have been inferred.</p></section>;
  let counts:ReturnType<typeof proposalSummary>;
  try {counts=proposalSummary(records,today);}catch{return <section aria-label="Proposal lifecycle"><h2 className="font-semibold">Proposal lifecycle</h2><p role="alert">Proposal records require reconciliation. No unverified records are displayed.</p></section>;}
  const identity=new Map(opportunities.map(o=>[o.id,o.issuer]));
  const rows=records.map(record=>({record,reminder:followUp(record,today)}))
    .filter(({record,reminder})=>view==="all"||(view==="follow-up"?["overdue","due"].includes(reminder.state):record.status===view))
    .sort((a,b)=>(a.reminder.dueOn??"9999-99-99").localeCompare(b.reminder.dueOn??"9999-99-99")||a.record.opportunityId.localeCompare(b.record.opportunityId));
  return <section aria-label="Proposal lifecycle" className="space-y-4">
    <h2 className="text-xl font-semibold">Proposal lifecycle</h2>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[["In development",counts.draft],["Awaiting decision",counts.submitted],["Follow-up due",counts.due+counts.overdue],["Won",counts.won]].map(([label,value])=><div key={label} className="hph-card p-3"><p className="text-sm">{label}</p><p className="text-2xl font-semibold tabular-nums">{value}</p></div>)}
    </div>
    <label className="flex flex-wrap items-center gap-2">Proposal status
      <select className="rounded-lg border bg-background px-3 py-2" value={view} onChange={e=>setView(e.target.value as View)}>
        {views.map(v=><option key={v.value} value={v.value}>{v.label}</option>)}
      </select>
    </label>
    {(counts.needsOwner>0||counts.needsCorrespondence>0)&&<p role="status" className="text-sm">Needs review: {counts.needsOwner} without an owner; {counts.needsCorrespondence} without verified correspondence.</p>}
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[680px] text-left text-sm"><caption className="sr-only">Proposal submission and outcome tracker</caption>
        <thead><tr>{["Opportunity","Status","Submitted","Owner","Expected decision","Outcome date","Follow-up","Correspondence"].map(h=><th scope="col" key={h} className="p-3">{h}</th>)}</tr></thead>
        <tbody>{rows.map(({record:r,reminder:f})=><tr key={r.opportunityId} className="border-t align-top">
          <th scope="row" className="p-3 font-medium">{identity.has(r.opportunityId)&&onSelect?<button type="button" className="underline text-left" onClick={()=>onSelect(r.opportunityId)}>{identity.get(r.opportunityId)}</button>:identity.get(r.opportunityId)??"Opportunity identity unavailable"}{!identity.has(r.opportunityId)&&<p className="text-xs">Requires reconciliation</p>}</th>
          <td className="p-3">{extras?.get(r.opportunityId)?.details?proposalStageLabels[extras.get(r.opportunityId)!.details!.stage]:labels[r.status]}</td><td className="p-3">{r.submittedOn??"Not recorded"}</td>
          <td className="p-3">{r.ownerId?(r.ownerId===account?"Me":"Assigned team member"):"Unassigned"}</td><td className="p-3">{r.expectedDecisionOn??"Unknown"}</td><td className="p-3">{r.resolvedOn??"—"}</td>
          <td className="p-3">{r.lastFollowUpOn&&<p className="text-xs">Last verified: {r.lastFollowUpOn}</p>}{f.dueOn?<><span className={f.state==="overdue"?"font-semibold text-amber-500":""}>{f.dueOn} · {f.state}</span><p className="text-xs">{f.basis==="issuer-date"?"Issuer date":"Elapsed-time reminder"}</p></>:"—"}</td>
          <td className="p-3">{!identity.has(r.opportunityId)?"Reconcile opportunity first":r.correspondenceRef?"Reference recorded; verify original thread before drafting":r.submittedOn?"Original thread unverified":"Not applicable"}</td>
        </tr>)}</tbody>
      </table>
      {!rows.length&&<p className="p-4">No matching proposal records.</p>}
    </div>
    <p className="text-xs">Follow-up dates never send email. Original-thread draft creation requires separate verified authorization.</p>
  </section>;
}
