import {handoff,dailyPacket,dailySignal,dispatchInputs,type VerifiedLead} from "../lib/discovery-handoff";
import {readFileSync as readReview} from "node:fs";
import {SignJWT,generateKeyPair} from "jose";
import {audience} from "../lib/dispatch-worker.server";
const testKeys=await generateKeyPair("RS256");
vi.mock("jose",async importOriginal=>{
  const real=await importOriginal<typeof import("jose")>();
  return {...real,createRemoteJWKSet:()=>async()=>testKeys.publicKey};
});
import {it,expect,vi,afterEach} from "vitest";
import {fixture} from "../lib/act05-fixture.server";
import {titles,project,type Book} from "../lib/coordinator-book.server";
import {discoveryStagingQueueHeaders} from "../lib/coordination-contract";
import {CANONICAL_PRODUCTION_REGISTRY_SPREADSHEET_ID as sheet} from "../lib/acceptance-infrastructure.server";
import {recoveryGateway} from "../lib/recovery-gateway.server";
import {controlledRun,selectCandidate} from "../lib/controlled-run.server";
import {intakePayloadDigest,newIntakeId} from "../lib/discovery-intake";
import {registryConfig} from "../lib/registry-config.server";

const stage="1m-oUdUJk_WdWO3G3YzewVD71dirY1VCPZ0nlKe8Gxbg";
const origin="https://rfp-intelligence-lab.vercel.app";
const env={VERCEL_ENV:"production",RFP_WRITER_MODE:"intelligence",RFP_ENABLE_WRITEBACK:"true",RFP_WRITER_AUTHORITY_MODE:"supabase",
  RFP_SUPABASE_URL:"https://knlbupzwcehswsuaffpj.supabase.co",RFP_SUPABASE_SERVICE_ROLE_KEY:"mock",
  RFP_APPLICATION_ORIGIN:origin,GOOGLE_SPREADSHEET_ID:sheet,GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID:stage,
  GOOGLE_REDIRECT_URI:origin+"/api/auth/google/callback",GOOGLE_CLIENT_ID:"mock",GOOGLE_CLIENT_SECRET:"mock",
  GOOGLE_ALLOWED_EMAILS:"test@example.invalid",RFP_REGISTRY_REFRESH_TOKEN:"mock",RFP_COORDINATOR_SECRET:"mock-coordinator",
  RFP_DISCOVERY_INTAKE_SECRET:"mock-intake",RFP_CONTROLLED_INGESTION_ENABLED:"true",RFP_DISCOVERY_STAGING_DRAIN_ENABLED:"true"};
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

function gridResponse(spreadsheetId:string, book:Book, names:string[]) {
  return {spreadsheetId,sheets:names.map(title=>({properties:{title},data:[{
    rowData:book[title]!.map(row=>({values:row.map(v=>{
      if(v==="")return {};
      const value=typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:{stringValue:v};
      return {userEnteredValue:value,effectiveValue:value};
    })}))
  }]})).reverse()};
}


