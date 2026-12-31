import { OpportunityCalendar } from "@/components/opportunity-calendar";
import { deadlineInstant } from "@/lib/deadline";
import { InternationalEngagementTag, InternationalEngagementDetails } from "@/components/european-engagement-tag";
import { QualificationDetails } from "@/components/qualification-details";
import { effectiveQualificationRank } from "@/lib/qualification-assessment";
import { OpportunityTags } from "@/components/opportunity-tags";
import { OpportunityFiltersBar } from "@/components/opportunity-filters-bar";
import { SavedFilterPresets } from "@/components/saved-filter-presets";
import { isPresetView,presetStorageKey,type FilterSnapshot } from "@/lib/saved-filter-presets";
import { activeFilterCount, discoveryDay, emptyFilters, matchesOpportunity, withinPacificDays, type FilterKey, type OpportunityFilters } from "@/lib/opportunity-filters";
import { comparableCeiling } from "@/lib/budget-facts";
import { latestDecisionRun } from "@/lib/decision-state";
import { latestBudgetReport, reviewDisposition, reviewDeadlineDay, workingBudgetSortValue, scopeSynopsis, scopeDetail, scopeDetailNotice, noteEvent, latestManualNote, type BudgetReport, type ManualNote } from "@/lib/opportunity-review";
import { OpportunityTimeframeEditor, type SaveTimeframe } from "@/components/opportunity-timeframe-editor";
import { timeframeEvent, type TimeframeReport } from "@/lib/timeframe-report";
import { OpportunityReviewCard } from "@/components/opportunity-review-card";
import { OpportunityBudgetNotes, OpportunityManualNotes, type SaveBudget, type SaveNote } from "@/components/opportunity-budget-notes";
import { OpportunityTeamBuilder } from "@/components/opportunity-team-builder";
import { reviewIntents } from "@/lib/opportunity-decision-controls";
import { OpportunitySourceLink, ReviewDecisionButtons, RecordedDecision, DeadlineBadge } from "@/components/opportunity-review-actions";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { ProposalLifecycleWorkspace } from "@/components/proposal-lifecycle-workspace";
import { easternDay, proposalDisplay, readProposalList, type ProposalRecord } from "@/lib/proposal-lifecycle";
import {readProposalExtras,proposalStageLabels,type ProposalExtra} from "@/lib/proposal-lifecycle-details";
import { WorkspaceNavigation, type WorkspaceView } from "@/components/workspace-navigation";
import { isGeneralOpportunity } from "@/lib/opportunity-visibility";
import { StickySectionHeading, StickyTable, useStickyWorkspace } from "@/components/sticky-workspace";
import { lifecycle, evidenceFor, parseRegistry, allowedDecisionActions, type Registry, type Opportunity, type PursuitAction } from "@/lib/registry-model";
import { legacyMilestone } from "@/lib/milestone-shadow";
import { profileLabel } from "@/lib/profile-view";
import { Button } from "@/components/ui/button";
import { PublicHomepage } from "@/components/public-homepage";
import { digestSignInHref, emailLinkError, emailLinkIntent, recordedEmailActions, type EmailLinkSearch } from "@/lib/email-deep-link";

