import { deadlineInstant } from "@/lib/deadline";
import { budgetFacts, comparableCeiling } from "@/lib/budget-facts";
import { latestDecisionRun } from "@/lib/decision-state";
import { latestBudgetReport, reviewDisposition, reviewDeadlineDay, budgetDisplay, publishedCeiling, displayReviewDeadline, compactBudget, scopeDetail, noteEvent, latestManualNote, type BudgetReport, type ManualNote } from "@/lib/opportunity-review";
import { OpportunityReviewCard } from "@/components/opportunity-review-card";
import { OpportunityTeamBuilder } from "@/components/opportunity-team-builder";
import { decisionOrder, projectTimeframe, reviewIntents } from "@/lib/opportunity-decision-controls";
import { OpportunityShare } from "@/components/opportunity-share";
import { useEffect, useRef, useState } from "react";
import { WorkspaceNavigation, type WorkspaceView } from "@/components/workspace-navigation";
import { StickySectionHeading, StickyTable, useStickyWorkspace } from "@/components/sticky-workspace";
import { daysLeft, deadlineKind, lifecycle, evidenceFor, submissionGroups, commercialMetrics, qualificationRank, metrics, parseRegistry, safeUrl, allowedDecisionActions, type Registry, type Opportunity, type PursuitAction } from "@/lib/registry-model";
import { legacyMilestone } from "@/lib/milestone-shadow";
import { profileLabel, isV03Excluded, deadlineDiagnostics } from "@/lib/profile-view";
import { BudgetIntelligenceOverview, BudgetIntelligencePanel } from "@/components/budget-intelligence";
import { Button } from "@/components/ui/button";
import { PublicHomepage } from "@/components/public-homepage";
import { digestSignInHref, emailLinkError, emailLinkIntent, recordedEmailActions, type EmailLinkSearch } from "@/lib/email-deep-link";