afterEach(()=>vi.unstubAllGlobals());
function setup(fault="",candidate?:VerifiedLead,daily=false){
  const b=structuredClone(empty);
  const f=fixture("insert"),p=f.payload;
  const ts=new Date(Date.now()-3000).toISOString();
  p.submittedAt=ts;
  const bundle=f.command.kind==="insert"?f.command.bundle:null;
  if(!bundle)throw Error();
  const deadline=new Date(Date.now()+86400000).toISOString();
  bundle.opportunity[4]=deadline;
  bundle.opportunity[9]=bundle.evidence[1]="https://example.org/consulting";
  bundle.run[1]=ts.slice(0,10);
  bundle.qualification[1]=bundle.run[2]="LAB-US-01 v0.2";
  const produced=candidate?handoff(candidate,Date.now(),daily):null;
  const requestId=produced?.requestId??p.requestId;
  const manifest={discoveryRunId:p.discoveryRunId,expectedSubmissionCount:1,manifestRequestIds:[requestId],
    submissionComplete:true,zeroEligibleDeclared:false,submissionCompletedAt:ts,updatedAt:ts,notes:"",
    verifiedAt:ts,deadlineUtc:deadline,deadlineRaw:deadline,issuerVerified:true,amendmentsChecked:true,inScope:true};
  const row:unknown[]=[1,"stage-001",p.discoveryRunId,requestId,intakePayloadDigest(p),ts,"insert",JSON.stringify(p),
    bundle.opportunity[9],JSON.stringify(manifest),ts,"PENDING"];
  if(produced)row.splice(0,row.length,...produced.row);
  const claimId=produced?String(row[2])+":"+requestId:f.id;
  const rows:unknown[][]=[[...discoveryStagingQueueHeaders],row];
  const q=b["Discovery intake"]!;
  let claims=0,mutations=0;
  vi.stubGlobal("fetch",async(input:URL|string,init:RequestInit={})=>{
    const u=decodeURIComponent(String(input));
    const json=(obj:unknown)=>Response.json(obj);
    if(u.includes("oauth2."))return json({access_token:"mock"});
    if(u.includes("fields="))return json(gridResponse(sheet,b,titles));
    if(u.includes("Discovery staging")&&!init.method)return json({values:rows});
    if(u.includes("Discovery intake")&&!init.method)return json({values:q});
    const body=JSON.parse(String(init.body));
    if(u.includes("readiness"))return json({ok:true,administrative_pause:fault==="pause"});
    if(u.includes("acquire_writer"))return json({acquired:true,fence:1,expires_at_ms:Date.now()+60000});
    if(u.includes("release_writer"))return json({released:true});
    if(u.includes("verify_writer"))return json({valid:true});
    if(u.includes("intake_claim"))return json(++claims===1&&fault!=="resume"?
      {claimed:true,intake_id:claimId,status:"CLAIMED",disposition:"execution_grant",sheets_projection:"grant",fence:1}:
      {already_completed:true,status:"COMPLETED",intake_id:claimId});
    if(u.includes("intake_transition"))return json({ok:true});
    if(u.includes(":append")){
      q.push(body.values[0].slice(0,9));
      if(fault==="moved")row[8]="changed";
      if(fault==="concurrent")b["Profiles"]!.push(["unexpected"]);
      return json({});
    }
    if(u.includes("begin_canonical"))return json({allowed:true});
    if(u.includes("end_canonical"))return json({ok:true});
    if(init.method==="PUT"){
      if(u.includes("Discovery staging")){
        if(fault==="ack")return new Response("",{status:503});
        row.splice(11,3,...body.values[0]);return json({});
      }
      q[1]=q[1]!.slice(0,6).concat(body.values[0]);
      if(q[1]!.at(-1)==="")q[1]!.pop();
      return json({});
    }
    if(u.includes("batchUpdate")){
      if(body.data.length===5)mutations++;
      for(const a of body.data)b[a.range.split("'")[1]]!.push(a.values[0]);
      return json({spreadsheetId:sheet,responses:body.data});
    }
    throw Error("Unexpected network");
  });
  const post=async(data:object,key="mock-coordinator",overrides={})=>{
    const response=await recoveryGateway(new Request(origin+"/api/coordinator/controlled-run",{method:"POST",
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(data)}),{...env,...overrides});
    return {status:response!.status,data:await response!.json()};
  };
  async function approve(){
    const v=await post({requestId,mode:"preview"});
    expect(v.status).toBe(200);
    return {mode:"commit",requestId,expires:v.data.expires,proof:v.data.proof};
  }
  return {post,approve,b,manifest,rows,row,requestId,counts:()=>[claims,mutations]};
}
it("commits one exact projection with a receipt before ACK and refuses replay",async()=>{
  const t=setup(),cmd=await t.approve();
  expect(t.counts()).toEqual([0,0]);
  expect((await t.post(cmd)).data).toMatchObject({committed:1,fence:1});
  expect(t.b["Mutation receipts"]![1]![3]).toBe("COMMITTED");
  expect(t.row[11]).toBe("ACKED");
  expect((await t.post(cmd)).status).toBe(409);
  expect(t.counts()).toEqual([2,1]);
});
it("rejects the intake credential, disabled execution, stale proof and changed baseline",async()=>{
  const t=setup(),cmd=await t.approve();
  expect((await t.post(cmd,undefined,{VERCEL_ENV:"preview"})).status).toBe(409);
  expect((await t.post(cmd,"mock-intake")).status).toBe(401);
  expect((await t.post(cmd,undefined,{RFP_CONTROLLED_INGESTION_ENABLED:"false"})).status).toBe(423);
  expect((await t.post({...cmd,expires:1})).status).toBe(409);
  t.b["Profiles"]!.push(["change"]);
  expect((await t.post(cmd)).status).toBe(409);
  expect(t.counts()).toEqual([0,0]);
});
it.each(["pause","moved","concurrent","ack"])("holds on %s without duplicate projection",async fault=>{
  const t=setup(fault),cmd=await t.approve();
  expect((await t.post(cmd)).status).toBe(409);
  expect(t.row[11]).toBe("PENDING");
  expect((await t.post(cmd)).status).toBe(409);
  expect(t.counts()[1]).toBe(fault==="ack"?1:0);
});
it.each(["old","source","expired","many","manifest","digest","unverified","issuer"])("blocks %s before intake",fault=>{
  const {manifest:m,row,rows,b,requestId}=setup();
  if(fault==="old")m.verifiedAt="2020-01-01T00:00:00Z";
  if(fault==="expired")m.deadlineUtc=m.verifiedAt;
  if(fault==="manifest")m.manifestRequestIds=["other-id"];
  if(fault==="unverified")m.issuerVerified=false;
  if(fault==="many")rows.push(row);
  if(fault==="source")row[8]="https://other.invalid/";
  if(fault==="digest")row[4]="changed";
  if(fault==="issuer"){
    const prior=fixture("insert");
    Object.assign(b,project(b,prior.command).next);
    const copy=JSON.parse(String(row[7]));
    for(const key of ["opportunity","qualification","activity","evidence"])copy.bundle[key][0]="RFP-ALT-001";
    copy.bundle.opportunity[2]="Alternative description";
    row[7]=JSON.stringify(copy);
    row[4]=intakePayloadDigest(copy);
    expect(()=>selectCandidate(rows,b,requestId,Date.now())).toThrow(/issuer review/);
    return;
  }
  row[9]=JSON.stringify(m);
  expect(()=>selectCandidate(rows,b,requestId,Date.now())).toThrow();
});

