import {it,expect,vi,afterEach} from "vitest";
import {fixture,isolated} from "../lib/act05-fixture.server";
import {titles,validateBook,project,decodeIntake,type Book} from "../lib/coordinator-book.server";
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
    if(u.includes("batchGet"))return json({spreadsheetId:sheet,valueRanges:titles.map(t=>({range:t+"!A1",values:book[t]}))});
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
