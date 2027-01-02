import test from "node:test";
import assert from "node:assert/strict";
import {identity,replay,propose,JOURNAL_HEADER,journalProposal,readJournal,verifyJournalAppend} from "./ops12-research-controller.mjs";
const at="2027-01-02T08:00:00.000Z";
const lanes=["direct","international","consulting","framework"];
const lead=(n,disposition="SEED")=>({issuer:"Fixture "+n,reference:"RFP-"+n,sourceUrl:"https://example.invalid/rfp/"+n,disposition,reason:"synthetic offline fixture"});
const key=n=>identity(lead(n));
function setup({urgent=[],backlog=[]}={}){
  const plan={date:"2027-01-02",snapshotAt:at,snapshotRef:"fixture-inventory",sources:["mandatory"],urgent:urgent.map(key),backlog:backlog.map(key),lanes,queries:lanes.map(l=>({id:"q-"+l,lane:l,query:"fixture "+l}))};
  const events=[];let n=0;
  const state=()=>replay(plan,events);
  function add(e){const r=propose(plan,events,state().head,{id:"event-"+(++n),at,runId:"run-1",phase:"DISCOVERY",...e});events.push(r.event);return r.state;}
  function begin(workId,kind,fields={}){return add({type:"BEGIN",workId,kind,attempt:1,...fields});}
  function finish(workId,fields={}){return add({type:"FINISH",workId,attempt:1,status:"COMPLETE",evidenceRef:"fixture-evidence",opens:1,unscreened:0,results:[],...fields});}
  function cover(results=[]){
    begin("source-mandatory","source",{key:"mandatory"});
    finish("source-mandatory",{coverage:"CHECKED",coverageReason:"fixture",results});
    for(const q of plan.queries){begin(q.id,"broad",{lane:q.lane,query:q.query});finish(q.id);}
    for(const k of plan.urgent){begin("urgent-"+k,"urgent-check",{key:k});finish("urgent-"+k,{coverage:"CHECKED",coverageReason:"fixture"});}
    for(const k of plan.backlog){begin("backlog-"+k,"backlog-check",{key:k});finish("backlog-"+k,{coverage:"ACCESS_LIMITED",coverageReason:"fixture denied"});}
  }
  return {plan,events,state,add,begin,finish,cover};
}
test("zero is complete only after required source and all planned queries",()=>{
  const x=setup();assert.equal(x.state().verifyComplete,false);x.cover();assert.equal(x.state().verifyComplete,true);assert.equal(x.state().counts.screened,0);
});
test("source and query results count exact identity union, preserving attribution",()=>{
  const x=setup();x.cover([lead(1,"DUPLICATE")]);
  x.begin("extra","broad",{lane:"direct",query:"extra"});x.finish("extra",{results:[{...lead(1,"DUPLICATE"),issuer:" FIXTURE 1 ",sourceUrl:"https://example.invalid/alternate"}]});
  assert.equal(x.state().counts.screened,1);assert.equal(x.state().identities[0].workIds.length,2);
});
test("optional search and triage cannot precede mandatory work",()=>{
  const x=setup();assert.throws(()=>x.begin("extra","broad",{lane:"direct",query:"extra"}),/planned queries/);
});
test("January 2 shape: twenty existing monitors and seven candidate verifications use separate pools",()=>{
  const x=setup({urgent:Array.from({length:20},(_,i)=>i),backlog:Array.from({length:7},(_,i)=>100+i)});
  for(let i=0;i<20;i++){x.begin("d"+i,"detail",{key:key(i),purpose:"urgent"});x.finish("d"+i);}
  x.cover();
  assert.equal(x.state().counts.monitoring,20);assert.equal(x.state().counts.detail,0);
  for(let i=100;i<107;i++){
    x.begin("v"+i,"detail",{key:key(i),purpose:"verify",phase:"VERIFY"});x.finish("v"+i,{phase:"VERIFY"});
    x.add({type:"DISPOSITION",phase:"VERIFY",key:key(i),disposition:"INTAKE_REVIEW",reason:"synthetic fixture",evidenceRef:"fixture",packetRef:"fixture-"+i});
  }
  assert.equal(x.state().counts.detail,7);assert.equal(x.state().counts.monitoring,20);assert.equal(x.state().remaining.detail,18);assert.equal(x.state().verifyComplete,true);
});
test("monitoring cap is independent, retained monitoring checks reuse identity",()=>{
  const x=setup({urgent:Array.from({length:26},(_,i)=>i)});
  for(let i=0;i<25;i++){x.begin("d"+i,"detail",{key:key(i),purpose:"urgent"});x.finish("d"+i);}
  x.begin("urgent-first","urgent-check",{key:key(0)});x.finish("urgent-first",{coverage:"CHECKED",coverageReason:"fixture"});
  assert.throws(()=>x.begin("d25","detail",{key:key(25),purpose:"urgent"}),/monitoring cap/);
  assert.equal(x.state().counts.monitoring,25);assert.equal(x.state().counts.detail,0);assert.equal(x.state().discoveryComplete,false);
});
test("existing monitoring identities cannot be admitted as new seeds or overlap backlog",()=>{
  assert.throws(()=>setup({urgent:[1],backlog:[1]}).state(),/must not overlap/);
  const x=setup({urgent:[1]});x.begin("source-mandatory","source",{key:"mandatory"});
  assert.throws(()=>x.finish("source-mandatory",{coverage:"CHECKED",coverageReason:"fixture",results:[lead(1)]}),/cannot be a new seed/);
});
test("triage cap, candidate slot reuse and verification only after discovery",()=>{
  const x=setup();x.cover(Array.from({length:13},(_,i)=>lead(i)));
  for(let i=0;i<12;i++){x.begin("d"+i,"detail",{key:key(i),purpose:"triage"});x.finish("d"+i);}
  assert.throws(()=>x.begin("d12","detail",{key:key(12),purpose:"triage"}),/triage cap/);
  x.begin("v0","detail",{key:key(0),purpose:"verify",phase:"VERIFY"});x.finish("v0",{phase:"VERIFY"});
  assert.equal(x.state().counts.detail,12);
  x.add({type:"DISPOSITION",phase:"VERIFY",key:key(0),disposition:"INTAKE_REVIEW",reason:"reviewed fixture",evidenceRef:"fixture",packetRef:"packet-fixture"});
  assert.equal(x.state().pending.length,12);assert.equal(x.state().verifyComplete,false);
});
test("all seven seeds require individual completed verification, not optional terms",()=>{
  const x=setup();x.cover(Array.from({length:7},(_,i)=>lead(i)));
  for(let i=0;i<7;i++){
    x.begin("v"+i,"detail",{key:key(i),purpose:"verify",phase:"VERIFY"});x.finish("v"+i,{phase:"VERIFY"});
    if(i===0)assert.throws(()=>x.add({type:"DISPOSITION",phase:"VERIFY",key:key(i),disposition:"HOLD",holdReason:"CAPACITY",reason:"time",evidenceRef:"fixture"}),/not hold reasons/);
    x.add({type:"DISPOSITION",phase:"VERIFY",key:key(i),disposition:"INTAKE_REVIEW",reason:"unknown budget is permitted Research",evidenceRef:"fixture",packetRef:"packet-"+i});
  }
  assert.equal(x.state().verifyComplete,true);assert.equal(x.state().counts.detail,7);
});
test("screen cap rejects 66 distinct and leaves checkpoint incomplete",()=>{
  const x=setup();x.begin("source-mandatory","source",{key:"mandatory"});
  assert.throws(()=>x.finish("source-mandatory",{coverage:"CHECKED",coverageReason:"fixture",results:Array.from({length:66},(_,i)=>lead(i))}),/screening cap/);
  assert.equal(x.state().counts.screened,0);assert.equal(x.state().active,"source-mandatory");
});
test("exact checkpoint replay, stale head, interrupted read and retry accounting",()=>{
  const x=setup();const old=x.state().head;x.begin("q-direct","broad",{lane:"direct",query:"fixture direct"});
  assert.throws(()=>propose(x.plan,x.events,old,{id:"stale"}),/stale checkpoint/);
  assert.throws(()=>x.begin("q-international","broad",{lane:"international",query:"fixture international"}),/unfinished operation/);
  x.add({type:"RECOVER_READ",workId:"q-direct",attempt:1,runId:"run-2",evidenceRef:"prior read terminal fixture"});
  x.begin("q-direct","broad",{lane:"direct",query:"fixture direct",attempt:2,runId:"run-2"});x.finish("q-direct",{attempt:2,runId:"run-2"});
  assert.equal(x.state().counts.broad,2);assert.equal(x.state().counts.unconfirmedReadAttempts,1);assert.throws(()=>x.begin("q-direct","broad",{lane:"direct",query:"fixture direct"}),/cannot replay/);
  assert.deepEqual(replay(x.plan,JSON.parse(JSON.stringify(x.events))),x.state());
  const tampered=structuredClone(x.events);tampered[1].previous="bad";assert.throws(()=>replay(x.plan,tampered),/lineage/);
});
test("targeted retrieval is shared per candidate",()=>{
  const x=setup();x.cover([lead(1)]);x.begin("v1","detail",{key:key(1),phase:"VERIFY",purpose:"verify"});x.finish("v1",{phase:"VERIFY"});
  for(let i=0;i<2;i++){x.begin("t"+i,"targeted",{key:key(1),query:"field "+i,phase:"VERIFY"});x.finish("t"+i,{phase:"VERIFY"});}
  assert.throws(()=>x.begin("t2","targeted",{key:key(1),query:"third",phase:"VERIFY"}),/targeted cap/);
});
test("unresolved identity blocks discovery; unsafe URL rejected",()=>{
  const x=setup();x.cover([lead(1,"UNRESOLVED")]);assert.equal(x.state().discoveryComplete,false);
  const y=setup();y.begin("source-mandatory","source",{key:"mandatory"});
  assert.throws(()=>y.finish("source-mandatory",{coverage:"CHECKED",coverageReason:"fixture",results:[{...lead(1),sourceUrl:"https://example.invalid/?token=fixture"}]}),/source disposition/);
});
test("carryover cannot disappear when today's source results are empty",()=>{
  const x=setup({backlog:[42]});x.cover();assert.equal(x.state().discoveryComplete,true);assert.equal(x.state().verifyComplete,false);assert.deepEqual(x.state().pending,[key(42)]);
});