it("accepts the reviewed recovery shape with historical staging and stops at evidence expiry",async()=>{
  const {readFileSync}=await import("node:fs");
  const record=JSON.parse(readFileSync("docs/rfp-activation/ACT-06E-REVIEW.json","utf8")).staged;
  const {payload:p,manifest:m,requestId}=record;
  const row=[1,"ACT06E-SHASTA-001",p.discoveryRunId,requestId,JSON.stringify([p.discoveryRunId,requestId,p.kind,p.bundle]),p.submittedAt,p.kind,JSON.stringify(p),p.bundle.opportunity[9],JSON.stringify(m),p.submittedAt,"PENDING"];
  const rows=[[...discoveryStagingQueueHeaders],[1,"old-stage","RFP-RUN-OLD","req-historical","","","","","","","","ACKED","past"],row];
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(row)));
  expect(Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("")).toBe(record.rowSha256);
  const stamp=Date.parse(p.submittedAt);
  expect(selectCandidate(rows,empty,requestId,stamp).projected.plan.status).toBe("INSERT");
  expect(()=>selectCandidate(rows,empty,requestId,stamp+86400001)).toThrow(/stale/);
});

const sha="a".repeat(40);
const repository="the-dudeabides/rfp-intelligence-lab";
async function runner(fault="",candidate?:VerifiedLead,daily=false){
 const t=setup(fault,candidate,daily);
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(t.row)));
 const rowHash=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
 const job={requestId:t.requestId,rowHash,mode:"commit" as const};
 async function send(body:Parameters<typeof audience>[0]=job,claims={},flags={}){
   const jwt=await new SignJWT({repository,repository_id:"1489507662",repository_owner_id:"121118587",actor_id:"121118587",
     repository_visibility:"public",ref:"refs/heads/main",ref_type:"branch",sha,workflow_sha:sha,run_attempt:"1",
     runner_environment:"github-hosted",run_id:"20",event_name:"repository_dispatch",
     workflow_ref:repository+"/.github/workflows/rfp-controlled.yml@refs/heads/main",
     iss:"https://token.actions.githubusercontent.com",aud:audience(body),exp:Math.floor(Date.now()/1000)+300,...claims})
     .setSubject("repo:"+repository+":ref:refs/heads/main").setJti("fixture").setIssuedAt().setProtectedHeader({alg:"RS256"}).sign(testKeys.privateKey);
   const r=await recoveryGateway(new Request(origin+"/api/coordinator/dispatch",{method:"POST",
      headers:{Authorization:"Bearer "+jwt,"Content-Type":"application/json"},body:JSON.stringify(body)}),
      {...env,VERCEL_GIT_COMMIT_SHA:sha,RFP_RUNNER_PREVIEW_ENABLED:"true",RFP_RECURRING_INGESTION_ENABLED:"true",...flags});
   return {status:r!.status,data:await r!.json()};
 }
 return {...t,job,send};
}
it("runs one authenticated dispatch, checks receipt and prevents duplicate writes",async()=>{
 const t=await runner();
 expect((await t.send({...t.job,mode:"preview"},{},{RFP_ENABLE_WRITEBACK:"false",RFP_RECURRING_INGESTION_ENABLED:"false"})).data.readOnly).toBe(true);
 expect(t.counts()).toEqual([0,0]);
 expect((await t.send()).data).toMatchObject({ok:true,receipt:true,committed:1});
 expect(t.row[11]).toBe("ACKED");
 expect(t.counts()).toEqual([2,1]);
 const snapshot=JSON.stringify([t.rows,t.b]);
 expect((await t.send()).status).toBe(409);
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(t.row)));
 const audit={...t.job,mode:"audit" as const,rowHash:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("")};
 const paused={RFP_ENABLE_WRITEBACK:"false",RFP_WRITER_MODE:"paused",RFP_RECURRING_INGESTION_ENABLED:"false",RFP_CONTROLLED_INGESTION_ENABLED:"false",RFP_DISCOVERY_STAGING_DRAIN_ENABLED:"false"};
 expect((await t.send(audit)).status).toBe(409);
 expect((await t.send(audit,{},paused)).data).toMatchObject({ok:true,receipt:true,readOnly:true});
 expect(JSON.stringify([t.rows,t.b])).toBe(snapshot);
 expect(t.counts()).toEqual([2,1]);
});
it("rejects invalid identities, reruns and changed inputs before any claim",async()=>{
 const t=await runner();
 for(const c of [{iss:"other"},{exp:1},{aud:audience({...t.job,mode:"preview"})},{actor_id:"1"},{workflow_sha:"b".repeat(40)},
    {ref:"refs/heads/dev"},{workflow_ref:"other"},{run_attempt:"2"},{event_name:"push"},{runner_environment:"self-hosted"}])
   expect((await t.send(t.job,c)).status).toBe(401);
 expect((await t.send({...t.job,rowHash:"0".repeat(64)})).status).toBe(409);
 for(const k of ["RFP_RUNNER_PREVIEW_ENABLED","RFP_RECURRING_INGESTION_ENABLED","RFP_CONTROLLED_INGESTION_ENABLED","RFP_DISCOVERY_STAGING_DRAIN_ENABLED","RFP_ENABLE_WRITEBACK"])
   expect((await t.send(t.job,{},{[k]:"false"})).status).toBe(423);
 expect((await t.send(t.job,{},{RFP_DIGEST_TEST_GMAIL_LIVE:"true "})).status).toBe(423);
 expect((await t.post({mode:"preview",requestId:t.requestId},"mock-coordinator",{RFP_RECURRING_INGESTION_ENABLED:"true"})).status).toBe(423);
 expect(t.counts()).toEqual([0,0]);
});
it("respects administrative pause",async()=>{
 const t=await runner("pause");
 expect((await t.send()).status).toBe(409);
 expect(t.counts()).toEqual([0,0]);
});
it("requires the precise deadline from the issuer",()=>{
 const t=setup();
 t.row[9]=JSON.stringify({...t.manifest,deadlineUtc:new Date(Date.now()+172800000).toISOString()});
 expect(()=>selectCandidate(t.rows,t.b,t.requestId,Date.now())).toThrow(/cutoff/);
});