const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n);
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
function OpportunityList({items,now,data,publishedOnly=false}:{items:Opportunity[];now:Date;data:Registry;publishedOnly?:boolean}){
 return <div className="grid gap-3">{items.map(o=>{const d=daysLeft(o.deadline,now),url=safeUrl(o.url);return <details key={o.id} className={panel}><summary className="cursor-pointer"><span className="font-semibold">{o.issuer}</span><span className="ml-2 text-xs text-teal-300">{["Active","Verification"].includes(lifecycle(o,now))?reviewDisposition(o):lifecycle(o,now)}</span><p className="mt-1 text-sm text-slate-300">{o.scope}</p><p className="mt-2 text-xs text-slate-400">{displayReviewDeadline(o.deadline)} · {d===null?(deadlineKind(o.deadline)==="Rolling"?"Rolling submission":"Unknown date"):d<0?"Recorded date past":d+" calendar days"} · {publishedOnly?compactBudget(publishedCeiling(o))+" (published ceiling)":budgetDisplay(o,data.activity)}</p><p className="mt-1 text-xs text-slate-400">Project timeframe: {projectTimeframe(o,data)}</p></summary><div className="mt-4 border-t border-slate-800 pt-4 text-sm"><p>{o.notes||"No notes recorded"}</p><p className="mt-2 text-slate-400">{o.type} · {o.basis||"Unknown budget basis"} · {o.id}</p>{url&&<a className="mt-3 inline-block text-teal-300 underline" href={url} target="_blank" rel="noopener noreferrer">Official procurement source</a>}{data.shareEnabled&&<div className="mt-3"><OpportunityShare opportunity={o} className={btn}/></div>}<BudgetIntelligencePanel opportunityId={o.id}/></div></details>})}{!items.length&&<p className="text-slate-400">No matching opportunities.</p>}</div>;
}
function destinationAfterEmailDecision(o:Opportunity,action:PursuitAction):WorkspaceView{
 const next={...o,decision:action};
 const destination=lifecycle(next,new Date());
 if(destination==="Archive")return "Archive";
 if(destination==="Market intelligence")return "Market intelligence";
 return reviewDisposition(next)==="Active opportunities"?"Pursuit":destination==="Verification"?"Verification":"Opportunities";
}
// Pursuit is a proposal workspace. Keep canonical provenance and intelligence in
// the advanced registry views; do not treat an internal report as an issuer budget.
function pursuitBudget(o:Opportunity){
 const facts=budgetFacts(o);
 switch(facts.kind){
  case "range":return compactBudget(facts.low)+"–"+compactBudget(facts.high);
  case "ceiling":return o.id==="RFP-SHASTA-27-12"?compactBudget(facts.amount)+" (annual ceiling, unverified)": "Up to "+compactBudget(facts.amount)+(facts.qualified?" (qualified ceiling)":"");
  case "published":return compactBudget(facts.amount);
  default:return "Not published";
 }
}
function pursuitBudgetSort(o:Opportunity){
 const facts=budgetFacts(o);
 return facts.kind==="unknown"?-1:facts.kind==="range"?facts.high:facts.amount;
}
function pursuitSource(o:Opportunity,data:Registry){
 if(o.id==="RFP-LAWYERING-202611-STRATEGY")return null;
 if(o.id==="RFP-SHASTA-27-12")return "https://procurement.opengov.com/portal/shastaca/projects/317025";
 // Prefer associated solicitation PDFs over a generic procurement landing page.
 return evidenceFor(data,o.id).find(e=>e.url&&/\b(rfp|solicitation|request for proposals|original procurement)\b/i.test(e.origin)&&/\.pdf(?:$|[?#])/i.test(e.url))?.url??safeUrl(o.url);
}
function PursuitMoveMenu({o,now,data,busy,onMove}:{o:Opportunity;now:Date;data:Registry;busy:boolean;onMove:(id:string,action:PursuitAction)=>void}){
 const allowed=allowedDecisionActions(o,now);
 return <select aria-label={"Move to "+o.issuer} className={btn+" max-w-full bg-background text-foreground disabled:opacity-40"} value="" disabled={!data.writable||busy||data.integrityIssues.length>0} onChange={e=>{const action=e.target.value as PursuitAction;if(["Restore","Decline","Archive"].includes(action)&&allowedDecisionActions(o,new Date()).includes(action))onMove(o.id,action);}}><option value="" disabled>Move to</option>{allowed.includes("Restore")&&<option value="Restore">Return to Open Opportunities</option>}{allowed.includes("Decline")&&<option value="Decline">Decline</option>}{allowed.includes("Archive")&&<option value="Archive">Archive</option>}</select>;
}
function OpportunityTable({items,now,data,onDecision,onMove,busy,expandId,showActions,showMoveMenu}:{items:Opportunity[];now:Date;data:Registry;onDecision:(id:string,action:PursuitAction)=>void;onMove:(id:string,action:PursuitAction)=>void;busy:boolean;expandId:string|null;showActions:boolean;showMoveMenu:boolean}){
 const detailRefs=useRef(new Map<string,HTMLDetailsElement>());
 const targetPresent=items.some(o=>o.id===expandId);
 useEffect(()=>{if(expandId&&targetPresent){const details=detailRefs.current.get(expandId);if(details)details.open=true;}},[expandId,targetPresent]);
 if(showMoveMenu)return <><StickyTable headers={["Opportunity","Deadline (PT)","Published budget","Decision"]} tableClassName="min-w-[640px]" scrollClassName="rounded-xl border border-slate-800"><tbody>{items.map(o=>{
  const url=pursuitSource(o,data),scope=scopeDetail(o),note=latestManualNote(data.activity,o.id)?.note.text;
  return <tr className="border-t border-slate-800 align-top" key={o.id}>
   <td className="p-3 w-[48%]"><details data-opportunity-details={o.id} ref={node=>{if(node)detailRefs.current.set(o.id,node);else detailRefs.current.delete(o.id);}}>
    <summary className="cursor-pointer font-medium">{o.issuer}</summary>
    <div className="mt-3 space-y-3 text-sm">
     <div><h3 className="font-semibold">Scope of work</h3><p className="mt-1 whitespace-pre-wrap">{scope.overview}</p>{scope.source&&scope.components.length>0&&<ul className="mt-2 list-disc space-y-1 pl-5">{scope.components.map(c=><li key={c}>{c}</li>)}</ul>}</div>
     {note&&<div><h3 className="font-semibold">Key considerations</h3><p className="mt-1 whitespace-pre-wrap">{note}</p></div>}
     <OpportunityTeamBuilder opportunity={o} data={data} headingLevel={3}/>
    </div>
   </details></td>
   <td className="p-3 whitespace-nowrap">{displayReviewDeadline(o.deadline)}</td>
   <td className="p-3">{pursuitBudget(o)}</td>
   <td className="p-3"><div data-testid="decision-cell">{o.decision||o.state}</div><div className="mt-2 flex flex-col items-start gap-2">
    {url?<Button asChild><a href={url} target="_blank" rel="noopener noreferrer">View RFP</a></Button>:<span className="text-sm text-slate-400">RFP link unavailable</span>}
    <PursuitMoveMenu o={o} now={now} data={data} busy={busy} onMove={onMove}/>
   </div></td>
  </tr>;
 })}</tbody></StickyTable>{!items.length&&<p className="p-4 text-slate-400">No matching opportunities.</p>}</>;
 return <><StickyTable headers={["Opportunity","Deadline","Budget","Profile relevance","Lifecycle","Qualification (stored v0.2)","Manual decision",...(showActions?["Actions"]:[])]} tableClassName="min-w-[1100px]" scrollClassName="rounded-xl border border-slate-800"><tbody>{items.map(o=>{const q=qualificationRank(data,o.id),url=safeUrl(o.url),archived=lifecycle(o,now)==="Archive";return <tr className="border-t border-slate-800 align-top" key={o.id}><td className="p-3"><details data-opportunity-details={o.id} ref={node=>{if(node)detailRefs.current.set(o.id,node);else detailRefs.current.delete(o.id);}}><summary className="cursor-pointer font-medium">{o.issuer}</summary><p className="mt-2 max-w-md whitespace-pre-wrap text-slate-400">{o.notes}</p><p className="mt-2 text-xs text-slate-400">{o.id}</p>{(()=>{const l=legacyMilestone(o.deadline);return <div className="mt-2 border-l border-amber-700 pl-2 text-xs" data-testid="legacy-milestone"><p className="font-medium">Legacy milestone observation</p><p>Raw deadline: {l.raw}</p><p className="text-slate-400">Role: {l.role} · Timezone label: {l.timezoneLabel??"Not present"} · Normalized UTC: {l.normalizedUtc} · Verified at: {l.verifiedAt} · Controlling status: {l.controlling}</p><p className="text-slate-400">Current lifecycle still uses the existing deadline rule.</p></div>;})()}<p className="mt-2 text-xs text-slate-400">Record-associated evidence only. Milestone link, verification timestamp and amendment ID: unavailable in the current schema.</p>{evidenceFor(data,o.id).map((e,i)=><div key={i} className="mt-2 border-l border-slate-700 pl-2 text-xs"><p>{e.status||"Verification unknown"}</p><p className="text-slate-400">{e.origin}</p><p className="text-slate-400">Milestone link: Unavailable · Verified at: Unavailable · Amendment ID: Unavailable</p>{e.url&&<a className="text-teal-300 underline" href={e.url} target="_blank" rel="noopener noreferrer">Evidence document {i+1}</a>}</div>)}{url&&<a href={url} target="_blank" rel="noopener noreferrer" className="text-teal-300 underline">Official procurement source</a>}<BudgetIntelligencePanel opportunityId={o.id}/></details><p className="mt-1 text-slate-400">{o.scope}</p><p className="mt-1 text-xs text-teal-300">{o.type}</p></td><td className="p-3">{displayReviewDeadline(o.deadline)}<p className="mt-1 text-xs text-slate-400">{deadlineKind(o.deadline)}</p></td><td className="p-3">{budgetDisplay(o,data.activity)}<p className="mt-1 text-xs">Project timeframe: {projectTimeframe(o,data)}</p><p className="mt-1 max-w-xs text-xs text-slate-400">{o.basis}</p></td><td className="p-3" data-testid="profile-cell"><span className={isV03Excluded(o.id)?"text-amber-200":"text-slate-300"}>{profileLabel(o.id)}</span></td><td className="p-3" data-testid="lifecycle-cell">{lifecycle(o,now)}<p className="text-xs text-slate-400">{o.state||"Unknown state"}</p></td><td className="p-3">{q?q.lower+"–"+q.upper+" · "+q.coverage+"% evidence"+(q.coverage<100?" · Partial":""):"Not scored"}{q&&<p className="text-slate-400">{q.gate} · {q.tier}</p>}</td><td className="p-3"><div data-testid="decision-cell">{o.decision||"None recorded"}</div></td>{showActions&&<td className="p-3"><div className="flex flex-wrap justify-end gap-1">{data.shareEnabled&&<OpportunityShare opportunity={o} className={btn}/>}{archived?allowedDecisionActions(o,now).includes("Restore")&&<button disabled={!data.writable||busy||data.integrityIssues.length>0} className={btn+" disabled:opacity-40"} title="Return to open review" onClick={()=>onMove(o.id,"Restore")}>Restore</button>:decisionOrder.map(action=>action==="Auto-Pursue"?<button key={action} disabled title="Automated pursuit is deferred pending approval controls" className={btn+" disabled:opacity-40"}>{action}</button>:<button key={action} disabled={!data.writable||busy} className={btn+" disabled:opacity-40"} onClick={()=>onDecision(o.id,action)}>{action}</button>)}</div></td>}</tr>})}</tbody></StickyTable>{!items.length&&<p className="p-4 text-slate-400">No matching opportunities.</p>}</>;
}
export function RfpWorkspace({emailLink={opportunityId:"",emailAction:""}}:{emailLink?:EmailLinkSearch}={}){
 const workspaceRef=useStickyWorkspace();
 const [active,setActive]=useState<WorkspaceView>("Overview");
 const [overviewScope,setOverviewScope]=useState<"all"|"pending"|null>(null);
 const [data,setData]=useState<Registry|null>(null);
 const [viewer,setViewer]=useState("");
 const [status,setStatus]=useState("Loading registry");
 const [revision,setRevision]=useState(0);
 const [query,setQuery]=useState("");
 const [expandedId,setExpandedId]=useState<string|null>(null);
  const [linkedId,setLinkedId]=useState<string|null>(null);
  const [emailPrompt,setEmailPrompt]=useState<"Shortlist"|"Decline"|"Pursue"|"Archive"|null>(null);
  const [emailMessage,setEmailMessage]=useState("");
  const handledLink=useRef("");
  const emailSubmitting=useRef(false);
 const [filter,setFilter]=useState("All");
 const [sort,setSort]=useState("Deadline");
 const [busy,setBusy]=useState(false);
 const [showAdvanced,setShowAdvanced]=useState(false);
 const [showAllReview,setShowAllReview]=useState(false);
 const [showAllActive,setShowAllActive]=useState(false);
 const [decisionError,setDecisionError]=useState("");
 const [moveMessage,setMoveMessage]=useState("");
 const [clock,setClock]=useState(()=>Date.now());
 const [autoRefresh,setAutoRefresh]=useState(false);
 const [refreshing,setRefreshing]=useState(false);
 const [lastError,setLastError]=useState("");
 const pending=useRef(false);
 useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{
  const controller=new AbortController();let live=true;pending.current=true;setRefreshing(true);setLastError("");
  fetch("/api/registry",{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async r=>{
   if(!r.ok){if(live){setData(null);setStatus(r.status===401?"Sign in required":r.status===503?"Registry configuration incomplete":r.status===403?"Use the configured application origin":"Registry unavailable");setLastError("Refresh failed; registry data cleared.");}return;}
   const snapshot=await r.json();const next=parseRegistry(snapshot);if(live){setViewer(typeof snapshot.viewerName==="string"?snapshot.viewerName:"");setData(next);setStatus("Connected");}
  }).catch(()=>{if(live){setData(null);setStatus("Registry unavailable");setLastError("Refresh failed; registry data cleared.");}}).finally(()=>{if(live){pending.current=false;setRefreshing(false);}});
  return()=>{live=false;controller.abort();pending.current=false;};
 },[revision]);
 const refresh=()=>{if(!pending.current){setRefreshing(true);setRevision(n=>n+1);}};
 const saveBudget=async(id:string,budgetReport:BudgetReport)=>{
  if(!data?.writable||busy||pending.current)return false;
  const record=data.opportunities.find(o=>o.id===id);if(!record)return false;
  setBusy(true);setDecisionError("");
  try{
   const r=await fetch("/api/registry/decision",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:"Budget",budgetReport,requestId:crypto.randomUUID(),expectedVersion:record.version,expectedDecisionRun:latestDecisionRun(data.activity,id),expectedBudgetRun:latestBudgetReport(data.activity,id)?.run??null})});
   if(!r.ok)throw Error("Budget not confirmed");
   refresh();return true;
  }catch{setDecisionError("Budget not confirmed. Refresh before retrying.");return false;}finally{setBusy(false);}
 };
 useEffect(()=>{if(!autoRefresh||!data||busy)return;const timer=window.setInterval(()=>{if(document.visibilityState==="visible"&&!pending.current)setRevision(n=>n+1);},60000);return()=>window.clearInterval(timer);},[autoRefresh,data,busy]);
  const writeEvent=async(id:string,action:PursuitAction|"Note",extra:Record<string,unknown>={},event?:string)=>{
   if(!data?.writable||busy||pending.current||refreshing)return false;
   const record=data.opportunities.find(o=>o.id===id);if(!record)return false;
   setBusy(true);setDecisionError("");
   try{
    const r=await fetch("/api/registry/decision",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({
      id,action,requestId:crypto.randomUUID(),expectedVersion:record.version,expectedDecisionRun:latestDecisionRun(data.activity,id),...extra
    })});
    const result=await r.json() as {ok?:boolean;run?:string;error?:string};
    if(!r.ok||!result.ok||!result.run)throw Error(result.error||"Write not confirmed");
    const run=result.run;
    setData(prev=>prev?{...prev,opportunities:prev.opportunities.map(o=>o.id===id&&action!=="Note"?{...o,decision:action}:o),
      activity:[...prev.activity,[id,String(record.version),event??("APP:"+action),run]]}:prev);
    refresh();return true;
   }catch(e){setDecisionError((e instanceof Error?e.message:"Write not confirmed")+". Refresh before retrying.");return false;}
   finally{setBusy(false);}
  };
  const decide=(id:string,action:PursuitAction)=>writeEvent(id,action);
  const saveNote=(id:string,note:ManualNote)=>writeEvent(id,"Note",{
   manualNote:note,expectedNoteRun:latestManualNote(data?.activity??[],id)?.run??null
  },noteEvent(note));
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
   handledLink.current=key;setEmailPrompt(null);setFilter("All");setQuery("");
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
   setEmailMessage("Confirm the action below to record your decision. No decision has been submitted.");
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
    setOverviewScope(null);setShowAdvanced(false);setFilter("All");setQuery("");
    setLinkedId(null);setExpandedId(record.id);setActive(destination);
    setEmailMessage(`${action} confirmed by the registry. Opened ${destination}.`);
   }else setEmailMessage("Decision not confirmed. Refresh and reopen the email link before retrying.");
   emailSubmitting.current=false;
  };
 const resetWorkspaceScroll=()=>{if(typeof window!=="undefined"&&window.scrollY>0)window.scrollTo({top:0,behavior:"auto"});};
 const openOpportunity=(id:string,issuer:string)=>{resetWorkspaceScroll();setOverviewScope(null);setShowAdvanced(true);setActive("Opportunities");setFilter("All");setQuery(issuer);setExpandedId(id);};
 const now=new Date(clock);
 const m=data?metrics(data,now):null;
 const commercial=data?commercialMetrics(data,now):null;
 const allRecords=data?.opportunities??[];
 const eligible=(data?.opportunities||[]).filter(o=>["Active","Verification"].includes(lifecycle(o,now)));
 const byDeadline=compareOpportunityDeadlines;
 const activeReview=eligible.filter(o=>reviewDisposition(o)==="Active opportunities").sort(byDeadline);
 const activeIds=new Set(activeReview.map(o=>o.id));
 const pendingReview=eligible.filter(o=>!activeIds.has(o.id)&&reviewDisposition(o)==="Awaiting your decision").sort(byDeadline);
 const archiveReview=allRecords.filter(o=>lifecycle(o,now)==="Archive");
 const bucket=active==="Verification"?"Verification":active==="Market intelligence"?"Market intelligence":"Active";
 // Summary metric destinations use exactly the same record sets as their counts.
 const pool=active==="Opportunities"?(overviewScope==="all"?allRecords:overviewScope==="pending"?pendingReview:allRecords.filter(o=>lifecycle(o,now)!=="Archive")):active==="Pursuit"?activeReview:active==="Archive"?archiveReview:allRecords.filter(o=>lifecycle(o,now)===bucket);
 const items=pool.filter(o=>(!linkedId||o.id===linkedId)&&(filter==="All"||o.state===filter)&&[o.issuer,o.scope,o.notes,o.id].join(" ").toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==="Qualification"?(data?qualificationRank(data,b.id)?.lower??-1:-1)-(data?qualificationRank(data,a.id)?.lower??-1:-1):sort==="Issuer"?a.issuer.localeCompare(b.issuer):sort==="Budget"?(active==="Pursuit"?pursuitBudgetSort(b)-pursuitBudgetSort(a):(b.budget??-1)-(a.budget??-1)):compareOpportunityDeadlines(a,b));
 const selectWorkspace=(name:WorkspaceView)=>{resetWorkspaceScroll();setOverviewScope(null);setShowAdvanced(false);setActive(name);if(name==="Pursuit")setSort(s=>s==="Qualification"?"Deadline":s);setFilter("All");setQuery("");setExpandedId(null);setLinkedId(null);setEmailPrompt(null);setEmailMessage("");setMoveMessage("");};
 const openMetric=(name:WorkspaceView,scope:"all"|"pending"|null=null)=>{selectWorkspace(name);setOverviewScope(scope);setSort("Deadline");if(scope)setShowAdvanced(true);};
 const moveOpportunity=async(id:string,action:PursuitAction)=>{
  const record=data?.opportunities.find(o=>o.id===id);
  if(!data?.writable||data.integrityIssues.length||busy||pending.current||refreshing||!record||!["Restore","Decline","Archive"].includes(action)||!allowedDecisionActions(record,new Date()).includes(action))return;
  setMoveMessage("");
  if(!await decide(id,action))return;
  const restored=lifecycle({...record,decision:action},new Date());
  if(action==="Restore"&&["Active","Verification"].includes(restored)){
   openMetric("Opportunities","pending");setMoveMessage(record.issuer+" returned to Open Opportunities. Prior decisions retained in history.");
  }else{
   const destination=restored==="Market intelligence"?"Market intelligence":"Archive";
   selectWorkspace(destination);setMoveMessage(record.issuer+" moved to "+destination+". Prior decisions retained in history.");
  }
  setExpandedId(id);
 };
 const dueReview=eligible.filter(o=>{const d=daysLeft(o.deadline,now);return d!==null&&d>=0&&d<=7;}).sort(byDeadline);
 const review=eligible.filter(o=>lifecycle(o,now)==="Active").sort(byDeadline);
 const reviewCards=(opportunities:Opportunity[],all=showAllReview,toggle=()=>setShowAllReview(v=>!v))=>data&&<div className="grid gap-3">{(all?opportunities:opportunities.slice(0,5)).map(o=><OpportunityReviewCard key={o.id} opportunity={o} data={data} onDecision={decide} onBudget={saveBudget} onNote={saveNote} busy={busy||refreshing}/>)}{!opportunities.length&&<p className="text-slate-400">No matching opportunities.</p>}{opportunities.length>5&&<button className={btn+" justify-self-start"} onClick={toggle}>{all?"Show fewer":"Show all "+opportunities.length+" opportunities"}</button>}</div>;
 const jumpTo=(id:string)=>{const el=document.getElementById(id);if(el){el.scrollIntoView({behavior:"smooth",block:"start"});el.focus({preventScroll:true});}};
 const ceilings=eligible.filter(o=>comparableCeiling(o)!==null);
 const summaryCards=[
   {label:"Total opportunities",value:data?allRecords.length:undefined,onClick:()=>openMetric("Opportunities","all")},
   {label:"Awaiting your decision",value:data?pendingReview.length:undefined,onClick:()=>openMetric("Opportunities","pending")},
   {label:"In pursuit",value:data?activeReview.length:undefined,onClick:()=>openMetric("Pursuit")},
   {label:"Archived / expired",value:data?archiveReview.length:undefined,onClick:()=>openMetric("Archive")}
  ];
 const secondaryMetrics=[
   {label:"Published ceilings",value:data?compactBudget(ceilings.reduce((n,o)=>n+publishedCeiling(o),0)):undefined,target:"published-ceilings"},
   {label:"Due within 7 days",value:data?dueReview.length:undefined,target:"due-soon"}
  ];
 return <div className="hph-suite hph-rfp min-h-screen">
  <header className="hph-header"><img src="/brand/hph.png" alt="Helping People Help" /><strong className="hph-title">RFP Intelligence Lab</strong>
    <div className="hph-user">{data&&<span>{viewer}</span>}{data?<form action="/api/auth/logout" method="post"><button title="Sign out of RFP Intelligence Lab" >Sign out</button></form>:<a  href={digestSignInHref(emailLink)}>Sign in with Google</a>}</div>
  </header>
  <div ref={workspaceRef} className="rfp-sticky-workspace"><WorkspaceNavigation active={active} onSelect={selectWorkspace} />
 <section className="min-w-0 p-5 sm:p-8"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="mt-2 text-3xl font-semibold">{active==="Opportunities"&&overviewScope==="all"?"All opportunities":active==="Opportunities"&&overviewScope==="pending"?"Awaiting your decision":active}</h1></div><div className="flex flex-wrap items-center gap-2"><span role="status" className="text-sm text-slate-300">{status}</span><button className={btn} disabled={refreshing||busy} onClick={refresh}>{refreshing?"Refreshing":"Refresh"}</button>{data&&<label className="text-xs text-slate-300"><input type="checkbox" checked={autoRefresh} onChange={e=>setAutoRefresh(e.target.checked)}/> Auto-refresh (60s, visible tab)</label>}</div></div>
 {!data&&<><PublicHomepage /><div className={panel+" mt-4"}><h2 className="font-semibold">Registry not connected</h2><p className="mt-2 text-sm text-slate-400">Sign in on the configured application domain. No cached or sample procurement data is displayed.</p></div></>}
 {decisionError&&<p role="alert" className="mt-3 text-amber-200">{decisionError}</p>}
 {moveMessage&&<p role="status" className="mt-3 text-foreground">{moveMessage}</p>}
 {lastError&&<p role="alert" className="mt-3 text-amber-200">{lastError}</p>}
  {(emailMessage||emailPrompt||(!data&&emailLinkIntent(emailLink)))&&<section aria-label="Email opportunity action" className={emailPrompt?"mt-5 hph-card border-2 border-[#ccb00d] p-5 text-foreground":"mt-5 border-y border-border py-4 text-foreground"}><h2 className="font-semibold">Email opportunity action</h2><p role="status" className="mt-2 break-words">{emailMessage||"Sign in and load the registry to open this email link. No decision submitted. Google sign-in will return you to this opportunity link."}</p>{linkedId&&<p className="mt-2 break-words text-sm">Canonical ID: {linkedId}</p>}{emailPrompt&&data&&<><h3 className="mt-3 font-semibold">Confirm {emailPrompt} for {data.opportunities.find(o=>o.id===linkedId)?.issuer}?</h3><p className="mt-1 text-sm">{emailPrompt==="Decline"?"Decline moves this record to Archive. The record and its history are retained." :emailPrompt==="Archive"?"Archive removes this opportunity from active review while retaining its history.":emailPrompt==="Pursue"?"Pursue records your decision and opens the Pursuit section. No proposal is automatically submitted.":"Shortlist records your interest in this opportunity."}</p>{(!data.writable||data.integrityIssues.length>0)&&<p className="mt-2 text-sm">Decision unavailable. Check write authorization, registry integrity and writer coordination, then refresh.</p>}<div className="mt-3 flex flex-wrap gap-2"><Button autoFocus disabled={!data.writable||data.integrityIssues.length>0||busy||refreshing} onClick={confirmEmailDecision}>Confirm {emailPrompt}</Button><Button variant="outline" disabled={busy} onClick={()=>{setEmailPrompt(null);setEmailMessage("Email action cancelled. No decision submitted.");}}>Cancel</Button></div></>}{linkedId&&!emailPrompt&&<Button className="mt-3" variant="outline" disabled={busy} onClick={()=>{setLinkedId(null);setEmailPrompt(null);setEmailMessage("");}}>Show all records in this section</Button>}</section>}
 {data&&data.integrityIssues.length>0&&<p role="alert" className="mt-3 text-amber-200">Registry integrity check failed. Decisions disabled; reconcile registry before use.</p>}
 {data&&active!=="Pursuit"&&<p className="mt-3 text-xs text-slate-400">Retrieved {new Date(data.retrievedAt).toLocaleString("en-US",{timeZone:"America/New_York"})} ET · Writer mode: {data.writerMode||"Unknown"} · {data.writable?"Decision writeback enabled":"Read-only"} · Recorded status is not fresh issuer verification.</p>}
 {active==="Overview"&&<><div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{summaryCards.map(({label,value,onClick})=><button key={label} type="button" className={panel+" text-left focus-visible:outline-2 focus-visible:outline-teal-300"} disabled={!data} onClick={onClick}><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-2xl font-semibold">{value??"Unavailable"}</p></button>)}</div>
 {data&&<section id="awaiting-decision" tabIndex={-1} className="mt-6"><StickySectionHeading className="mb-3 text-xl font-semibold">Awaiting your decision</StickySectionHeading><p className="mb-3 text-sm text-slate-400">Opportunities without a recorded manual decision, ordered by deadline.</p>{reviewCards(pendingReview)}</section>}
 {data&&<section id="active-opportunities" tabIndex={-1} className="mt-6"><StickySectionHeading className="mb-3 text-xl font-semibold">In pursuit</StickySectionHeading>{reviewCards(activeReview,showAllActive,()=>setShowAllActive(v=>!v))}</section>}
  {data&&<div className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="Budget and deadline metrics">{secondaryMetrics.map(({label,value,target})=><button key={label} type="button" className={panel+" text-left"} onClick={()=>jumpTo(target)}><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-2xl font-semibold">{value??"Unavailable"}</p></button>)}</div>}
 {data&&<BudgetIntelligenceOverview opportunities={data.opportunities} publishedCeiling={ceilings.reduce((n,o)=>n+publishedCeiling(o),0)} onOpenOpportunity={openOpportunity}/>} {data&&<div className="mt-6 grid gap-4"><div className={panel}><StickySectionHeading className="mb-4 font-semibold">Pipeline composition</StickySectionHeading>{commercial&&<p className="mb-3 text-sm text-slate-400">Published ranges across active and verification records ({commercial.rangeCount}): {money(commercial.rangeMin)}–{money(commercial.rangeMax)} · Qualified ceilings excluded: {commercial.qualifiedCeilings} · Rolling submissions: {commercial.rolling} · Unknown deadlines: {commercial.unknown}</p>}{data&&Array.from(new Set(data.opportunities.map(o=>lifecycle(o,now)))).map(state=>{const count=data.opportunities.filter(o=>lifecycle(o,now)===state).length;return <div key={state} className="mb-3"><div className="flex justify-between text-sm"><span>{state||"Unknown"}</span><span>{count}</span></div><div className="mt-1 h-2 rounded bg-slate-800"><div className="h-full rounded bg-teal-400" style={{width:(count/Math.max(1,data.opportunities.length)*100)+"%"}}/></div></div>})}<p className="mb-2 text-sm" data-testid="view-state-counts">All-registry states: Research {data.opportunities.filter(o=>o.state==="Research").length} · Verifying {data.opportunities.filter(o=>o.state==="Verifying").length} · Canonical records {data.opportunities.length}</p><p className="text-xs text-slate-400" data-testid="registry-counts">Records (all registry): {data.opportunities.length} canonical · Qualification rows (all registry): {Math.max(0,data.qualification.length-1)} · Evidence rows (all registry): {Math.max(0,data.evidence.length-1)} · Activity rows (all registry): {Math.max(0,data.activity.length-1)} · Search runs (all registry): {Math.max(0,data.runs.length-1)}. Published ceilings are not expected revenue.</p></div><section id="published-ceilings" tabIndex={-1} className={panel}><StickySectionHeading className="mb-3 font-semibold">Published ceilings</StickySectionHeading><p className="mb-3 text-sm text-slate-400">Active and verification records with comparable published ceilings. Annual or optional-service ceilings are excluded.</p><OpportunityList items={ceilings} now={now} data={data} publishedOnly/></section><section id="due-soon" tabIndex={-1} className={panel}><StickySectionHeading className="mb-3 font-semibold">Due within 7 days</StickySectionHeading><OpportunityList items={dueReview} now={now} data={data}/></section></div>}</>}
 {data&&active==="Opportunities"&&!linkedId&&!overviewScope&&<section className="mt-6">
  <StickySectionHeading className="mb-3 text-xl font-semibold">Awaiting your decision</StickySectionHeading>
  <button className={btn+" mb-4"} onClick={()=>setShowAdvanced(v=>!v)}>{showAdvanced?"Hide":"Show"} all opportunities and advanced fields</button>
  {!showAdvanced&&reviewCards(pendingReview)}
 </section>}
 {data&&(active!=="Opportunities"||showAdvanced||linkedId||overviewScope)&&["Opportunities","Archive","Verification","Market intelligence","Pursuit"].includes(active)&&<div className="mt-6"><div className="mb-4 flex flex-wrap gap-2"><input aria-label="Search opportunities" className={btn+" flex-1 bg-slate-900"} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search issuer, scope or notes"/>{active!=="Pursuit"&&<select aria-label="Filter status" className={btn+" bg-slate-900"} value={filter} onChange={e=>setFilter(e.target.value)}>{["All",...Array.from(new Set(pool.map(o=>o.state)))].map(s=><option key={s}>{s}</option>)}</select>}<select aria-label="Sort opportunities" className={btn+" bg-slate-900"} value={sort} onChange={e=>setSort(e.target.value)}>{(active==="Pursuit"?["Deadline","Issuer","Budget"]:["Deadline","Issuer","Budget","Qualification"]).map(s=><option key={s}>{s}</option>)}</select></div><p className="mb-3 text-sm text-slate-400">{items.length} matching records</p>{active!=="Pursuit"&&!data.writable&&<p className="mb-3 text-sm text-amber-200">Decisions require write authorization, a clean registry and an available writer.</p>}<OpportunityTable key={active} items={items} now={now} data={data} onDecision={decide} onMove={moveOpportunity} busy={busy||refreshing} expandId={expandedId} showActions={active!=="Pursuit"&&!emailPrompt} showMoveMenu={active==="Pursuit"}/></div>}
 {data&&active==="Deadlines"&&<div className="mt-6"><p className="mb-4 text-sm text-slate-400">Submission agenda for active and verification records, grouped by Pacific calendar date where the time is known. Expired notices are available in Archive. Unverified times remain unconverted; question and meeting deadlines require structured fields.</p>{data&&(()=>{const d=deadlineDiagnostics(data,data.opportunities.filter(o=>["Active","Verification"].includes(lifecycle(o,now))));return <div className={panel+" mb-4"} aria-label="Deadline diagnostics"><h2 className="mb-2 font-semibold">Deadline diagnostics</h2><ul className="grid gap-1 text-sm sm:grid-cols-2"><li>Rolling submissions: {d.rolling}</li><li>Unknown deadline values: {d.unknown}</li><li>Records without evidence rows: {d.withoutEvidence}</li><li>Evidence rows not marked verified: {d.unverifiedEvidenceRows}</li></ul><p className="mt-3 text-xs text-amber-200">Current registry data does not provide a complete set of mandatory intermediate deadlines, per-milestone evidence joins, or full verification checklists. Question, Q&amp;A, review and meeting dates are not inferred.</p></div>;})()}<div className="grid gap-4">{submissionGroups(data?.opportunities??[],now).reduce((groups: [string,Opportunity[]][],[,items])=>{for(const o of items){const key=reviewDeadlineDay(o.deadline);const g=groups.find(([k])=>k===key);if(g)g[1].push(o);else groups.push([key,[o]]);}return groups;},[]).sort(([a],[b])=>a.localeCompare(b)).map(([date,group])=><section key={date} className={panel}><StickySectionHeading className="mb-3 font-semibold">{date}</StickySectionHeading><OpportunityList items={[...group].sort(byDeadline)} now={now} data={data}/></section>)}</div></div>}
 {data&&active==="Qualification"&&<div className={panel+" mt-6"}><p className="mb-3 text-sm text-slate-400">Stored LAB-US-01 v0.2 qualification scores only, across the full canonical registry; no v0.3 scores exist. Zero evidence coverage is not a scored opportunity.</p><Rows rows={data.qualification.filter((r,i)=>i===0||data!.opportunities.some(o=>o.id===r[0]&&["Active","Verification"].includes(lifecycle(o,now))))}/></div>}
 {data&&active==="Evidence"&&<div className="mt-6 grid gap-3"><p className="text-sm text-slate-400">Recorded evidence and provenance, not a new issuer verification. Includes historical records across the full canonical registry.</p>{data!.opportunities.filter(o=>evidenceFor(data,o.id).length>0).map(o=><details className={panel} key={o.id}><summary className="cursor-pointer font-medium">{o.issuer} · {evidenceFor(data,o.id).length} evidence records</summary><p className="mt-2 text-xs text-slate-400">{o.id}</p>{evidenceFor(data,o.id).map((e,i)=><div key={i} className="mt-3 border-t border-slate-800 pt-3"><p className="text-sm">{e.status||"Verification unknown"}</p><p className="text-xs text-slate-400">{e.origin}</p>{e.url&&<a className="text-teal-300 underline" href={e.url} target="_blank" rel="noopener noreferrer">Open evidence document</a>}</div>)}</details>)}</div>}
 {data&&active==="Activity"&&<div className={panel+" mt-6"}><h2 className="mb-3 font-semibold">Registry audit history</h2><p className="mb-3 text-sm text-slate-400">Record-level history for the full canonical registry, newest appended records first. Read-only.</p><input aria-label="Search activity" className={btn+" mb-3 w-full bg-slate-900"} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search ID, event or run"/><Rows rows={[data.activity[0]??["ID","Version","Event","Run"],...data.activity.slice(1).filter(r=>r.join(" ").toLowerCase().includes(query.toLowerCase())).reverse()]}/></div>}
 {data&&active==="Sources"&&<div className="mt-6 grid gap-4"><div className={panel}><h2 className="font-semibold">Source registry</h2><Rows rows={data.sources}/></div><div className={panel}><h2 className="font-semibold">Search run history</h2><p className="mt-1 mb-2 text-sm text-slate-400">Current run rows do not include an explicit run type, so imports and discovery runs cannot be reliably distinguished.</p><Rows rows={data.runs}/></div></div>}
 </section></div></div>;
}

