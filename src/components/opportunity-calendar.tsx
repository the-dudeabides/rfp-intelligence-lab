import { useState } from "react";
import { isGeneralOpportunity } from "@/lib/opportunity-visibility";
import { VerificationTag } from "@/components/verification-tag";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { deadlineInstant } from "@/lib/deadline";
import { displayReviewDeadline, reviewDeadlineDay, reviewDisposition } from "@/lib/opportunity-review";
import { type Opportunity, type Registry } from "@/lib/registry-model";
import { deadlineDiagnostics } from "@/lib/profile-view";
import { InternationalEngagementTag } from "@/components/european-engagement-tag";

const dayFormatter = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Los_Angeles", year:"numeric", month:"2-digit", day:"2-digit"});
const monthFormatter = new Intl.DateTimeFormat("en-US", {timeZone:"UTC", month:"long", year:"numeric"});
const weekdayNames = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const button = "rounded-lg border border-slate-400 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2";
export function pacificCalendarDay(now:Date) {
 const parts = dayFormatter.formatToParts(now);
 const p = (key:string)=>parts.find(part=>part.type===key)?.value??"";
 return p("year")+"-"+p("month")+"-"+p("day");
}
export function calendarMonthDays(month:string) {
 const first = new Date(month+"-01T00:00:00Z");
 const start = new Date(first);
 start.setUTCDate(1-first.getUTCDay());
 return Array.from({length:42},(_,i)=>{
  const date=new Date(start);
  date.setUTCDate(start.getUTCDate()+i);
  return date.toISOString().slice(0,10);
 });
}
export function calendarGroups(opportunities:Opportunity[], now:Date) {
 const groups = new Map<string,Opportunity[]>();
 const eligible = opportunities.filter(o=>isGeneralOpportunity(o,now));
 for(const o of eligible){
  const key=reviewDeadlineDay(o.deadline);
  const group=groups.get(key)??[];
  group.push(o);
  groups.set(key,group);
 }
 for(const group of groups.values()) group.sort((a,b)=>(deadlineInstant(a.deadline)??Infinity)-(deadlineInstant(b.deadline)??Infinity)||a.issuer.localeCompare(b.issuer)||a.id.localeCompare(b.id));
 return groups;
}
function shiftedMonth(month:string,delta:number){
 const date=new Date(month+"-01T00:00:00Z");
 date.setUTCMonth(date.getUTCMonth()+delta);
 return date.toISOString().slice(0,7);
}
const pursuit = (o:Opportunity)=>reviewDisposition(o)==="Active opportunities";
function EventLink({opportunity:o,onOpen,now}:{opportunity:Opportunity;onOpen:(o:Opportunity)=>void;now:Date}){
 const category=pursuit(o)?"Pursuit":"Opportunity";
 return <button type="button" onClick={()=>onOpen(o)} aria-label={"Open "+o.issuer+" ("+category+")"}
  className={"w-full rounded border px-2 py-1.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-2 "+(pursuit(o)?"bg-emerald-50 border-emerald-400 text-emerald-900":"bg-sky-50 border-sky-400 text-sky-900")}>
  <span className="block break-words font-semibold">{o.issuer}</span>
  <span className="block">{category} · {displayReviewDeadline(o.deadline)}</span>
  <InternationalEngagementTag opportunity={o}/><VerificationTag opportunity={o} now={now}/>
 </button>;
}
export function OpportunityCalendar({opportunities,data,now,onOpen}:{opportunities:Opportunity[];data:Registry;now:Date;onOpen:(o:Opportunity)=>void}){
 const today=pacificCalendarDay(now);
 const [month,setMonth]=useState(()=>today.slice(0,7));
 const [view,setView]=useState<"month"|"list">("month");
 const [selected,setSelected]=useState<string|null>(null);
 const groups=calendarGroups(opportunities,now);
 const days=calendarMonthDays(month);
 const monthEntries=[...groups.entries()].filter(([day])=>day.startsWith(month+"-")).sort(([a],[b])=>a.localeCompare(b));
 const selectedItems=selected?groups.get(selected)??[]:[];
 const monthLabel=monthFormatter.format(new Date(month+"-01T00:00:00Z"));
 const changeMonth=(next:string)=>{setMonth(next);setSelected(null);};
 const chooseDay=(day:string,items:Opportunity[])=>{
  if(items.length===1){onOpen(items[0]!);return;}
  setSelected(day);
 };
 const diagnostic=deadlineDiagnostics(data,opportunities.filter(o=>isGeneralOpportunity(o,now)));
 return <section className="mt-6 space-y-4" aria-label="Opportunity calendar">
  <div className="hph-card p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex flex-wrap items-center gap-2">
     <button className={button} aria-label="Previous month" onClick={()=>changeMonth(shiftedMonth(month,-1))}><ChevronLeft className="size-4" aria-hidden="true"/></button>
     <h2 className="text-xl font-semibold" aria-live="polite">{monthLabel}</h2>
     <button className={button} aria-label="Next month" onClick={()=>changeMonth(shiftedMonth(month,1))}><ChevronRight className="size-4" aria-hidden="true"/></button>
     <button className={button} onClick={()=>changeMonth(today.slice(0,7))}>Today</button>
    </div>
    <div className="flex gap-1" aria-label="Calendar view">
     <button className={button} aria-pressed={view==="month"} onClick={()=>{setView("month");setSelected(null);}}>Month</button>
     <button className={button} aria-pressed={view==="list"} onClick={()=>{setView("list");setSelected(null);}}>List</button>
    </div>
   </div>
   <p className="my-3 text-sm">Submission deadlines in Pacific Time when known; date-only or unverified times retain the recorded date.</p>
   <div className="mb-3 flex flex-wrap gap-3 text-xs font-medium"><span className="rounded bg-sky-50 border border-sky-400 text-sky-900 px-2 py-1">Opportunity</span><span className="rounded bg-emerald-50 border border-emerald-400 text-emerald-900 px-2 py-1">Pursuit</span></div>
   {view==="month"?<div className="max-w-full overflow-x-auto"><table className="w-full min-w-[780px] table-fixed border-collapse" aria-label={monthLabel+" submission calendar"}>
    <thead><tr>{weekdayNames.map(day=><th key={day} scope="col" className="border border-slate-300 p-2 text-center text-sm">{day}</th>)}</tr></thead>
    <tbody>{Array.from({length:6},(_,week)=><tr key={week}>{days.slice(week*7,week*7+7).map(day=>{
     const inMonth=day.startsWith(month+"-"),items=inMonth?(groups.get(day)??[]):[];
     return <td key={day} className={"h-24 align-top border border-slate-300 p-1.5 "+(!inMonth?"opacity-45":"")}>
      {items.length>0?<button type="button" className="mb-1 flex w-full items-center justify-between rounded px-1 text-left font-semibold underline focus-visible:outline-2" aria-current={day===today?"date":undefined} aria-label={day+": "+items.length+" deadlines"} onClick={()=>chooseDay(day,items)}><span>{Number(day.slice(8))}</span><span className="text-xs">{items.length}</span></button>:<span className={"block px-1 text-sm "+(day===today?"font-bold underline":"")} aria-current={day===today?"date":undefined}>{Number(day.slice(8))}</span>}
      <div className="grid gap-1">{items.slice(0,2).map(o=><EventLink key={o.id} opportunity={o} onOpen={onOpen} now={now}/>)}{items.length>2&&<button className="text-left text-xs underline" onClick={()=>setSelected(day)}>+ {items.length-2} more</button>}</div>
     </td>;
    })}</tr>)}</tbody>
   </table></div>:<div className="grid gap-3" aria-label={monthLabel+" deadline list"}>{monthEntries.length?monthEntries.map(([day,items])=><section key={day}><h3 className="mb-2 font-semibold">{day}</h3><div className="grid gap-2 sm:grid-cols-2">{items.map(o=><EventLink key={o.id} opportunity={o} onOpen={onOpen} now={now}/>)}</div></section>):<p>No submission deadlines in this month.</p>}</div>}
   {selected&&<section className="mt-4 rounded border border-slate-400 p-3" aria-label={"Deadlines on "+selected}><div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">{selected} · {selectedItems.length} deadlines</h3><button className={button} onClick={()=>setSelected(null)}>Close day</button></div><div className="grid gap-2 sm:grid-cols-2">{selectedItems.map(o=><EventLink key={o.id} opportunity={o} onOpen={onOpen} now={now}/>)}</div></section>}
  </div>
  {(["Rolling","Unknown"] as const).map(kind=><section className="hph-card p-4" key={kind}><h3 className="mb-2 font-semibold">{kind==="Rolling"?"Rolling submissions":"Unknown deadlines"} ({groups.get(kind)?.length??0})</h3><div className="grid gap-2 sm:grid-cols-2">{(groups.get(kind)??[]).map(o=><EventLink key={o.id} opportunity={o} onOpen={onOpen} now={now}/>)}</div>{!groups.get(kind)?.length&&<p className="text-sm">None recorded.</p>}</section>)}
  <details className="hph-card p-4"><summary className="cursor-pointer font-medium">Deadline diagnostics</summary><ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2"><li>Rolling submissions: {diagnostic.rolling}</li><li>Unknown deadline values: {diagnostic.unknown}</li><li>Records without evidence rows: {diagnostic.withoutEvidence}</li><li>Evidence rows not marked verified: {diagnostic.unverifiedEvidenceRows}</li></ul><p className="mt-3 text-xs">Current registry data does not provide a complete set of mandatory intermediate deadlines, per-milestone evidence joins, or full verification checklists. Question, Q&amp;A, review and meeting deadlines are not inferred. Recorded status is not fresh issuer verification.</p></details>
 </section>;
}
