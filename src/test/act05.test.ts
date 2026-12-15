import {it,expect,vi,afterEach} from "vitest";
import {fixture,isolated} from "../lib/act05-fixture.server";
import {bookRead,titles,validateBook,project,decodeIntake,type Book} from "../lib/coordinator-book.server";
import {runIngestionCoordinator,lookupMutationReceipt} from "../lib/ingestion-coordinator.server";
import {acknowledgeStagingRow} from "../lib/discovery-staging-queue.server";
import {discoveryStagingQueueHeaders} from "../lib/coordination-contract";
import type {RegistryConfig} from "../lib/registry-config.server";
import {CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID as sheet} from "../lib/acceptance-infrastructure.server";

const config={sheet,writeEnabled:true,writerMode:"intelligence",machineRefreshToken:"mock",discoveryStagingSheet:"mock"} as RegistryConfig;
const env={RFP_WRITER_MODE:"intelligence",RFP_ENABLE_WRITEBACK:"true",RFP_WRITER_AUTHORITY_MODE:"supabase",RFP_SUPABASE_URL:"https://knlbupzwcehswsuaffpj.supabase.co",RFP_SUPABASE_SERVICE_ROLE_KEY:"mock"};
const f=fixture("insert");
const empty:Book={
 "Opportunities": [
  [
   "ID",
   "Issuer",
   "Scope",
   "Type",
   "Deadline raw",
   "Published USD",
   "Budget basis",
   "Review state",
   "Next action / notes",
   "Official URL",
   "Version"
  ]
 ],
 "Qualification": [
  [
   "ID",
   "Profile",
   "Gate status",
   "Lower",
   "Upper",
   "Coverage %",
   "Tier",
   "Notes"
  ]
 ],
 "Search runs": [
  [
   "Run ID",
   "Date",
   "Profile",
   "Count",
   "Notes"
  ]
 ],
 "Sources": [
  [
   "Source ID",
   "Category",
   "Coverage"
  ]
 ],
 "Activity": [
  [
   "ID",
   "Version",
   "Event",
   "Run"
  ]
 ],
 "Evidence": [
  [
   "ID",
   "URL",
   "Evidence origin",
   "Verification status"
  ]
 ],
 "Profiles": [
  [
   "Profile",
   "Delivery",
   "Geography",
   "Budget floor",
   "Status"
  ]
 ],
 "Dashboard": [
  [
   "Acceptance fixture only"
  ]
 ],
 "Discovery intake": [
  [
   "Intake ID",
   "Discovery run ID",
   "Request ID",
   "Submitted at",
   "Kind",
   "Payload JSON",
   "Status",
   "Outcome",
   "Principal",
   "Processed at",
   "Rejection reason"
  ]
 ],
 "Writer coordination": [
  [
   "Mode",
   "Owner",
   "Window ID",
   "Fence",
   "Expires at ms",
   "Updated at",
   "Notes"
  ],
  [
   "paused",
   "",
   "",
   0,
   0,
   "",
   "fixture"
  ]
 ],
 "Mutation receipts": [
  [
   "Principal",
   "Request ID",
   "Payload digest",
   "Outcome status",
   "Outcome reason",
   "Recorded at"
  ]
 ],
 "Digest ledger": [
  [
   "Digest run ID",
   "Canonical opportunity ID",
   "Recipient email",
   "Delivery status",
   "Sent at",
   "Attempt ID"
  ]
 ],
 "Digest delivery plan": [
  [
   "Discovery run ID",
   "Digest run ID",
   "Intake complete",
   "Ingestion state",
   "Suppress delivery",
   "Suppression reason",
   "Eligible opportunity IDs",
   "Recipient delivery JSON",
   "Updated at"
  ]
 ],
 "Discovery run manifest": [
  [
   "Discovery run ID",
   "Expected submission count",
   "Manifest request IDs JSON",
   "Submission complete",
   "Submission completed at",
   "Zero eligible declared",
   "Notes",
   "Updated at"
  ]
 ],
 "Digest delivery queue": [
  [
   "Delivery attempt ID",
   "Digest run ID",
   "Discovery run ID",
   "Recipient email",
   "Opportunity IDs JSON",
   "Status",
   "Lease owner",
   "Created at",
   "Updated at",
   "Last error"
  ]
 ]
};
function setup(fault=""){
  const book=structuredClone(empty);
  const q=book["Discovery intake"]!;
  q.push([f.id,f.payload.discoveryRunId,f.payload.requestId,f.payload.submittedAt,"insert",f.raw,"PENDING","","discovery"]);
  const events:string[]=[];
  vi.stubGlobal("fetch",async(input:URL|string,init:RequestInit={})=>{
    const u=String(input);
    const json=(obj:unknown)=>Response.json(obj);
    if(u.includes("oauth2."))return json({access_token:"mock"});
    if(u.includes("fields="))return json(gridResponse(sheet,book,titles));
    const body=JSON.parse(String(init.body));
    const bad=()=>new Response("",{status:503});
    if(u.includes("readiness"))return json({ok:true,administrative_pause:fault==="pause"});
    if(u.includes("acquire_writer"))return json({acquired:!events.includes("uncertain"),fence:1,expires_at_ms:Date.now()+60000});
    if(u.includes("release_writer")){events.push("release");return json({released:true});}
    if(u.includes("verify_writer"))return json({valid:fault!=="stale"});
    if(u.includes("intake_claim"))return json({already_completed:true,status:"COMPLETED",intake_id:f.id});
    if(u.includes("begin_canonical"))return json(events.includes("committed")?{disposition:"committed_replay"}:{allowed:true});
    if(u.includes("end_canonical")){events.push(body.p_outcome);return json({ok:true});}
    if(init.method==="PUT"){
      const cells=body.values[0];
      if(fault==="status" && cells[0]==="COMMITTED" && !events.includes("status")){events.push("status");return bad();}
      q[1]=q[1]!.slice(0,6).concat(cells);
      if(q[1]!.at(-1)==="")q[1]!.pop();
      return json({});
    }
    if(u.includes("batchUpdate")){
      const receipt=body.data[0].range.includes("Mutation receipts");
      if(receipt && fault==="receipt" && !events.includes("lost")){events.push("lost");return bad();}
      events.push(receipt?"receipt":"write");
      for(const a of body.data){
        book[a.range.split("'")[1]]!.push(a.values[0]);
        if(fault==="partial")break;
      }
      if(fault==="ambiguous")throw Error("timeout");
      return json({spreadsheetId:sheet,responses:body.data});
    }
    throw Error("unexpected transport");
  });
  return {book,events,run:()=>runIngestionCoordinator(config,Date.now,env)};
}
afterEach(()=>vi.unstubAllGlobals());
it.each(["receipt","status"])("repairs %s only after DB commit",async fault=>{
  const {events,run}=setup(fault);
  expect((await run()).blocked).toBe(true);
  expect(await run()).toMatchObject({blocked:false,committed:0,noop:1});
  expect(events.filter(x=>["write","committed","receipt"].includes(x))).toEqual(["write","committed","receipt"]);
  expect(await lookupMutationReceipt(config,"coordinator",f.payload.requestId,env)).toMatchObject({status:"COMMITTED"});
  expect((await run()).processed).toBe(0);
});
it.each(["ambiguous","partial"])("quarantines %s writes",async fault=>{
  const {events,run}=setup(fault);
  expect((await run()).blocked).toBe(true);
  expect((await run()).blocked).toBe(true);
  expect(events).toEqual(["write","uncertain","release"]);
});
it.each(["pause","stale"])("blocks %s",async fault=>{
  const {events,run}=setup(fault);
  expect((await run()).blocked).toBe(true);
  expect(events).not.toContain("write");
});
it("binds raw payload, request, headers, receipt and target",()=>{
  const {book}=setup();
  expect(isolated(config,env)).toBe(false);
  const q=book["Discovery intake"]!;
  const row=q[1]!.slice();
  row[5]=f.raw.replace("50000","60000");
  expect(()=>decodeIntake(row)).toThrow();
  q.push(q[1]!);
  expect(()=>validateBook(book)).toThrow();
  q.pop();
  book["Mutation receipts"]!.push(...Array(2).fill(["coordinator","req","digest","COMMITTED","","now"]));
  expect(()=>validateBook(book)).toThrow();
  book["Mutation receipts"]!.length=1;
  q[0]!.reverse();
  expect(()=>validateBook(book)).toThrow();
});
it("revises once and rejects stale versions and manual decisions",()=>{
  const insert=project(empty,f.command);
  expect(insert.data).toHaveLength(5);
  const rev=fixture("revision").command;
  const updated=project(insert.next,rev);
  expect(updated.plan.status).toBe("UPDATE");
  expect(project(updated.next,rev).plan.status).toBe("IDENTICAL_NOOP");
  expect(updated.next["Opportunities"]![1]![10]).toBe(2);
  if(rev.kind!=="revision") throw Error();
  rev.bundle.expected[4]="stale";
  expect(project(insert.next,rev).plan.status).toBe("BLOCKED");
  rev.bundle.expected[4]="2027-02-01";
  rev.bundle.expected[7]=insert.next["Opportunities"]![1]![7]="Declined";
  expect(project(insert.next,rev).plan.status).toBe("BLOCKED");
});
it.each(["moved","failed","lost"])("rejects %s staging acknowledgement",async fault=>{
  const r=["pending"];
  vi.stubGlobal("fetch",async(_:unknown,init:RequestInit)=>init.method==="PUT"?new Response("",{status:fault==="failed"?503:200}):Response.json({values:[discoveryStagingQueueHeaders,fault==="moved"?["other"]:r]}));
  expect((await acknowledgeStagingRow(config,"mock",[],2,JSON.stringify(r),"ACKED","","now")).ok).toBe(false);
});