const review:VerifiedLead=JSON.parse(readReview("docs/rfp-activation/ACT-06G-REVIEW.json","utf8"));
it("projects the exact reviewed handoff at the verification instant",()=>{
 const when=Date.parse(review.verifiedAt);
 const {row,requestId,rowHash}=handoff(review,when);
 expect(rowHash).toBe("e4f83889a72fd6223fc3ee9333fe59c348832052cb2c52891ab84f7968d47464");
 expect(selectCandidate([[...discoveryStagingQueueHeaders],row],empty,requestId,when).projected.plan.status).toBe("INSERT");
 expect(dispatchInputs(review,[row],when)).toEqual({mode:"preview",requestId,rowHash});
 for(const rows of [[],[row,row],[row.slice(1)],[row,[...row.slice(0,11),"ACKED"]]])
   expect(()=>dispatchInputs(review,rows,when)).toThrow();
 for(const bad of [{usd:0},{issuerVerified:false},{amendmentsChecked:false},{inScope:false},{deadline:"Unknown"},{source:"http://example.org"}])
   expect(()=>handoff({...review,...bad},when)).toThrow();
 expect(()=>handoff(review,when+86400000)).toThrow();
});
function syntheticLead(){
 return {...review,issuer:"Synthetic district",source:"https://example.org/fixture",id:"RFP-TEST-06G",
   deadline:new Date(Date.now()+86400000).toISOString(),verifiedAt:new Date(Date.now()-5000).toISOString()};
}
it("runs exactly one supervised handoff with recurring disabled and rejects replay",async()=>{
 const lead=syntheticLead(),t=await runner("",lead);
 const inputs=dispatchInputs(lead,t.rows.slice(1));
 const job={...inputs,mode:"supervised" as const},owner={event_name:"workflow_dispatch"};
 const binding=job.requestId+":"+job.rowHash+":"+Date.now();
 const flags={RFP_RECURRING_INGESTION_ENABLED:"false",RFP_SUPERVISED_INGESTION:binding};
 expect((await t.send(inputs,owner,flags)).status).toBe(200);
 expect((await t.send(job,{},flags)).status).toBe(401);
 expect((await t.send(t.job,owner,flags)).status).toBe(423);
 expect((await t.send(job,owner,{...flags,RFP_RECURRING_INGESTION_ENABLED:"true"})).status).toBe(423);
 for(const bad of ["",binding+"x","wrong"+binding,binding.replace(job.rowHash,"0".repeat(64)),binding.slice(0,-13)+(Date.now()-900001),binding.slice(0,-13)+(Date.now()+900000)])
   expect((await t.send(job,owner,{...flags,RFP_SUPERVISED_INGESTION:bad})).status).toBe(423);
 expect((await t.post({mode:"preview",requestId:t.requestId},"mock-coordinator",flags)).status).toBe(423);
 expect(t.counts()).toEqual([0,0]);
 expect((await t.send(job,owner,flags)).data).toMatchObject({receipt:true,committed:1,mode:"supervised"});
 expect(t.row[11]).toBe("ACKED");
 const snapshot=JSON.stringify([t.b,t.rows]);
 expect((await t.send(job,owner,flags)).status).toBe(409);
 expect(t.counts()).toEqual([2,1]);
 expect(JSON.stringify([t.b,t.rows])).toBe(snapshot);
});
it("blocks supervised submission under pause",async()=>{
 const t=await runner("pause",syntheticLead());
 const r=await t.send({...t.job,mode:"supervised"},{event_name:"workflow_dispatch"},
   {RFP_RECURRING_INGESTION_ENABLED:"false",RFP_SUPERVISED_INGESTION:t.job.requestId+":"+t.job.rowHash+":"+Date.now()});
 expect(r.status).toBe(409);
 expect(t.counts()).toEqual([0,0]);
});