test("existing Sheets journal adapter appends exact rows and rejects altered or duplicate readback",()=>{
  const x=setup();const before=[JOURNAL_HEADER,["2027-01-01","DISCOVERY","historic","2027-01-01T08:00:00.000Z","PARTIAL","1","MANIFEST","{}"]];
  const p=journalProposal(before,x.plan.date,{plan:x.plan,runId:"natural-run",recordedAt:at});
  const rows=[...before,p.row];assert.equal(verifyJournalAppend(before,rows,x.plan.date,p.row).head,p.state.head);
  const e=journalProposal(rows,x.plan.date,{expectedHead:p.state.head,event:{id:"b1",at,runId:"natural-run",phase:"DISCOVERY",type:"BEGIN",workId:"q-direct",kind:"broad",lane:"direct",query:"fixture direct",attempt:1}});
  const next=[...rows,e.row];assert.equal(verifyJournalAppend(rows,next,x.plan.date,e.row).counts.broad,1);
  assert.equal(readJournal(next,x.plan.date).state.active,"q-direct");
  assert.throws(()=>verifyJournalAppend(rows,[...next,e.row],x.plan.date,e.row),/duplicate/);
  const changed=structuredClone(next);changed[2][3]="2027-01-02T08:01:00.000Z";assert.throws(()=>verifyJournalAppend(rows,changed,x.plan.date,e.row),/prior checkpoint changed/);
  assert.throws(()=>verifyJournalAppend(rows,rows,x.plan.date,e.row),/uncertain/);
});