import {certifyFixture} from "../lib/ingestion-coordinator.server";
import {ACT04_ORIGIN,ACT04_REGISTRY,ACT04_STAGING} from "../lib/act04-acceptance-coordinator.server";

it("runs both fixture checkpoints through the shared coordinator against simulated providers",async()=>{
  const b:Book={"Opportunities":[["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"]],"Qualification":[["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"]],"Search runs":[["Run ID","Date","Profile","Count","Notes"],["RFP-RUN-ACT-03-SCHED-001","2026-12-14","ACT-03 scheduler synthetic",0,"Acceptance-only synthetic fixture"]],"Sources":[["Source ID","Category","Coverage"]],"Activity":[["ID","Version","Event","Run"]],"Evidence":[["ID","URL","Evidence origin","Verification status"]],"Profiles":[["Profile","Delivery","Geography","Budget floor","Status"]],"Dashboard":[["Acceptance fixture only"]],"Discovery intake":[["Intake ID","Discovery run ID","Request ID","Submitted at","Kind","Payload JSON","Status","Outcome","Principal","Processed at","Rejection reason"],["RFP-RUN-ACT-03-2026-12-15T04-16-27-030Z:req-ACT-03-2026-12-15T04-16-27-030Z","RFP-RUN-ACT-03-2026-12-15T04-16-27-030Z","req-ACT-03-2026-12-15T04-16-27-030Z","2026-12-15T04:16:27.305Z","zero_run","{\"command\":{\"kind\":\"zero_run\",\"row\":[\"RFP-RUN-ACT-03-2026-12-15T04-16-27-030Z\",\"2026-12-15\",\"ACT-03 isolated synthetic\",0,\"Acceptance-only zero-run\"]},\"digest\":\"[\\\"RFP-RUN-ACT-03-2026-12-15T04-16-27-030Z\\\",\\\"req-ACT-03-2026-12-15T04-16-27-030Z\\\",\\\"zero_run\\\",{\\\"row\\\":[\\\"RFP-RUN-ACT-03-2026-12-15T04-16-27-030Z\\\",\\\"2026-12-15\\\",\\\"ACT-03 isolated synthetic\\\",0,\\\"Acceptance-only zero-run\\\"]}]\"}","PENDING","","discovery"],["RFP-RUN-ACT-03-2026-12-15T04-21-03-084Z:req-ACT-03-2026-12-15T04-21-03-084Z","RFP-RUN-ACT-03-2026-12-15T04-21-03-084Z","req-ACT-03-2026-12-15T04-21-03-084Z","2026-12-15T04:21:03.316Z","zero_run","{\"command\":{\"kind\":\"zero_run\",\"row\":[\"RFP-RUN-ACT-03-2026-12-15T04-21-03-084Z\",\"2026-12-15\",\"ACT-03 isolated synthetic\",0,\"Acceptance-only zero-run\"]},\"digest\":\"[\\\"RFP-RUN-ACT-03-2026-12-15T04-21-03-084Z\\\",\\\"req-ACT-03-2026-12-15T04-21-03-084Z\\\",\\\"zero_run\\\",{\\\"row\\\":[\\\"RFP-RUN-ACT-03-2026-12-15T04-21-03-084Z\\\",\\\"2026-12-15\\\",\\\"ACT-03 isolated synthetic\\\",0,\\\"Acceptance-only zero-run\\\"]}]\"}","PENDING","","discovery"],["RFP-RUN-ACT-03-SCHED-001:req-act-03-sched-001","RFP-RUN-ACT-03-SCHED-001","req-act-03-sched-001","2026-12-15T04:00:00Z","zero_run","{\"command\":{\"kind\":\"zero_run\",\"row\":[\"RFP-RUN-ACT-03-SCHED-001\",\"2026-12-14\",\"ACT-03 scheduler synthetic\",0,\"Acceptance-only synthetic fixture\"]},\"digest\":\"[\\\"RFP-RUN-ACT-03-SCHED-001\\\",\\\"req-act-03-sched-001\\\",\\\"zero_run\\\",{\\\"row\\\":[\\\"RFP-RUN-ACT-03-SCHED-001\\\",\\\"2026-12-14\\\",\\\"ACT-03 scheduler synthetic\\\",0,\\\"Acceptance-only synthetic fixture\\\"]}]\"}","COMMITTED","COMMITTED","coordinator","2026-12-15T04:34:34.565Z"]],"Writer coordination":[["Mode","Owner","Window ID","Fence","Expires at ms","Updated at","Notes"],["paused","","",0,0,"","Synthetic acceptance baseline"]],"Mutation receipts":[["Principal","Request ID","Payload digest","Outcome status","Outcome reason","Recorded at"],["coordinator","req-act-03-sched-001","{\"kind\":\"zero\",\"row\":[\"RFP-RUN-ACT-03-SCHED-001\",\"2026-12-14\",\"ACT-03 scheduler synthetic\",0,\"Acceptance-only synthetic fixture\"]}","COMMITTED","ACT-04 authoritative acceptance zero-run","2026-12-15T04:34:33.960Z"]],"Digest ledger":[["Digest run ID","Canonical opportunity ID","Recipient email","Delivery status","Sent at","Attempt ID"]],"Digest delivery plan":[["Discovery run ID","Digest run ID","Intake complete","Ingestion state","Suppress delivery","Suppression reason","Eligible opportunity IDs","Recipient delivery JSON","Updated at"]],"Discovery run manifest":[["Discovery run ID","Expected submission count","Manifest request IDs JSON","Submission complete","Submission completed at","Zero eligible declared","Notes","Updated at"]],"Digest delivery queue":[["Delivery attempt ID","Digest run ID","Discovery run ID","Recipient email","Opportunity IDs JSON","Status","Lease owner","Created at","Updated at","Last error"]],"Discovery staging":[["Schema version","Staging row ID","Discovery run ID","Request ID","Payload digest","Submitted at","Kind","Payload JSON","Source evidence","Run manifest JSON","Staged at","Ack status","Acknowledged at","Quarantine reason"],[1,"ACT-02D-SIM-001","RFP-RUN-ACT-02D-20261214","req-act-02d-sim-001","[\"RFP-RUN-ACT-02D-20261214\",\"req-act-02d-sim-001\",\"zero_run\",{\"row\":[\"RFP-RUN-ACT-02D-20261214\",\"2026-12-14\",\"ACT-02D synthetic simulation\",0,\"Acceptance fixture only; no real opportunities\"]}]","2026-12-15T02:43:16Z","zero_run","{\"schemaVersion\":1,\"discoveryRunId\":\"RFP-RUN-ACT-02D-20261214\",\"requestId\":\"req-act-02d-sim-001\",\"submittedAt\":\"2026-12-15T02:43:16Z\",\"kind\":\"zero_run\",\"bundle\":{\"row\":[\"RFP-RUN-ACT-02D-20261214\",\"2026-12-14\",\"ACT-02D synthetic simulation\",0,\"Acceptance fixture only; no real opportunities\"]}}","Synthetic ACT-02D read-only fixture","{}","2026-12-15T02:43:16Z","PENDING"],[1,"ACT-03-SCHED-001","RFP-RUN-ACT-03-SCHED-001","req-act-03-sched-001","[\"RFP-RUN-ACT-03-SCHED-001\",\"req-act-03-sched-001\",\"zero_run\",{\"row\":[\"RFP-RUN-ACT-03-SCHED-001\",\"2026-12-14\",\"ACT-03 scheduler synthetic\",0,\"Acceptance-only synthetic fixture\"]}]","2026-12-15T04:00:00Z","zero_run","{\"schemaVersion\":1,\"discoveryRunId\":\"RFP-RUN-ACT-03-SCHED-001\",\"requestId\":\"req-act-03-sched-001\",\"submittedAt\":\"2026-12-15T04:00:00Z\",\"kind\":\"zero_run\",\"bundle\":{\"row\":[\"RFP-RUN-ACT-03-SCHED-001\",\"2026-12-14\",\"ACT-03 scheduler synthetic\",0,\"Acceptance-only synthetic fixture\"]}}","Synthetic one-shot scheduled transport","{}","2026-12-15T04:00:00Z","ACKED","2026-12-15T04:34:25.538Z"]]};
  const acceptance={...config,origin:ACT04_ORIGIN,sheet:ACT04_REGISTRY,discoveryStagingSheet:ACT04_STAGING,writeEnabled:false,writerMode:"paused"};
  const bindings={...env,VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"feat/rfp-activation-01a",RFP_ACCEPTANCE_MODE:"true",RFP_ENABLE_WRITEBACK:"false",RFP_DIGEST_DELIVERY_ENABLED:"false",RFP_DIGEST_TEST_GMAIL_LIVE:"false",RFP_DIGEST_TEST_GMAIL_AUTHORIZED:"false",RFP_DISCOVERY_STAGING_DRAIN_ENABLED:"false",RFP_ACT04_ACCEPTANCE_COORDINATOR_ENABLED:"false",RFP_WRITER_MODE:"paused",RFP_SUPABASE_URL:"https://pcccjzfiidkulktblqmr.supabase.co"};
  expect(isolated({...acceptance,sheet},bindings)).toBe(false);
  expect(isolated(acceptance,{...bindings,RFP_SUPABASE_URL:env.RFP_SUPABASE_URL})).toBe(false);
  expect(isolated(acceptance,{...bindings,VERCEL_ENV:"production"})).toBe(false);
  const claims=new Set<string>(),commits=new Set<string>(),owners=new Set<string>();
  const q=b["Discovery intake"]!;
  let batches=0;
  vi.stubGlobal("fetch",async(input:URL|string,init:RequestInit={})=>{
    const u=decodeURIComponent(String(input));
    const json=(obj:unknown)=>Response.json(obj);
    if(u.includes("oauth2."))return json({access_token:"mock"});
    if(u.includes("fields=")){
      const stage=u.includes(ACT04_STAGING);
      return json(gridResponse(stage?ACT04_STAGING:ACT04_REGISTRY,b,stage?["Discovery staging"]:titles));
    }
    if(u.includes("Discovery intake") && !init.method)return json({values:q});
    const body=JSON.parse(String(init.body));
    if(u.includes("readiness"))return json({ok:true,administrative_pause:false});
    if(u.includes("acquire_writer")){owners.add(body.p_owner);return json({acquired:true,fence:owners.size,expires_at_ms:Date.now()+60000});}
    if(u.includes("release_writer"))return json({released:true});
    if(u.includes("verify_writer"))return json({valid:true});
    if(u.includes("intake_claim")){
      const id=body.p_discovery_run_id+":"+body.p_request_id;
      if(claims.has(id))return json({already_completed:true,status:"COMPLETED",intake_id:id});
      claims.add(id);
      return json({claimed:true,intake_id:id,status:"CLAIMED",disposition:"execution_grant",sheets_projection:"grant",fence:1});
    }
    if(u.includes("intake_transition"))return json({ok:true});
    if(u.includes(":append")){q.push(body.values[0].slice(0,9));return json({});}
    if(u.includes("begin_canonical"))return json(commits.has(body.p_request_id)?{disposition:"committed_replay"}:{allowed:true});
    if(u.includes("end_canonical")){if(body.p_outcome==="committed")commits.add(body.p_request_id);return json({ok:true});}
    if(init.method==="PUT"){
      const i=Number(u.match(/!G(\d+)/)?.[1])-1;
      q[i]=q[i]!.slice(0,6).concat(body.values[0]);
      if(q[i]!.at(-1)==="")q[i]!.pop();
      return json({});
    }
    if(u.includes("batchUpdate")){
      batches++;
      for(const a of body.data)b[a.range.split("'")[1]]![Number(a.range.split("!A")[1])-1]=a.values[0];
      return json({spreadsheetId:ACT04_REGISTRY,responses:body.data});
    }
    throw Error("unexpected transport");
  });
  for(const kind of ["insert","revision"] as const){
    for(const step of ["baseline","prepare","commit","repair","replay"] as const){
      const result=await certifyFixture(acceptance,bindings,{kind,step});
      expect(result.blocked,kind+" "+step+" "+result.notes.join(" ")).toBe(false);
      expect(result.committed).toBe(Number(step==="commit"));
      expect(result.noop).toBe(Number(["repair","replay"].includes(step)));
    }
  }
  expect([batches,owners.size,commits.size,q.length,b["Mutation receipts"]!.length]).toEqual([4,8,2,6,4]);
});