const relay={event_name:"workflow_run"},activated={RFP_DAILY_HANDOFF_ENABLED:"true"};
it("routes a fresh daily review through the controlled writer and refuses a duplicate",async()=>{
 const lead=syntheticLead(),t=await runner("",lead,true);
 const job={...t.job,mode:"daily" as const};
 const signal=dailySignal(lead,t.rows.slice(1),sha,"daily");
 expect(signal).toBe(["rfph1","daily",sha,job.requestId,job.rowHash].join(" "));
 expect(signal).not.toContain(lead.issuer);
 expect((await t.send(job,relay)).status).toBe(423);
 expect((await t.send(job,{},activated)).status).toBe(401);
 expect((await t.send(t.job,relay,activated)).status).toBe(401);
 expect((await t.send(t.job,{},activated)).status).toBe(423);
 expect((await t.send(job,relay,{...activated,RFP_RECURRING_INGESTION_ENABLED:"false"})).status).toBe(423);
 expect((await t.send({...job,mode:"preview"},relay,{...activated,RFP_ENABLE_WRITEBACK:"false",RFP_RECURRING_INGESTION_ENABLED:"false"})).data.readOnly).toBe(true);
 expect(t.counts()).toEqual([0,0]);
 expect((await t.send(job,relay,activated)).data).toMatchObject({receipt:true,committed:1,mode:"daily"});
 expect(t.row[11]).toBe("ACKED");
 const snapshot=JSON.stringify([t.b,t.rows]);
 expect((await t.send(job,relay,activated)).status).toBe(409);
 expect(t.counts()).toEqual([2,1]);
 expect(JSON.stringify([t.b,t.rows])).toBe(snapshot);
 expect(()=>dailySignal(lead,t.rows.slice(1),sha,"daily")).toThrow();
});
it("checks exact packet identity, attestation, release and freshness",async()=>{
 const lead=syntheticLead(),now=Date.now(),{row}=handoff(lead,now,true);
 expect(dailyPacket(row,now)).toBe(true);
 expect(dailyPacket(row,now+3600000)).toBe(false);
 expect(dailyPacket(row.map((x,i)=>i===8?"https://example.org/changed":x),now)).toBe(false);
 expect(()=>dailySignal(lead,[row,row],sha,"daily")).toThrow();
 expect(()=>dailySignal(lead,[row],"main","daily")).toThrow();
 for(const bad of [{usd:0},{source:"https://example.org/?token=secret"},{verifiedAt:"invalid"},{amendmentsChecked:false}])
   expect(()=>handoff({...lead,...bad},now,true)).toThrow();
 const t=await runner("",lead);
 expect((await t.send({...t.job,mode:"daily"},relay,activated)).status).toBe(409);
 expect(t.counts()).toEqual([0,0]);
});
it.each(["pause","ack","moved","concurrent"])("stops daily processing after %s without a second write",async fault=>{
 const t=await runner(fault,syntheticLead(),true);
 const job={...t.job,mode:"daily" as const};
 expect((await t.send(job,relay,activated)).data).toMatchObject({reconcile:true});
 expect(t.row[11]).toBe("PENDING");
 expect(t.counts()[1]).toBe(fault==="ack"?1:0);
 if(fault==="pause")expect(t.counts()).toEqual([0,0]);
 if(fault==="ack"){
   expect(t.b["Mutation receipts"]![1]![3]).toBe("COMMITTED");
   const before=t.counts();
   expect((await t.send(job,relay,activated)).status).toBe(409);
   expect(t.counts()).toEqual(before);
 }
});

import {closeout} from "../lib/daily-closeout";
import {PRODUCTION_DIGEST_RECIPIENTS as group} from "../lib/registry-config.server";

