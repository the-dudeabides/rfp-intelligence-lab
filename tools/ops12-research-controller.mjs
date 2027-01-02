// RFP-OPS-12: pure offline research orchestration. No network, writer, email, or credentials.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LIMITS = Object.freeze({ broad: 20, screened: 65, detail: 25, targeted: 30, perCandidate: 2, triage: 12, verify: 8, monitoring: 25 });
const fail = (message) => { throw new Error(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const string = (x) => typeof x === "string" && x.trim().length > 0;
const norm = (x) => String(x).normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const hash = (x) => createHash("sha256").update(JSON.stringify(x)).digest("hex");
const id = (x) => string(x) && /^[a-zA-Z0-9_.:-]{1,180}$/.test(x);
const timestamp = (x) => string(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x;
const date = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
function publicUrl(x) {
  try { const u = new URL(x); return u.protocol === "https:" && !u.username && !u.password && !u.hash && !u.port && ![...u.searchParams.keys()].some(k=>/token|secret|password|key|auth|signature/i.test(k)); } catch { return false; }
}
export function identity(x) {
  require(x && string(x.issuer), "issuer required");
  if (string(x.reference)) return hash(["reference", norm(x.issuer), norm(x.reference)]);
  require(string(x.title) && date(x.deadline), "unresolved identity: title and corroborated date required");
  return hash(["title-date",norm(x.issuer),norm(x.title),x.deadline]);
}
const uniqueList = (xs) => Array.isArray(xs) && xs.every(id) && new Set(xs).size === xs.length;
function planCheck(plan) {
  require(plan && date(plan.date) && string(plan.snapshotRef) && timestamp(plan.snapshotAt), "fresh inventory plan required");
  require(uniqueList(plan.sources) && plan.sources.length > 0 && uniqueList(plan.urgent) && uniqueList(plan.backlog), "exact plan lists required");
  require(Array.isArray(plan.lanes) && plan.lanes.length === 4 && new Set(plan.lanes).size === 4 && plan.lanes.every(id), "four source lanes required");
  require(Array.isArray(plan.queries) && plan.queries.length>=4 && plan.queries.length<=LIMITS.broad && uniqueList(plan.queries.map(q=>q.id)) && plan.queries.every(q=>string(q.query)&&plan.lanes.includes(q.lane)) && plan.lanes.every(l=>plan.queries.some(q=>q.lane===l)), "explicit mandatory query plan required");
  require(!plan.urgent.some(k=>plan.backlog.includes(k)), "monitoring and backlog identities must not overlap");
  require(plan.urgent.every(x=>/^[a-f0-9]{64}$/.test(x)) && plan.backlog.every(x=>/^[a-f0-9]{64}$/.test(x)), "plan candidate keys required");
}
function newState(plan) {
  planCheck(plan);
  return { plan:structuredClone(plan), events:[], operations:new Map(), seen:new Map(), seeds:new Map(plan.backlog.map(k=>[k,"PENDING"])), details:new Map(), monitoring:new Set(), targeted:new Map(), broad:0, targetedTotal:0, opens:0, unconfirmedReadAttempts:0, unscreened:0, sourceDone:new Set(), urgentDone:new Set(), backlogDone:new Set(), lanesDone:new Set(), queryDone:new Set(), checks:[], active:null, lastAt:plan.snapshotAt, previous:hash(plan) };
}
function mandatoryPending(s) {
  return s.plan.sources.some(x=>!s.sourceDone.has(x)) || s.plan.urgent.some(x=>!s.urgentDone.has(x)) || s.plan.backlog.some(x=>!s.backlogDone.has(x)) || s.plan.lanes.some(x=>!s.lanesDone.has(x)) || s.plan.queries.some(q=>!s.queryDone.has(q.id));
}
function pendingSeeds(s) { return [...s.seeds].filter(([,v])=>v==="PENDING").map(([k])=>k); }
function budget(s, kind, key, purpose) {
  if (kind==="broad") require(s.broad<LIMITS.broad,"broad cap");
  if (kind==="targeted") {
    require(s.details.has(key),"targeted retrieval requires detailed identity");
    require(s.targetedTotal<LIMITS.targeted && (s.targeted.get(key)??0)<LIMITS.perCandidate,"targeted cap");
  }
  if(kind==="urgent-check"||(kind==="detail"&&purpose==="urgent")) {
    require(s.monitoring.has(key)||s.monitoring.size<LIMITS.monitoring,"monitoring cap");
    return;
  }
  if (kind==="detail" && !s.details.has(key)) {
    require(s.details.size<LIMITS.detail,"detail cap");
    const triage=[...s.details.values()].filter(x=>x==="triage").length;
    const reservedVerify=Math.max(0,LIMITS.verify-[...s.details.values()].filter(x=>x==="verify").length);
    const outstanding=pendingSeeds(s).filter(x=>!s.details.has(x)).length;
    if(purpose==="triage") {
      require(triage<LIMITS.triage,"triage cap");
      require(!mandatoryPending(s),"mandatory checks precede optional detailed triage");
      require(s.details.size+1+Math.max(reservedVerify,outstanding)<=LIMITS.detail,"verification capacity reserved");
    }
  }
}
function nextWork(s) {
  if(s.active)return {kind:"RECONCILE_ACTIVE_READ",workId:s.active};
  const retry=[...s.operations.values()].find(o=>o.status==="RETRYABLE");
  if(retry)return {kind:retry.attempt<3?"RETRY_READ":"BLOCKED_RETRY_CAP",workId:retry.id,attempt:retry.attempt+1};
  const blocked=[...s.operations.values()].find(o=>o.status==="BLOCKED");
  if(blocked)return {kind:"BLOCKED_READ",workId:blocked.id};
  for(const k of s.plan.backlog)if(!s.backlogDone.has(k))return {kind:"backlog-check",key:k};
  for(const k of s.plan.urgent)if(!s.urgentDone.has(k))return {kind:s.monitoring.has(k)||s.monitoring.size<LIMITS.monitoring?"urgent-check":"BLOCKED_MONITORING_CAP",key:k};
  for(const k of s.plan.sources)if(!s.sourceDone.has(k))return {kind:"source",key:k};
  for(const q of s.plan.queries)if(!s.queryDone.has(q.id))return {kind:"broad",workId:q.id,query:q.query,lane:q.lane};
  if([...s.seen.values()].some(x=>x.disposition==="UNRESOLVED"))return {kind:"BLOCKED_UNRESOLVED_IDENTITY"};
  for(const key of pendingSeeds(s)){
    if([...s.operations.values()].some(o=>o.phase==="VERIFY"&&o.key===key&&o.kind==="detail"&&o.status==="COMPLETE"))return {kind:"VERIFY_DISPOSITION_OR_TARGETED_READ",key};
    if(!s.details.has(key)&&s.details.size>=LIMITS.detail)return {kind:"BLOCKED_DETAIL_CAP",key};
    return {kind:"detail",purpose:"verify",key};
  }
  return {kind:"EXISTING_INTAKE_REVIEW_GATE"};
}
function summary(s) {
  const unresolvedSources=s.plan.sources.filter(x=>!s.sourceDone.has(x));
  const unresolvedUrgent=s.plan.urgent.filter(x=>!s.urgentDone.has(x));
  const unresolvedBacklog=s.plan.backlog.filter(x=>!s.backlogDone.has(x));
  const unresolvedLanes=s.plan.lanes.filter(x=>!s.lanesDone.has(x));
  const unresolvedQueries=s.plan.queries.filter(q=>!s.queryDone.has(q.id)).map(q=>q.id);
  const openOperations=[...s.operations.values()].filter(x=>x.status!=="COMPLETE").map(x=>({id:x.id,status:x.status}));
  const pending=pendingSeeds(s);
  const unresolvedIdentity=[...s.seen.values()].filter(x=>x.disposition==="UNRESOLVED").map(x=>x.key);
  const discoveryComplete=!unresolvedSources.length&&!unresolvedUrgent.length&&!unresolvedBacklog.length&&!unresolvedLanes.length&&!unresolvedQueries.length&&!unresolvedIdentity.length&&!openOperations.some(x=>s.operations.get(x.id).phase==="DISCOVERY");
  const verifyComplete=discoveryComplete&&!pending.length&&!openOperations.some(x=>s.operations.get(x.id).phase==="VERIFY");
  return { date:s.plan.date, head:s.previous, counts:{ broad:s.broad, screened:s.seen.size, detail:s.details.size, monitoring:s.monitoring.size, targeted:s.targetedTotal, knownSourceOpens:s.opens,unconfirmedReadAttempts:s.unconfirmedReadAttempts,unscreenedResults:s.unscreened }, remaining:{broad:LIMITS.broad-s.broad,screened:LIMITS.screened-s.seen.size,detail:LIMITS.detail-s.details.size,monitoring:LIMITS.monitoring-s.monitoring.size,targeted:LIMITS.targeted-s.targetedTotal}, allocations:Object.fromEntries(["triage","verify"].map(p=>[p,[...s.details.values()].filter(v=>v===p).length])), unresolvedSources,unresolvedUrgent,unresolvedBacklog,unresolvedLanes,unresolvedQueries,unresolvedIdentity,pending,openOperations,active:s.active, nextWork:nextWork(s), discoveryComplete,verifyComplete, eligibleForExistingIntakeReview:verifyComplete, candidates:[...s.seeds].map(([key,disposition])=>({key,disposition})), identities:[...s.seen.values()] };
}
function apply(s,e) {
  require(e && id(e.id) && timestamp(e.at) && e.at>=s.lastAt && e.previous===s.previous && id(e.runId), "invalid event lineage");
  require(!s.events.some(x=>x.id===e.id),"duplicate event");
  require(e.phase==="DISCOVERY"||e.phase==="VERIFY","invalid research phase");
  if(e.type==="BEGIN") {
    require(!s.active,"unfinished operation; reconcile first");
    require(id(e.workId) && ["broad","source","urgent-check","backlog-check","detail","targeted"].includes(e.kind),"invalid operation");
    const old=s.operations.get(e.workId);
    if(old) {
      require(old.status==="RETRYABLE" && old.attempt<3 && old.kind===e.kind && old.key===e.key && old.purpose===e.purpose && old.phase===e.phase && old.query===e.query && old.lane===e.lane,"operation cannot replay");
    }
    require(e.attempt===(old?.attempt??0)+1,"attempt sequence");
    if(e.phase==="VERIFY") require(summary(s).discoveryComplete,"discovery incomplete");
    if(e.kind==="broad") { require(e.phase==="DISCOVERY" && string(e.query) && s.plan.lanes.includes(e.lane),"query and lane required"); const planned=s.plan.queries.find(q=>q.id===e.workId); require(planned ? planned.query===e.query&&planned.lane===e.lane : !mandatoryPending(s),"planned queries precede optional search"); if(!planned) require(s.details.size+pendingSeeds(s).filter(k=>!s.details.has(k)).length<LIMITS.detail,"no spare verification capacity for optional search"); }
    if(e.kind==="source") require(e.phase==="DISCOVERY" && s.plan.sources.includes(e.key) && !s.sourceDone.has(e.key),"source not pending");
    if(e.kind==="backlog-check") require(e.phase==="DISCOVERY" && s.plan.backlog.includes(e.key) && !s.backlogDone.has(e.key),"backlog identity not pending");
    if(e.kind==="urgent-check") require(e.phase==="DISCOVERY" && s.plan.urgent.includes(e.key) && !s.urgentDone.has(e.key),"urgent identity not pending");
    if(e.kind==="detail") {
      require(/^[a-f0-9]{64}$/.test(e.key) && ["triage","verify","urgent"].includes(e.purpose),"detailed identity required");
      require((e.purpose==="verify"&&e.phase==="VERIFY"&&s.seeds.get(e.key)==="PENDING") || (e.purpose==="urgent"&&e.phase==="DISCOVERY"&&s.plan.urgent.includes(e.key)) || (e.purpose==="triage"&&e.phase==="DISCOVERY"&&s.seen.has(e.key)&&!s.plan.urgent.includes(e.key)),"detail purpose mismatch");
    }
    if(e.kind==="targeted") require(e.phase==="VERIFY" && s.seeds.get(e.key)==="PENDING"&&string(e.query),"targeted retrieval requires pending verification");
    budget(s,e.kind,e.key,e.purpose);
    if(e.kind==="broad") s.broad++;
    if(e.kind==="targeted"){s.targetedTotal++;s.targeted.set(e.key,(s.targeted.get(e.key)??0)+1);}
    if(e.kind==="urgent-check"||(e.kind==="detail"&&e.purpose==="urgent"))s.monitoring.add(e.key);
    if(e.kind==="detail"&&e.purpose!=="urgent"&&!s.details.has(e.key)) s.details.set(e.key,e.purpose);
    const op={id:e.workId,phase:e.phase,kind:e.kind,key:e.key,purpose:e.purpose,query:e.query,lane:e.lane,attempt:e.attempt,status:"ACTIVE",start:e.at,runId:e.runId};
    s.operations.set(e.workId,op);s.active=e.workId;
  } else if(e.type==="FINISH"||e.type==="CHECKPOINT") {
    require(s.active===e.workId,"no matching active operation");
    const op=s.operations.get(e.workId);
    require(op.phase===e.phase&&op.runId===e.runId&&e.attempt===op.attempt,"operation lineage mismatch");
    require((e.type==="CHECKPOINT"?e.status==="PARTIAL":["COMPLETE","RETRYABLE","BLOCKED"].includes(e.status))&&string(e.evidenceRef),"result evidence required");
    require(Number.isSafeInteger(e.opens)&&e.opens>=0,"actual open count required");
    // Only completed attributable results can change screened identities.
    require(Array.isArray(e.results),"explicit results array required");
    require(Number.isSafeInteger(e.unscreened)&&e.unscreened>=0,"unscreened count required");
    require(e.type==="CHECKPOINT"||e.status==="COMPLETE"||e.results.length===0,"checkpoint successful results before retry");
    require(op.phase==="DISCOVERY"||e.results.length===0,"VERIFY cannot add search identities");
    require(["broad","source","urgent-check","backlog-check","detail"].includes(op.kind)||e.results.length===0,"invalid result origin");
    for(const r of e.results){
      const k=identity(r);
      require(publicUrl(r.sourceUrl)&&["SEED","EXCLUDED","DUPLICATE","UNRESOLVED"].includes(r.disposition)&&string(r.reason),"exact source disposition required");
      if(!s.seen.has(k)) require(s.seen.size<LIMITS.screened,"screening cap; retain unscreened outside screened ledger");
      const prev=s.seen.get(k);
      if(prev) require(prev.disposition===r.disposition || prev.disposition==="UNRESOLVED","conflicting screening dispositions");
      s.seen.set(k,{key:k,issuer:r.issuer,reference:r.reference??null,title:r.title??null,deadline:r.deadline??null,disposition:r.disposition,reason:r.reason,sourceUrls:[...new Set([...(prev?.sourceUrls??[]),r.sourceUrl])],workIds:[...new Set([...(prev?.workIds??[]),op.id])]});
      require(r.disposition!=="SEED"||!s.plan.urgent.includes(k),"existing monitoring identity cannot be a new seed");
      if(r.disposition==="SEED"&&!s.seeds.has(k)) s.seeds.set(k,"PENDING");
    }
    if(e.status==="COMPLETE") {
      if(op.kind==="source"||op.kind==="urgent-check"||op.kind==="backlog-check") require(["CHECKED","ACCESS_LIMITED"].includes(e.coverage)&&string(e.coverageReason),"actual source coverage required");
      if(op.kind==="source")s.sourceDone.add(op.key);
      if(op.kind==="urgent-check")s.urgentDone.add(op.key);
      if(op.kind==="backlog-check"){require(e.coverage==="ACCESS_LIMITED"||e.results.some(r=>identity(r)===op.key),"backlog identity not checked");s.backlogDone.add(op.key);}
      if(op.kind==="broad"){s.lanesDone.add(op.lane);s.queryDone.add(op.id);}
    }
    s.opens+=e.opens;s.unscreened+=e.unscreened;if(e.type==="FINISH"){op.status=e.status;s.active=null;}
  } else if(e.type==="RECOVER_READ") {
    require(s.active===e.workId && string(e.evidenceRef),"active read evidence required");
    const op=s.operations.get(e.workId);
    require(op.phase===e.phase&&e.attempt===op.attempt&&op.runId!==e.runId,"distinct recovery lineage required");
    // Start was already charged; opaque/uncertain read is not accepted as completed.
    op.status="RETRYABLE";s.active=null;s.unconfirmedReadAttempts++;
  } else if(e.type==="DISPOSITION") {
    require(!s.active&&e.phase==="VERIFY"&&summary(s).discoveryComplete&&s.seeds.get(e.key)==="PENDING","candidate not ready");
    require(s.details.has(e.key)&&["INTAKE_REVIEW","EXCLUDED","HOLD","DUPLICATE"].includes(e.disposition)&&string(e.evidenceRef)&&string(e.reason),"evidence-based verified disposition required");
    require([...s.operations.values()].some(o=>o.key===e.key&&o.phase==="VERIFY"&&o.kind==="detail"&&o.status==="COMPLETE"),"completed verification inspection required");
    if(e.disposition==="INTAKE_REVIEW")require(string(e.packetRef),"scoped report reference required");
    if(e.disposition==="HOLD")require(["AMBIGUOUS_IDENTITY","RESTRICTED_ONLY","SOURCE_UNVERIFIABLE","DISCLOSURE_RESTRICTED"].includes(e.holdReason),"capacity or optional terms are not hold reasons");
    s.seeds.set(e.key,e.disposition);
  } else fail("unknown event");
  s.events.push(structuredClone(e));s.lastAt=e.at;s.previous=hash(e);
}
// The journal is authoritative for research checkpoint history only. No write/send authority.
export function replay(plan,events) {
  require(Array.isArray(events),"events array required");const s=newState(plan);for(const e of events)apply(s,e);return summary(s);
}
// A caller MUST append the proposed event and read back exact equality BEFORE any connector read.
// The next event is validated by replay; a stale expected head is rejected.
export function propose(plan,events,expectedHead,event) {
  const s=newState(plan);for(const e of events)apply(s,e);
  require(expectedHead===s.previous,"stale checkpoint head");
  const next={...event,previous:s.previous};apply(s,next);
  return {event:next, state:summary(s)};
}

// Native existing journal row adapter. Caller performs bounded complete reads/append/readback.
// OPS12 rows coexist with historical manifests, never reinterpret or modify those manifests.
export const JOURNAL_HEADER=["Occurrence (ET)","Phase","Run key","Recorded UTC","Result","Sequence","Record key","Public evidence / JSON"];
const rowEquals=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function readJournal(rows,occurrence) {
  require(Array.isArray(rows)&&rowEquals(rows[0],JOURNAL_HEADER)&&date(occurrence),"exact journal schema required");
  const filtered=rows.slice(1).filter(r=>r[0]===occurrence&&String(r[6]).startsWith("OPS12-"));
  if(!filtered.length)return null;
  let plan=null;const events=[];const keys=new Set();
  for(const [i,r] of filtered.entries()){
    require(r.length===8&&r.every(x=>typeof x==="string")&&r[5]===String(i+1)&&!keys.has(r[6]),"journal duplicate, missing or invalid sequence");
    keys.add(r[6]);const data=JSON.parse(r[7]);
    require(JSON.stringify(data)===r[7],"journal payload not exact compact JSON");
    if(i===0){
      require(r[6]==="OPS12-PLAN"&&r[1]==="DISCOVERY"&&r[4]==="PLAN"&&id(r[2])&&timestamp(r[3])&&data.date===occurrence,"invalid plan row");plan=data;
    }else{
      require(plan&&r[6]==="OPS12-"+data.id&&r[1]===data.phase&&r[2]===data.runId&&r[3]===data.at&&r[4]===data.type,"journal event metadata mismatch");
      events.push(data);
    }
  }
  return {plan,events,state:replay(plan,events),controllerRows:filtered};
}
export function journalProposal(rows,occurrence,{plan,runId,recordedAt,event,expectedHead}){
  const current=readJournal(rows,occurrence);
  if(!current){
    require(!event&&plan&&plan.date===occurrence&&id(runId)&&timestamp(recordedAt)&&recordedAt>=plan.snapshotAt,"plan initialization required");
    const state=replay(plan,[]);
    return {row:[occurrence,"DISCOVERY",runId,recordedAt,"PLAN","1","OPS12-PLAN",JSON.stringify(plan)],state};
  }
  require(!plan&&event,"existing immutable plan; propose event only");
  const next=propose(current.plan,current.events,expectedHead,event);
  return {row:[occurrence,next.event.phase,next.event.runId,next.event.at,next.event.type,String(current.controllerRows.length+1),"OPS12-"+next.event.id,JSON.stringify(next.event)],state:next.state};
}
export function verifyJournalAppend(before,after,occurrence,proposedRow){
  const old=readJournal(before,occurrence),fresh=readJournal(after,occurrence);
  require(fresh&&fresh.controllerRows.length===(old?.controllerRows.length??0)+1&&rowEquals(fresh.controllerRows.at(-1),proposedRow),"append readback uncertain");
  require((old?.controllerRows??[]).every((r,i)=>rowEquals(r,fresh.controllerRows[i])),"prior checkpoint changed");
  return fresh.state;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const x=JSON.parse(readFileSync(0,"utf8"));
    const out=x.mode==="journal-read"?readJournal(x.rows,x.occurrence):x.mode==="journal-propose"?journalProposal(x.rows,x.occurrence,x.proposal):x.mode==="journal-verify"?verifyJournalAppend(x.before,x.after,x.occurrence,x.proposedRow):x.event?propose(x.plan,x.events,x.expectedHead,x.event):replay(x.plan,x.events);
    process.stdout.write(JSON.stringify(out)+"\n");
  } catch(e) { process.stderr.write(String(e.message)+"\n");process.exitCode=1; }
}