function gridResponse(spreadsheetId:string, book:Book, names:string[]) {
  return {spreadsheetId,sheets:names.map(title=>({properties:{title},data:[{
    rowData:book[title]!.map(row=>({values:row.map(v=>{
      if(v==="")return {};
      const value=typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:{stringValue:v};
      return {userEnteredValue:value,effectiveValue:value};
    })}))
  }]})).reverse()};
}

it("ignores only derived Dashboard results and preserves formula, literal and source changes",async()=>{
  let count=33, formula="=COUNTA(Opportunities!A2:A)", label="Total", source=0;
  vi.stubGlobal("fetch",async()=>Response.json({spreadsheetId:sheet,sheets:[
    {properties:{title:"Dashboard"},data:[{rowData:[
      {values:[{userEnteredValue:{stringValue:label}},{userEnteredValue:{formulaValue:formula},effectiveValue:{numberValue:count}}]},
      ...Array.from({length:count},()=>({values:[{effectiveValue:{numberValue:count}}]}))
    ]}]},
    ...gridResponse(sheet,{Activity:[[source,false]]},["Activity"]).sheets
  ]}));
  const read=()=>bookRead(sheet,"mock",["Activity","Dashboard"]);
  const before=await read();
  expect(before["Activity"]).toEqual([[0,false]]);
  count++;
  expect(await read()).toEqual(before);
  source++;
  expect(await read()).not.toEqual(before);
  source=0;
  label="Changed";
  expect(await read()).not.toEqual(before);
  label="Total";
  formula="=34";
  expect(await read()).not.toEqual(before);
});