it("previews a complete signed daily insert, rejects tampering and keeps sends gated",async()=>{
 const t=await runner("",syntheticLead(),true);
 const flags={...activated,GOOGLE_ALLOWED_EMAILS:group.join(","),RFP_DIGEST_FROM_EMAIL:group[0],RFP_DIGEST_RECIPIENT_EMAILS:group.join(",")};
 const preview={...closeout("digest",[t.requestId]),mode:"preview" as const};
 const zero={...closeout("digest",[]),mode:"preview" as const};
 expect((await t.send(preview,relay,flags)).status).toBe(409);
 expect((await t.send({...t.job,mode:"daily"},relay,flags)).data).toMatchObject({committed:1});
 const before=JSON.stringify([t.rows,t.b]);
 expect((await t.send(preview,relay,flags)).data).toMatchObject({readOnly:true,outcome:"ready"});
 const personal={...closeout("personal",[t.requestId]),mode:"preview" as const};
 const single={...flags,RFP_DIGEST_RECIPIENT_EMAILS:group[0]};
 expect((await t.send(personal,relay,single)).data).toMatchObject({readOnly:true,outcome:"ready"});
 expect((await t.send(personal,relay,flags)).status).toBe(409);
 expect((await t.send(preview,relay,single)).status).toBe(409);
 expect((await t.send({...personal,mode:"daily"},relay,single)).status).toBe(409);
 expect((await t.send(zero,relay,flags)).status).toBe(409);
 expect((await t.send(preview,{},flags)).status).toBe(423);
 expect((await t.send({...preview,mode:"daily"},relay,flags)).status).toBe(409);
 expect(JSON.stringify([t.rows,t.b])).toBe(before);
 t.b["Mutation receipts"]![1]![4]="tampered";
 expect((await t.send(preview,relay,flags)).status).toBe(409);
});
it("previews healthy zero personal mail and preserves group suppression and alert isolation",async()=>{
 const t=await runner();
 t.rows.splice(1);
 const flags={...activated,GOOGLE_ALLOWED_EMAILS:group.join(","),RFP_DIGEST_FROM_EMAIL:group[0],RFP_DIGEST_RECIPIENT_EMAILS:group.join(",")};
 const single={...flags,RFP_DIGEST_RECIPIENT_EMAILS:group[0],RFP_PERSONAL_DIGEST_ENABLED:"true"};
 const personal={...closeout("personal",[]),mode:"daily" as const};
 expect((await t.send({...personal,mode:"preview"},relay,single)).data).toMatchObject({readOnly:true,outcome:"ready"});
 expect((await t.send(personal,relay,single)).status).toBe(409); // No mail credential
 expect((await t.send(personal,relay,{...single,RFP_DAILY_DIGEST_ENABLED:"true"})).status).toBe(409);
 expect((await t.send({...closeout("digest",[]),mode:"daily"},relay,{...flags,RFP_DAILY_DIGEST_ENABLED:"true",RFP_PERSONAL_DIGEST_ENABLED:"true"})).status).toBe(409);
 expect((await t.send({...closeout("digest",[]),mode:"preview"},relay,flags)).data).toMatchObject({outcome:"empty"});
 expect((await t.send({...closeout("blocked",[]),mode:"preview"},relay,flags)).data).toMatchObject({outcome:"ready"});
 expect((await t.send({...closeout("blocked",[]),mode:"daily"},relay,{...flags,RFP_DAILY_DIGEST_ENABLED:"true"})).status).toBe(409);
 expect(t.counts()).toEqual([0,0]);
});