test("queue prioritizes carryover then urgent and existing mandatory plan before optional work",()=>{
  const x=setup({urgent:[1],backlog:[2]});
  assert.deepEqual(x.state().nextWork,{kind:"backlog-check",key:key(2)});
  x.begin("bc","backlog-check",{key:key(2)});x.finish("bc",{coverage:"ACCESS_LIMITED",coverageReason:"fixture"});
  assert.deepEqual(x.state().nextWork,{kind:"urgent-check",key:key(1)});
});

test("partial successful source screens persist before interrupted source retry",()=>{
  const x=setup();x.begin("source-mandatory","source",{key:"mandatory"});
  x.add({type:"CHECKPOINT",status:"PARTIAL",workId:"source-mandatory",attempt:1,evidenceRef:"fixture",opens:1,unscreened:0,results:[lead(1)]});
  assert.equal(x.state().counts.screened,1);assert.equal(x.state().discoveryComplete,false);
  x.finish("source-mandatory",{status:"RETRYABLE",opens:0});
  x.begin("source-mandatory","source",{key:"mandatory",attempt:2});x.finish("source-mandatory",{attempt:2,coverage:"CHECKED",coverageReason:"fixture",results:[lead(1)]});
  assert.equal(x.state().counts.screened,1);assert.equal(x.state().pending.length,1);
});