const panel="hph-card p-5";
const btn="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-teal-300";
function Rows({rows}:{rows:string[][]}){
 return <><StickyTable headers={rows[0]??[]}><tbody>{rows.slice(1).map((r,i)=><tr key={i} className="border-t border-slate-800">{r.map((c,j)=><td key={j} className="p-3 align-top">{c||"Unknown"}</td>)}</tr>)}</tbody></StickyTable>{rows.length<2&&<p className="p-3 text-slate-400">No records.</p>}</>;
}
// Compare instants within a day. Date-only records follow timed records
// on the same Pacific day, and unverified dates follow known dates.
function compareOpportunityDeadlines(a:Opportunity,b:Opportunity){
 const dayA=reviewDeadlineDay(a.deadline),dayB=reviewDeadlineDay(b.deadline);
 const key=(day:string)=>day==="Unknown"?"9999-99-99":day==="Rolling"?"9999-99-98":day;
 return key(dayA).localeCompare(key(dayB)) ||
  (deadlineInstant(a.deadline)??Infinity)-(deadlineInstant(b.deadline)??Infinity) ||
  a.issuer.localeCompare(b.issuer)||a.id.localeCompare(b.id);
}
const layoutKey="rfp-ux13-section-layout-v1";
function useSectionLayout(){
 const [preferences,setPreferences]=useState<Record<string,boolean>>({});
 const [ready,setReady]=useState(false);
 useEffect(()=>{try{const saved=JSON.parse(window.localStorage.getItem(layoutKey)||"{}");if(saved&&typeof saved==="object"&&!Array.isArray(saved))setPreferences(Object.fromEntries(Object.entries(saved).filter(([,v])=>typeof v==="boolean")) as Record<string,boolean>);}catch{/* Storage may be unavailable. */}setReady(true);},[]);
 useEffect(()=>{if(ready)try{window.localStorage.setItem(layoutKey,JSON.stringify(preferences));}catch{/* Layout still works in memory. */}},[ready,preferences]);
 return {isOpen:(id:string)=>preferences[id]??true,setOpen:(id:string,open:boolean)=>setPreferences(p=>p[id]===open?p:{...p,[id]:open})};
}
function CollapsibleSection({id,title,count,open,onToggle,children,className=""}:{id:string;title:string;count?:number;open:boolean;onToggle:()=>void;children:ReactNode;className?:string}){
 return <section id={id} tabIndex={-1} className={className}>
  <StickySectionHeading className="mb-3 font-semibold"><button type="button" className="rfp-section-toggle" aria-expanded={open} aria-controls={id+"-content"} onClick={onToggle}><span>{title}</span>{count!==undefined&&<span className="rfp-section-count" aria-hidden="true">{count}</span>}<ChevronDown aria-hidden="true" className={"size-5 "+(open?"":"-rotate-90")}/></button></StickySectionHeading>
  <div id={id+"-content"} hidden={!open}>{children}</div>
 </section>;
}
function destinationAfterEmailDecision(o:Opportunity,action:PursuitAction):WorkspaceView{
 const next={...o,decision:action};
 const destination=lifecycle(next,new Date());
 if(destination==="Archive")return "Archive";
 if(destination==="Market intelligence")return "Market intelligence";
 return reviewDisposition(next)==="Active opportunities"?"Pursuit":"Opportunities";
}
function PursuitMoveMenu({o,now,data,busy,onMove}:{o:Opportunity;now:Date;data:Registry;busy:boolean;onMove:(id:string,action:PursuitAction)=>void}){
 const allowed=allowedDecisionActions(o,now);
 return <select aria-label={"Move to "+o.issuer} className={btn+" max-w-full bg-background text-foreground disabled:opacity-40"} value="" disabled={!data.writable||busy||data.integrityIssues.length>0} onChange={e=>{const action=e.target.value as PursuitAction;if(["Restore","Archive"].includes(action)&&allowedDecisionActions(o,new Date()).includes(action))onMove(o.id,action);}}><option value="" disabled>Move to</option>{allowed.includes("Restore")&&<option value="Restore">Return to Open Opportunities</option>}{allowed.includes("Archive")&&<option value="Archive">Archive</option>}</select>;
}
function OpportunityTable({items,now,data,onDecision,onMove,onBudget,onNote,onTimeframe,busy,expandId,showActions,showMoveMenu,filters,onFilter,proposalRecords=null,proposalExtras=null,onProposal}:{items:Opportunity[];now:Date;data:Registry;onDecision:(id:string,action:PursuitAction)=>void;onMove:(id:string,action:PursuitAction)=>void;onBudget:SaveBudget;onNote:SaveNote;onTimeframe:SaveTimeframe;busy:boolean;expandId:string|null;showActions:boolean;showMoveMenu:boolean;proposalRecords?:readonly ProposalRecord[]|null;proposalExtras?:ReadonlyMap<string,ProposalExtra>|null;onProposal?:((id:string)=>void)|undefined;filters?:OpportunityFilters|undefined;onFilter?:((key:FilterKey,value:string)=>void)|undefined}){
 const detailRefs=useRef(new Map<string,HTMLDetailsElement>());
 const [openRows,setOpenRows]=useState<Record<string,boolean>>({});
 const toggle=(id:string,open:boolean)=>setOpenRows(prev=>prev[id]===open?prev:{...prev,[id]:open});
 const targetPresent=items.some(o=>o.id===expandId);
 useEffect(()=>{if(expandId&&targetPresent){const details=detailRefs.current.get(expandId);if(details){details.open=true;toggle(expandId,true);}}},[expandId,targetPresent]);
 if(showMoveMenu)return <><StickyTable headers={["Opportunity","Deadline (PT)","Budget","Project timeframe","Decision"]} tableClassName="min-w-[760px]" scrollClassName="rounded-xl border border-slate-800"><tbody>{items.map(o=>{
  const scope=scopeDetail(o);
  return <Fragment key={o.id}><tr className="border-t border-slate-800 align-top">
   <td className="p-3 w-[34%]"><details data-opportunity-details={o.id} open={!!openRows[o.id]} onToggle={e=>toggle(o.id,e.currentTarget.open)} ref={node=>{if(node)detailRefs.current.set(o.id,node);else detailRefs.current.delete(o.id);}}>
    <summary className="cursor-pointer font-medium" aria-controls={"rfp-detail-"+o.id} onClick={e=>{e.preventDefault();toggle(o.id,!openRows[o.id]);}}>{o.issuer}</summary>
   </details><p className="mt-1 text-sm text-slate-300">{scopeSynopsis(scope.overview)}</p><OpportunityTags opportunity={o} data={data} now={now} filters={filters} onFilter={onFilter}/></td>
   <td className="p-3 whitespace-nowrap"><DeadlineBadge raw={o.deadline}/></td>
   <td className="p-3 align-top min-w-[150px]"><OpportunityBudgetNotes opportunity={o} data={data} busy={busy} onBudget={onBudget} onNote={onNote}/></td>
    <td className="p-3 align-top min-w-[160px]"><OpportunityTimeframeEditor opportunity={o} data={data} busy={busy} onTimeframe={onTimeframe} showValue valueOnly/></td>
   <td className="p-3"><div data-testid="decision-cell"><RecordedDecision opportunity={o} fallback={o.state}/></div><div className="mt-2 flex flex-col items-start gap-2">
    <OpportunitySourceLink opportunity={o} data={data}/>
    {onProposal&&<div className="w-full space-y-1 border-t border-border pt-2 text-sm" aria-label={"Proposal lifecycle for "+o.issuer}>{(()=>{const p=proposalDisplay(proposalRecords,o.id,easternDay(now));return <><p className="font-medium">{proposalExtras?.get(o.id)?.details?proposalStageLabels[proposalExtras.get(o.id)!.details!.stage]:p.label}</p>{p.submittedOn&&<p>Submitted: {p.submittedOn}</p>}{p.followUpOn&&<p>Follow-up: {p.followUpOn} ({p.followUpState})</p>}</>;})()}<button type="button" className={btn} onClick={()=>onProposal(o.id)}>View / edit proposal</button></div>}
    <PursuitMoveMenu o={o} now={now} data={data} busy={busy} onMove={onMove}/>
   </div></td>
  </tr><tr id={"rfp-detail-"+o.id} data-opportunity-detail-row={o.id} hidden={!openRows[o.id]} className="border-t border-slate-800"><td colSpan={5} className="p-3 sm:px-5 sm:pb-5"><div className="space-y-3 text-sm">
     <div><h3 className="font-semibold">Scope summary</h3><p className="mt-1 whitespace-pre-wrap">{scope.overview}</p>{scope.components.length>0&&<ul className="mt-2 list-disc space-y-1 pl-5">{scope.components.map(c=><li key={c}>{c}</li>)}</ul>}{scope.document&&<a href={scope.document} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs text-teal-300 underline">Scope source</a>}{scopeDetailNotice(scope)&&<p className="mt-2 text-xs text-slate-400">{scopeDetailNotice(scope)}</p>}</div>
     <QualificationDetails opportunity={o} data={data} now={now}/>
     <InternationalEngagementDetails opportunity={o}/>
     <OpportunityManualNotes opportunity={o} data={data}/>
     <OpportunityTeamBuilder opportunity={o} data={data} headingLevel={3}/>
    </div></td></tr></Fragment>;
 })}</tbody></StickyTable>{!items.length&&<p className="p-4 text-slate-400">No matching opportunities.</p>}</>;
 return <><StickyTable headers={["Opportunity","Deadline (PT)","Budget","Project timeframe",showActions?"Actions":"Decision"]} tableClassName="min-w-[760px]" scrollClassName="rounded-xl border border-slate-800"><tbody>{items.map(o=>{
 const scope=scopeDetail(o);
 return <Fragment key={o.id}><tr className="border-t border-slate-800 align-top">
 <td className="p-3 w-[34%]"><details data-opportunity-details={o.id} open={!!openRows[o.id]} onToggle={e=>toggle(o.id,e.currentTarget.open)} ref={node=>{if(node)detailRefs.current.set(o.id,node);else detailRefs.current.delete(o.id);}}>
    <summary className="cursor-pointer font-medium" aria-controls={"rfp-detail-"+o.id} onClick={e=>{e.preventDefault();toggle(o.id,!openRows[o.id]);}}>{o.issuer}</summary>
   </details><p className="mt-1 text-sm text-slate-300">{scopeSynopsis(scope.overview)}</p><OpportunityTags opportunity={o} data={data} now={now} filters={filters} onFilter={onFilter}/></td>
 <td className="p-3 whitespace-nowrap"><DeadlineBadge raw={o.deadline}/></td>
 <td className="p-3 align-top min-w-[150px]"><OpportunityBudgetNotes opportunity={o} data={data} busy={busy} onBudget={onBudget} onNote={onNote}/></td>
    <td className="p-3 align-top min-w-[160px]"><OpportunityTimeframeEditor opportunity={o} data={data} busy={busy} onTimeframe={onTimeframe} showValue valueOnly/></td>
 <td className="p-3"><div data-testid="decision-cell"><RecordedDecision opportunity={o}/></div>
 <div className="mt-2 flex flex-wrap items-start gap-2"><OpportunitySourceLink opportunity={o} data={data}/>{showActions&&<ReviewDecisionButtons opportunity={o} data={data} now={now} busy={busy} onDecision={onDecision} onRestore={onMove} className={btn}/>}</div>
 </td></tr><tr id={"rfp-detail-"+o.id} data-opportunity-detail-row={o.id} hidden={!openRows[o.id]} className="border-t border-slate-800"><td colSpan={5} className="p-3 sm:px-5 sm:pb-5"><div className="space-y-3 text-sm">
 <div><h3 className="font-semibold">Scope summary</h3><p className="whitespace-pre-wrap">{scope.overview}</p>{scope.components.length>0&&<ul className="mt-2 list-disc pl-5">{scope.components.map(c=><li key={c}>{c}</li>)}</ul>}{scope.document&&<a href={scope.document} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs text-teal-300 underline">Scope source</a>}{scopeDetailNotice(scope)&&<p className="mt-2 text-xs text-slate-400">{scopeDetailNotice(scope)}</p>}</div>
 <QualificationDetails opportunity={o} data={data} now={now}/>
     <InternationalEngagementDetails opportunity={o}/>
     <OpportunityManualNotes opportunity={o} data={data}/>
 {["Active","Verification"].includes(lifecycle(o,now))&&<OpportunityTeamBuilder opportunity={o} data={data} headingLevel={3}/>}
 <details className="text-xs text-slate-400"><summary className="cursor-pointer">Research and evidence details</summary>
 <p className="mt-2 whitespace-pre-wrap">{o.notes}</p><p>{o.id}</p>
 <p data-testid="profile-cell">{profileLabel(o.id)}</p><p data-testid="lifecycle-cell">{lifecycle(o,now)} · {o.state}</p>
 
 {(()=>{const l=legacyMilestone(o.deadline);return <div className="mt-2 border-l border-amber-700 pl-2 text-xs" data-testid="legacy-milestone"><p className="font-medium">Legacy milestone observation</p><p>Raw deadline: {l.raw}</p><p className="text-slate-400">Role: {l.role} · Timezone label: {l.timezoneLabel??"Not present"} · Normalized UTC: {l.normalizedUtc} · Verified at: {l.verifiedAt} · Controlling status: {l.controlling}</p><p className="text-slate-400">Current lifecycle still uses the existing deadline rule.</p></div>;})()}<p className="mt-2 text-xs text-slate-400">Record-associated evidence only. Milestone link, verification timestamp and amendment ID: unavailable in the current schema.</p>{evidenceFor(data,o.id).map((e,i)=><div key={i} className="mt-2 border-l border-slate-700 pl-2 text-xs"><p>{e.status||"Verification unknown"}</p><p className="text-slate-400">{e.origin}</p><p className="text-slate-400">Milestone link: Unavailable · Verified at: Unavailable · Amendment ID: Unavailable</p>{e.url&&<a className="text-teal-300 underline" href={e.url} target="_blank" rel="noopener noreferrer">Evidence document {i+1}</a>}</div>)}
 </details></div></td></tr></Fragment>})}</tbody></StickyTable>{!items.length&&<p className="p-4 text-slate-400">No matching opportunities.</p>}</>;
}
export function RfpWorkspace({emailLink={opportunityId:"",emailAction:""},operatorMode=false}:{emailLink?:EmailLinkSearch;operatorMode?:boolean}={}){
 const workspaceRef=useStickyWorkspace();
 const [active,setActive]=useState<WorkspaceView>("Overview");
 const [overviewScope,setOverviewScope]=useState<"all"|"pending"|"ceilings"|null>(null);
 const [data,setData]=useState<Registry|null>(null);
 const [viewer,setViewer]=useState("");
 const [preferenceAccount,setPreferenceAccount]=useState("");
 const [proposalSelection,setProposalSelection]=useState("");
 const [proposalRead,setProposalRead]=useState<{account:string;day:string;records:ProposalRecord[];extras:Map<string,ProposalExtra>|null}|null>(null);
 const [status,setStatus]=useState("Loading registry");
 const [revision,setRevision]=useState(0);
 const [query,setQuery]=useState("");
 const [expandedId,setExpandedId]=useState<string|null>(null);
 const [recordFocusId,setRecordFocusId]=useState<string|null>(null);
  const [linkedId,setLinkedId]=useState<string|null>(null);
  const [emailPrompt,setEmailPrompt]=useState<"Shortlist"|"Decline"|"Pursue"|"Archive"|null>(null);
  const [emailMessage,setEmailMessage]=useState("");
  const handledLink=useRef("");
  const emailSubmitting=useRef(false);
 const [filter,setFilter]=useState("All");
 const [facets,setFacets]=useState<OpportunityFilters>({...emptyFilters});
 const [sort,setSort]=useState("Deadline");
 const [busy,setBusy]=useState(false);
 const [showAdvanced,setShowAdvanced]=useState(false);
 const [showAllReview,setShowAllReview]=useState(false);
 const sections=useSectionLayout();
 const [decisionError,setDecisionError]=useState("");
 const [moveMessage,setMoveMessage]=useState("");
 const [clock,setClock]=useState(()=>Date.now());
 const [autoRefresh,setAutoRefresh]=useState(false);
 const [refreshing,setRefreshing]=useState(false);
 const [lastError,setLastError]=useState("");
 const pending=useRef(false);
  const eventInFlight=useRef(false);
 useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{
  const controller=new AbortController();let live=true;pending.current=true;setRefreshing(true);setLastError("");
  fetch("/api/registry",{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async r=>{
   if(!r.ok){if(live){setData(null);setStatus(r.status===401?"Sign in required":r.status===503?"Registry configuration incomplete":r.status===403?"Use the configured application origin":"Registry unavailable");setLastError("Refresh failed; registry data cleared.");}return;}
   const snapshot=await r.json();const next=parseRegistry(snapshot);if(live){setViewer(typeof snapshot.viewerName==="string"?snapshot.viewerName:"");setPreferenceAccount(typeof snapshot.viewerPreferenceKey==="string"&&presetStorageKey(snapshot.viewerPreferenceKey)?snapshot.viewerPreferenceKey:"");setData(next);setStatus("Connected");}
  }).catch(()=>{if(live){setData(null);setStatus("Registry unavailable");setLastError("Refresh failed; registry data cleared.");}}).finally(()=>{if(live){pending.current=false;setRefreshing(false);}});
  return()=>{live=false;controller.abort();pending.current=false;};
 },[revision]);
 const refresh=()=>{if(!pending.current){setRefreshing(true);setRevision(n=>n+1);}};
 const saveBudget=async(id:string,budgetReport:BudgetReport)=>{
  if(!data?.writable||data.integrityIssues.length||busy||pending.current||refreshing||eventInFlight.current)return false;
  const record=data.opportunities.find(o=>o.id===id);if(!record||!allowedDecisionActions(record,new Date()).includes("Pursue"))return false;
  eventInFlight.current=true;setBusy(true);setDecisionError("");
  try{
   const r=await fetch("/api/registry/decision",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:"Budget",budgetReport,requestId:crypto.randomUUID(),expectedVersion:record.version,expectedDecisionRun:latestDecisionRun(data.activity,id),expectedBudgetRun:latestBudgetReport(data.activity,id)?.run??null})});
   if(!r.ok)throw Error("Budget not confirmed");
   refresh();return true;
  }catch{setDecisionError("Budget not confirmed. Refresh before retrying.");return false;}finally{eventInFlight.current=false;setBusy(false);}
 };
 useEffect(()=>{if(!autoRefresh||!data||busy)return;const timer=window.setInterval(()=>{if(document.visibilityState==="visible"&&!pending.current)setRevision(n=>n+1);},60000);return()=>window.clearInterval(timer);},[autoRefresh,data,busy]);
  const writeEvent=async(id:string,action:PursuitAction|"Note"|"Timeframe",extra:Record<string,unknown>={},event?:string)=>{
   if(!data?.writable||data.integrityIssues.length||busy||pending.current||refreshing||eventInFlight.current)return false;
    const record=data.opportunities.find(o=>o.id===id);if(!record)return false;
    if(action!=="Note"&&action!=="Timeframe"){
     if(record.decision===action)return true;
     if(!allowedDecisionActions(record,new Date()).includes(action))return false;
    }
    eventInFlight.current=true;
    setBusy(true);setDecisionError("");
   try{
    const r=await fetch("/api/registry/decision",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({
      id,action,requestId:crypto.randomUUID(),expectedVersion:record.version,expectedDecisionRun:latestDecisionRun(data.activity,id),...extra
    })});
    const result=await r.json() as {ok?:boolean;run?:string;error?:string};
    if(!r.ok||!result.ok||!result.run)throw Error(result.error||"Write not confirmed");
    const run=result.run;
    setData(prev=>prev?{...prev,opportunities:prev.opportunities.map(o=>o.id===id&&action!=="Note"&&action!=="Timeframe"?{...o,decision:action}:o),
      activity:prev.activity.some(row=>row[0]===id&&row[3]===run)?prev.activity:[...prev.activity,[id,String(record.version),event??("APP:"+action),run]]}:prev);
    refresh();return true;
   }catch(e){setDecisionError((e instanceof Error?e.message:"Write not confirmed")+". Refresh before retrying.");return false;}
   finally{eventInFlight.current=false;setBusy(false);}
   };
   const decide=(id:string,action:PursuitAction)=>writeEvent(id,action);
  const saveNote=(id:string,note:ManualNote)=>writeEvent(id,"Note",{
   manualNote:note,expectedNoteRun:latestManualNote(data?.activity??[],id)?.run??null
  },noteEvent(note));
  const saveTimeframe=(id:string,report:TimeframeReport,expectedTimeframeRun:string|null)=>writeEvent(id,"Timeframe",{timeframeReport:report,expectedTimeframeRun},timeframeEvent(report));
  useEffect(()=>{
   const key=JSON.stringify([emailLink.opportunityId,emailLink.emailAction]);
   if(handledLink.current===key)return;
   const link={opportunityId:emailLink.opportunityId,emailAction:emailLink.emailAction};
   const error=emailLinkError(link);
   if(error){handledLink.current=key;setEmailMessage(error);setEmailPrompt(null);setLinkedId(null);setActive("Opportunities");return;}
   const intent=emailLinkIntent(link);
   if(!intent){handledLink.current=key;setEmailPrompt(null);setEmailMessage("");setLinkedId(null);return;}
   setActive("Opportunities");setOverviewScope(null);
    if(!data)return;
   handledLink.current=key;setEmailPrompt(null);setFilter("All");setFacets({...emptyFilters});setRecordFocusId(null);setQuery("");
   const record=data.opportunities.find(o=>o.id===emailLink.opportunityId);
   if(!record){setLinkedId(null);setEmailMessage("Opportunity not found in the canonical registry. No decision submitted.");return;}
   setLinkedId(record.id);setExpandedId(record.id);
   if(intent==="recorded-pursue"||intent==="recorded-decline"||intent==="recorded-archive"){
    const action=recordedEmailActions[intent];
    if(record.decision===action){const destination=destinationAfterEmailDecision(record,action);setActive(destination);setLinkedId(null);setEmailMessage(action+" is recorded in the registry. Opened "+destination+".");}
    else {setActive(lifecycle(record,new Date())==="Archive"?"Archive":"Opportunities");setEmailMessage("The current registry decision differs from the email result. No new decision submitted.");}
    return;
   }
   if(lifecycle(record,new Date())==="Archive"){
    setActive("Archive");setEmailMessage("This opportunity is archived. Details opened in Archive; no email decision is available.");return;
   }
   if(intent==="explore"){setEmailMessage("Explore: opportunity details opened. No decision submitted.");return;}
   const action=reviewIntents[intent];
   if(record.decision===action){
    const destination=destinationAfterEmailDecision(record,action);
    setActive(destination);setLinkedId(null);
    setEmailMessage(action+" was already recorded. Opened "+destination+". No new decision submitted.");return;
   }
   setEmailMessage("");
   setEmailPrompt(action);
  },[emailLink.opportunityId,emailLink.emailAction,data]);
  useEffect(()=>{
   if(!linkedId||!data||!emailPrompt)return;
   const record=data.opportunities.find(o=>o.id===linkedId);
   if(!record){setEmailPrompt(null);setEmailMessage("Opportunity no longer available. No decision submitted.");return;}
   if(lifecycle(record,new Date())==="Archive"){
    setEmailPrompt(null);setActive("Archive");setEmailMessage("This opportunity is now archived. No email decision submitted.");
   }
  },[data,linkedId,emailPrompt,clock]);
  const confirmEmailDecision=async()=>{
   if(!emailPrompt||!linkedId||emailSubmitting.current||!data?.writable||data.integrityIssues.length||busy||refreshing)return;
   const record=data.opportunities.find(o=>o.id===linkedId);
   if(!record||lifecycle(record,new Date())==="Archive"||!Number.isInteger(record.version)||record.version<1){setEmailPrompt(null);setEmailMessage("Opportunity unavailable for this decision. Refresh before retrying.");return;}
   emailSubmitting.current=true;const action=emailPrompt;setEmailPrompt(null);
   const confirmed=await decide(record.id,action);
   if(confirmed){
    const destination=destinationAfterEmailDecision(record,action);
    setOverviewScope(null);setShowAdvanced(false);setFilter("All");setFacets({...emptyFilters});setRecordFocusId(null);setQuery("");
    setLinkedId(null);setExpandedId(record.id);setActive(destination);
    setEmailMessage(`${action} confirmed by the registry. Opened ${destination}.`);
   }else setEmailMessage("Decision not confirmed. Refresh and reopen the email link before retrying.");
   emailSubmitting.current=false;
  };
 const resetWorkspaceScroll=()=>{if(typeof window!=="undefined"&&window.scrollY>0)window.scrollTo({top:0,behavior:"auto"});};
 const now=new Date(clock);
 const proposalDay=easternDay(now);
 useEffect(()=>{
  setProposalRead(null);
  if(active!=="Pursuit"||!preferenceAccount)return;
  const controller=new AbortController();
  void (async()=>{try{const response=await fetch("/api/registry/proposals",{headers:{"X-RFP-Preference-Account":preferenceAccount},credentials:"same-origin",cache:"no-store",signal:controller.signal});if(!response.ok)throw Error();const body=await response.json();const result=readProposalList(body,proposalDay);const extras=readProposalExtras(body,result.records,proposalDay);if(!controller.signal.aborted)setProposalRead({account:preferenceAccount,day:proposalDay,records:result.records,extras});}catch{/* Unavailable must never be shown as untracked. */}})();
  return ()=>controller.abort();
 },[active,preferenceAccount,proposalDay]);
 const proposalRecords=proposalRead?.account===preferenceAccount&&proposalRead.day===proposalDay?proposalRead.records:null;
 const allRecords=data?.opportunities??[];
 const eligible=allRecords.filter(o=>isGeneralOpportunity(o,now));
 const byDeadline=compareOpportunityDeadlines;
 const ceilings=eligible.filter(o=>comparableCeiling(o)!==null);
 const activeReview=eligible.filter(o=>reviewDisposition(o)==="Active opportunities").sort(byDeadline);
 const activeIds=new Set(activeReview.map(o=>o.id));
 const pendingReview=eligible.filter(o=>!activeIds.has(o.id)&&reviewDisposition(o)==="Awaiting your decision").sort(byDeadline);
 const archiveReview=allRecords.filter(o=>lifecycle(o,now)==="Archive");
 const generalRecords=[...eligible,...archiveReview];
 const bucket=active==="Verification"?"Verification":active==="Market intelligence"?"Market intelligence":"Active";
 // Summary metric destinations use exactly the same record sets as their counts.
 const pool=active==="Opportunities"?(overviewScope==="all"?generalRecords:overviewScope==="pending"?pendingReview:overviewScope==="ceilings"?ceilings:linkedId?allRecords:eligible):active==="Pursuit"?activeReview:active==="Archive"?archiveReview:allRecords.filter(o=>lifecycle(o,now)===bucket);
 const matches=(o:Opportunity)=>Boolean(data&&(filter==="All"||o.state===filter)&&matchesOpportunity(o,data,now,facets,query));
 const sortItems=(records:Opportunity[])=>records.sort((a,b)=>sort==="Qualification"?(data?effectiveQualificationRank(data,b.id,now)?.lower??-1:-1)-(data?effectiveQualificationRank(data,a.id,now)?.lower??-1:-1):sort==="Issuer"?a.issuer.localeCompare(b.issuer):sort==="Newest discovered"&&data?(discoveryDay(b,data)??"").localeCompare(discoveryDay(a,data)??"")||compareOpportunityDeadlines(a,b):sort==="Budget"?(workingBudgetSortValue(b,data?.activity??[])-workingBudgetSortValue(a,data?.activity??[])):compareOpportunityDeadlines(a,b));
 const items=sortItems(pool.filter(o=>(!linkedId||o.id===linkedId)&&(!recordFocusId||o.id===recordFocusId)&&matches(o)));
 const shownPending=sortItems(pendingReview.filter(matches)),shownActive=sortItems(activeReview.filter(matches));
 const filtered=Boolean(activeFilterCount(facets)||filter!=="All"||query.trim());
 const clearFilters=()=>{setFilter("All");setFacets({...emptyFilters});setQuery("");setRecordFocusId(null);setShowAllReview(false);};
 const selectWorkspace=(name:WorkspaceView)=>{setProposalRead(null);setProposalSelection("");resetWorkspaceScroll();setOverviewScope(null);setShowAdvanced(false);setShowAllReview(false);setActive(name);setSort("Deadline");setFilter("All");setFacets({...emptyFilters});setQuery("");setExpandedId(null);setRecordFocusId(null);setLinkedId(null);setEmailPrompt(null);setEmailMessage("");setMoveMessage("");};
 const currentPreset:FilterSnapshot|null=isPresetView(active)&&!overviewScope&&!recordFocusId&&!linkedId?{view:active,facets,status:active==="Pursuit"?"All":filter,sort,query}:null;
 const applyPreset=(snapshot:FilterSnapshot)=>{selectWorkspace(snapshot.view);setFacets({...snapshot.facets});setFilter(snapshot.status);setSort(snapshot.sort);setQuery(snapshot.query);sections.setOpen("records-"+snapshot.view,true);if(snapshot.view==="Opportunities"){sections.setOpen("awaiting-decision",true);sections.setOpen("active-opportunities",true);}};
 const recordSection="records-"+active;
 const openMetric=(name:WorkspaceView,scope:"all"|"pending"|"ceilings"|null=null)=>{selectWorkspace(name);setOverviewScope(scope);setSort("Deadline");sections.setOpen("records-"+name,true);if(scope&&scope!=="pending")setShowAdvanced(true);if(scope==="pending")sections.setOpen("awaiting-decision",true);};
 const openOpportunity=(o:Opportunity)=>{const destination=reviewDisposition(o)==="Active opportunities"?"Pursuit":"Opportunities";openMetric(destination,destination==="Opportunities"?(reviewDisposition(o)==="Awaiting your decision"?"pending":"all"):null);setShowAdvanced(true);setRecordFocusId(o.id);setQuery(o.issuer);setExpandedId(o.id);};
 useEffect(()=>{if(expandedId||linkedId)sections.setOpen(recordSection,true);},[expandedId,linkedId,recordSection]);
 const fold=(id:string)=>({id,open:sections.isOpen(id),onToggle:()=>sections.setOpen(id,!sections.isOpen(id))});
 const moveOpportunity=async(id:string,action:PursuitAction)=>{
  const record=data?.opportunities.find(o=>o.id===id);
  if(!data?.writable||data.integrityIssues.length||busy||pending.current||refreshing||!record||!["Restore","Archive"].includes(action)||!allowedDecisionActions(record,new Date()).includes(action))return;
  setMoveMessage("");
  if(!await decide(id,action))return;
  const restored=lifecycle({...record,decision:action},new Date());
  if(action==="Restore"&&["Active","Verification"].includes(restored)){
   openMetric("Opportunities","pending");setShowAdvanced(true);setMoveMessage(record.issuer+" returned to Open Opportunities. Prior decisions retained in history.");
  }else{
   const destination=restored==="Market intelligence"?"Market intelligence":"Archive";
   selectWorkspace(destination);setMoveMessage(record.issuer+" moved to "+destination+". Prior decisions retained in history.");
  }
  setExpandedId(id);
 };
 const dueReview=eligible.filter(o=>withinPacificDays(o,now,7)).sort(byDeadline);
 const filterByTag=(key:FilterKey,value:string)=>{
  if(linkedId)return;
  if(active==="Overview"){
   selectWorkspace("Opportunities");
   setFacets({...emptyFilters,[key]:value});
   sections.setOpen("awaiting-decision",true);sections.setOpen("active-opportunities",true);
  }else{
   setFacets(f=>({...f,[key]:value}));setRecordFocusId(null);setShowAllReview(false);
  }
 };
 const reviewCards=(opportunities:Opportunity[],paginate=false)=>data&&<div className="grid gap-3">{(!paginate||showAllReview||filtered?opportunities:opportunities.slice(0,5)).map(o=><OpportunityReviewCard key={o.id} opportunity={o} data={data} now={now} filters={facets} onFilter={filterByTag} onDecision={decide} onBudget={saveBudget} onNote={saveNote} onTimeframe={saveTimeframe} busy={busy||refreshing} pursuitActions={reviewDisposition(o)==="Active opportunities"?<PursuitMoveMenu o={o} now={now} data={data} busy={busy||refreshing} onMove={moveOpportunity}/>:undefined}/>)}{!opportunities.length&&<p className="text-slate-400">No matching opportunities.</p>}{paginate&&!filtered&&opportunities.length>5&&<button className={btn+" justify-self-start"} onClick={()=>setShowAllReview(v=>!v)}>{showAllReview?"Show fewer":"Show all "+opportunities.length+" opportunities"}</button>}</div>;
 const summaryCards=[
   {label:"Total opportunities",value:data?generalRecords.length:undefined,onClick:()=>openMetric("Opportunities","all")},
   {label:"Awaiting your decision",value:data?pendingReview.length:undefined,onClick:()=>openMetric("Opportunities","pending")},
   {label:"In pursuit",value:data?activeReview.length:undefined,onClick:()=>openMetric("Pursuit")}
  ];
 return <div className="hph-suite hph-rfp min-h-screen">
  <header className="hph-header"><img src="/brand/hph.png" alt="Helping People Help" /><strong className="hph-title">RFP Intelligence Lab</strong>
    <div className="hph-user">{data&&<span>{viewer}</span>}{data?<form action="/api/auth/logout" method="post"><button title="Sign out of RFP Intelligence Lab" >Sign out</button></form>:<a  href={digestSignInHref(emailLink)}>Sign in with Google</a>}</div>
  </header>
  <div ref={workspaceRef} className="rfp-sticky-workspace"><WorkspaceNavigation active={active} onSelect={selectWorkspace} operatorMode={Boolean(data)&&operatorMode} />
 <section className="min-w-0 p-5 sm:p-8"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className={active==="Overview"&&data?"sr-only":"mt-2 text-3xl font-semibold"}>{active==="Opportunities"&&overviewScope==="all"?"All opportunities":active==="Opportunities"&&overviewScope==="pending"?"Awaiting your decision":active==="Opportunities"&&overviewScope==="ceilings"?"Published ceilings":active}</h1></div><div className="flex flex-wrap items-center gap-2"><span role="status" className="text-xs text-slate-300">{status}</span><button className={btn} disabled={refreshing||busy} onClick={refresh}>{refreshing?"Refreshing":"Refresh"}</button>{data&&<label className="text-xs text-slate-300"><input type="checkbox" checked={autoRefresh} onChange={e=>setAutoRefresh(e.target.checked)}/> Auto-refresh (60s, visible tab)</label>}</div></div>
 {!data&&<><PublicHomepage /><div className={panel+" mt-4"}><h2 className="font-semibold">Registry not connected</h2><p className="mt-2 text-sm text-slate-400">Sign in on the configured application domain. No cached or sample procurement data is displayed.</p></div></>}
 {decisionError&&<p role="alert" className="mt-3 text-amber-200">{decisionError}</p>}
 {moveMessage&&<p role="status" className="mt-3 text-foreground">{moveMessage}</p>}
 {lastError&&<p role="alert" className="mt-3 text-amber-200">{lastError}</p>}
  {(emailMessage||emailPrompt||(!data&&emailLinkIntent(emailLink)))&&<section aria-label="Email opportunity action" className="mt-5 border-y border-border py-3 text-foreground">
    {emailPrompt&&data?<div className="flex flex-wrap items-center gap-3"><div className="flex-1 min-w-0"><h2 className="font-semibold break-words">{data.opportunities.find(o=>o.id===linkedId)?.issuer}</h2>{(!data.writable||data.integrityIssues.length>0)&&<p role="status" className="text-sm">Decision unavailable. Refresh after write access is restored.</p>}</div>
    <Button aria-label={emailPrompt+" opportunity"} disabled={!data.writable||data.integrityIssues.length>0||busy||refreshing} onClick={confirmEmailDecision}>{emailPrompt}</Button><Button variant="outline" disabled={busy} onClick={()=>{setLinkedId(null);setEmailPrompt(null);setEmailMessage("Email action cancelled. No decision submitted.");}}>Show all records</Button></div>:
    <><p role="status" className="break-words">{emailMessage||"Sign in and load the registry to open this email link. No decision submitted. Google sign-in will return you to this opportunity link."}</p>{linkedId&&<Button className="mt-3" variant="outline" disabled={busy} onClick={()=>{setLinkedId(null);setEmailPrompt(null);setEmailMessage("");}}>Show all records in this section</Button>}</>}
  </section>}
 {data&&data.integrityIssues.length>0&&<p role="alert" className="mt-3 text-amber-200">Registry integrity check failed. Decisions disabled; reconcile registry before use.</p>}
 {data&&active!=="Pursuit"&&(active!=="Opportunities"||!data.writable)&&<p className="mt-3 text-xs text-slate-400">Retrieved {new Date(data.retrievedAt).toLocaleString("en-US",{timeZone:"America/New_York"})} ET · Writer mode: {data.writerMode||"Unknown"} · {data.writable?"Decision writeback enabled":"Read-only"} · Recorded status is not fresh issuer verification.</p>}
 {active==="Overview"&&<><div className="mt-3 grid gap-3 sm:grid-cols-3">{summaryCards.map(({label,value,onClick})=><button key={label} type="button" className={panel+" rfp-dashboard-card text-left"} disabled={!data} onClick={onClick}><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-2xl font-semibold">{value??"Unavailable"}</p><ArrowUpRight aria-hidden="true" className="rfp-card-arrow size-4"/></button>)}</div>
 {data&&<>
 <CollapsibleSection {...fold("due-soon")} title="Due within 7 days" count={dueReview.length} className="mt-6">{reviewCards(dueReview)}</CollapsibleSection></>}</>}
 {data&&!linkedId&&["Opportunities","Pursuit","Archive","Verification","Market intelligence"].includes(active)&&<OpportunityFiltersBar key={active} leading={isPresetView(active)&&preferenceAccount?<SavedFilterPresets key={preferenceAccount} account={preferenceAccount} view={active} current={currentPreset} onApply={applyPreset}/>:undefined} filters={facets} onChange={value=>{setFacets(value);setRecordFocusId(null);setShowAllReview(false);}} query={query||filter!=="All"?"active":""} onClear={clearFilters}><input aria-label="Search opportunities" className={btn+" flex-1 bg-slate-900"} value={query} onChange={e=>{setRecordFocusId(null);setQuery(e.target.value);setShowAllReview(false);}} placeholder="Search issuer, scope or notes"/>{active!=="Pursuit"&&<select aria-label="Filter status" className={btn+" bg-slate-900"} value={filter} onChange={e=>{setFilter(e.target.value);setShowAllReview(false);}}>{Array.from(new Set(["All",filter,...pool.map(o=>o.state)])).map(s=><option key={s}>{s}</option>)}</select>}<select aria-label="Sort opportunities" className={btn+" bg-slate-900"} value={sort} onChange={e=>setSort(e.target.value)}>{(active==="Pursuit"?["Deadline","Newest discovered","Issuer","Budget"]:["Deadline","Newest discovered","Issuer","Budget","Qualification"]).map(s=><option key={s}>{s}</option>)}</select></OpportunityFiltersBar>}
 {data&&active==="Opportunities"&&!linkedId&&(!overviewScope||overviewScope==="pending")&&<CollapsibleSection {...fold("awaiting-decision")} title="Awaiting your decision" count={shownPending.length} className="mt-6">
  <button className={btn+" mb-4"} onClick={()=>setShowAdvanced(v=>!v)}>{showAdvanced?"Hide":"Show"} all opportunities and advanced fields</button>
  {!showAdvanced&&<>{overviewScope==="pending"&&<p className="mb-3 text-sm text-slate-400">{shownPending.length} matching records</p>}{filtered&&!overviewScope&&<p className="mb-3 text-sm text-slate-400">{shownPending.length} of {pendingReview.length} awaiting decision</p>}{reviewCards(shownPending,true)}</>}
 </CollapsibleSection>}
 {data&&active==="Opportunities"&&!overviewScope&&!showAdvanced&&!linkedId&&<CollapsibleSection {...fold("active-opportunities")} title="Active opportunities" count={shownActive.length} className="mt-6">{filtered&&<p className="mb-3 text-sm text-slate-400">{shownActive.length} of {activeReview.length} active opportunities</p>}{reviewCards(shownActive)}</CollapsibleSection>}
 {data&&(active!=="Opportunities"||showAdvanced||linkedId||(overviewScope&&overviewScope!=="pending"))&&["Opportunities","Archive","Verification","Market intelligence","Pursuit"].includes(active)&&<CollapsibleSection {...fold(recordSection)} title="Opportunity records" count={items.length} className="mt-6">{overviewScope==="ceilings"&&<p className="mb-3 text-sm text-slate-400">Active and verification records with comparable issuer-published ceilings. Annual or optional-service ceilings are excluded; this is not expected revenue.</p>}{recordFocusId&&<button className={btn+" mb-3"} onClick={()=>{setRecordFocusId(null);setQuery("");setExpandedId(null);}}>Show all records in this section</button>}<p className="mb-3 text-sm text-slate-400">{items.length} matching records</p>{active!=="Pursuit"&&!data.writable&&<p className="mb-3 text-sm text-amber-200">Decisions require write authorization, a clean registry and an available writer.</p>}<OpportunityTable key={active} items={items} now={now} data={data} onDecision={decide} onMove={moveOpportunity} onBudget={saveBudget} onNote={saveNote} onTimeframe={saveTimeframe} busy={busy||refreshing} expandId={expandedId} showActions={active!=="Pursuit"&&!emailPrompt} showMoveMenu={active==="Pursuit"} proposalRecords={proposalRecords} proposalExtras={proposalRead?.account===preferenceAccount&&proposalRead.day===proposalDay?proposalRead.extras:null} onProposal={active==="Pursuit"&&preferenceAccount?(id)=>{selectWorkspace("Proposals");setProposalSelection(id);}:undefined} filters={facets} onFilter={linkedId?undefined:filterByTag}/></CollapsibleSection>}
 {data&&active==="Proposals"&&(preferenceAccount?<ProposalLifecycleWorkspace key={preferenceAccount} account={preferenceAccount} opportunities={allRecords} eligibleIds={activeReview.map(o=>o.id)} today={proposalDay} initialSelected={proposalSelection}/>:<p role="status">Sign in to view shared proposal records.</p>)}
 {data&&active==="Calendar"&&<OpportunityCalendar opportunities={eligible} data={data} now={now} onOpen={openOpportunity}/>}
 {data&&active==="Qualification"&&<CollapsibleSection {...fold("qualification-records")} title="Qualification records" className={panel+" mt-6"}><p className="mb-3 text-sm text-slate-400">Stored LAB-US-01 v0.2 qualification scores only, across the full canonical registry; no v0.3 scores exist. Zero evidence coverage is not a scored opportunity.</p><Rows rows={data.qualification.filter((r,i)=>i===0||data!.opportunities.some(o=>o.id===r[0]&&["Active","Verification"].includes(lifecycle(o,now))))}/></CollapsibleSection>}
 {data&&active==="Evidence"&&<CollapsibleSection {...fold("evidence-records")} title="Evidence records" className="mt-6"><p className="mb-3 text-sm text-slate-400">Recorded evidence and provenance, not a new issuer verification. Includes historical records across the full canonical registry.</p>{data!.opportunities.filter(o=>evidenceFor(data,o.id).length>0).map(o=><details className={panel+" mb-3"} key={o.id}><summary className="cursor-pointer font-medium">{o.issuer}<InternationalEngagementTag opportunity={o}/> · {evidenceFor(data,o.id).length} evidence records</summary><p className="mt-2 text-xs text-slate-400">{o.id}</p>{evidenceFor(data,o.id).map((e,i)=><div key={i} className="mt-3 border-t border-slate-800 pt-3"><p className="text-sm">{e.status||"Verification unknown"}</p><p className="text-xs text-slate-400">{e.origin}</p>{e.url&&<a className="text-teal-300 underline" href={e.url} target="_blank" rel="noopener noreferrer">Open evidence document</a>}</div>)}</details>)}</CollapsibleSection>}
 {data&&active==="Activity"&&<CollapsibleSection {...fold("registry-activity")} title="Registry audit history" className={panel+" mt-6"}><p className="mb-3 text-sm text-slate-400">Record-level history for the full canonical registry, newest appended records first. Read-only.</p><input aria-label="Search activity" className={btn+" mb-3 w-full bg-slate-900"} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search ID, event or run"/><Rows rows={[data.activity[0]??["ID","Version","Event","Run"],...data.activity.slice(1).filter(r=>r.join(" ").toLowerCase().includes(query.toLowerCase())).reverse()]}/></CollapsibleSection>}
 {data&&active==="Sources"&&<div className="mt-6 grid gap-4"><CollapsibleSection {...fold("source-registry")} title="Source registry" className={panel}><Rows rows={data.sources}/></CollapsibleSection><CollapsibleSection {...fold("search-run-history")} title="Search run history" className={panel}><p className="mt-1 mb-2 text-sm text-slate-400">Current run rows do not include an explicit run type, so imports and discovery runs cannot be reliably distinguished.</p><Rows rows={data.runs}/></CollapsibleSection></div>}
 </section></div></div>;
}