it.each(["partial","blocked","delivery","missing"] as const)("requires signed, reconciled history for %s alert preview",async kind=>{
 const t=await runner("",syntheticLead(),true);
 const flags={...activated,GOOGLE_ALLOWED_EMAILS:group.join(","),RFP_DIGEST_FROM_EMAIL:group[0],RFP_DIGEST_RECIPIENT_EMAILS:group[0]};
 const preview={...closeout(kind,[]),mode:"preview" as const};
 expect((await t.send(preview,relay,flags)).status).toBe(409);
 expect((await t.send({...t.job,mode:"daily"},relay,flags)).data).toMatchObject({committed:1});
 const before=JSON.stringify([t.rows,t.b]);
 expect((await t.send(preview,relay,flags)).data).toMatchObject({readOnly:true,outcome:"ready"});
 expect(JSON.stringify([t.rows,t.b])).toBe(before);
 const receipts=t.b["Mutation receipts"]!;
 const receipt=receipts.pop()!;
 expect((await t.send(preview,relay,flags)).status).toBe(409);
 receipts.push(receipt);
 t.row[11]="PENDING";
 expect((await t.send(preview,relay,flags)).status).toBe(409);
 t.row[11]="ACKED";
 receipt[4]="tampered";
 expect((await t.send(preview,relay,flags)).status).toBe(409);
 expect(t.counts()).toEqual([2,1]);
});
it("rechecks alert receipts after Gmail authentication and before claiming or sending",async()=>{
 const t=await runner("",syntheticLead(),true);
 const flags={...activated,GOOGLE_ALLOWED_EMAILS:group.join(","),RFP_DIGEST_FROM_EMAIL:group[0],RFP_DIGEST_RECIPIENT_EMAILS:group[0],
   RFP_DAILY_ALERTS_ENABLED:"true",RFP_MAIL_REFRESH_TOKEN:"mock-mail"};
 const job={...closeout("partial",[]),mode:"daily" as const};
 const fetchMock=globalThis.fetch;
 let oauth=0,profile=0,send=0;
 vi.stubGlobal("fetch",async(input:URL|string,init:RequestInit={})=>{
   const url=String(input);
   if(url.includes("oauth2.")&&String(init.body).includes("refresh_token=mock-mail")){
     oauth++;
     return Response.json({access_token:"mock-mail",scope:"https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.metadata"});
   }
   if(url.includes("gmail.googleapis.com")){
     if(url.endsWith("/profile")){
       profile++;
       t.b["Mutation receipts"]![1]![4]="tampered";
       return Response.json({emailAddress:group[0]});
     }
     send++;
     throw Error("Unexpected Gmail delivery");
   }
   return fetchMock(input,init);
 });
 expect((await t.send(job,relay,flags)).status).toBe(409);
 expect([oauth,profile,send]).toEqual([0,0,0]);
 expect((await t.send({...t.job,mode:"daily"},relay,flags)).data).toMatchObject({committed:1});
 expect((await t.send(job,relay,flags)).status).toBe(409);
 expect([oauth,profile,send]).toEqual([1,1,0]);
 expect(t.counts()).toEqual([2,1]);
});

it("sends a complete zero-result personal digest exactly once with no registry writes",async()=>{
 const t=await runner();
 t.rows.splice(1);
 const flags={...activated,GOOGLE_ALLOWED_EMAILS:group.join(","),RFP_DIGEST_FROM_EMAIL:group[0],RFP_DIGEST_RECIPIENT_EMAILS:group[0],
   RFP_PERSONAL_DIGEST_ENABLED:"true",RFP_MAIL_REFRESH_TOKEN:"mock-mail"};
 const job={...closeout("personal",[]),mode:"daily" as const};
 const fetchMock=globalThis.fetch;
 let claims=0,sends=0,terminal=false;
 const headers=Object.entries({From:group[0],To:group[0],Subject:"RFP Lab / "+job.requestId+" / 0 new","X-RFP-Closeout":job.rowHash}).map(([name,value])=>({name,value}));
 vi.stubGlobal("fetch",async(input:URL|string,init:RequestInit={})=>{
   const url=String(input);
   if(url.includes("oauth2.")&&String(init.body).includes("refresh_token=mock-mail"))
     return Response.json({access_token:"mock-mail",scope:"https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.metadata"});
   if(url.includes("gmail.googleapis.com")){
     if(url.endsWith("/profile"))return Response.json({emailAddress:group[0]});
     if(url.endsWith("/messages/send")){sends++;return Response.json({id:"msg-zero"});}
     return Response.json({id:"msg-zero",labelIds:["SENT"],payload:{headers}});
   }
   if(url.includes("rfp_digest_delivery_claim")){
     claims++;
     const body=JSON.parse(String(init.body));
     expect(body.p_opportunity_ids).toEqual([]);
     expect(body.p_recipient_email).toBe(group[0]);
     return Response.json(terminal?{already_delivered:true,provider_message_id:"msg-zero",discovery_run_id:job.rowHash,opportunity_ids:[]}:
       {claimed:true,fence:1,status:"CLAIMED"});
   }
   if(url.includes("rfp_digest_delivery_verify"))return Response.json({valid:true});
   if(url.includes("rfp_digest_delivery_transition")){
     const body=JSON.parse(String(init.body));
     if(body.p_to_status==="SENT")terminal=true;
     return Response.json({ok:true,status:body.p_to_status});
   }
   return fetchMock(input,init);
 });
 const before=JSON.stringify([t.b,t.rows]);
 expect((await t.send({...job,mode:"preview"},relay,flags)).data).toMatchObject({outcome:"ready",readOnly:true});
 expect([claims,sends]).toEqual([0,0]);
 expect((await t.send(job,relay,flags)).data).toMatchObject({outcome:"sent"});
 expect((await t.send(job,relay,flags)).data).toMatchObject({outcome:"duplicate"});
 expect([claims,sends,terminal]).toEqual([2,1,true]);
 expect(t.counts()).toEqual([0,0]);
 expect(JSON.stringify([t.b,t.rows])).toBe(before);
});


it("admits explicit research records with missing budget and date-only deadline without inventing a cutoff",async()=>{
 const base=syntheticLead();
 const lead:VerifiedLead={...base,researchOnly:true,usd:"",basis:"not published",deadline:"2099-01-01",caveats:"Budget and exact deadline time need verification"};
 const t=setup("",lead,true);
 expect(dailyPacket(t.row,Date.now())).toBe(true);
 const p=await t.post({mode:"preview",requestId:t.requestId});
 expect(p.data).toMatchObject({publishedBudget:false,researchOnly:true,dailyEligible:true});
 const result=await t.post(await t.approve());
 expect(result.data).toMatchObject({committed:1});
 expect(t.b["Opportunities"]![1]!.slice(4,9)).toEqual(["2099-01-01","","not published","Research",lead.caveats]);
 expect(JSON.parse(String(t.row[9])).deadlineUtc).toBeNull();
});
it("admits an explicitly unverified public research lead but does not accept invented published values or closed cutoffs",()=>{
 const base=syntheticLead(),now=Date.now();
 const lead:VerifiedLead={...base,researchOnly:true,usd:"",basis:"unknown",deadline:"Unknown",issuerVerified:false,amendmentsChecked:false,caveats:"Public report only; issuer and cutoff not yet verified"};
 const {row}=handoff(lead,now,true);
 expect(dailyPacket(row,now)).toBe(true);
 expect(JSON.parse(String(row[7])).bundle.qualification.slice(2,7)).toEqual(["UNKNOWN",0,100,0,"RESEARCH"]);
 for(const bad of [{usd:50000,basis:"fixed USD"},{deadline:"2000-01-01"},{inScope:false},{researchOnly:undefined},{distinctSolicitation:true,issuerVerified:false,deadline:base.deadline}])
  expect(()=>handoff({...lead,...bad} as VerifiedLead,now,true)).toThrow();
});

it("routes an incomplete research lead through the authenticated daily coordinator, once only",async()=>{
 const lead:VerifiedLead={...syntheticLead(),researchOnly:true,usd:"",basis:"not published",deadline:"Unknown",issuerVerified:false,amendmentsChecked:false,caveats:"Issuer evidence incomplete; verify before pursuit"};
 const t=await runner("",lead,true),job={...t.job,mode:"daily" as const};
 expect((await t.send(job,relay,activated)).data).toMatchObject({receipt:true,committed:1,mode:"daily"});
 expect(t.b["Opportunities"]![1]!.slice(4,8)).toEqual(["Unknown","","not published","Research"]);
 expect(t.row[11]).toBe("ACKED");
 expect((await t.send(job,relay,activated)).status).toBe(409);
 expect(t.counts()).toEqual([2,1]);
});

it("resumes only one exact reviewed pending reservation, without queue reinsert",async()=>{
  const t=setup("resume",syntheticLead(),true);
  const p=JSON.parse(String(t.row[7]));
  const cmd={kind:p.kind,bundle:p.bundle};
  const pending=[newIntakeId(p.discoveryRunId,p.requestId),p.discoveryRunId,p.requestId,p.submittedAt,p.kind,
    JSON.stringify({command:cmd,digest:String(t.row[4])}),"PENDING","","discovery"];
  t.b["Discovery intake"]!.push(pending);
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(t.row)));
  const rowHash=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
  const binding={requestId:t.requestId,rowHash},request={mode:"preview",requestId:t.requestId};
  expect(()=>selectCandidate(t.rows,t.b,t.requestId,Date.now())).toThrow(/unresolved intake/);
  pending.splice(6,3,"PROCESSING","","coordinator",p.submittedAt);
  expect(()=>selectCandidate(t.rows,t.b,t.requestId,Date.now(),t.requestId)).toThrow(/unresolved intake/);
  pending.splice(6,4,"PENDING","","discovery");
  const config=registryConfig(env)!;
  await expect(controlledRun(config,env,request,Date.now,()=>true,{...binding,rowHash:"0".repeat(64)})).rejects.toThrow(/unreviewed pending recovery/);
  const preview=await controlledRun(config,env,request,Date.now,()=>true,binding);
  expect(preview).toMatchObject({dailyEligible:true,readOnly:true});
  if(!("proof" in preview))throw Error("missing proof");
  const approval={mode:"commit",requestId:t.requestId,expires:preview.expires,proof:preview.proof};
  expect(await controlledRun(config,env,approval,Date.now,()=>true,binding)).toMatchObject({committed:1});
  expect(t.counts()).toEqual([1,1]);
  expect(t.b["Discovery intake"]!.length).toBe(2);
  expect(t.b["Mutation receipts"]![1]![3]).toBe("COMMITTED");
  expect(t.row[11]).toBe("ACKED");
  await expect(controlledRun(config,env,approval,Date.now,()=>true,binding)).rejects.toThrow();
});
